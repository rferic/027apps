package com.rferic.zero27apps.papers.local

import java.io.File
import java.io.IOException
import java.util.UUID
import kotlinx.serialization.json.Json

/**
 * Encrypted local attachment store. Everything lives under
 * `filesDir/027apps/papers/` (never external storage or cache):
 *
 *   027apps/papers/.store.key                  wrapped 256-bit store data key
 *   027apps/papers/index.enc                   AES-256-GCM encrypted JSON index
 *   027apps/papers/<documentId>/<id>.bin       AES-256-GCM encrypted attachment bytes
 *
 * Each operation that reads or changes the index (and every add/open/delete)
 * authenticates the user once through [PaperAuthenticator]; the unlocked data
 * key exists only inside that call. The local index records exactly the fields
 * in [PaperAttachment]; none of them ever leaves the phone.
 */
class PaperAttachmentStore(
    filesDir: File,
    private val crypto: PaperUnlockableCrypto,
    private val authenticator: PaperAuthenticator,
    private val clock: () -> Long = System::currentTimeMillis,
    private val newAttachmentId: () -> String = { UUID.randomUUID().toString() },
    private val fileDeleter: (File) -> Boolean = { it.delete() },
    private val qrProbe: (ByteArray) -> Boolean = { bytes -> PaperQrDecoder.containsQr(bytes) },
) {
    internal val rootDir: File = PaperAttachmentPaths.root(filesDir)
    private val indexFile: File get() = PaperAttachmentPaths.index(rootDir)
    private val json = Json {
        ignoreUnknownKeys = true
        explicitNulls = false
    }

    /** True when the phone has a screen lock and an allowed authenticator. */
    fun attachmentsAvailable(): Boolean =
        authenticator.isDeviceSecure() && authenticator.canAuthenticate()

    fun isScreenLockEnabled(): Boolean = authenticator.isDeviceSecure()

    suspend fun add(documentId: String, input: PaperAttachmentInput): PaperAttachment =
        addAll(documentId, listOf(input)).single()

    /**
     * Adds one or more attachments under one authentication prompt. All inputs
     * are validated first; files are written before the index is atomically
     * replaced and removed again if the index write fails.
     */
    suspend fun addAll(
        documentId: String,
        inputs: List<PaperAttachmentInput>,
    ): List<PaperAttachment> {
        PaperAttachmentPaths.requireDocumentId(documentId)
        if (inputs.isEmpty()) return emptyList()
        requireStorageAvailable()
        val prepared = inputs.map { input ->
            if (input.bytes.isEmpty()) throw PaperAttachmentException(PaperAttachmentError.EMPTY_FILE)
            val mime = PaperAttachmentMimes.normalize(input.mime)
                ?.takeIf(PaperAttachmentMimes::isAccepted)
                ?: throw PaperAttachmentException(PaperAttachmentError.UNSUPPORTED_TYPE)
            if (input.bytes.size.toLong() > PAPER_MAX_ATTACHMENT_BYTES) {
                throw PaperAttachmentException(PaperAttachmentError.FILE_TOO_LARGE)
            }
            val originalName = input.originalName
                ?.trim()
                ?.substringAfterLast('/')
                ?.substringAfterLast('\\')
                ?.takeIf { it.isNotEmpty() }
                ?.take(PAPER_MAX_ORIGINAL_NAME_LENGTH)
            PreparedAttachment(mime, input.bytes, originalName, input.qrType)
        }
        return crypto.withUnlockedKey { key ->
            val index = readIndex(key)
            val existing = index.attachments.count { it.documentId == documentId }
            if (existing + prepared.size > PAPER_MAX_ATTACHMENTS_PER_DOCUMENT) {
                throw PaperAttachmentException(PaperAttachmentError.TOO_MANY_ATTACHMENTS)
            }
            val documentDir = PaperAttachmentPaths.documentDir(rootDir, documentId)
            if (!documentDir.exists() && !documentDir.mkdirs()) {
                throw PaperAttachmentException(PaperAttachmentError.WRITE_FAILED)
            }
            val createdFiles = mutableListOf<File>()
            try {
                val added = prepared.map { item ->
                    val attachmentId = newAttachmentId()
                    PaperAttachmentPaths.requireAttachmentId(attachmentId)
                    val attachment = PaperAttachment(
                        documentId = documentId,
                        attachmentId = attachmentId,
                        kind = PaperAttachmentMimes.kindOf(item.mime),
                        mime = item.mime,
                        size = item.bytes.size.toLong(),
                        createdAt = clock(),
                        originalName = item.originalName,
                        qr = qrFlagFor(item.mime, item.bytes, item.qrType),
                    )
                    val encrypted = PaperEncryptedBlob.seal(key, item.bytes)
                    val file = PaperAttachmentPaths.attachmentFile(rootDir, documentId, attachmentId)
                    try {
                        writeFileAtomically(file, encrypted)
                    } catch (error: IOException) {
                        throw PaperAttachmentException(PaperAttachmentError.WRITE_FAILED, error)
                    }
                    createdFiles += file
                    attachment
                }
                writeIndex(key, index.copy(attachments = index.attachments + added))
                added
            } catch (error: PaperAttachmentException) {
                cleanupCreatedFiles(documentDir, createdFiles)
                throw error
            } catch (error: Exception) {
                cleanupCreatedFiles(documentDir, createdFiles)
                throw PaperAttachmentException(PaperAttachmentError.WRITE_FAILED, error)
            }
        }
    }

    suspend fun listAttachments(documentId: String): List<PaperAttachment> {
        PaperAttachmentPaths.requireDocumentId(documentId)
        requireStorageAvailable()
        if (!indexFile.exists()) return emptyList()
        return crypto.withUnlockedKey { key ->
            readIndex(key)
                .attachments
                .filter { it.documentId == documentId }
                .sortedWith(compareBy<PaperAttachment>({ it.createdAt }, { it.attachmentId }))
        }
    }

    /** Decrypts one attachment in memory; no clear text is written anywhere. */
    suspend fun readAttachment(attachmentId: String): PaperStoredAttachment {
        requireStorageAvailable()
        if (!indexFile.exists()) throw PaperAttachmentException(PaperAttachmentError.ATTACHMENT_NOT_FOUND)
        return crypto.withUnlockedKey { key ->
            val index = readIndex(key)
            val attachment = index.attachments.firstOrNull { it.attachmentId == attachmentId }
                ?: throw PaperAttachmentException(PaperAttachmentError.ATTACHMENT_NOT_FOUND)
            val file = PaperAttachmentPaths.attachmentFile(
                rootDir,
                attachment.documentId,
                attachment.attachmentId,
            )
            if (!file.exists()) throw PaperAttachmentException(PaperAttachmentError.READ_FAILED)
            val encrypted = try {
                file.readBytes()
            } catch (error: IOException) {
                throw PaperAttachmentException(PaperAttachmentError.READ_FAILED, error)
            }
            val plain = try {
                PaperEncryptedBlob.open(key, encrypted)
            } catch (error: Exception) {
                throw PaperAttachmentException(PaperAttachmentError.READ_FAILED, error)
            }
            if (plain.size.toLong() != attachment.size) {
                throw PaperAttachmentException(PaperAttachmentError.READ_FAILED)
            }
            PaperStoredAttachment(attachment, plain)
        }
    }

    /**
     * Decrypts several attachments in memory under one authentication prompt,
     * preserving the requested order. Any failure wipes the bytes already
     * decrypted before propagating the existing error mapping.
     */
    suspend fun readAttachments(attachmentIds: List<String>): List<PaperStoredAttachment> {
        if (attachmentIds.isEmpty()) return emptyList()
        requireStorageAvailable()
        if (!indexFile.exists()) throw PaperAttachmentException(PaperAttachmentError.ATTACHMENT_NOT_FOUND)
        return crypto.withUnlockedKey { key ->
            val index = readIndex(key)
            val byId = index.attachments.associateBy { it.attachmentId }
            val result = mutableListOf<PaperStoredAttachment>()
            try {
                for (attachmentId in attachmentIds) {
                    val attachment = byId[attachmentId]
                        ?: throw PaperAttachmentException(PaperAttachmentError.ATTACHMENT_NOT_FOUND)
                    val file = PaperAttachmentPaths.attachmentFile(
                        rootDir,
                        attachment.documentId,
                        attachment.attachmentId,
                    )
                    if (!file.exists()) throw PaperAttachmentException(PaperAttachmentError.READ_FAILED)
                    val encrypted = try {
                        file.readBytes()
                    } catch (error: IOException) {
                        throw PaperAttachmentException(PaperAttachmentError.READ_FAILED, error)
                    }
                    val plain = try {
                        PaperEncryptedBlob.open(key, encrypted)
                    } catch (error: Exception) {
                        throw PaperAttachmentException(PaperAttachmentError.READ_FAILED, error)
                    }
                    if (plain.size.toLong() != attachment.size) {
                        plain.fill(0)
                        throw PaperAttachmentException(PaperAttachmentError.READ_FAILED)
                    }
                    result += PaperStoredAttachment(attachment, plain)
                }
                result
            } catch (error: Exception) {
                result.forEach { it.bytes.fill(0) }
                throw error
            }
        }
    }

    /**
     * Removes the attachment from the encrypted index first, then deletes its
     * encrypted file. A failing file delete can only leave an orphan file for
     * the next cleanup, never a dangling index entry.
     */
    suspend fun deleteAttachment(attachmentId: String): Boolean {
        requireStorageAvailable()
        if (!indexFile.exists()) return false
        return crypto.withUnlockedKey { key ->
            val index = readIndex(key)
            val attachment = index.attachments.firstOrNull { it.attachmentId == attachmentId }
                ?: return@withUnlockedKey false
            val remaining = index.attachments.filterNot { it.attachmentId == attachmentId }
            writeIndex(key, index.copy(attachments = remaining))
            val file = PaperAttachmentPaths.attachmentFile(
                rootDir,
                attachment.documentId,
                attachment.attachmentId,
            )
            if (file.exists()) fileDeleter(file)
            val documentDir = PaperAttachmentPaths.documentDir(rootDir, attachment.documentId)
            if (remaining.none { it.documentId == attachment.documentId } &&
                documentDir.list()?.isEmpty() == true
            ) {
                documentDir.delete()
            }
            true
        }
    }

    /**
     * Removes every local attachment of a document: index entries first, then
     * the document directory. Used both for deletes and for a 404 on reading
     * the document (§2.1.2).
     */
    suspend fun deleteDocument(documentId: String): Int {
        PaperAttachmentPaths.requireDocumentId(documentId)
        requireStorageAvailable()
        var removedEntries = 0
        if (indexFile.exists()) {
            crypto.withUnlockedKey { key ->
                val index = readIndex(key)
                val removed = index.attachments.filter { it.documentId == documentId }
                removedEntries = removed.size
                if (removed.isNotEmpty()) {
                    val remaining = index.attachments.filterNot { it.documentId == documentId }
                    writeIndex(key, index.copy(attachments = remaining))
                }
            }
        }
        val deletedFiles = deleteDirectory(PaperAttachmentPaths.documentDir(rootDir, documentId))
        return maxOf(removedEntries, deletedFiles)
    }

    /** Called when the server answers 404 for a document. */
    suspend fun deleteForMissingDocument(documentId: String): Int = deleteDocument(documentId)

    /**
     * True when at least one encrypted attachment file exists for export. This
     * only inspects the private directory layout; it never unlocks the store or
     * asks for authentication, so the migration warning can be shown upfront.
     */
    fun hasLocalAttachments(): Boolean = PaperAttachmentPaths.hasStoredAttachments(rootDir)

    /**
     * Reads every local attachment decrypted in memory after a single unlock.
     * Used only by the encrypted export; callers must wipe every returned byte
     * array after writing the container.
     */
    suspend fun readAllForExport(): List<PaperStoredAttachment> {
        requireStorageAvailable()
        if (!indexFile.exists()) return emptyList()
        return crypto.withUnlockedKey { key ->
            val index = readIndex(key)
            val result = mutableListOf<PaperStoredAttachment>()
            try {
                val ordered = index.attachments.sortedWith(
                    compareBy<PaperAttachment>({ it.createdAt }, { it.attachmentId }),
                )
                for (attachment in ordered) {
                    val file = PaperAttachmentPaths.attachmentFile(
                        rootDir,
                        attachment.documentId,
                        attachment.attachmentId,
                    )
                    if (!file.exists()) {
                        throw PaperAttachmentException(PaperAttachmentError.READ_FAILED)
                    }
                    val encrypted = try {
                        file.readBytes()
                    } catch (error: IOException) {
                        throw PaperAttachmentException(PaperAttachmentError.READ_FAILED, error)
                    }
                    val plain = try {
                        PaperEncryptedBlob.open(key, encrypted)
                    } catch (error: Exception) {
                        throw PaperAttachmentException(PaperAttachmentError.READ_FAILED, error)
                    }
                    if (plain.size.toLong() != attachment.size) {
                        plain.fill(0)
                        throw PaperAttachmentException(PaperAttachmentError.READ_FAILED)
                    }
                    result += PaperStoredAttachment(attachment, plain)
                }
                result
            } catch (error: Exception) {
                result.forEach { it.bytes.fill(0) }
                throw error
            }
        }
    }

    /**
     * Restores attachments brought from an encrypted export container after one
     * unlock. Attachment ids and metadata are preserved; an id already present
     * is skipped instead of overwriting an existing file, and entries beyond
     * the 20-per-document limit are skipped too. Returns how many were restored
     * and how many were skipped.
     */
    suspend fun restoreAttachments(entries: List<PaperRestoredAttachment>): PaperRestoreResult {
        if (entries.isEmpty()) return PaperRestoreResult(restored = 0, skipped = 0)
        requireStorageAvailable()
        val validated = entries.map { entry ->
            val attachment = entry.attachment
            PaperAttachmentPaths.requireDocumentId(attachment.documentId)
            PaperAttachmentPaths.requireAttachmentId(attachment.attachmentId)
            val mime = PaperAttachmentMimes.normalize(attachment.mime)
                ?.takeIf { it == attachment.mime && PaperAttachmentMimes.isAccepted(it) }
                ?: throw PaperAttachmentException(PaperAttachmentError.UNSUPPORTED_TYPE)
            if (attachment.kind != PaperAttachmentMimes.kindOf(mime)) {
                throw PaperAttachmentException(PaperAttachmentError.UNSUPPORTED_TYPE)
            }
            if (entry.bytes.isEmpty()) throw PaperAttachmentException(PaperAttachmentError.EMPTY_FILE)
            if (entry.bytes.size.toLong() > PAPER_MAX_ATTACHMENT_BYTES) {
                throw PaperAttachmentException(PaperAttachmentError.FILE_TOO_LARGE)
            }
            if (attachment.size != entry.bytes.size.toLong()) {
                throw PaperAttachmentException(PaperAttachmentError.READ_FAILED)
            }
            val originalName = attachment.originalName
                ?.trim()
                ?.substringAfterLast('/')
                ?.substringAfterLast('\\')
                ?.takeIf { it.isNotEmpty() }
                ?.take(PAPER_MAX_ORIGINAL_NAME_LENGTH)
            ValidatedRestored(attachment.copy(mime = mime, originalName = originalName), entry.bytes)
        }
        return crypto.withUnlockedKey { key ->
            val index = readIndex(key)
            val existingIds = index.attachments.mapTo(mutableSetOf()) { it.attachmentId }
            val counts = index.attachments.groupingBy { it.documentId }.eachCount().toMutableMap()
            val added = mutableListOf<PaperAttachment>()
            val writtenFiles = mutableListOf<File>()
            var skipped = 0
            try {
                for (item in validated) {
                    val original = item.attachment
                    val attachment = original.copy(
                        qr = qrFlagFor(original.mime, item.bytes, original.qr),
                    )
                    if (attachment.attachmentId in existingIds) {
                        skipped++
                        continue
                    }
                    val count = counts[attachment.documentId] ?: 0
                    if (count >= PAPER_MAX_ATTACHMENTS_PER_DOCUMENT) {
                        skipped++
                        continue
                    }
                    val documentDir = PaperAttachmentPaths.documentDir(rootDir, attachment.documentId)
                    if (!documentDir.exists() && !documentDir.mkdirs()) {
                        throw PaperAttachmentException(PaperAttachmentError.WRITE_FAILED)
                    }
                    val encrypted = PaperEncryptedBlob.seal(key, item.bytes)
                    val file = PaperAttachmentPaths.attachmentFile(
                        rootDir,
                        attachment.documentId,
                        attachment.attachmentId,
                    )
                    try {
                        writeFileAtomically(file, encrypted)
                    } catch (error: IOException) {
                        throw PaperAttachmentException(PaperAttachmentError.WRITE_FAILED, error)
                    }
                    writtenFiles += file
                    added += attachment
                    existingIds += attachment.attachmentId
                    counts[attachment.documentId] = count + 1
                }
                if (added.isNotEmpty()) {
                    writeIndex(key, index.copy(attachments = index.attachments + added))
                }
                PaperRestoreResult(restored = added.size, skipped = skipped)
            } catch (error: PaperAttachmentException) {
                cleanupRestoredFiles(writtenFiles)
                throw error
            } catch (error: Exception) {
                cleanupRestoredFiles(writtenFiles)
                throw PaperAttachmentException(PaperAttachmentError.WRITE_FAILED, error)
            }
        }
    }

    /**
     * Cleans local documents no longer in the visible list and any file or
     * index entry that no longer has a matching pair. Called on sync; the
     * screen lock is required because the index has to be decrypted.
     */
    suspend fun pruneOrphans(visibleDocumentIds: Set<String>): Int {
        requireStorageAvailable()
        if (!rootDir.exists()) return 0
        var removedEntries = 0
        var orphanFiles = 0
        if (!indexFile.exists()) {
            val dirs = rootDir.listFiles()?.filter { it.isDirectory } ?: return 0
            for (dir in dirs) {
                if (dir.name !in visibleDocumentIds) {
                    orphanFiles += deleteDirectory(dir)
                } else {
                    // Without an index nothing in the directory is referenced.
                    for (file in filesUnder(dir)) {
                        if (file.delete()) orphanFiles++
                    }
                    if (dir.list()?.isEmpty() == true) dir.delete()
                }
            }
            return orphanFiles
        }
        crypto.withUnlockedKey { key ->
            val index = readIndex(key)
            val removedPaths = mutableSetOf<String>()
            val kept = mutableListOf<PaperAttachment>()
            for (attachment in index.attachments) {
                val file = PaperAttachmentPaths.attachmentFile(
                    rootDir,
                    attachment.documentId,
                    attachment.attachmentId,
                )
                if (attachment.documentId !in visibleDocumentIds || !file.exists()) {
                    removedEntries++
                    removedPaths += file.absolutePath
                } else {
                    kept += attachment
                }
            }
            val keptPaths = kept.map {
                PaperAttachmentPaths.attachmentFile(rootDir, it.documentId, it.attachmentId).absolutePath
            }.toSet()
            val dirs = rootDir.listFiles()?.filter { it.isDirectory } ?: emptyList()
            for (dir in dirs) {
                if (dir.name !in visibleDocumentIds) {
                    for (file in filesUnder(dir)) {
                        if (file.absolutePath !in removedPaths) orphanFiles++
                    }
                    deleteDirectory(dir)
                } else {
                    for (file in dir.listFiles()?.filter { it.isFile } ?: emptyList()) {
                        if (file.absolutePath !in keptPaths) {
                            if (file.delete() && file.absolutePath !in removedPaths) orphanFiles++
                        }
                    }
                    if (dir.list()?.isEmpty() == true) dir.delete()
                }
            }
            if (kept.size != index.attachments.size) {
                writeIndex(key, index.copy(attachments = kept))
            }
        }
        return removedEntries + orphanFiles
    }

    /**
     * Runs inside the unlocked block after BiometricPrompt: a QR image only
     * stores the boolean flag in the encrypted index, never its payload. PDFs
     * and images without a QR stay unflagged.
     */
    private fun qrFlagFor(mime: String, bytes: ByteArray, markedQrType: Boolean): Boolean {
        if (mime == PaperAttachmentMimes.PDF) return false
        val detected = runCatching { qrProbe(bytes) }.getOrDefault(false)
        return detected || markedQrType
    }

    private fun requireStorageAvailable() {
        if (!authenticator.isDeviceSecure()) {
            throw PaperAttachmentException(PaperAttachmentError.SCREEN_LOCK_REQUIRED)
        }
        if (!authenticator.canAuthenticate()) {
            throw PaperAttachmentException(PaperAttachmentError.AUTH_UNAVAILABLE)
        }
    }

    private fun readIndex(key: javax.crypto.SecretKey): PaperAttachmentIndex {
        val file = indexFile
        if (!file.exists()) return PaperAttachmentIndex()
        val encrypted = try {
            file.readBytes()
        } catch (error: IOException) {
            throw PaperAttachmentException(PaperAttachmentError.READ_FAILED, error)
        }
        val plain = try {
            PaperEncryptedBlob.open(key, encrypted)
        } catch (error: Exception) {
            throw PaperAttachmentException(PaperAttachmentError.INDEX_CORRUPT, error)
        }
        return try {
            json.decodeFromString(PaperAttachmentIndex.serializer(), plain.decodeToString())
        } catch (error: Exception) {
            throw PaperAttachmentException(PaperAttachmentError.INDEX_CORRUPT, error)
        }
    }

    private fun writeIndex(key: javax.crypto.SecretKey, index: PaperAttachmentIndex) {
        val file = indexFile
        if (index.attachments.isEmpty()) {
            if (file.exists() && !file.delete()) {
                throw PaperAttachmentException(PaperAttachmentError.WRITE_FAILED)
            }
            return
        }
        val encoded = json.encodeToString(PaperAttachmentIndex.serializer(), index).encodeToByteArray()
        val encrypted = PaperEncryptedBlob.seal(key, encoded)
        try {
            writeFileAtomically(file, encrypted)
        } catch (error: IOException) {
            throw PaperAttachmentException(PaperAttachmentError.WRITE_FAILED, error)
        }
    }

    private fun cleanupCreatedFiles(documentDir: File, createdFiles: List<File>) {
        createdFiles.forEach { runCatching { it.delete() } }
        if (documentDir.list()?.isEmpty() == true) documentDir.delete()
    }

    private fun cleanupRestoredFiles(writtenFiles: List<File>) {
        val directories = writtenFiles.mapNotNull { it.parentFile }.toSet()
        writtenFiles.forEach { runCatching { it.delete() } }
        directories.forEach { directory ->
            if (directory.list()?.isEmpty() == true) directory.delete()
        }
    }

    private fun deleteDirectory(directory: File): Int {
        if (!directory.exists() || !directory.isDirectory) return 0
        var deleted = 0
        for (file in filesUnder(directory)) {
            if (file.delete()) deleted++
        }
        directory.delete()
        return deleted
    }

    private fun filesUnder(directory: File): List<File> {
        val files = directory.listFiles() ?: return emptyList()
        return files.flatMap { file ->
            if (file.isDirectory) filesUnder(file) else listOf(file)
        }
    }

    private data class PreparedAttachment(
        val mime: String,
        val bytes: ByteArray,
        val originalName: String?,
        val qrType: Boolean,
    )

    private data class ValidatedRestored(
        val attachment: PaperAttachment,
        val bytes: ByteArray,
    )
}
