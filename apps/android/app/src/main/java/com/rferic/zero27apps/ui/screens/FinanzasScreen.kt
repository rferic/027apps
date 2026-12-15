package com.rferic.zero27apps.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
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
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.rferic.zero27apps.data.ApiClient
import com.rferic.zero27apps.data.ApiException
import com.rferic.zero27apps.data.FinanzasAccountDto
import com.rferic.zero27apps.data.FinanzasCatalogueDto
import com.rferic.zero27apps.data.FinanzasImportDto
import com.rferic.zero27apps.data.FinanzasMemberDto
import com.rferic.zero27apps.ui.components.AppAlertDialog
import com.rferic.zero27apps.ui.components.AppSheet
import com.rferic.zero27apps.ui.components.LoadingIndicator
import com.rferic.zero27apps.ui.components.ModuleLogo
import com.rferic.zero27apps.ui.i18n.LocalStrings
import com.rferic.zero27apps.ui.i18n.Strings
import com.rferic.zero27apps.ui.theme.LocalPalette
import kotlinx.coroutines.launch

internal enum class FinanzasTab(val key: String, val label: (Strings) -> String) {
    HOME("home", { it.finanzasTabHome }),
    MOVEMENTS("movements", { it.finanzasTabMovements }),
    IMPORT("import", { it.finanzasTabImport }),
    REPORT("report", { it.finanzasTabReport }),
    MEMBERS("members", { it.finanzasTabMembers }),
}

