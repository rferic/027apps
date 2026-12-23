package com.rferic.zero27apps.papers.local

import android.app.Application
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.Rect
import com.google.zxing.BarcodeFormat
import com.google.zxing.EncodeHintType
import com.google.zxing.aztec.AztecWriter
import com.google.zxing.common.BitMatrix
import com.google.zxing.datamatrix.DataMatrixWriter
import com.google.zxing.pdf417.PDF417Writer
import java.io.ByteArrayOutputStream
import kotlin.math.abs
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [35], application = Application::class)
class PaperQrCropTest {
    private fun pngBytes(bitmap: Bitmap): ByteArray {
        val out = ByteArrayOutputStream()
        assertTrue(bitmap.compress(Bitmap.CompressFormat.PNG, 100, out))
        return out.toByteArray()
    }

    private fun bitMatrixBitmap(matrix: BitMatrix): Bitmap {
        val width = matrix.width
        val height = matrix.height
        val pixels = IntArray(width * height)
        for (y in 0 until height) {
            val row = y * width
            for (x in 0 until width) {
                pixels[row + x] = if (matrix[x, y]) Color.BLACK else Color.WHITE
            }
        }
        return Bitmap.createBitmap(pixels, width, height, Bitmap.Config.ARGB_8888)
    }

    private fun darkBounds(bitmap: Bitmap): Rect? {
        var left = bitmap.width
        var top = bitmap.height
        var right = -1
        var bottom = -1
        for (y in 0 until bitmap.height) {
            for (x in 0 until bitmap.width) {
                val pixel = bitmap.getPixel(x, y)
                val luminance = (Color.red(pixel) + Color.green(pixel) + Color.blue(pixel)) / 3
                if (Color.alpha(pixel) > 0 && luminance < 200) {
                    if (x < left) left = x
                    if (y < top) top = y
                    if (x > right) right = x
                    if (y > bottom) bottom = y
                }
            }
        }
        if (right < left || bottom < top) return null
        return Rect(left, top, right + 1, bottom + 1)
    }

    private fun placedCanvas(
        code: Bitmap,
        canvasWidth: Int,
        canvasHeight: Int,
        left: Int,
        top: Int,
        background: Int = Color.WHITE,
    ): Bitmap {
        val canvas = Bitmap.createBitmap(canvasWidth, canvasHeight, Bitmap.Config.ARGB_8888)
        canvas.eraseColor(background)
        Canvas(canvas).drawBitmap(code, left.toFloat(), top.toFloat(), null)
        return canvas
    }

    private fun assertCropCoversCode(
        crop: PaperQrCrop,
        code: Bitmap,
        canvasWidth: Int,
        canvasHeight: Int,
        left: Int,
        top: Int,
    ) {
        val dark = darkBounds(code) ?: error("code has no dark pixels")
        val darkLeft = (left + dark.left).toFloat() / canvasWidth
        val darkTop = (top + dark.top).toFloat() / canvasHeight
        val darkRight = (left + dark.right).toFloat() / canvasWidth
        val darkBottom = (top + dark.bottom).toFloat() / canvasHeight
        val tolerance = 0.02f
        assertTrue("crop left ${crop.left} must cover $darkLeft", crop.left <= darkLeft + tolerance)
        assertTrue("crop top ${crop.top} must cover $darkTop", crop.top <= darkTop + tolerance)
        assertTrue("crop right ${crop.right} must cover $darkRight", crop.right >= darkRight - tolerance)
        assertTrue("crop bottom ${crop.bottom} must cover $darkBottom", crop.bottom >= darkBottom - tolerance)
        val symbolWidth = darkRight - darkLeft
        val symbolHeight = darkBottom - darkTop
        val symbolMax = maxOf(symbolWidth, symbolHeight)
        assertTrue("crop should add a bounded quiet zone", crop.left >= darkLeft - symbolMax * 0.35f)
        assertTrue("crop should add a bounded quiet zone", crop.top >= darkTop - symbolMax * 0.35f)
        assertTrue("crop should add a bounded quiet zone", crop.right <= darkRight + symbolMax * 0.35f)
        assertTrue("crop should add a bounded quiet zone", crop.bottom <= darkBottom + symbolMax * 0.35f)
        assertTrue("crop should not be the whole image", crop.right - crop.left < 0.95f)
    }

