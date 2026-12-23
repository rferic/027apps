package com.rferic.zero27apps.papers.local

import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.content.ContentResolver
import android.net.Uri

/**
 * Opens and shares saved attachments. Photos decode in memory through
 * [PaperAttachmentPhotos]; PDFs go to the system viewer and any accepted
 * attachment goes to the share sheet through the app's own non-exported
 * [PaperAttachmentProvider] with a temporary read grant.
 */
object PaperAttachmentOpener {
    private const val AUTHORITY_SUFFIX = ".papers.attachments"

    fun authority(context: Context): String = context.packageName + AUTHORITY_SUFFIX

    fun pdfUri(context: Context, token: String): Uri =
        contentUri(context, "pdf", token)

    fun viewUri(context: Context, token: String): Uri =
        contentUri(context, "view", token)

    fun shareUri(context: Context, token: String): Uri =
        contentUri(context, "share", token)

    private fun contentUri(context: Context, path: String, token: String): Uri =
        Uri.Builder()
            .scheme(ContentResolver.SCHEME_CONTENT)
            .authority(authority(context))
            .appendPath(path)
            .appendPath(token)
            .build()

    fun viewPdfIntent(uri: Uri): Intent =
        Intent(Intent.ACTION_VIEW)
            .setDataAndType(uri, PaperAttachmentMimes.PDF)
            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)

    fun viewIntent(uri: Uri, mime: String): Intent =
        Intent(Intent.ACTION_VIEW)
            .setDataAndType(uri, mime)
            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)

    /**
     * Hands any accepted attachment (photo or PDF) to the system viewer with
     * its real MIME through the private provider and one-shot in-memory
     * session; no clear file is written and the grant is read-only.
     */
    suspend fun openAttachment(
        context: Context,
        store: PaperAttachmentStore,
        attachmentId: String,
    ) {
        val stored = store.readAttachment(attachmentId)
        val mime = PaperAttachmentMimes.normalize(stored.attachment.mime)
            ?.takeIf(PaperAttachmentMimes::isAccepted)
        if (mime == null) {
            stored.bytes.fill(0)
            throw PaperAttachmentException(PaperAttachmentError.UNSUPPORTED_TYPE)
        }
        val token = PaperPdfSessions.registerAttachment(
            attachmentId = attachmentId,
            bytes = stored.bytes,
            mime = mime,
            displayName = PaperAttachmentShareNames.fromOriginalName(
                stored.attachment.originalName,
                mime,
            ),
        )
        stored.bytes.fill(0)
        val intent = viewIntent(viewUri(context, token), mime)
        if (context !is Activity) intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        try {
            context.startActivity(intent)
        } catch (error: ActivityNotFoundException) {
            PaperPdfSessions.discard(token)
            throw PaperAttachmentException(PaperAttachmentError.NO_VIEWER, error)
        } catch (error: Exception) {
            PaperPdfSessions.discard(token)
            throw PaperAttachmentException(PaperAttachmentError.NO_VIEWER, error)
        }
    }

    suspend fun openPdf(
        context: Context,
        store: PaperAttachmentStore,
        attachmentId: String,
    ) {
        val stored = store.readAttachment(attachmentId)
        if (stored.attachment.mime != PaperAttachmentMimes.PDF) {
            stored.bytes.fill(0)
            throw PaperAttachmentException(PaperAttachmentError.UNSUPPORTED_TYPE)
        }
        val token = PaperPdfSessions.registerAttachment(
            attachmentId = attachmentId,
            bytes = stored.bytes,
            mime = PaperAttachmentMimes.PDF,
            displayName = PaperAttachmentShareNames.fromOriginalName(
                stored.attachment.originalName,
                PaperAttachmentMimes.PDF,
            ),
        )
        stored.bytes.fill(0)
        val intent = viewPdfIntent(pdfUri(context, token))
        if (context !is Activity) intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        try {
            context.startActivity(intent)
        } catch (error: ActivityNotFoundException) {
            PaperPdfSessions.discard(token)
            throw PaperAttachmentException(PaperAttachmentError.NO_PDF_VIEWER, error)
        } catch (error: Exception) {
            PaperPdfSessions.discard(token)
            throw PaperAttachmentException(PaperAttachmentError.NO_PDF_VIEWER, error)
        }
    }
}
