package com.rferic.zero27apps.ui.admin

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material3.Button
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
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.rferic.zero27apps.data.AdminBackupOverviewDto
import com.rferic.zero27apps.data.AdminBackupRunDto
import com.rferic.zero27apps.data.ApiClient
import com.rferic.zero27apps.ui.components.ActionDockRow
import com.rferic.zero27apps.ui.components.AppAlertDialog
import com.rferic.zero27apps.ui.components.DialogConfirmButton
import com.rferic.zero27apps.ui.components.DialogDismissButton
import com.rferic.zero27apps.ui.components.LoadingState
import com.rferic.zero27apps.ui.components.SelectableText
import com.rferic.zero27apps.ui.components.destructiveDockAction
import com.rferic.zero27apps.ui.components.ghostDockAction
import com.rferic.zero27apps.ui.components.primaryDockAction
import com.rferic.zero27apps.ui.i18n.LocalStrings
import com.rferic.zero27apps.ui.i18n.Strings
import com.rferic.zero27apps.ui.theme.LocalPalette
import kotlinx.coroutines.launch
import java.time.OffsetDateTime
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.time.format.FormatStyle
import java.util.Locale

/**
 * Copias: the backup engine in one glance — last backup, last drill and its
 * stale badge, maintenance mode and the run count — the history with each run's
 * schema version, and the four actions: back up now, test credentials, run a
 * restore drill and prepare a restore into a **separate, non-productive**
 * target.
 *
 * It never restores production: the only restore this screen prepares is the
 * server's target hand-off (D2), and the destructive dialog asks for the
 * snapshot in writing first. A `403` shows as the server's answer.
 */
