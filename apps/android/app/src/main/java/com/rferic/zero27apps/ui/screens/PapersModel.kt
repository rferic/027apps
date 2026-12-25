package com.rferic.zero27apps.ui.screens

import com.rferic.zero27apps.StringStore
import com.rferic.zero27apps.data.ApiClient
import com.rferic.zero27apps.data.ApiException
import com.rferic.zero27apps.data.DocumentCategoryDto
import com.rferic.zero27apps.data.DocumentCreateBody
import com.rferic.zero27apps.data.DocumentDto
import com.rferic.zero27apps.data.DocumentGroupDto
import com.rferic.zero27apps.data.DocumentRenewalCycleDto
import com.rferic.zero27apps.data.DocumentUpdateBody
import com.rferic.zero27apps.papers.local.PAPER_MAX_ATTACHMENTS_PER_DOCUMENT
import com.rferic.zero27apps.papers.local.PaperAttachment
import com.rferic.zero27apps.papers.local.PaperAttachmentError
import com.rferic.zero27apps.papers.local.PaperAttachmentException
import com.rferic.zero27apps.papers.local.PaperAttachmentInput
import com.rferic.zero27apps.papers.local.PaperAttachmentMimes
import com.rferic.zero27apps.papers.local.PaperOldCycleFilesAction
import com.rferic.zero27apps.papers.local.PaperRenewalCycleRecord
import com.rferic.zero27apps.papers.local.PaperRenewalFilesSource
import com.rferic.zero27apps.ui.i18n.Strings
import java.time.LocalDate
import java.util.Locale
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonPrimitive

/**
 * Pure rules of the Android Papers screen: the server expiry projection
 * (`days_left`, `expiry_status`, `band_days`), catalogue filters and order, the
 * due-soon block, localized state/link/error copy, form validation and request
 * bodies, and attachment labels/sizes. Kept apart from Compose so they can be
 * tested without a device.
 */
internal fun paperExpiryProjection(document: DocumentDto): ExpiryProjection {
    val days = document.daysLeft
    val status = when (document.expiryStatus) {
        "none" -> ExpiryStatus.NONE
        "expired" -> ExpiryStatus.EXPIRED
        "due_7" -> ExpiryStatus.DUE_7
        "due_30" -> ExpiryStatus.DUE_30
        "due_60" -> ExpiryStatus.DUE_60
        "ok" -> ExpiryStatus.OK
        else -> expiryStatus(days)
    }
    val band = document.bandDays?.takeIf { it == 7 || it == 30 || it == 60 }
        ?: expiryBandDays(days)
    return ExpiryProjection(
        expiresOn = document.expiresOn,
        daysLeft = days,
        status = status,
        bandDays = band,
    )
}

internal fun toCategoryOptions(categories: List<DocumentCategoryDto>): List<DocumentCategoryOption> =
    categories.map { category ->
        DocumentCategoryOption(
            key = category.key,
            groupKey = category.groupKey,
            label = category.label,
            sortOrder = category.sortOrder,
            color = category.color,
            icon = category.icon,
        )
    }

internal fun toGroupOptions(groups: List<DocumentGroupDto>): List<DocumentGroupOption> =
    groups.map { group ->
        DocumentGroupOption(
            key = group.key,
            sortOrder = group.sortOrder,
            color = group.color,
            icon = group.icon,
            label = group.label,
        )
    }

internal data class PaperStyle(val color: String = "", val icon: String = "")

/** Style from the document projection, falling back to the loaded catalogue. */
internal fun paperCategoryStyle(
    categoryKey: String,
    color: String?,
    icon: String?,
    categories: List<DocumentCategoryOption>,
): PaperStyle {
    if (!color.isNullOrBlank() && !icon.isNullOrBlank()) return PaperStyle(color, icon)
    val option = categories.firstOrNull { it.key == categoryKey }
    return PaperStyle(
        color = color?.takeIf { it.isNotBlank() } ?: option?.color.orEmpty(),
        icon = icon?.takeIf { it.isNotBlank() } ?: option?.icon.orEmpty(),
    )
}

/** Style from the document projection, falling back to the loaded catalogue. */
internal fun paperGroupStyle(
    groupKey: String,
    color: String?,
    icon: String?,
    groups: List<DocumentGroupOption>,
): PaperStyle {
    if (!color.isNullOrBlank() && !icon.isNullOrBlank()) return PaperStyle(color, icon)
    val option = groups.firstOrNull { it.key == groupKey }
    return PaperStyle(
        color = color?.takeIf { it.isNotBlank() } ?: option?.color.orEmpty(),
        icon = icon?.takeIf { it.isNotBlank() } ?: option?.icon.orEmpty(),
    )
}

