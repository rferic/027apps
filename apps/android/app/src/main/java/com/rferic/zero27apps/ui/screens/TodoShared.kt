package com.rferic.zero27apps.ui.screens

import androidx.compose.ui.unit.Dp
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.geometry.Offset
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.TextRange
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.TextFieldValue
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.rferic.zero27apps.data.TodoGroupDto
import com.rferic.zero27apps.data.TodoTaskDto
import com.rferic.zero27apps.ui.i18n.LocalStrings
import com.rferic.zero27apps.ui.i18n.Strings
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
 * tag and the little inline action. They live together so the group, task,
 * request and power panes stay the same shape.
 *
 * The measurements are OweNo's (`Chip`, the tab row and its inline
 * `TextButton`): a 10 dp radius, the accent at 12 % when selected, a 44 dp
 * touch target and 13 sp text. A pill that is 26 dp tall with a solid accent
 * fill read as a different product next to OweNo's filters.
 */

@Composable
fun TodoPill(label: String, selected: Boolean, onClick: () -> Unit) {
    val palette = LocalPalette.current
    Box(
        Modifier
            .clickable(onClick = onClick)
            .background(
                if (selected) palette.accent.copy(alpha = 0.12f) else palette.muted,
                RoundedCornerShape(10.dp),
            )
            .border(
                1.dp,
                if (selected) palette.accent else palette.border,
                RoundedCornerShape(10.dp),
            )
            .heightIn(min = 44.dp)
            .padding(horizontal = 12.dp, vertical = 10.dp),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            label,
            color = if (selected) palette.accent else palette.mutedForeground,
            fontSize = 13.sp,
            fontWeight = FontWeight.Medium,
        )
    }
}

@Composable
fun TodoTag(text: String, color: Color) {
    Text(text, color = color, fontSize = 11.sp)
}

/**
 * The only filter the lists keep: done tasks hidden or shown at the bottom. It
 * is a switch because it names a state, not a tab: there is nothing to count and
 * nothing to tab between.
 */
@Composable
fun TodoShowDoneToggle(showDone: Boolean, onToggle: () -> Unit) {
    val palette = LocalPalette.current
    val strings = LocalStrings.current
    Row(
        Modifier
            .fillMaxWidth()
            .heightIn(min = 44.dp)
            .padding(horizontal = 20.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(
            strings.todoShowDone,
            color = palette.mutedForeground,
            fontSize = 13.sp,
            modifier = Modifier.weight(1f),
        )
        Switch(checked = showDone, onCheckedChange = { onToggle() })
    }
}

/** An inline action: OweNo's 12 dp-radius `TextButton`, not a boxed outline. */
@Composable
fun TodoAction(label: String, destructive: Boolean = false, onClick: () -> Unit) {
    val palette = LocalPalette.current
    TextButton(
        onClick = onClick,
        shape = RoundedCornerShape(12.dp),
        contentPadding = PaddingValues(horizontal = 12.dp, vertical = 4.dp),
        modifier = Modifier.heightIn(min = 40.dp),
    ) {
        Text(
            label,
            color = if (destructive) palette.destructive else palette.accent,
            fontSize = 12.sp,
            fontWeight = FontWeight.SemiBold,
        )
    }
}

/** A row of actions under a card, wrapping to a second line when they do not fit. */
@Composable
fun TodoActionRow(vararg actions: Pair<String, () -> Unit>) {
    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        actions.forEach { (label, action) -> TodoAction(label, onClick = action) }
    }
}

