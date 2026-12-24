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

    private fun namespacedStore(namespace: String): PaperAttachmentStore =
        PaperAttachmentStore(
            filesDir = filesDir,
            crypto = crypto,
            authenticator = authenticator,
            clock = { now++ },
            newAttachmentId = { "att-${++idSequence}" },
            namespace = namespace,
        )

    @Test
    fun `namespaced stores keep two accounts' files, key and index separate (F-03)`() = runBlocking {
        val ana = namespacedStore(PaperAttachmentPaths.namespaceOf("https://a.test", "ana"))
        val luis = namespacedStore(PaperAttachmentPaths.namespaceOf("https://a.test", "luis"))
        ana.add("doc-1", PaperAttachmentInput("image/jpeg", "ana-secret".encodeToByteArray(), "a.jpg"))
        luis.add("doc-1", PaperAttachmentInput("image/jpeg", "luis-secret".encodeToByteArray(), "l.jpg"))

        // Each account lists only its own attachment for the same document id.
        assertEquals(listOf("a.jpg"), ana.listAttachments("doc-1").map { it.originalName })
        assertEquals(listOf("l.jpg"), luis.listAttachments("doc-1").map { it.originalName })
        assertEquals(1, ana.listAttachments("doc-1").size)
        assertEquals(1, luis.listAttachments("doc-1").size)

        // The two namespaces live under the papers root as distinct directories.
        val root = papersDir()
        val namespaces = root.listFiles()?.map { it.name }?.toSet() ?: emptySet()
        assertTrue(namespaces.contains(PaperAttachmentPaths.namespaceOf("https://a.test", "ana")))
        assertTrue(namespaces.contains(PaperAttachmentPaths.namespaceOf("https://a.test", "luis")))
    }

    @Test
    fun `export reads only the requested visible document ids`() = runBlocking {
        val store = newStore()
        store.add("doc-1", PaperAttachmentInput("image/jpeg", "one".encodeToByteArray()))
        store.add("doc-2", PaperAttachmentInput("image/jpeg", "two".encodeToByteArray()))

        val filtered = store.readAllForExport(setOf("doc-1"))
        assertEquals(listOf("doc-1"), filtered.map { it.attachment.documentId })
        val all = store.readAllForExport()
        assertEquals(setOf("doc-1", "doc-2"), all.map { it.attachment.documentId }.toSet())
        // Wipe the decrypted bytes as the export path does.
        filtered.forEach { it.bytes.fill(0) }
        all.forEach { it.bytes.fill(0) }
    }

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

    private fun cycle(
        id: String = "cycle-1",
        documentId: String = "doc-1",
        before: String? = "2024-01-01",
        after: String? = "2027-01-01",
        numberLast4: String? = "1111",
    ) = PaperRenewalCycleRecord(
        id = id,
        documentId = documentId,
        expiresBefore = before,
        expiresAfter = after,
        startedOn = "2026-12-21",
        finishedOn = "2026-12-21",
        numberLast4 = numberLast4,
    )

    @Test
    fun `cycleId round trips, is omitted when null and old metadata loads as current and no cycles`() = runBlocking {
        val store = newStore()
        val first = store.add(
            "doc-1",
            PaperAttachmentInput(PaperAttachmentMimes.JPEG, "one".encodeToByteArray(), "one.jpg"),
        )
        val second = store.addAll(
            "doc-1",
            listOf(PaperAttachmentInput(PaperAttachmentMimes.PDF, "%PDF-1.7".encodeToByteArray())),
            cycleId = "cycle-a",
        ).single()
        assertNull(first.cycleId)
        assertEquals("cycle-a", second.cycleId)
        assertEquals(listOf(first, second), store.listAttachments("doc-1"))
        val index = Json.decodeFromString(
            PaperAttachmentIndex.serializer(),
            File(papersDir(), "index.meta.json").readText(),
        )
        val entries = Json.parseToJsonElement(File(papersDir(), "index.meta.json").readText())
            .jsonObject.getValue("attachments").jsonArray
        assertFalse(entries[0].jsonObject.containsKey("cycleId"))
        assertEquals("\"cycle-a\"", entries[1].jsonObject.getValue("cycleId").toString())
        assertEquals(emptyList<PaperRenewalCycleRecord>(), index.cycles)

        // An index written by the previous version has neither cycleId nor cycles.
        val legacyMeta = """{"version":1,"attachments":[{"documentId":"doc-2","attachmentId":"old","kind":"photo","mime":"image/jpeg","size":3,"createdAt":9,"originalName":"old.jpg"}]}"""
        File(papersDir(), "index.meta.json").writeText(legacyMeta)
        val legacyStore = newStore()
        assertEquals(null, legacyStore.listAttachments("doc-2").single().cycleId)
        assertEquals(emptyList<PaperRenewalCycleRecord>(), legacyStore.listCycles("doc-2"))
    }

    @Test
    fun `saves cycles newest first and prunes and deletes them with their document`() = runBlocking {
        val old = cycle(id = "cycle-old", before = "2020-01-01", after = "2023-01-01")
        val new = cycle(id = "cycle-new", before = "2023-01-01", after = "2026-01-01")
        val store = newStore()
        assertEquals(listOf(old), store.saveRenewalCycle("doc-1", old))
        assertEquals(listOf(new, old), store.saveRenewalCycle("doc-1", new))
        assertEquals(
            listOf(new.copy(numberLast4 = "9999"), old),
            store.saveRenewalCycle("doc-1", new.copy(numberLast4 = "9999")),
        )
        assertEquals(3, crypto.prompts)
        assertEquals(2, store.saveRenewalCycle("doc-1", old).size)
        store.saveRenewalCycle("doc-2", cycle(id = "cycle-doc2", documentId = "doc-2"))
        assertEquals(1, store.listCycles("doc-2").size)
        val before = crypto.prompts
        assertEquals(2, store.listCycles("doc-1").size)
        assertEquals(1, store.listCycles("doc-2").size)
        assertEquals(before, crypto.prompts)

        assertEquals(0, store.pruneOrphans(setOf("doc-2")))
        assertEquals(emptyList<PaperRenewalCycleRecord>(), store.listCycles("doc-1"))
        assertEquals(1, store.listCycles("doc-2").size)

        store.saveRenewalCycle("doc-2", old.copy(documentId = "doc-2"))
        store.deleteDocument("doc-2")
        assertEquals(emptyList<PaperRenewalCycleRecord>(), store.listCycles("doc-2"))
        assertFalse(File(papersDir(), "index.meta.json").exists())
    }

    @Test
    fun `renewal with new files keeps old files under the closed cycle or deletes them`() = runBlocking {
        val store = newStore()
        val old = store.add("doc-1", PaperAttachmentInput(PaperAttachmentMimes.JPEG, "old".encodeToByteArray(), "old.jpg"))
        val closed = cycle(id = "cycle-close")
        val newFiles = listOf(
            PaperAttachmentInput(PaperAttachmentMimes.JPEG, "new-1".encodeToByteArray(), "new-1.jpg"),
            PaperAttachmentInput(PaperAttachmentMimes.PDF, "%PDF-1.7".encodeToByteArray(), "new.pdf"),
        )
        val afterKeep = store.applyRenewal(
            PaperRenewalPlan(
                documentId = "doc-1",
                cycle = closed,
                closedCycleId = closed.id,
                filesSource = PaperRenewalFilesSource.NEW_FILES,
                oldFilesAction = PaperOldCycleFilesAction.KEEP,
                newInputs = newFiles,
            ),
        )
        assertEquals(listOf("cycle-close", null, null), afterKeep.map { it.cycleId })
        assertEquals(old.attachmentId, afterKeep.first().attachmentId)
        assertEquals(old.attachmentId, store.listAttachments("doc-1").first { it.cycleId == closed.id }.attachmentId)
        assertEquals(listOf(closed), store.listCycles("doc-1"))
        assertEquals(2, store.listAttachments("doc-1").count { it.cycleId == null })
        // Old bytes stay readable under history.
        assertArrayEquals("old".encodeToByteArray(), store.readAttachment(old.attachmentId).bytes)

        val closed2 = cycle(id = "cycle-2", before = "2027-01-01", after = "2030-01-01")
        val currentIds = store.listAttachments("doc-1").filter { it.cycleId == null }.map { it.attachmentId }
        val afterDelete = store.applyRenewal(
            PaperRenewalPlan(
                documentId = "doc-1",
                cycle = closed2,
                closedCycleId = closed2.id,
                filesSource = PaperRenewalFilesSource.NEW_FILES,
                oldFilesAction = PaperOldCycleFilesAction.DELETE,
                newInputs = listOf(PaperAttachmentInput(PaperAttachmentMimes.JPEG, "third".encodeToByteArray())),
            ),
        )
        assertEquals(1, afterDelete.count { it.cycleId == null })
        assertEquals(1, afterDelete.count { it.cycleId == closed.id })
        assertTrue(afterDelete.none { it.attachmentId in currentIds })
        for (id in currentIds) assertFalse(File(papersDir(), "doc-1/$id.bin").exists())
        assertTrue(File(papersDir(), "doc-1/${old.attachmentId}.bin").exists())
    }

    @Test
    fun `renewal reusing current files duplicates for keep and moves them for delete`() = runBlocking {
        val store = newStore()
        val oldBytes = "current-photo".encodeToByteArray()
        val old = store.add("doc-1", PaperAttachmentInput(PaperAttachmentMimes.JPEG, oldBytes, "photo.jpg"))
        val closed = cycle(id = "cycle-keep")
        val afterKeep = store.applyRenewal(
            PaperRenewalPlan(
                documentId = "doc-1",
                cycle = closed,
                closedCycleId = closed.id,
                filesSource = PaperRenewalFilesSource.USE_CURRENT,
                oldFilesAction = PaperOldCycleFilesAction.KEEP,
            ),
        )
        assertEquals(2, afterKeep.size)
        val tagged = afterKeep.single { it.cycleId == closed.id }
        val currentCopy = afterKeep.single { it.cycleId == null }
        assertEquals(old.attachmentId, tagged.attachmentId)
        assertTrue(currentCopy.attachmentId != old.attachmentId)
        assertEquals(old.originalName, currentCopy.originalName)
        assertEquals(old.qr, currentCopy.qr)
        assertEquals(old.size, currentCopy.size)
        assertArrayEquals(oldBytes, store.readAttachment(tagged.attachmentId).bytes)
        assertArrayEquals(oldBytes, store.readAttachment(currentCopy.attachmentId).bytes)
        assertEquals(listOf(tagged, currentCopy), store.listAttachments("doc-1"))

        val closed2 = cycle(id = "cycle-delete", before = "2027-01-01", after = "2030-01-01")
        val afterDelete = store.applyRenewal(
            PaperRenewalPlan(
                documentId = "doc-1",
                cycle = closed2,
                closedCycleId = closed2.id,
                filesSource = PaperRenewalFilesSource.USE_CURRENT,
                oldFilesAction = PaperOldCycleFilesAction.DELETE,
            ),
        )
        val current = afterDelete.single { it.cycleId == null }
        assertEquals(currentCopy.attachmentId, current.attachmentId)
        assertEquals(2, afterDelete.size)
        assertTrue(afterDelete.any { it.cycleId == closed.id })
        assertTrue(afterDelete.none { it.cycleId == closed2.id })
        assertTrue(File(papersDir(), "doc-1/${currentCopy.attachmentId}.bin").exists())
    }

    @Test
    fun `renewal refuses plans over 20 files without writing anything`() = runBlocking {
        val store = newStore()
        val current = store.addAll(
            "doc-1",
            (1..15).map { PaperAttachmentInput(PaperAttachmentMimes.JPEG, byteArrayOf(it.toByte())) },
        )
        val promptsBefore = crypto.prompts
        assertThrowsError(PaperAttachmentError.TOO_MANY_ATTACHMENTS) {
            store.applyRenewal(
                PaperRenewalPlan(
                    documentId = "doc-1",
                    cycle = cycle(),
                    closedCycleId = "cycle-1",
                    filesSource = PaperRenewalFilesSource.USE_CURRENT,
                    oldFilesAction = PaperOldCycleFilesAction.KEEP,
                ),
            )
        }
        assertEquals(promptsBefore + 1, crypto.prompts)
        assertEquals(15, store.listAttachments("doc-1").size)
        assertTrue(store.listAttachments("doc-1").all { it.cycleId == null })
        assertTrue(store.listCycles("doc-1").isEmpty())
        assertEquals(current.map { it.attachmentId }.toSet(), store.listAttachments("doc-1").map { it.attachmentId }.toSet())
        assertEquals(
            File(papersDir(), "doc-1").listFiles()?.count { it.name.endsWith(".bin") },
            15,
        )
    }

    @Test
    fun `deletes attachments per cycle and keeps other cycles and the current files`() = runBlocking {
        val store = newStore()
        val current = store.add("doc-1", PaperAttachmentInput(PaperAttachmentMimes.JPEG, "cur".encodeToByteArray()))
        val cycleA = store.addAll(
            "doc-1",
            listOf(PaperAttachmentInput(PaperAttachmentMimes.JPEG, "a".encodeToByteArray())),
            cycleId = "cycle-a",
        ).single()
        val cycleB = store.addAll(
            "doc-1",
            listOf(PaperAttachmentInput(PaperAttachmentMimes.PDF, "%PDF".encodeToByteArray())),
            cycleId = "cycle-b",
        ).single()

        assertEquals(1, store.deleteAttachmentsForCycle("doc-1", "cycle-a"))
        assertFalse(File(papersDir(), "doc-1/${cycleA.attachmentId}.bin").exists())
        assertEquals(listOf(current.attachmentId, cycleB.attachmentId), store.listAttachments("doc-1").map { it.attachmentId })
        assertTrue(store.deleteAttachment(cycleB.attachmentId))
        assertEquals(listOf(current.attachmentId), store.listAttachments("doc-1").map { it.attachmentId })
        assertEquals(0, store.deleteAttachmentsForCycle("doc-1", "missing"))
        assertEquals(1, store.deleteAttachmentsForCycle("doc-1", null))
        assertFalse(File(papersDir(), "doc-1/${current.attachmentId}.bin").exists())
        assertFalse(File(papersDir(), "doc-1").exists())
    }
}
