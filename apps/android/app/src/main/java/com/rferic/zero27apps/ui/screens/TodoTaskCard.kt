package com.rferic.zero27apps.ui.screens

import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.Send
import androidx.compose.material3.Icon
import androidx.compose.material3.SwipeToDismissBox
import androidx.compose.material3.SwipeToDismissBoxValue
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberSwipeToDismissBoxState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.scale
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.rferic.zero27apps.data.TodoTaskDto
import com.rferic.zero27apps.ui.components.AppAlertDialog
import com.rferic.zero27apps.ui.components.DialogConfirmButton
import com.rferic.zero27apps.ui.components.DialogDismissButton
import com.rferic.zero27apps.ui.i18n.LocalStrings
import com.rferic.zero27apps.ui.theme.LocalPalette
import kotlinx.coroutines.launch
import java.time.ZoneId
import java.util.Locale

/**
 * The compact post-it both lists paint (group and «Mis tareas»): one row, 16 dp
 * radius, 15 sp title and 11 sp meta. The two edges are the two things a thumb
 * reaches for — the state on the left, the contextual action on the right — and
 * the whole card is the drag surface:
 *
 * - swipe right marks it done, only when it is mine and pending;
 * - swipe left asks before deleting a pending task (the API refuses a done one);
 * - a done task is a muted green card with its title de-emphasised.
 */
