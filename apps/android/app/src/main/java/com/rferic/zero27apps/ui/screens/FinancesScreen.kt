package com.rferic.zero27apps.ui.screens

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Add
import androidx.compose.material3.Button
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Switch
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
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.viewmodel.compose.viewModel
import com.rferic.zero27apps.data.ApiClient
import com.rferic.zero27apps.data.ApiException
import com.rferic.zero27apps.data.FinancesAccountDto
import com.rferic.zero27apps.data.FinancesBankAccountDto
import com.rferic.zero27apps.data.FinancesCatalogueDto
import com.rferic.zero27apps.data.FinancesImportDto
import com.rferic.zero27apps.data.FinancesMemberDto
import com.rferic.zero27apps.ui.components.ActionDockRow
import com.rferic.zero27apps.ui.components.AppAlertDialog
import com.rferic.zero27apps.ui.components.AppSheet
import com.rferic.zero27apps.ui.components.DialogConfirmButton
import com.rferic.zero27apps.ui.components.DialogDismissButton
import com.rferic.zero27apps.ui.components.DockActionButton
import com.rferic.zero27apps.ui.components.LoadingIndicator
import com.rferic.zero27apps.ui.components.destructiveDockAction
import com.rferic.zero27apps.ui.components.ghostDockAction
import com.rferic.zero27apps.ui.components.primaryDockAction
import com.rferic.zero27apps.ui.components.secondaryDockAction
import com.rferic.zero27apps.ui.components.ModuleLogo
import com.rferic.zero27apps.ui.i18n.LocalStrings
import com.rferic.zero27apps.ui.i18n.Strings
import com.rferic.zero27apps.ui.theme.LocalPalette
import kotlinx.coroutines.launch

internal enum class FinancesTab(val key: String, val label: (Strings) -> String) {
    MOVEMENTS("movements", { it.financesTabMovements }),
    REPORT("report", { it.financesTabReport }),
    BUDGETS("budgets", { it.financesTabBudgets }),
    RECURRING("recurring", { it.financesTabRecurring }),
    BANK_ACCOUNTS("bank-accounts", { it.financesBankAccounts }),
    MEMBERS("members", { it.financesTabMembers }),
}

