package com.rferic.zero27apps.papers.local

import android.app.Application
import android.graphics.Bitmap
import android.graphics.Color
import android.graphics.Matrix
import java.io.ByteArrayOutputStream
import java.io.File
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [35], application = Application::class)
class PaperQrTest {
    @get:Rule
    val temp = TemporaryFolder()

    private fun qrBitmap(content: String, size: Int = 512): Bitmap =
        PaperQrGenerator.render(content, size) ?: error("QR was not generated")

    private fun pngBytes(bitmap: Bitmap): ByteArray {
        val out = ByteArrayOutputStream()
        assertTrue(bitmap.compress(Bitmap.CompressFormat.PNG, 100, out))
        return out.toByteArray()
    }

    private fun jpegBytes(bitmap: Bitmap, quality: Int = 92): ByteArray {
        val out = ByteArrayOutputStream()
        assertTrue(bitmap.compress(Bitmap.CompressFormat.JPEG, quality, out))
        return out.toByteArray()
    }

    @Test
    fun `generates a crisp white-backed QR and decodes it back`() {
        val content = "https://example.com/ticket/ABC-123"
        val bitmap = qrBitmap(content, 600)
        assertEquals(600, bitmap.width)
        assertEquals(600, bitmap.height)
        assertEquals(Color.WHITE, bitmap.getPixel(0, 0))
        assertEquals(content, PaperQrDecoder.decode(bitmap))
        assertEquals(content, PaperQrDecoder.decode(pngBytes(bitmap)))
        bitmap.recycle()
    }

    @Test
    fun `decodes a JPEG screenshot and a large image with safe downscale`() {
        val content = "BOARDING-PASS-M1ANA/ANA E1MADBCN"
        val qr = qrBitmap(content, 720)
        assertEquals(content, PaperQrDecoder.decode(jpegBytes(qr)))

        val canvas = Bitmap.createBitmap(2800, 1800, Bitmap.Config.ARGB_8888)
        canvas.eraseColor(Color.WHITE)
        val scaled = Bitmap.createScaledBitmap(qr, 640, 640, false)
        val pixels = IntArray(640 * 640)
        scaled.getPixels(pixels, 0, 640, 0, 0, 640, 640)
        canvas.setPixels(pixels, 0, 640, (2800 - 640) / 2, (1800 - 640) / 2, 640, 640)
        assertEquals(content, PaperQrDecoder.decode(pngBytes(canvas)))
        scaled.recycle()
        canvas.recycle()
        qr.recycle()
    }

    @Test
    fun `decodes rotated and inverted QRs`() {
        val content = "https://pay.google.com/gp/v/save/abc123"
        val qr = qrBitmap(content, 512)
        val matrix = Matrix().apply { postRotate(90f) }
        val rotated = Bitmap.createBitmap(qr, 0, 0, qr.width, qr.height, matrix, true)
        assertEquals(content, PaperQrDecoder.decode(rotated))
        rotated.recycle()

        val inverted = Bitmap.createBitmap(qr.width, qr.height, Bitmap.Config.ARGB_8888)
        for (y in 0 until qr.height) {
            for (x in 0 until qr.width) {
                val pixel = qr.getPixel(x, y)
                inverted.setPixel(
                    x,
                    y,
                    Color.rgb(
                        255 - Color.red(pixel),
                        255 - Color.green(pixel),
                        255 - Color.blue(pixel),
                    ),
                )
            }
        }
        assertEquals(content, PaperQrDecoder.decode(inverted))
        inverted.recycle()
        qr.recycle()
    }

    @Test
    fun `returns null without crashing when there is no QR or bytes are invalid`() {
        val blank = Bitmap.createBitmap(300, 300, Bitmap.Config.ARGB_8888)
        blank.eraseColor(Color.WHITE)
        assertNull(PaperQrDecoder.decode(blank))
        blank.recycle()
        assertNull(PaperQrDecoder.decode("not an image".encodeToByteArray()))
        assertNull(PaperQrDecoder.decode(ByteArray(0)))
        assertFalse(PaperQrDecoder.containsQr("not an image".encodeToByteArray()))
        assertNull(PaperQrGenerator.render(""))
    }

