package com.rferic.zero27apps.papers.local

import java.io.IOException
import java.io.InputStream
import java.io.OutputStream
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/**
 * Encrypted export/import around the local T13 store. Export reads every
 * encrypted local attachment after one biometric unlock, encrypts one
 * container under the user passphrase and writes it to the user-chosen
 * stream; nothing leaves the phone except that encrypted container. Import
 * authenticates and decrypts the container (no biometric prompt yet), then
 * restores only the entries whose `documentId` is visible on this phone
 * through one biometric unlock of the local store.
 */
class PaperExportImport(private val store: PaperAttachmentStore) {
    suspend fun export(
        passphrase: String,
        visibleDocumentIds: Set<String>? = null,
        openOutput: () -> OutputStream?,
    ): Int {
        PaperExportRules.passphraseIssue(passphrase, passphrase)?.let {
            throw PaperExportImportException(it)
        }
        val attachments = withContext(Dispatchers.IO) { store.readAllForExport(visibleDocumentIds) }
        if (attachments.isEmpty()) {
            throw PaperExportImportException(PaperExportImportError.EMPTY_EXPORT)
        }
        try {
            withContext(Dispatchers.IO) {
                val output = try {
                    openOutput()
                } catch (error: IOException) {
                    throw PaperExportImportException(PaperExportImportError.IO_FAILED, error)
                } catch (error: SecurityException) {
                    throw PaperExportImportException(PaperExportImportError.IO_FAILED, error)
                } ?: throw PaperExportImportException(PaperExportImportError.IO_FAILED)
                output.use { stream ->
                    val items = attachments.map { stored ->
                        PaperExportItem(stored.attachment.toExported(), stored.bytes)
                    }
                    PaperExportContainer.writeContainer(stream, passphrase, items)
                }
            }
            return attachments.size
        } catch (error: PaperExportImportException) {
            throw error
        } catch (error: IOException) {
            throw PaperExportImportException(PaperExportImportError.IO_FAILED, error)
        } finally {
            attachments.forEach { it.bytes.fill(0) }
        }
    }

    suspend fun import(
        passphrase: String,
        openInput: () -> InputStream?,
        visibleDocumentIds: Set<String>,
    ): PaperImportSummary {
        PaperExportRules.passphraseIssue(passphrase, null)?.let {
            throw PaperExportImportException(it)
        }
        val read = withContext(Dispatchers.IO) {
            PaperExportContainer.readMatched(openInput, passphrase, visibleDocumentIds)
        }
        val unmatched = read.attachments.size - read.matched.size
        try {
            val result = if (read.matched.isEmpty()) {
                PaperRestoreResult(restored = 0, skipped = 0)
            } else {
                withContext(Dispatchers.IO) { store.restoreAttachments(read.matched) }
            }
            return PaperImportSummary(
                restored = result.restored,
                unmatched = unmatched,
                skipped = result.skipped,
            )
        } finally {
            read.matched.forEach { it.bytes.fill(0) }
        }
    }

    private fun PaperAttachment.toExported(): PaperExportedAttachment = PaperExportedAttachment(
        documentId = documentId,
        attachmentId = attachmentId,
        kind = kind,
        mime = mime,
        size = size,
        createdAt = createdAt,
        originalName = originalName,
        cycleId = cycleId,
    )
}