/** Applies the list filters and order already tested in [listDocuments] to DTOs. */
internal fun filterPapers(
    documents: List<DocumentDto>,
    query: DocumentListQuery,
    categories: List<DocumentCategoryOption>,
    groups: List<DocumentGroupOption>,
    today: String,
): List<DocumentDto> {
    val rows = documents.map { document ->
        DocumentExpiryRow(
            id = document.id,
            categoryKey = document.categoryKey,
            title = document.title,
            subject = document.subject,
            expiresOn = document.expiresOn,
            state = document.state,
            archived = document.archived,
        )
    }
    val byId = documents.associateBy { it.id }
    return listDocuments(rows, query, today, categories, groups).mapNotNull { byId[it.document.id] }
}

enum class PaperViewMode { ALL, FOLDERS }

/**
 * Per-device Papers view preference: `All` by default, the folder root, or the
 * last opened group/category. Stored in the app's preferences; malformed or
 * catalogue-missing values fall back to `All`.
 */
data class PaperViewPreference(
    val view: PaperViewMode = PaperViewMode.ALL,
    val groupKey: String? = null,
    val categoryKey: String? = null,
)

private val PAPER_PREFERENCE_KEY = Regex("^[a-z0-9_.-]{1,64}$")

internal fun encodePaperViewPreference(preference: PaperViewPreference): String = when (preference.view) {
    PaperViewMode.ALL -> "all"
    PaperViewMode.FOLDERS -> listOf(
        "folders",
        preference.groupKey.orEmpty(),
        preference.categoryKey.orEmpty(),
    ).joinToString("|")
}

internal fun parsePaperViewPreference(raw: String?): PaperViewPreference {
    if (raw.isNullOrBlank() || raw == "all") return PaperViewPreference()
    val parts = raw.split("|")
    if (parts.size != 3 || parts[0] != "folders") return PaperViewPreference()
    val group = parts[1].takeIf { it.isNotEmpty() }
    val category = parts[2].takeIf { it.isNotEmpty() }
    if (group != null && !PAPER_PREFERENCE_KEY.matches(group)) return PaperViewPreference()
    if (category != null && (group == null || !PAPER_PREFERENCE_KEY.matches(category))) {
        return PaperViewPreference()
    }
    return PaperViewPreference(PaperViewMode.FOLDERS, group, category)
}

internal class PaperViewPreferenceStore(private val store: StringStore) {
    fun load(): PaperViewPreference = parsePaperViewPreference(store.get(KEY))

    fun save(preference: PaperViewPreference) {
        store.put(KEY, encodePaperViewPreference(preference))
    }

    companion object {
        const val KEY = "papers.view"
    }
}

internal fun sanitizePaperViewPreference(
    preference: PaperViewPreference,
    categories: List<DocumentCategoryOption>,
    groups: List<DocumentGroupOption>,
): PaperViewPreference {
    if (preference.view != PaperViewMode.FOLDERS) return PaperViewPreference()
    val groupKeys = groups.map { it.key }.toSet()
    val categoryByKey = categories.associateBy { it.key }
    val groupKey = preference.groupKey
    val categoryKey = preference.categoryKey
    if (groupKey != null && groupKey !in groupKeys) return PaperViewPreference()
    if (categoryKey != null) {
        if (groupKey == null) return PaperViewPreference()
        val category = categoryByKey[categoryKey] ?: return PaperViewPreference()
        if (category.groupKey != groupKey) return PaperViewPreference()
    }
    return PaperViewPreference(PaperViewMode.FOLDERS, groupKey, categoryKey)
}

internal data class PaperFolderCategory(
    val key: String,
    val groupKey: String,
    val label: String,
    val color: String,
    val icon: String,
    val count: Int,
)

internal data class PaperFolderGroup(
    val key: String,
    val label: String,
    val color: String,
    val icon: String,
    val count: Int,
    val categories: List<PaperFolderCategory>,
)

/**
 * Catalogue folders with visible document counts. Counts use the same filters
 * as the list minus the folder path (search, state, expiry band, archived), so
 * the folder view always agrees with the rows it opens.
 */