@Composable
fun FinancesScreen(
    api: ApiClient,
    userId: String?,
    locale: String,
    moduleName: String = "Finanzas",
    moduleIconUrl: String? = null,
    moduleIconHeaders: Map<String, String> = emptyMap(),
    onBack: () -> Unit,
    startAction: String? = null,
    onStartConsumed: () -> Unit = {},
    initialGroupId: String? = null,
    onInitialGroupConsumed: () -> Unit = {},
) {
    val palette = LocalPalette.current
    val strings = LocalStrings.current
    val scope = rememberCoroutineScope()
    val context = LocalContext.current
    // Activity-scoped so a pending extraction and its review survive rotation,
    // lock/background recreation and Activity recreation while the process lives.
    val vm: FinancesViewModel = viewModel(key = "finances-${userId.orEmpty()}")
    // The import flow is its own destination, not a module tab: a review or
    // extraction already in memory (re-entering the module, Activity
    // recreation) opens it directly so the spinner/review stays visible.
    var showImport by rememberSaveable {
        mutableStateOf(vm.review != null || vm.extracting || vm.extractError != null)
    }
    var tabKey by rememberSaveable { mutableStateOf(FinancesTab.MOVEMENTS.key) }
    val currentTab = FinancesTab.entries.firstOrNull { it.key == tabKey } ?: FinancesTab.MOVEMENTS
    val selected = vm.selectedAccount
    val importOpen = showImport && selected != null
    var showCreateAccount by remember { mutableStateOf(false) }
    var addBankFor by remember { mutableStateOf<FinancesAccountDto?>(null) }
    var showBankPicker by remember { mutableStateOf(false) }
    var loadAttempt by remember { mutableStateOf(0) }
    var loadFailed by remember { mutableStateOf(false) }

    fun attemptCloseImport() {
        // While extraction runs the blocking full-screen dialog owns Back.
        if (vm.extracting) return
        val activeReview = vm.review
        if (activeReview != null && activeReview.result == null) {
            // Back saves the review draft (resumable from Importar); only the
            // discard action inside the review deletes it.
            vm.leaveReviewKeepingDraft()
        } else if (activeReview != null) {
            vm.clearReview()
        }
        showImport = false
    }

    fun openImportForSelected() {
        if (vm.extracting) return
        val current = vm.selectedAccount
        if (vm.review == null && current != null) {
            vm.restoreReviewDraft(expectedAccountId = current.id)
        }
        showImport = true
    }

    LaunchedEffect(startAction) {
        if (startAction == "finances_import" || startAction == "import") {
            showImport = true
            onStartConsumed()
        }
    }

    BackHandler(enabled = importOpen && !vm.extracting) {
        attemptCloseImport()
    }
    // Finanzas root returns to Modules; inner list handlers are composed later and win first.
    BackHandler(enabled = !importOpen) {
        onBack()
    }

    LaunchedEffect(loadAttempt) {
        vm.loading = true
        vm.error = null
        loadFailed = false
        vm.attachDraftStore(context, userId)
        try {
            val response = api.financesAccounts()
            vm.accounts = response.accounts
            vm.envelopes = response.envelopes
            if (
                vm.selectedAccountId != null &&
                response.accounts.none { it.id == vm.selectedAccountId }
            ) {
                vm.leaveGroup()
            }
            // A review saved before leaving or closing the app resumes straight
            // from its group, unless another group was explicitly requested.
            val restoredDraft = vm.review == null &&
                vm.restoreReviewDraft(expectedAccountId = initialGroupId)
            if (restoredDraft) {
                val savedReview = vm.review
                val savedAccountId = savedReview?.accountId
                val accountExists = savedAccountId != null &&
                    response.accounts.any { it.id == savedAccountId }
                if (savedReview == null || savedAccountId == null || !accountExists) {
                    vm.clearReview()
                } else {
                    if (vm.selectedAccountId == null) vm.selectAccount(savedAccountId)
                    if (vm.selectedAccountId == savedAccountId) showImport = true
                }
            }
            if (
                vm.review != null &&
                response.accounts.none { it.id == vm.review?.accountId }
            ) {
                vm.clearReview()
                showImport = false
            }
            // No review draft: a saved extraction job (file, plan and finished
            // chunks) resumes straight away in its own group.
            if (vm.review == null && !vm.extracting) {
                val resumedAccount = vm.restorePendingExtraction(
                    api = api,
                    strings = strings,
                    context = context,
                    expectedAccountId = initialGroupId,
                )
                if (resumedAccount != null) {
                    if (response.accounts.any { it.id == resumedAccount }) {
                        if (vm.selectedAccountId == null) vm.selectAccount(resumedAccount)
                        if (vm.selectedAccountId == resumedAccount) showImport = true
                    } else {
                        vm.cancelExtraction()
                    }
                }
            }
            vm.catalogue = runCatching { api.financesCatalogue(locale) }
                .getOrDefault(FinancesCatalogueDto())
            vm.refreshDefaultCurrency(api)
            val accountId = vm.selectedAccountId
            if (accountId != null) {
                vm.imports = runCatching { api.financesImports(accountId) }.getOrDefault(emptyList())
                vm.members = runCatching { api.financesMembers(accountId) }.getOrDefault(emptyList())
                vm.selectBankAccount(vm.selectedBankAccountId)
            }
        } catch (cause: Throwable) {
            vm.error = financesErrorText(cause, strings)
            loadFailed = true
        } finally {
            vm.loading = false
        }
    }

    fun chooseAccount(accountId: String, resetTab: Boolean = true) {
        val entering = vm.selectedAccountId != accountId
        vm.selectAccount(accountId)
        if (entering && resetTab) tabKey = FinancesTab.MOVEMENTS.key
        showBankPicker = false
        vm.members = emptyList()
        vm.imports = emptyList()
        scope.launch {
            vm.error = null
            runCatching { api.financesImports(accountId) }
                .onSuccess { vm.imports = it }
                .onFailure { vm.error = financesErrorText(it, strings) }
            runCatching { api.financesMembers(accountId) }
                .onSuccess { vm.members = it }
        }
    }

    fun leaveToGroups() {
        showBankPicker = false
        showCreateAccount = false
        addBankFor = null
        showImport = false
        tabKey = FinancesTab.MOVEMENTS.key
        vm.error = null
        vm.leaveGroup()
    }

    fun onAccountCreated(account: FinancesAccountDto) {
        showCreateAccount = false
        vm.error = null
        scope.launch {
            runCatching { vm.refreshAccounts(api, selectAccountId = account.id) }
                .onFailure { vm.applyCreatedAccount(account) }
            chooseAccount(vm.selectedAccountId ?: account.id)
        }
    }

    fun onBankAccountCreated(accountId: String, bank: FinancesBankAccountDto) {
        addBankFor = null
        scope.launch {
            runCatching { vm.refreshAccounts(api, selectAccountId = accountId) }
                .onFailure { vm.applyCreatedBankAccount(accountId, bank) }
        }
    }

    LaunchedEffect(initialGroupId, vm.accounts) {
        val wanted = initialGroupId
        if (wanted != null && vm.accounts.any { it.id == wanted }) {
            if (vm.selectedAccountId != wanted) chooseAccount(wanted, resetTab = false)
            onInitialGroupConsumed()
        }
    }

    fun toggleBankReminder(account: FinancesAccountDto, bank: FinancesBankAccountDto, enabled: Boolean) {
        vm.error = null
        scope.launch {
            runCatching { api.financesSetBankAccountReminder(account.id, bank.id, enabled) }
                .onSuccess { updated -> vm.applyCreatedBankAccount(account.id, updated) }
                .onFailure { vm.error = financesErrorText(it, strings) }
        }
    }

    Column(modifier = Modifier.fillMaxSize().padding(horizontal = 20.dp)) {
        Row(
            modifier = Modifier.fillMaxWidth().padding(top = 4.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            IconButton(onClick = if (importOpen) ::attemptCloseImport else onBack) {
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
                moduleName.ifBlank { strings.financesTitle },
                fontSize = 20.sp,
                fontWeight = FontWeight.Bold,
                modifier = Modifier.weight(1f),
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }

        // Inside a group the module shows its group row, tabs and the general
        // "Import statement" action. The import destination is its own subpage:
        // during an in-memory review it keeps only the compact module header
        // (the review owns its discard action), and its upload/result states
        // keep the header with Back and no tabs row.
        if (selected != null && !importOpen) {
            Row(
                modifier = Modifier.fillMaxWidth().padding(vertical = 2.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    selected.name,
                    fontSize = 15.sp,
                    fontWeight = FontWeight.SemiBold,
                    modifier = Modifier.weight(1f),
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(2.dp),
                ) {
                    TextButton(
                        onClick = { openImportForSelected() },
                        modifier = Modifier.testTag("finances-open-import"),
                        contentPadding = PaddingValues(horizontal = 8.dp, vertical = 4.dp),
                    ) {
                        Icon(
                            Icons.Filled.Add,
                            contentDescription = null,
                            modifier = Modifier.size(15.dp),
                        )
                        Spacer(Modifier.width(4.dp))
                        Text(
                            strings.financesTabImport,
                            fontSize = 12.sp,
                            fontWeight = FontWeight.SemiBold,
                            maxLines = 1,
                        )
                    }
                    TextButton(
                        onClick = ::leaveToGroups,
                        modifier = Modifier.testTag("finances-change-group"),
                        contentPadding = PaddingValues(horizontal = 8.dp, vertical = 4.dp),
                    ) {
                        Text(strings.financesChangeGroup, fontSize = 12.sp, maxLines = 1)
                    }
                }
            }
            // One single sliding row: the module tabs never wrap onto a second
            // line; the row scrolls horizontally when they don't fit.
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .horizontalScroll(rememberScrollState())
                    .padding(vertical = 4.dp),
                horizontalArrangement = Arrangement.spacedBy(6.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                for (tab in FinancesTab.entries) {
                    val active = tab == currentTab
                    Text(
                        tab.label(strings),
                        fontSize = 11.sp,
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
                            .testTag("finances-tab-${tab.key}")
                            .padding(horizontal = 11.dp, vertical = 5.dp),
                    )
                }
            }
            val bankFilterTab =
                currentTab == FinancesTab.REPORT ||
                    currentTab == FinancesTab.MOVEMENTS ||
                    currentTab == FinancesTab.RECURRING ||
                    currentTab == FinancesTab.BUDGETS
            if (bankFilterTab && selected.bankAccounts.size > 1) {
                FinancesSelectField(
                    label = strings.financesBankAccount,
                    value = vm.selectedBankAccount?.name ?: strings.financesAllBankAccounts,
                    onClick = { showBankPicker = true },
                    modifier = Modifier.padding(bottom = 6.dp),
                    testTag = "finances-bank-filter",
                )
            }
        }

        Box(modifier = Modifier.fillMaxSize()) {
            if (vm.loading && vm.accounts.isEmpty()) {
                Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                    LoadingIndicator()
                }
            } else if (loadFailed && vm.accounts.isEmpty()) {
                FinancesLoadErrorContent(
                    message = vm.error ?: strings.financesErrorGeneric,
                    strings = strings,
                    onRetry = {
                        vm.error = null
                        vm.loading = true
                        loadFailed = false
                        loadAttempt += 1
                    },
                )
            } else if (selected == null) {
                FinancesGroupsContent(
                    vm = vm,
                    strings = strings,
                    onNewAccount = { showCreateAccount = true },
                    onChooseAccount = ::chooseAccount,
                )
            } else if (importOpen) {
                FinancesImportContent(
                    api = api,
                    vm = vm,
                    strings = strings,
                    locale = locale,
                    onViewMovements = {
                        showImport = false
                        tabKey = FinancesTab.MOVEMENTS.key
                    },
                    onViewBudgets = {
                        showImport = false
                        tabKey = FinancesTab.BUDGETS.key
                    },
                )
            } else {
                when (currentTab) {
                    FinancesTab.BANK_ACCOUNTS -> FinancesBankAccountsContent(
                        vm = vm,
                        strings = strings,
                        onAddBankAccount = { addBankFor = it },
                        onToggleBankReminder = ::toggleBankReminder,
                        onMovements = { tabKey = FinancesTab.MOVEMENTS.key },
                        onReport = { tabKey = FinancesTab.REPORT.key },
                    )
                    FinancesTab.MEMBERS -> FinancesMembersContent(
                        api = api,
                        vm = vm,
                        userId = userId,
                        strings = strings,
                        onLeaveGroup = ::leaveToGroups,
                    )
                    FinancesTab.MOVEMENTS -> FinancesMovementsContent(
                        api = api,
                        vm = vm,
                        strings = strings,
                        locale = locale,
                    )
                    FinancesTab.RECURRING -> FinancesRecurringContent(
                        api = api,
                        vm = vm,
                        strings = strings,
                        locale = locale,
                    )
                    FinancesTab.REPORT -> FinancesReportContent(
                        api = api,
                        vm = vm,
                        strings = strings,
                        locale = locale,
                        onViewBudgets = { tabKey = FinancesTab.BUDGETS.key },
                    )
                    FinancesTab.BUDGETS -> FinancesBudgetsContent(
                        account = selected,
                        api = api,
                        vm = vm,
                        strings = strings,
                        locale = locale,
                    )
                }
            }
        }
    }

    if (showBankPicker) {
        FinancesPickerSheet(
            title = strings.financesBankAccount,
            options = listOf("" to strings.financesAllBankAccounts) +
                (vm.selectedAccount?.bankAccounts ?: emptyList()).map { it.id to it.name },
            selectedKey = vm.selectedBankAccountId ?: "",
            onSelect = { key ->
                vm.selectBankAccount(key.ifBlank { null })
                showBankPicker = false
            },
            onDismiss = { showBankPicker = false },
        )
    }

    if (showCreateAccount) {
        FinancesCreateAccountSheet(
            api = api,
            strings = strings,
            defaultCurrency = vm.defaultCurrency,
            onCreated = ::onAccountCreated,
            onDismiss = { showCreateAccount = false },
        )
    }

    addBankFor?.let { target ->
        FinancesAddBankAccountSheet(
            api = api,
            account = vm.accounts.firstOrNull { it.id == target.id } ?: target,
            strings = strings,
            onCreated = { bank -> onBankAccountCreated(target.id, bank) },
            onDismiss = { addBankFor = null },
        )
    }
}

@Composable
private fun FinancesLoadErrorContent(
    message: String,
    strings: Strings,
    onRetry: () -> Unit,
) {
    Column(
        modifier = Modifier.fillMaxSize().padding(vertical = 24.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        FinancesErrorBanner(message, Modifier.testTag("finances-load-error"))
        DockActionButton(
            primaryDockAction(
                label = strings.tryAgain,
                onClick = onRetry,
                testTag = "finances-load-retry",
            ),
        )
    }
}

@Composable
private fun FinancesGroupsContent(
    vm: FinancesViewModel,
    strings: Strings,
    onNewAccount: () -> Unit,
    onChooseAccount: (String) -> Unit,
) {
    val palette = LocalPalette.current
    Column(
        modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(vertical = 8.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        vm.error?.let { error ->
            FinancesErrorBanner(error)
            TextButton(onClick = { vm.error = null }) { Text(strings.close) }
        }
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            FinancesSectionTitle(strings.financesAccounts)
            Spacer(Modifier.weight(1f))
            TextButton(
                onClick = onNewAccount,
                modifier = Modifier.testTag("finances-new-account"),
            ) {
                Text(strings.financesNewAccount, fontSize = 12.sp)
            }
        }
        Text(
            strings.financesGroupsHint,
            fontSize = 12.sp,
            color = palette.mutedForeground,
        )
        if (vm.accounts.isEmpty()) {
            FinancesCard {
                Text(strings.financesNoAccounts, fontSize = 13.sp, color = palette.mutedForeground)
                ActionDockRow(
                    actions = listOf(
                        primaryDockAction(strings.financesCreateAccount, onNewAccount),
                    ),
                )
            }
            return@Column
        }
        for (account in vm.accounts) {
            FinancesCard(
                onClick = { onChooseAccount(account.id) },
                modifier = Modifier.testTag("finances-group-${account.id}"),
            ) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(
                        account.name,
                        fontSize = 15.sp,
                        fontWeight = FontWeight.Bold,
                        modifier = Modifier.weight(1f),
                    )
                    FinancesPill(
                        financesRoleLabel(account.effectiveRole, strings),
                        palette.muted,
                        palette.mutedForeground,
                    )
                }
                Text(
                    account.baseCurrency,
                    fontSize = 11.sp,
                    color = palette.mutedForeground,
                )
                Text(
                    if (account.bankAccounts.isEmpty()) {
                        strings.financesNoBankAccounts
                    } else {
                        "${strings.financesBankAccounts}: ${account.bankAccounts.size}"
                    },
                    fontSize = 12.sp,
                    color = palette.mutedForeground,
                )
                Text(
                    strings.financesEnterGroup,
                    fontSize = 13.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = palette.accent,
                    modifier = Modifier.testTag("finances-enter-${account.id}"),
                )
            }
        }
        Spacer(Modifier.height(16.dp))
    }
}

