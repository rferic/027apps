package com.rferic.zero27apps.papers.local

import java.io.File
import java.security.Key
import javax.crypto.SecretKey
import javax.crypto.spec.SecretKeySpec
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import kotlinx.coroutines.runBlocking

class PaperEncryptedBlobTest {
    private val key = SecretKeySpec(ByteArray(32) { 0x11 }, "AES")
    private val otherKey = SecretKeySpec(ByteArray(32) { 0x22 }, "AES")

    @Before
    fun setUp() {
        paperTestsUseSunJce()
    }

    @Test
    fun `seals and opens AES-256-GCM with a random IV per blob`() {
        val plain = "sensitive bytes".encodeToByteArray()
        val first = PaperEncryptedBlob.seal(key, plain)
        val second = PaperEncryptedBlob.seal(key, plain)
        assertArrayEquals(plain, PaperEncryptedBlob.open(key, first))
        assertArrayEquals(plain, PaperEncryptedBlob.open(key, second))
        assertFalse(first.contentEquals(second))
        assertFalse(first.toString(Charsets.ISO_8859_1).contains("sensitive bytes"))
        assertEquals(32, (key as Key).encoded.size)
    }

    @Test
    fun `rejects tampering, wrong keys and truncated blobs`() {
        val sealed = PaperEncryptedBlob.seal(key, "secret".encodeToByteArray())
        val tampered = sealed.copyOf().also { it[it.lastIndex] = (it.last() + 1).toByte() }
        assertThrows(Exception::class.java) { PaperEncryptedBlob.open(key, tampered) }
        assertThrows(Exception::class.java) { PaperEncryptedBlob.open(otherKey, sealed) }
        assertThrows(IllegalArgumentException::class.java) {
            PaperEncryptedBlob.open(key, sealed.copyOf(5))
        }
        assertThrows(IllegalArgumentException::class.java) {
            PaperEncryptedBlob.open(key, sealed.copyOf().also { it[0] = 2 })
        }
    }
}

class PaperAttachmentStoreTest {
    @get:Rule
    val temp = TemporaryFolder()

    private lateinit var filesDir: File
    private lateinit var crypto: FakeUnlockableCrypto
    private lateinit var authenticator: FakeAuthenticator
    private var idSequence = 0
    private var now = 1_700_000_000_000L

    @Before
    fun setUp() {
        paperTestsUseSunJce()
        filesDir = temp.newFolder("files")
        crypto = FakeUnlockableCrypto()
        authenticator = FakeAuthenticator()
    }

    private fun newStore(deleteFile: (File) -> Boolean = { it.delete() }): PaperAttachmentStore =
        PaperAttachmentStore(
            filesDir = filesDir,
            crypto = crypto,
            authenticator = authenticator,
            clock = { now++ },
            newAttachmentId = { "att-${++idSequence}" },
            fileDeleter = deleteFile,
        )

    private fun papersDir(): File = File(filesDir, "027apps/papers")

    @Test
    fun `stores key, index and attachments under filesDir 027apps papers`() {
        val root = PaperAttachmentPaths.root(filesDir)
        assertEquals(File(filesDir, "027apps/papers"), root)
        assertEquals(File(root, ".store.key"), PaperAttachmentPaths.keyWrapper(root))
        assertEquals(File(root, "index.enc"), PaperAttachmentPaths.index(root))
        assertEquals(File(root, "index.meta.json"), PaperAttachmentPaths.metaIndex(root))
        assertEquals(
            File(root, "doc-1/att-1.bin"),
            PaperAttachmentPaths.attachmentFile(root, "doc-1", "att-1"),
        )
        assertFalse(File(filesDir, "papers").exists())
    }

    private fun assertThrowsError(
        expected: PaperAttachmentError,
        block: suspend () -> Unit,
    ) {
        val error = assertThrows(PaperAttachmentException::class.java) {
            runBlocking { block() }
        }
        assertEquals(expected, error.error)
    }

