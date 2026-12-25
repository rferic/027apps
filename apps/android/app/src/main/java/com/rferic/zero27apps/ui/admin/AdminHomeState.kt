package com.rferic.zero27apps.ui.admin

import com.rferic.zero27apps.data.AdminApiKeyDto
import com.rferic.zero27apps.data.AdminBackupOverviewDto
import com.rferic.zero27apps.data.AdminInvitationRequestDto
import com.rferic.zero27apps.data.AdminSettingCategoryDto
import com.rferic.zero27apps.data.AiConnectorDto
import com.rferic.zero27apps.ui.i18n.Strings
import java.time.Duration
import java.time.Instant
import java.time.OffsetDateTime

/**
 * The Administración Centro de mando and the invitation requests.
 *
 * Everything here is derived from endpoints that already exist: the screen
 * invents no health endpoint and never reads `/maintenance/status` (its
 * response is not typed in the contract). A failed read marks its source as
 * not loaded, so the hero says "couldn't check" instead of claiming all is well.
 */
object AdminHome {
    /** Days since the last successful backup after which the phone warns. */
    const val BACKUP_STALE_DAYS = 7

    enum class HeroTone { CHECKING, OK, WARNING, UNKNOWN }

    enum class AlertKind { REQUESTS, BACKUP, AI }

    /** One actionable card under "Requiere tu atención". */
    data class Alert(
        val kind: AlertKind,
        val title: String,
        val note: String,
        val section: AdminSection,
    )

    /**
     * What the control center knows after its parallel reads. A `null` count is
     * "not loaded / not available"; the row then shows the loading placeholder.
     */
    data class Snapshot(
        val loading: Boolean = true,
        val version: String? = null,
        val members: Int? = null,
        val activeMembers: Int? = null,
        val pendingInvitations: Int? = null,
        val pendingRequests: List<AdminInvitationRequestDto> = emptyList(),
        val requestsLoaded: Boolean = false,
        val categories: Int? = null,
        val modulesActive: Int? = null,
        val modulesTotal: Int? = null,
        val keys: List<AdminApiKeyDto>? = null,
        val backups: AdminBackupOverviewDto? = null,
        val backupsLoaded: Boolean = false,
        val connectors: List<AiConnectorDto> = emptyList(),
        val connectorsLoaded: Boolean = false,
        val settingCategories: List<AdminSettingCategoryDto>? = null,
    )

    // --- invitation requests (shared with InvitationRequestsScreen) ----------

    /** A quota request is actionable only while pending. */
    fun canResolve(request: AdminInvitationRequestDto): Boolean = request.state == "pending"

    /** Approving grants at most what was asked; the server validates it too. */
    fun approveAmount(request: AdminInvitationRequestDto): Int = request.amount.coerceAtLeast(0)

    /** A rejection without a reason is refused by the server; the form asks first. */
    fun canReject(reason: String): Boolean = reason.trim().isNotEmpty()

    fun stateKey(state: String): String = when (state) {
        "approved" -> "adminRequestApproved"
        "rejected" -> "adminRequestRejected"
        "cancelled" -> "adminRequestCancelled"
        else -> "adminStatusPending"
    }

    /** The requester's name, never a blank row. */
    fun who(request: AdminInvitationRequestDto): String =
        request.requester.displayName.ifBlank { request.requester.id.ifBlank { "—" } }

    // --- dates and staleness -------------------------------------------------

    /** Parses an ISO instant with `Z` or an offset; anything else is unknown. */
    fun parseInstant(value: String?): Instant? {
        if (value.isNullOrBlank()) return null
        return runCatching { OffsetDateTime.parse(value).toInstant() }.getOrNull()
    }

    /** The last successful backup, at its finish moment (or claim if still open). */
    fun lastBackupInstant(overview: AdminBackupOverviewDto): Instant? =
        overview.lastBackup?.let { parseInstant(it.finishedAt ?: it.claimedAt) }