@Composable
private fun FinancesBankAccountsContent(
    vm: FinancesViewModel,
    strings: Strings,
    onAddBankAccount: (FinancesAccountDto) -> Unit,
    onToggleBankReminder: (FinancesAccountDto, FinancesBankAccountDto, Boolean) -> Unit,
    onMovements: () -> Unit,
    onReport: () -> Unit,
) {
    val palette = LocalPalette.current
    val selected = vm.selectedAccount
    Column(
        modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(vertical = 8.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        vm.error?.let { error ->
            FinancesErrorBanner(error)
            TextButton(onClick = { vm.error = null }) { Text(strings.close) }
        }
        if (selected == null) {
            FinancesCard {
                Text(strings.financesNoAccounts, fontSize = 13.sp, color = palette.mutedForeground)
            }
            return@Column
        }
        FinancesSectionTitle(strings.financesBankAccounts)
        FinancesCard(
            modifier = Modifier.testTag("finances-group-card-${selected.id}"),
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(
                    selected.name,
                    fontSize = 15.sp,
                    fontWeight = FontWeight.Bold,
                    modifier = Modifier.weight(1f),
                )
                FinancesPill(
                    financesRoleLabel(selected.effectiveRole, strings),
                    palette.accent,
                    palette.accentForeground,
                )
            }
            Text(
                selected.baseCurrency,
                fontSize = 11.sp,
                color = palette.mutedForeground,
            )
            if (selected.bankAccounts.isEmpty()) {
                Text(
                    strings.financesNoBankAccounts,
                    fontSize = 12.sp,
                    color = palette.mutedForeground,
                    modifier = Modifier.testTag("finances-no-bank-accounts"),
                )
            } else {
                for (bank in selected.bankAccounts) {
                    Column(
                        modifier = Modifier.fillMaxWidth().testTag("finances-bank-${bank.id}"),
                    ) {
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
                                    financesBankKindLabel(bank.kind, strings),
                                    bank.currency.takeIf { it.isNotBlank() },
                                    bank.ibanLast4?.let { "····$it" },
                                ).joinToString(" · "),
                                fontSize = 11.sp,
                                color = palette.mutedForeground,
                            )
                        }
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Text(
                                strings.financesStatementReminder,
                                fontSize = 11.sp,
                                color = palette.mutedForeground,
                                modifier = Modifier.weight(1f),
                            )
                            Switch(
                                checked = bank.statementReminderEnabled,
                                onCheckedChange = { enabled ->
                                    onToggleBankReminder(selected, bank, enabled)
                                },
                                enabled = financesCanEditBankAccounts(selected),
                                modifier = Modifier.testTag("finances-bank-reminder-${bank.id}"),
                            )
                        }
                    }
                }
            }
            if (financesCanAddBankAccount(selected)) {
                ActionDockRow(
                    actions = listOf(
                        secondaryDockAction(
                            label = strings.financesAddBankAccount,
                            onClick = { onAddBankAccount(selected) },
                            testTag = "finances-add-bank",
                        ),
                    ),
                )
            }
        }
        ActionDockRow(
            actions = listOf(
                ghostDockAction(
                    label = strings.financesTabMovements,
                    onClick = onMovements,
                    testTag = "finances-bank-goto-movements",
                ),
                ghostDockAction(
                    label = strings.financesTabReport,
                    onClick = onReport,
                    testTag = "finances-bank-goto-report",
                ),
            ),
        )
        Spacer(Modifier.height(16.dp))
    }
}