    @Test
    fun `adds encrypted files and a metadata index with the exact schema`() = runBlocking {
        val store = newStore()
        val bytes = "fake-jpeg-SECRET-MARKER".encodeToByteArray()
        val attachment = store.add(
            "doc-1",
            PaperAttachmentInput("image/jpeg", bytes, "photo.jpg"),
        )

        assertEquals("doc-1", attachment.documentId)
        assertEquals("att-1", attachment.attachmentId)
        assertEquals(PaperAttachmentKind.PHOTO, attachment.kind)
        assertEquals("image/jpeg", attachment.mime)
        assertEquals(bytes.size.toLong(), attachment.size)
        assertEquals(1_700_000_000_000L, attachment.createdAt)
        assertEquals("photo.jpg", attachment.originalName)
        assertEquals(1, crypto.prompts)

        val stored = File(papersDir(), "doc-1/att-1.bin")
        assertTrue(stored.isFile)
        assertFalse(stored.readBytes().toString(Charsets.ISO_8859_1).contains("SECRET-MARKER"))
        assertArrayEquals(bytes, PaperEncryptedBlob.open(crypto.key, stored.readBytes()))

        val metaFile = File(papersDir(), "index.meta.json")
        assertTrue(metaFile.isFile)
        assertFalse(File(papersDir(), "index.enc").exists())
        val jsonText = metaFile.readText()
        val index = Json.decodeFromString(PaperAttachmentIndex.serializer(), jsonText)
        assertEquals(listOf(attachment), index.attachments)
        val entry = Json.parseToJsonElement(jsonText).jsonObject
            .getValue("attachments").jsonArray.single().jsonObject
        assertEquals(
            setOf(
                "documentId",
                "attachmentId",
                "kind",
                "mime",
                "size",
                "createdAt",
                "originalName",
            ),
            entry.keys,
        )
        assertEquals("photo", entry.getValue("kind").toString().trim('"'))
        assertEquals(bytes.size.toLong(), index.attachments.single().size)

        // No file leaks the attachment content in clear; no cache/temp artifact exists.
        val all = filesDir.walkTopDown().filter { it.isFile }.toList()
        for (file in all) {
            assertFalse(
                "${file.name} leaked plaintext",
                file.readBytes().toString(Charsets.ISO_8859_1).contains("SECRET-MARKER"),
            )
        }
        assertEquals(2, all.size)
    }

    @Test
    fun `accepts PDF as file and normalizes image mime and original name`() = runBlocking {
        val store = newStore()
        val pdf = "%PDF-1.7\nbody".encodeToByteArray()
        val pdfAttachment = store.add(
            "doc-1",
            PaperAttachmentInput("application/pdf; version=1.7", pdf, "  passport.pdf "),
        )
        assertEquals(PaperAttachmentKind.FILE, pdfAttachment.kind)
        assertEquals("application/pdf", pdfAttachment.mime)
        assertEquals("passport.pdf", pdfAttachment.originalName)

        val image = store.add(
            "doc-1",
            PaperAttachmentInput("IMAGE/JPG", "photo".encodeToByteArray(), "../secret/photo.jpg"),
        )
        assertEquals(PaperAttachmentKind.PHOTO, image.kind)
        assertEquals("image/jpeg", image.mime)
        assertEquals("photo.jpg", image.originalName)
    }

    @Test
    fun `prompts on every add and open without a grace period but never to list`() = runBlocking {
        val store = newStore()
        val bytes = "payload".encodeToByteArray()
        val attachment = store.add("doc-1", PaperAttachmentInput("image/jpeg", bytes))
        assertEquals(1, crypto.prompts)

        val listed = store.listAttachments("doc-1")
        assertEquals(1, crypto.prompts)
        assertEquals(listOf(attachment), listed)
        assertEquals(mapOf("doc-1" to 1), store.attachmentCounts())
        assertEquals(1, crypto.prompts)

        val firstOpen = store.readAttachment(attachment.attachmentId)
        assertEquals(2, crypto.prompts)
        assertArrayEquals(bytes, firstOpen.bytes)
        assertEquals(attachment, firstOpen.attachment)

        val secondOpen = store.readAttachment(attachment.attachmentId)
        assertEquals(3, crypto.prompts)
        assertArrayEquals(bytes, secondOpen.bytes)
        assertEquals(1, store.listAttachments("doc-1").size)
        assertEquals(3, crypto.prompts)
    }

