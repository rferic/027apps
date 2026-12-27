package com.rferic.zero27apps.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.rferic.zero27apps.data.ApiClient
import com.rferic.zero27apps.data.ConnectionDto
import com.rferic.zero27apps.ui.components.AppSheet
import com.rferic.zero27apps.ui.components.LoadingIndicator
import com.rferic.zero27apps.ui.components.LoadingState
import com.rferic.zero27apps.ui.components.SelectableText
import com.rferic.zero27apps.ui.i18n.LocalStrings
import com.rferic.zero27apps.ui.i18n.Strings
import com.rferic.zero27apps.ui.theme.LocalPalette
import java.time.Instant
import java.time.ZoneOffset
import java.time.format.DateTimeFormatter
import java.time.format.FormatStyle
import java.util.Locale
import kotlinx.coroutines.launch

/**
 * The Connections screen's state: the first read, the list, and which row is
 * being revoked. Pure so the screen can be pinned without a server: an empty
 * list is a state, never a stand-in for "still loading".
 */
data class ConnectionsUi(
    val loading: Boolean = true,
    val grants: List<ConnectionDto> = emptyList(),
    val loadError: String? = null,
    val revoking: Set<String> = emptySet(),
    val actionError: String? = null,
) {
    fun loaded(grants: List<ConnectionDto>): ConnectionsUi =
        copy(loading = false, grants = grants, loadError = null)

    fun failed(message: String): ConnectionsUi = copy(loading = false, loadError = message)

    fun beginRevoke(clientId: String): ConnectionsUi =
        copy(revoking = revoking + clientId, actionError = null)

    fun revoked(clientId: String): ConnectionsUi =
        copy(
            grants = grants.filterNot { it.clientId == clientId },
            revoking = revoking - clientId,
        )

    fun revokeFailed(clientId: String, message: String): ConnectionsUi =
        copy(revoking = revoking - clientId, actionError = message)

    fun dismissActionError(): ConnectionsUi = copy(actionError = null)
}

/** The access a grant holds on one module, as the screen says it. */
fun connectionAccessLabel(access: String, strings: Strings): String =
    if (access == "read_write") strings.connectionsReadWrite else strings.connectionsRead

/**
 * The day a client was approved, in the reader's language and in UTC (the
 * instant the server sent). A value that cannot be parsed is shown as it came
 * instead of hiding the connection.
 */
fun connectionDateLabel(createdAt: String, locale: String): String {
    val date = runCatching { Instant.parse(createdAt).atZone(ZoneOffset.UTC).toLocalDate() }
        .getOrNull() ?: return createdAt.take(10)
    return runCatching {
        date.format(
            DateTimeFormatter.ofLocalizedDate(FormatStyle.MEDIUM)
                .withLocale(Locale.forLanguageTag(locale)),
        )
    }.getOrDefault(date.toString())
}

/**
 * Ajustes → Conexiones, in the app: the assistants this member approved, what
 * each may reach, and a way to disconnect it. It replaces the browser Intent —
 * the PWA's `/app` is not reachable from the Android app, because the proxy
 * sends every Android browser to the APK page.
 */
@Composable
fun ConnectionsScreen(
    api: ApiClient,
    locale: String,
    onBack: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val palette = LocalPalette.current
    val strings = LocalStrings.current
    val scope = rememberCoroutineScope()
    var ui by remember { mutableStateOf(ConnectionsUi()) }
    var confirming by remember { mutableStateOf<ConnectionDto?>(null) }

    suspend fun load() {
        ui = ui.copy(loading = true, loadError = null)
        runCatching { api.myConnections(locale) }
            .onSuccess { ui = ui.loaded(it) }
            .onFailure { ui = ui.failed(strings.connectionsLoadFailed) }
    }

    LaunchedEffect(locale) { load() }

    Column(
        modifier = modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(20.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            IconButton(onClick = onBack) {
                Icon(
                    Icons.AutoMirrored.Filled.ArrowBack,
                    contentDescription = strings.back,
                    tint = palette.foreground,
                )
            }
            SelectableText(strings.connections, fontSize = 22.sp, fontWeight = FontWeight.Bold)
        }
        SelectableText(strings.connectionsLead, color = palette.mutedForeground, fontSize = 12.sp)

        val actionError = ui.actionError
        if (actionError != null) {
            SelectableText(actionError, color = palette.destructive, fontSize = 12.sp)
        }

        when {
            // A spinner until the first read answers: an empty list would read
            // as "you have none" while the request is still flying.
            ui.loading -> LoadingState(loading = true, empty = strings.connectionsEmpty)
            ui.loadError != null -> LoadingState(
                loading = false,
                empty = strings.connectionsEmpty,
                error = ui.loadError,
            )
            ui.grants.isEmpty() -> SelectableText(
                strings.connectionsEmpty,
                color = palette.mutedForeground,
                fontSize = 13.sp,
            )
            else -> ui.grants.forEach { grant ->
                ConnectionCard(
                    grant = grant,
                    locale = locale,
                    revoking = grant.clientId in ui.revoking,
                    onDisconnect = { confirming = grant },
                )
            }
        }
    }

    val pending = confirming
    if (pending != null) {
        AppSheet(
            onDismissRequest = { confirming = null },
            title = strings.connectionsDisconnectTitle,
            subtitle = strings.connectionsDisconnectBody,
            primaryLabel = strings.connectionsDisconnect,
            destructive = true,
            onPrimary = {
                confirming = null
                ui = ui.beginRevoke(pending.clientId)
                scope.launch {
                    runCatching { api.revokeConnection(pending.clientId) }
                        .onSuccess { ui = ui.revoked(pending.clientId) }
                        .onFailure {
                            ui = ui.revokeFailed(pending.clientId, strings.connectionsDisconnectFailed)
                        }
                }
            },
            secondaryLabel = strings.cancel,
            onSecondary = { confirming = null },
        )
    }
}

@Composable
private fun ConnectionCard(
    grant: ConnectionDto,
    locale: String,
    revoking: Boolean,
    onDisconnect: () -> Unit,
) {
    val palette = LocalPalette.current
    val strings = LocalStrings.current
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .background(palette.surface, RoundedCornerShape(16.dp))
            .border(1.dp, palette.border, RoundedCornerShape(16.dp))
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                SelectableText(
                    grant.clientName.ifBlank { grant.clientId },
                    fontWeight = FontWeight.SemiBold,
                    fontSize = 15.sp,
                )
                SelectableText(
                    strings.connectionsSince.replace(
                        "{date}",
                        connectionDateLabel(grant.createdAt, locale),
                    ),
                    color = palette.mutedForeground,
                    fontSize = 12.sp,
                )
            }
            TextButton(onClick = onDisconnect, enabled = !revoking) {
                if (revoking) {
                    LoadingIndicator(size = 14.dp, strokeWidth = 2.dp)
                    Spacer(Modifier.size(6.dp))
                }
                Text(
                    if (revoking) strings.connectionsDisconnecting else strings.connectionsDisconnect,
                    fontSize = 13.sp,
                    color = if (revoking) palette.mutedForeground else palette.destructive,
                )
            }
        }
        if (grant.modules.isEmpty()) {
            SelectableText(strings.connectionsNoModules, color = palette.mutedForeground, fontSize = 12.sp)
        } else {
            grant.modules.forEach { module ->
                SelectableText(
                    "${module.name}: ${connectionAccessLabel(module.access, strings)}",
                    color = palette.mutedForeground,
                    fontSize = 12.sp,
                )
            }
        }
    }
}
