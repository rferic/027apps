package com.rferic.zero27apps.ui.screens

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.rferic.zero27apps.ui.components.SelectableText
import com.rferic.zero27apps.ui.i18n.LocalStrings
import com.rferic.zero27apps.ui.i18n.Strings
import com.rferic.zero27apps.ui.papers.PaperAttachmentBadge
import com.rferic.zero27apps.ui.papers.PaperCategoryChip
import com.rferic.zero27apps.ui.theme.LocalPalette
import java.text.Normalizer
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.temporal.ChronoUnit
import java.util.Locale

/**
 * Expiry as a read-time projection (spec 2026-12-14 §6): `days_left`, the
 * visual 60/30/7 bands, the due-soon block, the list order and filters. The
 * label is never stored or written by a job, and nothing here names events or
 * promises reminders.
 */
internal val EXPIRY_BANDS_DAYS: List<Int> = listOf(60, 30, 7)
internal const val DUE_SOON_WINDOW_DAYS = 60

internal enum class ExpiryStatus { NONE, EXPIRED, DUE_7, DUE_30, DUE_60, OK }

internal data class ExpiryProjection(
    val expiresOn: String?,
    val daysLeft: Int?,
    val status: ExpiryStatus,
    val bandDays: Int?,
)

internal fun daysLeft(expiresOn: String?, today: String): Int? {
    if (expiresOn == null) return null
    val todayDate = LocalDate.parse(today)
    val expiryDate = LocalDate.parse(expiresOn)
    return ChronoUnit.DAYS.between(todayDate, expiryDate).toInt()
}

internal fun expiryStatus(days: Int?): ExpiryStatus = when {
    days == null -> ExpiryStatus.NONE
    days < 0 -> ExpiryStatus.EXPIRED
    days <= 7 -> ExpiryStatus.DUE_7
    days <= 30 -> ExpiryStatus.DUE_30
    days <= 60 -> ExpiryStatus.DUE_60
    else -> ExpiryStatus.OK
}

internal fun expiryBandDays(days: Int?): Int? = when {
    days == null -> null
    days in 0..7 -> 7
    days in 8..30 -> 30
    days in 31..60 -> 60
    else -> null
}

internal fun projectExpiry(expiresOn: String?, today: String): ExpiryProjection {
    val days = daysLeft(expiresOn, today)
    return ExpiryProjection(
        expiresOn = expiresOn,
        daysLeft = days,
        status = expiryStatus(days),
        bandDays = expiryBandDays(days),
    )
}

internal fun projectExpiryAt(expiresOn: String?, now: Instant, zone: ZoneId): ExpiryProjection =
    projectExpiry(expiresOn, LocalDate.ofInstant(now, zone).toString())

internal fun isDueSoon(
    projection: ExpiryProjection,
    windowDays: Int = DUE_SOON_WINDOW_DAYS,
): Boolean {
    val days = projection.daysLeft ?: return false
    return days in 0..windowDays
}

/**
 * The alerts switch is shown only with an expiry date, a non-archived document
 * and the Core event port available; otherwise it is neither painted nor named.
 */
internal fun canOfferAlertsSwitch(
    expiresOn: String?,
    archived: Boolean,
    eventLinkAvailable: Boolean,
): Boolean = eventLinkAvailable && !expiresOn.isNullOrEmpty() && !archived

internal fun expiryLabel(projection: ExpiryProjection, strings: Strings): String =
    when (projection.status) {
        ExpiryStatus.NONE -> strings.documentExpiryNoDate
        ExpiryStatus.OK -> strings.documentExpiryUpToDate
        ExpiryStatus.EXPIRED -> {
            val days = kotlin.math.abs(projection.daysLeft ?: 0)
            if (days == 1) strings.documentExpiryExpiredOneDayAgo
            else strings.documentExpiryExpiredDaysAgo.replace("{days}", days.toString())
        }
        ExpiryStatus.DUE_7, ExpiryStatus.DUE_30, ExpiryStatus.DUE_60 -> {
            val days = projection.daysLeft ?: 0
            when (days) {
                0 -> strings.documentExpiryToday
                1 -> strings.documentExpiryInOneDay
                else -> strings.documentExpiryInDays.replace("{days}", days.toString())
            }
        }
    }

internal fun bandLabel(projection: ExpiryProjection, strings: Strings): String? =
    projection.bandDays?.let {
        strings.documentExpiryBand.replace("{days}", it.toString())
    }

internal data class DocumentExpiryRow(
    val id: String,
    val categoryKey: String,
    val title: String? = null,
    val subject: String? = null,
    val expiresOn: String? = null,
    val state: String? = null,
    val archived: Boolean = false,
)

