package com.rferic.zero27apps.papers.local

import android.content.Context
import android.content.Intent
import android.net.Uri
import java.time.LocalDate
import java.time.format.DateTimeFormatter
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/** What the picked file looks like before asking for the backup passphrase. */
enum class PaperBackupFileKind { BACKUP, NOT_BACKUP, UNREADABLE }

/**
 * System document pickers for encrypted export/import. Export uses
 * `ACTION_CREATE_DOCUMENT` so the user decides where the encrypted container
 * is saved; import uses `ACTION_OPEN_DOCUMENT` for a one-off read, filtered to
 * backup files so photos and PDFs are not offered by mistake. Neither path asks
 * for storage permissions nor sends anything to the server.
 */
object PaperExportFilePicker {
    const val EXPORT_MIME = "application/octet-stream"
    const val BACKUP_EXTENSION = ".papersx"

    /**
     * MIME types offered by the restore picker: the export MIME plus providers
     * that map `.papersx` to their own binary/export type.
     */
    val BACKUP_MIME_TYPES: Array<String> = arrayOf(
        EXPORT_MIME,
        "application/x-papersx",
        "application/x-papers-export",
    )

    fun suggestedExportName(date: LocalDate = LocalDate.now()): String =
        "papers-export-${date.format(DateTimeFormatter.BASIC_ISO_DATE)}${BACKUP_EXTENSION}"

    fun createDocumentIntent(suggestedName: String = suggestedExportName()): Intent =
        Intent(Intent.ACTION_CREATE_DOCUMENT)
            .addCategory(Intent.CATEGORY_OPENABLE)
            .setType(EXPORT_MIME)
            .putExtra(Intent.EXTRA_TITLE, suggestedName)
            .addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION)

    fun openDocumentIntent(): Intent =
        Intent(Intent.ACTION_OPEN_DOCUMENT)
            .addCategory(Intent.CATEGORY_OPENABLE)
            .setType("*/*")
            .putExtra(Intent.EXTRA_MIME_TYPES, BACKUP_MIME_TYPES)
            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)

    /**
     * Reads only the container prefix so a foreign or damaged file gets the
     * actionable "not a backup" message before asking for a passphrase.
     */
    suspend fun classifyBackup(context: Context, uri: Uri): PaperBackupFileKind =
        withContext(Dispatchers.IO) {
            val stream = try {
                context.contentResolver.openInputStream(uri)
            } catch (_: Exception) {
                null
            } ?: return@withContext PaperBackupFileKind.UNREADABLE
            try {
                stream.use { input ->
                    val prefix = ByteArray(PaperExportContainer.MAGIC_SIZE)
                    var read = 0
                    while (read < prefix.size) {
                        val count = input.read(prefix, read, prefix.size - read)
                        if (count <= 0) break
                        read += count
                    }
                    if (PaperExportContainer.hasBackupMagic(prefix.copyOf(read))) {
                        PaperBackupFileKind.BACKUP
                    } else {
                        PaperBackupFileKind.NOT_BACKUP
                    }
                }
            } catch (_: Exception) {
                PaperBackupFileKind.UNREADABLE
            }
        }
}
