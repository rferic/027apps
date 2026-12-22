package com.rferic.zero27apps.papers.local

import android.app.Application
import android.content.Context
import android.content.Intent
import android.net.Uri
import java.io.ByteArrayInputStream
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], application = Application::class)
class PaperFilePickerTest {
    private val context: Context get() = RuntimeEnvironment.getApplication()

    @Test
    fun `choose file intent is ACTION_OPEN_DOCUMENT for images and PDF without storage permissions`() {
        val intent = PaperFilePicker.openDocumentIntent()
        assertEquals(Intent.ACTION_OPEN_DOCUMENT, intent.action)
        assertTrue(intent.hasCategory(Intent.CATEGORY_OPENABLE))
        assertEquals("*/*", intent.type)
        assertArrayEquals(
            arrayOf("image/*", "application/pdf"),
            intent.getStringArrayExtra(Intent.EXTRA_MIME_TYPES),
        )
        assertTrue(intent.flags and Intent.FLAG_GRANT_READ_URI_PERMISSION != 0)
        assertFalse(intent.flags and Intent.FLAG_GRANT_WRITE_URI_PERMISSION != 0)
        assertNull(intent.getStringExtra(Intent.EXTRA_STREAM))
        assertFalse(intent.action == Intent.ACTION_SEND)
    }

    @Test
    fun `reads a picked PDF into memory with its original name`() = runBlocking {
        val uri = Uri.parse("content://com.example.provider/picked")
        val pdf = "%PDF-1.7\nsecret".encodeToByteArray()
        shadowOf(context.contentResolver).registerInputStream(uri, ByteArrayInputStream(pdf))

        val picked = PaperFilePicker.readSelection(context, uri)

        assertEquals("application/pdf", picked.mime)
        assertArrayEquals(pdf, picked.bytes)
        assertEquals("application/pdf", picked.toInput().mime)
    }

    @Test
    fun `rejects unsupported content and empty selections`() = runBlocking {
        val textUri = Uri.parse("content://com.example.provider/text")
        shadowOf(context.contentResolver).registerInputStream(
            textUri,
            ByteArrayInputStream("plain text".encodeToByteArray()),
        )
        val unsupported = assertThrows(PaperAttachmentException::class.java) {
            runBlocking { PaperFilePicker.readSelection(context, textUri) }
        }
        assertEquals(PaperAttachmentError.UNSUPPORTED_TYPE, unsupported.error)

        val emptyUri = Uri.parse("content://com.example.provider/empty")
        shadowOf(context.contentResolver).registerInputStream(emptyUri, ByteArrayInputStream(ByteArray(0)))
        val empty = assertThrows(PaperAttachmentException::class.java) {
            runBlocking { PaperFilePicker.readSelection(context, emptyUri) }
        }
        assertEquals(PaperAttachmentError.EMPTY_FILE, empty.error)

        val missing = assertThrows(PaperAttachmentException::class.java) {
            runBlocking {
                PaperFilePicker.readSelection(
                    context,
                    Uri.parse("content://com.example.provider/missing"),
                )
            }
        }
        assertEquals(PaperAttachmentError.READ_FAILED, missing.error)
    }

    @Test
    fun `stream reader stops at the byte limit`() {
        assertArrayEquals(
            "12345".encodeToByteArray(),
            PaperFilePicker.readWithLimit(ByteArrayInputStream("12345".encodeToByteArray()), limit = 5),
        )
        val error = assertThrows(PaperAttachmentException::class.java) {
            PaperFilePicker.readWithLimit(
                ByteArrayInputStream("123456".encodeToByteArray()),
                limit = 5,
            )
        }
        assertEquals(PaperAttachmentError.FILE_TOO_LARGE, error.error)
    }
}