@Composable
fun BackupsScreen(
    api: ApiClient,
    onBack: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val palette = LocalPalette.current
    val strings = LocalStrings.current
    val scope = rememberCoroutineScope()

    var overview by remember { mutableStateOf<AdminBackupOverviewDto?>(null) }
    var loading by remember { mutableStateOf(true) }
    var error by remember { mutableStateOf<String?>(null) }
    var busy by remember { mutableStateOf(false) }
    var failure by remember { mutableStateOf<String?>(null) }
    var notice by remember { mutableStateOf<String?>(null) }
    var filter by remember { mutableStateOf<String?>(null) }
    var showDrill by remember { mutableStateOf(false) }
    var showRestore by remember { mutableStateOf(false) }

    suspend fun reload(showSpinner: Boolean = true) {
        if (showSpinner) loading = true
        runCatching { api.adminBackupOverview() }
            .onSuccess {
                overview = it
                error = null
            }
            .onFailure {
                // Keep the optimistic row after an action; only a cold load fails.
                if (overview == null) error = Backups.errorText(it, strings)
            }
        if (showSpinner) loading = false
    }

    fun perform(trigger: String?, noticeText: String, call: suspend () -> String?) {
        if (busy) return
        scope.launch {
            busy = true
            failure = null
            notice = null
            runCatching { call() }
                .onSuccess { runId ->
                    if (runId != null && trigger != null) {
                        overview = Backups.afterLaunch(
                            overview ?: AdminBackupOverviewDto(),
                            runId = runId,
                            trigger = trigger,
                            claimedAt = java.time.Instant.now().toString(),
                        )
                    }
                    notice = noticeText
                    reload(showSpinner = false)
                }
                .onFailure { failure = Backups.errorText(it, strings) }
            busy = false
        }
    }

    LaunchedEffect(Unit) { reload() }

    AdminFrame(modifier = modifier) {
        Row(
            modifier = Modifier.fillMaxWidth().padding(start = 4.dp, end = 16.dp, top = 4.dp, bottom = 4.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            IconButton(onClick = onBack) {
                Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = strings.back, tint = palette.foreground)
            }
            SelectableText(
                strings.adminBackups,
                fontSize = 18.sp,
                fontWeight = FontWeight.SemiBold,
                modifier = Modifier.weight(1f),
            )
        }

        val current = overview
        when {
            current == null && error != null -> Column(
                Modifier.fillMaxSize().padding(24.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                SelectableText(error!!, color = palette.destructive, fontSize = 13.sp)
                TextButton(onClick = { scope.launch { loading = true; error = null; reload() } }) {
                    Text(strings.tryAgain)
                }
            }

            current == null -> LoadingState(loading = true, empty = strings.adminBackups)

            else -> BackupsContent(
                overview = current,
                filter = filter,
                busy = busy,
                failure = failure,
                notice = notice,
                onFilter = { filter = it },
                onBackup = { perform("manual", strings.adminBackupQueued) { api.adminRunBackup() } },
                onVerify = { perform(null, strings.adminBackupVerified) { api.adminVerifyBackupCredentials(); null } },
                onDrill = { showDrill = true },
                onRestore = { showRestore = true },
            )
        }
    }

    if (showDrill) {
        DrillDialog(
            busy = busy,
            onDismiss = { showDrill = false },
            onRun = { snapshot ->
                showDrill = false
                perform("drill", strings.adminBackupDrillQueued) { api.adminRunBackupDrill(snapshot) }
            },
        )
    }

    if (showRestore) {
        RestoreDialog(
            busy = busy,
            onDismiss = { showRestore = false },
            onPrepare = { snapshot, target ->
                showRestore = false
                perform("restore", strings.adminBackupRestoreQueued) { api.adminPrepareRestore(snapshot, target) }
            },
        )
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun BackupsContent(
    overview: AdminBackupOverviewDto,
    filter: String?,
    busy: Boolean,
    failure: String?,
    notice: String?,
    onFilter: (String?) -> Unit,
    onBackup: () -> Unit,
    onVerify: () -> Unit,
    onDrill: () -> Unit,
    onRestore: () -> Unit,
) {
    val palette = LocalPalette.current
    val strings = LocalStrings.current
    val runs = Backups.runsByStatus(overview.runs, filter)

    LazyColumn(
        modifier = Modifier.fillMaxSize().padding(horizontal = 16.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
        contentPadding = PaddingValues(bottom = 24.dp),
    ) {
        item { Summary(overview) }
        item {
            ActionDockRow(
                leading = listOf(
                    destructiveDockAction(
                        label = strings.adminBackupRestore,
                        onClick = onRestore,
                        enabled = !busy,
                    ),
                ),
                actions = listOf(
                    ghostDockAction(strings.adminBackupVerify, onVerify, enabled = !busy),
                    ghostDockAction(strings.adminBackupDrill, onDrill, enabled = !busy),
                    primaryDockAction(strings.adminBackupNow, onBackup, enabled = !busy),
                ),
            )
        }
        if (notice != null) {
            item { SelectableText(notice, fontSize = 12.sp, color = palette.mutedForeground) }
        }
        if (failure != null) {
            item { SelectableText(failure, fontSize = 12.sp, color = palette.destructive) }
        }
        item {
            FlowRow(
                horizontalArrangement = Arrangement.spacedBy(6.dp),
                verticalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                AdminChip(strings.adminAll, filter == null) { onFilter(null) }
                AdminChip(strings.adminBackupSucceeded, filter == "success") { onFilter("success") }
                AdminChip(strings.adminBackupFailed, filter == "failed") { onFilter("failed") }
            }
        }
        item { SelectableText(strings.adminBackupHistory, fontSize = 11.sp, fontWeight = FontWeight.SemiBold) }
        if (runs.isEmpty()) {
            item {
                SelectableText(
                    if (overview.runs.isEmpty()) strings.adminBackupEmpty else "—",
                    fontSize = 12.sp,
                    color = palette.mutedForeground,
                )
            }
        } else {
            items(runs, key = { it.id }) { run -> RunRow(run) }
        }
    }
}

@Composable
private fun Summary(overview: AdminBackupOverviewDto) {
    val strings = LocalStrings.current
    val lastBackup = overview.lastBackup?.let { whenText(it.finishedAt ?: it.claimedAt) }
        ?: strings.adminBackupNever
    val drill = overview.drillAgeDays?.let { "$it ${strings.adminBackupDays}" }
        ?: strings.adminBackupNever

    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
            Stat(strings.adminBackupLast, lastBackup, Modifier.weight(1f))
            Stat(
                strings.adminBackupMaintenance,
                if (overview.maintenance) strings.adminBackupOn else strings.adminBackupOff,
                Modifier.weight(1f),
            )
        }
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
            Stat(
                strings.adminBackupLastDrill,
                drill,
                Modifier.weight(1f),
                stale = overview.drillStale,
            )
            Stat(strings.adminBackupRuns, overview.runs.size.toString(), Modifier.weight(1f))
        }
    }
}

@Composable
private fun Stat(
    label: String,
    value: String,
    modifier: Modifier = Modifier,
    stale: Boolean = false,
) {
    val palette = LocalPalette.current
    val strings = LocalStrings.current
    Column(
        modifier
            .background(palette.surface, RoundedCornerShape(14.dp))
            .border(1.dp, palette.border, RoundedCornerShape(14.dp))
            .padding(12.dp),
    ) {
        SelectableText(value, fontSize = 16.sp, fontWeight = FontWeight.Bold)
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            SelectableText(label, fontSize = 10.sp, color = palette.mutedForeground)
            if (stale) {
                SelectableText(strings.adminBackupStale, fontSize = 9.sp, fontWeight = FontWeight.SemiBold, color = palette.destructive)
            }
        }
    }
}