@Composable
internal fun ImportRow(
    item: FinancesImportDto,
    accountName: String?,
    bankName: String?,
    strings: Strings,
    locale: String,
    muted: androidx.compose.ui.graphics.Color,
    palette: com.rferic.zero27apps.ui.theme.Palette,
) {
    Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(
                strings.financesPeriod
                    .replace("{from}", formatDay(item.periodStart, locale))
                    .replace("{to}", formatDay(item.periodEnd, locale)),
                fontSize = 12.sp,
                fontWeight = FontWeight.SemiBold,
                modifier = Modifier.weight(1f),
            )
            FinancesPill(
                when {
                    item.checksumOk == true -> strings.financesChecksumOk
                    item.checksumAckReason != null || item.checksumOk == false -> strings.financesChecksumAck
                    else -> strings.financesChecksumAck
                },
                if (item.checksumOk == true) palette.successSubtle else palette.muted,
                if (item.checksumOk == true) palette.success else muted,
            )
        }
        Text(
            "${strings.financesAccountSelector}: ${accountName ?: "—"} · " +
                "${strings.financesBankAccount}: ${bankName ?: "—"}",
            fontSize = 11.sp,
            fontWeight = FontWeight.SemiBold,
            color = muted,
        )
        Text(
            strings.financesImportSummary
                .replace("{created}", item.movementsCreated.toString())
                .replace("{skipped}", item.movementsSkipped.toString()),
            fontSize = 11.sp,
            color = muted,
        )
    }
}