    @Test
    fun `lists attachments and counts without touching crypto even without a screen lock`() = runBlocking {
        val addCrypto = FakeUnlockableCrypto()
        val seedAuth = FakeAuthenticator()
        var sequence = 0
        val seedStore = PaperAttachmentStore(
            filesDir = filesDir,
            crypto = addCrypto,
            authenticator = seedAuth,
            newAttachmentId = { "att-${++sequence}" },
        )
        val first = seedStore.add(
            "doc-1",
            PaperAttachmentInput("image/jpeg", "one".encodeToByteArray(), "one.jpg"),
        )
        val second = seedStore.add(
            "doc-1",
            PaperAttachmentInput("application/pdf", "%PDF-1.7".encodeToByteArray(), "doc.pdf"),
        )
        seedStore.add("doc-2", PaperAttachmentInput("image/png", "two".encodeToByteArray()))

        val lockedAuth = FakeAuthenticator(secure = false, canAuth = false)
        val throwingCrypto = object : PaperUnlockableCrypto {
            override suspend fun <T> withUnlockedKey(block: (SecretKey) -> T): T {
                throw AssertionError("listing must not ask for the unlock key")
            }
        }
        val store = PaperAttachmentStore(
            filesDir = filesDir,
            crypto = throwingCrypto,
            authenticator = lockedAuth,
        )
        assertEquals(listOf(first, second), store.listAttachments("doc-1"))
        assertEquals(mapOf("doc-1" to 2, "doc-2" to 1), store.attachmentCounts())
        assertTrue(store.listAttachments("doc-3").isEmpty())
        assertFalse(store.attachmentsAvailable())
        assertFalse(store.needsMetadataMigration())
        assertThrowsError(PaperAttachmentError.SCREEN_LOCK_REQUIRED) {
            store.readAttachment(first.attachmentId)
        }
        assertThrowsError(PaperAttachmentError.SCREEN_LOCK_REQUIRED) {
            store.add("doc-1", PaperAttachmentInput("image/jpeg", "x".encodeToByteArray()))
        }
    }

    @Test
    fun `refuses to add without a screen lock and warns through availability`() = runBlocking {
        authenticator.secure = false
        val store = newStore()
        assertFalse(store.attachmentsAvailable())
        assertFalse(store.isScreenLockEnabled())
        assertThrowsError(PaperAttachmentError.SCREEN_LOCK_REQUIRED) {
            store.add("doc-1", PaperAttachmentInput("image/jpeg", "a".encodeToByteArray()))
        }
        assertEquals(0, crypto.prompts)
        assertFalse(papersDir().exists())

        authenticator.secure = true
        authenticator.canAuth = false
        assertFalse(store.attachmentsAvailable())
        assertThrowsError(PaperAttachmentError.AUTH_UNAVAILABLE) {
            store.add("doc-1", PaperAttachmentInput("image/jpeg", "a".encodeToByteArray()))
        }
        assertEquals(0, crypto.prompts)
        assertFalse(papersDir().exists())
    }

    @Test
    fun `propagates a cancelled authentication without writing anything`() = runBlocking {
        val store = newStore()
        crypto.failure = PaperAttachmentError.AUTH_CANCELLED
        assertThrowsError(PaperAttachmentError.AUTH_CANCELLED) {
            store.add("doc-1", PaperAttachmentInput("image/jpeg", "a".encodeToByteArray()))
        }
        assertEquals(1, crypto.prompts)
        assertFalse(papersDir().exists())
    }

    @Test
    fun `rejects unsupported types, empty files, oversized files and bad document ids`() = runBlocking {
        val store = newStore()
        assertThrowsError(PaperAttachmentError.UNSUPPORTED_TYPE) {
            store.add("doc-1", PaperAttachmentInput("text/plain", "hello".encodeToByteArray()))
        }
        assertThrowsError(PaperAttachmentError.UNSUPPORTED_TYPE) {
            store.add("doc-1", PaperAttachmentInput("image/svg+xml", "<svg/>".encodeToByteArray()))
        }
        assertThrowsError(PaperAttachmentError.EMPTY_FILE) {
            store.add("doc-1", PaperAttachmentInput("application/pdf", ByteArray(0)))
        }
        val oversized = ByteArray((PAPER_MAX_ATTACHMENT_BYTES + 1).toInt())
        assertThrowsError(PaperAttachmentError.FILE_TOO_LARGE) {
            store.add("doc-1", PaperAttachmentInput("application/pdf", oversized))
        }
        assertThrowsError(PaperAttachmentError.INVALID_DOCUMENT_ID) {
            store.add("../escape", PaperAttachmentInput("application/pdf", "x".encodeToByteArray()))
        }
        assertThrowsError(PaperAttachmentError.INVALID_DOCUMENT_ID) {
            store.listAttachments("a/b")
        }
        assertEquals(0, crypto.prompts)
        assertFalse(papersDir().exists())

        val exact = ByteArray(PAPER_MAX_ATTACHMENT_BYTES.toInt())
        val attachment = store.add("doc-1", PaperAttachmentInput("application/pdf", exact))
        assertEquals(PAPER_MAX_ATTACHMENT_BYTES, attachment.size)
    }