    @Test
    fun `QR detection stores a normalized crop with quiet zone around the code`() {
        val content = "https://example.com/ticket/ABC-123"
        val code = PaperQrGenerator.render(content, 200) ?: error("QR was not generated")
        val left = 250
        val top = 420
        val canvasWidth = 600
        val canvasHeight = 900
        val canvas = placedCanvas(code, canvasWidth, canvasHeight, left, top)

        val fromBitmap = PaperQrDecoder.detect(canvas)
        assertEquals(content, fromBitmap?.text)
        val crop = fromBitmap?.crop
        assertNotNull("crop was not detected", crop)
        assertCropCoversCode(crop!!, code, canvasWidth, canvasHeight, left, top)
        assertEquals(0, crop.rotation)

        val fromBytes = PaperQrDecoder.detect(pngBytes(canvas))
        assertEquals(content, fromBytes?.text)
        val bytesCrop = fromBytes?.crop ?: error("crop was not detected from bytes")
        assertTrue(abs(bytesCrop.left - crop.left) < 0.01f)
        assertTrue(abs(bytesCrop.bottom - crop.bottom) < 0.01f)
    }

    @Test
    fun `rotated QR crop is mapped back to original image coordinates and orientation`() {
        val content = "https://example.com/ticket/ROTATED"
        val upright = PaperQrGenerator.render(content, 260) ?: error("QR was not generated")
        val matrix = Matrix().apply { postRotate(90f) }
        val rotated = Bitmap.createBitmap(upright, 0, 0, upright.width, upright.height, matrix, true)
        upright.recycle()
        val left = 160
        val top = 620
        val canvasWidth = 800
        val canvasHeight = 1100
        val canvas = placedCanvas(rotated, canvasWidth, canvasHeight, left, top)

        val detection = PaperQrDecoder.detect(canvas)
        assertEquals(content, detection?.text)
        val crop = detection?.crop
        assertNotNull("rotated QR crop was not detected", crop)
        assertCropCoversCode(crop!!, rotated, canvasWidth, canvasHeight, left, top)
        assertTrue(crop.rotation in setOf(0, 90, 180, 270))
    }

    private fun scaledBitmap(matrix: BitMatrix, factor: Int): Bitmap {
        val raw = bitMatrixBitmap(matrix)
        val scaled = Bitmap.createScaledBitmap(raw, raw.width * factor, raw.height * factor, false)
        raw.recycle()
        return scaled
    }

    @Test
    fun `Aztec Data Matrix and PDF417 detections also store a crop`() {
        val aztecContent = "M1TEST/PASSENGER E1BCN0137MAD1000" + "0123456789".repeat(8)
        val cases = listOf(
            Triple(
                aztecContent,
                BarcodeFormat.AZTEC,
                bitMatrixBitmap(
                    AztecWriter().encode(
                        aztecContent,
                        BarcodeFormat.AZTEC,
                        220,
                        220,
                        mapOf(EncodeHintType.CHARACTER_SET to "UTF-8", EncodeHintType.MARGIN to 2),
                    ),
                ),
            ),
            Triple(
                "DM-TEST-123",
                BarcodeFormat.DATA_MATRIX,
                scaledBitmap(
                    DataMatrixWriter().encode(
                        "DM-TEST-123",
                        BarcodeFormat.DATA_MATRIX,
                        0,
                        0,
                        mapOf(EncodeHintType.MARGIN to 2),
                    ),
                    6,
                ),
            ),
            Triple(
                "PDF417-TEST-456",
                BarcodeFormat.PDF_417,
                scaledBitmap(
                    PDF417Writer().encode(
                        "PDF417-TEST-456",
                        BarcodeFormat.PDF_417,
                        0,
                        0,
                        mapOf(EncodeHintType.MARGIN to 2),
                    ),
                    3,
                ),
            ),
        )
        for ((content, format, code) in cases) {
            val canvasWidth = 760
            val canvasHeight = 980
            val left = 140
            val top = 320
            val canvas = placedCanvas(code, canvasWidth, canvasHeight, left, top)
            val detection = PaperQrDecoder.detect(canvas)
            assertEquals("$format did not decode the payload", content, detection?.text)
            val crop = detection?.crop
            assertNotNull("$format did not report a crop", crop)
            assertCropCoversCode(crop!!, code, canvasWidth, canvasHeight, left, top)
            code.recycle()
            canvas.recycle()
        }
    }

