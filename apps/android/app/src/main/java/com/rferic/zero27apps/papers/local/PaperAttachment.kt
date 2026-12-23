package com.rferic.zero27apps.papers.local

import java.util.Locale
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

/** Limits fixed by the sprint spec (§2.1.2); they are not server settings. */
const val PAPER_MAX_ATTACHMENTS_PER_DOCUMENT = 20
const val PAPER_MAX_ATTACHMENT_BYTES: Long = 20L * 1024L * 1024L
internal const val PAPER_MAX_ORIGINAL_NAME_LENGTH = 255

@Serializable
enum class PaperAttachmentKind {
    @SerialName("photo")
    PHOTO,

    @SerialName("file")
    FILE,
}

/**
 * One local attachment record as stored in the unencrypted metadata index so
 * lists and counts render without an unlock prompt. None of these fields is
 * ever sent to the server (§2.1.3); attachment contents stay encrypted at rest.
 * `qr` records only that the image holds (or was explicitly marked as) a QR
 * code; the payload itself is decoded in memory and never stored in the index.
 */
@Serializable
data class PaperAttachment(
    val documentId: String,
    val attachmentId: String,
    val kind: PaperAttachmentKind,
    val mime: String,
    val size: Long,
    val createdAt: Long,
    val originalName: String? = null,
    val qr: Boolean = false,
    /**
     * Renewal cycle this file belongs to: `null` is the current cycle, and a
     * closed renewal id keeps the file under that cycle in the history.
     */
    val cycleId: String? = null,
    /**
     * Normalized crop of the detected code in the original image, used by the
     * enlarged viewer to show the original code instead of regenerating it.
     * Optional so indexes and exports from older versions keep loading.
     */
    val qrCrop: PaperQrCrop? = null,
)

/**
 * One renewal cycle returned by the Papers API and kept next to the local
 * attachment metadata so the detail's history can render its dates, state and
 * masked number after reopening the document. Never leaves the phone.
 */
@Serializable
data class PaperRenewalCycleRecord(
    val id: String,
    val documentId: String,
    val expiresBefore: String? = null,
    val expiresAfter: String? = null,
    val startedOn: String = "",
    val finishedOn: String? = null,
    val numberLast4: String? = null,
)

@Serializable
internal data class PaperAttachmentIndex(
    val version: Int = 1,
    val attachments: List<PaperAttachment> = emptyList(),
    val cycles: List<PaperRenewalCycleRecord> = emptyList(),
)

/** Where the new cycle's files come from during a renewal. */
enum class PaperRenewalFilesSource {
    /** Reuse the files already in the current cycle. */
    USE_CURRENT,

    /** Use the newly picked photos or files. */
    NEW_FILES,
}

/** What happens to the files of the cycle being closed. */
enum class PaperOldCycleFilesAction {
    /** Tag them with the closed cycle id so the history keeps them. */
    KEEP,

    /** Delete them from the phone; the cycle keeps its dates and number. */
    DELETE,
}

/** One renewal to apply to the local store after the API accepted it. */
data class PaperRenewalPlan(
    val documentId: String,
    val cycle: PaperRenewalCycleRecord,
    val closedCycleId: String,
    val filesSource: PaperRenewalFilesSource,
    val oldFilesAction: PaperOldCycleFilesAction,
    val newInputs: List<PaperAttachmentInput> = emptyList(),
)

class PaperAttachmentInput(
    val mime: String,
    val bytes: ByteArray,
    val originalName: String? = null,
)

/** Metadata-only summary of a document's local files, read without unlocking. */
data class PaperDocumentAttachmentSummary(
    val count: Int,
    val hasQr: Boolean,
)

class PaperStoredAttachment(
    val attachment: PaperAttachment,
    val bytes: ByteArray,
)