internal fun paperFolders(
    documents: List<DocumentDto>,
    categories: List<DocumentCategoryOption>,
    groups: List<DocumentGroupOption>,
    query: DocumentListQuery = DocumentListQuery(),
    today: String = LocalDate.now().toString(),
): List<PaperFolderGroup> {
    val baseQuery = query.copy(categoryKey = null, groupKey = null, groupCategories = null)
    val visible = filterPapers(documents, baseQuery, categories, groups, today)
    val counts = visible.groupingBy { it.categoryKey }.eachCount()
    return groups.sortedBy { it.sortOrder }.map { group ->
        val own = categories
            .filter { it.groupKey == group.key }
            .sortedBy { it.sortOrder }
            .map { category ->
                PaperFolderCategory(
                    key = category.key,
                    groupKey = category.groupKey,
                    label = category.label,
                    color = category.color,
                    icon = category.icon,
                    count = counts[category.key] ?: 0,
                )
            }
        PaperFolderGroup(
            key = group.key,
            label = group.label,
            color = group.color,
            icon = group.icon,
            count = own.sumOf { it.count },
            categories = own,
        )
    }
}

/** Every page of the Papers list, newest cursor chain included. */
internal suspend fun loadAllPaperDocuments(api: ApiClient, locale: String): List<DocumentDto> {
    val documents = mutableListOf<DocumentDto>()
    var cursor: String? = null
    var pages = 0
    do {
        val page = api.paperList(locale = locale, limit = 100, cursor = cursor)
        documents += page.documents
        cursor = page.nextCursor
        pages++
    } while (cursor != null && pages < 50)
    return documents
}

/** Due-soon block (0..60 days) using the server `days_left`, soonest first. */
internal fun dueSoonPapers(
    documents: List<DocumentDto>,
    windowDays: Int = DUE_SOON_WINDOW_DAYS,
    categories: List<DocumentCategoryOption> = emptyList(),
): List<DueSoonItem> {
    val rows = documents.withIndex().mapNotNull { (index, document) ->
        if (document.archived) return@mapNotNull null
        val projection = paperExpiryProjection(document)
        val days = projection.daysLeft ?: return@mapNotNull null
        if (days < 0 || days > windowDays) return@mapNotNull null
        val style = paperCategoryStyle(
            document.categoryKey,
            document.categoryColor,
            document.categoryIcon,
            categories,
        )
        IndexedValue(
            index,
            DueSoonItem(
                id = document.id,
                categoryLabel = document.categoryLabel,
                title = document.title,
                subject = document.subject,
                projection = projection,
                categoryColor = style.color,
                categoryIcon = style.icon,
            ),
        )
    }
    return rows
        .sortedWith(compareBy({ it.value.projection.daysLeft ?: 0 }, { it.index }))
        .map { it.value }
}

internal const val PAPER_WIDGET_RENEWAL_LIMIT = 3

internal data class PaperRenewalRow(
    val id: String,
    val name: String,
    val daysLeft: Int,
    val expiresOn: String?,
)

/**
 * Documents the home widget lists as next to renew: non-archived and with an
 * expiry that has not passed (`days_left >= 0`), nearest expiry first and at
 * most [limit]. Expired and no-expiry documents do not enter the list.
 */
internal fun paperRenewalRows(
    documents: List<DocumentDto>,
    limit: Int = PAPER_WIDGET_RENEWAL_LIMIT,
): List<PaperRenewalRow> {
    if (limit <= 0) return emptyList()
    return documents.withIndex().mapNotNull { (index, document) ->
        if (document.archived) return@mapNotNull null
        val days = paperExpiryProjection(document).daysLeft ?: return@mapNotNull null
        if (days < 0) return@mapNotNull null
        IndexedValue(
            index,
            PaperRenewalRow(
                id = document.id,
                name = paperDocumentName(document).ifBlank {
                    document.categoryLabel.ifBlank { document.categoryKey }
                },
                daysLeft = days,
                expiresOn = document.expiresOn,
            ),
        )
    }
        .sortedWith(compareBy({ it.value.daysLeft }, { it.index }))
        .take(limit)
        .map { it.value }
}

/** Compact due copy matching the app's expiry wording, for every future day. */
internal fun paperRenewalDueLabel(daysLeft: Int, strings: Strings): String = when (daysLeft) {
    0 -> strings.documentExpiryToday
    1 -> strings.documentExpiryInOneDay
    else -> strings.documentExpiryInDays.replace("{days}", daysLeft.toString())
}

