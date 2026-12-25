package com.rferic.zero27apps.ui.papers

import com.rferic.zero27apps.papers.local.PaperAttachmentError
import com.rferic.zero27apps.ui.i18n.Strings

/** Localized, user-facing explanation for every store error. */
fun PaperAttachmentError.userMessage(strings: Strings): String = when (this) {
    PaperAttachmentError.SCREEN_LOCK_REQUIRED -> strings.paperAttachmentScreenLockRequired
    PaperAttachmentError.AUTH_UNAVAILABLE -> strings.paperAttachmentAuthUnavailable
    PaperAttachmentError.AUTH_CANCELLED,
    PaperAttachmentError.AUTH_FAILED,
    PaperAttachmentError.KEY_INVALIDATED,
    -> strings.paperAttachmentAuthFailed
    PaperAttachmentError.UNSUPPORTED_TYPE -> strings.paperAttachmentTypeUnsupported
    PaperAttachmentError.TOO_MANY_ATTACHMENTS -> strings.paperAttachmentTooMany
    PaperAttachmentError.FILE_TOO_LARGE -> strings.paperAttachmentTooLarge
    PaperAttachmentError.EMPTY_FILE -> strings.paperAttachmentEmpty
    PaperAttachmentError.ATTACHMENT_NOT_FOUND -> strings.paperAttachmentNotFound
    PaperAttachmentError.READ_FAILED,
    PaperAttachmentError.INDEX_CORRUPT,
    -> strings.paperAttachmentReadFailed
    PaperAttachmentError.WRITE_FAILED,
    PaperAttachmentError.INVALID_DOCUMENT_ID,
    PaperAttachmentError.INVALID_ATTACHMENT_ID,
    -> strings.paperAttachmentSaveFailed
    PaperAttachmentError.NO_PDF_VIEWER -> strings.paperAttachmentNoPdfViewer
    PaperAttachmentError.NO_VIEWER -> strings.paperAttachmentNoViewer
    PaperAttachmentError.NO_ATTACHMENTS -> strings.paperAttachmentNoAttachments
    PaperAttachmentError.NO_SHARE_TARGET -> strings.paperAttachmentNoShareTarget
}