@Composable
private fun FinancesMembersContent(
    api: ApiClient,
    vm: FinancesViewModel,
    userId: String?,
    strings: Strings,
    onLeaveGroup: () -> Unit,
) {
    val palette = LocalPalette.current
    val scope = rememberCoroutineScope()
    val account = vm.selectedAccount
    var email by remember { mutableStateOf("") }
    var role by remember { mutableStateOf("member") }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var notice by remember { mutableStateOf<String?>(null) }
    var rolePickerFor by remember { mutableStateOf<FinancesMemberDto?>(null) }
    var removeCandidate by remember { mutableStateOf<FinancesMemberDto?>(null) }
    var confirmLeave by remember { mutableStateOf(false) }
    var showReset by remember { mutableStateOf(false) }
    val isOwner = account?.effectiveRole == "owner"
    val me = vm.members.firstOrNull { it.userId == userId }

    fun loadMembers(accountId: String) {
        scope.launch {
            vm.membersLoading = true
            runCatching { api.financesMembers(accountId) }
                .onSuccess { vm.members = it }
                .onFailure { error = financesErrorText(it, strings) }
            vm.membersLoading = false
        }
    }

    LaunchedEffect(account?.id) {
        if (account != null && vm.members.isEmpty()) loadMembers(account.id)
    }
    if (account == null) {
        FinancesCard(modifier = Modifier.padding(vertical = 8.dp)) {
            Text(strings.financesNoAccounts, fontSize = 13.sp, color = palette.mutedForeground)
        }
        return
    }

    Column(
        modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(vertical = 8.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        error?.let { FinancesErrorBanner(it) }
        notice?.let { message ->
            FinancesNoticeBanner(message)
            TextButton(onClick = { notice = null }) { Text(strings.close) }
        }

        if (isOwner) {
            FinancesSectionTitle(strings.financesAddMember)
            FinancesCard {
                OutlinedTextField(
                    value = email,
                    onValueChange = { email = it },
                    label = { Text(strings.financesEmail) },
                    singleLine = true,
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email),
                    modifier = Modifier.fillMaxWidth(),
                )
                Row(
                    modifier = Modifier.horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    for (value in listOf("member", "owner", "viewer")) {
                        FinancesChoiceChip(
                            financesRoleLabel(value, strings),
                            selected = role == value,
                        ) { role = value }
                    }
                }
                ActionDockRow(
                    actions = listOf(
                        primaryDockAction(
                            label = strings.financesAddMember,
                            onClick = {
                                val trimmed = email.trim()
                                if (trimmed.isNotEmpty() && !busy) {
                                    busy = true
                                    error = null
                                    notice = null
                                    scope.launch {
                                        runCatching { api.financesInviteMember(account.id, trimmed, role) }
                                            .onSuccess {
                                                notice = strings.financesInviteGeneric
                                                email = ""
                                                loadMembers(account.id)
                                            }
                                            .onFailure { error = financesErrorText(it, strings) }
                                        busy = false
                                    }
                                }
                            },
                            enabled = email.isNotBlank() && !busy,
                        ),
                    ),
                )
            }
        }

        FinancesSectionTitle(strings.financesMembersTitle)
        FinancesCard {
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
                                FinancesPill(strings.financesYou, palette.accent.copy(alpha = 0.14f), palette.accent)
                            }
                        }
                        member.email?.let { Text(it, fontSize = 11.sp, color = palette.mutedForeground) }
                    }
                    FinancesPill(
                        financesRoleLabel(member.role, strings),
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

        if (isOwner || account.effectiveRole != "viewer") {
            ActionDockRow(
                actions = buildList {
                    if (isOwner) {
                        add(
                            destructiveDockAction(
                                label = strings.financesClearImportedData,
                                onClick = { showReset = true },
                            ),
                        )
                    }
                    if (account.effectiveRole != "viewer") {
                        add(
                            destructiveDockAction(
                                label = strings.financesLeaveAccount,
                                onClick = { confirmLeave = true },
                            ),
                        )
                    }
                },
            )
        }
        Spacer(Modifier.height(16.dp))
    }

    if (showReset) {
        FinancesResetAccountSheet(
            api = api,
            account = account,
            strings = strings,
            onReset = { result ->
                showReset = false
                vm.applyImportedDataCleared(account.id)
                error = null
                notice = financesResetSuccessText(result, strings)
            },
            onDismiss = { showReset = false },
        )
    }

    rolePickerFor?.let { member ->
        FinancesPickerSheet(
            title = strings.financesChangeRole,
            subtitle = member.displayName.ifBlank { member.email },
            options = listOf("owner", "member", "viewer").map { it to financesRoleLabel(it, strings) },
            selectedKey = member.role,
            onSelect = { nextRole ->
                rolePickerFor = null
                if (nextRole != member.role) {
                    busy = true
                    error = null
                    scope.launch {
                        runCatching { api.financesChangeRole(account.id, member.id, nextRole) }
                            .onSuccess { notice = strings.financesSaved; loadMembers(account.id) }
                            .onFailure { error = financesErrorText(it, strings) }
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
            title = { Text(strings.financesMembersTitle) },
            text = { Text(strings.financesRemoveConfirm) },
            confirmButton = {
                DialogConfirmButton(
                    label = strings.remove,
                    onClick = {
                        removeCandidate = null
                        error = null
                        scope.launch {
                            runCatching { api.financesRemoveMember(account.id, member.id) }
                                .onSuccess { notice = strings.financesSaved; loadMembers(account.id) }
                                .onFailure { error = financesErrorText(it, strings) }
                        }
                    },
                    destructive = true,
                )
            },
            dismissButton = {
                DialogDismissButton(strings.cancel, onClick = { removeCandidate = null })
            },
        )
    }

    if (confirmLeave) {
        AppAlertDialog(
            onDismissRequest = { confirmLeave = false },
            title = { Text(strings.financesLeaveAccount) },
            text = { Text(strings.financesLeaveConfirm) },
            confirmButton = {
                DialogConfirmButton(
                    label = strings.financesLeaveAccount,
                    onClick = {
                        confirmLeave = false
                        error = null
                        scope.launch {
                            runCatching { api.financesLeaveAccount(account.id) }
                                .onSuccess {
                                    vm.accounts = vm.accounts.filterNot { it.id == account.id }
                                    vm.leaveGroup()
                                    onLeaveGroup()
                                }
                                .onFailure { error = financesErrorText(it, strings) }
                        }
                    },
                    destructive = true,
                )
            },
            dismissButton = {
                DialogDismissButton(strings.cancel, onClick = { confirmLeave = false })
            },
        )
    }
}