enum class PaperAttachmentError {
    SCREEN_LOCK_REQUIRED,
    AUTH_UNAVAILABLE,
    AUTH_CANCELLED,
    AUTH_FAILED,
    KEY_INVALIDATED,
    UNSUPPORTED_TYPE,
    TOO_MANY_ATTACHMENTS,
    FILE_TOO_LARGE,
    EMPTY_FILE,
    ATTACHMENT_NOT_FOUND,
    READ_FAILED,
    WRITE_FAILED,
    INDEX_CORRUPT,
    INVALID_DOCUMENT_ID,
    INVALID_ATTACHMENT_ID,
    NO_PDF_VIEWER,
    NO_VIEWER,
    NO_ATTACHMENTS,
    NO_SHARE_TARGET,
}

class PaperAttachmentException(
    val error: PaperAttachmentError,
    cause: Throwable? = null,
) : Exception(error.name, cause)

/** v1 accepts raster photos/images and PDF; anything else is refused with a warning. */
object PaperAttachmentMimes {
    const val PDF = "application/pdf"
    const val JPEG = "image/jpeg"

    private val IMAGE_MIMES = setOf(
        JPEG,
        "image/png",
        "image/webp",
        "image/gif",
        "image/bmp",
        "image/heic",
        "image/heif",
        "image/avif",
    )

    fun normalize(raw: String?): String? {
        val base = raw?.substringBefore(';')?.trim()?.lowercase(Locale.ROOT) ?: return null
        return when (base) {
            "image/jpg", "image/pjpeg" -> JPEG
            else -> base
        }
    }

    fun isAccepted(mime: String): Boolean = mime == PDF || mime in IMAGE_MIMES

    fun kindOf(mime: String): PaperAttachmentKind =
        if (mime == PDF) PaperAttachmentKind.FILE else PaperAttachmentKind.PHOTO
}

/** Paths under the app's private `filesDir/027apps/papers/`; never external storage or cache. */
internal object PaperAttachmentPaths {
    private val DOCUMENT_ID = Regex("^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$")
    private val ATTACHMENT_ID = Regex("^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$")
    private val CYCLE_ID = Regex("^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$")

    private const val APP_DIR = "027apps"
    private const val PAPERS_DIR = "papers"

    fun root(filesDir: java.io.File): java.io.File =
        java.io.File(java.io.File(filesDir, APP_DIR), PAPERS_DIR)

    /** Legacy encrypted index kept only to migrate existing installs. */
    fun index(root: java.io.File): java.io.File = java.io.File(root, "index.enc")

    /** Unencrypted metadata index written atomically; no file content lives here. */
    fun metaIndex(root: java.io.File): java.io.File = java.io.File(root, "index.meta.json")

    fun keyWrapper(root: java.io.File): java.io.File = java.io.File(root, ".store.key")

    fun documentDir(root: java.io.File, documentId: String): java.io.File =
        java.io.File(root, documentId)

    fun attachmentFile(root: java.io.File, documentId: String, attachmentId: String): java.io.File =
        java.io.File(documentDir(root, documentId), "$attachmentId.bin")

    /** True when any document directory under [root] holds at least one file. */
    fun hasStoredAttachments(root: java.io.File): Boolean {
        val entries = root.listFiles() ?: return false
        return entries.any { entry ->
            entry.isDirectory && entry.listFiles()?.any { it.isFile } == true
        }
    }

    fun requireDocumentId(documentId: String) {
        if (!DOCUMENT_ID.matches(documentId) || documentId.contains("..")) {
            throw PaperAttachmentException(PaperAttachmentError.INVALID_DOCUMENT_ID)
        }
    }

    fun requireAttachmentId(attachmentId: String) {
        if (!ATTACHMENT_ID.matches(attachmentId) || attachmentId.contains("..")) {
            throw PaperAttachmentException(PaperAttachmentError.INVALID_ATTACHMENT_ID)
        }
    }

    fun requireCycleId(cycleId: String) {
        if (!CYCLE_ID.matches(cycleId) || cycleId.contains("..")) {
            throw PaperAttachmentException(PaperAttachmentError.INVALID_ATTACHMENT_ID)
        }
    }
}