    /** Age in whole days, never negative; `null` while there is no backup at all. */
    fun backupAgeDays(overview: AdminBackupOverviewDto, now: Instant): Int? =
        lastBackupInstant(overview)?.let { last ->
            Duration.between(last, now).toDays().coerceAtLeast(0).toInt()
        }

    fun isBackupMissing(overview: AdminBackupOverviewDto): Boolean = overview.lastBackup == null

    fun isBackupStale(overview: AdminBackupOverviewDto, now: Instant): Boolean =
        backupAgeDays(overview, now)?.let { it >= BACKUP_STALE_DAYS } ?: false

    /** Active connectors the server flagged `no_balance` or `error`. */
    fun aiIssues(connectors: List<AiConnectorDto>): List<AiConnectorDto> =
        connectors.filter { it.archivedAt == null && it.status != "active" }

    // --- hero ----------------------------------------------------------------

    fun alerts(snapshot: Snapshot, strings: Strings, now: Instant = Instant.now()): List<Alert> {
        val alerts = mutableListOf<Alert>()
        if (snapshot.pendingRequests.isNotEmpty()) {
            val count = snapshot.pendingRequests.size
            val title = if (count == 1) {
                strings.adminAlertRequestsOne
            } else {
                strings.adminAlertRequestsMany.replace("{count}", count.toString())
            }
            val note = snapshot.pendingRequests.take(3).joinToString(", ") { who(it) }
            alerts += Alert(AlertKind.REQUESTS, title, note, AdminSection.REQUESTS)
        }
        if (snapshot.backupsLoaded) {
            val overview = snapshot.backups
            if (overview != null) {
                when {
                    isBackupMissing(overview) -> alerts += Alert(
                        AlertKind.BACKUP,
                        strings.adminAlertBackupNever,
                        strings.adminAlertBackupNeverNote,
                        AdminSection.BACKUPS,
                    )
                    isBackupStale(overview, now) -> {
                        val days = backupAgeDays(overview, now) ?: 0
                        alerts += Alert(
                            AlertKind.BACKUP,
                            strings.adminAlertBackupStale,
                            strings.adminAlertBackupStaleNote.replace("{days}", days.toString()),
                            AdminSection.BACKUPS,
                        )
                    }
                }
            }
        }
        if (snapshot.connectorsLoaded) {
            val issues = aiIssues(snapshot.connectors)
            if (issues.isNotEmpty()) {
                alerts += Alert(
                    AlertKind.AI,
                    strings.adminAlertAi,
                    strings.adminAlertAiNote.replace("{name}", issues.first().name),
                    AdminSection.AI,
                )
            }
        }
        return alerts
    }

    fun heroTone(snapshot: Snapshot, alerts: List<Alert>): HeroTone = when {
        snapshot.loading -> HeroTone.CHECKING
        alerts.isNotEmpty() -> HeroTone.WARNING
        snapshot.requestsLoaded && snapshot.backupsLoaded && snapshot.connectorsLoaded -> HeroTone.OK
        else -> HeroTone.UNKNOWN
    }

    fun heroTitle(snapshot: Snapshot, alerts: List<Alert>, strings: Strings): String =
        when (heroTone(snapshot, alerts)) {
            HeroTone.CHECKING -> strings.adminStatusChecking
            HeroTone.OK -> strings.adminStatusAllGood
            HeroTone.WARNING -> if (alerts.size == 1) {
                strings.adminStatusAttentionOne
            } else {
                strings.adminStatusAttentionMany.replace("{count}", alerts.size.toString())
            }
            HeroTone.UNKNOWN -> strings.adminStatusUnknown
        }

    /** Empty while checking: the title already says what is happening. */
    fun heroNote(tone: HeroTone, strings: Strings): String = when (tone) {
        HeroTone.CHECKING -> ""
        HeroTone.OK -> strings.adminStatusAllGoodNote
        HeroTone.WARNING -> strings.adminStatusAttentionNote
        HeroTone.UNKNOWN -> strings.adminStatusUnknownNote
    }

    // --- grouped rows --------------------------------------------------------

