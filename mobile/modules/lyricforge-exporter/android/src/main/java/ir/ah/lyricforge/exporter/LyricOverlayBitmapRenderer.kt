package ir.ah.lyricforge.exporter

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.RectF
import android.graphics.Typeface
import android.text.Layout
import android.text.StaticLayout
import android.text.TextDirectionHeuristics
import android.text.TextPaint
import androidx.annotation.OptIn
import androidx.media3.common.util.UnstableApi
import androidx.media3.effect.BitmapOverlay
import org.json.JSONArray
import org.json.JSONObject
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

data class TextStyleSpec(
    val fontFamily: String,
    val fontSize: Float,
    val fontWeight: Int,
    val textColor: Int,
    val textShadow: Boolean,
    val boxColor: Int,
    val boxOpacity: Float,
    val paddingX: Float,
    val paddingY: Float,
    val borderRadius: Float,
)

data class RenderItemSpec(
    val id: String,
    val text: String,
    val alwaysVisible: Boolean,
    val startMs: Long,
    val endMs: Long,
    val posX: Float,
    val posY: Float,
    val direction: String,
    val fadeMs: Long,
    val style: TextStyleSpec,
)

/**
 * High-performance HarfBuzz/StaticLayout Persian & Nastaliq overlay renderer for Media3 Transformer.
 *
 * Also optionally blends pre-decoded opening frames across the last ~0.85s of each loop cycle
 * so short videos repeat seamlessly with zero jump and zero extra hardware video decoders.
 */