    @Test
    fun `enforces 20 attachments per document and isolates other documents`() = runBlocking {
        val store = newStore()
        val inputs = (1..PAPER_MAX_ATTACHMENTS_PER_DOCUMENT).map { index ->
            PaperAttachmentInput("image/jpeg", "photo-$index".encodeToByteArray())
        }
        val added = store.addAll("doc-a", inputs)
        assertEquals(20, added.size)
        assertEquals(1, crypto.prompts)

        val failed = assertThrows(PaperAttachmentException::class.java) {
            runBlocking {
                store.add("doc-a", PaperAttachmentInput("image/jpeg", "one-more".encodeToByteArray()))
            }
        }
        assertEquals(PaperAttachmentError.TOO_MANY_ATTACHMENTS, failed.error)
        assertEquals(20, store.listAttachments("doc-a").size)

        val other = store.add("doc-b", PaperAttachmentInput("image/jpeg", "other".encodeToByteArray()))
        assertEquals("doc-b", other.documentId)
        assertEquals(1, store.listAttachments("doc-b").size)
        assertEquals(20, store.listAttachments("doc-a").size)
    }

    @Test
    fun `deletes an attachment from the index before removing its file`() = runBlocking {
        var deleteSucceeds = false
        val store = newStore(deleteFile = { deleteSucceeds && it.delete() })
        val first = store.add("doc-1", PaperAttachmentInput("image/jpeg", "one".encodeToByteArray()))
        val second = store.add("doc-1", PaperAttachmentInput("image/jpeg", "two".encodeToByteArray()))
        val firstFile = File(papersDir(), "doc-1/${first.attachmentId}.bin")
        assertTrue(firstFile.exists())

        // Simulate a failing file delete: the index entry must be gone anyway.
        assertTrue(store.deleteAttachment(first.attachmentId))
        assertTrue(firstFile.exists())
        val afterFailure = store.listAttachments("doc-1")
        assertEquals(listOf(second), afterFailure)
        assertFalse(store.deleteAttachment(first.attachmentId))

        // The next cleanup pass removes the orphan file without a dangling entry.
        deleteSucceeds = true
        assertTrue(store.pruneOrphans(setOf("doc-1")) >= 1)
        assertFalse(firstFile.exists())
        assertEquals(listOf(second), store.listAttachments("doc-1"))
    }

    @Test
    fun `deletes every local attachment of a document and keeps other documents`() = runBlocking {
        val store = newStore()
        val a1 = store.add("doc-a", PaperAttachmentInput("application/pdf", "a1".encodeToByteArray()))
        val a2 = store.add("doc-a", PaperAttachmentInput("image/png", "a2".encodeToByteArray()))
        val b1 = store.add("doc-b", PaperAttachmentInput("application/pdf", "b1".encodeToByteArray()))
        assertTrue(File(papersDir(), "doc-a/${a1.attachmentId}.bin").exists())
        assertTrue(File(papersDir(), "doc-a/${a2.attachmentId}.bin").exists())

        assertEquals(2, store.deleteDocument("doc-a"))
        assertFalse(File(papersDir(), "doc-a").exists())
        assertTrue(store.listAttachments("doc-a").isEmpty())
        assertEquals(listOf(b1), store.listAttachments("doc-b"))
        assertTrue(File(papersDir(), "doc-b/${b1.attachmentId}.bin").exists())

        assertEquals(1, store.deleteForMissingDocument("doc-b"))
        assertFalse(File(papersDir(), "doc-b").exists())
        assertTrue(store.listAttachments("doc-b").isEmpty())
    }