@Composable
fun FinanzasScreen(
    api: ApiClient,
    userId: String?,
    locale: String,
    moduleName: String = "Finanzas",
    moduleIconUrl: String? = null,
    moduleIconHeaders: Map<String, String> = emptyMap(),
    onBack: () -> Unit,
    startAction: String? = null,
    onStartConsumed: () -> Unit = {},
) {
    val palette = LocalPalette.current
    val strings = LocalStrings.current
    val scope = rememberCoroutineScope()
    val vm = remember(userId) { FinanzasViewModel() }
    var tabKey by rememberSaveable { mutableStateOf(FinanzasTab.HOME.key) }
    val currentTab = FinanzasTab.entries.firstOrNull { it.key == tabKey } ?: FinanzasTab.HOME
    var accountPicker by remember { mutableStateOf(false) }

    LaunchedEffect(startAction) {
        if (startAction == "finanzas_import" || startAction == "import") {
            tabKey = FinanzasTab.IMPORT.key
            onStartConsumed()
        }
    }

    LaunchedEffect(Unit) {
        vm.loading = true
        vm.error = null
        try {
            val response = api.finanzasAccounts()
            vm.accounts = response.accounts
            vm.envelopes = response.envelopes
            if (vm.selectedAccountId == null || response.accounts.none { it.id == vm.selectedAccountId }) {
                vm.selectedAccountId = response.accounts.firstOrNull()?.id
            }
            vm.catalogue = runCatching { api.finanzasCatalogue(locale) }
                .getOrDefault(FinanzasCatalogueDto())
            val accountId = vm.selectedAccountId
            if (accountId != null) {
                vm.imports = runCatching { api.finanzasImports(accountId) }.getOrDefault(emptyList())
                vm.members = runCatching { api.finanzasMembers(accountId) }.getOrDefault(emptyList())
            }
        } catch (cause: Throwable) {
            vm.error = finanzasErrorText(cause, strings)
        } finally {
            vm.loading = false
        }
    }

    fun chooseAccount(accountId: String) {
        vm.selectAccount(accountId)
        accountPicker = false
        vm.members = emptyList()
        vm.imports = emptyList()
        scope.launch {
            vm.error = null
            runCatching { api.finanzasImports(accountId) }
                .onSuccess { vm.imports = it }
                .onFailure { vm.error = finanzasErrorText(it, strings) }
            runCatching { api.finanzasMembers(accountId) }
                .onSuccess { vm.members = it }
        }
    }

    Column(modifier = Modifier.fillMaxSize().padding(horizontal = 20.dp)) {
        Row(
            modifier = Modifier.fillMaxWidth().padding(top = 4.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            IconButton(onClick = onBack) {
                Icon(
                    Icons.AutoMirrored.Filled.ArrowBack,
                    contentDescription = strings.back,
                    tint = palette.foreground,
                )
            }
            ModuleLogo(
                url = moduleIconUrl,
                headers = moduleIconHeaders,
                size = 30.dp,
                fallback = moduleName,
            )
            Spacer(Modifier.width(10.dp))
            Text(
                moduleName.ifBlank { strings.finanzasTitle },
                fontSize = 20.sp,
                fontWeight = FontWeight.Bold,
                modifier = Modifier.weight(1f),
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }

        val selected = vm.selectedAccount
        if (vm.accounts.isNotEmpty()) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clickable { accountPicker = true }
                    .padding(vertical = 6.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    strings.finanzasAccountSelector,
                    fontSize = 11.sp,
                    color = palette.mutedForeground,
                )
                Spacer(Modifier.width(8.dp))
                Text(
                    selected?.name ?: "—",
                    fontSize = 13.sp,
                    fontWeight = FontWeight.SemiBold,
                    modifier = Modifier.weight(1f),
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                Text("▾", fontSize = 13.sp, color = palette.mutedForeground)
            }
        }

        Row(
            modifier = Modifier
                .fillMaxWidth()
                .horizontalScroll(rememberScrollState())
                .padding(vertical = 6.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            for (tab in FinanzasTab.entries) {
                val active = tab == currentTab
                Text(
                    tab.label(strings),
                    fontSize = 12.sp,
                    fontWeight = if (active) FontWeight.SemiBold else FontWeight.Normal,
                    color = if (active) palette.accentForeground else palette.foreground,
                    modifier = Modifier
                        .background(
                            if (active) palette.accent else palette.surface,
                            RoundedCornerShape(999.dp),
                        )
                        .border(
                            1.dp,
                            if (active) palette.accent else palette.border,
                            RoundedCornerShape(999.dp),
                        )
                        .clickable { tabKey = tab.key }
                        .padding(horizontal = 14.dp, vertical = 8.dp),
                )
            }
        }

        Box(modifier = Modifier.fillMaxSize()) {
            if (vm.loading && vm.accounts.isEmpty()) {
                Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                    LoadingIndicator()
                }
            } else {
                when (currentTab) {
                    FinanzasTab.HOME -> FinanzasOverviewContent(
                        api = api,
                        vm = vm,
                        strings = strings,
                        locale = locale,
                        onChooseAccount = ::chooseAccount,
                        onImport = { tabKey = FinanzasTab.IMPORT.key },
                        onMovements = { tabKey = FinanzasTab.MOVEMENTS.key },
                    )
                    FinanzasTab.MEMBERS -> FinanzasMembersContent(
                        api = api,
                        vm = vm,
                        userId = userId,
                        strings = strings,
                        onAccountChanged = { chooseAccount(it) },
                    )
                    FinanzasTab.IMPORT -> FinanzasImportContent(
                        api = api,
                        vm = vm,
                        strings = strings,
                        locale = locale,
                        onViewMovements = { tabKey = FinanzasTab.MOVEMENTS.key },
                    )
                    FinanzasTab.MOVEMENTS -> FinanzasMovementsContent(
                        api = api,
                        vm = vm,
                        strings = strings,
                        locale = locale,
                    )
                    FinanzasTab.REPORT -> FinanzasReportContent(
                        api = api,
                        vm = vm,
                        strings = strings,
                        locale = locale,
                    )
                }
            }
        }
    }

    if (accountPicker) {
        FinanzasPickerSheet(
            title = strings.finanzasAccountSelector,
            options = vm.accounts.map { it.id to it.name },
            selectedKey = vm.selectedAccountId,
            onSelect = { chooseAccount(it) },
            onDismiss = { accountPicker = false },
        )
    }
}

@Composable
private fun FinanzasOverviewContent(
    api: ApiClient,
    vm: FinanzasViewModel,
    strings: Strings,
    locale: String,
    onChooseAccount: (String) -> Unit,
    onImport: () -> Unit,
    onMovements: () -> Unit,
) {
    val palette = LocalPalette.current
    Column(
        modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(vertical = 8.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        vm.error?.let { error ->
            FinanzasErrorBanner(error)
            TextButton(onClick = { vm.error = null }) { Text(strings.close) }
        }
        if (vm.accounts.isEmpty()) {
            FinanzasCard {
                Text(strings.finanzasNoAccounts, fontSize = 13.sp, color = palette.mutedForeground)
            }
            return@Column
        }

        val selected = vm.selectedAccount
        FinanzasSectionTitle(strings.finanzasAccounts)
        for (account in vm.accounts) {
            val active = account.id == selected?.id
            FinanzasCard(onClick = { onChooseAccount(account.id) }) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(
                        account.name,
                        fontSize = 15.sp,
                        fontWeight = FontWeight.Bold,
                        modifier = Modifier.weight(1f),
                    )
                    FinanzasPill(
                        finanzasRoleLabel(account.effectiveRole, strings),
                        if (active) palette.accent else palette.muted,
                        if (active) palette.accentForeground else palette.mutedForeground,
                    )
                }
                Text(
                    account.baseCurrency,
                    fontSize = 11.sp,
                    color = palette.mutedForeground,
                )
                if (account.bankAccounts.isEmpty()) {
                    Text(
                        strings.finanzasNoBankAccounts,
                        fontSize = 12.sp,
                        color = palette.mutedForeground,
                    )
                } else {
                    for (bank in account.bankAccounts) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Text(
                                bank.name,
                                fontSize = 13.sp,
                                fontWeight = FontWeight.SemiBold,
                                modifier = Modifier.weight(1f),
                            )
                            Text(
                                listOfNotNull(
                                    bank.institution,
                                    bank.ibanLast4?.let { "····$it" },
                                ).joinToString(" · "),
                                fontSize = 11.sp,
                                color = palette.mutedForeground,
                            )
                        }
                    }
                }
            }
        }

        if (selected != null) {
            val role = selected.effectiveRole
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                Button(onClick = onImport, modifier = Modifier.weight(1f)) {
                    Text(strings.finanzasTabImport, fontSize = 13.sp)
                }
                TextButton(onClick = onMovements, modifier = Modifier.weight(1f)) {
                    Text(strings.finanzasTabMovements, fontSize = 13.sp)
                }
            }
            Text(
                finanzasRoleLabel(role, strings),
                fontSize = 11.sp,
                color = palette.mutedForeground,
            )
        }

        FinanzasSectionTitle(strings.finanzasMembersTitle)
        FinanzasCard {
            if (vm.members.isEmpty()) {
                Text(
                    strings.finanzasMembersRole
                        .replace("{count}", "0")
                        .replace("{role}", finanzasRoleLabel(selected?.effectiveRole ?: "member", strings)),
                    fontSize = 12.sp,
                    color = palette.mutedForeground,
                )
            }
            for (member in vm.members) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        Text(
                            member.displayName.ifBlank { member.email ?: member.id.take(8) },
                            fontSize = 13.sp,
                            fontWeight = FontWeight.SemiBold,
                        )
                        member.email?.let { email ->
                            Text(email, fontSize = 11.sp, color = palette.mutedForeground)
                        }
                    }
                    FinanzasPill(
                        finanzasRoleLabel(member.role, strings),
                        palette.muted,
                        palette.mutedForeground,
                    )
                }
            }
        }

        FinanzasSectionTitle(strings.finanzasRecentImports)
        FinanzasCard {
            if (vm.imports.isEmpty()) {
                Text(strings.finanzasNoImports, fontSize = 12.sp, color = palette.mutedForeground)
            } else {
                for (item in vm.imports.take(5)) {
                    ImportRow(item, strings, locale, palette.mutedForeground, palette)
                }
            }
            Text(strings.finanzasNotStored, fontSize = 11.sp, color = palette.mutedForeground)
        }
        Spacer(Modifier.height(16.dp))
    }
}

