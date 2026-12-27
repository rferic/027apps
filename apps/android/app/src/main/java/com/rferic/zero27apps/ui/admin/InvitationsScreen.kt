package com.rferic.zero27apps.ui.admin

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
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
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.rferic.zero27apps.data.AdminInvitationCreateBody
import com.rferic.zero27apps.data.AdminInvitationDto
import com.rferic.zero27apps.data.ApiClient
import com.rferic.zero27apps.ui.components.AppAlertDialog
import com.rferic.zero27apps.ui.components.DialogConfirmButton
import com.rferic.zero27apps.ui.components.DialogDismissButton
import com.rferic.zero27apps.ui.components.LoadingState
import com.rferic.zero27apps.ui.components.SelectableText
import com.rferic.zero27apps.ui.components.WordsKeyboardOptions
import com.rferic.zero27apps.ui.i18n.LocalStrings
import com.rferic.zero27apps.ui.theme.LocalPalette
import kotlinx.coroutines.launch

/**
 * Invitaciones: the list with the server's states, the actions that a pending
 * invitation still accepts, and a create form that never sends an email on its
 * own — the delivery is a link the administrator shares.
 *
 * The panel's invitation screen is the map: same filters, same actions.
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun InvitationsScreen(
    api: ApiClient,
    instance: String,
    onBack: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val palette = LocalPalette.current
    val strings = LocalStrings.current
    val scope = rememberCoroutineScope()

    var query by rememberSaveable(stateSaver = Invitations.QuerySaver) { mutableStateOf(Invitations.Query()) }
    var items by remember { mutableStateOf<List<AdminInvitationDto>>(emptyList()) }
    var total by remember { mutableStateOf(0) }
    var loading by remember { mutableStateOf(true) }
    var error by remember { mutableStateOf<String?>(null) }
    var creating by remember { mutableStateOf(false) }
    var notice by remember { mutableStateOf<String?>(null) }

    suspend fun reload() {
        loading = true
        error = null
        runCatching { api.adminInvitations(query.toData()) }
            .onSuccess {
                items = it.invitations
                total = it.total
            }
            .onFailure { error = adminMessage(it, strings) }
        loading = false
    }

    LaunchedEffect(query.status, query.offset) { reload() }

    AdminFrame(modifier = modifier) {
        Row(
            modifier = Modifier.fillMaxWidth().padding(start = 4.dp, end = 16.dp, top = 4.dp, bottom = 4.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            IconButton(onClick = onBack) {
                Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = strings.back, tint = palette.foreground)
            }
            SelectableText(strings.adminInvitations, fontSize = 18.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.weight(1f))
            TextButton(onClick = { creating = true }, modifier = Modifier.heightIn(min = 44.dp)) {
                Text(strings.adminInviteNew)
            }
        }

        Column(Modifier.fillMaxSize().padding(horizontal = 16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            FlowRow(
                horizontalArrangement = Arrangement.spacedBy(6.dp),
                verticalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                for (status in listOf("pending", "expired", "used", "revoked")) {
                    AdminChip(adminInvitationStatusLabel(status, strings), query.status == status) {
                        query = query.withStatus(status)
                    }
                }
            }

            notice?.let { SelectableText(it, fontSize = 11.sp, color = palette.success) }

            when {
                error != null -> SelectableText(error!!, color = palette.destructive, fontSize = 12.sp)
                loading || items.isEmpty() -> LoadingState(loading = loading, empty = strings.adminInvitationsEmpty)
                else -> LazyColumn(
                    modifier = Modifier.fillMaxSize(),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                    contentPadding = PaddingValues(bottom = 24.dp),
                ) {
                    items(items, key = { it.id }) { invitation ->
                        InvitationRow(
                            invitation = invitation,
                            api = api,
                            instance = instance,
                            onDone = { message ->
                                notice = message
                                scope.launch { reload() }
                            },
                        )
                    }
                    if (items.size < total) {
                        item {
                            TextButton(
                                onClick = { query.nextPage(total)?.let { query = it } },
                                modifier = Modifier.fillMaxWidth(),
                            ) { Text(strings.loadMore) }
                        }
                    }
                }
            }
        }
    }

    if (creating) {
        CreateInvitation(
            api = api,
            locale = null,
            onDismiss = { creating = false },
            onCreated = { created ->
                creating = false
                notice = strings.adminInviteCreated
                query = query.withStatus("pending")
                scope.launch { reload() }
                created.token.takeIf { it.isNotBlank() }?.let { token ->
                    Invitations.inviteLink(instance, token)?.let { link ->
                        runCatching { /* el enlace se muestra en la hoja de creación */ }
                    }
                }
            },
        )
    }
}