    @Test
    fun `store auto-detects the QR after unlock and keeps its content out of clear files`() = runBlocking {
        paperTestsUseSunJce()
        val filesDir = temp.newFolder("files")
        val crypto = FakeUnlockableCrypto()
        val authenticator = FakeAuthenticator()
        var sequence = 0
        val store = PaperAttachmentStore(
            filesDir = filesDir,
            crypto = crypto,
            authenticator = authenticator,
            newAttachmentId = { "att-${++sequence}" },
        )
        val content = "https://example.com/secret-ticket"
        val qr = qrBitmap(content, 512)
        val added = store.add(
            "doc-1",
            PaperAttachmentInput(PaperAttachmentMimes.JPEG, jpegBytes(qr), "ticket.jpg"),
        )
        qr.recycle()
        assertEquals(1, crypto.prompts)
        assertTrue(added.qr)
        assertTrue(store.listAttachments("doc-1").single().qr)

        val metaFile = File(filesDir, "027apps/papers/index.meta.json")
        val rawMeta = metaFile.readBytes().toString(Charsets.ISO_8859_1)
        assertFalse(rawMeta.contains("secret-ticket"))
        val blobFile = File(filesDir, "027apps/papers/doc-1/${added.attachmentId}.bin")
        assertFalse(blobFile.readBytes().toString(Charsets.ISO_8859_1).contains("secret-ticket"))

        val stored = store.readAttachment(added.attachmentId)
        val decoded = PaperQrDecoder.decode(stored.bytes)
        stored.bytes.fill(0)
        assertEquals(content, decoded)
    }
}

class PaperQrClassifierTest {
    @Test
    fun `classifies http and https links with their host`() {
        val https = PaperQrClassifier.classify("https://example.com/path?q=1")
        assertEquals(PaperQrKind.WEB_URL, https.kind)
        assertEquals("https://example.com/path?q=1", https.url)
        assertEquals("example.com", https.host)
        assertTrue(https.isOpenable)
        assertFalse(https.canAddToWallet)

        val http = PaperQrClassifier.classify("  http://Example.COM:8080/x  ")
        assertEquals(PaperQrKind.WEB_URL, http.kind)
        assertEquals("http://Example.COM:8080/x", http.url)
        assertEquals("example.com", http.host)
    }

    @Test
    fun `recognises Google Wallet save links only on the official host and path`() {
        val wallet = PaperQrClassifier.classify("https://pay.google.com/gp/v/save/eyJhbGciOiJIUzI1NiJ9")
        assertEquals(PaperQrKind.WALLET_SAVE, wallet.kind)
        assertEquals("pay.google.com", wallet.host)
        assertTrue(wallet.canAddToWallet)
        assertTrue(wallet.isOpenable)

        val lookalike = PaperQrClassifier.classify("https://pay.google.com.evil.example/gp/v/save/x")
        assertEquals(PaperQrKind.WEB_URL, lookalike.kind)
        assertFalse(lookalike.canAddToWallet)

        val otherPath = PaperQrClassifier.classify("https://pay.google.com/gp/v/other/x")
        assertEquals(PaperQrKind.WEB_URL, otherPath.kind)
        assertFalse(otherPath.canAddToWallet)

        val httpWallet = PaperQrClassifier.classify("http://pay.google.com/gp/v/save/x")
        assertEquals(PaperQrKind.WEB_URL, httpWallet.kind)
        assertFalse(httpWallet.canAddToWallet)

        val traversal = PaperQrClassifier.classify("https://pay.google.com/gp/v/save/../other")
        assertFalse(traversal.canAddToWallet)
    }

    @Test
    fun `rejects dangerous and unknown schemes`() {
        val dangerous = listOf(
            "javascript:alert(1)",
            "file:///etc/passwd",
            "intent://scan/#Intent;scheme=zxing;end",
            "content://com.example.provider/x",
            "data:text/html,<script>alert(1)</script>",
            "mailto:someone@example.com",
            "https://",
        )
        for (raw in dangerous) {
            val content = PaperQrClassifier.classify(raw)
            assertEquals(raw, PaperQrKind.UNSUPPORTED, content.kind)
            assertFalse(raw, content.isOpenable)
            assertNull(raw, content.url)
        }
    }

    @Test
    fun `keeps plain text and BCBP boarding passes as copyable text`() {
        val text = PaperQrClassifier.classify("Time: 10:30")
        assertEquals(PaperQrKind.TEXT, text.kind)
        assertFalse(text.isOpenable)
        assertFalse(text.isBoardingPass)

        val bcbp = PaperQrClassifier.classify(
            "M1ANA/DEMO E1MADBCNMAD1234567890123456789012345678901234567890",
        )
        assertEquals(PaperQrKind.TEXT, bcbp.kind)
        assertTrue(bcbp.isBoardingPass)
    }

    @Test
    fun `preview hides long content and keeps short content`() {
        assertEquals("short text", PaperQrClassifier.classify("short text").preview())
        val long = "A".repeat(200)
        val preview = PaperQrClassifier.classify(long).preview(maxLength = 32)
        assertEquals(32, preview.length)
        assertTrue(preview.endsWith("…"))
    }
}