    @Test
    fun `prunes documents missing from the visible list plus stray and unreferenced files`() = runBlocking {
        val store = newStore()
        val a1 = store.add("doc-a", PaperAttachmentInput("image/jpeg", "a1".encodeToByteArray()))
        val a2 = store.add("doc-a", PaperAttachmentInput("image/jpeg", "a2".encodeToByteArray()))
        val b1 = store.add("doc-b", PaperAttachmentInput("image/jpeg", "b1".encodeToByteArray()))
        val stray = File(papersDir(), "doc-a/stray.bin").apply {
            parentFile?.mkdirs()
            writeBytes("cipher".encodeToByteArray())
        }

        val removed = store.pruneOrphans(setOf("doc-a"))
        assertEquals(2, removed)
        assertFalse(File(papersDir(), "doc-b").exists())
        assertFalse(stray.exists())
        assertEquals(listOf(a1, a2), store.listAttachments("doc-a"))
        assertTrue(store.listAttachments("doc-b").isEmpty())
        assertFalse(File(papersDir(), "doc-a/${b1.attachmentId}.bin").exists())

        // A dangling index entry (file gone) is also cleaned on the next sync.
        val missing = File(papersDir(), "doc-a/${a2.attachmentId}.bin")
        assertTrue(missing.delete())
        assertTrue(store.pruneOrphans(setOf("doc-a")) >= 1)
        assertEquals(listOf(a1), store.listAttachments("doc-a"))
    }

    @Test
    fun `detects tampered attachment and corrupted metadata index`() = runBlocking {
        val store = newStore()
        val attachment = store.add("doc-1", PaperAttachmentInput("application/pdf", "pdf".encodeToByteArray()))
        val file = File(papersDir(), "doc-1/${attachment.attachmentId}.bin")
        val tampered = file.readBytes().also { it[it.lastIndex] = (it.last() + 1).toByte() }
        file.writeBytes(tampered)
        assertThrowsError(PaperAttachmentError.READ_FAILED) {
            store.readAttachment(attachment.attachmentId)
        }

        val metaFile = File(papersDir(), "index.meta.json")
        metaFile.writeText("not-a-metadata-index")
        assertThrowsError(PaperAttachmentError.INDEX_CORRUPT) {
            store.listAttachments("doc-1")
        }
    }

    @Test
    fun `returns not found for unknown attachments and empty lists when nothing exists`() = runBlocking {
        val store = newStore()
        assertTrue(store.listAttachments("doc-1").isEmpty())
        assertEquals(0, crypto.prompts)
        assertFalse(store.deleteAttachment("missing"))
        assertThrowsError(PaperAttachmentError.ATTACHMENT_NOT_FOUND) {
            store.readAttachment("missing")
        }
        val added = store.add("doc-1", PaperAttachmentInput("image/jpeg", "one".encodeToByteArray()))
        assertThrowsError(PaperAttachmentError.ATTACHMENT_NOT_FOUND) {
            store.readAttachment("unknown")
        }
        assertNotNull(store.readAttachment(added.attachmentId).attachment)
    }

    @Test
    fun `reads several attachments under one unlock preserving the requested order`() = runBlocking {
        val store = newStore()
        val pdfBytes = "%PDF-1.7\none".encodeToByteArray()
        val jpgBytes = ByteArray(3000) { index -> (index % 200).toByte() }
        val added = store.addAll(
            "doc-1",
            listOf(
                PaperAttachmentInput("application/pdf", pdfBytes),
                PaperAttachmentInput("image/jpeg", jpgBytes),
            ),
        )
        assertEquals(1, crypto.prompts)

        val ordered = store.readAttachments(
            listOf(added[1].attachmentId, added[0].attachmentId),
        )
        assertEquals(2, crypto.prompts)
        assertEquals(listOf(added[1], added[0]), ordered.map { it.attachment })
        assertArrayEquals(jpgBytes, ordered[0].bytes)
        assertArrayEquals(pdfBytes, ordered[1].bytes)

        assertTrue(store.readAttachments(emptyList()).isEmpty())
        assertEquals(2, crypto.prompts)
    }

