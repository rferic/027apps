package com.rferic.zero27apps.papers.local

/**
 * Why the ML Kit Document Scanner cannot be used and the existing CameraX
 * screen takes over: devices without Google Play services, a scanner module
 * that fails to download or start, or an activity that cannot resolve it.
 */
enum class PaperScannerFallbackReason {
    PLAY_SERVICES_UNAVAILABLE,
    START_INTENT_FAILED,
    ACTIVITY_UNRESOLVED,
}

/**
 * Pure decisions around the ML Kit Document Scanner flow. Keeping them free of
 * Android APIs lets unit tests pin the fallback and result rules without
 * launching an activity.
 */
object PaperDocumentScannerPolicy {
    fun shouldAttemptScan(playServicesAvailable: Boolean): Boolean = playServicesAvailable

    fun fallbackReason(
        playServicesAvailable: Boolean,
        startIntentSucceeded: Boolean,
        activityResolved: Boolean,
    ): PaperScannerFallbackReason? = when {
        !playServicesAvailable -> PaperScannerFallbackReason.PLAY_SERVICES_UNAVAILABLE
        !startIntentSucceeded -> PaperScannerFallbackReason.START_INTENT_FAILED
        !activityResolved -> PaperScannerFallbackReason.ACTIVITY_UNRESOLVED
        else -> null
    }
}

/** Mapped result of one ML Kit document scan. */
sealed interface PaperScanOutcome {
    data class Pages(val inputs: List<PaperAttachmentInput>) : PaperScanOutcome
    data object Cancelled : PaperScanOutcome
    data class Failed(val error: PaperAttachmentError) : PaperScanOutcome
}

/**
 * ML Kit Document Scanner results mapped to encrypted-store inputs. The
 * scanner returns one JPEG per page after detecting edges, cropping and
 * enhancing; each page becomes one photo attachment under the same limits as
 * CameraX captures (20 MB per page, at most the document's remaining slots).
 */
object PaperDocumentScan {
    fun mapPages(
        pages: List<ByteArray>,
        remainingSlots: Int,
        qrType: Boolean = false,
    ): List<PaperAttachmentInput> {
        if (pages.size > remainingSlots) {
            throw PaperAttachmentException(PaperAttachmentError.TOO_MANY_ATTACHMENTS)
        }
        return pages.map { jpeg ->
            if (jpeg.isEmpty()) {
                throw PaperAttachmentException(PaperAttachmentError.EMPTY_FILE)
            }
            if (jpeg.size.toLong() > PAPER_MAX_ATTACHMENT_BYTES) {
                throw PaperAttachmentException(PaperAttachmentError.FILE_TOO_LARGE)
            }
            PaperAttachmentInput(
                mime = PaperAttachmentMimes.JPEG,
                bytes = jpeg,
                qrType = qrType,
            )
        }
    }

    /**
     * Maps the activity result code and read page bytes. A cancelled activity
     * or an empty result is a clean cancellation (no error, no fallback);
     * mapping failures become the existing attachment errors.
     */
    fun fromScanResult(
        resultOk: Boolean,
        pages: List<ByteArray>,
        remainingSlots: Int,
        qrType: Boolean = false,
    ): PaperScanOutcome {
        if (!resultOk) return PaperScanOutcome.Cancelled
        if (pages.isEmpty()) return PaperScanOutcome.Cancelled
        return try {
            PaperScanOutcome.Pages(mapPages(pages, remainingSlots, qrType))
        } catch (error: PaperAttachmentException) {
            PaperScanOutcome.Failed(error.error)
        }
    }
}
