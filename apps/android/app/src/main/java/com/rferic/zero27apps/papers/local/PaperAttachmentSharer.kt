package com.rferic.zero27apps.papers.local

import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.ClipData
import android.content.Context
import android.content.Intent
import android.net.Uri
import kotlinx.coroutines.CancellationException

/** One attachment ready to be handed to the system share sheet. */
data class PaperSharedFile(
    val uri: Uri,
    val mime: String,
)

/**
 * Display names and MIME extensions for shared attachments. Receiving apps
 * (email, WhatsApp, Drive…) show and save the file under this name, so it is
 * derived from the document subject or category and stripped of path
 * separators, control characters and other reserved filename characters.
 */
object PaperAttachmentShareNames {
    private const val FALLBACK_BASE = "document"
    private const val MAX_BASE_LENGTH = 80
    private val INVALID = Regex("[\\\\/:*?\"<>|\\p{Cntrl}]")
    private val WHITESPACE = Regex("\\s+")

    fun extensionFor(mime: String): String = when (mime) {
        PaperAttachmentMimes.PDF -> "pdf"
        PaperAttachmentMimes.JPEG -> "jpg"
        "image/png" -> "png"
        "image/webp" -> "webp"
        "image/gif" -> "gif"
        "image/bmp" -> "bmp"
        "image/heic" -> "heic"
        "image/heif" -> "heif"
        "image/avif" -> "avif"
        else -> "bin"
    }

    fun sanitizeBase(raw: String?): String? {
        if (raw == null) return null
        val cleaned = raw
            .replace(INVALID, " ")
            .replace(WHITESPACE, " ")
            .trim { it.isWhitespace() || it == '.' }
            .take(MAX_BASE_LENGTH)
            .trim { it.isWhitespace() || it == '.' }
        return cleaned.takeIf { it.isNotEmpty() }
    }

    fun defaultDisplayName(mime: String): String = "$FALLBACK_BASE.${extensionFor(mime)}"

    fun displayName(
        subject: String?,
        categoryLabel: String?,
        mime: String,
        position: Int = 1,
        total: Int = 1,
    ): String {
        val extension = extensionFor(mime)
        val rawBase = sanitizeBase(subject) ?: sanitizeBase(categoryLabel) ?: FALLBACK_BASE
        val suffix = ".$extension"
        val base = if (rawBase.endsWith(suffix, ignoreCase = true)) {
            rawBase.dropLast(suffix.length).trim { it.isWhitespace() || it == '.' }
                .ifEmpty { FALLBACK_BASE }
        } else {
            rawBase
        }
        val stem = if (total > 1) "$base-${position.coerceAtLeast(1)}" else base
        return "$stem.$extension"
    }

    fun fromOriginalName(originalName: String?, mime: String): String {
        val cleaned = sanitizeBase(originalName) ?: return defaultDisplayName(mime)
        val extension = extensionFor(mime)
        val suffix = ".$extension"
        val base = if (cleaned.endsWith(suffix, ignoreCase = true)) {
            cleaned.dropLast(suffix.length).trim { it.isWhitespace() || it == '.' }
                .ifEmpty { FALLBACK_BASE }
        } else {
            // Drop a stale extension from another accepted type so a mislabeled
            // name such as "scan.jpg" for PNG bytes becomes "scan.png", not "scan.jpg.png".
            val other = KNOWN_EXTENSIONS.firstOrNull { cleaned.endsWith(".$it", ignoreCase = true) }
            if (other != null) {
                cleaned.dropLast(other.length + 1).trim { it.isWhitespace() || it == '.' }
                    .ifEmpty { FALLBACK_BASE }
            } else {
                cleaned
            }
        }
        return "$base.$extension"
    }

    private val KNOWN_EXTENSIONS = listOf(
        "pdf",
        "jpg",
        "jpeg",
        "png",
        "webp",
        "gif",
        "bmp",
        "heic",
        "heif",
        "avif",
    )
}

/**
 * Builds the system share request and hands decrypted attachments to the
 * private [PaperAttachmentProvider]. Bytes live only in one-shot in-memory
 * sessions; the provider wipes them when the receiver finishes reading.
 */