    @Test
    fun `reading several maps not found, read failed and auth errors`() = runBlocking {
        val store = newStore()
        val first = store.add("doc-1", PaperAttachmentInput("application/pdf", "one".encodeToByteArray()))
        val second = store.add("doc-1", PaperAttachmentInput("application/pdf", "two".encodeToByteArray()))
        assertEquals(2, crypto.prompts)

        assertThrowsError(PaperAttachmentError.ATTACHMENT_NOT_FOUND) {
            store.readAttachments(listOf(first.attachmentId, "missing"))
        }
        assertEquals(3, crypto.prompts)

        val secondFile = File(papersDir(), "doc-1/${second.attachmentId}.bin")
        secondFile.writeBytes(
            secondFile.readBytes().also { it[it.lastIndex] = (it.last() + 1).toByte() },
        )
        assertThrowsError(PaperAttachmentError.READ_FAILED) {
            store.readAttachments(listOf(first.attachmentId, second.attachmentId))
        }
        assertEquals(4, crypto.prompts)

        crypto.failure = PaperAttachmentError.AUTH_CANCELLED
        assertThrowsError(PaperAttachmentError.AUTH_CANCELLED) {
            store.readAttachments(listOf(first.attachmentId))
        }
        crypto.failure = null

        authenticator.secure = false
        assertThrowsError(PaperAttachmentError.SCREEN_LOCK_REQUIRED) {
            store.readAttachments(listOf(first.attachmentId))
        }
    }

    private fun writeLegacyIndex(entries: List<Pair<PaperAttachment, ByteArray>>) {
        val root = papersDir()
        root.mkdirs()
        val index = PaperAttachmentIndex(attachments = entries.map { it.first })
        val encoded = Json.encodeToString(PaperAttachmentIndex.serializer(), index).encodeToByteArray()
        writeFileAtomically(File(root, "index.enc"), PaperEncryptedBlob.seal(crypto.key, encoded))
        entries.forEach { (attachment, bytes) ->
            val dir = File(root, attachment.documentId)
            dir.mkdirs()
            writeFileAtomically(
                File(dir, "${attachment.attachmentId}.bin"),
                PaperEncryptedBlob.seal(crypto.key, bytes),
            )
        }
    }

    @Test
    fun `legacy encrypted index lists nothing without unlock and migrates once on demand`() = runBlocking {
        val legacyBytes = "legacy-SECRET".encodeToByteArray()
        val legacyAttachment = PaperAttachment(
            "doc-1",
            "old-att",
            PaperAttachmentKind.PHOTO,
            "image/jpeg",
            legacyBytes.size.toLong(),
            123L,
            "old.jpg",
            qr = true,
        )
        writeLegacyIndex(listOf(legacyAttachment to legacyBytes))
        val store = newStore()

        assertTrue(store.needsMetadataMigration())
        assertTrue(store.listAttachments("doc-1").isEmpty())
        assertTrue(store.attachmentCounts().isEmpty())
        assertEquals(0, crypto.prompts)

        assertTrue(store.migrateMetadata())
        assertEquals(1, crypto.prompts)
        assertFalse(store.needsMetadataMigration())
        assertFalse(File(papersDir(), "index.enc").exists())
        assertTrue(File(papersDir(), "index.meta.json").isFile)
        assertEquals(listOf(legacyAttachment), store.listAttachments("doc-1"))
        assertEquals(mapOf("doc-1" to 1), store.attachmentCounts())
        assertEquals(1, crypto.prompts)

        assertFalse(store.migrateMetadata())
        assertEquals(1, crypto.prompts)

        val opened = store.readAttachment("old-att")
        assertEquals(2, crypto.prompts)
        assertArrayEquals(legacyBytes, opened.bytes)
        assertEquals(legacyAttachment, opened.attachment)
    }

