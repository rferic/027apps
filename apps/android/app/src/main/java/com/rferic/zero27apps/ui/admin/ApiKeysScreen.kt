package com.rferic.zero27apps.ui.admin

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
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
import androidx.compose.material3.Checkbox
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
import com.rferic.zero27apps.data.AdminApiKeyCreateBody
import com.rferic.zero27apps.data.AdminApiKeyDto
import com.rferic.zero27apps.data.AdminApiKeyScopesDto
import com.rferic.zero27apps.data.ApiClient
import com.rferic.zero27apps.ui.components.AppAlertDialog
import com.rferic.zero27apps.ui.components.DialogConfirmButton
import com.rferic.zero27apps.ui.components.DialogDismissButton
import com.rferic.zero27apps.ui.components.LoadingState
import com.rferic.zero27apps.ui.components.SelectableText
import com.rferic.zero27apps.ui.components.SentencesKeyboardOptions
import com.rferic.zero27apps.ui.i18n.LocalStrings
import com.rferic.zero27apps.ui.theme.LocalPalette
import java.time.ZoneId
import java.util.Locale
import kotlinx.coroutines.launch

/**
 * Claves API: the list with the prefix only, creation with the allowlist the
 * Core publishes (never a copy), and the secret shown exactly once.
 */
@Composable
fun ApiKeysScreen(
    api: ApiClient,
    callerRole: String?,
    onBack: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val palette = LocalPalette.current
    val strings = LocalStrings.current
    val scope = rememberCoroutineScope()

    var keys by remember { mutableStateOf<List<AdminApiKeyDto>>(emptyList()) }
    var scopes by remember { mutableStateOf(AdminApiKeyScopesDto()) }
    var loading by remember { mutableStateOf(true) }
    var error by remember { mutableStateOf<String?>(null) }
    var creating by remember { mutableStateOf(false) }
    var secret by remember { mutableStateOf<String?>(null) }

    suspend fun reload() {
        loading = true
        error = null
        runCatching { api.adminApiKeys() }
            .onSuccess { keys = it }
            .onFailure { error = adminMessage(it, strings) }
        loading = false
    }

    LaunchedEffect(Unit) {
        runCatching { api.adminApiKeyScopes() }.onSuccess { scopes = it }
        reload()
    }

    AdminFrame(modifier = modifier) {
        Row(
            modifier = Modifier.fillMaxWidth().padding(start = 4.dp, end = 16.dp, top = 4.dp, bottom = 4.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            IconButton(onClick = onBack) {
                Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = strings.back, tint = palette.foreground)
            }
            SelectableText(strings.adminKeys, fontSize = 18.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.weight(1f))
            TextButton(onClick = { creating = true }, modifier = Modifier.heightIn(min = 44.dp)) {
                Text(strings.adminKeyNew)
            }
        }

        when {
            error != null -> SelectableText(error!!, color = palette.destructive, fontSize = 12.sp, modifier = Modifier.padding(16.dp))
            loading || keys.isEmpty() -> LoadingState(loading = loading, empty = strings.adminKeysEmpty)
            else -> LazyColumn(
                Modifier.fillMaxSize().padding(horizontal = 16.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
                contentPadding = PaddingValues(bottom = 24.dp),
            ) {
                items(keys, key = { it.id }) { key ->
                    ApiKeyRow(
                        key = key,
                        onRevoke = {
                            scope.launch {
                                runCatching { api.adminRevokeApiKey(key.id) }
                                    .onFailure { error = adminMessage(it, strings) }
                                reload()
                            }
                        },
                    )
                }
            }
        }
    }

    if (creating) {
        CreateApiKeyDialog(
            api = api,
            scopes = scopes,
            callerRole = callerRole,
            onDismiss = { creating = false },
            onCreated = { created ->
                creating = false
                secret = created.secret
                scope.launch { reload() }
            },
        )
    }

    secret?.let { value ->
        ShowSecretDialog(secret = value, onDismiss = { secret = null })
    }
}

@Composable
private fun ApiKeyRow(key: AdminApiKeyDto, onRevoke: () -> Unit) {
    val palette = LocalPalette.current
    val strings = LocalStrings.current
    var confirming by remember { mutableStateOf(false) }

    Column(
        Modifier
            .fillMaxWidth()
            .background(palette.surface, RoundedCornerShape(16.dp))
            .border(1.dp, palette.border, RoundedCornerShape(16.dp))
            .padding(14.dp),
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                SelectableText(ApiKeys.display(key), fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
                SelectableText(
                    ApiKeys.meta(key, strings, Locale.getDefault(), ZoneId.systemDefault()),
                    fontSize = 11.sp,
                    color = palette.mutedForeground,
                )
            }
            if (ApiKeys.canRevoke(key)) {
                TextButton(onClick = { confirming = true }) {
                    Text(strings.adminRevoke, color = palette.destructive)
                }
            } else {
                SelectableText(strings.adminStatusRevoked, fontSize = 10.sp, color = palette.mutedForeground)
            }
        }
    }

    if (confirming) {
        AppAlertDialog(
            onDismissRequest = { confirming = false },
            title = { SelectableText(strings.adminRevoke) },
            text = { SelectableText(key.name) },
            confirmButton = {
                DialogConfirmButton(
                    label = strings.adminRevoke,
                    onClick = { confirming = false; onRevoke() },
                    destructive = true,
                )
            },
            dismissButton = { DialogDismissButton(strings.cancel, onClick = { confirming = false }) },
        )
    }
}