object PaperAttachmentSharer {
    fun shareIntent(files: List<PaperSharedFile>, subject: String? = null): Intent {
        require(files.isNotEmpty()) { "No attachments to share" }
        val types = files.map { it.mime }.distinct()
        val mimeType = if (types.size == 1) types.single() else "*/*"
        val intent = if (files.size == 1) {
            Intent(Intent.ACTION_SEND)
                .setType(mimeType)
                .putExtra(Intent.EXTRA_STREAM, files.single().uri)
        } else {
            Intent(Intent.ACTION_SEND_MULTIPLE)
                .setType(mimeType)
                .putParcelableArrayListExtra(Intent.EXTRA_STREAM, ArrayList(files.map { it.uri }))
        }
        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        intent.clipData = clipDataFor(files)
        subject?.trim()?.takeIf { it.isNotEmpty() }?.let { title ->
            intent.putExtra(Intent.EXTRA_SUBJECT, title)
        }
        return intent
    }

    fun chooserIntent(sendIntent: Intent, chooserTitle: String?): Intent =
        Intent.createChooser(sendIntent, chooserTitle)
            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)

    private fun clipDataFor(files: List<PaperSharedFile>): ClipData {
        val clip = ClipData.newRawUri(null, files.first().uri)
        files.drop(1).forEach { file -> clip.addItem(ClipData.Item(file.uri)) }
        return clip
    }

    /**
     * Reads every attachment of the document under one authentication prompt,
     * registers one-shot provider sessions and opens the share chooser. Any
     * failure wipes bytes and discards already registered sessions.
     */
    suspend fun share(
        context: Context,
        store: PaperAttachmentStore,
        attachments: List<PaperAttachment>,
        subject: String?,
        categoryLabel: String?,
        chooserTitle: String?,
    ) {
        if (attachments.isEmpty()) {
            throw PaperAttachmentException(PaperAttachmentError.NO_ATTACHMENTS)
        }
        val stored = store.readAttachments(attachments.map { it.attachmentId })
        if (stored.size != attachments.size) {
            stored.forEach { it.bytes.fill(0) }
            throw PaperAttachmentException(PaperAttachmentError.READ_FAILED)
        }
        val tokens = mutableListOf<String>()
        val files = mutableListOf<PaperSharedFile>()
        try {
            stored.forEachIndexed { index, item ->
                val mime = PaperAttachmentMimes.normalize(item.attachment.mime)
                    ?.takeIf(PaperAttachmentMimes::isAccepted)
                    ?: throw PaperAttachmentException(PaperAttachmentError.UNSUPPORTED_TYPE)
                val displayName = PaperAttachmentShareNames.displayName(
                    subject = subject,
                    categoryLabel = categoryLabel,
                    mime = mime,
                    position = index + 1,
                    total = stored.size,
                )
                val token = PaperPdfSessions.registerAttachment(
                    attachmentId = item.attachment.attachmentId,
                    bytes = item.bytes,
                    mime = mime,
                    displayName = displayName,
                )
                tokens += token
                item.bytes.fill(0)
                files += PaperSharedFile(
                    uri = PaperAttachmentOpener.shareUri(context, token),
                    mime = mime,
                )
            }
        } catch (error: Throwable) {
            stored.forEach { it.bytes.fill(0) }
            PaperPdfSessions.discardAll(tokens)
            if (error is CancellationException) throw error
            if (error is PaperAttachmentException) throw error
            throw PaperAttachmentException(PaperAttachmentError.READ_FAILED, error)
        }
        val chooser = chooserIntent(shareIntent(files, subject), chooserTitle)
        if (context !is Activity) chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        try {
            context.startActivity(chooser)
            store.armExternalHandoff()
        } catch (error: ActivityNotFoundException) {
            PaperPdfSessions.discardAll(tokens)
            throw PaperAttachmentException(PaperAttachmentError.NO_SHARE_TARGET, error)
        } catch (error: Exception) {
            PaperPdfSessions.discardAll(tokens)
            throw PaperAttachmentException(PaperAttachmentError.NO_SHARE_TARGET, error)
        }
    }
}