    @Test
    fun `first unlock migrates legacy index when opening or adding`() = runBlocking {
        val dir = temp.newFolder("legacy-open")
        val openCrypto = FakeUnlockableCrypto()
        val legacyBytes = "legacy-open".encodeToByteArray()
        val legacyAttachment = PaperAttachment(
            "doc-1",
            "old-att",
            PaperAttachmentKind.PHOTO,
            "image/jpeg",
            legacyBytes.size.toLong(),
            10L,
            "old.jpg",
        )
        val root = File(dir, "027apps/papers").apply { mkdirs() }
        val legacyIndex = PaperAttachmentIndex(attachments = listOf(legacyAttachment))
        writeFileAtomically(
            File(root, "index.enc"),
            PaperEncryptedBlob.seal(
                openCrypto.key,
                Json.encodeToString(PaperAttachmentIndex.serializer(), legacyIndex).encodeToByteArray(),
            ),
        )
        File(root, "doc-1").mkdirs()
        writeFileAtomically(
            File(root, "doc-1/old-att.bin"),
            PaperEncryptedBlob.seal(openCrypto.key, legacyBytes),
        )
        val store = PaperAttachmentStore(
            filesDir = dir,
            crypto = openCrypto,
            authenticator = FakeAuthenticator(),
        )
        assertEquals(0, openCrypto.prompts)
        val opened = store.readAttachment("old-att")
        assertEquals(1, openCrypto.prompts)
        assertArrayEquals(legacyBytes, opened.bytes)
        assertFalse(store.needsMetadataMigration())
        assertFalse(File(root, "index.enc").exists())
        assertEquals(listOf(legacyAttachment), store.listAttachments("doc-1"))
        assertEquals(1, openCrypto.prompts)

        val addDir = temp.newFolder("legacy-add")
        val addCrypto = FakeUnlockableCrypto()
        val root2 = File(addDir, "027apps/papers").apply { mkdirs() }
        writeFileAtomically(
            File(root2, "index.enc"),
            PaperEncryptedBlob.seal(
                addCrypto.key,
                Json.encodeToString(PaperAttachmentIndex.serializer(), legacyIndex).encodeToByteArray(),
            ),
        )
        File(root2, "doc-1").mkdirs()
        writeFileAtomically(
            File(root2, "doc-1/old-att.bin"),
            PaperEncryptedBlob.seal(addCrypto.key, legacyBytes),
        )
        var sequence = 0
        val addStore = PaperAttachmentStore(
            filesDir = addDir,
            crypto = addCrypto,
            authenticator = FakeAuthenticator(),
            newAttachmentId = { "att-${++sequence}" },
        )
        val added = addStore.add("doc-1", PaperAttachmentInput("image/png", "new".encodeToByteArray()))
        assertEquals(1, addCrypto.prompts)
        assertEquals(listOf("old-att", added.attachmentId), addStore.listAttachments("doc-1").map { it.attachmentId })
        assertEquals(1, addCrypto.prompts)
        assertFalse(File(root2, "index.enc").exists())
    }

    @Test
    fun `prune leaves legacy-only files untouched and deleteDocument migrates then removes`() = runBlocking {
        val bytes = "legacy-safe".encodeToByteArray()
        val attachment = PaperAttachment(
            "doc-1",
            "old-att",
            PaperAttachmentKind.PHOTO,
            "image/jpeg",
            bytes.size.toLong(),
            5L,
        )
        writeLegacyIndex(listOf(attachment to bytes))
        val store = newStore()

        assertEquals(0, store.pruneOrphans(emptySet()))
        assertEquals(0, crypto.prompts)
        assertTrue(File(papersDir(), "index.enc").isFile)
        assertTrue(File(papersDir(), "doc-1/old-att.bin").isFile)
        assertTrue(store.hasLocalAttachments())

        assertEquals(1, store.deleteDocument("doc-1"))
        assertEquals(1, crypto.prompts)
        assertFalse(File(papersDir(), "doc-1").exists())
        assertFalse(store.needsMetadataMigration())
        assertTrue(store.listAttachments("doc-1").isEmpty())
    }

    @Test
    fun `corrupt legacy index fails migration without losing the file`() = runBlocking {
        val root = papersDir().apply { mkdirs() }
        File(root, "index.enc").writeBytes("not-an-encrypted-index".encodeToByteArray())
        val store = newStore()
        assertTrue(store.needsMetadataMigration())
        assertTrue(store.listAttachments("doc-1").isEmpty())
        assertEquals(0, crypto.prompts)
        assertThrowsError(PaperAttachmentError.INDEX_CORRUPT) {
            store.migrateMetadata()
        }
        assertEquals(1, crypto.prompts)
        assertTrue(File(root, "index.enc").isFile)
        assertFalse(File(root, "index.meta.json").exists())
    }
}
