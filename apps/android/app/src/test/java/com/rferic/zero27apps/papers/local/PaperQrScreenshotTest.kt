package com.rferic.zero27apps.papers.local

import android.app.Application
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.RectF
import java.io.ByteArrayOutputStream
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/**
 * Reproduces real screenshot conditions for QR detection: a dense
 * black-on-white QR about 200 px wide inside a tall ~810×1800 phone
 * screenshot with coloured chrome, text around it and a wallet bar, saved as
 * JPEG like the gallery/attachment pipeline does.
 */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [35], application = Application::class)
class PaperQrScreenshotTest {
    @get:Rule
    val temp = TemporaryFolder()

    private val denseBoardingPass =
        "M1PEREZ/GARCIA JUAN E1BCN0137MAD1000123456789012345678901234567890" +
            "123456789012345678901234567890123456789012345678901234567890" +
            "12345678901234567890123456789012345678901234567890"

    /** Long wallet save link (over 500 chars): the densest realistic QR. */
    private val denseWalletLink =
        "https://pay.google.com/gp/v/save/" + "A1b2C3d4E5f6G7h8".repeat(30)

    private fun qrBitmap(
        content: String,
        size: Int,
        dark: Int = Color.BLACK,
        light: Int = Color.WHITE,
    ): Bitmap {
        val raw = PaperQrGenerator.render(content, size) ?: error("QR was not generated")
        if (dark == Color.BLACK && light == Color.WHITE) return raw
        val recolored = raw.copy(Bitmap.Config.ARGB_8888, true)
        for (y in 0 until recolored.height) {
            for (x in 0 until recolored.width) {
                recolored.setPixel(x, y, if (raw.getPixel(x, y) == Color.BLACK) dark else light)
            }
        }
        raw.recycle()
        return recolored
    }

    private fun screenshotJpeg(
        qr: Bitmap,
        qrLeft: Int,
        qrTop: Int,
        quality: Int = 75,
    ): ByteArray {
        val width = 810
        val height = 1800
        val canvasBitmap = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(canvasBitmap)
        canvas.drawColor(Color.rgb(238, 243, 251))
        val paint = Paint(Paint.ANTI_ALIAS_FLAG)

        // Blue app header with white title/menu bars.
        paint.color = Color.rgb(30, 91, 214)
        canvas.drawRect(0f, 0f, width.toFloat(), 260f, paint)
        paint.color = Color.rgb(228, 237, 255)
        canvas.drawRect(90f, 90f, 420f, 122f, paint)
        canvas.drawRect(620f, 88f, 740f, 124f, paint)
        canvas.drawRect(90f, 170f, 300f, 192f, paint)

        // White boarding-pass card.
        paint.color = Color.WHITE
        canvas.drawRoundRect(RectF(40f, 300f, 770f, 1500f), 28f, 28f, paint)
        paint.color = Color.rgb(210, 220, 238)
        canvas.drawRect(80f, 350f, 420f, 384f, paint)
        canvas.drawRect(80f, 408f, 300f, 430f, paint)

        // The QR itself.
        canvas.drawBitmap(qr, qrLeft.toFloat(), qrTop.toFloat(), null)

        // Text lines and dividers around and below the QR.
        paint.color = Color.rgb(70, 84, 110)
        canvas.drawRect(90f, qrTop + qr.height + 36f, 650f, qrTop + qr.height + 58f, paint)
        paint.color = Color.rgb(120, 132, 154)
        canvas.drawRect(90f, qrTop + qr.height + 76f, 540f, qrTop + qr.height + 94f, paint)
        paint.color = Color.rgb(224, 230, 242)
        canvas.drawRect(80f, 1300f, 730f, 1302f, paint)
        paint.color = Color.rgb(90, 102, 126)
        for (i in 0 until 4) {
            val y = 1330f + i * 34f
            canvas.drawRect(90f, y, 360f + (i % 2) * 180f, y + 18f, paint)
        }

        // Google Pay style action bar at the bottom.
        paint.color = Color.rgb(32, 33, 36)
        canvas.drawRoundRect(RectF(60f, 1580f, 750f, 1680f), 18f, 18f, paint)
        paint.color = Color.WHITE
        canvas.drawRect(230f, 1614f, 580f, 1646f, paint)

        val out = ByteArrayOutputStream()
        canvasBitmap.compress(Bitmap.CompressFormat.JPEG, quality, out)
        canvasBitmap.recycle()
        return out.toByteArray()
    }

