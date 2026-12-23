package com.rferic.zero27apps.papers.local

import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.File
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.async
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.yield
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder

class PaperUnlockSessionTest {
    @get:Rule
    val temp = TemporaryFolder()

    private lateinit var filesDir: File
    private var now = 1_700_000_000_000L
    private lateinit var session: PaperUnlockSession
    private lateinit var crypto: SessionFakeUnlockableCrypto
    private var idSequence = 0

    @Before
    fun setUp() {
        paperTestsUseSunJce()
        filesDir = temp.newFolder("files")
        session = PaperUnlockSession(
            timeoutMillis = PaperUnlockSession.DEFAULT_INACTIVITY_TIMEOUT_MS,
            clock = { now },
        )
        crypto = SessionFakeUnlockableCrypto(session)
    }

    private fun newStore(dir: File = filesDir): PaperAttachmentStore = PaperAttachmentStore(
        filesDir = dir,
        crypto = crypto,
        authenticator = FakeAuthenticator(),
        newAttachmentId = { "att-${++idSequence}" },
    )

    @Test
    fun `one unlock covers every protected operation in the same session`() = runBlocking {
        val store = newStore()
        val pdf = "%PDF-1.7\nsession".encodeToByteArray()
        val photoBytes = byteArrayOf(1, 2, 3, 4, 5)
        val pdfAttachment = store.add(
            "doc-1",
            PaperAttachmentInput(PaperAttachmentMimes.PDF, pdf, "doc.pdf"),
        )
        val photoAttachment = store.add(
            "doc-1",
            PaperAttachmentInput(PaperAttachmentMimes.JPEG, photoBytes, "photo.jpg"),
        )
        assertEquals(1, crypto.unlocks)

        assertArrayEquals(pdf, store.readAttachment(pdfAttachment.attachmentId).bytes)
        assertEquals(1, crypto.unlocks)

        store.readAttachments(listOf(photoAttachment.attachmentId)).forEach { it.bytes.fill(0) }
        store.readAllForExport().forEach { it.bytes.fill(0) }
        assertEquals(1, crypto.unlocks)

        store.saveRenewalCycle(
            "doc-1",
            PaperRenewalCycleRecord(id = "cycle-1", documentId = "doc-1"),
        )
        store.deleteAttachment(photoAttachment.attachmentId)
        store.deleteAttachmentsForCycle("doc-1", null)
        store.deleteDocument("doc-1")
        assertEquals(1, crypto.unlocks)
    }

    @Test
    fun `export import and renewal reuse the unlocked session`() = runBlocking {
        val store = newStore()
        val bytes = "%PDF-1.7\nrenew".encodeToByteArray()
        store.add("doc-1", PaperAttachmentInput(PaperAttachmentMimes.PDF, bytes, "doc.pdf"))
        assertEquals(1, crypto.unlocks)

        val container = ByteArrayOutputStream()
        val exported = PaperExportImport(store).export("correct horse battery") {
            container
        }
        assertEquals(1, exported)
        assertEquals(1, crypto.unlocks)

        val summary = PaperExportImport(store).import(
            passphrase = "correct horse battery",
            openInput = { ByteArrayInputStream(container.toByteArray()) },
            visibleDocumentIds = setOf("doc-1"),
        )
        assertEquals(PaperImportSummary(restored = 0, unmatched = 0, skipped = 1), summary)
        assertEquals(1, crypto.unlocks)

        val renewed = store.applyRenewal(
            PaperRenewalPlan(
                documentId = "doc-1",
                cycle = PaperRenewalCycleRecord(id = "cycle-new", documentId = "doc-1"),
                closedCycleId = "cycle-old",
                filesSource = PaperRenewalFilesSource.NEW_FILES,
                oldFilesAction = PaperOldCycleFilesAction.DELETE,
                newInputs = listOf(
                    PaperAttachmentInput(
                        PaperAttachmentMimes.PDF,
                        "%PDF-1.7\nnext".encodeToByteArray(),
                        "next.pdf",
                    ),
                ),
            ),
        )
        assertEquals(1, renewed.size)
        assertEquals(1, crypto.unlocks)
    }

    @Test
    fun `re-prompt after background clear and after inactivity timeout`() = runBlocking {
        val store = newStore()
        val bytes = "payload".encodeToByteArray()
        val attachment = store.add(
            "doc-1",
            PaperAttachmentInput(PaperAttachmentMimes.JPEG, bytes),
        )
        assertEquals(1, crypto.unlocks)

        // Background: ON_STOP clears the session, so the next read asks again.
        store.clearUnlockSession()
        assertArrayEquals(bytes, store.readAttachment(attachment.attachmentId).bytes)
        assertEquals(2, crypto.unlocks)

        // Still inside the two-minute inactivity window: reuse, and the read refreshes it.
        now += PaperUnlockSession.DEFAULT_INACTIVITY_TIMEOUT_MS - 1_000
        assertArrayEquals(bytes, store.readAttachment(attachment.attachmentId).bytes)
        assertEquals(2, crypto.unlocks)

        // Another almost two minutes from the last use still reuses the session.
        now += PaperUnlockSession.DEFAULT_INACTIVITY_TIMEOUT_MS - 1_000
        assertArrayEquals(bytes, store.readAttachment(attachment.attachmentId).bytes)
        assertEquals(2, crypto.unlocks)

        // Two minutes without any protected operation expire the cached key.
        now += PaperUnlockSession.DEFAULT_INACTIVITY_TIMEOUT_MS
        assertArrayEquals(bytes, store.readAttachment(attachment.attachmentId).bytes)
        assertEquals(3, crypto.unlocks)
    }

