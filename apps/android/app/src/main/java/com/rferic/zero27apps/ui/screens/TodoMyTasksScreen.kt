package com.rferic.zero27apps.ui.screens

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.rferic.zero27apps.data.TodoTaskDto
import com.rferic.zero27apps.ui.components.LoadingIndicator
import com.rferic.zero27apps.ui.i18n.LocalStrings
import com.rferic.zero27apps.ui.theme.LocalPalette
import java.time.ZoneId
import java.util.Locale

/**
 * Everything assigned to me, in every group, in the server's order (planning,
 * deadline, title). The group's name rides on each row, and a tap opens that
 * group with the task on screen. The dates are days in each group's zone; the
 * card's overdue colour uses the phone's zone because this list spans groups.
 */
@Composable
fun TodoMyTasksPane(
    tasks: List<TodoTaskDto>,
    loading: Boolean,
    showDone: Boolean,
    keepDone: Set<String>,
    requested: Set<String>,
    locale: String,
    userId: String?,
    onToggleShowDone: () -> Unit,
    onOpenTask: (TodoTaskDto) -> Unit,
    onClaim: (TodoTaskDto) -> Unit,
    onComplete: (TodoTaskDto) -> Unit,
    onReopen: (TodoTaskDto) -> Unit,
    onRequest: (TodoTaskDto) -> Unit,
    onDelete: (TodoTaskDto) -> Unit,
) {
    val palette = LocalPalette.current
    val strings = LocalStrings.current
    val visible = visibleTasks(tasks, showDone, keepDone)
    val profileLocale = Locale.forLanguageTag(locale)
    val zone = ZoneId.systemDefault()

    Column(Modifier.fillMaxSize()) {
        TodoShowDoneToggle(showDone = showDone, onToggle = onToggleShowDone)
        Spacer(Modifier.height(8.dp))
        LazyColumn(
            Modifier.weight(1f).padding(horizontal = 20.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
            contentPadding = PaddingValues(bottom = 24.dp),
        ) {
            if (visible.isEmpty()) item {
                if (loading) {
                    Box(Modifier.fillMaxWidth().padding(vertical = 24.dp), contentAlignment = Alignment.Center) {
                        LoadingIndicator()
                    }
                } else {
                    Text(strings.todoEmpty, color = palette.mutedForeground, fontSize = 13.sp)
                }
            }
            items(visible, key = { it.id }) { task ->
                TodoTaskCard(
                    task = task,
                    userId = userId,
                    locale = profileLocale,
                    zone = zone,
                    modifier = Modifier.animateItem(),
                    showGroup = true,
                    requested = task.id in requested,
                    showHolder = false,
                    onOpen = { onOpenTask(task) },
                    onState = { if (it.done) onReopen(it) else onComplete(it) },
                    onClaim = onClaim,
                    onRequest = onRequest,
                    onDelete = onDelete,
                )
            }
        }
    }
}