@Composable
internal fun TodoTaskCard(
    task: TodoTaskDto,
    userId: String?,
    locale: Locale,
    zone: ZoneId,
    modifier: Modifier = Modifier,
    showGroup: Boolean = false,
    showHolder: Boolean = true,
    requested: Boolean = false,
    onOpen: () -> Unit,
    onState: (TodoTaskDto) -> Unit,
    onClaim: (TodoTaskDto) -> Unit,
    onRequest: (TodoTaskDto) -> Unit,
    onDelete: (TodoTaskDto) -> Unit,
) {
    val palette = LocalPalette.current
    val strings = LocalStrings.current
    val scope = rememberCoroutineScope()
    val affords = todoAffordances(task, userId)
    // 35 % of the width: a deliberate sideways pull, not a scroll that drifted.
    val dismiss = rememberSwipeToDismissBoxState(positionalThreshold = { it * 0.35f })
    var confirmingDelete by remember(task.id) { mutableStateOf(false) }
    val overdue = !task.done && isTodoOverdue(task.dueOn, task.dueTime, zone)
    val shape = RoundedCornerShape(16.dp)

    // The state answers the tap, not a refresh: the tint and the check change
    // in the same frame, and only then the list catches up.
    val cardColor by animateColorAsState(
        targetValue = if (task.done) palette.successSubtle else palette.surface,
        animationSpec = tween(durationMillis = 120),
        label = "card-state",
    )

    // A refresh (or the end of a completion) returns the card to rest; a state
    // change snaps instead of springing so the flip is never delayed by it.
    LaunchedEffect(task.id, task.state) { dismiss.snapTo(SwipeToDismissBoxValue.Settled) }

    SwipeToDismissBox(
        state = dismiss,
        modifier = modifier.clip(shape),
        enableDismissFromStartToEnd = affords.swipeDone,
        enableDismissFromEndToStart = affords.swipeDelete,
        gesturesEnabled = affords.swipeDone || affords.swipeDelete,
        onDismiss = { value ->
            when (value) {
                SwipeToDismissBoxValue.StartToEnd -> {
                    // Only the holder's swipe is enabled: this is "mark done".
                    // Snap back and flip in the same frame, never after a bounce.
                    scope.launch { dismiss.snapTo(SwipeToDismissBoxValue.Settled) }
                    onState(task)
                }
                SwipeToDismissBoxValue.EndToStart -> confirmingDelete = true
                SwipeToDismissBoxValue.Settled -> Unit
            }
        },
        backgroundContent = {
            SwipeReveal(
                direction = dismiss.dismissDirection,
                done = affords.swipeDone,
                delete = affords.swipeDelete,
            )
        },
    ) {
        Row(
            Modifier
                .fillMaxWidth()
                .height(IntrinsicSize.Min)
                .background(cardColor, shape)
                .border(1.dp, palette.border, shape)
                .clickable(onClick = onOpen),
        ) {
            StateButton(
                done = task.done,
                enabled = affords.stateEnabled,
                onClick = { onState(task) },
            )
            Column(
                Modifier
                    .weight(1f)
                    .padding(vertical = 10.dp),
                verticalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                if (showGroup && task.groupName.isNotBlank()) {
                    Text(
                        task.groupName,
                        color = palette.mutedForeground,
                        fontSize = 11.sp,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
                Text(
                    task.title,
                    color = if (task.done) palette.mutedForeground else palette.foreground,
                    fontSize = 15.sp,
                    fontWeight = FontWeight.SemiBold,
                    textDecoration = if (task.done) TextDecoration.LineThrough else null,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                )
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    if (task.power != null) TodoTag("⚡ ${task.power}", palette.accent)
                    task.plannedOn?.let { day ->
                        TodoTag(
                            "${strings.todoPlanLabel} ${todoDateLabel(day, task.plannedTime, locale)}",
                            palette.mutedForeground,
                        )
                    }
                    task.dueOn?.let { day ->
                        TodoTag(
                            "${strings.todoDueLabel} ${todoDateLabel(day, task.dueTime, locale)}",
                            if (overdue) palette.destructive else palette.mutedForeground,
                        )
                    }
                    if (showHolder && !task.done) {
                        TodoTag(
                            when {
                                task.free -> strings.todoFree
                                task.assigneeId == userId -> strings.todoMine
                                task.assigneeName.isNotBlank() ->
                                    strings.todoHeldBy.replace("{name}", task.assigneeName)
                                else -> strings.todoGroup
                            },
                            palette.mutedForeground,
                        )
                    }
                }
            }
            when (affords.primary) {
                TodoPrimaryAction.CLAIM -> ContextAction(
                    label = strings.todoTake,
                    onClick = { onClaim(task) },
                ) {
                    Icon(Icons.Filled.Add, contentDescription = null, tint = it)
                }
                TodoPrimaryAction.REQUEST -> if (requested) {
                    Text(
                        strings.todoRequested,
                        color = palette.mutedForeground,
                        fontSize = 10.sp,
                        fontWeight = FontWeight.SemiBold,
                        modifier = Modifier.padding(horizontal = 10.dp),
                    )
                } else {
                    ContextAction(
                        label = strings.todoAskForIt,
                        onClick = { onRequest(task) },
                    ) {
                        Icon(Icons.Filled.Send, contentDescription = null, tint = it)
                    }
                }
                TodoPrimaryAction.NONE -> Spacer(Modifier.width(6.dp))
            }
        }
    }

    if (confirmingDelete) {
        AppAlertDialog(
            onDismissRequest = {
                confirmingDelete = false
                scope.launch { dismiss.reset() }
            },
            title = { Text(strings.todoDeleteTaskConfirm) },
            text = { Text(task.title) },
            confirmButton = {
                DialogConfirmButton(
                    label = strings.todoDelete,
                    onClick = {
                        confirmingDelete = false
                        scope.launch { dismiss.reset() }
                        onDelete(task)
                    },
                    destructive = true,
                )
            },
            dismissButton = {
                DialogDismissButton(
                    label = strings.cancel,
                    onClick = {
                        confirmingDelete = false
                        scope.launch { dismiss.reset() }
                    },
                )
            },
        )
    }
}

/** The left edge, full height: empty circle while pending, check when done. */
@Composable
private fun StateButton(done: Boolean, enabled: Boolean, onClick: () -> Unit) {
    val palette = LocalPalette.current
    val strings = LocalStrings.current
    val label = if (done) strings.todoReopen else strings.todoComplete
    // A short pop on every change: the eye sees the answer on the spot.
    val pop = remember { Animatable(1f) }
    LaunchedEffect(done) {
        pop.snapTo(0.7f)
        pop.animateTo(1f, spring(dampingRatio = 0.45f, stiffness = 900f))
    }
    Box(
        Modifier
            .fillMaxHeight()
            .width(48.dp)
            .clickable(enabled = enabled, onClick = onClick)
            .semantics { if (enabled) contentDescription = label },
        contentAlignment = Alignment.Center,
    ) {
        if (done) {
            Box(
                Modifier.size(22.dp).scale(pop.value).background(palette.success, CircleShape),
                contentAlignment = Alignment.Center,
            ) {
                Icon(
                    Icons.Filled.Check,
                    contentDescription = null,
                    tint = palette.background,
                    modifier = Modifier.size(14.dp),
                )
            }
        } else {
            val ring = if (enabled) palette.accent else palette.mutedForeground.copy(alpha = 0.45f)
            Box(Modifier.size(22.dp).scale(pop.value).border(2.dp, ring, CircleShape))
        }
    }
}

/** The right edge, full height: take, ask, or nothing when it is already mine.
 *
 * The word is there on purpose: a lone plus on a free task read as "add", not
 * as "take it", and the owner had to ask what it was for.
 */
@Composable
private fun ContextAction(
    label: String,
    onClick: () -> Unit,
    icon: @Composable (Color) -> Unit,
) {
    val palette = LocalPalette.current
    Column(
        Modifier
            .fillMaxHeight()
            .width(66.dp)
            .clickable(onClick = onClick)
            .padding(vertical = 6.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center,
    ) {
        icon(palette.accent)
        Spacer(Modifier.height(2.dp))
        Text(
            label,
            color = palette.accent,
            fontSize = 9.sp,
            fontWeight = FontWeight.SemiBold,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
    }
}

/**
 * What a swipe uncovers: a success tint with a check on the right swipe, a
 * destructive tint with the bin on the left one. Only the enabled side paints.
 */
@Composable
private fun RowScope.SwipeReveal(
    direction: SwipeToDismissBoxValue,
    done: Boolean,
    delete: Boolean,
) {
    val palette = LocalPalette.current
    val strings = LocalStrings.current
    val visible = when (direction) {
        SwipeToDismissBoxValue.StartToEnd -> done
        SwipeToDismissBoxValue.EndToStart -> delete
        SwipeToDismissBoxValue.Settled -> false
    }
    if (!visible) return
    val toStart = direction == SwipeToDismissBoxValue.EndToStart
    val tint = if (toStart) palette.destructive else palette.success
    Box(
        Modifier
            .fillMaxSize()
            .background(
                if (toStart) palette.destructive.copy(alpha = 0.14f) else palette.successSubtle,
            )
            .padding(horizontal = 16.dp),
        contentAlignment = if (toStart) Alignment.CenterEnd else Alignment.CenterStart,
    ) {
        Row(
            horizontalArrangement = Arrangement.spacedBy(6.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            if (toStart) {
                Icon(Icons.Filled.Delete, contentDescription = null, tint = tint, modifier = Modifier.size(18.dp))
                Text(strings.todoDelete, color = tint, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
            } else {
                Icon(Icons.Filled.Check, contentDescription = null, tint = tint, modifier = Modifier.size(18.dp))
                Text(strings.todoMarkDone, color = tint, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
            }
        }
    }
}
