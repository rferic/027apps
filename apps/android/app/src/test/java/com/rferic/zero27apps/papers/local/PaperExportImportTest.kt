package com.rferic.zero27apps.papers.local

import android.app.Application
import android.content.Intent
import android.graphics.Bitmap
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.File
import java.time.LocalDate
import javax.crypto.Cipher
import javax.crypto.SecretKeyFactory
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.PBEKeySpec
import javax.crypto.spec.SecretKeySpec
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

class PaperExportRulesTest {
    @Test
    fun `passphrase needs twelve characters and a matching confirmation`() {
        assertEquals(
            PaperExportImportError.PASSPHRASE_TOO_SHORT,
            PaperExportRules.passphraseIssue("short", "short"),
        )
        assertEquals(
            PaperExportImportError.PASSPHRASE_TOO_SHORT,
            PaperExportRules.passphraseIssue("elevenchars", null),
        )
        assertEquals(
            PaperExportImportError.PASSPHRASE_MISMATCH,
            PaperExportRules.passphraseIssue("correct horse battery", "correct horse batteru"),
        )
        assertEquals(null, PaperExportRules.passphraseIssue("correct horse", "correct horse"))
        assertEquals(null, PaperExportRules.passphraseIssue("correct horse", null))
        assertEquals(null, PaperExportRules.passphraseIssue("twelve chars", "twelve chars"))
    }
}

class PaperExportContainerTest {
    @Before
    fun setUp() {
        paperTestsUseSunJce()
    }

    private fun item(
        documentId: String,
        attachmentId: String,
        mime: String,
        bytes: ByteArray,
        originalName: String? = null,
        createdAt: Long = 1_700_000_000_000L,
    ) = PaperExportItem(
        PaperExportedAttachment(
            documentId = documentId,
            attachmentId = attachmentId,
            kind = PaperAttachmentMimes.kindOf(mime),
            mime = mime,
            size = bytes.size.toLong(),
            createdAt = createdAt,
            originalName = originalName,
        ),
        bytes,
    )

    private fun assertError(expected: PaperExportImportError, block: () -> Unit) {
        val error = assertThrows(PaperExportImportException::class.java) { block() }
        assertEquals(expected, error.error)
    }

    @Test
    fun `container has a versioned random-salt header and round trips matching documents`() {
        val passphrase = "correct horse battery"
        val pdf = "%PDF-1.7\nsecret-pdf-marker".encodeToByteArray()
        val jpeg = byteArrayOf(0xFF.toByte(), 0xD8.toByte(), 0xFF.toByte(), 1, 2, 3, 4)
        val items = listOf(
            item("doc-1", "att-1", PaperAttachmentMimes.JPEG, jpeg, "photo.jpg"),
            item("doc-2", "att-2", PaperAttachmentMimes.PDF, pdf, "passport.pdf", 1_700_000_000_001L),
        )
        val first = ByteArrayOutputStream()
        PaperExportContainer.writeContainer(first, passphrase, items)
        val bytes = first.toByteArray()
        val second = ByteArrayOutputStream()
        PaperExportContainer.writeContainer(second, passphrase, items)
        val secondBytes = second.toByteArray()

        assertEquals("PAPEREXP", bytes.copyOfRange(0, 8).toString(Charsets.US_ASCII))
        assertEquals(PaperExportContainer.FORMAT_VERSION.toByte(), bytes[8])
        assertEquals(PaperExportContainer.KDF_PBKDF2_SHA256.toByte(), bytes[9])
        assertEquals(68, PaperExportContainer.HEADER_SIZE)
        val header = PaperExportContainer.parseHeaderForTest(bytes)
        assertEquals(PaperExportContainer.DEFAULT_ITERATIONS, header.iterations)
        assertEquals(32, header.salt.size)
        assertEquals(12, header.nonce.size)
        assertEquals(bytes.size - PaperExportContainer.HEADER_SIZE, header.ciphertextLength.toInt())
        // Random salt and nonce make each container unique and the payload opaque.
        assertFalse(bytes.contentEquals(secondBytes))
        assertFalse(bytes.copyOfRange(10, 58).contentEquals(secondBytes.copyOfRange(10, 58)))
        val asText = bytes.toString(Charsets.ISO_8859_1)
        assertFalse(asText.contains("secret-pdf-marker"))
        assertFalse(asText.contains("doc-1"))

        val result = PaperExportContainer.readMatched(
            { ByteArrayInputStream(bytes) },
            passphrase,
            setOf("doc-1"),
        )
        assertEquals(2, result.attachments.size)
        assertEquals(items[0].metadata, result.attachments[0])
        assertEquals(items[1].metadata, result.attachments[1])
        assertEquals(1, result.matched.size)
        assertEquals("att-1", result.matched.single().attachment.attachmentId)
        assertEquals("doc-1", result.matched.single().attachment.documentId)
        assertTrue(result.matched.single().bytes.contentEquals(jpeg))
    }

