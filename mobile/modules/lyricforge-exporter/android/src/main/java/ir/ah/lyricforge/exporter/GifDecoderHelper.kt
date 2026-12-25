package ir.ah.lyricforge.exporter

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Movie
import android.graphics.PorterDuff
import android.net.Uri
import java.io.ByteArrayOutputStream

/**
 * Decodes animated GIFs universally on Android API 24–36 so they can be rendered
 * frame-accurately onto Media3 Transformer's Canvas OverlayEffect without needing FFmpeg.
 */
@Suppress("DEPRECATION")
class GifFrameRenderer(
    context: Context,
    uri: Uri,
    private val outWidth: Int,
    private val outHeight: Int,
) {
    private val movie: Movie?
    private val staticFallback: Bitmap?
    private val movieDurationMs: Int
    private var reusableBitmap: Bitmap? = null
    private var reusableCanvas: Canvas? = null

    init {
        val bytes = readBytes(context, uri)
        val decodedMovie = if (bytes != null) Movie.decodeByteArray(bytes, 0, bytes.size) else null
        if (decodedMovie != null && decodedMovie.width() > 0 && decodedMovie.height() > 0) {
            movie = decodedMovie
            movieDurationMs = if (decodedMovie.duration() > 0) decodedMovie.duration() else 1000
            staticFallback = null
        } else {
            movie = null
            movieDurationMs = 0
            staticFallback = if (bytes != null) BitmapFactory.decodeByteArray(bytes, 0, bytes.size) else null
        }
    }

    val isReady: Boolean
        get() = movie != null || staticFallback != null

    fun drawInto(canvas: Canvas, presentationTimeMs: Long) {
        val m = movie
        if (m != null) {
            val mw = m.width().coerceAtLeast(1)
            val mh = m.height().coerceAtLeast(1)
            val bmp = reusableBitmap ?: Bitmap.createBitmap(mw, mh, Bitmap.Config.ARGB_8888).also {
                reusableBitmap = it
                reusableCanvas = Canvas(it)
            }
            val c = reusableCanvas!!
            c.drawColor(Color.TRANSPARENT, PorterDuff.Mode.CLEAR)
            val t = ((presentationTimeMs % movieDurationMs) + movieDurationMs).toInt() % movieDurationMs
            m.setTime(t)
            m.draw(c, 0f, 0f)

            val scale = minOf(outWidth.toFloat() / mw, outHeight.toFloat() / mh)
            val dw = mw * scale
            val dh = mh * scale
            val left = (outWidth - dw) / 2f
            val top = (outHeight - dh) / 2f
            val dest = android.graphics.RectF(left, top, left + dw, top + dh)
            canvas.drawBitmap(bmp, null, dest, null)
            return
        }

        val fallback = staticFallback ?: return
        val fw = fallback.width.coerceAtLeast(1)
        val fh = fallback.height.coerceAtLeast(1)
        val scale = minOf(outWidth.toFloat() / fw, outHeight.toFloat() / fh)
        val dw = fw * scale
        val dh = fh * scale
        val left = (outWidth - dw) / 2f
        val top = (outHeight - dh) / 2f
        canvas.drawBitmap(fallback, null, android.graphics.RectF(left, top, left + dw, top + dh), null)
    }

    fun getFrameBucket(presentationTimeMs: Long): Long {
        if (movie == null) return 0L
        val t = ((presentationTimeMs % movieDurationMs) + movieDurationMs) % movieDurationMs
        // ~24fps bucket reduces redundant texture uploads while keeping GIF motion crisp
        return t / 42L
    }

    private fun readBytes(context: Context, uri: Uri): ByteArray? {
        return try {
            context.contentResolver.openInputStream(uri)?.use { input ->
                val out = ByteArrayOutputStream()
                val buf = ByteArray(16 * 1024)
                while (true) {
                    val read = input.read(buf)
                    if (read <= 0) break
                    out.write(buf, 0, read)
                }
                out.toByteArray()
            }
        } catch (_: Throwable) {
            null
        }
    }
}