@Composable
private fun CreateApiKeyDialog(
    api: ApiClient,
    scopes: AdminApiKeyScopesDto,
    callerRole: String?,
    onDismiss: () -> Unit,
    onCreated: (com.rferic.zero27apps.data.AdminApiKeyCreatedDto) -> Unit,
) {
    val strings = LocalStrings.current
    val scope = rememberCoroutineScope()
    var name by rememberSaveable { mutableStateOf("") }
    var kind by rememberSaveable { mutableStateOf("delegated") }
    var chosen by remember { mutableStateOf(setOf<String>()) }
    var busy by remember { mutableStateOf(false) }
    var failure by remember { mutableStateOf<String?>(null) }

    val offered = ApiKeys.scopesFor(callerRole, kind, scopes)
    val grouped = ApiKeys.grouped(offered)

    AppAlertDialog(
        onDismissRequest = onDismiss,
        title = { SelectableText(strings.adminKeyNew) },
        text = {
            Column(
                Modifier.verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                OutlinedTextField(value = name, onValueChange = { name = it }, singleLine = true, keyboardOptions = SentencesKeyboardOptions, label = { Text(strings.adminInviteName) })
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    AdminChip(strings.adminKeyDelegated, kind == "delegated") {
                        kind = "delegated"
                        chosen = emptySet()
                    }
                    if (ApiKeys.canCreateService(callerRole)) {
                        AdminChip(strings.adminKeyService, kind == "service") {
                            kind = "service"
                            chosen = emptySet()
                        }
                    }
                }
                SelectableText(strings.adminKeyScopes, fontSize = 11.sp, fontWeight = FontWeight.SemiBold)
                for ((group, list) in grouped) {
                    SelectableText(group, fontSize = 10.sp, color = LocalPalette.current.mutedForeground)
                    for (item in list) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Checkbox(
                                checked = item in chosen,
                                onCheckedChange = { on ->
                                    chosen = if (on) chosen + item else chosen - item
                                },
                            )
                            SelectableText(item, fontSize = 11.sp)
                        }
                    }
                }
                failure?.let { SelectableText(it, color = LocalPalette.current.destructive, fontSize = 11.sp) }
            }
        },
        confirmButton = {
            DialogConfirmButton(
                label = strings.save,
                enabled = ApiKeys.canCreate(name, chosen) && !busy,
                onClick = {
                    busy = true
                    failure = null
                    scope.launch {
                        runCatching {
                            api.adminCreateApiKey(
                                AdminApiKeyCreateBody(
                                    kind = kind,
                                    name = name.trim(),
                                    scopes = chosen.toList().sorted(),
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

@Composable
private fun ShowSecretDialog(secret: String, onDismiss: () -> Unit) {
    val strings = LocalStrings.current
    val clipboard = LocalClipboardManager.current
    AppAlertDialog(
        onDismissRequest = onDismiss,
        title = { SelectableText(strings.adminKeyNew) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                SelectableText(strings.adminKeySecretOnce, fontSize = 12.sp)
                SelectableText(
                    secret,
                    fontSize = 11.sp,
                    modifier = Modifier
                        .fillMaxWidth()
                        .background(LocalPalette.current.muted, RoundedCornerShape(10.dp))
                        .padding(10.dp),
                )
                TextButton(onClick = {
                    clipboard.setText(AnnotatedString(secret))
                }) { Text(strings.adminCopy) }
            }
        },
        confirmButton = { DialogConfirmButton(strings.done, onClick = onDismiss) },
    )
}