internal fun paperStateLabel(state: String, strings: Strings): String = when (state) {
    "in_progress" -> strings.paperInProgress
    "renewed" -> strings.paperRenewed
    else -> strings.paperPending
}

/**
 * Event link status copy, or null when events are unavailable: callers render
 * nothing for a null link (no switch, no chip, no mention of events).
 */
internal fun paperLinkStatusLabel(status: String?, strings: Strings): String? = when (status) {
    null -> null
    "linked" -> strings.paperLinkedToEvent
    "unsynced" -> strings.paperNotSynced
    "dismissed" -> strings.paperEventDismissed
    "pending_removal" -> strings.paperRemovalPending
    "offered" -> strings.paperAlertsOff
    else -> strings.paperAlertsOff
}

/** Maps an API/domain failure to the localized copy of the screen. */
internal fun paperErrorLabel(cause: Throwable, strings: Strings): String {
    val api = cause as? ApiException ?: return strings.tryAgain
    if (api.network) return strings.failureNetwork
    return when (api.code) {
        "validation_failed" -> strings.paperErrorValidation
        "category_not_found" -> strings.paperErrorCategory
        "alerts_require_expiry" -> strings.paperErrorAlertsExpiry
        "event_link_unavailable",
        "event_link_invalid_input",
        "event_link_source_mismatch",
        -> strings.paperErrorEventLink
        "event_link_sync_failed" -> strings.paperErrorEventSync
        "expiry_not_advanced" -> strings.paperErrorExpiryNotAdvanced
        "invalid_renewal_transition" -> strings.paperErrorRenewal
        "document_archived" -> strings.paperErrorArchived
        "conflict" -> strings.paperErrorConflict
        "not_found" -> strings.paperErrorNotFound
        "forbidden", "insufficient_scope" -> strings.paperErrorForbidden
        "unavailable" -> strings.paperErrorUnavailable
        else -> strings.paperErrorGeneric
    }
}

internal data class PaperFormState(
    val categoryKey: String = "",
    val title: String = "",
    val subject: String = "",
    val issuer: String = "",
    val number: String = "",
    val issuedOn: String = "",
    val expiresOn: String = "",
    val alertsEnabled: Boolean = false,
    val alertDays: List<Int> = PAPER_DEFAULT_ALERT_DAYS,
)

/** Configurable per-document reminder offsets (days before expiry). */
internal val PAPER_DEFAULT_ALERT_DAYS: List<Int> = listOf(60, 30, 7)
internal val PAPER_ALERT_DAY_PRESETS: List<Int> = listOf(90, 60, 30, 14, 7, 3, 1)
internal const val PAPER_MIN_ALERT_DAY = 1
internal const val PAPER_MAX_ALERT_DAY = 365
internal const val PAPER_MAX_ALERT_DAYS = 10

/** Sorted descending, unique whole days 1..365, at most 10; falls back to 60/30/7 when empty. */
internal fun paperNormalizeAlertDays(days: List<Int>): List<Int> {
    val normalized = days
        .filter { it in PAPER_MIN_ALERT_DAY..PAPER_MAX_ALERT_DAY }
        .distinct()
        .sortedDescending()
        .take(PAPER_MAX_ALERT_DAYS)
    return normalized.ifEmpty { PAPER_DEFAULT_ALERT_DAYS }
}

/** Read-only reminder chip text for one configured alert day. */
internal fun paperReminderDayLabel(day: Int, strings: Strings): String =
    if (day == 1) {
        strings.paperReminderDaysOne
    } else {
        strings.paperReminderDaysValue.replace("{days}", day.toString())
    }

/** Adds one offset, or null when it is out of range, repeated or the list is full. */
internal fun paperAddAlertDay(current: List<Int>, day: Int): List<Int>? {
    if (day !in PAPER_MIN_ALERT_DAY..PAPER_MAX_ALERT_DAY) return null
    if (current.contains(day)) return null
    if (current.size >= PAPER_MAX_ALERT_DAYS) return null
    return paperNormalizeAlertDays(current + day)
}

/** Removes one offset; an empty result restores the default cadence. */
internal fun paperRemoveAlertDay(current: List<Int>, day: Int): List<Int> =
    paperNormalizeAlertDays(current.filter { it != day })