@Composable
fun TodoSectionLabel(text: String) {
    val palette = LocalPalette.current
    Text(
        text,
        color = palette.mutedForeground,
        fontSize = 11.sp,
        modifier = Modifier.fillMaxWidth().padding(top = 6.dp),
    )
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

/**
 * The cards' one toggle «Mostrar finalizadas»: off hides the done ones; on puts
 * them at the bottom, keeping the server's order inside each part. The group
 * list and «Mis tareas» share the rule, so both read the same.
 */
internal fun visibleTasks(
    tasks: List<TodoTaskDto>,
    showDone: Boolean,
    keepDone: Set<String> = emptySet(),
): List<TodoTaskDto> {
    // A card completed a moment ago stays where it was until its green has been
    // seen; the caller then drops its id and the row leaves with its animation.
    // The list never reorders itself under a finger: a task that becomes done
    // keeps its place (green) until the next read, instead of jumping down.
    if (!showDone) return tasks.filter { !it.done || it.id in keepDone }
    return tasks
}

/** The same list with one task's state flipped: the optimistic half of a toggle. */
internal fun withDone(tasks: List<TodoTaskDto>, id: String, done: Boolean): List<TodoTaskDto> =
    tasks.map { if (it.id == id) it.copy(state = if (done) "done" else "pending") else it }

/** The one contextual action a card offers on its right edge. */
internal enum class TodoPrimaryAction { NONE, CLAIM, REQUEST }

/**
 * What a compact card offers, from the task and the caller only. The server owns
 * the rules (only the holder completes or undoes, only a free or held-by-me
 * pending task is deleted); the card mirrors them so a tap is never sent to fail.
 */
internal data class TodoTaskAffordances(
    /** The left edge completes (pending) or undoes (done); only the holder. */
    val stateEnabled: Boolean,
    /** The right edge: take a free task, ask for somebody else's, nothing when it is mine. */
    val primary: TodoPrimaryAction,
    /** Swipe right marks it done: pending and mine (or asked before undoing). */
    val swipeDone: Boolean,
    /** Swipe left deletes: pending and either free or mine; a done task is history. */
    val swipeDelete: Boolean,
)

internal fun todoAffordances(task: TodoTaskDto, userId: String?): TodoTaskAffordances {
    val mine = userId != null && task.assigneeId == userId
    val pending = !task.done
    return TodoTaskAffordances(
        stateEnabled = mine,
        primary = when {
            !pending -> TodoPrimaryAction.NONE
            task.free -> TodoPrimaryAction.CLAIM
            mine -> TodoPrimaryAction.NONE
            else -> TodoPrimaryAction.REQUEST
        },
        swipeDone = pending && mine,
        swipeDelete = if (pending) task.free || mine else mine,
    )
}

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

/**
 * The end date of a recurrence (1.9.0) as the detail shows it, in the profile's
 * language; null when the task has no end date.
 */
internal fun todoRepeatUntilLabel(date: String?, locale: Locale): String? {
    val day = date?.trim()?.takeIf { it.isNotBlank() } ?: return null
    return todoDateLabel(day, null, locale)
}

/**
 * What the module last showed, kept across visits: entering NotNow paints the
 * known groups at once and refreshes them behind, instead of a spinner every
 * time. In memory only; a cold start has nothing to show and waits.
 */
internal object TodoSnapshot {
    var groups: List<com.rferic.zero27apps.data.TodoGroupDto> = emptyList()
}

/** The power period in the reader's language, never the API's token. */
internal fun powerPeriodName(period: String?, strings: Strings): String? = when (period) {
    "weekly" -> strings.todoWeekly
    "monthly" -> strings.todoMonthly
    "yearly" -> strings.todoYearly
    "infinite" -> strings.todoInfinite
    else -> null
}

/** One sheet action, full width: filled for the primary, outlined for the rest. */
@Composable
internal fun TodoSheetButton(
    label: String,
    icon: ImageVector? = null,
    outlined: Boolean = false,
    destructive: Boolean = false,
    onClick: () -> Unit,
) {
    val palette = LocalPalette.current
    val content: @Composable RowScope.() -> Unit = {
        if (icon != null) {
            Icon(
                icon,
                contentDescription = null,
                tint = if (outlined) {
                    if (destructive) palette.destructive else palette.foreground
                } else {
                    palette.accentForeground
                },
                modifier = Modifier.size(18.dp),
            )
            Spacer(Modifier.width(8.dp))
        }
        Text(label, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
    }
    if (outlined) {
        OutlinedButton(
            onClick = onClick,
            modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp),
            shape = RoundedCornerShape(14.dp),
            border = BorderStroke(1.dp, if (destructive) palette.destructive else palette.border),
            colors = ButtonDefaults.outlinedButtonColors(
                contentColor = if (destructive) palette.destructive else palette.foreground,
            ),
            content = content,
        )
    } else {
        Button(
            onClick = onClick,
            modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp),
            shape = RoundedCornerShape(14.dp),
            colors = ButtonDefaults.buttonColors(
                containerColor = palette.accent,
                contentColor = palette.accentForeground,
            ),
            content = content,
        )
    }
}

/** The same list with one item moved; out-of-range positions change nothing. */
internal fun <T> moved(items: List<T>, from: Int, to: Int): List<T> {
    if (from == to || from !in items.indices || to !in items.indices) return items
    val copy = items.toMutableList()
    copy.add(to, copy.removeAt(from))
    return copy
}

/**
 * The group's completion as a ring: the done share of its tasks in the module's
 * colour, the percentage in the middle. Nothing to say when it has no tasks.
 */
@Composable
fun TodoProgressRing(done: Int, total: Int, size: Dp = 34.dp) {
    if (total <= 0) return
    val palette = LocalPalette.current
    val share = (done.toFloat() / total).coerceIn(0f, 1f)
    Box(Modifier.size(size), contentAlignment = Alignment.Center) {
        Canvas(Modifier.size(size)) {
            val stroke = 3.dp.toPx()
            val inset = stroke / 2
            drawArc(
                color = palette.muted,
                startAngle = -90f,
                sweepAngle = 360f,
                useCenter = false,
                style = Stroke(width = stroke),
                topLeft = Offset(inset, inset),
                size = Size(this.size.width - stroke, this.size.height - stroke),
            )
            if (share > 0f) {
                drawArc(
                    color = palette.accent,
                    startAngle = -90f,
                    sweepAngle = 360f * share,
                    useCenter = false,
                    style = Stroke(width = stroke, cap = StrokeCap.Round),
                    topLeft = Offset(inset, inset),
                    size = Size(this.size.width - stroke, this.size.height - stroke),
                )
            }
        }
        Text(
            "${(share * 100).toInt()}%",
            color = palette.foreground,
            fontSize = 9.sp,
            fontWeight = FontWeight.SemiBold,
        )
    }
}