    @Test
    fun `enlarged view prefers the original colored crop over a regenerated QR`() {
        val content = "https://example.com/ticket/42"
        val navy = Color.rgb(20, 40, 120)
        val yellow = Color.rgb(255, 220, 80)
        val raw = PaperQrGenerator.render(content, 420) ?: error("QR was not generated")
        val colored = raw.copy(Bitmap.Config.ARGB_8888, true)
        for (y in 0 until raw.height) {
            for (x in 0 until raw.width) {
                colored.setPixel(x, y, if (raw.getPixel(x, y) == Color.BLACK) navy else yellow)
            }
        }
        raw.recycle()
        val canvas = placedCanvas(colored, 900, 1200, 240, 380, Color.rgb(236, 240, 248))
        val detection = PaperQrDecoder.detect(canvas)
        assertEquals(content, detection?.text)
        val crop = detection?.crop
        assertNotNull("colored QR crop was not detected", crop)

        val enlarged = PaperQrCropRenderer.render(content, canvas, crop)
        assertNotNull(enlarged)
        assertEquals(PaperQrEnlargedSource.ORIGINAL_CROP, enlarged!!.source)
        assertEquals(PaperQrGenerator.DEFAULT_SIZE, enlarged.bitmap.width)
        assertEquals(PaperQrGenerator.DEFAULT_SIZE, enlarged.bitmap.height)

        var navyPixels = 0
        var yellowPixels = 0
        var blackPixels = 0
        for (y in 0 until enlarged.bitmap.height step 2) {
            for (x in 0 until enlarged.bitmap.width step 2) {
                val pixel = enlarged.bitmap.getPixel(x, y)
                if (abs(Color.red(pixel) - 20) < 45 && abs(Color.green(pixel) - 40) < 45 && abs(Color.blue(pixel) - 120) < 55) {
                    navyPixels++
                }
                if (abs(Color.red(pixel) - 255) < 45 && abs(Color.green(pixel) - 220) < 45 && abs(Color.blue(pixel) - 80) < 55) {
                    yellowPixels++
                }
                if (pixel == Color.BLACK) blackPixels++
            }
        }
        assertTrue("original navy modules were not preserved", navyPixels > 200)
        assertTrue("original yellow background was not preserved", yellowPixels > 200)
        assertEquals("regenerated black pixels must not appear", 0, blackPixels)

        colored.recycle()
        canvas.recycle()
        enlarged.bitmap.recycle()
    }

    @Test
    fun `enlarged view falls back to regenerated QR without a usable crop`() {
        val content = "https://example.com/ticket/42"
        val original = Bitmap.createBitmap(400, 400, Bitmap.Config.ARGB_8888)
        original.eraseColor(Color.rgb(20, 40, 120))

        val noCrop = PaperQrCropRenderer.render(content, original, null)
        assertNotNull(noCrop)
        assertEquals(PaperQrEnlargedSource.REGENERATED, noCrop!!.source)
        assertEquals(PaperQrGenerator.DEFAULT_SIZE, noCrop.bitmap.width)
        noCrop.bitmap.recycle()

        val invalidCrop = PaperQrCrop(0.5f, 0.5f, 0.5f, 0.9f)
        val invalid = PaperQrCropRenderer.render(content, original, invalidCrop)
        assertNotNull(invalid)
        assertEquals(PaperQrEnlargedSource.REGENERATED, invalid!!.source)
        invalid.bitmap.recycle()

        val noBitmap = PaperQrCropRenderer.render(content, null, PaperQrCrop(0.1f, 0.1f, 0.9f, 0.9f))
        assertNotNull(noBitmap)
        assertEquals(PaperQrEnlargedSource.REGENERATED, noBitmap!!.source)
        noBitmap.bitmap.recycle()

        assertNull(PaperQrCropRenderer.render("", null, null))
        original.recycle()
    }

    @Test
    fun `crop scaling fits inside a square without distortion and matches edge background`() {
        val source = Bitmap.createBitmap(400, 200, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(source)
        val paint = Paint()
        paint.color = Color.RED
        canvas.drawRect(0f, 0f, 200f, 200f, paint)
        paint.color = Color.BLUE
        canvas.drawRect(200f, 0f, 400f, 200f, paint)

        val output = PaperQrCropRenderer.cropAndScale(source, PaperQrCrop(0f, 0f, 1f, 1f), 200)
        assertNotNull(output)
        assertEquals(200, output!!.width)
        assertEquals(200, output.height)
        val midY = 100
        assertTrue(Color.red(output.getPixel(50, midY)) > 200)
        assertTrue(Color.blue(output.getPixel(150, midY)) > 200)
        // 2:1 crop fitted inside 200x200 draws only the middle 100 px tall.
        val background = output.getPixel(100, 10)
        assertTrue(Color.red(background) in 100..160)
        assertTrue(Color.blue(background) in 100..160)
        val topInside = output.getPixel(50, 60)
        assertTrue(Color.red(topInside) > 200)
        val bottomOutside = output.getPixel(50, 160)
        assertTrue(Color.red(bottomOutside) in 100..160)
        output.recycle()
        source.recycle()
    }
}