internal enum class PaperFormIssue { CATEGORY_REQUIRED, INVALID_DATE }

/** Limits the API enforces for the optional text fields (1.8.0 contract). */
internal const val PAPER_TITLE_MAX_LENGTH = 120
internal const val PAPER_SUBJECT_MAX_LENGTH = 60
internal const val PAPER_ISSUER_MAX_LENGTH = 80

/**
 * Document name shown in lists, detail and due-soon: the stored `title`, or the
 * localized category label when the title is absent (contract 1.8.0).
 */
internal fun paperDocumentName(title: String?, categoryLabel: String?): String =
    title?.trim()?.takeIf { it.isNotEmpty() }
        ?: categoryLabel?.trim()?.takeIf { it.isNotEmpty() }
        ?: ""

internal fun paperDocumentName(document: DocumentDto): String =
    paperDocumentName(document.title, document.categoryLabel)

private val PAPER_DATE = Regex("^\\d{4}-\\d{2}-\\d{2}$")

internal fun isPaperDateOrBlank(raw: String): Boolean {
    val value = raw.trim()
    if (value.isEmpty()) return true
    if (!PAPER_DATE.matches(value)) return false
    return runCatching { LocalDate.parse(value) }.isSuccess
}

internal fun paperFormIssue(form: PaperFormState): PaperFormIssue? = when {
    form.categoryKey.isBlank() -> PaperFormIssue.CATEGORY_REQUIRED
    !isPaperDateOrBlank(form.issuedOn) || !isPaperDateOrBlank(form.expiresOn) ->
        PaperFormIssue.INVALID_DATE
    else -> null
}

internal fun paperFormIssueLabel(issue: PaperFormIssue, strings: Strings): String = when (issue) {
    PaperFormIssue.CATEGORY_REQUIRED -> strings.paperErrorCategoryRequired
    PaperFormIssue.INVALID_DATE -> strings.paperErrorDate
}

/** Alerts only exist with an expiry date and the events module available. */
internal fun canOfferAlertsOnForm(expiresOn: String?, eventsAvailable: Boolean): Boolean =
    eventsAvailable && !expiresOn.isNullOrBlank()

internal fun paperFormFromDocument(document: DocumentDto): PaperFormState = PaperFormState(
    categoryKey = document.categoryKey,
    title = document.title.orEmpty(),
    subject = document.subject.orEmpty(),
    issuer = document.issuer.orEmpty(),
    number = "",
    issuedOn = document.issuedOn.orEmpty(),
    expiresOn = document.expiresOn.orEmpty(),
    alertsEnabled = document.alertsEnabled,
    alertDays = paperNormalizeAlertDays(document.alertDays),
)

internal fun paperCreateBody(
    form: PaperFormState,
    eventsAvailable: Boolean,
): DocumentCreateBody = DocumentCreateBody(
    categoryKey = form.categoryKey.trim(),
    title = form.title.trim().ifEmpty { null },
    subject = form.subject.trim().ifEmpty { null },
    issuer = form.issuer.trim().ifEmpty { null },
    number = normalizeDocumentNumberInput(form.number),
    issuedOn = form.issuedOn.trim().ifEmpty { null },
    expiresOn = form.expiresOn.trim().ifEmpty { null },
    alertsEnabled = if (form.alertsEnabled && canOfferAlertsOnForm(form.expiresOn, eventsAvailable)) {
        true
    } else {
        null
    },
    alertDays = if (canOfferAlertsOnForm(form.expiresOn, eventsAvailable)) {
        paperNormalizeAlertDays(form.alertDays)
    } else {
        null
    },
)

private fun jsonTextOrNull(raw: String): JsonElement {
    val value = raw.trim()
    return if (value.isEmpty()) JsonNull else JsonPrimitive(value)
}

internal fun paperUpdateBody(
    original: DocumentDto,
    form: PaperFormState,
    eventsAvailable: Boolean,
): DocumentUpdateBody = DocumentUpdateBody(
    categoryKey = form.categoryKey.trim().ifEmpty { null } ?: original.categoryKey,
    title = jsonTextOrNull(form.title),
    subject = jsonTextOrNull(form.subject),
    issuer = jsonTextOrNull(form.issuer),
    number = normalizeDocumentNumberInput(form.number)?.let(::JsonPrimitive),
    issuedOn = jsonTextOrNull(form.issuedOn),
    expiresOn = jsonTextOrNull(form.expiresOn),
    alertsEnabled = if (
        canOfferAlertsOnForm(form.expiresOn, eventsAvailable) && !original.archived
    ) {
        form.alertsEnabled
    } else {
        null
    },
    alertDays = if (
        canOfferAlertsOnForm(form.expiresOn, eventsAvailable) &&
        paperNormalizeAlertDays(form.alertDays) != paperNormalizeAlertDays(original.alertDays)
    ) {
        paperNormalizeAlertDays(form.alertDays)
    } else {
        null
    },
)