@Composable
private fun ImportRow(
    item: FinanzasImportDto,
    strings: Strings,
    locale: String,
    muted: androidx.compose.ui.graphics.Color,
    palette: com.rferic.zero27apps.ui.theme.Palette,
) {
    Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(
                strings.finanzasPeriod
                    .replace("{from}", formatDay(item.periodStart, locale))
                    .replace("{to}", formatDay(item.periodEnd, locale)),
                fontSize = 12.sp,
                fontWeight = FontWeight.SemiBold,
                modifier = Modifier.weight(1f),
            )
            FinanzasPill(
                when {
                    item.checksumOk == true -> strings.finanzasChecksumOk
                    item.checksumAckReason != null || item.checksumOk == false -> strings.finanzasChecksumAck
                    else -> strings.finanzasChecksumAck
                },
                if (item.checksumOk == true) palette.successSubtle else palette.muted,
                if (item.checksumOk == true) palette.success else muted,
            )
        }
        Text(
            strings.finanzasImportSummary
                .replace("{created}", item.movementsCreated.toString())
                .replace("{skipped}", item.movementsSkipped.toString()),
            fontSize = 11.sp,
            color = muted,
        )
    }
}

@Composable
private fun FinanzasMembersContent(
    api: ApiClient,
    vm: FinanzasViewModel,
    userId: String?,
    strings: Strings,
    onAccountChanged: (String) -> Unit,
) {
    val palette = LocalPalette.current
    val scope = rememberCoroutineScope()
    val account = vm.selectedAccount
    var email by remember { mutableStateOf("") }
    var role by remember { mutableStateOf("member") }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var notice by remember { mutableStateOf<String?>(null) }
    var rolePickerFor by remember { mutableStateOf<FinanzasMemberDto?>(null) }
    var removeCandidate by remember { mutableStateOf<FinanzasMemberDto?>(null) }
    var confirmLeave by remember { mutableStateOf(false) }
    val isOwner = account?.effectiveRole == "owner"
    val me = vm.members.firstOrNull { it.userId == userId }

    fun loadMembers(accountId: String) {
        scope.launch {
            vm.membersLoading = true
            runCatching { api.finanzasMembers(accountId) }
                .onSuccess { vm.members = it }
                .onFailure { error = finanzasErrorText(it, strings) }
            vm.membersLoading = false
        }
    }

    LaunchedEffect(account?.id) {
        if (account != null && vm.members.isEmpty()) loadMembers(account.id)
    }
    if (account == null) {
        FinanzasCard(modifier = Modifier.padding(vertical = 8.dp)) {
            Text(strings.finanzasNoAccounts, fontSize = 13.sp, color = palette.mutedForeground)
        }
        return
    }

    Column(
        modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(vertical = 8.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        error?.let { FinanzasErrorBanner(it) }
        notice?.let { message ->
            FinanzasNoticeBanner(message)
            TextButton(onClick = { notice = null }) { Text(strings.close) }
        }

        if (isOwner) {
            FinanzasSectionTitle(strings.finanzasAddMember)
            FinanzasCard {
                OutlinedTextField(
                    value = email,
                    onValueChange = { email = it },
                    label = { Text(strings.finanzasEmail) },
                    singleLine = true,
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email),
                    modifier = Modifier.fillMaxWidth(),
                )
                Row(
                    modifier = Modifier.horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    for (value in listOf("member", "owner", "viewer")) {
                        FinanzasChoiceChip(
                            finanzasRoleLabel(value, strings),
                            selected = role == value,
                        ) { role = value }
                    }
                }
                Button(
                    onClick = {
                        val trimmed = email.trim()
                        if (trimmed.isEmpty() || busy) return@Button
                        busy = true
                        error = null
                        notice = null
                        scope.launch {
                            runCatching { api.finanzasInviteMember(account.id, trimmed, role) }
                                .onSuccess {
                                    notice = strings.finanzasInviteGeneric
                                    email = ""
                                    loadMembers(account.id)
                                }
                                .onFailure { error = finanzasErrorText(it, strings) }
                            busy = false
                        }
                    },
                    enabled = email.isNotBlank() && !busy,
                    modifier = Modifier.fillMaxWidth(),
                ) { Text(strings.finanzasAddMember) }
            }
        }

        FinanzasSectionTitle(strings.finanzasMembersTitle)
        FinanzasCard {
            if (vm.membersLoading && vm.members.isEmpty()) {
                LoadingIndicator()
            }
            for (member in vm.members) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            Text(
                                member.displayName.ifBlank { member.email ?: "—" },
                                fontSize = 13.sp,
                                fontWeight = FontWeight.SemiBold,
                            )
                            if (member.userId != null && member.userId == userId) {
                                FinanzasPill(strings.finanzasYou, palette.accent.copy(alpha = 0.14f), palette.accent)
                            }
                        }
                        member.email?.let { Text(it, fontSize = 11.sp, color = palette.mutedForeground) }
                    }
                    FinanzasPill(
                        finanzasRoleLabel(member.role, strings),
                        palette.muted,
                        palette.mutedForeground,
                    )
                    if (isOwner) {
                        TextButton(onClick = { rolePickerFor = member }) {
                            Text(strings.edit, fontSize = 11.sp)
                        }
                        if (member.id != me?.id) {
                            TextButton(onClick = { removeCandidate = member }) {
                                Text(strings.remove, fontSize = 11.sp, color = palette.destructive)
                            }
                        }
                    }
                }
            }
        }

        if (account.effectiveRole != "viewer") {
            TextButton(
                onClick = { confirmLeave = true },
                modifier = Modifier.fillMaxWidth(),
            ) {
                Text(strings.finanzasLeaveAccount, color = palette.destructive)
            }
        }
        Spacer(Modifier.height(16.dp))
    }

    rolePickerFor?.let { member ->
        FinanzasPickerSheet(
            title = strings.finanzasChangeRole,
            subtitle = member.displayName.ifBlank { member.email },
            options = listOf("owner", "member", "viewer").map { it to finanzasRoleLabel(it, strings) },
            selectedKey = member.role,
            onSelect = { nextRole ->
                rolePickerFor = null
                if (nextRole != member.role) {
                    busy = true
                    error = null
                    scope.launch {
                        runCatching { api.finanzasChangeRole(account.id, member.id, nextRole) }
                            .onSuccess { notice = strings.finanzasSaved; loadMembers(account.id) }
                            .onFailure { error = finanzasErrorText(it, strings) }
                        busy = false
                    }
                }
            },
            onDismiss = { rolePickerFor = null },
        )
    }

    removeCandidate?.let { member ->
        AppAlertDialog(
            onDismissRequest = { removeCandidate = null },
            title = { Text(strings.finanzasMembersTitle) },
            text = { Text(strings.finanzasRemoveConfirm) },
            confirmButton = {
                TextButton(
                    onClick = {
                        removeCandidate = null
                        error = null
                        scope.launch {
                            runCatching { api.finanzasRemoveMember(account.id, member.id) }
                                .onSuccess { notice = strings.finanzasSaved; loadMembers(account.id) }
                                .onFailure { error = finanzasErrorText(it, strings) }
                        }
                    },
                ) { Text(strings.remove, color = palette.destructive) }
            },
            dismissButton = {
                TextButton(onClick = { removeCandidate = null }) { Text(strings.cancel) }
            },
        )
    }

    if (confirmLeave) {
        AppAlertDialog(
            onDismissRequest = { confirmLeave = false },
            title = { Text(strings.finanzasLeaveAccount) },
            text = { Text(strings.finanzasLeaveConfirm) },
            confirmButton = {
                TextButton(
                    onClick = {
                        confirmLeave = false
                        error = null
                        scope.launch {
                            runCatching { api.finanzasLeaveAccount(account.id) }
                                .onSuccess {
                                    val next = vm.accounts.firstOrNull { it.id != account.id }
                                    vm.accounts = vm.accounts.filterNot { it.id == account.id }
                                    if (next != null) onAccountChanged(next.id) else vm.selectedAccountId = null
                                }
                                .onFailure { error = finanzasErrorText(it, strings) }
                        }
                    },
                ) { Text(strings.finanzasLeaveAccount, color = palette.destructive) }
            },
            dismissButton = {
                TextButton(onClick = { confirmLeave = false }) { Text(strings.cancel) }
            },
        )
    }
}
