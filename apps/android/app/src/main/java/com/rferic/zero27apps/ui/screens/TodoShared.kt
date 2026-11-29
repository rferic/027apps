package com.rferic.zero27apps.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextRange
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.TextFieldValue
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.rferic.zero27apps.data.TodoCategoryDto
import com.rferic.zero27apps.data.TodoGroupDto
import com.rferic.zero27apps.data.TodoTaskDto
import com.rferic.zero27apps.ui.theme.LocalPalette
import kotlinx.coroutines.CancellationException
import java.time.Instant
import java.time.LocalDate
import java.time.LocalTime
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale

/**
 * The small pieces NotNow repeats on every screen: a selectable pill, a quiet
 * tag and the little outlined action. They live together so the group, task,
 * request and power panes stay the same shape.
 */

@Composable
fun TodoPill(label: String, selected: Boolean, onClick: () -> Unit) {
    val palette = LocalPalette.current
    Box(
        Modifier
            .background(if (selected) palette.accent else palette.surface, RoundedCornerShape(999.dp))
            .border(1.dp, palette.border, RoundedCornerShape(999.dp))
            .clickable(onClick = onClick)
            .padding(horizontal = 10.dp, vertical = 5.dp),
    ) {
        Text(
            label,
            color = if (selected) palette.accentForeground else palette.mutedForeground,
            fontSize = 11.5.sp,
            fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Normal,
        )
    }
}

@Composable
fun TodoTag(text: String, color: Color) {
    Text(text, color = color, fontSize = 10.5.sp)
}

@Composable
fun TodoAction(label: String, onClick: () -> Unit) {
    val palette = LocalPalette.current
    Box(
        Modifier
            .background(palette.surface, RoundedCornerShape(9.dp))
            .border(1.dp, palette.border, RoundedCornerShape(9.dp))
            .clickable(onClick = onClick)
            .padding(horizontal = 9.dp, vertical = 5.dp),
    ) { Text(label, color = palette.accent, fontSize = 11.5.sp, fontWeight = FontWeight.Medium) }
}

/** A row of actions under a card, wrapping to a second line when they do not fit. */
@Composable
fun TodoActionRow(vararg actions: Pair<String, () -> Unit>) {
    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        actions.forEach { (label, action) -> TodoAction(label, action) }
    }
}

@Composable
fun TodoSectionLabel(text: String) {
    val palette = LocalPalette.current
    Text(
        text,
        color = palette.mutedForeground,
        fontSize = 11.sp,
        fontWeight = FontWeight.Medium,
        modifier = Modifier.fillMaxWidth().padding(top = 6.dp),
    )
}

/** Inserts `emoji` where the cursor is (or replaces the selection), nothing else. */
fun insertAtSelection(current: TextFieldValue, emoji: String): TextFieldValue {
    val text = current.text
    val start = current.selection.start.coerceIn(0, text.length)
    val end = current.selection.end.coerceIn(0, text.length)
    val next = text.replaceRange(start, end, emoji)
    return TextFieldValue(next, TextRange(start + emoji.length))
}

/**
 * The group a launch (a push tap, a widget shortcut, a start action) names.
 *
 * `loadGroups()` is async, so on a cold start the launch effect runs while
 * `groups` is still empty: looking the id up only in that list found nothing
 * and the id was consumed, which is why the deep link never opened a group.
 * The list is a cache; the API answers for an id it does not hold yet.
 */
internal suspend fun resolveLaunchGroup(
    id: String,
    known: () -> TodoGroupDto?,
    fetch: suspend (String) -> TodoGroupDto?,
): TodoGroupDto? {
    known()?.let { return it }
    return try {
        fetch(id)
    } catch (cancelled: CancellationException) {
        throw cancelled
    } catch (_: Throwable) {
        // A deleted group or a lost network: the screen opens its list instead.
        null
    }
}

/** The tasks one tab shows: onlyDone splits the loaded list, the filters are the API's. */
internal fun visibleTasks(tasks: List<TodoTaskDto>, onlyDone: Boolean): List<TodoTaskDto> =
    tasks.filter { if (onlyDone) it.done else !it.done }

/** A category chip: emoji and name, as the mockup draws it. */
internal fun categoryLabel(category: TodoCategoryDto): String = "${category.emoji} ${category.name}"

/** Tapping the category already selected clears the filter; any other chip selects its own. */
internal fun nextCategory(current: String?, tapped: String?): String? =
    if (current != null && current == tapped) null else tapped

/**
 * The owner's picker only asks the server once the name fragment is worth it:
 * anything shorter than two characters is refused there, so the app waits for
 * the second one instead of sending a request that can only fail.
 */
internal fun shouldSearchCandidates(query: String): Boolean = query.trim().length >= 2

/**
 * Planning and due dates (spec 2026-11-29 §2): a local `HH:MM`, the instant a
 * date names in the group's timezone, and the label a card shows. Pure, so the
 * colour of a card and the order of its tags are tested without Compose.
 */
internal fun todoTime(value: String?): LocalTime? {
    val text = value?.trim().orEmpty()
    if (!Regex("^([01]\\d|2[0-3]):[0-5]\\d$").matches(text)) return null
    return runCatching { LocalTime.parse(text) }.getOrNull()
}

/**
 * The instant a task is due. A day without a time is due when it ends (the next
 * local midnight), which is the server's rule too; a planned day starts at its
 * first minute, and that is the caller's choice of [endOfDay].
 */
internal fun todoInstant(date: String?, time: String?, zone: ZoneId, endOfDay: Boolean): Instant? {
    val day = date?.trim()?.takeIf { it.isNotBlank() }
        ?.let { runCatching { LocalDate.parse(it) }.getOrNull() }
        ?: return null
    val at = todoTime(time)
    return when {
        at != null -> day.atTime(at).atZone(zone).toInstant()
        endOfDay -> day.plusDays(1).atStartOfDay(zone).toInstant()
        else -> day.atStartOfDay(zone).toInstant()
    }
}

/** Red from the deadline instant on, not from the whole day. */
internal fun isTodoOverdue(
    date: String?,
    time: String?,
    zone: ZoneId,
    now: Instant = Instant.now(),
): Boolean {
    val instant = todoInstant(date, time, zone, endOfDay = true) ?: return false
    return !now.isBefore(instant)
}

/** "3 dic" or "3 dic, 18:00", in the profile's language. */
internal fun todoDateLabel(date: String, time: String?, locale: Locale): String {
    val day = runCatching { LocalDate.parse(date) }.getOrNull() ?: return date
    val text = DateTimeFormatter.ofPattern("d MMM", locale).format(day)
    val at = time?.trim()
    return if (at.isNullOrBlank()) text else "$text, $at"
}


