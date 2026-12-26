package ir.ah.lyricforge.exporter

import android.content.ContentValues
import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Color
import android.media.MediaMetadataRetriever
import android.media.MediaScannerConnection
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.os.Handler
import android.os.Looper
import android.provider.MediaStore
import androidx.annotation.OptIn
import androidx.exifinterface.media.ExifInterface
import androidx.media3.common.Effect
import androidx.media3.common.MediaItem
import androidx.media3.common.MimeTypes
import androidx.media3.common.util.UnstableApi
import androidx.media3.effect.OverlayEffect
import androidx.media3.effect.Presentation
import androidx.media3.effect.TextureOverlay
import androidx.media3.transformer.Composition
import androidx.media3.transformer.EditedMediaItem
import androidx.media3.transformer.EditedMediaItemSequence
import androidx.media3.transformer.Effects
import androidx.media3.transformer.ExportException
import androidx.media3.transformer.ExportResult
import androidx.media3.transformer.ProgressHolder
import androidx.media3.transformer.Transformer
import com.google.common.collect.ImmutableList
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import org.json.JSONObject
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import kotlin.math.max
import kotlin.math.min

@OptIn(UnstableApi::class)
class LyricForgeExporterModule : Module() {
    private val mainHandler = Handler(Looper.getMainLooper())
    private var activeTransformer: Transformer? = null
    private var progressRunnable: Runnable? = null
    private var tempFiles: MutableList<File> = mutableListOf()

    override fun definition() = ModuleDefinition {
        Name("LyricForgeExporter")

        Events("onExportProgress")

        AsyncFunction("probeMedia") { uriStr: String, kind: String, promise: Promise ->
            val context = appContext.reactContext
            if (context == null) {
                promise.reject("NO_CONTEXT", "Context unavailable", null)
                return@AsyncFunction
            }
            Thread {
                try {
                    val uri = Uri.parse(uriStr)
                    val result = probeMediaInternal(context, uri, kind)
                    promise.resolve(result)
                } catch (t: Throwable) {
                    promise.reject("PROBE_FAILED", t.message ?: "Failed to probe media", t)
                }
            }.start()
        }

        AsyncFunction("exportVideo") { configJson: String, promise: Promise ->
            val context = appContext.reactContext
            if (context == null) {
                promise.reject("NO_CONTEXT", "Context unavailable", null)
                return@AsyncFunction
            }
            sendEvent("onExportProgress", mapOf("percent" to 2, "stage" to "preparing"))

            Thread {
                try {
                    val cfg = JSONObject(configJson)
                    val prepared = prepareExportInputs(context, cfg)
                    mainHandler.post {
                        startTransformer(context, prepared, promise)
                    }
                } catch (t: Throwable) {
                    cleanupTempFiles()
                    promise.reject("EXPORT_PREP_FAILED", t.message ?: "Export preparation failed", t)
                }
            }.start()
        }

        Function("cancelExport") {
            mainHandler.post {
                stopProgressPolling()
                try {
                    activeTransformer?.cancel()
                } catch (_: Throwable) {
                }
                activeTransformer = null
                cleanupTempFiles()
            }
        }
    }

    private data class PreparedExport(
        val composition: Composition,
        val outputFile: File,
        val fileName: String,
        val exportDurationMs: Long,
        val outWidth: Int,
        val outHeight: Int,
    )

