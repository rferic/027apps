package com.rferic.zero27apps.papers.local

import android.app.Application
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.RectF
import com.google.zxing.BarcodeFormat
import com.google.zxing.EncodeHintType
import com.google.zxing.aztec.AztecWriter
import com.google.zxing.common.BitMatrix
import java.io.ByteArrayOutputStream
import kotlin.random.Random
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/**
 * Reproduces the Vueling boarding pass screenshot shape: an Aztec code (the
 * format IATA boarding passes use) about 220 px wide in the lower right of a
 * tall 816×1600 JPEG screenshot with a blue header, a white card, text bars
 * and a Google Pay bar. The payload is a synthetic BCBP string, never the
 * owner's real screenshot.
 */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [35], application = Application::class)
class PaperQrAztecScreenshotTest {
    @get:Rule
    val temp = TemporaryFolder()

    private val bcbpPayload =
        "M1TEST/PASSENGER E1BCN0137MAD1000" + "0123456789".repeat(10)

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

    private fun aztecBitmap(content: String, size: Int): Bitmap {
        val matrix = AztecWriter().encode(
            content,
            BarcodeFormat.AZTEC,
            size,
            size,
            mapOf(
                EncodeHintType.CHARACTER_SET to "UTF-8",
                EncodeHintType.MARGIN to 2,
            ),
        )
        return bitMatrixBitmap(matrix)
    }

    private fun qrBitmap(content: String, size: Int): Bitmap =
        PaperQrGenerator.render(content, size) ?: error("QR was not generated")

    private fun screenshotJpeg(
        code: Bitmap,
        codeLeft: Int,
        codeTop: Int,
        quality: Int = 80,
    ): ByteArray {
        val width = 816
        val height = 1600
        val canvasBitmap = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(canvasBitmap)
        canvas.drawColor(Color.rgb(238, 243, 251))
        val paint = Paint(Paint.ANTI_ALIAS_FLAG)

        // Blue app header with white title/menu bars.
        paint.color = Color.rgb(30, 91, 214)
        canvas.drawRect(0f, 0f, width.toFloat(), 220f, paint)
        paint.color = Color.rgb(228, 237, 255)
        canvas.drawRect(70f, 80f, 360f, 112f, paint)
        canvas.drawRect(640f, 78f, 750f, 114f, paint)
        canvas.drawRect(70f, 150f, 280f, 172f, paint)

        // White boarding-pass card with dense text-like bars around the code.
        paint.color = Color.WHITE
        canvas.drawRoundRect(RectF(30f, 260f, 786f, 1460f), 28f, 28f, paint)
        paint.color = Color.rgb(210, 220, 238)
        canvas.drawRect(70f, 310f, 430f, 344f, paint)
        paint.color = Color.rgb(70, 84, 110)
        for (i in 0 until 6) {
            val y = 380f + i * 36f
            canvas.drawRect(70f, y, 300f + (i % 2) * 180f, y + 18f, paint)
        }
        paint.color = Color.rgb(224, 230, 242)
        canvas.drawRect(70f, 880f, 746f, 882f, paint)

        // The Aztec code itself, lower right like the real boarding pass.
        canvas.drawBitmap(code, codeLeft.toFloat(), codeTop.toFloat(), null)

        // Text lines and dividers below the code.
        paint.color = Color.rgb(120, 132, 154)
        for (i in 0 until 4) {
            val y = 1290f + i * 32f
            canvas.drawRect(70f, y, 340f + (i % 2) * 160f, y + 16f, paint)
        }

        // Google Pay style action bar at the bottom.
        paint.color = Color.rgb(32, 33, 36)
        canvas.drawRoundRect(RectF(60f, 1500f, 756f, 1590f), 18f, 18f, paint)
        paint.color = Color.WHITE
        canvas.drawRect(230f, 1532f, 586f, 1562f, paint)

        val out = ByteArrayOutputStream()
        canvasBitmap.compress(Bitmap.CompressFormat.JPEG, quality, out)
        canvasBitmap.recycle()
        return out.toByteArray()
    }

    @Test
    fun `decodes an Aztec boarding pass code in a tall JPEG screenshot`() {
        val code = aztecBitmap(bcbpPayload, 220)
        val bytes = screenshotJpeg(code, codeLeft = 470, codeTop = 920)
        code.recycle()

        val decoded = PaperQrDecoder.decode(bytes)
        assertNotNull("Aztec code inside the screenshot was not detected", decoded)
        assertEquals(bcbpPayload, decoded)
        assertTrue(PaperQrDecoder.containsQr(bytes))

        val classified = PaperQrClassifier.classify(decoded!!)
        assertEquals(PaperQrKind.TEXT, classified.kind)
        assertTrue(classified.isBoardingPass)
        assertFalse(classified.isOpenable)
        assertFalse(classified.canAddToWallet)
    }

    @Test
    fun `store auto-detects an Aztec screenshot without the QR type toggle`() = runBlocking {
        paperTestsUseSunJce()
        val filesDir = temp.newFolder("files")
        val code = aztecBitmap(bcbpPayload, 220)
        val bytes = screenshotJpeg(code, codeLeft = 470, codeTop = 920)
        code.recycle()
        val store = PaperAttachmentStore(
            filesDir = filesDir,
            crypto = FakeUnlockableCrypto(),
            authenticator = FakeAuthenticator(),
        )
        val added = store.add(
            "doc-1",
            PaperAttachmentInput(PaperAttachmentMimes.JPEG, bytes, "boarding-pass.jpg"),
        )
        assertTrue("Aztec screenshot was not flagged automatically", added.qr)
        val stored = store.readAttachment(added.attachmentId)
        try {
            assertEquals(bcbpPayload, PaperQrDecoder.decode(stored.bytes))
        } finally {
            stored.bytes.fill(0)
        }
    }

    @Test
    fun `still decodes a QR code in the same screenshot shape`() {
        val content = "https://example.com/ticket/ABC-123"
        val qr = qrBitmap(content, 220)
        val bytes = screenshotJpeg(qr, codeLeft = 470, codeTop = 920)
        qr.recycle()
        assertEquals(content, PaperQrDecoder.decode(bytes))
    }

    @Test
    fun `returns null without crashing on a large noisy screenshot`() {
        val width = 816
        val height = 1600
        val random = Random(42)
        val pixels = IntArray(width * height) {
            val value = random.nextInt(256)
            Color.rgb(value, value, value)
        }
        val bitmap = Bitmap.createBitmap(pixels, width, height, Bitmap.Config.ARGB_8888)
        val out = ByteArrayOutputStream()
        assertTrue(bitmap.compress(Bitmap.CompressFormat.PNG, 100, out))
        bitmap.recycle()
        assertNull(PaperQrDecoder.decode(out.toByteArray()))
    }
}
