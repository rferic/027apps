package com.rferic.zero27apps.ui.admin

import com.rferic.zero27apps.data.AdminBackupOverviewDto
import com.rferic.zero27apps.data.AdminBackupRunDto
import com.rferic.zero27apps.data.ApiException
import com.rferic.zero27apps.ui.i18n.Strings

/**
 * Copias (backups): the engine's state, the run history and the one destructive
 * action — preparing a restore into a non-productive target.
 *
 * Mirrors the panel's decisions (`apps/admin/src/app/(panel)/panel/backups`) but
 * never replaces them: whether a run is due, whether a target resolves to
 * production and who may act are the server's. This only decides what the phone
 * offers and how it reads an answer, so the app never invents a restore target
 * and **never restores production** — the panel prepares a target and the owner
 * switches the URL, the same decision the app inherits (D2).
 */
object Backups {
    private val SNAPSHOT = Regex("^(latest|[0-9a-fA-F]{8,64})$")

    /** `success`/`failed`/anything else, to the string getter the chip uses. */
    fun statusKey(status: String): String = when (status) {
        "success" -> "adminBackupSucceeded"
        "failed" -> "adminBackupFailed"
        else -> "adminBackupRunning"
    }

    fun triggerKey(trigger: String): String = when (trigger) {
        "schedule" -> "adminBackupTriggerScheduled"
        "drill" -> "adminBackupTriggerDrill"
        "restore" -> "adminBackupTriggerRestore"
        else -> "adminBackupTriggerManual"
    }

    /**
     * After a successful launch the claimed run is shown at the head of the
     * history at once, without waiting for the reload. A run already present is
     * never duplicated.
     */
    fun afterLaunch(
        overview: AdminBackupOverviewDto,
        runId: String,
        trigger: String,
        claimedAt: String,
    ): AdminBackupOverviewDto {
        if (overview.runs.any { it.id == runId }) return overview
        val run = AdminBackupRunDto(
            id = runId,
            trigger = trigger,
            status = "running",
            claimedAt = claimedAt,
            createdAt = claimedAt,
        )
        return overview.copy(runs = listOf(run) + overview.runs)
    }

    /** The history narrowed to one status; `null` keeps every run. */
    fun runsByStatus(runs: List<AdminBackupRunDto>, status: String?): List<AdminBackupRunDto> =
        if (status == null) runs else runs.filter { it.status == status }

    /** The server already decided the age; the badge only reflects `drillStale`. */
    fun showsStaleDrill(overview: AdminBackupOverviewDto): Boolean = overview.drillStale

    /** `null` means the drill never ran; anything else is a count of days. */
    fun drillAgeText(overview: AdminBackupOverviewDto): String? =
        overview.drillAgeDays?.toString()

    /**
     * The server's snapshot rule: `latest` or 8–64 hex digits. Asking first keeps
     * an obvious typo from becoming a `400`.
     */
    fun isValidSnapshot(snapshot: String): Boolean = SNAPSHOT.matches(snapshot.trim())

    /**
     * A destructive action asks for the snapshot in writing, exactly like the
     * panel asks for a name. An empty snapshot never confirms.
     */
    fun confirmsSnapshot(typed: String, snapshot: String): Boolean {
        val expected = snapshot.trim()
        return expected.isNotEmpty() && typed.trim().equals(expected, ignoreCase = true)
    }

    /**
     * Preparing a restore needs a valid snapshot, a target and the written
     * confirmation. The URL is a *separate, non-productive* database; production
     * is rejected by the server (`invalid_target`) and the app has no action that
     * ever restores it.
     */
    fun canPrepareRestore(snapshot: String, targetUrl: String, typed: String): Boolean =
        isValidSnapshot(snapshot) &&
            targetUrl.trim().isNotEmpty() &&
            confirmsSnapshot(typed, snapshot)

    /**
     * What a failed backup call reads as. The backup endpoints answer short codes
     * (`conflict`, `not_configured`…) without the standard envelope, so the
     * status is the stable signal; anything else falls back to [adminMessage],
     * including a `403`, which is the server's "you may not do that here".
     */
    fun errorText(error: Throwable, strings: Strings): String = when {
        error is ApiException && error.status == 409 -> strings.adminBackupBusy
        error is ApiException && error.status == 400 -> strings.adminBackupInvalid
        error is ApiException && error.status == 502 -> strings.adminBackupDispatchFailed
        error is ApiException && error.status == 503 -> strings.adminBackupNotConfigured
        else -> adminMessage(error, strings)
    }

    /** Panel-compatible size: never a fake zero. */
    fun formatBytes(value: Long?): String {
        if (value == null) return "—"
        if (value < 1024) return "$value B"
        if (value < 1024 * 1024) return String.format(java.util.Locale.US, "%.1f KiB", value / 1024.0)
        return String.format(java.util.Locale.US, "%.1f MiB", value / (1024.0 * 1024.0))
    }

    /** Panel-compatible duration: seconds under a minute, then minutes and seconds. */
    fun formatDuration(value: Long?): String {
        if (value == null) return "—"
        val seconds = Math.round(value / 1000.0).toInt()
        if (seconds < 60) return "${seconds}s"
        return "${seconds / 60}m ${seconds % 60}s"
    }
}
