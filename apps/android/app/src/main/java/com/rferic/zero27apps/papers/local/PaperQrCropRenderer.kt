package com.rferic.zero27apps.papers.local

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Rect
import android.graphics.RectF
import kotlin.math.ceil
import kotlin.math.floor
import kotlin.math.min

/** Where the enlarged QR bitmap came from. */
enum class PaperQrEnlargedSource {
    /** The original image cropped to the detected code with its quiet zone. */
    ORIGINAL_CROP,

    /** A fresh black-on-white QR encoded from the decoded payload. */
    REGENERATED,

    /** The unchanged original image, only used if regenerating failed. */
    ORIGINAL_IMAGE,
}

data class PaperQrEnlargedImage(
    val bitmap: Bitmap,
    val source: PaperQrEnlargedSource,
)

/**
 * Builds the bitmap shown by the enlarged QR dialog. When the original
 * attachment bitmap and its persisted crop rect are available, the original
 * pixels are cropped and scaled (anti-aliased, preserving aspect ratio) into a
 * square whose background matches the crop corners, so custom colors, logos or
 * code formats in the image look like the original code. Otherwise it falls
 * back to a freshly generated QR from the decoded payload.
 */
object PaperQrCropRenderer {
    fun render(
        content: String,
        originalBitmap: Bitmap?,
        crop: PaperQrCrop?,
        size: Int = PaperQrGenerator.DEFAULT_SIZE,
    ): PaperQrEnlargedImage? {
        if (size <= 0) return null
        if (originalBitmap != null && !originalBitmap.isRecycled && crop != null) {
            cropAndScale(originalBitmap, crop, size)?.let { bitmap ->
                return PaperQrEnlargedImage(bitmap, PaperQrEnlargedSource.ORIGINAL_CROP)
            }
        }
        PaperQrGenerator.render(content, size)?.let { bitmap ->
            return PaperQrEnlargedImage(bitmap, PaperQrEnlargedSource.REGENERATED)
        }
        if (originalBitmap != null && !originalBitmap.isRecycled) {
            return PaperQrEnlargedImage(originalBitmap, PaperQrEnlargedSource.ORIGINAL_IMAGE)
        }
        return null
    }

    /** Crops the normalized rect and fits it inside a crisp `size x size` square. */
    fun cropAndScale(
        bitmap: Bitmap,
        crop: PaperQrCrop,
        size: Int = PaperQrGenerator.DEFAULT_SIZE,
    ): Bitmap? {
        if (size <= 0 || bitmap.isRecycled || bitmap.width <= 0 || bitmap.height <= 0) return null
        val safe = crop.sanitized() ?: return null
        val left = floor(safe.left * bitmap.width).toInt().coerceIn(0, bitmap.width - 1)
        val top = floor(safe.top * bitmap.height).toInt().coerceIn(0, bitmap.height - 1)
        val right = ceil(safe.right * bitmap.width).toInt().coerceIn(left + 1, bitmap.width)
        val bottom = ceil(safe.bottom * bitmap.height).toInt().coerceIn(top + 1, bitmap.height)
        val cropWidth = right - left
        val cropHeight = bottom - top
        if (cropWidth <= 0 || cropHeight <= 0) return null
        val cropped = try {
            Bitmap.createBitmap(bitmap, left, top, cropWidth, cropHeight)
        } catch (_: Exception) {
            return null
        }
        return try {
            val output = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888)
            val canvas = Canvas(output)
            canvas.drawColor(backgroundFor(cropped))
            val scale = min(size.toFloat() / cropWidth, size.toFloat() / cropHeight)
            val drawWidth = cropWidth * scale
            val drawHeight = cropHeight * scale
            val offsetX = (size - drawWidth) / 2f
            val offsetY = (size - drawHeight) / 2f
            val paint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG).apply {
                isFilterBitmap = true
                isAntiAlias = true
                isDither = true
            }
            canvas.drawBitmap(
                cropped,
                Rect(0, 0, cropWidth, cropHeight),
                RectF(offsetX, offsetY, offsetX + drawWidth, offsetY + drawHeight),
                paint,
            )
            output
        } catch (_: Exception) {
            null
        } catch (_: OutOfMemoryError) {
            null
        } finally {
            if (cropped !== bitmap) cropped.recycle()
        }
    }

    /** Matches the letterbox to the crop edges so light and dark codes both blend in. */
    private fun backgroundFor(bitmap: Bitmap): Int {
        val corners = intArrayOf(
            bitmap.getPixel(0, 0),
            bitmap.getPixel(bitmap.width - 1, 0),
            bitmap.getPixel(0, bitmap.height - 1),
            bitmap.getPixel(bitmap.width - 1, bitmap.height - 1),
        )
        var red = 0
        var green = 0
        var blue = 0
        for (pixel in corners) {
            if (Color.alpha(pixel) < 255) return Color.WHITE
            red += Color.red(pixel)
            green += Color.green(pixel)
            blue += Color.blue(pixel)
        }
        val count = corners.size
        return Color.rgb(red / count, green / count, blue / count)
    }
}