    fun peopleLine(snapshot: Snapshot, strings: Strings): String? {
        val members = snapshot.members ?: return null
        val inactive = (members - (snapshot.activeMembers ?: members)).coerceAtLeast(0)
        return strings.adminRowPeople
            .replace("{count}", members.toString())
            .replace("{inactive}", inactive.toString())
    }

    fun invitationsLine(snapshot: Snapshot, strings: Strings): String? =
        snapshot.pendingInvitations?.let { strings.adminRowPending.replace("{count}", it.toString()) }

    fun requestsLine(snapshot: Snapshot, strings: Strings): String? =
        if (!snapshot.requestsLoaded) null else strings.adminRowPending.replace("{count}", snapshot.pendingRequests.size.toString())

    fun accessLine(snapshot: Snapshot, strings: Strings): String? {
        val categories = snapshot.categories ?: return null
        val people = snapshot.members ?: return null
        return strings.adminRowAccess
            .replace("{count}", categories.toString())
            .replace("{people}", people.toString())
    }

    fun modulesLine(snapshot: Snapshot, strings: Strings): String? {
        val active = snapshot.modulesActive ?: return null
        val total = snapshot.modulesTotal ?: return null
        return strings.adminRowModules
            .replace("{active}", active.toString())
            .replace("{total}", total.toString())
    }

    fun backupsLine(snapshot: Snapshot, strings: Strings, now: Instant = Instant.now()): String? {
        if (!snapshot.backupsLoaded) return null
        val overview = snapshot.backups ?: return null
        if (isBackupMissing(overview)) return strings.adminRowBackupsNever
        val days = backupAgeDays(overview, now) ?: return strings.adminRowBackupsNever
        return when {
            days >= BACKUP_STALE_DAYS -> strings.adminRowBackupsStale.replace("{days}", days.toString())
            days == 0 -> strings.adminRowBackupsToday
            else -> strings.adminRowBackupsDays.replace("{days}", days.toString())
        }
    }

    /** "Caducada" badge for the Copias row, only when the backup is stale. */
    fun backupBadge(snapshot: Snapshot, strings: Strings, now: Instant = Instant.now()): String? {
        if (!snapshot.backupsLoaded) return null
        val overview = snapshot.backups ?: return null
        return if (isBackupStale(overview, now)) strings.adminStatusExpired else null
    }

    fun aiLine(snapshot: Snapshot, strings: Strings): String? {
        if (!snapshot.connectorsLoaded) return null
        val issues = aiIssues(snapshot.connectors).size
        val active = snapshot.connectors.count { it.archivedAt == null }
        return if (issues > 0) {
            strings.adminRowAiWarn.replace("{count}", issues.toString())
        } else {
            strings.adminRowAi.replace("{count}", active.toString())
        }
    }

    /** A key is active while it is neither revoked nor past its expiry. */
    fun isKeyUsable(key: AdminApiKeyDto, now: Instant): Boolean {
        if (key.revokedAt != null) return false
        val expiry = parseInstant(key.expiresAt) ?: return true
        return expiry.isAfter(now)
    }

    fun usableKeys(keys: List<AdminApiKeyDto>, now: Instant): List<AdminApiKeyDto> =
        keys.filter { isKeyUsable(it, now) }

    fun keysLine(snapshot: Snapshot, strings: Strings, now: Instant = Instant.now()): String? {
        val keys = snapshot.keys ?: return null
        val usable = usableKeys(keys, now)
        val service = usable.count { it.kind == "service" }
        return strings.adminRowKeys
            .replace("{count}", usable.size.toString())
            .replace("{service}", service.toString())
    }

    fun settingsLine(snapshot: Snapshot, strings: Strings, role: String?): String? {
        val categories = snapshot.settingCategories ?: return null
        val total = categories.size
        if (role == AdminAccess.SUPER_ADMIN) {
            return strings.adminRowSettings.replace("{count}", total.toString())
        }
        val available = InstanceSettings.sectionsFor(role, categories).size
        return strings.adminRowSettingsAdmin
            .replace("{available}", available.toString())
            .replace("{total}", total.toString())
    }
}
