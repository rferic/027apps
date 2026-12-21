package com.rferic.zero27apps.papers.local

import java.io.File
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder

/** Minimal encrypted-index flag for QR attachments; content is never stored in the index. */
class PaperQrStoreTest {
    @get:Rule
    val temp = TemporaryFolder()

    private lateinit var filesDir: File
    private lateinit var crypto: FakeUnlockableCrypto
    private lateinit var authenticator: FakeAuthenticator
    private var sequence = 0

    @Before
    fun setUp() {
        paperTestsUseSunJce()
        filesDir = temp.newFolder("files")
        crypto = FakeUnlockableCrypto()
        authenticator = FakeAuthenticator()
    }

    private fun newStore(probe: (ByteArray) -> Boolean): PaperAttachmentStore =
        PaperAttachmentStore(
            filesDir = filesDir,
            crypto = crypto,
            authenticator = authenticator,
            newAttachmentId = { "att-${++sequence}" },
            qrProbe = probe,
        )

    private fun indexEntries(): List<kotlinx.serialization.json.JsonObject> {
        val raw = File(filesDir, "027apps/papers/index.enc").readBytes()
        val json = PaperEncryptedBlob.open(crypto.key, raw).decodeToString()
        return Json.parseToJsonElement(json).jsonObject.getValue("attachments").jsonArray
            .map { it.jsonObject }
    }

    @Test
    fun `probes after unlock and stores only a boolean in the encrypted index`() = runBlocking {
        var probeCalls = 0
        val store = newStore { bytes ->
            probeCalls++
            bytes.contentEquals("qr-image".encodeToByteArray())
        }
        val added = store.add(
            "doc-1",
            PaperAttachmentInput("image/jpeg", "qr-image".encodeToByteArray(), "pass.jpg"),
        )
        assertEquals(1, crypto.prompts)
        assertEquals(1, probeCalls)
        assertTrue(added.qr)
        assertTrue(store.listAttachments("doc-1").single().qr)

        val rawIndex = File(filesDir, "027apps/papers/index.enc").readBytes()
            .toString(Charsets.ISO_8859_1)
        assertFalse(rawIndex.contains("\"qr\""))
        val entry = indexEntries().single()
        assertTrue(entry.getValue("qr").jsonPrimitive.content.toBoolean())
    }

    @Test
    fun `explicit QR type marks the attachment and non-QR images omit the flag`() = runBlocking {
        val store = newStore { false }
        val marked = store.add(
            "doc-1",
            PaperAttachmentInput("image/jpeg", byteArrayOf(1, 2, 3), qrType = true),
        )
        val plain = store.add("doc-1", PaperAttachmentInput("image/jpeg", byteArrayOf(4, 5, 6)))
        val pdf = store.add(
            "doc-1",
            PaperAttachmentInput("application/pdf", "%PDF-1.7".encodeToByteArray(), qrType = true),
        )
        assertTrue(marked.qr)
        assertFalse(plain.qr)
        assertFalse(pdf.qr)
        assertEquals(
            mapOf(marked.attachmentId to true, plain.attachmentId to false, pdf.attachmentId to false),
            store.listAttachments("doc-1").associate { it.attachmentId to it.qr },
        )
        val entries = indexEntries()
        assertTrue(entries[0].containsKey("qr"))
        assertFalse(entries[1].containsKey("qr"))
        assertFalse(entries[2].containsKey("qr"))
        assertEquals(
            setOf("documentId", "attachmentId", "kind", "mime", "size", "createdAt"),
            entries[1].keys - "qr",
        )
    }

    @Test
    fun `restoring an exported QR image re-detects the flag inside the encrypted index`() = runBlocking {
        val targetCrypto = FakeUnlockableCrypto()
        val target = PaperAttachmentStore(
            filesDir = temp.newFolder("target"),
            crypto = targetCrypto,
            authenticator = FakeAuthenticator(),
            qrProbe = { bytes -> bytes.contentEquals("qr-image".encodeToByteArray()) },
        )
        val bytes = "qr-image".encodeToByteArray()
        val result = target.restoreAttachments(
            listOf(
                PaperRestoredAttachment(
                    PaperAttachment(
                        "doc-a",
                        "restored-1",
                        PaperAttachmentKind.PHOTO,
                        PaperAttachmentMimes.JPEG,
                        bytes.size.toLong(),
                        1,
                    ),
                    bytes,
                ),
            ),
        )
        assertEquals(PaperRestoreResult(restored = 1, skipped = 0), result)
        assertTrue(target.listAttachments("doc-a").single().qr)
    }
}
