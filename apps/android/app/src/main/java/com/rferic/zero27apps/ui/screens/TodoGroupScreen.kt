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
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.KeyboardArrowRight
import androidx.compose.material3.Button
import androidx.compose.material3.Icon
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
import com.rferic.zero27apps.data.TodoBoardDto
import com.rferic.zero27apps.data.TodoCandidateDto
import com.rferic.zero27apps.data.TodoGroupDto
import com.rferic.zero27apps.data.TodoMemberDto
import com.rferic.zero27apps.data.TodoTaskDto
import com.rferic.zero27apps.ui.components.AppSheet
import com.rferic.zero27apps.ui.components.SheetAction
import com.rferic.zero27apps.ui.i18n.LocalStrings
import com.rferic.zero27apps.ui.i18n.Strings
import com.rferic.zero27apps.ui.theme.LocalPalette
import java.time.ZoneId
import java.util.Locale

/** One group: the done toggle, the compact post-its and the power entrance. */
@Composable
fun TodoGroupPane(
    group: TodoGroupDto?,
    tasks: List<TodoTaskDto>,
    board: TodoBoardDto?,
    showDone: Boolean,
    locale: String,
    userId: String?,
    onToggleShowDone: () -> Unit,
    onNewTask: () -> Unit,
    onPower: () -> Unit,
    onOpenTask: (String) -> Unit,
    onClaim: (TodoTaskDto) -> Unit,
    onComplete: (TodoTaskDto) -> Unit,
    onReopen: (TodoTaskDto) -> Unit,
    onRequest: (TodoTaskDto) -> Unit,
    onDelete: (TodoTaskDto) -> Unit,
) {
    val palette = LocalPalette.current
    val strings = LocalStrings.current
    val visible = visibleTasks(tasks, showDone)
    val profileLocale = Locale.forLanguageTag(locale)
    // The deadline is an instant in the group's zone, not the phone's day.
    val zone = runCatching { ZoneId.of(group?.timezone ?: "Europe/Madrid") }
        .getOrDefault(ZoneId.systemDefault())

    Column(Modifier.fillMaxSize()) {
        // The power situation, not a door: entering a group with power shows
        // who leads before anything else. The whole card opens the full board.
        if (group?.powerEnabled == true) {
            PowerSummaryCard(
                board = board,
                period = group.powerPeriod,
                userId = userId,
                onOpen = onPower,
                modifier = Modifier.padding(start = 20.dp, end = 20.dp, top = 8.dp),
            )
        }
        // One toggle for the list: off hides the done ones, on puts them last.
        TodoShowDoneToggle(showDone = showDone, onToggle = onToggleShowDone)
        Spacer(Modifier.height(8.dp))
        LazyColumn(
            Modifier.weight(1f).padding(horizontal = 20.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
            contentPadding = PaddingValues(bottom = 8.dp),
        ) {
            if (visible.isEmpty()) item {
                Text(
                    strings.todoEmpty,
                    color = palette.mutedForeground,
                    fontSize = 13.sp,
                )
            }
            items(visible, key = { it.id }) { task ->
                TodoTaskCard(
                    task = task,
                    userId = userId,
                    locale = profileLocale,
                    zone = zone,
                    onOpen = { onOpenTask(task.id) },
                    onState = { if (it.done) onReopen(it) else onComplete(it) },
                    onClaim = onClaim,
                    onRequest = onRequest,
                    onDelete = onDelete,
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

/**
 * The leaderboard at a glance: the season, its period and the first three, the
 * caller in the module's colour. The rest, and the closed seasons, are one tap
 * away in the power pane.
 */
@Composable
private fun PowerSummaryCard(
    board: TodoBoardDto?,
    period: String?,
    userId: String?,
    onOpen: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val palette = LocalPalette.current
    val strings = LocalStrings.current
    val rows = board?.rows.orEmpty()

    Row(
        modifier
            .fillMaxWidth()
            .background(palette.surface, RoundedCornerShape(14.dp))
            .border(1.dp, palette.border, RoundedCornerShape(14.dp))
            .clickable(onClick = onOpen)
            .padding(horizontal = 14.dp, vertical = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text("⚡", fontSize = 14.sp)
                Spacer(Modifier.width(6.dp))
                Text(
                    "${strings.todoSeason} ${board?.seasonNumber ?: 1}",
                    color = palette.mutedForeground,
                    fontSize = 12.sp,
                    fontWeight = FontWeight.SemiBold,
                )
                powerPeriodName(board?.period ?: period, strings)?.let { name ->
                    Spacer(Modifier.width(8.dp))
                    Text(name, color = palette.mutedForeground, fontSize = 11.sp)
                }
            }
            rows.take(3).forEach { row ->
                val mine = userId != null && row.userId == userId
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(
                        "${row.position}.",
                        color = palette.mutedForeground,
                        fontSize = 12.sp,
                        modifier = Modifier.width(22.dp),
                    )
                    Text(
                        row.displayName,
                        color = if (mine) palette.accent else palette.foreground,
                        fontSize = 12.sp,
                        fontWeight = if (mine) FontWeight.SemiBold else FontWeight.Normal,
                        modifier = Modifier.weight(1f),
                    )
                    Text(
                        "${row.points} ⚡",
                        color = if (mine) palette.accent else palette.foreground,
                        fontSize = 12.sp,
                        fontWeight = FontWeight.SemiBold,
                    )
                }
            }
            if (rows.size > 3) {
                Text(
                    "+${rows.size - 3}",
                    color = palette.mutedForeground,
                    fontSize = 11.sp,
                )
            }
        }
        Icon(
            Icons.Filled.KeyboardArrowRight,
            contentDescription = null,
            tint = palette.mutedForeground,
        )
    }
}

private fun powerPeriodName(period: String?, strings: Strings): String? = when (period) {
    "weekly" -> strings.todoWeekly
    "monthly" -> strings.todoMonthly
    "yearly" -> strings.todoYearly
    "infinite" -> strings.todoInfinite
    else -> null
}
