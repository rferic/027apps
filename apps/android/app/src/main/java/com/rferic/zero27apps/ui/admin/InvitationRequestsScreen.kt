package com.rferic.zero27apps.ui.admin

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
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
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.rferic.zero27apps.data.AdminInvitationRequestDto
import com.rferic.zero27apps.data.ApiClient
import com.rferic.zero27apps.ui.components.AppAlertDialog
import com.rferic.zero27apps.ui.components.DialogConfirmButton
import com.rferic.zero27apps.ui.components.DialogDismissButton
import com.rferic.zero27apps.ui.components.LoadingState
import com.rferic.zero27apps.ui.components.SelectableText
import com.rferic.zero27apps.ui.components.SentencesKeyboardOptions
import com.rferic.zero27apps.ui.i18n.LocalStrings
import com.rferic.zero27apps.ui.theme.LocalPalette
import kotlinx.coroutines.launch

/**
 * Peticiones: people asking for invitation quota. Approving grants the amount;
 * rejecting needs a reason, because the requester reads it.
 */
@Composable
fun InvitationRequestsScreen(
    api: ApiClient,
    onBack: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val palette = LocalPalette.current
    val strings = LocalStrings.current
    val scope = rememberCoroutineScope()

    var requests by remember { mutableStateOf<List<AdminInvitationRequestDto>>(emptyList()) }
    var loading by remember { mutableStateOf(true) }
    var error by remember { mutableStateOf<String?>(null) }

    suspend fun reload() {
        loading = true
        runCatching { api.adminInvitationRequests("pending") }
            .onSuccess { requests = it }
            .onFailure { error = adminMessage(it, strings) }
        loading = false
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
            SelectableText(strings.adminRequests, fontSize = 18.sp, fontWeight = FontWeight.SemiBold)
        }

        when {
            error != null -> SelectableText(error!!, color = palette.destructive, fontSize = 12.sp, modifier = Modifier.padding(16.dp))
            loading || requests.isEmpty() -> LoadingState(loading = loading, empty = strings.adminRequestsEmpty)
            else -> LazyColumn(
                Modifier.fillMaxSize().padding(horizontal = 16.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
                contentPadding = PaddingValues(bottom = 24.dp),
            ) {
                items(requests, key = { it.id }) { request ->
                    RequestRow(
                        request = request,
                        onApprove = {
                            scope.launch {
                                runCatching { api.adminApproveInvitationRequest(request.id, AdminHome.approveAmount(request)) }
                                    .onFailure { error = adminMessage(it, strings) }
                                reload()
                            }
                        },
                        onReject = { reason ->
                            scope.launch {
                                runCatching { api.adminRejectInvitationRequest(request.id, reason) }
                                    .onFailure { error = adminMessage(it, strings) }
                                reload()
                            }
                        },
                    )
                }
            }
        }
    }
}

@Composable
private fun RequestRow(
    request: AdminInvitationRequestDto,
    onApprove: () -> Unit,
    onReject: (String) -> Unit,
) {
    val palette = LocalPalette.current
    val strings = LocalStrings.current
    var rejecting by remember { mutableStateOf(false) }
    var reason by rememberSaveable { mutableStateOf("") }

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
                SelectableText(AdminHome.who(request), fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
                SelectableText(
                    "+${request.amount}" + (request.reason?.takeIf { it.isNotBlank() }?.let { " · $it" } ?: ""),
                    fontSize = 11.sp,
                    color = palette.mutedForeground,
                )
            }
            TextButton(onClick = onApprove) { Text(strings.adminRequestApprove) }
            TextButton(onClick = { rejecting = true }) {
                Text(strings.adminRequestReject, color = palette.destructive)
            }
        }
    }

    if (rejecting) {
        AppAlertDialog(
            onDismissRequest = { rejecting = false },
            title = { SelectableText(strings.adminRequestReject) },
            text = {
                OutlinedTextField(
                    value = reason,
                    onValueChange = { reason = it },
                    singleLine = false,
                    keyboardOptions = SentencesKeyboardOptions,
                    label = { Text(strings.adminRequestReason) },
                )
            },
            confirmButton = {
                DialogConfirmButton(
                    label = strings.adminRequestReject,
                    enabled = AdminHome.canReject(reason),
                    destructive = true,
                    onClick = { rejecting = false; onReject(reason.trim()) },
                )
            },
            dismissButton = { DialogDismissButton(strings.cancel, onClick = { rejecting = false }) },
        )
    }
}
