package com.rferic.zero27apps.papers.local

import java.io.File
import java.io.IOException
import java.util.UUID
import javax.crypto.SecretKey
import kotlinx.serialization.json.Json

/**
 * Local attachment store. Everything lives under `filesDir/027apps/papers/`
 * (never external storage or cache):
 *
 *   027apps/papers/.store.key                  wrapped 256-bit store data key
 *   027apps/papers/index.meta.json             unencrypted metadata index (no content)
 *   027apps/papers/index.enc                   legacy encrypted index, read only to migrate
 *   027apps/papers/<documentId>/<id>.bin       AES-256-GCM encrypted attachment bytes
 *
 * Listing files and counting them reads only [index.meta.json], so showing a
 * document's files never asks for the screen lock. Attachment bytes stay
 * AES-256-GCM encrypted; opening, adding, deleting, sharing, exporting or
 * decoding a QR authenticates the user through [PaperAuthenticator] once per
 * unlock session, and the unlocked data key exists only in that in-memory
 * session. The local index records exactly the fields in [PaperAttachment]; no
 * field or file content ever leaves the phone.
 */
class PaperAttachmentStore(
    filesDir: File,
    private val crypto: PaperUnlockableCrypto,
    private val authenticator: PaperAuthenticator,
    private val clock: () -> Long = System::currentTimeMillis,
    private val newAttachmentId: () -> String = { UUID.randomUUID().toString() },
    private val fileDeleter: (File) -> Boolean = { it.delete() },
    private val qrProbe: (ByteArray) -> PaperQrDetection? = { bytes -> PaperQrDecoder.detect(bytes) },
    private val namespace: String? = null,
) {
    internal val rootDir: File = PaperAttachmentPaths.root(filesDir, namespace)
    private val metaFile: File get() = PaperAttachmentPaths.metaIndex(rootDir)
    private val legacyIndexFile: File get() = PaperAttachmentPaths.index(rootDir)
    private val json = Json {
        ignoreUnknownKeys = true
        explicitNulls = false
    }

    /** True when the phone has a screen lock and an allowed authenticator. */
    fun attachmentsAvailable(): Boolean =
        authenticator.isDeviceSecure() && authenticator.canAuthenticate()

    fun isScreenLockEnabled(): Boolean = authenticator.isDeviceSecure()

    /**
     * Wipes the in-memory unlock session so the next protected operation asks
     * for authentication again. Called when the app goes to the background.
     */
    fun clearUnlockSession() {
        crypto.clearUnlockSession()
    }

    /**
     * Keeps the unlock session across the next app stop, used right after a
     * viewer or share target was launched so returning from a failed external
     * app does not prompt again. Consumed once by the next background stop.
     */
    fun armExternalHandoff() {
        crypto.armExternalHandoff()
    }

    /**
     * True when files exist only in the legacy encrypted index and the user has
     * not unlocked once to build the metadata index yet. Listing never prompts:
     * the UI offers a one-time update action instead.
     */
    fun needsMetadataMigration(): Boolean = !metaFile.exists() && legacyIndexFile.exists()

    /**
     * Local attachment counts by document, read from the metadata index only.
     * It never unlocks the store or asks for authentication.
     */
    fun attachmentCounts(): Map<String, Int> = attachmentSummaries().mapValues { it.value.count }

    /**
     * Per-document file count and whether any file was detected with a QR code,
     * read from the metadata index only so lists can show the clip and QR
     * action without asking for the screen lock.
     */
    fun attachmentSummaries(): Map<String, PaperDocumentAttachmentSummary> =
        readMetadataIndex()
            .attachments
            .groupBy { it.documentId }
            .mapValues { (_, entries) ->
                PaperDocumentAttachmentSummary(
                    count = entries.size,
                    hasQr = entries.any { it.qr },
                )
            }

    /**
     * One-time migration for installs that only have the old encrypted
     * `index.enc`: unlocks once, decrypts the legacy index into the metadata
     * index and removes the legacy file. After this, listing and counts never
     * prompt again.
     */
    suspend fun migrateMetadata(): Boolean {
        if (metaFile.exists() || !legacyIndexFile.exists()) return false
        requireStorageAvailable()
        return crypto.withUnlockedKey { key ->
            if (metaFile.exists() || !legacyIndexFile.exists()) {
                return@withUnlockedKey false
            }
            val legacy = readLegacyIndex(key)
            writeMetadataIndex(legacy)
            if (legacyIndexFile.exists()) runCatching { legacyIndexFile.delete() }
            true
        }
    }

    suspend fun add(documentId: String, input: PaperAttachmentInput): PaperAttachment =
        addAll(documentId, listOf(input)).single()

    /**
     * Adds one or more attachments under one authentication prompt. All inputs
     * are validated first; encrypted files are written before the metadata
     * index is atomically replaced and removed again if the index write fails.
     */
    suspend fun addAll(
        documentId: String,
        inputs: List<PaperAttachmentInput>,
        cycleId: String? = null,
    ): List<PaperAttachment> {
        PaperAttachmentPaths.requireDocumentId(documentId)
        cycleId?.let { PaperAttachmentPaths.requireCycleId(it) }
        if (inputs.isEmpty()) return emptyList()
        requireStorageAvailable()
        val prepared = prepareInputs(inputs)
        return crypto.withUnlockedKey { key ->
            val index = loadUnlockedIndex(key)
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
                    val detection = qrDetectionFor(item.mime, item.bytes)
                    val attachment = PaperAttachment(
                        documentId = documentId,
                        attachmentId = attachmentId,
                        kind = PaperAttachmentMimes.kindOf(item.mime),
                        mime = item.mime,
                        size = item.bytes.size.toLong(),
                        createdAt = clock(),
                        originalName = item.originalName,
                        qr = detection != null,
                        cycleId = cycleId,
                        qrCrop = detection?.crop,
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
                writeMetadataIndex(index.copy(attachments = index.attachments + added))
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

    /** Validates and normalizes inputs before any encrypted file is written. */
    private fun prepareInputs(inputs: List<PaperAttachmentInput>): List<PreparedAttachment> =
        inputs.map { input ->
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
            PreparedAttachment(mime, input.bytes, originalName)
        }

    /**
     * Lists one document's attachments from the metadata index. Never unlocks
     * the store, never asks for authentication and works even when the device
     * has no screen lock or authenticator. Legacy-only installs list nothing
     * until [migrateMetadata] runs once.
     */
    suspend fun listAttachments(documentId: String): List<PaperAttachment> {
        PaperAttachmentPaths.requireDocumentId(documentId)
        return readMetadataIndex()
            .attachments
            .filter { it.documentId == documentId }
            .sortedWith(compareBy<PaperAttachment>({ it.createdAt }, { it.attachmentId }))
    }

    /**
     * Renewal cycles kept locally for one document, newest first. Reads only
     * the metadata index, so listing the history never asks for the screen lock.
     */
    fun listCycles(documentId: String): List<PaperRenewalCycleRecord> {
        PaperAttachmentPaths.requireDocumentId(documentId)
        return readMetadataIndex()
            .cycles
            .filter { it.documentId == documentId }
    }

    /** Upserts one API renewal cycle and returns the document's cycles, newest first. */
    suspend fun saveRenewalCycle(
        documentId: String,
        cycle: PaperRenewalCycleRecord,
    ): List<PaperRenewalCycleRecord> {
        PaperAttachmentPaths.requireDocumentId(documentId)
        requireCycleFor(documentId, cycle)
        requireStorageAvailable()
        return crypto.withUnlockedKey { key ->
            val index = loadUnlockedIndex(key)
            val cycles = listOf(cycle) + index.cycles.filterNot { it.id == cycle.id }
            writeMetadataIndex(index.copy(cycles = cycles))
            cycles.filter { it.documentId == documentId }
        }
    }

    /**
     * Applies the local half of a renewal after the API accepted it, under one
     * unlock: stores the closed cycle, moves, duplicates or deletes the current
     * cycle's files per the owner's answer and writes the new cycle's files as
     * current (`cycleId = null`). The metadata index is replaced atomically;
     * files created for a failed operation are removed again, and deleted
     * files go only after the index no longer references them.
     */
    suspend fun applyRenewal(plan: PaperRenewalPlan): List<PaperAttachment> {
        val documentId = plan.documentId
        PaperAttachmentPaths.requireDocumentId(documentId)
        requireCycleFor(documentId, plan.cycle)
        PaperAttachmentPaths.requireCycleId(plan.closedCycleId)
        val prepared = prepareInputs(plan.newInputs)
        requireStorageAvailable()
        return crypto.withUnlockedKey { key ->
            val index = loadUnlockedIndex(key)
            val current = index.attachments.filter {
                it.documentId == documentId && it.cycleId == null
            }
            val history = index.attachments.filter {
                it.documentId == documentId && it.cycleId != null
            }
            val others = index.attachments.filterNot { it.documentId == documentId }
            val added = prepared.map { item ->
                val attachmentId = newAttachmentId()
                PaperAttachmentPaths.requireAttachmentId(attachmentId)
                val detection = qrDetectionFor(item.mime, item.bytes)
                val attachment = PaperAttachment(
                    documentId = documentId,
                    attachmentId = attachmentId,
                    kind = PaperAttachmentMimes.kindOf(item.mime),
                    mime = item.mime,
                    size = item.bytes.size.toLong(),
                    createdAt = clock(),
                    originalName = item.originalName,
                    qr = detection != null,
                    cycleId = null,
                    qrCrop = detection?.crop,
                )
                PendingFileWrite(attachment, PaperEncryptedBlob.seal(key, item.bytes))
            }
            val duplicated = if (
                plan.filesSource == PaperRenewalFilesSource.USE_CURRENT &&
                plan.oldFilesAction == PaperOldCycleFilesAction.KEEP
            ) {
                current.map { source ->
                    val attachmentId = newAttachmentId()
                    PaperAttachmentPaths.requireAttachmentId(attachmentId)
                    val sourceFile = PaperAttachmentPaths.attachmentFile(
                        rootDir,
                        documentId,
                        source.attachmentId,
                    )
                    if (!sourceFile.exists()) {
                        throw PaperAttachmentException(PaperAttachmentError.READ_FAILED)
                    }
                    val encrypted = try {
                        sourceFile.readBytes()
                    } catch (error: IOException) {
                        throw PaperAttachmentException(PaperAttachmentError.READ_FAILED, error)
                    }
                    PendingFileWrite(
                        source.copy(
                            attachmentId = attachmentId,
                            createdAt = clock(),
                            cycleId = null,
                        ),
                        encrypted,
                    )
                }
            } else {
                emptyList()
            }
            val deleted = if (
                plan.oldFilesAction == PaperOldCycleFilesAction.DELETE &&
                !(plan.filesSource == PaperRenewalFilesSource.USE_CURRENT)
            ) {
                current
            } else {
                emptyList()
            }
            val nextCurrent = when {
                plan.filesSource == PaperRenewalFilesSource.USE_CURRENT &&
                    plan.oldFilesAction == PaperOldCycleFilesAction.KEEP ->
                    // Originals move to the closed cycle; copies keep the current cycle.
                    duplicated.map { it.attachment } + added.map { it.attachment }
                plan.filesSource == PaperRenewalFilesSource.USE_CURRENT ->
                    // The same rows keep serving the new current cycle.
                    current + added.map { it.attachment }
                plan.oldFilesAction == PaperOldCycleFilesAction.KEEP ->
                    added.map { it.attachment }
                else -> added.map { it.attachment }
            }
            val tagged = if (plan.oldFilesAction == PaperOldCycleFilesAction.KEEP) {
                current.map { it.copy(cycleId = plan.closedCycleId) }
            } else {
                emptyList()
            }
            val finalDocumentAttachments = history + tagged + nextCurrent
            if (finalDocumentAttachments.size > PAPER_MAX_ATTACHMENTS_PER_DOCUMENT) {
                throw PaperAttachmentException(PaperAttachmentError.TOO_MANY_ATTACHMENTS)
            }
            val pendingFiles = duplicated + added
            val documentDir = PaperAttachmentPaths.documentDir(rootDir, documentId)
            val createdFiles = mutableListOf<File>()
            try {
                if (pendingFiles.isNotEmpty()) {
                    if (!documentDir.exists() && !documentDir.mkdirs()) {
                        throw PaperAttachmentException(PaperAttachmentError.WRITE_FAILED)
                    }
                    for (pending in pendingFiles) {
                        val file = PaperAttachmentPaths.attachmentFile(
                            rootDir,
                            documentId,
                            pending.attachment.attachmentId,
                        )
                        try {
                            writeFileAtomically(file, pending.bytes)
                        } catch (error: IOException) {
                            throw PaperAttachmentException(PaperAttachmentError.WRITE_FAILED, error)
                        }
                        createdFiles += file
                    }
                }
                val cycles = listOf(plan.cycle) + index.cycles.filterNot { it.id == plan.cycle.id }
                writeMetadataIndex(
                    index.copy(
                        attachments = others + finalDocumentAttachments,
                        cycles = cycles,
                    ),
                )
            } catch (error: PaperAttachmentException) {
                cleanupCreatedFiles(documentDir, createdFiles)
                throw error
            } catch (error: Exception) {
                cleanupCreatedFiles(documentDir, createdFiles)
                throw PaperAttachmentException(PaperAttachmentError.WRITE_FAILED, error)
            }
            if (deleted.isNotEmpty()) {
                for (item in deleted) {
                    val file = PaperAttachmentPaths.attachmentFile(
                        rootDir,
                        documentId,
                        item.attachmentId,
                    )
                    if (file.exists()) fileDeleter(file)
                }
                if (documentDir.list()?.isEmpty() == true) documentDir.delete()
            }
            (others + finalDocumentAttachments)
                .filter { it.documentId == documentId }
                .sortedWith(compareBy<PaperAttachment>({ it.createdAt }, { it.attachmentId }))
        }
    }

    /**
     * Deletes every attachment of one document for one cycle (`null` is the
     * current cycle) under a single unlock. Returns how many entries were
     * removed; the encrypted files are deleted after the index stops listing them.
     */
    suspend fun deleteAttachmentsForCycle(documentId: String, cycleId: String?): Int {
        PaperAttachmentPaths.requireDocumentId(documentId)
        cycleId?.let { PaperAttachmentPaths.requireCycleId(it) }
        requireStorageAvailable()
        if (!metaFile.exists() && !legacyIndexFile.exists()) return 0
        return crypto.withUnlockedKey { key ->
            val index = loadUnlockedIndex(key)
            val removed = index.attachments.filter {
                it.documentId == documentId && it.cycleId == cycleId
            }
            if (removed.isEmpty()) return@withUnlockedKey 0
            val remaining = index.attachments.filterNot {
                it.documentId == documentId && it.cycleId == cycleId
            }
            writeMetadataIndex(index.copy(attachments = remaining))
            for (item in removed) {
                val file = PaperAttachmentPaths.attachmentFile(
                    rootDir,
                    documentId,
                    item.attachmentId,
                )
                if (file.exists()) fileDeleter(file)
            }
            val documentDir = PaperAttachmentPaths.documentDir(rootDir, documentId)
            if (remaining.none { it.documentId == documentId } &&
                documentDir.list()?.isEmpty() == true
            ) {
                documentDir.delete()
            }
            removed.size
        }
    }

    private fun requireCycleFor(documentId: String, cycle: PaperRenewalCycleRecord) {
        if (cycle.documentId != documentId) {
            throw PaperAttachmentException(PaperAttachmentError.INVALID_DOCUMENT_ID)
        }
        PaperAttachmentPaths.requireCycleId(cycle.id)
    }

    /** Decrypts one attachment in memory; no clear text is written anywhere. */
    suspend fun readAttachment(attachmentId: String): PaperStoredAttachment {
        requireStorageAvailable()
        if (!metaFile.exists() && !legacyIndexFile.exists()) {
            throw PaperAttachmentException(PaperAttachmentError.ATTACHMENT_NOT_FOUND)
        }
        return crypto.withUnlockedKey { key ->
            val index = loadUnlockedIndex(key)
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
        if (!metaFile.exists() && !legacyIndexFile.exists()) {
            throw PaperAttachmentException(PaperAttachmentError.ATTACHMENT_NOT_FOUND)
        }
        return crypto.withUnlockedKey { key ->
            val index = loadUnlockedIndex(key)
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
     * Removes the attachment from the metadata index first, then deletes its
     * encrypted file. A failing file delete can only leave an orphan file for
     * the next cleanup, never a dangling index entry.
     */
    suspend fun deleteAttachment(attachmentId: String): Boolean {
        requireStorageAvailable()
        if (!metaFile.exists() && !legacyIndexFile.exists()) return false
        return crypto.withUnlockedKey { key ->
            val index = loadUnlockedIndex(key)
            val attachment = index.attachments.firstOrNull { it.attachmentId == attachmentId }
                ?: return@withUnlockedKey false
            val remaining = index.attachments.filterNot { it.attachmentId == attachmentId }
            writeMetadataIndex(index.copy(attachments = remaining))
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
     * the document (§2.1.2). Legacy-only installs migrate inside the unlock.
     */
    suspend fun deleteDocument(documentId: String): Int {
        PaperAttachmentPaths.requireDocumentId(documentId)
        requireStorageAvailable()
        var removedEntries = 0
        if (metaFile.exists() || legacyIndexFile.exists()) {
            crypto.withUnlockedKey { key ->
                val index = loadUnlockedIndex(key)
                val removed = index.attachments.filter { it.documentId == documentId }
                val removedCycles = index.cycles.filter { it.documentId == documentId }
                removedEntries = removed.size
                if (removed.isNotEmpty() || removedCycles.isNotEmpty()) {
                    val remaining = index.attachments.filterNot { it.documentId == documentId }
                    val remainingCycles = index.cycles.filterNot { it.documentId == documentId }
                    writeMetadataIndex(
                        index.copy(attachments = remaining, cycles = remainingCycles),
                    )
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
     * array after writing the container. When [visibleDocumentIds] is given,
     * only attachments of those documents are returned, so export never ships
     * an orphaned file another read already removed (F-03).
     */
    suspend fun readAllForExport(visibleDocumentIds: Set<String>? = null): List<PaperStoredAttachment> {
        requireStorageAvailable()
        if (!metaFile.exists() && !legacyIndexFile.exists()) return emptyList()
        return crypto.withUnlockedKey { key ->
            val index = loadUnlockedIndex(key)
            val result = mutableListOf<PaperStoredAttachment>()
            try {
                val ordered = index.attachments
                    .filter { visibleDocumentIds == null || it.documentId in visibleDocumentIds }
                    .sortedWith(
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
            attachment.cycleId?.let { PaperAttachmentPaths.requireCycleId(it) }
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
            val index = loadUnlockedIndex(key)
            val existingIds = index.attachments.mapTo(mutableSetOf()) { it.attachmentId }
            val counts = index.attachments.groupingBy { it.documentId }.eachCount().toMutableMap()
            val added = mutableListOf<PaperAttachment>()
            val writtenFiles = mutableListOf<File>()
            var skipped = 0
            try {
                for (item in validated) {
                    val original = item.attachment
                    val detection = qrDetectionFor(original.mime, item.bytes)
                    val attachment = original.copy(
                        qr = detection != null,
                        qrCrop = if (detection != null) {
                            original.qrCrop?.sanitized() ?: detection.crop?.sanitized()
                        } else {
                            null
                        },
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
                    writeMetadataIndex(index.copy(attachments = index.attachments + added))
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
     * index entry that no longer has a matching pair. Runs on sync from the
     * metadata index without asking for authentication; legacy-only installs
     * are left untouched until migrated so no old file can be mistaken for an
     * orphan.
     */
    suspend fun pruneOrphans(visibleDocumentIds: Set<String>): Int {
        if (!rootDir.exists()) return 0
        if (!metaFile.exists() && legacyIndexFile.exists()) return 0
        var removedEntries = 0
        var orphanFiles = 0
        if (!metaFile.exists()) {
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
        val index = readMetadataIndex()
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
        val keptCycles = index.cycles.filter { it.documentId in visibleDocumentIds }
        if (kept.size != index.attachments.size || keptCycles.size != index.cycles.size) {
            writeMetadataIndex(index.copy(attachments = kept, cycles = keptCycles))
        }
        return removedEntries + orphanFiles
    }

    /**
     * Stores the crop rect of an already-detected code when an older metadata
     * entry lacked it (lazy migration on open). Does nothing when the entry is
     * missing, has no QR or already holds the same crop.
     */
    suspend fun refreshQrCrop(attachmentId: String, crop: PaperQrCrop): Boolean {
        val safeCrop = crop.sanitized() ?: return false
        requireStorageAvailable()
        if (!metaFile.exists() && !legacyIndexFile.exists()) return false
        return crypto.withUnlockedKey { key ->
            val index = loadUnlockedIndex(key)
            val target = index.attachments.firstOrNull { it.attachmentId == attachmentId }
                ?: return@withUnlockedKey false
            if (!target.qr || target.qrCrop == safeCrop) return@withUnlockedKey false
            val updated = index.attachments.map { attachment ->
                if (attachment.attachmentId == attachmentId) {
                    attachment.copy(qrCrop = safeCrop)
                } else {
                    attachment
                }
            }
            writeMetadataIndex(index.copy(attachments = updated))
            true
        }
    }

    /**
     * Runs inside the unlocked session after authentication: an image with a
     * machine-readable code stores only the boolean flag and the optional crop
     * rect in the metadata index, never its payload. PDFs and images without a
     * code stay unflagged; detection is automatic for every add path.
     */
    private fun qrDetectionFor(mime: String, bytes: ByteArray): PaperQrDetection? {
        if (mime == PaperAttachmentMimes.PDF) return null
        return runCatching { qrProbe(bytes) }.getOrNull()?.let { detection ->
            val safeCrop = detection.crop?.sanitized()
            if (safeCrop == detection.crop) detection else detection.copy(crop = safeCrop)
        }
    }

    private fun requireStorageAvailable() {
        if (!authenticator.isDeviceSecure()) {
            throw PaperAttachmentException(PaperAttachmentError.SCREEN_LOCK_REQUIRED)
        }
        if (!authenticator.canAuthenticate()) {
            throw PaperAttachmentException(PaperAttachmentError.AUTH_UNAVAILABLE)
        }
    }

    /**
     * Called inside an unlocked block: reads the metadata index, or migrates
     * the legacy encrypted index into it on the first unlock.
     */
    private fun loadUnlockedIndex(key: SecretKey): PaperAttachmentIndex {
        if (metaFile.exists()) return readMetadataIndex()
        if (legacyIndexFile.exists()) {
            val legacy = readLegacyIndex(key)
            writeMetadataIndex(legacy)
            if (legacyIndexFile.exists()) runCatching { legacyIndexFile.delete() }
            return legacy
        }
        return PaperAttachmentIndex()
    }

    private fun readMetadataIndex(): PaperAttachmentIndex {
        val file = metaFile
        if (!file.exists()) return PaperAttachmentIndex()
        val encoded = try {
            file.readBytes()
        } catch (error: IOException) {
            throw PaperAttachmentException(PaperAttachmentError.READ_FAILED, error)
        }
        return try {
            json.decodeFromString(PaperAttachmentIndex.serializer(), encoded.decodeToString())
        } catch (error: Exception) {
            throw PaperAttachmentException(PaperAttachmentError.INDEX_CORRUPT, error)
        }
    }

    private fun writeMetadataIndex(index: PaperAttachmentIndex) {
        val file = metaFile
        if (index.attachments.isEmpty() && index.cycles.isEmpty()) {
            if (file.exists() && !file.delete()) {
                throw PaperAttachmentException(PaperAttachmentError.WRITE_FAILED)
            }
            return
        }
        val encoded = json.encodeToString(PaperAttachmentIndex.serializer(), index).encodeToByteArray()
        try {
            writeFileAtomically(file, encoded)
        } catch (error: IOException) {
            throw PaperAttachmentException(PaperAttachmentError.WRITE_FAILED, error)
        }
    }

    private fun readLegacyIndex(key: SecretKey): PaperAttachmentIndex {
        val file = legacyIndexFile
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
    )

    private data class ValidatedRestored(
        val attachment: PaperAttachment,
        val bytes: ByteArray,
    )

    private data class PendingFileWrite(
        val attachment: PaperAttachment,
        val bytes: ByteArray,
    )
}
