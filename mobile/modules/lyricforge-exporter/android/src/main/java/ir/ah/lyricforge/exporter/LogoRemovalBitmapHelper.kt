package ir.ah.lyricforge.exporter

import android.graphics.Bitmap
import android.graphics.Color
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/**
 * Fast CPU fallback for applying logo removal ("delogo" & "blur") directly onto Bitmaps:
 * used for animated GIF frames and pre-decoded seamless loop crossfade opening frames so
 * logos stay cleanly hidden throughout the entire video.
 */
object LogoRemovalBitmapHelper {
    fun applyInPlace(bitmap: Bitmap, regions: List<LogoRegionSpec>) {
        if (regions.isEmpty() || !bitmap.isMutable) return
        val w = bitmap.width
        val h = bitmap.height
        if (w < 4 || h < 4) return

        for (r in regions) {
            if (r.mode == "blur") {
                applyBlur(bitmap, w, h, r)
            } else {
                applyDelogo(bitmap, w, h, r)
            }
        }
    }

    private fun applyDelogo(bmp: Bitmap, w: Int, h: Int, r: LogoRegionSpec) {
        val rx = (r.x * w).roundToInt().coerceIn(0, w - 2)
        val ry = (r.y * h).roundToInt().coerceIn(0, h - 2)
        val rw = (r.width * w).roundToInt().coerceIn(2, w - rx)
        val rh = (r.height * h).roundToInt().coerceIn(2, h - ry)

        val pad = 2
        val sx = max(0, rx - pad)
        val sy = max(0, ry - pad)
        val ex = min(w, rx + rw + pad)
        val ey = min(h, ry + rh + pad)
        val sw = ex - sx
        val sh = ey - sy

        val pixels = IntArray(sw * sh)
        bmp.getPixels(pixels, 0, sw, sx, sy, sw, sh)

        val ox = rx - sx
        val oy = ry - sy
        val hasL = ox >= 1
        val hasR = ox + rw < sw
        val hasT = oy >= 1
        val hasB = oy + rh < sh
        if (!hasL && !hasR && !hasT && !hasB) return

        fun sampleRgb(x: Int, y: Int): IntArray {
            val px = x.coerceIn(0, sw - 1)
            val py = y.coerceIn(0, sh - 1)
            val c = pixels[py * sw + px]
            return intArrayOf(Color.red(c), Color.green(c), Color.blue(c))
        }

        val topR = IntArray(rw); val topG = IntArray(rw); val topB = IntArray(rw)
        val botR = IntArray(rw); val botG = IntArray(rw); val botB = IntArray(rw)
        val lefR = IntArray(rh); val lefG = IntArray(rh); val lefB = IntArray(rh)
        val rigR = IntArray(rh); val rigG = IntArray(rh); val rigB = IntArray(rh)

        if (hasT) for (ix in 0 until rw) { val c = sampleRgb(ox + ix, oy - 1); topR[ix] = c[0]; topG[ix] = c[1]; topB[ix] = c[2] }
        if (hasB) for (ix in 0 until rw) { val c = sampleRgb(ox + ix, oy + rh); botR[ix] = c[0]; botG[ix] = c[1]; botB[ix] = c[2] }
        if (hasL) for (iy in 0 until rh) { val c = sampleRgb(ox - 1, oy + iy); lefR[iy] = c[0]; lefG[iy] = c[1]; lefB[iy] = c[2] }
        if (hasR) for (iy in 0 until rh) { val c = sampleRgb(ox + rw, oy + iy); rigR[iy] = c[0]; rigG[iy] = c[1]; rigB[iy] = c[2] }

        val strength01 = (r.strength / 100f).coerceIn(0.2f, 1f)
        val feather = max(2f, min(min(rw, rh) * 0.22f, (1f - strength01 * 0.55f) * 16f + 3f))

        for (iy in 0 until rh) {
            val dT = (iy + 1).toDouble()
            val dB = (rh - iy).toDouble()
            for (ix in 0 until rw) {
                val dL = (ix + 1).toDouble()
                val dR = (rw - ix).toDouble()
                val wL = if (hasL) dR * dT * dB else 0.0
                val wR = if (hasR) dL * dT * dB else 0.0
                val wT = if (hasT) dB * dL * dR else 0.0
                val wB = if (hasB) dT * dL * dR else 0.0
                val sum = wL + wR + wT + wB
                if (sum <= 0.0) continue

                val estR = ((lefR[iy] * wL + rigR[iy] * wR + topR[ix] * wT + botR[ix] * wB) / sum).toFloat()
                val estG = ((lefG[iy] * wL + rigG[iy] * wR + topG[ix] * wT + botG[ix] * wB) / sum).toFloat()
                val estB = ((lefB[iy] * wL + rigB[iy] * wR + topB[ix] * wT + botB[ix] * wB) / sum).toFloat()

                val minEdge = min(
                    min(if (hasL) dL.toFloat() else rw.toFloat(), if (hasR) dR.toFloat() else rw.toFloat()),
                    min(if (hasT) dT.toFloat() else rh.toFloat(), if (hasB) dB.toFloat() else rh.toFloat()),
                )
                val f = (minEdge / feather).coerceIn(0f, 1f)
                val blend = f * f * (3f - 2f * f)

                val idx = (oy + iy) * sw + (ox + ix)
                val orig = pixels[idx]
                val nr = (Color.red(orig) * (1f - blend) + estR * blend).roundToInt().coerceIn(0, 255)
                val ng = (Color.green(orig) * (1f - blend) + estG * blend).roundToInt().coerceIn(0, 255)
                val nb = (Color.blue(orig) * (1f - blend) + estB * blend).roundToInt().coerceIn(0, 255)
                pixels[idx] = Color.argb(Color.alpha(orig), nr, ng, nb)
            }
        }

        bmp.setPixels(pixels, 0, sw, sx, sy, sw, sh)
    }

    private fun applyBlur(bmp: Bitmap, w: Int, h: Int, r: LogoRegionSpec) {
        val rx = (r.x * w).roundToInt().coerceIn(0, w - 2)
        val ry = (r.y * h).roundToInt().coerceIn(0, h - 2)
        val rw = (r.width * w).roundToInt().coerceIn(2, w - rx)
        val rh = (r.height * h).roundToInt().coerceIn(2, h - ry)

        val strength01 = (r.strength / 100f).coerceIn(0.1f, 1f)
        val div = 3f + strength01 * 12f
        val smallW = max(2, (rw / div).roundToInt())
        val smallH = max(2, (rh / div).roundToInt())

        val crop = Bitmap.createBitmap(bmp, rx, ry, rw, rh)
        val down = Bitmap.createScaledBitmap(crop, smallW, smallH, true)
        val up = Bitmap.createScaledBitmap(down, rw, rh, true)

        val canvas = android.graphics.Canvas(bmp)
        val path = android.graphics.Path()
        val rad = min(rw, rh) * 0.16f
        path.addRoundRect(
            android.graphics.RectF(rx.toFloat(), ry.toFloat(), (rx + rw).toFloat(), (ry + rh).toFloat()),
            rad,
            rad,
            android.graphics.Path.Direction.CW,
        )
        canvas.save()
        canvas.clipPath(path)
        canvas.drawBitmap(up, rx.toFloat(), ry.toFloat(), android.graphics.Paint(android.graphics.Paint.FILTER_BITMAP_FLAG))
        canvas.restore()

        if (up !== down && up !== crop) up.recycle()
        if (down !== crop) down.recycle()
        crop.recycle()
    }
}