    @Test
    fun `rejects bad magic, unsupported versions, unsupported kdf and malformed header values`() {
        val payload = listOf(item("doc-1", "att-1", PaperAttachmentMimes.JPEG, byteArrayOf(1, 2, 3)))
        val out = ByteArrayOutputStream().also { PaperExportContainer.writeContainer(it, "correct horse", payload) }
        val valid = out.toByteArray()

        fun read(mutated: ByteArray) = {
            PaperExportContainer.readMatched({ ByteArrayInputStream(mutated) }, "correct horse", setOf("doc-1"))
        }

        assertError(PaperExportImportError.INVALID_FORMAT) {
            read(valid.copyOf().also { it[0] = 'X'.code.toByte() })()
        }
        assertError(PaperExportImportError.UNSUPPORTED_VERSION) {
            read(valid.copyOf().also { it[8] = 2 })()
        }
        assertError(PaperExportImportError.UNSUPPORTED_KDF) {
            read(valid.copyOf().also { it[9] = 9 })()
        }
        assertError(PaperExportImportError.INVALID_FORMAT) {
            read(valid.copyOf().also { it[14] = 16 })()
        }
        assertError(PaperExportImportError.INVALID_FORMAT) {
            read(valid.copyOf().also { it[47] = 8 })()
        }
        assertError(PaperExportImportError.INVALID_FORMAT) {
            read(valid.copyOf().also { it[10] = 0; it[11] = 0; it[12] = 0; it[13] = 0 })()
        }
        assertError(PaperExportImportError.INVALID_FORMAT) { read(valid.copyOf(10))() }
        assertError(PaperExportImportError.INVALID_FORMAT) { read(valid.copyOf(valid.size - 1))() }
        assertError(PaperExportImportError.INVALID_FORMAT) { read(valid + 0)() }
    }

    @Test
    fun `wrong passphrase and tampered ciphertext or header fail authentication`() {
        val payload = listOf(item("doc-1", "att-1", PaperAttachmentMimes.JPEG, "secret".encodeToByteArray()))
        val out = ByteArrayOutputStream().also { PaperExportContainer.writeContainer(it, "correct horse", payload) }
        val valid = out.toByteArray()

        assertError(PaperExportImportError.WRONG_PASSPHRASE) {
            PaperExportContainer.readMatched(
                { ByteArrayInputStream(valid) },
                "wrong passphrase!!",
                setOf("doc-1"),
            )
        }
        val tamperedCiphertext = valid.copyOf().also { it[it.lastIndex] = (it.last() + 1).toByte() }
        assertError(PaperExportImportError.WRONG_PASSPHRASE) {
            PaperExportContainer.readMatched(
                { ByteArrayInputStream(tamperedCiphertext) },
                "correct horse",
                setOf("doc-1"),
            )
        }
        val tamperedNonce = valid.copyOf().also { it[48] = (it[48] + 1).toByte() }
        assertError(PaperExportImportError.WRONG_PASSPHRASE) {
            PaperExportContainer.readMatched(
                { ByteArrayInputStream(tamperedNonce) },
                "correct horse",
                setOf("doc-1"),
            )
        }
    }