    private fun probeMediaInternal(
        context: Context,
        uri: Uri,
        kind: String,
    ): Map<String, Any> {
        val mime = context.contentResolver.getType(uri) ?: ""
        val lowerUri = uri.toString().lowercase()
        val isGif = mime.equals("image/gif", ignoreCase = true) || lowerUri.endsWith(".gif")

        if (kind == "image" || isGif) {
            var width = 0
            var height = 0
            val opts = BitmapFactory.Options().apply { inJustDecodeBounds = true }
            context.contentResolver.openInputStream(uri)?.use { stream ->
                BitmapFactory.decodeStream(stream, null, opts)
                width = opts.outWidth
                height = opts.outHeight
            }
            var orientation = ExifInterface.ORIENTATION_NORMAL
            if (!isGif) {
                try {
                    context.contentResolver.openInputStream(uri)?.use { stream ->
                        val exif = ExifInterface(stream)
                        orientation = exif.getAttributeInt(
                            ExifInterface.TAG_ORIENTATION,
                            ExifInterface.ORIENTATION_NORMAL,
                        )
                    }
                } catch (_: Throwable) {
                }
            }
            if (orientation == ExifInterface.ORIENTATION_ROTATE_90 ||
                orientation == ExifInterface.ORIENTATION_ROTATE_270 ||
                orientation == ExifInterface.ORIENTATION_TRANSPOSE ||
                orientation == ExifInterface.ORIENTATION_TRANSVERSE
            ) {
                val tmp = width
                width = height
                height = tmp
            }
            return mapOf(
                "width" to max(0, width),
                "height" to max(0, height),
                "durationMs" to 0L,
                "mimeType" to mime,
                "isAnimatedGif" to isGif,
                "hasAudio" to false,
            )
        }

        val retriever = MediaMetadataRetriever()
        try {
            retriever.setDataSource(context, uri)
            val durationMs = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)
                ?.toLongOrNull() ?: 0L
            var width = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_WIDTH)
                ?.toIntOrNull() ?: 0
            var height = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_HEIGHT)
                ?.toIntOrNull() ?: 0
            val rotation = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_ROTATION)
                ?.toIntOrNull() ?: 0
            val hasAudio = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_HAS_AUDIO) == "yes"
            if (rotation == 90 || rotation == 270) {
                val tmp = width
                width = height
                height = tmp
            }
            return mapOf(
                "width" to max(0, width),
                "height" to max(0, height),
                "durationMs" to max(0L, durationMs),
                "mimeType" to mime,
                "isAnimatedGif" to false,
                "hasAudio" to hasAudio,
            )
        } finally {
            try {
                retriever.release()
            } catch (_: Throwable) {
            }
        }
    }

    private fun prepareExportInputs(context: Context, cfg: JSONObject): PreparedExport {
        cleanupTempFiles()

        val rawAudioUri = cfg.optString("audioUri", "").trim()
        val hasExternalAudio = rawAudioUri.isNotEmpty()
        val audioUri = if (hasExternalAudio) Uri.parse(rawAudioUri) else null
        val audioStartMs = max(0L, cfg.optLong("audioStartMs", 0L))
        val rawAudioEndMs = cfg.optLong("audioEndMs", 0L)

        val mediaType = cfg.optString("mediaType", "image")
        val mediaUri = Uri.parse(cfg.getString("mediaUri"))
        val outWidth = makeEven(cfg.optInt("outputWidth", 1080).coerceIn(2, 1920))
        val outHeight = makeEven(cfg.optInt("outputHeight", 1920).coerceIn(2, 1920))
        val requestedFps = cfg.optInt("fps", if (mediaType == "image") 15 else 30).coerceIn(12, 30)
        val tailRepeat = cfg.optString("tailRepeat", "loop")
        val fileName = cfg.optString("fileName", "LyricForge-${System.currentTimeMillis()}.mp4")

        val vStartMs = max(0L, cfg.optLong("videoStartMs", 0L))
        val rawVEndMs = max(vStartMs + 250L, cfg.optLong("videoEndMs", vStartMs + 5000L))
        val clipDurMs = max(250L, rawVEndMs - vStartMs)

        // When no external song is attached to a video, preserve the video's original duration & audio track!
        val exportDurationMs = if (hasExternalAudio) {
            max(500L, rawAudioEndMs - audioStartMs)
        } else {
            clipDurMs
        }

        val removeVideoAudio = hasExternalAudio
        var srcWidth = 0
        var srcHeight = 0
        if (mediaType == "video") {
            val meta = probeMediaInternal(context, mediaUri, "video")
            srcWidth = (meta["width"] as? Int) ?: 0
            srcHeight = (meta["height"] as? Int) ?: 0
        }

        val videoItems = mutableListOf<EditedMediaItem>()
        var gifRenderer: GifFrameRenderer? = null
        var loopOpeningFrames: List<Bitmap> = emptyList()
        var loopClipDurationMs = 0L
        var loopFadeMs = 0L

        if (mediaType == "gif") {
            gifRenderer = GifFrameRenderer(context, mediaUri, outWidth, outHeight)
            if (!gifRenderer.isReady) {
                throw IllegalStateException("فایل GIF قابل خواندن نیست.")
            }
            val basePng = createSolidPng(context, outWidth, outHeight, Color.BLACK)
            val baseMediaItem = MediaItem.Builder()
                .setUri(Uri.fromFile(basePng))
                .setImageDurationMs(exportDurationMs)
                .build()
            videoItems.add(
                EditedMediaItem.Builder(baseMediaItem)
                    .setFrameRate(min(requestedFps, 20))
                    .setRemoveAudio(true)
                    .build(),
            )
        } else if (mediaType == "image") {
            if (!hasExternalAudio) {
                throw IllegalStateException("برای ساخت ویدیو از روی عکس، لطفاً یک آهنگ انتخاب کنید.")
            }
            val imageItem = MediaItem.Builder()
                .setUri(mediaUri)
                .setImageDurationMs(exportDurationMs)
                .build()
            videoItems.add(
                EditedMediaItem.Builder(imageItem)
                    .setFrameRate(min(requestedFps, 15))
                    .setRemoveAudio(true)
                    .build(),
            )
        } else {
            if (hasExternalAudio && tailRepeat == "loop" && exportDurationMs > clipDurMs + 100L) {
                if (clipDurMs > 2000L) {
                    loopFadeMs = min(850L, (clipDurMs * 0.2f).toLong())
                    loopClipDurationMs = clipDurMs
                    loopOpeningFrames = extractOpeningFrames(context, mediaUri, vStartMs, loopFadeMs, outWidth)
                }

                var remainingMs = exportDurationMs
                var safetyCount = 0
                while (remainingMs > 30L && safetyCount < 160) {
                    val segDurMs = min(clipDurMs, remainingMs)
                    val segItem = MediaItem.Builder()
                        .setUri(mediaUri)
                        .setClippingConfiguration(
                            MediaItem.ClippingConfiguration.Builder()
                                .setStartPositionMs(vStartMs)
                                .setEndPositionMs(vStartMs + segDurMs)
                                .build(),
                        )
                        .build()
                    videoItems.add(
                        EditedMediaItem.Builder(segItem)
                            .setRemoveAudio(removeVideoAudio)
                            .build(),
                    )
                    remainingMs -= segDurMs
                    safetyCount++
                }
            } else {
                val segDurMs = min(clipDurMs, exportDurationMs)
                val segItem = MediaItem.Builder()
                    .setUri(mediaUri)
                    .setClippingConfiguration(
                        MediaItem.ClippingConfiguration.Builder()
                            .setStartPositionMs(vStartMs)
                            .setEndPositionMs(vStartMs + segDurMs)
                            .build(),
                    )
                    .build()
                videoItems.add(
                    EditedMediaItem.Builder(segItem)
                        .setRemoveAudio(removeVideoAudio)
                        .build(),
                )
                val holdMs = exportDurationMs - segDurMs
                if (hasExternalAudio && holdMs > 80L) {
                    val lastFrameFile = extractLastFramePng(context, mediaUri, max(vStartMs, vStartMs + segDurMs - 60L))
                    val holdItem = MediaItem.Builder()
                        .setUri(Uri.fromFile(lastFrameFile))
                        .setImageDurationMs(holdMs)
                        .build()
                    videoItems.add(
                        EditedMediaItem.Builder(holdItem)
                            .setFrameRate(min(requestedFps, 24))
                            .setRemoveAudio(true)
                            .build(),
                    )
                }
            }
        }

        val videoSequence = EditedMediaItemSequence.Builder(videoItems).build()
        val sequences = mutableListOf(videoSequence)
        if (audioUri != null) {
            val audioMediaItem = MediaItem.Builder()
                .setUri(audioUri)
                .setClippingConfiguration(
                    MediaItem.ClippingConfiguration.Builder()
                        .setStartPositionMs(audioStartMs)
                        .setEndPositionMs(audioStartMs + exportDurationMs)
                        .build(),
                )
                .build()
            val audioEditedItem = EditedMediaItem.Builder(audioMediaItem)
                .setRemoveVideo(true)
                .build()
            sequences.add(EditedMediaItemSequence.Builder(listOf(audioEditedItem)).build())
        }

        val renderItems = LyricOverlayBitmapRenderer.parseItems(
            cfg.optJSONArray("cues"),
            cfg.optJSONArray("overlays"),
        )
        val logoRegions = LogoRegionSpec.parseList(cfg.optJSONArray("logoRegions"))

        if (mediaType != "gif" && loopOpeningFrames.isNotEmpty() && logoRegions.isNotEmpty()) {
            val cleanedFrames = ArrayList<Bitmap>(loopOpeningFrames.size)
            for (frame in loopOpeningFrames) {
                val mutableArgb = frame.copy(Bitmap.Config.ARGB_8888, true)
                LogoRemovalBitmapHelper.applyInPlace(mutableArgb, logoRegions)
                val cleaned = mutableArgb.copy(Bitmap.Config.RGB_565, false)
                mutableArgb.recycle()
                frame.recycle()
                if (cleaned != null) cleanedFrames.add(cleaned)
            }
            loopOpeningFrames = cleanedFrames
        }

        val needsPresentation = mediaType != "video" ||
            srcWidth <= 0 || srcHeight <= 0 ||
            srcWidth != outWidth || srcHeight != outHeight
        val needsLogoGl = mediaType != "gif" && logoRegions.isNotEmpty()
        val needsOverlay = renderItems.isNotEmpty() || gifRenderer != null || loopOpeningFrames.isNotEmpty()

        val compositionBuilder = Composition.Builder(sequences)
        if (needsPresentation || needsLogoGl || needsOverlay) {
            val videoEffects = mutableListOf<Effect>()
            if (needsPresentation) {
                videoEffects.add(
                    Presentation.createForWidthAndHeight(
                        outWidth,
                        outHeight,
                        Presentation.LAYOUT_SCALE_TO_FIT,
                    ),
                )
            }
            if (needsLogoGl) {
                videoEffects.add(LogoRemovalGlEffect(logoRegions))
            }
            if (needsOverlay) {
                val overlay = LyricOverlayBitmapRenderer(
                    context = context,
                    outWidth = outWidth,
                    outHeight = outHeight,
                    items = renderItems,
                    gifRenderer = gifRenderer,
                    logoRegions = logoRegions,
                    loopOpeningFrames = loopOpeningFrames,
                    loopClipDurationMs = loopClipDurationMs,
                    loopFadeMs = loopFadeMs,
                )
                videoEffects.add(OverlayEffect(ImmutableList.of<TextureOverlay>(overlay)))
            }
            compositionBuilder.setEffects(Effects(emptyList(), videoEffects))
        }

        val composition = compositionBuilder.build()

        val exportDir = File(context.cacheDir, "lyricforge_exports").apply { mkdirs() }
        val outputFile = File(exportDir, fileName)
        if (outputFile.exists()) outputFile.delete()

        return PreparedExport(
            composition = composition,
            outputFile = outputFile,
            fileName = fileName,
            exportDurationMs = exportDurationMs,
            outWidth = outWidth,
            outHeight = outHeight,
        )
    }

    private fun startTransformer(
        context: Context,
        prepared: PreparedExport,
        promise: Promise,
    ) {
        var settled = false
        val listener = object : Transformer.Listener {
            override fun onCompleted(composition: Composition, exportResult: ExportResult) {
                if (settled) return
                settled = true
                stopProgressPolling()
                activeTransformer = null

                sendEvent("onExportProgress", mapOf("percent" to 96, "stage" to "saving"))
                Thread {
                    val galleryUri = saveVideoToGallery(context, prepared.outputFile, prepared.fileName)
                    cleanupTempFiles()
                    sendEvent("onExportProgress", mapOf("percent" to 100, "stage" to "saving"))
                    promise.resolve(
                        mapOf(
                            "localPath" to prepared.outputFile.absolutePath,
                            "localUri" to Uri.fromFile(prepared.outputFile).toString(),
                            "galleryUri" to galleryUri?.toString(),
                            "sizeBytes" to prepared.outputFile.length().toDouble(),
                            "durationMs" to prepared.exportDurationMs.toDouble(),
                            "width" to prepared.outWidth,
                            "height" to prepared.outHeight,
                        ),
                    )
                }.start()
            }

            override fun onError(
                composition: Composition,
                exportResult: ExportResult,
                exportException: ExportException,
            ) {
                if (settled) return
                settled = true
                stopProgressPolling()
                activeTransformer = null
                cleanupTempFiles()
                if (prepared.outputFile.exists()) prepared.outputFile.delete()
                promise.reject(
                    "TRANSFORMER_ERROR",
                    exportException.localizedMessage ?: "خطا در خروجی ویدیو",
                    exportException,
                )
            }
        }

        val transformer = Transformer.Builder(context)
            .setVideoMimeType(MimeTypes.VIDEO_H264)
            .setAudioMimeType(MimeTypes.AUDIO_AAC)
            .addListener(listener)
            .build()

        activeTransformer = transformer
        sendEvent("onExportProgress", mapOf("percent" to 5, "stage" to "rendering"))
        transformer.start(prepared.composition, prepared.outputFile.absolutePath)
        startProgressPolling(transformer)
    }

    private fun startProgressPolling(transformer: Transformer) {
        stopProgressPolling()
        val holder = ProgressHolder()
        val runnable = object : Runnable {
            override fun run() {
                if (activeTransformer !== transformer) return
                val state = transformer.getProgress(holder)
                if (state == Transformer.PROGRESS_STATE_AVAILABLE) {
                    val mapped = (5 + (holder.progress * 0.90)).toInt().coerceIn(5, 95)
                    sendEvent("onExportProgress", mapOf("percent" to mapped, "stage" to "rendering"))
                }
                mainHandler.postDelayed(this, 250L)
            }
        }
        progressRunnable = runnable
        mainHandler.postDelayed(runnable, 250L)
    }

    private fun stopProgressPolling() {
        progressRunnable?.let { mainHandler.removeCallbacks(it) }
        progressRunnable = null
    }

    private fun createSolidPng(context: Context, width: Int, height: Int, color: Int): File {
        val dir = File(context.cacheDir, "lyricforge_tmp").apply { mkdirs() }
        val file = File(dir, "gif_base_${System.currentTimeMillis()}.png")
        val bmp = Bitmap.createBitmap(width, height, Bitmap.Config.RGB_565)
        bmp.eraseColor(color)
        FileOutputStream(file).use { out ->
            bmp.compress(Bitmap.CompressFormat.PNG, 100, out)
        }
        bmp.recycle()
        tempFiles.add(file)
        return file
    }

    private fun extractLastFramePng(context: Context, videoUri: Uri, timeMs: Long): File {
        val dir = File(context.cacheDir, "lyricforge_tmp").apply { mkdirs() }
        val file = File(dir, "last_frame_${System.currentTimeMillis()}.png")
        val retriever = MediaMetadataRetriever()
        try {
            retriever.setDataSource(context, videoUri)
            val bmp = retriever.getFrameAtTime(timeMs * 1000L, MediaMetadataRetriever.OPTION_CLOSEST)
                ?: retriever.getFrameAtTime(timeMs * 1000L, MediaMetadataRetriever.OPTION_CLOSEST_SYNC)
                ?: throw IllegalStateException("خطا در خواندن فریم پایانی ویدیو.")
            FileOutputStream(file).use { out ->
                bmp.compress(Bitmap.CompressFormat.PNG, 95, out)
            }
            bmp.recycle()
        } finally {
            try {
                retriever.release()
            } catch (_: Throwable) {
            }
        }
        tempFiles.add(file)
        return file
    }

    private fun extractOpeningFrames(
        context: Context,
        videoUri: Uri,
        startMs: Long,
        fadeMs: Long,
        outWidth: Int,
    ): List<Bitmap> {
        val count = 6
        val frames = ArrayList<Bitmap>(count)
        val retriever = MediaMetadataRetriever()
        try {
            retriever.setDataSource(context, videoUri)
            val targetW = min(outWidth, 480)
            for (i in 0 until count) {
                val offsetMs = (fadeMs * i) / (count - 1).coerceAtLeast(1)
                val timeUs = (startMs + offsetMs) * 1000L
                val raw = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                    retriever.getScaledFrameAtTime(
                        timeUs,
                        MediaMetadataRetriever.OPTION_CLOSEST,
                        targetW,
                        targetW * 2,
                    )
                } else {
                    retriever.getFrameAtTime(timeUs, MediaMetadataRetriever.OPTION_CLOSEST)
                } ?: retriever.getFrameAtTime(timeUs, MediaMetadataRetriever.OPTION_CLOSEST_SYNC)
                if (raw != null) {
                    val scale = targetW.toFloat() / raw.width.coerceAtLeast(1)
                    val targetH = (raw.height * scale).toInt().coerceAtLeast(2)
                    val scaled = if (raw.width > targetW + 24) {
                        Bitmap.createScaledBitmap(raw, targetW, targetH, true)
                    } else {
                        raw
                    }
                    val rgb565 = scaled.copy(Bitmap.Config.RGB_565, false)
                    if (scaled !== raw && scaled !== rgb565) scaled.recycle()
                    if (raw !== rgb565) raw.recycle()
                    if (rgb565 != null) frames.add(rgb565)
                }
            }
        } catch (_: Throwable) {
            // If frame extraction fails on an unusual codec, skip dissolve gracefully rather than failing export
            return emptyList()
        } finally {
            try {
                retriever.release()
            } catch (_: Throwable) {
            }
        }
        return frames
    }

    private fun saveVideoToGallery(context: Context, sourceFile: File, displayName: String): Uri? {
        return try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                val values = ContentValues().apply {
                    put(MediaStore.Video.Media.DISPLAY_NAME, displayName)
                    put(MediaStore.Video.Media.MIME_TYPE, "video/mp4")
                    put(MediaStore.Video.Media.RELATIVE_PATH, "${Environment.DIRECTORY_MOVIES}/LyricForge")
                    put(MediaStore.Video.Media.IS_PENDING, 1)
                }
                val resolver = context.contentResolver
                val uri = resolver.insert(MediaStore.Video.Media.EXTERNAL_CONTENT_URI, values) ?: return null
                resolver.openOutputStream(uri)?.use { out ->
                    FileInputStream(sourceFile).use { input -> input.copyTo(out) }
                }
                values.clear()
                values.put(MediaStore.Video.Media.IS_PENDING, 0)
                resolver.update(uri, values, null, null)
                uri
            } else {
                val moviesDir = File(
                    Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_MOVIES),
                    "LyricForge",
                ).apply { mkdirs() }
                val dest = File(moviesDir, displayName)
                FileInputStream(sourceFile).use { input ->
                    FileOutputStream(dest).use { out -> input.copyTo(out) }
                }
                MediaScannerConnection.scanFile(
                    context,
                    arrayOf(dest.absolutePath),
                    arrayOf("video/mp4"),
                    null,
                )
                Uri.fromFile(dest)
            }
        } catch (_: Throwable) {
            null
        }
    }

    private fun cleanupTempFiles() {
        for (f in tempFiles) {
            try {
                if (f.exists()) f.delete()
            } catch (_: Throwable) {
            }
        }
        tempFiles.clear()
    }

    private fun makeEven(n: Int): Int {
        return max(2, (n / 2) * 2)
    }
}