internal fun formatPaperSize(bytes: Long): String {
    val value = bytes.coerceAtLeast(0)
    return when {
        value < 1024 -> "$value B"
        value < 1024L * 1024L -> "${value / 1024} KB"
        else -> String.format(Locale.US, "%.1f MB", value / (1024.0 * 1024.0))
    }
}


/** One attachment picked for a document that is not saved yet (create/edit form). */
internal data class PaperPendingAttachment(
    val key: Int,
    val input: PaperAttachmentInput,
)

/**
 * Appends picked attachments to the form buffer, keeping the document limit.
 * Keys stay stable so a row can be removed before saving.
 */
internal fun paperAddPending(
    current: List<PaperPendingAttachment>,
    inputs: List<PaperAttachmentInput>,
    nextKey: Int,
): List<PaperPendingAttachment> {
    if (inputs.isEmpty()) return current
    if (current.size + inputs.size > PAPER_MAX_ATTACHMENTS_PER_DOCUMENT) {
        throw PaperAttachmentException(PaperAttachmentError.TOO_MANY_ATTACHMENTS)
    }
    return current + inputs.mapIndexed { index, input ->
        PaperPendingAttachment(key = nextKey + index, input = input)
    }
}

internal fun paperRemovePending(
    current: List<PaperPendingAttachment>,
    key: Int,
): List<PaperPendingAttachment> = current.filterNot { it.key == key }

internal data class PaperCategorySearchGroup(
    val group: DocumentGroupOption,
    val categories: List<DocumentCategoryOption>,
)

/** Accent- and case-insensitive text used by the catalogue searches. */
internal fun normalizePaperSearch(text: String): String {
    val decomposed = java.text.Normalizer.normalize(text, java.text.Normalizer.Form.NFD)
    return decomposed.replace(Regex("\\p{M}+"), "").lowercase(Locale.ROOT).trim()
}

/**
 * Searchable category picker: filters categories by their own label and by
 * their group label, keeping catalogue order. A blank query lists everything.
 */
internal fun searchPaperCategories(
    query: String,
    categories: List<DocumentCategoryOption>,
    groups: List<DocumentGroupOption>,
): List<PaperCategorySearchGroup> {
    val needle = normalizePaperSearch(query)
    return groups.sortedBy { it.sortOrder }.mapNotNull { group ->
        val inGroup = categories
            .filter { it.groupKey == group.key }
            .sortedBy { it.sortOrder }
        if (inGroup.isEmpty()) return@mapNotNull null
        val groupMatches = needle.isEmpty() || normalizePaperSearch(group.label).contains(needle)
        val matched = if (groupMatches) {
            inGroup
        } else {
            inGroup.filter { normalizePaperSearch(it.label).contains(needle) }
        }
        if (matched.isEmpty()) null else PaperCategorySearchGroup(group, matched)
    }
}

internal fun paperAttachmentKindLabel(mime: String, strings: Strings): String =
    if (mime == PaperAttachmentMimes.PDF) "PDF" else strings.paperAttachmentPhoto

internal fun paperAttachmentKindIcon(mime: String): String =
    if (mime == PaperAttachmentMimes.PDF) "file" else "image"

/** "1 file" / "2 files" (or its translation) for the detail chip and badge. */
internal fun paperAttachmentsCountLabel(count: Int, strings: Strings): String =
    if (count == 1) {
        strings.paperAttachmentsCountOne
    } else {
        strings.paperAttachmentsCountMany.replace("{count}", count.toString())
    }

// --- Renewal flow, per-cycle files and history ---------------------------

/** Whether finishing a renewal keeps the current number or replaces it. */
internal enum class PaperRenewalNumberMode { KEEP, CHANGE }

/** Why the two-step renewal sheet cannot advance or finish yet. */
internal enum class PaperRenewalIssue {
    INVALID_DATE,
    EXPIRY_NOT_ADVANCED,
    NUMBER_REQUIRED,
    FILES_REQUIRED,
    TOO_MANY_FILES,
}

