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

/** Minimal metadata-index flag for QR attachments; content is never stored in the index. */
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
        val raw = File(filesDir, "027apps/papers/index.meta.json").readText()
        return Json.parseToJsonElement(raw).jsonObject.getValue("attachments").jsonArray
            .map { it.jsonObject }
    }

    @Test
    fun `probes after unlock and stores only a boolean in the metadata index`() = runBlocking {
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

        val rawMeta = File(filesDir, "027apps/papers/index.meta.json").readText()
        assertFalse(rawMeta.contains("qr-image"))
        val entry = indexEntries().single()
        assertTrue(entry.getValue("qr").jsonPrimitive.content.toBoolean())
    }

    @Test
    fun `detection is automatic and non-QR images and PDFs omit the flag`() = runBlocking {
        val store = newStore { bytes -> bytes.contentEquals("qr-image".encodeToByteArray()) }
        val marked = store.add(
            "doc-1",
            PaperAttachmentInput("image/jpeg", "qr-image".encodeToByteArray()),
        )
        val plain = store.add("doc-1", PaperAttachmentInput("image/jpeg", byteArrayOf(4, 5, 6)))
        val pdf = store.add(
            "doc-1",
            PaperAttachmentInput("application/pdf", "%PDF-1.7".encodeToByteArray()),
        )
        assertTrue(marked.qr)
        assertFalse(plain.qr)
        assertFalse(pdf.qr)
        assertEquals(
            mapOf(marked.attachmentId to true, plain.attachmentId to false, pdf.attachmentId to false),
            store.listAttachments("doc-1").associate { it.attachmentId to it.qr },
        )
        val summaries = store.attachmentSummaries()
        assertEquals(PaperDocumentAttachmentSummary(count = 3, hasQr = true), summaries["doc-1"])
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
    fun `attachment summaries expose count and QR presence per document without unlocking`() = runBlocking {
        val store = newStore { bytes -> bytes.contentEquals("qr-image".encodeToByteArray()) }
        store.add("doc-qr", PaperAttachmentInput("image/jpeg", "qr-image".encodeToByteArray()))
        store.add("doc-qr", PaperAttachmentInput("image/jpeg", byteArrayOf(1)))
        store.add("doc-plain", PaperAttachmentInput("image/jpeg", byteArrayOf(2)))
        val prompts = crypto.prompts
        assertEquals(
            mapOf(
                "doc-qr" to PaperDocumentAttachmentSummary(count = 2, hasQr = true),
                "doc-plain" to PaperDocumentAttachmentSummary(count = 1, hasQr = false),
            ),
            store.attachmentSummaries(),
        )
        assertEquals(prompts, crypto.prompts)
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