@Composable
private fun InvitationRow(
    invitation: AdminInvitationDto,
    api: ApiClient,
    instance: String,
    onDone: (String) -> Unit,
) {
    val palette = LocalPalette.current
    val strings = LocalStrings.current
    val clipboard = LocalClipboardManager.current
    val scope = rememberCoroutineScope()
    var busy by remember { mutableStateOf(false) }
    var failure by remember { mutableStateOf<String?>(null) }
    var confirmingRevoke by remember { mutableStateOf(false) }

    suspend fun run(action: suspend () -> String?) {
        busy = true
        failure = null
        runCatching { action() }
            .onSuccess { message -> message?.let(onDone) }
            .onFailure { failure = adminMessage(it, strings) }
        busy = false
    }

    Column(
        Modifier
            .fillMaxWidth()
            .background(palette.surface, RoundedCornerShape(16.dp))
            .border(1.dp, palette.border, RoundedCornerShape(16.dp))
            .padding(14.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                SelectableText(
                    Invitations.displayName(invitation.email, invitation.name),
                    fontSize = 14.sp,
                    fontWeight = FontWeight.SemiBold,
                )
                SelectableText(
                    "${adminRoleLabel(invitation.role, strings)} · ${adminInvitationStatusLabel(invitation.status, strings)}",
                    fontSize = 11.sp,
                    color = palette.mutedForeground,
                )
            }
            Invitations.daysLeftFor(invitation.status, invitation.expiresInDays)?.let { days ->
                SelectableText("$days d", fontSize = 10.sp, color = palette.mutedForeground)
            }
        }

        failure?.let { SelectableText(it, fontSize = 11.sp, color = palette.destructive) }

        if (Invitations.isPending(invitation.status)) {
            Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                TextButton(enabled = !busy, onClick = {
                    scope.launch {
                        run {
                            api.adminResendInvitation(invitation.id)
                            strings.adminResend
                        }
                    }
                }) { Text(strings.adminResend) }
                TextButton(enabled = !busy, onClick = {
                    scope.launch {
                        run {
                            val link = api.adminInvitationLink(invitation.id)
                            val url = Invitations.inviteLink(instance, link.token)
                            if (url != null) clipboard.setText(AnnotatedString(url))
                            strings.adminCopied
                        }
                    }
                }) { Text(strings.adminLink) }
                TextButton(enabled = !busy, onClick = {
                    scope.launch {
                        run {
                            api.adminRenewInvitation(invitation.id)
                            strings.adminRenew
                        }
                    }
                }) { Text(strings.adminRenew) }
                TextButton(enabled = !busy, onClick = { confirmingRevoke = true }) {
                    Text(strings.adminRevoke, color = palette.destructive)
                }
            }
        }
    }

    if (confirmingRevoke) {
        AppAlertDialog(
            onDismissRequest = { confirmingRevoke = false },
            title = { SelectableText(strings.adminRevoke) },
            text = { SelectableText(Invitations.displayName(invitation.email, invitation.name)) },
            confirmButton = {
                DialogConfirmButton(
                    label = strings.adminRevoke,
                    destructive = true,
                    onClick = {
                        confirmingRevoke = false
                        scope.launch {
                            run {
                                api.adminRevokeInvitation(invitation.id)
                                strings.adminStatusRevoked
                            }
                        }
                    },
                )
            },
            dismissButton = { DialogDismissButton(strings.cancel, onClick = { confirmingRevoke = false }) },
        )
    }
}

@Composable
private fun CreateInvitation(
    api: ApiClient,
    locale: String?,
    onDismiss: () -> Unit,
    onCreated: (com.rferic.zero27apps.data.AdminInvitationCreatedDto) -> Unit,
) {
    val strings = LocalStrings.current
    val scope = rememberCoroutineScope()
    var email by rememberSaveable { mutableStateOf("") }
    var name by rememberSaveable { mutableStateOf("") }
    var role by rememberSaveable { mutableStateOf("user") }
    var days by rememberSaveable { mutableStateOf("7") }
    var busy by remember { mutableStateOf(false) }
    var failure by remember { mutableStateOf<String?>(null) }

    AppAlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(strings.adminInviteNew) },
        text = {
            Column(
                Modifier.verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                OutlinedTextField(value = email, onValueChange = { email = it }, singleLine = true, label = { Text(strings.email) })
                OutlinedTextField(value = name, onValueChange = { name = it }, singleLine = true, keyboardOptions = WordsKeyboardOptions, label = { Text(strings.adminInviteName) })
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    AdminChip(strings.adminRoleUser, role == "user") { role = "user" }
                    AdminChip(strings.adminRoleAdmin, role == "admin") { role = "admin" }
                }
                OutlinedTextField(
                    value = days,
                    onValueChange = { days = it.filter(Char::isDigit).take(3) },
                    singleLine = true,
                    label = { Text(strings.adminInviteDays) },
                )
                failure?.let { Text(it, color = LocalPalette.current.destructive, fontSize = 11.sp) }
            }
        },
        confirmButton = {
            DialogConfirmButton(
                label = strings.confirm,
                enabled = Invitations.isSubmittable(email, name) && !busy,
                onClick = {
                    busy = true
                    failure = null
                    scope.launch {
                        runCatching {
                            api.adminCreateInvitation(
                                AdminInvitationCreateBody(
                                    email = email.trim(),
                                    name = name.trim(),
                                    role = role,
                                    delivery = "link",
                                    expiresInDays = days.toIntOrNull(),
                                    locale = locale,
                                ),
                            )
                        }.onSuccess(onCreated)
                            .onFailure { failure = adminMessage(it, strings) }
                        busy = false
                    }
                },
            )
        },
        dismissButton = { DialogDismissButton(strings.cancel, onClick = onDismiss) },
    )
}