/** State of the two-step renewal sheet (step 1 expiry, step 2 number/files/summary). */
internal data class PaperRenewalDraft(
    val step: Int = 1,
    val expiry: String = "",
    val numberMode: PaperRenewalNumberMode = PaperRenewalNumberMode.KEEP,
    val newNumber: String = "",
    val filesSource: PaperRenewalFilesSource = PaperRenewalFilesSource.USE_CURRENT,
    val pickedFiles: List<PaperPendingAttachment> = emptyList(),
    val nextKey: Int = 0,
    val oldFilesAction: PaperOldCycleFilesAction = PaperOldCycleFilesAction.KEEP,
)

/**
 * Default expiry suggested when the renewal sheet opens: one year after the
 * later of the current expiry and today, so it always passes the API rule that
 * the new expiry must advance. Falls back to empty when unreadable.
 */
internal fun paperRenewalDefaultExpiry(currentExpiresOn: String?, today: String): String {
    val todayDate = runCatching { LocalDate.parse(today) }.getOrNull() ?: return ""
    val current = currentExpiresOn?.let { runCatching { LocalDate.parse(it) }.getOrNull() }
    val base = if (current != null && current.isAfter(todayDate)) current else todayDate
    return base.plusYears(1).toString()
}

/** Validates the new expiry: a real `YYYY-MM-DD` day later than the current
 * expiry (the API's `expiry_not_advanced` rule), so the sheet can explain it
 * before calling the server.
 */
internal fun paperRenewalExpiryIssue(expiry: String, currentExpiresOn: String?): PaperRenewalIssue? {
    val value = expiry.trim()
    if (!isPaperDateOrBlank(value) || value.isEmpty()) return PaperRenewalIssue.INVALID_DATE
    if (currentExpiresOn != null && value <= currentExpiresOn) {
        return PaperRenewalIssue.EXPIRY_NOT_ADVANCED
    }
    return null
}

/** Changing the number requires a non-empty normalized value; keeping never does. */
internal fun paperRenewalNumberIssue(
    mode: PaperRenewalNumberMode,
    newNumber: String,
): PaperRenewalIssue? {
    if (mode == PaperRenewalNumberMode.CHANGE && normalizeDocumentNumberInput(newNumber) == null) {
        return PaperRenewalIssue.NUMBER_REQUIRED
    }
    return null
}

/** Number of files a document will hold after the renewal with these choices. */
internal fun paperRenewalTotalAfter(
    totalExisting: Int,
    currentCycleCount: Int,
    filesSource: PaperRenewalFilesSource,
    newFileCount: Int,
    oldFilesAction: PaperOldCycleFilesAction,
): Int {
    val total = totalExisting.coerceAtLeast(0)
    val current = currentCycleCount.coerceIn(0, total)
    val history = total - current
    val added = newFileCount.coerceAtLeast(0)
    return when (filesSource) {
        PaperRenewalFilesSource.USE_CURRENT -> when (oldFilesAction) {
            PaperOldCycleFilesAction.KEEP -> history + current * 2 + added
            PaperOldCycleFilesAction.DELETE -> history + current + added
        }
        PaperRenewalFilesSource.NEW_FILES -> when (oldFilesAction) {
            PaperOldCycleFilesAction.KEEP -> total + added
            PaperOldCycleFilesAction.DELETE -> history + added
        }
    }
}

/** Remaining slots for new photos/files when the user adds files in the renewal. */
internal fun paperRenewalFileSlots(
    totalExisting: Int,
    currentCycleCount: Int,
    oldFilesAction: PaperOldCycleFilesAction,
): Int {
    val total = totalExisting.coerceAtLeast(0)
    val current = currentCycleCount.coerceIn(0, total)
    val base = when (oldFilesAction) {
        PaperOldCycleFilesAction.KEEP -> total
        PaperOldCycleFilesAction.DELETE -> total - current
    }
    return (PAPER_MAX_ATTACHMENTS_PER_DOCUMENT - base).coerceAtLeast(0)
}

