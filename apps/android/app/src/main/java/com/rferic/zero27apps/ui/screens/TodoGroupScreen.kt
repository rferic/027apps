package com.rferic.zero27apps.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.rferic.zero27apps.data.TodoCandidateDto
import com.rferic.zero27apps.data.TodoCategoryDto
import com.rferic.zero27apps.data.TodoGroupDto
import com.rferic.zero27apps.data.TodoMemberDto
import com.rferic.zero27apps.data.TodoTaskDto
import com.rferic.zero27apps.ui.components.AppSheet
import com.rferic.zero27apps.ui.components.SheetAction
import com.rferic.zero27apps.ui.i18n.LocalStrings
import com.rferic.zero27apps.ui.theme.LocalPalette
import java.time.ZoneId
import java.util.Locale

/** One group: pending and done, the category and "mine" filters, the post-its and the power entrance. */
@Composable
fun TodoGroupPane(
    group: TodoGroupDto?,
    tasks: List<TodoTaskDto>,
    categories: List<TodoCategoryDto>,
    onlyDone: Boolean,
    categoryId: String?,
    onlyMine: Boolean,
    onlyPlanned: Boolean,
    locale: String,
    userId: String?,
    onToggleDone: () -> Unit,
    onCategory: (String?) -> Unit,
    onToggleMine: () -> Unit,
    onTogglePlanned: () -> Unit,
    onNewTask: () -> Unit,
    onPower: () -> Unit,
    onOpenTask: (String) -> Unit,
    onClaim: (TodoTaskDto) -> Unit,
    onRelease: (TodoTaskDto) -> Unit,
    onComplete: (TodoTaskDto) -> Unit,
    onRequest: (TodoTaskDto) -> Unit,
) {
    val palette = LocalPalette.current
    val strings = LocalStrings.current
    val visible = visibleTasks(tasks, onlyDone)
    val profileLocale = Locale.forLanguageTag(locale)
    // The deadline is an instant in the group's zone, not the phone's day.
    val zone = runCatching { ZoneId.of(group?.timezone ?: "Europe/Madrid") }
        .getOrDefault(ZoneId.systemDefault())

    Column(Modifier.fillMaxSize()) {
        // Intrinsic widths inside a scrollable row, as OweNo's tab row: at
        // 200 % text size the labels never break mid-word, the row scrolls.
        Row(
            Modifier
                .fillMaxWidth()
                .horizontalScroll(rememberScrollState())
                .padding(horizontal = 20.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            TodoPill(
                label = "${strings.todoPending} ${tasks.count { !it.done }}",
                selected = !onlyDone,
                onClick = { if (onlyDone) onToggleDone() },
            )
            TodoPill(
                label = "${strings.todoDone} ${tasks.count { it.done }}",
                selected = onlyDone,
                onClick = { if (!onlyDone) onToggleDone() },
            )
            if (group?.powerEnabled == true) {
                TodoPill(label = "⚡ ${strings.todoSeason}", selected = false, onClick = onPower)
            }
        }
        // Spec §10: a category filter and "mine" next to the tabs. They go to the
        // API, so the counts below are the ones the table returned for the filter.
        Row(
            Modifier
                .fillMaxWidth()
                .horizontalScroll(rememberScrollState())
                .padding(horizontal = 20.dp, vertical = 8.dp),
            horizontalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            TodoPill(
                label = strings.todoMine,
                selected = onlyMine,
                onClick = onToggleMine,
            )
            TodoPill(
                label = strings.todoPlannedFilter,
                selected = onlyPlanned,
                onClick = onTogglePlanned,
            )
            if (categories.isNotEmpty()) {
                TodoPill(
                    label = strings.todoAll,
                    selected = categoryId == null,
                    onClick = { onCategory(null) },
                )
                categories.forEach { category ->
                    TodoPill(
                        label = categoryLabel(category),
                        selected = category.id == categoryId,
                        onClick = { onCategory(nextCategory(categoryId, category.id)) },
                    )
                }
            }
        }
        Spacer(Modifier.height(8.dp))
        LazyColumn(
            Modifier.weight(1f).padding(horizontal = 20.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
            contentPadding = PaddingValues(bottom = 8.dp),
        ) {
            if (visible.isEmpty()) item {
                Text(
                    strings.todoEmpty,
                    color = palette.mutedForeground,
                    fontSize = 13.sp,
                )
            }
            items(visible) { task ->
                TodoTaskCard(
                    task = task,
                    userId = userId,
                    locale = profileLocale,
                    zone = zone,
                    onOpen = { onOpenTask(task.id) },
                    onClaim = { onClaim(task) },
                    onRelease = { onRelease(task) },
                    onComplete = { onComplete(task) },
                    onRequest = { onRequest(task) },
                )
            }
        }
        Button(
            onClick = onNewTask,
            modifier = Modifier.fillMaxWidth().padding(start = 20.dp, end = 20.dp, top = 12.dp, bottom = 24.dp),
            shape = RoundedCornerShape(14.dp),
        ) { Text(strings.todoNewTask) }
    }
}

@Composable
private fun TodoTaskCard(
    task: TodoTaskDto,
    userId: String?,
    locale: Locale,
    zone: ZoneId,
    onOpen: () -> Unit,
    onClaim: () -> Unit,
    onRelease: () -> Unit,
    onComplete: () -> Unit,
    onRequest: () -> Unit,
) {
    val palette = LocalPalette.current
    val strings = LocalStrings.current
    val overdue = !task.done && isTodoOverdue(task.dueOn, task.dueTime, zone)
    Column(
        Modifier
            .fillMaxWidth()
            .background(palette.surface, RoundedCornerShape(16.dp))
            .border(1.dp, palette.border, RoundedCornerShape(16.dp))
            .clickable(onClick = onOpen)
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Text(
            task.title,
            color = palette.foreground,
            fontSize = 15.sp,
            fontWeight = FontWeight.SemiBold,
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
            if (task.periodic) TodoTag("↻ ${task.recurrence}", palette.mutedForeground)
            TodoTag(
                when {
                    task.free -> strings.todoFree
                    task.assigneeId == userId -> strings.todoMine
                    task.assigneeName.isNotBlank() -> strings.todoHeldBy.replace("{name}", task.assigneeName)
                    else -> strings.todoGroup
                },
                palette.mutedForeground,
            )
        }
        if (!task.done) {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                if (task.free) TodoAction(strings.todoTake, onClick = onClaim)
                if (task.assigneeId == userId) {
                    TodoAction(strings.todoComplete, onClick = onComplete)
                    TodoAction(strings.todoReleaseIt, onClick = onRelease)
                }
                if (!task.free && task.assigneeId != userId) {
                    TodoAction(strings.todoAskForIt, onClick = onRequest)
                }
            }
        }
    }
}

/** Owner controls (spec §10): members, the name, the power and the way out. */
@Composable
fun TodoGroupSettingsDialog(
    group: TodoGroupDto,
    members: List<TodoMemberDto>,
    candidates: List<TodoCandidateDto>,
    candidateQuery: String,
    candidatesLoading: Boolean,
    candidatesDenied: Boolean,
    candidatesError: Boolean,
    isOwner: Boolean,
    onDismiss: () -> Unit,
    onQueryChange: (String) -> Unit,
    onAddMember: (String) -> Unit,
    onRemoveMember: (String) -> Unit,
    onLeave: () -> Unit,
    onEdit: () -> Unit,
    onDelete: () -> Unit,
) {
    val palette = LocalPalette.current
    val strings = LocalStrings.current
    var confirmingDelete by remember { mutableStateOf(false) }
    var confirmingLeave by remember { mutableStateOf(false) }
    val memberIds = members.map { it.userId }.toSet()
    val available = candidates.filter { it.id !in memberIds }

    // The same option sheet as OweNo's member panel: 17 sp title, the group's
    // power in the subtitle, `SheetAction` rows and the close button at the
    // bottom. The stock `AlertDialog` was the only modal in the app with a
    // 24 sp title and a centred box.
    AppSheet(
        onDismissRequest = onDismiss,
        title = group.name,
        subtitle = if (group.powerEnabled) "⚡ ${group.powerPeriod}" else strings.todoNoPower,
        secondaryLabel = strings.close,
        onSecondary = onDismiss,
        content = {
            if (isOwner) {
                SheetAction(label = strings.edit) { onEdit() }
            }

            TodoSectionLabel(strings.todoMembers)
            members.forEach { member ->
                Row(
                    Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        member.displayName.ifBlank { member.userId.take(8) },
                        color = palette.foreground,
                        fontSize = 13.sp,
                        modifier = Modifier.weight(1f),
                    )
                    if (member.role == "owner") {
                        TodoTag("★", palette.accent)
                    } else if (isOwner) {
                        TodoAction(
                            strings.todoRemove,
                            destructive = true,
                            onClick = { onRemoveMember(member.userId) },
                        )
                    }
                }
            }

            // Adding somebody is the owner's: the member list is read by
            // everybody, the search only exists for whoever can add.
            if (isOwner) {
                OutlinedTextField(
                    value = candidateQuery,
                    onValueChange = onQueryChange,
                    label = { Text(strings.search) },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                )
                when {
                    !shouldSearchCandidates(candidateQuery) -> Text(
                        strings.todoSearchPeopleHint,
                        color = palette.mutedForeground,
                        fontSize = 11.sp,
                    )
                    candidatesDenied -> Text(
                        strings.todoSearchOwnerOnly,
                        color = palette.mutedForeground,
                        fontSize = 11.sp,
                    )
                    candidatesLoading -> Text(
                        strings.todoSearching,
                        color = palette.mutedForeground,
                        fontSize = 11.sp,
                    )
                    candidatesError -> Text(
                        strings.tryAgain,
                        color = palette.destructive,
                        fontSize = 11.sp,
                    )
                    available.isEmpty() -> Text(
                        strings.todoEmpty,
                        color = palette.mutedForeground,
                        fontSize = 11.sp,
                    )
                    else -> available.forEach { candidate ->
                        Row(
                            Modifier.fillMaxWidth().clickable {
                                onAddMember(candidate.id)
                            }.padding(vertical = 5.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text("＋", color = palette.accent, fontSize = 13.sp)
                            Text(
                                candidate.displayName.ifBlank { candidate.id.take(8) },
                                color = palette.foreground,
                                fontSize = 13.sp,
                                modifier = Modifier.padding(start = 8.dp),
                            )
                        }
                    }
                }
            }

            if (isOwner) {
                if (confirmingDelete) {
                    Text(strings.todoDeleteGroupConfirm, color = palette.destructive, fontSize = 12.sp)
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        TodoAction(strings.todoDelete, destructive = true) { onDelete() }
                        TodoAction(strings.cancel) { confirmingDelete = false }
                    }
                } else {
                    TextButton(onClick = { confirmingDelete = true }) {
                        Text(strings.todoDelete, color = palette.destructive, fontSize = 12.sp)
                    }
                }
            } else {
                // A member's way out without waiting for the owner. The owner
                // has no such action: a group without one cannot be managed.
                if (confirmingLeave) {
                    Text(strings.todoLeaveGroupConfirm, color = palette.destructive, fontSize = 12.sp)
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        TodoAction(strings.leaveGroup, destructive = true) { onLeave() }
                        TodoAction(strings.cancel) { confirmingLeave = false }
                    }
                } else {
                    TextButton(onClick = { confirmingLeave = true }) {
                        Text(strings.leaveGroup, color = palette.destructive, fontSize = 12.sp)
                    }
                }
            }
        },
    )
}