@Composable
private fun RunRow(run: AdminBackupRunDto) {
    val palette = LocalPalette.current
    val strings = LocalStrings.current
    val statusColor = when (run.status) {
        "success" -> palette.success
        "failed" -> palette.destructive
        else -> palette.warning
    }
    Column(
        Modifier
            .fillMaxWidth()
            .background(palette.surface, RoundedCornerShape(14.dp))
            .border(1.dp, palette.border, RoundedCornerShape(14.dp))
            .padding(12.dp),
        verticalArrangement = Arrangement.spacedBy(3.dp),
    ) {
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            SelectableText(whenText(run.claimedAt), fontSize = 12.sp, fontWeight = FontWeight.Medium, modifier = Modifier.weight(1f))
            SelectableText(
                statusLabel(run.status, strings),
                fontSize = 11.sp,
                fontWeight = FontWeight.SemiBold,
                color = statusColor,
            )
        }
        SelectableText(
            "${triggerLabel(run.trigger, strings)} · v${run.schemaVersion ?: "—"} · " +
                "${Backups.formatBytes(run.sizeBytes)} · ${Backups.formatDuration(run.durationMs)}",
            fontSize = 11.sp,
            color = palette.mutedForeground,
        )
        run.snapshotId?.let { SelectableText(it.take(12), fontSize = 10.sp, color = palette.mutedForeground) }
        run.error?.let { SelectableText(it, fontSize = 10.sp, color = palette.destructive) }
    }
}

@Composable
private fun DrillDialog(
    busy: Boolean,
    onDismiss: () -> Unit,
    onRun: (String) -> Unit,
) {
    val strings = LocalStrings.current
    var snapshot by rememberSaveable { mutableStateOf("latest") }

    AppAlertDialog(
        onDismissRequest = onDismiss,
        title = { SelectableText(strings.adminBackupDrill) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedTextField(
                    value = snapshot,
                    onValueChange = { snapshot = it },
                    singleLine = true,
                    label = { Text(strings.adminBackupSnapshot) },
                )
            }
        },
        confirmButton = {
            DialogConfirmButton(
                label = strings.adminBackupDrill,
                enabled = Backups.isValidSnapshot(snapshot) && !busy,
                onClick = { onRun(snapshot.trim()) },
            )
        },
        dismissButton = { DialogDismissButton(strings.cancel, onClick = onDismiss) },
    )
}

@Composable
private fun RestoreDialog(
    busy: Boolean,
    onDismiss: () -> Unit,
    onPrepare: (String, String) -> Unit,
) {
    val palette = LocalPalette.current
    val strings = LocalStrings.current
    var snapshot by rememberSaveable { mutableStateOf("latest") }
    var target by rememberSaveable { mutableStateOf("") }
    var typed by rememberSaveable { mutableStateOf("") }

    AppAlertDialog(
        onDismissRequest = onDismiss,
        title = { SelectableText(strings.adminBackupRestoreTitle) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                SelectableText(strings.adminBackupRestoreWarning, fontSize = 11.sp, color = palette.mutedForeground)
                OutlinedTextField(
                    value = snapshot,
                    onValueChange = { snapshot = it },
                    singleLine = true,
                    label = { Text(strings.adminBackupSnapshot) },
                )
                OutlinedTextField(
                    value = target,
                    onValueChange = { target = it },
                    singleLine = true,
                    label = { Text(strings.adminBackupTargetUrl) },
                    visualTransformation = PasswordVisualTransformation(),
                )
                SelectableText(
                    strings.adminBackupConfirmSnapshot.replace("{snapshot}", snapshot.trim()),
                    fontSize = 11.sp,
                )
                OutlinedTextField(value = typed, onValueChange = { typed = it }, singleLine = true)
            }
        },
        confirmButton = {
            DialogConfirmButton(
                label = strings.adminBackupRestore,
                enabled = Backups.canPrepareRestore(snapshot, target, typed) && !busy,
                destructive = true,
                onClick = { onPrepare(snapshot.trim(), target.trim()) },
            )
        },
        dismissButton = { DialogDismissButton(strings.cancel, onClick = onDismiss) },
    )
}

private fun statusLabel(status: String, strings: Strings): String = when (Backups.statusKey(status)) {
    "adminBackupSucceeded" -> strings.adminBackupSucceeded
    "adminBackupFailed" -> strings.adminBackupFailed
    else -> strings.adminBackupRunning
}

private fun triggerLabel(trigger: String, strings: Strings): String = when (Backups.triggerKey(trigger)) {
    "adminBackupTriggerScheduled" -> strings.adminBackupTriggerScheduled
    "adminBackupTriggerDrill" -> strings.adminBackupTriggerDrill
    "adminBackupTriggerRestore" -> strings.adminBackupTriggerRestore
    else -> strings.adminBackupTriggerManual
}

/** The server sends ISO with an offset; fall back to the raw value if it does not. */
private fun whenText(iso: String): String {
    if (iso.isBlank()) return "—"
    return runCatching {
        val instant = OffsetDateTime.parse(iso).toInstant()
        DateTimeFormatter.ofLocalizedDateTime(FormatStyle.MEDIUM, FormatStyle.SHORT)
            .withLocale(Locale.getDefault())
            .withZone(ZoneId.systemDefault())
            .format(instant)
    }.getOrElse { iso.take(16).replace('T', ' ') }
}