/** File selection rule: new files must be chosen and the 20-file document limit kept. */
internal fun paperRenewalFilesIssue(
    filesSource: PaperRenewalFilesSource,
    newFileCount: Int,
    totalExisting: Int,
    currentCycleCount: Int,
    oldFilesAction: PaperOldCycleFilesAction,
): PaperRenewalIssue? {
    if (filesSource == PaperRenewalFilesSource.NEW_FILES && newFileCount <= 0) {
        return PaperRenewalIssue.FILES_REQUIRED
    }
    val totalAfter = paperRenewalTotalAfter(
        totalExisting = totalExisting,
        currentCycleCount = currentCycleCount,
        filesSource = filesSource,
        newFileCount = newFileCount,
        oldFilesAction = oldFilesAction,
    )
    if (totalAfter > PAPER_MAX_ATTACHMENTS_PER_DOCUMENT) {
        return PaperRenewalIssue.TOO_MANY_FILES
    }
    return null
}

/** Replacement number sent on finish; `null` keeps the current one. */
internal fun paperRenewalFinishNumber(
    mode: PaperRenewalNumberMode,
    newNumber: String,
): String? = when (mode) {
    PaperRenewalNumberMode.KEEP -> null
    PaperRenewalNumberMode.CHANGE -> normalizeDocumentNumberInput(newNumber)
}

internal fun paperRenewalIssueLabel(issue: PaperRenewalIssue, strings: Strings): String = when (issue) {
    PaperRenewalIssue.INVALID_DATE -> strings.paperRenewalErrorDate
    PaperRenewalIssue.EXPIRY_NOT_ADVANCED -> strings.paperErrorExpiryNotAdvanced
    PaperRenewalIssue.NUMBER_REQUIRED -> strings.paperRenewalErrorNumber
    PaperRenewalIssue.FILES_REQUIRED -> strings.paperRenewalErrorFiles
    PaperRenewalIssue.TOO_MANY_FILES -> strings.paperAttachmentTooMany
}

/** Maps an API renewal cycle to the local cycle record saved with the files. */
internal fun paperRenewalCycleRecord(cycle: DocumentRenewalCycleDto): PaperRenewalCycleRecord =
    PaperRenewalCycleRecord(
        id = cycle.id,
        documentId = cycle.documentId,
        expiresBefore = cycle.expiresBefore,
        expiresAfter = cycle.expiresAfter,
        startedOn = cycle.startedOn,
        finishedOn = cycle.finishedOn,
        numberLast4 = cycle.numberLast4,
    )

/** Upserts a cycle at the front (newest first) without duplicating its id. */
internal fun paperUpsertCycle(
    cycles: List<PaperRenewalCycleRecord>,
    cycle: PaperRenewalCycleRecord,
): List<PaperRenewalCycleRecord> =
    listOf(cycle) + cycles.filterNot { it.id == cycle.id }

/** Card title: the cycle's expiry year, or the generic fallback when unknown. */
internal fun paperCycleTitle(cycle: PaperRenewalCycleRecord, strings: Strings): String {
    val year = cycle.expiresBefore?.take(4)?.takeIf { it.length == 4 }
        ?: cycle.startedOn.take(4).takeIf { it.length == 4 }
    return if (year != null) {
        strings.paperHistoryCycle.replace("{year}", year)
    } else {
        strings.paperHistoryCycleFallback
    }
}

/** Masked number of a cycle (`•••• 1234`) or the localized "No number". */
internal fun paperCycleNumberLabel(numberLast4: String?, strings: Strings): String =
    maskedDocumentNumber(numberLast4) ?: strings.documentNumberEmpty

/** Closed cycles show the renewed state; an open one stays in progress. */
internal fun paperCycleStateLabel(cycle: PaperRenewalCycleRecord, strings: Strings): String =
    if (cycle.finishedOn.isNullOrBlank()) strings.paperInProgress else strings.paperRenewed

/** Current-cycle files (`cycleId = null`) versus files grouped by closed cycle id. */
internal data class PaperAttachmentCycleGroups(
    val current: List<PaperAttachment>,
    val byCycle: Map<String, List<PaperAttachment>>,
)

internal fun groupPaperAttachmentsByCycle(
    attachments: List<PaperAttachment>,
): PaperAttachmentCycleGroups {
    val ordered = attachments.sortedWith(compareBy({ it.createdAt }, { it.attachmentId }))
    val current = ordered.filter { it.cycleId == null }
    val byCycle = ordered.filter { it.cycleId != null }.groupBy { it.cycleId!! }
    return PaperAttachmentCycleGroups(current = current, byCycle = byCycle)
}