internal data class DueSoonRow(
    val document: DocumentExpiryRow,
    val expiry: ExpiryProjection,
)

internal fun dueSoonDocuments(
    documents: List<DocumentExpiryRow>,
    today: String,
    windowDays: Int = DUE_SOON_WINDOW_DAYS,
): List<DueSoonRow> {
    val rows = documents.withIndex().mapNotNull { (index, document) ->
        if (document.archived) return@mapNotNull null
        val expiry = projectExpiry(document.expiresOn, today)
        val days = expiry.daysLeft
        if (days == null || days < 0 || days > windowDays) return@mapNotNull null
        IndexedValue(index, DueSoonRow(document, expiry))
    }
    return rows
        .sortedWith(compareBy({ it.value.expiry.daysLeft ?: 0 }, { it.index }))
        .map { it.value }
}

internal data class DocumentCategoryOption(
    val key: String,
    val groupKey: String,
    val label: String,
    val sortOrder: Int,
    val color: String = "",
    val icon: String = "",
)

internal data class DocumentGroupOption(
    val key: String,
    val sortOrder: Int,
    val color: String = "",
    val icon: String = "",
    val label: String = "",
)

internal enum class DocumentSort { EXPIRY, CATEGORY }

internal data class DocumentListQuery(
    val q: String? = null,
    val categoryKey: String? = null,
    val groupKey: String? = null,
    val groupCategories: List<String>? = null,
    val state: String? = null,
    val expiryStatus: ExpiryStatus? = null,
    val sort: DocumentSort = DocumentSort.EXPIRY,
    val includeArchived: Boolean = false,
)

internal data class ProjectedDocumentRow(
    val document: DocumentExpiryRow,
    val expiry: ExpiryProjection,
    val category: DocumentCategoryOption?,
    val group: DocumentGroupOption?,
)

private fun searchKey(value: String?): String {
    val decomposed = Normalizer.normalize(value ?: "", Normalizer.Form.NFD)
    return decomposed.replace(Regex("\\p{M}+"), "").lowercase(Locale.ROOT).trim()
}

private fun expiryOrder(left: ProjectedDocumentRow, right: ProjectedDocumentRow): Int {
    val a = left.document.expiresOn
    val b = right.document.expiresOn
    return when {
        a == b -> left.document.id.compareTo(right.document.id)
        a == null -> 1
        b == null -> -1
        else -> a.compareTo(b)
    }
}

internal fun listDocuments(
    rows: List<DocumentExpiryRow>,
    query: DocumentListQuery,
    today: String,
    categories: List<DocumentCategoryOption>,
    groups: List<DocumentGroupOption>,
): List<ProjectedDocumentRow> {
    val categoryByKey = categories.associateBy { it.key }
    val groupByKey = groups.associateBy { it.key }
    val groupCategories: Set<String>? = when {
        query.groupKey != null ->
            categories.filter { it.groupKey == query.groupKey }.map { it.key }.toSet()
        query.groupCategories != null -> query.groupCategories.toSet()
        else -> null
    }
    val needle = searchKey(query.q)
    val filtered = rows.mapNotNull { row ->
        if (!query.includeArchived && row.archived) return@mapNotNull null
        val category = categoryByKey[row.categoryKey] ?: return@mapNotNull null
        if (query.categoryKey != null && category.key != query.categoryKey) return@mapNotNull null
        if (groupCategories != null && category.key !in groupCategories) return@mapNotNull null
        if (query.state != null && row.state != query.state) return@mapNotNull null
        val expiry = projectExpiry(row.expiresOn, today)
        if (query.expiryStatus != null && expiry.status != query.expiryStatus) return@mapNotNull null
        if (needle.isNotEmpty()) {
            // Same fields the API searches: title, subject and category label.
            val haystack = listOf(row.title, row.subject, category.label)
                .joinToString("\n") { searchKey(it) }
            if (!haystack.contains(needle)) return@mapNotNull null
        }
        ProjectedDocumentRow(
            document = row,
            expiry = expiry,
            category = category,
            group = groupByKey[category.groupKey],
        )
    }
    return if (query.sort == DocumentSort.CATEGORY) {
        filtered.sortedWith(
            Comparator { left, right ->
                val byGroup = (left.group?.sortOrder ?: Int.MAX_VALUE)
                    .compareTo(right.group?.sortOrder ?: Int.MAX_VALUE)
                if (byGroup != 0) return@Comparator byGroup
                val byCategory = (left.category?.sortOrder ?: Int.MAX_VALUE)
                    .compareTo(right.category?.sortOrder ?: Int.MAX_VALUE)
                if (byCategory != 0) return@Comparator byCategory
                expiryOrder(left, right)
            },
        )
    } else {
        filtered.sortedWith(Comparator { left, right -> expiryOrder(left, right) })
    }
}