    private fun sealRawPayload(passphrase: String, plaintext: ByteArray): ByteArray {
        val salt = ByteArray(32) { 1 }
        val nonce = ByteArray(12) { 2 }
        val iterations = 210_000
        val header = ByteArray(68)
        "PAPEREXP".encodeToByteArray().copyInto(header, 0)
        header[8] = 1
        header[9] = 1
        header[10] = (iterations ushr 24).toByte()
        header[11] = (iterations ushr 16).toByte()
        header[12] = (iterations ushr 8).toByte()
        header[13] = iterations.toByte()
        header[14] = 32
        salt.copyInto(header, 15)
        header[47] = 12
        nonce.copyInto(header, 48)
        val ciphertextLength = plaintext.size + 16L
        for (index in 0 until 8) {
            header[60 + index] = (ciphertextLength ushr (56 - index * 8)).toByte()
        }
        val spec = PBEKeySpec(passphrase.toCharArray(), salt, iterations, 256)
        val key = SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256")
            .generateSecret(spec)
            .encoded
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE, SecretKeySpec(key, "AES"), GCMParameterSpec(128, nonce))
        cipher.updateAAD(header)
        val ciphertext = cipher.doFinal(plaintext)
        return header + ciphertext
    }

    @Test
    fun `read rejects malformed payloads even when the container tag is valid`() {
        val passphrase = "correct horse"
        val malformedJson = intBytesForTest(4) + "{bad".encodeToByteArray()
        assertError(PaperExportImportError.INVALID_FORMAT) {
            PaperExportContainer.readMatched(
                { ByteArrayInputStream(sealRawPayload(passphrase, malformedJson)) },
                passphrase,
                setOf("doc-1"),
            )
        }
        val metadata = """{"version":2,"attachments":[]}""".encodeToByteArray()
        val unsupportedPayload = intBytesForTest(metadata.size) + metadata
        assertError(PaperExportImportError.UNSUPPORTED_VERSION) {
            PaperExportContainer.readMatched(
                { ByteArrayInputStream(sealRawPayload(passphrase, unsupportedPayload)) },
                passphrase,
                setOf("doc-1"),
            )
        }
        val mismatch = """{"version":1,"attachments":[{"documentId":"doc-1","attachmentId":"att-1","kind":"photo","mime":"image/jpeg","size":5,"createdAt":1}]}""".encodeToByteArray()
        val wrongSizePayload = intBytesForTest(mismatch.size) + mismatch + byteArrayOf(1, 2)
        assertError(PaperExportImportError.INVALID_FORMAT) {
            PaperExportContainer.readMatched(
                { ByteArrayInputStream(sealRawPayload(passphrase, wrongSizePayload)) },
                passphrase,
                setOf("doc-1"),
            )
        }
    }

    private fun intBytesForTest(value: Int): ByteArray = ByteArray(4).also {
        it[0] = (value ushr 24).toByte()
        it[1] = (value ushr 16).toByte()
        it[2] = (value ushr 8).toByte()
        it[3] = value.toByte()
    }

    @Test
    fun `write validates metadata and read skips unmatched documents`() {
        val invalidId = listOf(item("../escape", "att-1", PaperAttachmentMimes.JPEG, byteArrayOf(1)))
        assertError(PaperExportImportError.INVALID_FORMAT) {
            PaperExportContainer.writeContainer(ByteArrayOutputStream(), "correct horse", invalidId)
        }
        val invalidSize = listOf(
            PaperExportItem(
                PaperExportedAttachment(
                    documentId = "doc-1",
                    attachmentId = "att-1",
                    kind = PaperAttachmentKind.PHOTO,
                    mime = PaperAttachmentMimes.JPEG,
                    size = 99,
                    createdAt = 1,
                ),
                byteArrayOf(1, 2),
            ),
        )
        assertError(PaperExportImportError.INVALID_FORMAT) {
            PaperExportContainer.writeContainer(ByteArrayOutputStream(), "correct horse", invalidSize)
        }
        val payload = listOf(item("doc-1", "att-1", PaperAttachmentMimes.JPEG, byteArrayOf(1, 2, 3)))
        val out = ByteArrayOutputStream().also { PaperExportContainer.writeContainer(it, "correct horse", payload) }
        val result = PaperExportContainer.readMatched(
            { ByteArrayInputStream(out.toByteArray()) },
            "correct horse",
            emptySet(),
        )
        assertEquals(1, result.attachments.size)
        assertTrue(result.matched.isEmpty())
    }
}

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], application = Application::class)
class PaperExportFilePickerTest {
    @Test
    fun `create document intent asks the system where to save and suggests a dated container name`() {
        val intent = PaperExportFilePicker.createDocumentIntent(
            PaperExportFilePicker.suggestedExportName(LocalDate.of(2026, 12, 21)),
        )
        assertEquals(Intent.ACTION_CREATE_DOCUMENT, intent.action)
        assertTrue(intent.hasCategory(Intent.CATEGORY_OPENABLE))
        assertEquals("application/octet-stream", intent.type)
        assertEquals("papers-export-20261221.papersx", intent.getStringExtra(Intent.EXTRA_TITLE))
        assertTrue(intent.flags and Intent.FLAG_GRANT_WRITE_URI_PERMISSION != 0)
        assertFalse(intent.action == Intent.ACTION_SEND)
        assertEquals(null, intent.getStringExtra(Intent.EXTRA_STREAM))
    }

