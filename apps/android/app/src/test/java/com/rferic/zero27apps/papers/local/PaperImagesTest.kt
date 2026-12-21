package com.rferic.zero27apps.papers.local

import android.app.Application
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Color
import java.io.ByteArrayOutputStream
import java.io.File
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Before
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
class PaperImagesTest {
    @get:Rule
    val temp = TemporaryFolder()

    @Before
    fun setUp() {
        paperTestsUseSunJce()
    }

    private fun jpegBitmap(width: Int, height: Int, quality: Int = 95): ByteArray {
        val bitmap = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
        for (y in 0 until height step 16) {
            for (x in 0 until width step 16) {
                bitmap.setPixel(x, y, Color.rgb((x % 255), (y % 255), 128))
            }
        }
        val output = ByteArrayOutputStream()
        assertTrue(bitmap.compress(Bitmap.CompressFormat.JPEG, quality, output))
        bitmap.recycle()
        return output.toByteArray()
    }

    private fun bounds(bytes: ByteArray): Pair<Int, Int> {
        val options = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeByteArray(bytes, 0, bytes.size, options)
        return options.outWidth to options.outHeight
    }

    @Test
    fun `compression keeps at most 2048 px and JPEG quality 85`() {
        assertEquals(2048, PaperPhotoCompressor.MAX_DIMENSION)
        assertEquals(85, PaperPhotoCompressor.JPEG_QUALITY)

        val landscape = PaperPhotoCompressor.compressJpeg(jpegBitmap(4096, 2048))
        assertEquals(0xFF, landscape[0].toInt() and 0xFF)
        assertEquals(0xD8, landscape[1].toInt() and 0xFF)
        val (width, height) = bounds(landscape)
        assertEquals(2048, maxOf(width, height))
        assertTrue(width >= height)
        assertTrue(width <= 2048 && height <= 2048)
        assertTrue(width.toFloat() / height in 1.9f..2.1f)

        val portrait = PaperPhotoCompressor.compressJpeg(jpegBitmap(1000, 3000))
        val (portraitWidth, portraitHeight) = bounds(portrait)
        assertEquals(2048, maxOf(portraitWidth, portraitHeight))
        assertTrue(portraitWidth < portraitHeight)
        assertTrue(portraitWidth <= 2048 && portraitHeight <= 2048)

        val small = PaperPhotoCompressor.compressJpeg(jpegBitmap(320, 200))
        val (smallWidth, smallHeight) = bounds(small)
        assertEquals(320, smallWidth)
        assertEquals(200, smallHeight)
    }

    @Test
    fun `decoder rejects unsupported or empty input`() {
        val unsupported = assertThrows(PaperAttachmentException::class.java) {
            PaperPhotoCompressor.compressJpeg("not an image".encodeToByteArray())
        }
        assertEquals(PaperAttachmentError.UNSUPPORTED_TYPE, unsupported.error)
        val empty = assertThrows(PaperAttachmentException::class.java) {
            PaperPhotoCompressor.compressJpeg(ByteArray(0))
        }
        assertEquals(PaperAttachmentError.EMPTY_FILE, empty.error)
        assertEquals(1, PaperImageDecoder.sampleSize(2048, 2048, 2048))
        assertEquals(2, PaperImageDecoder.sampleSize(4096, 2048, 2048))
    }

    @Test
    fun `loads a saved photo in memory after the unlock prompt`() = runBlocking {
        val filesDir = temp.newFolder("files")
        val crypto = FakeUnlockableCrypto()
        val auth = FakeAuthenticator()
        var sequence = 0
        val store = PaperAttachmentStore(
            filesDir = filesDir,
            crypto = crypto,
            authenticator = auth,
            newAttachmentId = { "photo-${++sequence}" },
        )
        val jpeg = jpegBitmap(400, 200)
        val attachment = store.add(
            "doc-1",
            PaperAttachmentInput("image/jpeg", jpeg, "front.jpg"),
        )
        assertEquals(1, crypto.prompts)

        val bitmap = PaperAttachmentPhotos.load(store, attachment.attachmentId)
        assertEquals(2, crypto.prompts)
        assertEquals(400, bitmap.width)
        assertEquals(200, bitmap.height)
        bitmap.recycle()

        val pdf = store.add(
            "doc-1",
            PaperAttachmentInput("application/pdf", "%PDF-1.7".encodeToByteArray()),
        )
        assertEquals(2, store.listAttachments("doc-1").size)
        assertFalse(pdf.mime == "image/jpeg")
        val wrong = assertThrows(PaperAttachmentException::class.java) {
            runBlocking { PaperAttachmentPhotos.load(store, pdf.attachmentId) }
        }
        assertEquals(PaperAttachmentError.UNSUPPORTED_TYPE, wrong.error)
        assertTrue(File(filesDir, "027apps/papers").exists())
    }
}
