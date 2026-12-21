package com.rferic.zero27apps.ui.papers

import com.rferic.zero27apps.papers.local.PaperExportImportError
import com.rferic.zero27apps.papers.local.PaperImportSummary
import com.rferic.zero27apps.ui.i18n.Strings

/** Localized, user-facing explanation for every export/import failure. */
fun PaperExportImportError.userMessage(strings: Strings): String = when (this) {
    PaperExportImportError.PASSPHRASE_TOO_SHORT -> strings.paperExportPassphraseTooShort
    PaperExportImportError.PASSPHRASE_MISMATCH -> strings.paperExportPassphraseMismatch
    PaperExportImportError.INVALID_FORMAT,
    PaperExportImportError.UNSUPPORTED_KDF,
    -> strings.paperExportErrorFormat
    PaperExportImportError.UNSUPPORTED_VERSION -> strings.paperExportErrorVersion
    PaperExportImportError.WRONG_PASSPHRASE -> strings.paperExportErrorPassphrase
    PaperExportImportError.EMPTY_EXPORT -> strings.paperExportErrorEmpty
    PaperExportImportError.IO_FAILED -> strings.paperExportErrorIo
}

/** Report shown after an import: restored files always, unmatched always, skipped when any. */
fun paperImportSummaryLines(summary: PaperImportSummary, strings: Strings): List<String> = buildList {
    add(strings.paperImportRestored.replace("{count}", summary.restored.toString()))
    add(strings.paperImportUnmatched.replace("{count}", summary.unmatched.toString()))
    if (summary.skipped > 0) {
        add(strings.paperImportSkipped.replace("{count}", summary.skipped.toString()))
    }
}

fun paperExportSuccessLine(count: Int, strings: Strings): String =
    strings.paperExportSuccess.replace("{count}", count.toString())
