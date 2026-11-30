package com.rferic.zero27apps.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.KeyboardArrowRight
import androidx.compose.material3.Button
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.text.TextRange
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.TextFieldValue
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.rferic.zero27apps.data.TodoGroupDto
import com.rferic.zero27apps.ui.components.AppFormSheet
import com.rferic.zero27apps.ui.components.EmojiPicker
import com.rferic.zero27apps.ui.i18n.LocalStrings
import com.rferic.zero27apps.ui.components.LoadingIndicator
import com.rferic.zero27apps.ui.theme.LocalPalette

/** The module's front door (spec §10): my tasks, then my groups, the personal one on top. */
@Composable
fun TodoModulePane(
    groups: List<TodoGroupDto>,
    myPending: Int?,
    incomingPending: Int?,
    busy: Boolean,
    onOpen: (TodoGroupDto) -> Unit,
    onMyTasks: () -> Unit,
    onRequests: () -> Unit,
    onNewGroup: () -> Unit,
) {
    val palette = LocalPalette.current
    val strings = LocalStrings.current
    LazyColumn(
        Modifier.fillMaxSize().padding(horizontal = 20.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
        contentPadding = PaddingValues(bottom = 24.dp),
    ) {
        // Above the groups, always: what is mine is the reason most people open
        // the module. The count appears once the list has answered.
        item {
            Row(
                Modifier
                    .fillMaxWidth()
                    .background(palette.surface, RoundedCornerShape(16.dp))
                    .border(1.dp, palette.border, RoundedCornerShape(16.dp))
                    .clickable(onClick = onMyTasks)
                    .padding(16.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Box(
                    Modifier.size(36.dp).background(palette.successSubtle, RoundedCornerShape(10.dp)),
                    contentAlignment = Alignment.Center,
                ) {
                    Text("✅", fontSize = 16.sp)
                }
                Spacer(Modifier.size(12.dp))
                Column(Modifier.weight(1f)) {
                    Text(
                        strings.todoMyTasks,
                        color = palette.foreground,
                        fontWeight = FontWeight.SemiBold,
                        fontSize = 15.sp,
                    )
                    myPending?.let { count ->
                        Text(
                            "$count ${strings.todoPending.lowercase()}",
                            color = palette.mutedForeground,
                            fontSize = 12.sp,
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
        // Requests belong on the front door too: they wait for an answer, and a
        // link at the bottom under every group was easy to miss.
        item {
            Row(
                Modifier
                    .fillMaxWidth()
                    .background(palette.surface, RoundedCornerShape(16.dp))
                    .border(1.dp, palette.border, RoundedCornerShape(16.dp))
                    .clickable(onClick = onRequests)
                    .padding(16.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Box(
                    Modifier.size(36.dp).background(palette.accent.copy(alpha = 0.12f), RoundedCornerShape(10.dp)),
                    contentAlignment = Alignment.Center,
                ) {
                    Text("📨", fontSize = 16.sp)
                }
                Spacer(Modifier.size(12.dp))
                Column(Modifier.weight(1f)) {
                    Text(
                        strings.todoRequests,
                        color = palette.foreground,
                        fontWeight = FontWeight.SemiBold,
                        fontSize = 15.sp,
                    )
                    Text(
                        if ((incomingPending ?: 0) > 0) {
                            "${incomingPending} ${strings.todoPending.lowercase()}"
                        } else {
                            strings.todoIncoming
                        },
                        color = palette.mutedForeground,
                        fontSize = 12.sp,
                    )
                }
                if ((incomingPending ?: 0) > 0) {
                    Box(
                        Modifier
                            .background(palette.accent, RoundedCornerShape(50))
                            .padding(horizontal = 8.dp, vertical = 2.dp),
                    ) {
                        Text(
                            "$incomingPending",
                            color = palette.accentForeground,
                            fontSize = 11.sp,
                            fontWeight = FontWeight.Bold,
                        )
                    }
                    Spacer(Modifier.size(8.dp))
                }
                Icon(
                    Icons.Filled.KeyboardArrowRight,
                    contentDescription = null,
                    tint = palette.mutedForeground,
                )
            }
        }
        if (busy && groups.isEmpty()) {
            item {
                Box(
                    Modifier.fillMaxWidth().padding(vertical = 24.dp),
                    contentAlignment = Alignment.Center,
                ) { LoadingIndicator() }
            }
        }
        if (!busy && groups.isEmpty()) {
            item { Text(strings.todoEmpty, color = palette.mutedForeground, fontSize = 13.sp) }
        }
        items(groups) { group ->
            Row(
                Modifier
                    .fillMaxWidth()
                    .background(palette.surface, RoundedCornerShape(16.dp))
                    .border(1.dp, palette.border, RoundedCornerShape(16.dp))
                    .clickable { onOpen(group) }
                    .padding(16.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                // OweNo's 36 dp tinted tile, with the group's own glyph.
                Box(
                    Modifier.size(36.dp).background(palette.successSubtle, RoundedCornerShape(10.dp)),
                    contentAlignment = Alignment.Center,
                ) {
                    Text(if (group.personal) "🔒" else "📋", fontSize = 16.sp)
                }
                Spacer(Modifier.size(12.dp))
                Column(Modifier.weight(1f)) {
                    Text(group.name, color = palette.foreground, fontWeight = FontWeight.SemiBold, fontSize = 15.sp)
                    Text(
                        if (group.personal) strings.todoPersonal
                        else "${memberLabel(group.memberCount, strings.todoMemberCountOne, strings.todoMemberCount)}" +
                            " · ${group.pendingCount} ${strings.todoPending.lowercase()}",
                        color = palette.mutedForeground,
                        fontSize = 12.sp,
                    )
                }
                if (group.powerEnabled) Text("⚡", fontSize = 14.sp)
            }
        }
        item {
            Button(
                onClick = onNewGroup,
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(14.dp),
            ) { Text(strings.todoNewGroup) }
        }
    }
}

private fun memberLabel(count: Int, one: String, many: String): String =
    (if (count == 1) one else many).replace("{count}", count.toString())

/** New or renamed group: emoji inside the name, power off by default. */
@Composable
fun TodoGroupFormDialog(
    existing: TodoGroupDto? = null,
    onDismiss: () -> Unit,
    onSave: (name: String, powerEnabled: Boolean?, powerPeriod: String?) -> Unit,
) {
    val palette = LocalPalette.current
    val strings = LocalStrings.current
    var name by remember { mutableStateOf(TextFieldValue(existing?.name ?: "")) }
    var power by remember { mutableStateOf(existing?.powerEnabled ?: false) }
    var period by remember { mutableStateOf(existing?.powerPeriod ?: "infinite") }
    // The palette floats behind the field's button, exactly as in a task; an
    // inline grid pushed the power controls far down the form.
    var emojiOpen by remember { mutableStateOf(false) }
    val nameFocus = remember { FocusRequester() }
    // A new group starts in the name; settings open without the keyboard.
    LaunchedEffect(Unit) { if (existing == null) nameFocus.requestFocus() }


    // The same form sheet as OweNo's `NewGroupDialog`: 17 sp title, body at
    // 10 dp rhythm and `TextButton`s for save and cancel.
    AppFormSheet(
        onDismissRequest = onDismiss,
        title = { Text(if (existing == null) strings.todoNewGroup else strings.todoSettings) },
        text = {
            Column(
                Modifier.verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Box(Modifier.fillMaxWidth()) {
                    OutlinedTextField(
                        value = name,
                        onValueChange = { name = it },
                        label = { Text(strings.todoGroupName) },
                        singleLine = true,
                        keyboardOptions = KeyboardOptions(
                            capitalization = KeyboardCapitalization.Sentences,
                        ),
                        modifier = Modifier.fillMaxWidth().focusRequester(nameFocus),
                        trailingIcon = {
                            IconButton(onClick = { emojiOpen = true }) {
                                Text("🙂", fontSize = 20.sp)
                            }
                        },
                    )
                    DropdownMenu(
                        expanded = emojiOpen,
                        onDismissRequest = { emojiOpen = false },
                        modifier = Modifier.width(300.dp),
                    ) {
                        EmojiPicker { emoji -> name = insertAtSelection(name, emoji) }
                    }
                }
                if (existing?.personal != true) {
                    TodoSectionLabel(strings.todoPower)
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        TodoPill(strings.todoNoPower, !power) { power = false }
                        TodoPill("⚡", power) { power = true }
                    }
                    if (power) {
                        TodoSectionLabel(strings.todoPeriod)
                        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            listOf(
                                "infinite" to strings.todoInfinite,
                                "weekly" to strings.todoWeekly,
                                "monthly" to strings.todoMonthly,
                                "yearly" to strings.todoYearly,
                            ).forEach { (value, label) ->
                                TodoPill(label, period == value) { period = value }
                            }
                        }
                    }
                }
                if (existing?.personal == true) {
                    Text(strings.todoPersonal, color = palette.mutedForeground, fontSize = 11.sp)
                }
            }
        },
        confirmButton = {
            TextButton(
                enabled = name.text.isNotBlank(),
                onClick = {
                    onSave(
                        name.text.trim(),
                        if (power) true else false,
                        if (power) period else "infinite",
                    )
                },
            ) { Text(strings.save) }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text(strings.cancel) } },
    )
}