    @Test
    fun `import intent opens a document for one-off read filtered to backup files`() {
        val intent = PaperExportFilePicker.openDocumentIntent()
        assertEquals(Intent.ACTION_OPEN_DOCUMENT, intent.action)
        assertTrue(intent.hasCategory(Intent.CATEGORY_OPENABLE))
        assertEquals("*/*", intent.type)
        assertArrayEquals(
            arrayOf("application/octet-stream", "application/x-papersx", "application/x-papers-export"),
            intent.getStringArrayExtra(Intent.EXTRA_MIME_TYPES),
        )
        assertTrue(intent.flags and Intent.FLAG_GRANT_READ_URI_PERMISSION != 0)
        assertFalse(intent.flags and Intent.FLAG_GRANT_WRITE_URI_PERMISSION != 0)
        assertEquals(null, intent.getStringExtra(Intent.EXTRA_STREAM))
    }

    @Test
    fun `backup classification accepts only files with the export magic`() = runBlocking {
        val context: android.content.Context = org.robolectric.RuntimeEnvironment.getApplication()
        fun uriWith(bytes: ByteArray?): android.net.Uri {
            val uri = android.net.Uri.parse("content://com.example.provider/${bytes?.size ?: -1}-${System.nanoTime()}")
            if (bytes != null) {
                org.robolectric.Shadows.shadowOf(context.contentResolver)
                    .registerInputStream(uri, ByteArrayInputStream(bytes))
            }
            return uri
        }
        assertEquals(
            PaperBackupFileKind.BACKUP,
            PaperExportFilePicker.classifyBackup(context, uriWith("PAPEREXP".encodeToByteArray() + ByteArray(80))),
        )
        assertEquals(
            PaperBackupFileKind.NOT_BACKUP,
            PaperExportFilePicker.classifyBackup(context, uriWith("%PDF-1.7\nhello".encodeToByteArray())),
        )
        assertEquals(
            PaperBackupFileKind.NOT_BACKUP,
            PaperExportFilePicker.classifyBackup(context, uriWith(byteArrayOf(1, 2, 3))),
        )
        assertEquals(
            PaperBackupFileKind.UNREADABLE,
            PaperExportFilePicker.classifyBackup(context, uriWith(null)),
        )
    }
}

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], application = Application::class)
class PaperExportImportServiceTest {
    @get:Rule
    val temp = TemporaryFolder()

    private lateinit var filesDir: File
    private lateinit var crypto: FakeUnlockableCrypto
    private lateinit var authenticator: FakeAuthenticator
    private var idSequence = 0

    @Before
    fun setUp() {
        paperTestsUseSunJce()
        filesDir = temp.newFolder("files")
        crypto = FakeUnlockableCrypto()
        authenticator = FakeAuthenticator()
    }

    private fun newStore(
        dir: File = filesDir,
        sharedCrypto: FakeUnlockableCrypto = crypto,
        sharedAuth: FakeAuthenticator = authenticator,
    ): PaperAttachmentStore = PaperAttachmentStore(
        filesDir = dir,
        crypto = sharedCrypto,
        authenticator = sharedAuth,
        clock = { 1_700_000_000_000L + idSequence },
        newAttachmentId = { "att-${++idSequence}" },
    )