@OptIn(UnstableApi::class)
class LyricOverlayBitmapRenderer(
    private val context: Context,
    private val outWidth: Int,
    private val outHeight: Int,
    private val items: List<RenderItemSpec>,
    private val gifRenderer: GifFrameRenderer?,
    private val logoRegions: List<LogoRegionSpec>,
    private val loopOpeningFrames: List<Bitmap>,
    private val loopClipDurationMs: Long,
    private val loopFadeMs: Long,
) : BitmapOverlay() {

    private val typefaceCache = mutableMapOf<String, Typeface>()
    private val rtlRegex = Regex("[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]")
    private val refScale = min(outWidth, outHeight).toFloat() / 1080f

    private var lastCacheKey: String? = null
    private var lastBitmap: Bitmap? = null

    private fun makeTransparentBitmap(): Bitmap {
        return Bitmap.createBitmap(2, 2, Bitmap.Config.ARGB_8888)
    }

    override fun getBitmap(presentationTimeUs: Long): Bitmap {
        val timeMs = max(0L, presentationTimeUs / 1000L)

        // Determine loop-wrap dissolve state if looping a video seamlessly
        var loopAlpha = 0f
        var loopFrameIdx = -1
        if (loopOpeningFrames.isNotEmpty() && loopClipDurationMs > 2000L && loopFadeMs > 50L) {
            val posInClip = timeMs % loopClipDurationMs
            val fadeStart = loopClipDurationMs - loopFadeMs
            if (posInClip >= fadeStart) {
                val raw = ((posInClip - fadeStart).toFloat() / loopFadeMs.toFloat()).coerceIn(0f, 1f)
                loopAlpha = raw * raw * (3f - 2f * raw) // smoothstep
                loopFrameIdx = ((raw * (loopOpeningFrames.size - 1)).roundToInt())
                    .coerceIn(0, loopOpeningFrames.size - 1)
            }
        }

        // Collect active text items quantized to 4 crisp fade steps (cuts ARGB_8888 allocations by ~5x)
        val active = ArrayList<Pair<RenderItemSpec, Int>>(4)
        for (item in items) {
            if (item.text.isBlank()) continue
            val alpha = if (item.alwaysVisible) {
                1f
            } else if (timeMs in item.startMs..item.endMs) {
                computeFadeAlpha(timeMs, item.startMs, item.endMs, item.fadeMs)
            } else {
                0f
            }
            if (alpha > 0.05f) {
                val bucket = (alpha * 4f).roundToInt().coerceIn(1, 4)
                active.add(item to bucket)
            }
        }

        val gifBucket = gifRenderer?.getFrameBucket(timeMs) ?: -1L
        val loopBucket = if (loopFrameIdx >= 0) "$loopFrameIdx:${(loopAlpha * 8f).roundToInt()}" else ""

        if (gifRenderer == null && loopFrameIdx < 0 && active.isEmpty()) {
            val key = "__EMPTY__"
            if (lastCacheKey == key && lastBitmap != null) return lastBitmap!!
            val empty = makeTransparentBitmap()
            lastCacheKey = key
            lastBitmap = empty
            return empty
        }

        val keyBuilder = StringBuilder()
        if (gifBucket >= 0L) keyBuilder.append("g").append(gifBucket).append("|")
        if (loopBucket.isNotEmpty()) keyBuilder.append("l").append(loopBucket).append("|")
        for ((item, bucket) in active) {
            keyBuilder.append(item.id).append(':').append(bucket).append(',')
        }
        val cacheKey = keyBuilder.toString()

        if (cacheKey == lastCacheKey && lastBitmap != null) {
            return lastBitmap!!
        }

        // Allocate a fresh immutable bitmap ONLY when visual state changed so Media3
        // reliably detects the new object/texture without risking mutation during GL upload.
        val bmp = Bitmap.createBitmap(outWidth, outHeight, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(bmp)

        if (gifRenderer != null) {
            canvas.drawColor(Color.BLACK)
            gifRenderer.drawInto(canvas, timeMs)
            if (logoRegions.isNotEmpty()) {
                LogoRemovalBitmapHelper.applyInPlace(bmp, logoRegions)
            }
        }

        if (loopFrameIdx >= 0 && loopAlpha > 0.01f) {
            val frame = loopOpeningFrames[loopFrameIdx]
            val p = Paint(Paint.FILTER_BITMAP_FLAG).apply {
                alpha = (loopAlpha * 255f).roundToInt().coerceIn(0, 255)
            }
            val dest = RectF(0f, 0f, outWidth.toFloat(), outHeight.toFloat())
            canvas.drawBitmap(frame, null, dest, p)
        }

        for ((item, bucket) in active) {
            val alpha = bucket / 4f
            drawTextItem(canvas, item, alpha)
        }

        lastCacheKey = cacheKey
        lastBitmap = bmp
        return bmp
    }

    private fun computeFadeAlpha(timeMs: Long, startMs: Long, endMs: Long, fadeMs: Long): Float {
        val dur = (endMs - startMs).coerceAtLeast(1L)
        val effective = min(fadeMs, (dur * 0.45f).toLong())
        if (effective <= 10L) return 1f
        val fromStart = timeMs - startMs
        val toEnd = endMs - timeMs
        val linear = when {
            fromStart < effective -> fromStart.toFloat() / effective.toFloat()
            toEnd < effective -> toEnd.toFloat() / effective.toFloat()
            else -> 1f
        }.coerceIn(0f, 1f)
        return linear * linear * (3f - 2f * linear)
    }

    private fun isRtlText(text: String, pref: String): Boolean {
        return when (pref) {
            "rtl" -> true
            "ltr" -> false
            else -> rtlRegex.containsMatchIn(text)
        }
    }

    private fun shapePersianText(text: String, rtl: Boolean): String {
        if (!rtl) return text.trim()
        return text.split('\n').joinToString("\n") { line ->
            val t = line.trim()
            if (t.isEmpty()) "" else if (t.startsWith('\u200F')) t else "\u200F$t"
        }
    }

    private fun resolveTypeface(fontFamily: String, fontWeight: Int): Typeface {
        val isBold = fontWeight >= 600
        val assetFile = when (fontFamily) {
            "IranNastaliq" -> "IranNastaliq.ttf"
            "Gulzar" -> "Gulzar-Regular.ttf"
            "Noto Nastaliq Urdu" -> "NotoNastaliqUrdu-VF.ttf"
            "Aref Ruqaa" -> "ArefRuqaa-Regular.ttf"
            "Rakkas" -> "Rakkas-Regular.ttf"
            "Mirza" -> "Mirza-Regular.ttf"
            "Vazirmatn" -> if (isBold) "Vazirmatn-Bold.ttf" else "Vazirmatn-Regular.ttf"
            "Sahel" -> if (isBold) "Sahel-Bold.ttf" else "Sahel-Regular.ttf"
            "Shabnam" -> if (isBold) "Shabnam-Bold.ttf" else "Shabnam-Regular.ttf"
            "Samim" -> "Samim-Regular.ttf"
            "Lalezar" -> "Lalezar-Regular.ttf"
            "Parastoo" -> "Parastoo-VF.ttf"
            "Tanha" -> "Tanha-Regular.ttf"
            "Gandom" -> "Gandom-Regular.ttf"
            "Katibeh" -> "Katibeh-Regular.ttf"
            "Scheherazade New" -> "ScheherazadeNew-Regular.ttf"
            "Poppins" -> "Poppins-Bold.ttf"
            "Bebas Neue" -> "BebasNeue-Regular.ttf"
            "Playfair Display" -> "PlayfairDisplay-VF.ttf"
            "Dancing Script" -> "DancingScript-VF.ttf"
            "Great Vibes" -> "GreatVibes-Regular.ttf"
            else -> if (isBold) "Vazirmatn-Bold.ttf" else "Vazirmatn-Regular.ttf"
        }

        return typefaceCache.getOrPut(assetFile) {
            try {
                Typeface.createFromAsset(context.assets, "fonts/$assetFile")
            } catch (_: Throwable) {
                Typeface.create(Typeface.DEFAULT, if (isBold) Typeface.BOLD else Typeface.NORMAL)
            }
        }
    }

    private fun isCalligraphyFont(fontFamily: String): Boolean {
        return fontFamily == "IranNastaliq" ||
            fontFamily == "Gulzar" ||
            fontFamily == "Noto Nastaliq Urdu" ||
            fontFamily == "Aref Ruqaa"
    }

    private fun drawTextItem(canvas: Canvas, item: RenderItemSpec, alpha: Float) {
        val style = item.style
        val rtl = isRtlText(item.text, item.direction)
        val displayText = shapePersianText(item.text, rtl)
        if (displayText.isBlank()) return

        val fontSizePx = (style.fontSize * refScale * 1.15f).coerceIn(14f, outWidth * 0.25f)
        val textPaint = TextPaint(Paint.ANTI_ALIAS_FLAG or Paint.SUBPIXEL_TEXT_FLAG).apply {
            typeface = resolveTypeface(style.fontFamily, style.fontWeight)
            textSize = fontSizePx
            color = applyAlpha(style.textColor, alpha)
            if (style.textShadow) {
                val shadowRadius = (fontSizePx * 0.22f).coerceIn(2f, 18f)
                val shadowDy = (fontSizePx * 0.08f).coerceIn(1f, 8f)
                setShadowLayer(
                    shadowRadius,
                    0f,
                    shadowDy,
                    applyAlpha(Color.BLACK, alpha * 0.85f),
                )
            }
        }

        val maxLayoutWidth = (outWidth * 0.88f).roundToInt().coerceAtLeast(100)
        val lineMult = if (isCalligraphyFont(style.fontFamily)) 1.0f else 1.12f

        val layout = StaticLayout.Builder.obtain(
            displayText,
            0,
            displayText.length,
            textPaint,
            maxLayoutWidth,
        )
            .setAlignment(Layout.Alignment.ALIGN_CENTER)
            .setTextDirection(if (rtl) TextDirectionHeuristics.RTL else TextDirectionHeuristics.LTR)
            .setLineSpacing(0f, lineMult)
            .setIncludePad(true)
            .build()

        // Measure actual tight horizontal line width so background box wraps snugly around text
        var tightLineWidth = 0f
        for (i in 0 until layout.lineCount) {
            tightLineWidth = max(tightLineWidth, layout.getLineWidth(i))
        }
        val boxTextW = tightLineWidth.coerceIn(1f, maxLayoutWidth.toFloat())
        val extraVPad = if (isCalligraphyFont(style.fontFamily)) fontSizePx * 0.22f else 0f
        val padX = style.paddingX * refScale
        val padY = style.paddingY * refScale + extraVPad

        val totalBoxW = boxTextW + padX * 2f
        val totalBoxH = layout.height.toFloat() + padY * 2f

        val centerX = (item.posX * outWidth).coerceIn(totalBoxW / 2f, outWidth - totalBoxW / 2f)
        val centerY = (item.posY * outHeight).coerceIn(totalBoxH / 2f, outHeight - totalBoxH / 2f)

        val boxLeft = centerX - totalBoxW / 2f
        val boxTop = centerY - totalBoxH / 2f

        if (style.boxOpacity > 0.5f) {
            val boxPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
                color = applyAlpha(style.boxColor, (style.boxOpacity / 100f) * alpha)
            }
            val radius = style.borderRadius * refScale
            canvas.drawRoundRect(
                RectF(boxLeft, boxTop, boxLeft + totalBoxW, boxTop + totalBoxH),
                radius,
                radius,
                boxPaint,
            )
        }

        canvas.save()
        canvas.translate(centerX - maxLayoutWidth / 2f, boxTop + padY)
        layout.draw(canvas)
        canvas.restore()
    }

    private fun applyAlpha(color: Int, alpha: Float): Int {
        val a = (Color.alpha(color) * alpha.coerceIn(0f, 1f)).roundToInt().coerceIn(0, 255)
        return Color.argb(a, Color.red(color), Color.green(color), Color.blue(color))
    }

    companion object {
        fun parseHexColor(hex: String?, fallback: Int): Int {
            if (hex.isNullOrBlank()) return fallback
            return try {
                Color.parseColor(hex.trim())
            } catch (_: Throwable) {
                fallback
            }
        }

        private fun parseStyle(obj: JSONObject?): TextStyleSpec {
            if (obj == null) {
                return TextStyleSpec(
                    fontFamily = "Vazirmatn",
                    fontSize = 40f,
                    fontWeight = 600,
                    textColor = Color.WHITE,
                    textShadow = true,
                    boxColor = Color.parseColor("#09090b"),
                    boxOpacity = 55f,
                    paddingX = 28f,
                    paddingY = 11f,
                    borderRadius = 12f,
                )
            }
            return TextStyleSpec(
                fontFamily = obj.optString("fontFamily", "Vazirmatn"),
                fontSize = obj.optDouble("fontSize", 40.0).toFloat(),
                fontWeight = obj.optInt("fontWeight", 600),
                textColor = parseHexColor(obj.optString("textColor"), Color.WHITE),
                textShadow = obj.optBoolean("textShadow", true),
                boxColor = parseHexColor(obj.optString("boxColor"), Color.parseColor("#09090b")),
                boxOpacity = obj.optDouble("boxOpacity", 0.0).toFloat(),
                paddingX = obj.optDouble("paddingX", 26.0).toFloat(),
                paddingY = obj.optDouble("paddingY", 11.0).toFloat(),
                borderRadius = obj.optDouble("borderRadius", 12.0).toFloat(),
            )
        }

        fun parseItems(cues: JSONArray?, overlays: JSONArray?): List<RenderItemSpec> {
            val result = mutableListOf<RenderItemSpec>()
            if (cues != null) {
                for (i in 0 until cues.length()) {
                    val o = cues.optJSONObject(i) ?: continue
                    result.add(
                        RenderItemSpec(
                            id = o.optString("id", "cue-$i"),
                            text = o.optString("text", ""),
                            alwaysVisible = false,
                            startMs = o.optLong("startMs", 0L),
                            endMs = o.optLong("endMs", 0L),
                            posX = o.optDouble("posX", 0.5).toFloat().coerceIn(0.05f, 0.95f),
                            posY = o.optDouble("posY", 0.78).toFloat().coerceIn(0.05f, 0.95f),
                            direction = o.optString("direction", "auto"),
                            fadeMs = 120L,
                            style = parseStyle(o.optJSONObject("style")),
                        ),
                    )
                }
            }
            if (overlays != null) {
                for (i in 0 until overlays.length()) {
                    val o = overlays.optJSONObject(i) ?: continue
                    result.add(
                        RenderItemSpec(
                            id = o.optString("id", "ov-$i"),
                            text = o.optString("text", ""),
                            alwaysVisible = o.optBoolean("alwaysVisible", true),
                            startMs = o.optLong("startMs", 0L),
                            endMs = o.optLong("endMs", 0L),
                            posX = o.optDouble("posX", 0.5).toFloat().coerceIn(0.05f, 0.95f),
                            posY = o.optDouble("posY", 0.45).toFloat().coerceIn(0.05f, 0.95f),
                            direction = o.optString("direction", "auto"),
                            fadeMs = 200L,
                            style = parseStyle(o.optJSONObject("style")),
                        ),
                    )
                }
            }
            return result
        }
    }
}