    @Test
    fun `process death starts with no cached unlock`() = runBlocking {
        val store = newStore()
        val bytes = "process-death".encodeToByteArray()
        val attachment = store.add(
            "doc-1",
            PaperAttachmentInput(PaperAttachmentMimes.PDF, bytes, "doc.pdf"),
        )
        assertEquals(1, crypto.unlocks)

        // A fresh session is what a new process gets: nothing persisted unlocks it.
        val newSession = PaperUnlockSession(clock = { now })
        val newCrypto = SessionFakeUnlockableCrypto(newSession)
        val newStore = PaperAttachmentStore(
            filesDir = filesDir,
            crypto = newCrypto,
            authenticator = FakeAuthenticator(),
        )
        val opened = newStore.readAttachment(attachment.attachmentId)
        assertEquals(1, newCrypto.unlocks)
        assertArrayEquals(bytes, opened.bytes)
    }

    @Test
    fun `concurrent protected operations wait for a single unlock prompt`() = runBlocking {
        val gate = CompletableDeferred<Unit>()
        crypto.beforeUnlock = { gate.await() }
        val first = async { crypto.withUnlockedKey { it.algorithm } }
        val second = async { crypto.withUnlockedKey { it.algorithm } }
        yield()

        assertEquals(1, crypto.unlocks)
        gate.complete(Unit)
        assertEquals("AES", first.await())
        assertEquals("AES", second.await())
        assertEquals(1, crypto.unlocks)
    }

    @Test
    fun `operations that never decrypt or write attachments do not unlock`() = runBlocking {
        val store = newStore()
        val attachment = store.add(
            "doc-1",
            PaperAttachmentInput(PaperAttachmentMimes.JPEG, "photo".encodeToByteArray()),
        )
        store.clearUnlockSession()
        val unlocksAfterClear = crypto.unlocks

        assertEquals(1, store.listAttachments("doc-1").size)
        assertEquals(mapOf("doc-1" to 1), store.attachmentCounts())
        assertEquals(
            mapOf("doc-1" to PaperDocumentAttachmentSummary(count = 1, hasQr = false)),
            store.attachmentSummaries(),
        )
        assertEquals(emptyList<PaperRenewalCycleRecord>(), store.listCycles("doc-1"))
        assertFalse(store.needsMetadataMigration())
        assertTrue(store.hasLocalAttachments())
        assertEquals(0, store.pruneOrphans(setOf("doc-1")))
        assertEquals(unlocksAfterClear, crypto.unlocks)
        assertEquals(attachment.attachmentId, store.listAttachments("doc-1").single().attachmentId)

        // Only the next protected operation unlocks again.
        store.readAttachment(attachment.attachmentId).bytes.fill(0)
        assertEquals(unlocksAfterClear + 1, crypto.unlocks)
    }

    @Test
    fun `clear wipes the cached key copy and a cleared session cannot acquire it`() {
        session.remember(ByteArray(32) { 0x7F })
        val copy = session.acquireKey()
        assertArrayEquals(ByteArray(32) { 0x7F }, copy)
        session.clear()
        assertNull(session.acquireKey())
    }

    @Test
    fun `external handoff keeps the unlock across one background stop and normal background clears`() = runBlocking {
        val store = newStore()
        val bytes = "payload".encodeToByteArray()
        val attachment = store.add(
            "doc-1",
            PaperAttachmentInput(PaperAttachmentMimes.JPEG, bytes),
        )
        assertEquals(1, crypto.unlocks)

        // Launching an external viewer arms one handoff; the activity stops.
        store.armExternalHandoff()
        session.onAppStopped()
        now += 5_000
        assertArrayEquals(bytes, store.readAttachment(attachment.attachmentId).bytes)
        assertEquals("handoff keeps the session within the TTL", 1, crypto.unlocks)

        // The next background stop is normal and wipes the session.
        session.onAppStopped()
        assertArrayEquals(bytes, store.readAttachment(attachment.attachmentId).bytes)
        assertEquals(2, crypto.unlocks)
    }

    @Test
    fun `external handoff still expires after the two minute inactivity window`() = runBlocking {
        val store = newStore()
        val bytes = "payload".encodeToByteArray()
        val attachment = store.add(
            "doc-1",
            PaperAttachmentInput(PaperAttachmentMimes.JPEG, bytes),
        )
        assertEquals(1, crypto.unlocks)

        store.armExternalHandoff()
        session.onAppStopped()
        now += PaperUnlockSession.DEFAULT_INACTIVITY_TIMEOUT_MS
        assertArrayEquals(bytes, store.readAttachment(attachment.attachmentId).bytes)
        assertEquals(2, crypto.unlocks)
    }

    @Test
    fun `arming without an unlocked session does not keep a later session across background`() = runBlocking {
        val store = newStore()
        val bytes = "payload".encodeToByteArray()
        val attachment = store.add(
            "doc-1",
            PaperAttachmentInput(PaperAttachmentMimes.JPEG, bytes),
        )
        store.clearUnlockSession()
        store.armExternalHandoff()
        session.onAppStopped()
        assertArrayEquals(bytes, store.readAttachment(attachment.attachmentId).bytes)
        assertEquals(2, crypto.unlocks)

        store.armExternalHandoff()
        session.onAppStopped()
        assertArrayEquals(bytes, store.readAttachment(attachment.attachmentId).bytes)
        assertEquals(2, crypto.unlocks)
    }
}