    private fun assertAttachmentError(expected: PaperAttachmentError, block: suspend () -> Unit) {
        val error = assertThrows(PaperAttachmentException::class.java) { runBlocking { block() } }
        assertEquals(expected, error.error)
    }

    private fun assertExportError(expected: PaperExportImportError, block: suspend () -> Unit) {
        val error = assertThrows(PaperExportImportException::class.java) { runBlocking { block() } }
        assertEquals(expected, error.error)
    }

    @Test
    fun `export reads local files with one unlock and never includes plaintext or server calls`() = runBlocking {
        val store = newStore()
        val jpeg = "jpeg-SECRET-MARKER".encodeToByteArray()
        val pdf = "%PDF-1.7-pdf-SECRET-MARKER".encodeToByteArray()
        val source = listOf(
            store.add("doc-a", PaperAttachmentInput(PaperAttachmentMimes.JPEG, jpeg, "foto.jpg")),
            store.add("doc-a", PaperAttachmentInput(PaperAttachmentMimes.PDF, pdf, "dni.pdf")),
            store.add("doc-b", PaperAttachmentInput("image/png", byteArrayOf(0x89.toByte(), 1, 2), "p.png")),
        )
        val promptsBefore = crypto.prompts
        val out = ByteArrayOutputStream()
        val count = PaperExportImport(store).export("correct horse battery") { out }
        assertEquals(3, count)
        assertEquals(promptsBefore + 1, crypto.prompts)
        val bytes = out.toByteArray()
        assertEquals("PAPEREXP", bytes.copyOfRange(0, 8).toString(Charsets.US_ASCII))
        val text = bytes.toString(Charsets.ISO_8859_1)
        assertFalse(text.contains("SECRET-MARKER"))
        assertFalse(text.contains("doc-a"))
        assertFalse(text.contains("foto.jpg"))

        // The source store still lists the same local files; export does not delete anything.
        assertEquals(3, listOf("doc-a", "doc-b").sumOf { store.listAttachments(it).size })
        assertEquals(source[0].attachmentId, store.listAttachments("doc-a").first().attachmentId)
    }

    @Test
    fun `export reports an empty store and requires a screen lock`() = runBlocking {
        val emptyStore = newStore()
        var opened = 0
        assertExportError(PaperExportImportError.EMPTY_EXPORT) {
            PaperExportImport(emptyStore).export("correct horse battery") {
                opened++
                ByteArrayOutputStream()
            }
        }
        assertEquals(0, opened)

        authenticator.secure = false
        assertAttachmentError(PaperAttachmentError.SCREEN_LOCK_REQUIRED) {
            PaperExportImport(emptyStore).export("correct horse battery") { ByteArrayOutputStream() }
        }
    }

    @Test
    fun `import restores matched attachments after one biometric unlock and reports unmatched`() = runBlocking {
        val sourceStore = newStore(temp.newFolder("source"))
        val jpeg = byteArrayOf(0xFF.toByte(), 0xD8.toByte(), 0xFF.toByte(), 9, 8, 7)
        val pdf = "%PDF-1.7\nrestored".encodeToByteArray()
        val first = sourceStore.add("doc-a", PaperAttachmentInput(PaperAttachmentMimes.JPEG, jpeg, "foto.jpg"))
        val second = sourceStore.add("doc-a", PaperAttachmentInput(PaperAttachmentMimes.PDF, pdf, "dni.pdf"))
        sourceStore.add("doc-b", PaperAttachmentInput("image/png", byteArrayOf(0x89.toByte(), 4, 5), "b.png"))
        val out = ByteArrayOutputStream()
        PaperExportImport(sourceStore).export("correct horse battery") { out }
        val container = out.toByteArray()

        val targetDir = temp.newFolder("target")
        val targetCrypto = FakeUnlockableCrypto()
        val targetAuth = FakeAuthenticator()
        val targetStore = newStore(targetDir, targetCrypto, targetAuth)
        val promptsBefore = targetCrypto.prompts
        val summary = PaperExportImport(targetStore).import(
            passphrase = "correct horse battery",
            openInput = { ByteArrayInputStream(container) },
            visibleDocumentIds = setOf("doc-a"),
        )

        assertEquals(PaperImportSummary(restored = 2, unmatched = 1, skipped = 0), summary)
        assertEquals(promptsBefore + 1, targetCrypto.prompts)
        val restored = targetStore.listAttachments("doc-a")
        assertEquals(listOf(first, second), restored)
        assertTrue(targetStore.readAttachment(first.attachmentId).bytes.contentEquals(jpeg))
        assertTrue(targetStore.readAttachment(second.attachmentId).bytes.contentEquals(pdf))
        assertTrue(targetStore.listAttachments("doc-b").isEmpty())
        assertFalse(File(targetDir, "027apps/papers/doc-b").exists())
        // Only ciphertext files plus the metadata index (names and sizes only).
        for (file in targetDir.walkTopDown().filter { it.isFile }) {
            val text = file.readBytes().toString(Charsets.ISO_8859_1)
            assertFalse("${file.name} leaked plaintext", text.contains("restored"))
            if (file.name != "index.meta.json") {
                assertFalse("${file.name} leaked photo bytes", text.contains("foto.jpg"))
            }
        }
    }

