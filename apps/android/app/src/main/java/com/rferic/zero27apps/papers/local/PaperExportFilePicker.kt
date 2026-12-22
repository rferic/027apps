package com.rferic.zero27apps.papers.local

import android.content.Intent
import java.time.LocalDate
import java.time.format.DateTimeFormatter

/**
 * System document pickers for encrypted export/import. Export uses
 * `ACTION_CREATE_DOCUMENT` so the user decides where the encrypted container
 * is saved; import uses `ACTION_OPEN_DOCUMENT` for a one-off read. Neither
 * path asks for storage permissions nor sends anything to the server.
 */
object PaperExportFilePicker {
    const val EXPORT_MIME = "application/octet-stream"

    fun suggestedExportName(date: LocalDate = LocalDate.now()): String =
        "papers-export-${date.format(DateTimeFormatter.BASIC_ISO_DATE)}.papersx"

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
            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
}
