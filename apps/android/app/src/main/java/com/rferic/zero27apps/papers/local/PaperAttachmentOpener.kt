package com.rferic.zero27apps.papers.local

import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.ClipData
import android.content.Context
import android.content.Intent
import android.content.ContentResolver
import android.net.Uri
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/**
 * Opens and shares saved attachments. Photos decode in memory through
 * [PaperAttachmentPhotos]; external viewers and the share sheet go through the
 * app's own non-exported [PaperAttachmentProvider] with a temporary read
 * grant. Image viewer handoffs use a seekable, short-lived cache copy with the
 * attachment's real MIME and extension so gallery apps can read it reliably;
 * PDFs and shares still stream from memory.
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
            .apply { clipData = ClipData.newRawUri(null, uri) }

    fun viewIntent(uri: Uri, mime: String): Intent =
        Intent(Intent.ACTION_VIEW)
            .setDataAndType(uri, mime)
            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            .apply { clipData = ClipData.newRawUri(null, uri) }

    /**
     * Best-effort cleanup of decrypted image viewer copies left in the private
     * cache, keeping the files of live view sessions. Called when the app comes
     * back to the foreground and before every new image handoff.
     */
    fun pruneViewCache(context: Context, purgeOrphans: Boolean = false) {
        val keep = PaperPdfSessions.activeFilePaths()
        PaperAttachmentViewCache.prune(
            context = context.applicationContext,
            keepPaths = keep,
            maxAgeMs = if (purgeOrphans) 0L else PaperAttachmentViewCache.STALE_AGE_MS,
        )
    }

    /**
     * Hands any accepted attachment (photo or PDF) to the system viewer with
     * its real MIME through the private provider. The MIME and filename come
     * from the actual bytes when they can be identified, so a mislabeled or
     * generic metadata entry still reaches the right viewer with the right
     * extension. Photos use a seekable cache copy; PDFs stream from memory.
     * The grant is read-only and the unlock session is kept across the
     * external handoff.
     */
    suspend fun openAttachment(
        context: Context,
        store: PaperAttachmentStore,
        attachmentId: String,
    ) {
        val stored = store.readAttachment(attachmentId)
        val declared = PaperAttachmentMimes.normalize(stored.attachment.mime)
            ?.takeIf(PaperAttachmentMimes::isAccepted)
        val sniffed = PaperMimeSniffer.canonicalMime(stored.bytes)
            ?.takeIf(PaperAttachmentMimes::isAccepted)
        val mime = sniffed ?: declared
        if (mime == null) {
            stored.bytes.fill(0)
            throw PaperAttachmentException(PaperAttachmentError.UNSUPPORTED_TYPE)
        }
        val size = stored.bytes.size.toLong()
        val displayName = PaperAttachmentShareNames.fromOriginalName(
            stored.attachment.originalName,
            mime,
        )
        val token = if (mime == PaperAttachmentMimes.PDF) {
            val registered = PaperPdfSessions.registerAttachment(
                attachmentId = attachmentId,
                bytes = stored.bytes,
                mime = mime,
                displayName = displayName,
            )
            stored.bytes.fill(0)
            registered
        } else {
            withContext(Dispatchers.IO) {
                registerImageView(context, attachmentId, stored.bytes, mime, displayName, size)
            }
        }
        val intent = viewIntent(viewUri(context, token), mime)
        if (context !is Activity) intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        try {
            context.startActivity(intent)
            store.armExternalHandoff()
        } catch (error: ActivityNotFoundException) {
            PaperPdfSessions.discard(token)
            throw PaperAttachmentException(PaperAttachmentError.NO_VIEWER, error)
        } catch (error: Exception) {
            PaperPdfSessions.discard(token)
            throw PaperAttachmentException(PaperAttachmentError.NO_VIEWER, error)
        }
    }

    private fun registerImageView(
        context: Context,
        attachmentId: String,
        bytes: ByteArray,
        mime: String,
        displayName: String,
        size: Long,
    ): String {
        pruneViewCache(context)
        val file = PaperAttachmentViewCache.write(context, mime, bytes)
        if (file != null) {
            bytes.fill(0)
            return PaperPdfSessions.registerFileAttachment(
                attachmentId = attachmentId,
                file = file,
                mime = mime,
                displayName = displayName,
                size = size,
            )
        }
        // Cache unavailable: keep the previous in-memory stream as a fallback.
        val token = PaperPdfSessions.registerAttachment(
            attachmentId = attachmentId,
            bytes = bytes,
            mime = mime,
            displayName = displayName,
        )
        bytes.fill(0)
        return token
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
            store.armExternalHandoff()
        } catch (error: ActivityNotFoundException) {
            PaperPdfSessions.discard(token)
            throw PaperAttachmentException(PaperAttachmentError.NO_PDF_VIEWER, error)
        } catch (error: Exception) {
            PaperPdfSessions.discard(token)
            throw PaperAttachmentException(PaperAttachmentError.NO_PDF_VIEWER, error)
        }
    }
}