    @Test
    fun `importing again skips existing attachments without overwriting them`() = runBlocking {
        val sourceStore = newStore(temp.newFolder("source"))
        val original = "original-photo".encodeToByteArray()
        sourceStore.add("doc-a", PaperAttachmentInput(PaperAttachmentMimes.JPEG, original, "foto.jpg"))
        sourceStore.add("doc-b", PaperAttachmentInput(PaperAttachmentMimes.PDF, "%PDF-1.7".encodeToByteArray()))
        val out = ByteArrayOutputStream()
        PaperExportImport(sourceStore).export("correct horse battery") { out }
        val container = out.toByteArray()

        val targetStore = newStore(temp.newFolder("target"), FakeUnlockableCrypto(), FakeAuthenticator())
        val firstImport = PaperExportImport(targetStore).import(
            "correct horse battery",
            { ByteArrayInputStream(container) },
            setOf("doc-a"),
        )
        assertEquals(PaperImportSummary(restored = 1, unmatched = 1, skipped = 0), firstImport)
        val storedBefore = targetStore.listAttachments("doc-a").single()
        val bytesBefore = File(filesDirOf(targetStore), "027apps/papers/doc-a/${storedBefore.attachmentId}.bin")
            .readBytes()

        val secondImport = PaperExportImport(targetStore).import(
            "correct horse battery",
            { ByteArrayInputStream(container) },
            setOf("doc-a", "doc-b"),
        )
        assertEquals(PaperImportSummary(restored = 1, unmatched = 0, skipped = 1), secondImport)
        assertTrue(targetStore.readAttachment(storedBefore.attachmentId).bytes.contentEquals(original))
        assertTrue(
            bytesBefore.contentEquals(
                File(filesDirOf(targetStore), "027apps/papers/doc-a/${storedBefore.attachmentId}.bin").readBytes(),
            ),
        )
    }

    @Test
    fun `import fails on wrong passphrase before asking for biometrics and keeps storage untouched`() = runBlocking {
        val sourceStore = newStore(temp.newFolder("source"))
        sourceStore.add("doc-a", PaperAttachmentInput(PaperAttachmentMimes.JPEG, "photo".encodeToByteArray()))
        val out = ByteArrayOutputStream()
        PaperExportImport(sourceStore).export("correct horse battery") { out }
        val container = out.toByteArray()

        val targetDir = temp.newFolder("target")
        val targetCrypto = FakeUnlockableCrypto()
        val targetStore = newStore(targetDir, targetCrypto, FakeAuthenticator())
        val promptsBefore = targetCrypto.prompts
        assertExportError(PaperExportImportError.WRONG_PASSPHRASE) {
            PaperExportImport(targetStore).import(
                "not the passphrase",
                { ByteArrayInputStream(container) },
                setOf("doc-a"),
            )
        }
        assertEquals(promptsBefore, targetCrypto.prompts)
        assertFalse(File(targetDir, "027apps/papers").exists())
    }