    @Test
    fun `decodes a dense boarding pass QR inside a white blue JPEG screenshot`() {
        val content = denseBoardingPass
        val qr = qrBitmap(content, 200)
        val bytes = screenshotJpeg(qr, qrLeft = 305, qrTop = 480)
        qr.recycle()
        val decoded = PaperQrDecoder.decode(bytes)
        assertNotNull("dense QR inside screenshot was not detected", decoded)
        assertEquals(content, decoded)
    }

    @Test
    fun `decodes a dense 500-char wallet QR at 200 px inside the screenshot`() {
        val content = denseWalletLink
        val qr = qrBitmap(content, 200)
        val bytes = screenshotJpeg(qr, qrLeft = 305, qrTop = 480)
        qr.recycle()
        val decoded = PaperQrDecoder.decode(bytes)
        assertNotNull("dense wallet QR inside screenshot was not detected", decoded)
        assertEquals(content, decoded)
    }

    @Test
    fun `decodes a tiny dense QR through the bounded upscale fallback`() {
        val content = denseWalletLink
        val qr = qrBitmap(content, 130)
        val bytes = screenshotJpeg(qr, qrLeft = 340, qrTop = 515)
        qr.recycle()
        val decoded = PaperQrDecoder.decode(bytes)
        assertNotNull("tiny dense QR inside screenshot was not detected", decoded)
        assertEquals(content, decoded)
    }

    @Test
    fun `decodes a slightly blurred and rescaled dense QR inside the screenshot`() {
        val content = denseBoardingPass
        val original = qrBitmap(content, 400)
        val scaled = Bitmap.createScaledBitmap(original, 200, 200, true)
        original.recycle()
        val bytes = screenshotJpeg(scaled, qrLeft = 305, qrTop = 480)
        scaled.recycle()
        val decoded = PaperQrDecoder.decode(bytes)
        assertNotNull("rescaled dense QR inside screenshot was not detected", decoded)
        assertEquals(content, decoded)
    }

    @Test
    fun `decodes a lower contrast dense QR with strong JPEG compression`() {
        val content = denseBoardingPass
        val qr = qrBitmap(
            content,
            200,
            dark = Color.rgb(52, 56, 64),
            light = Color.rgb(244, 246, 250),
        )
        val bytes = screenshotJpeg(qr, qrLeft = 305, qrTop = 480, quality = 60)
        qr.recycle()
        val decoded = PaperQrDecoder.decode(bytes)
        assertNotNull("low contrast QR inside screenshot was not detected", decoded)
        assertEquals(content, decoded)
    }

    @Test
    fun `decodes a smaller 160 px dense QR inside the screenshot`() {
        val content = denseBoardingPass
        val qr = qrBitmap(content, 160)
        val bytes = screenshotJpeg(qr, qrLeft = 325, qrTop = 500)
        qr.recycle()
        val decoded = PaperQrDecoder.decode(bytes)
        assertNotNull("small dense QR inside screenshot was not detected", decoded)
        assertEquals(content, decoded)
    }

    @Test
    fun `the encrypted store flags a screenshot and decodes its QR actions later`() = runBlocking {
        paperTestsUseSunJce()
        val filesDir = temp.newFolder("files")
        val content = denseWalletLink
        val qr = qrBitmap(content, 200)
        val bytes = screenshotJpeg(qr, qrLeft = 305, qrTop = 480)
        qr.recycle()
        val store = PaperAttachmentStore(
            filesDir = filesDir,
            crypto = FakeUnlockableCrypto(),
            authenticator = FakeAuthenticator(),
        )
        val added = store.add(
            "doc-1",
            PaperAttachmentInput(PaperAttachmentMimes.JPEG, bytes, "vueling.png"),
        )
        assertTrue("screenshot was not flagged as QR", added.qr)
        val stored = store.readAttachment(added.attachmentId)
        try {
            assertEquals(content, PaperQrDecoder.decode(stored.bytes))
        } finally {
            stored.bytes.fill(0)
        }
    }
}