internal data class DueSoonItem(
    val id: String,
    val categoryLabel: String,
    val title: String? = null,
    val subject: String? = null,
    val projection: ExpiryProjection,
    val categoryColor: String = "",
    val categoryIcon: String = "",
)

/** Expiry label plus its visual band: never persisted, no alerts mentioned. */
@Composable
internal fun DocumentExpiryBadge(
    projection: ExpiryProjection,
    modifier: Modifier = Modifier,
) {
    val strings = LocalStrings.current
    val palette = LocalPalette.current
    Row(
        modifier = modifier,
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        Text(
            text = expiryLabel(projection, strings),
            fontSize = 12.sp,
            fontWeight = FontWeight.SemiBold,
            color = palette.foreground,
        )
        bandLabel(projection, strings)?.let { band ->
            Text(
                text = band,
                fontSize = 12.sp,
                fontWeight = FontWeight.Medium,
                color = palette.mutedForeground,
            )
        }
    }
}

/**
 * The due-soon block: upcoming documents and their expiry, nothing else. Each
 * row opens its document.
 */
@Composable
internal fun DocumentDueSoonBlock(
    items: List<DueSoonItem>,
    onOpen: (String) -> Unit,
    modifier: Modifier = Modifier,
) {
    if (items.isEmpty()) return
    val strings = LocalStrings.current
    val palette = LocalPalette.current
    Column(modifier = modifier, verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text(
            text = strings.documentExpiringSoon,
            fontSize = 14.sp,
            fontWeight = FontWeight.Bold,
            color = palette.foreground,
        )
        items.forEach { item ->
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(10.dp))
                    .clickable { onOpen(item.id) }
                    .testTag("due-soon-row-${item.id}")
                    .padding(vertical = 4.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Column(modifier = Modifier.weight(1f)) {
                    PaperCategoryChip(
                        label = item.categoryLabel,
                        color = item.categoryColor,
                        icon = item.categoryIcon,
                    )
                    Text(
                        paperDocumentName(item.title, item.categoryLabel),
                        fontSize = 14.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = palette.foreground,
                    )
                    item.subject?.takeIf { it.isNotBlank() }?.let { subject ->
                        Text(subject, fontSize = 12.sp, color = palette.mutedForeground)
                    }
                }
                DocumentExpiryBadge(item.projection)
            }
        }
    }
}

/**
 * Detail facts: category with group, subject, expiry badge and the
 * due-soon line. The read-only alerts slot is only composed with an expiry
 * date, a non-archived document and an available event port.
 */
@Composable
internal fun DocumentDetailFacts(
    categoryLabel: String,
    groupLabel: String,
    projection: ExpiryProjection,
    title: String? = null,
    subject: String? = null,
    eventLinkAvailable: Boolean = false,
    archived: Boolean = false,
    alertsSummary: (@Composable () -> Unit)? = null,
    modifier: Modifier = Modifier,
    categoryColor: String = "",
    categoryIcon: String = "",
    groupColor: String = "",
    groupIcon: String = "",
    attachmentsCount: Int = 0,
) {
    val strings = LocalStrings.current
    val palette = LocalPalette.current
    val showAlerts = canOfferAlertsSwitch(projection.expiresOn, archived, eventLinkAvailable)
    Column(modifier = modifier, verticalArrangement = Arrangement.spacedBy(6.dp)) {
        PaperCategoryChip(
            label = categoryLabel,
            color = categoryColor,
            icon = categoryIcon,
        )
        PaperCategoryChip(
            label = groupLabel,
            color = groupColor,
            icon = groupIcon,
            group = true,
        )
        SelectableText(
            paperDocumentName(title, categoryLabel),
            fontSize = 20.sp,
            fontWeight = FontWeight.Bold,
            color = palette.foreground,
        )
        subject?.takeIf { it.isNotBlank() }?.let {
            SelectableText(it, fontSize = 14.sp, color = palette.mutedForeground)
        }
        DocumentExpiryBadge(projection)
        if (attachmentsCount > 0) {
            PaperAttachmentBadge(
                count = attachmentsCount,
                label = paperAttachmentsCountLabel(attachmentsCount, strings),
            )
        }
        if (isDueSoon(projection)) {
            SelectableText(
                text = "${strings.documentExpiringSoon} · ${expiryLabel(projection, strings)}",
                fontSize = 12.sp,
                color = palette.mutedForeground,
            )
        }
        if (showAlerts && alertsSummary != null) {
            alertsSummary()
        }
    }
}