    @Test
    fun `import requires a screen lock and empty matches need no unlock`() = runBlocking {
        val sourceStore = newStore(temp.newFolder("source"))
        sourceStore.add("doc-a", PaperAttachmentInput(PaperAttachmentMimes.JPEG, "photo".encodeToByteArray()))
        val out = ByteArrayOutputStream()
        PaperExportImport(sourceStore).export("correct horse battery") { out }
        val container = out.toByteArray()

        val unlockedDir = temp.newFolder("unlocked")
        val unlockedCrypto = FakeUnlockableCrypto()
        val unlockedStore = newStore(unlockedDir, unlockedCrypto, FakeAuthenticator())
        val promptsBefore = unlockedCrypto.prompts
        val unmatched = PaperExportImport(unlockedStore).import(
            "correct horse battery",
            { ByteArrayInputStream(container) },
            emptySet(),
        )
        assertEquals(PaperImportSummary(restored = 0, unmatched = 1, skipped = 0), unmatched)
        assertEquals(promptsBefore, unlockedCrypto.prompts)

        val lockedDir = temp.newFolder("locked")
        val lockedStore = newStore(lockedDir, FakeUnlockableCrypto(), FakeAuthenticator(secure = false, canAuth = false))
        assertAttachmentError(PaperAttachmentError.SCREEN_LOCK_REQUIRED) {
            PaperExportImport(lockedStore).import(
                "correct horse battery",
                { ByteArrayInputStream(container) },
                setOf("doc-a"),
            )
        }
        assertFalse(File(lockedDir, "027apps/papers").exists())
    }

    @Test
    fun `restore skips entries over the per-document limit and rejects invalid metadata`() = runBlocking {
        val store = newStore()
        val inputs = (1..19).map { PaperAttachmentInput(PaperAttachmentMimes.JPEG, byteArrayOf(1, 2, it.toByte())) }
        store.addAll("doc-a", inputs)
        val restored = listOf(
            PaperRestoredAttachment(
                PaperAttachment("doc-a", "new-1", PaperAttachmentKind.PHOTO, PaperAttachmentMimes.JPEG, 1, 1),
                byteArrayOf(9),
            ),
            PaperRestoredAttachment(
                PaperAttachment("doc-a", "new-2", PaperAttachmentKind.PHOTO, PaperAttachmentMimes.JPEG, 1, 2),
                byteArrayOf(9),
            ),
            PaperRestoredAttachment(
                PaperAttachment("doc-a", "new-3", PaperAttachmentKind.PHOTO, PaperAttachmentMimes.JPEG, 1, 3),
                byteArrayOf(9),
            ),
        )
        val result = store.restoreAttachments(restored)
        assertEquals(PaperRestoreResult(restored = 1, skipped = 2), result)
        assertEquals(20, store.listAttachments("doc-a").size)

        assertAttachmentError(PaperAttachmentError.INVALID_DOCUMENT_ID) {
            store.restoreAttachments(
                listOf(
                    PaperRestoredAttachment(
                        PaperAttachment("../escape", "x", PaperAttachmentKind.PHOTO, PaperAttachmentMimes.JPEG, 1, 1),
                        byteArrayOf(1),
                    ),
                ),
            )
        }
        assertAttachmentError(PaperAttachmentError.UNSUPPORTED_TYPE) {
            store.restoreAttachments(
                listOf(
                    PaperRestoredAttachment(
                        PaperAttachment("doc-b", "x", PaperAttachmentKind.FILE, "text/plain", 1, 1),
                        byteArrayOf(1),
                    ),
                ),
            )
        }
    }

    @Test
    fun `hasLocalAttachments reflects stored encrypted files without unlocking`() = runBlocking {
        val store = newStore()
        assertFalse(store.hasLocalAttachments())
        assertEquals(0, crypto.prompts)
        val added = store.add("doc-a", PaperAttachmentInput(PaperAttachmentMimes.JPEG, byteArrayOf(1, 2, 3)))
        val promptsAfterAdd = crypto.prompts
        assertTrue(store.hasLocalAttachments())
        assertEquals(promptsAfterAdd, crypto.prompts)
        store.deleteAttachment(added.attachmentId)
        assertFalse(store.hasLocalAttachments())
        store.add("doc-a", PaperAttachmentInput(PaperAttachmentMimes.PDF, "%PDF-1.7".encodeToByteArray()))
        assertTrue(PaperLocalAttachments.hasStoredAttachments(filesDir))
    }

    private fun filesDirOf(store: PaperAttachmentStore): File =
        store.rootDir.parentFile!!.parentFile!!

    @Test
    fun `export and import keep the cycle id and older containers without it land on the current cycle`() = runBlocking {
        val sourceStore = newStore(temp.newFolder("source-cycle"))
        val bytes = "history-photo".encodeToByteArray()
        val tagged = sourceStore.addAll(
            "doc-a",
            listOf(PaperAttachmentInput(PaperAttachmentMimes.JPEG, bytes, "old.jpg")),
            cycleId = "cycle-1",
        ).single()
        assertEquals("cycle-1", tagged.cycleId)
        val out = ByteArrayOutputStream()
        PaperExportImport(sourceStore).export("correct horse battery") { out }
        val container = out.toByteArray()

        val targetStore = newStore(temp.newFolder("target-cycle"), FakeUnlockableCrypto(), FakeAuthenticator())
        val summary = PaperExportImport(targetStore).import(
            "correct horse battery",
            { ByteArrayInputStream(container) },
            setOf("doc-a"),
        )
        assertEquals(PaperImportSummary(restored = 1, unmatched = 0, skipped = 0), summary)
        val restored = targetStore.listAttachments("doc-a").single()
        assertEquals("cycle-1", restored.cycleId)
        assertArrayEquals(bytes, targetStore.readAttachment(restored.attachmentId).bytes)

        // A container exported by the version before cycleId carries no cycleId
        // field; importing it keeps the attachment in the current cycle.
        val legacyPayload = listOf(
            PaperExportItem(
                PaperExportedAttachment(
                    documentId = "doc-a",
                    attachmentId = "legacy-att",
                    kind = PaperAttachmentKind.PHOTO,
                    mime = PaperAttachmentMimes.JPEG,
                    size = bytes.size.toLong(),
                    createdAt = 10L,
                    originalName = "legacy.jpg",
                ),
                bytes,
            ),
        )
        val legacyOut = ByteArrayOutputStream()
        PaperExportContainer.writeContainer(legacyOut, "correct horse battery", legacyPayload)
        val legacyStore = newStore(temp.newFolder("target-legacy"), FakeUnlockableCrypto(), FakeAuthenticator())
        val legacySummary = PaperExportImport(legacyStore).import(
            "correct horse battery",
            { ByteArrayInputStream(legacyOut.toByteArray()) },
            setOf("doc-a"),
        )
        assertEquals(PaperImportSummary(restored = 1, unmatched = 0, skipped = 0), legacySummary)
        assertEquals(null, legacyStore.listAttachments("doc-a").single().cycleId)
        assertArrayEquals(bytes, legacyStore.readAttachment("legacy-att").bytes)
    }

    @Test
    fun `export and import recompute the QR crop from the image bytes`() = runBlocking {
        val sourceStore = newStore(temp.newFolder("source-qr-crop"))
        val qr = PaperQrGenerator.render("https://example.com/ticket/import", 320)
            ?: error("QR generation failed")
        val jpeg = ByteArrayOutputStream().also {
            assertTrue(qr.compress(Bitmap.CompressFormat.JPEG, 95, it))
        }.toByteArray()
        qr.recycle()
        val added = sourceStore.add(
            "doc-a",
            PaperAttachmentInput(PaperAttachmentMimes.JPEG, jpeg, "qr.jpg"),
        )
        assertTrue(added.qr)
        val crop = added.qrCrop
        assertNotNull("adding a QR image should store its crop", crop)

        val out = ByteArrayOutputStream()
        PaperExportImport(sourceStore).export("correct horse battery") { out }
        val targetStore = newStore(temp.newFolder("target-qr-crop"), FakeUnlockableCrypto(), FakeAuthenticator())
        val summary = PaperExportImport(targetStore).import(
            "correct horse battery",
            { ByteArrayInputStream(out.toByteArray()) },
            setOf("doc-a"),
        )
        assertEquals(PaperImportSummary(restored = 1, unmatched = 0, skipped = 0), summary)
        val restored = targetStore.listAttachments("doc-a").single()
        assertTrue(restored.qr)
        assertEquals(crop, restored.qrCrop)
        assertArrayEquals(jpeg, targetStore.readAttachment(restored.attachmentId).bytes)
    }
}
