package com.rferic.zero27apps.ui.screens

import android.content.Context
import android.net.Uri
import android.provider.OpenableColumns
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.Checkbox
import androidx.compose.material3.OutlinedButton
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
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.rferic.zero27apps.data.ApiClient
import com.rferic.zero27apps.data.ApiException
import com.rferic.zero27apps.data.FinancesAccountDto
import com.rferic.zero27apps.data.FinancesBankAccountDto
import com.rferic.zero27apps.data.FinancesReviewDto
import com.rferic.zero27apps.data.FinancesReviewRowDto
import com.rferic.zero27apps.ui.components.AppAlertDialog
import com.rferic.zero27apps.ui.i18n.Strings
import com.rferic.zero27apps.ui.privacy.LocalPrivacyMasked
import com.rferic.zero27apps.ui.privacy.maskedMoney
import com.rferic.zero27apps.ui.theme.LocalPalette
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlin.math.roundToInt

internal const val FINANCES_MAX_FILE_BYTES = 4 * 1024 * 1024

/** Extraction needs a shared account, a bank account and a picked file, and never a viewer. */
internal fun financesCanExtract(
    account: FinancesAccountDto?,
    bank: FinancesBankAccountDto?,
    hasFile: Boolean,
    viewer: Boolean,
    extracting: Boolean,
): Boolean = account != null && bank != null && hasFile && !viewer && !extracting

data class FinancesPickedFile(
    val name: String,
    val mime: String,
    val bytes: ByteArray,
)

private sealed interface FinancesPickResult {
    data class Ok(val file: FinancesPickedFile) : FinancesPickResult
    data object TooBig : FinancesPickResult
    data object Unreadable : FinancesPickResult
}

private suspend fun readFinancesFile(context: Context, uri: Uri): FinancesPickResult =
    withContext(Dispatchers.IO) {
        val resolver = context.contentResolver
        val name = runCatching {
            resolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { cursor ->
                if (cursor.moveToFirst()) {
                    val index = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                    if (index >= 0) cursor.getString(index) else null
                } else {
                    null
                }
            }
        }.getOrNull()?.takeIf { it.isNotBlank() } ?: uri.lastPathSegment?.substringAfterLast('/') ?: "extracto"
        val size = runCatching {
            resolver.query(uri, arrayOf(OpenableColumns.SIZE), null, null, null)?.use { cursor ->
                if (cursor.moveToFirst()) {
                    val index = cursor.getColumnIndex(OpenableColumns.SIZE)
                    if (index >= 0 && !cursor.isNull(index)) cursor.getLong(index) else null
                } else {
                    null
                }
            }
        }.getOrNull()
        if (size != null && size > FINANCES_MAX_FILE_BYTES) return@withContext FinancesPickResult.TooBig
        val bytes = runCatching {
            resolver.openInputStream(uri)?.use { stream ->
                val buffer = ByteArray(FINANCES_MAX_FILE_BYTES + 1)
                var read = 0
                while (read < buffer.size) {
                    val chunk = stream.read(buffer, read, buffer.size - read)
                    if (chunk <= 0) break
                    read += chunk
                }
                if (read > FINANCES_MAX_FILE_BYTES) null else buffer.copyOf(read)
            }
        }.getOrNull() ?: return@withContext FinancesPickResult.Unreadable
        val mime = resolver.getType(uri)?.takeIf { it.isNotBlank() } ?: run {
            when (name.substringAfterLast('.', "").lowercase()) {
                "pdf" -> "application/pdf"
                "csv" -> "text/csv"
                "xlsx" -> "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                "xls" -> "application/vnd.ms-excel"
                else -> "application/octet-stream"
            }
        }
        FinancesPickResult.Ok(FinancesPickedFile(name, mime, bytes))
    }

@Composable
internal fun FinancesImportContent(
    api: ApiClient,
    vm: FinancesViewModel,
    strings: Strings,
    locale: String,
    onViewMovements: () -> Unit,
    onViewBudgets: () -> Unit = {},
) {
    val review = vm.review
    when {
        review?.result != null -> FinancesImportResult(
            vm = vm,
            strings = strings,
            onViewMovements = onViewMovements,
            onViewBudgets = onViewBudgets,
        )
        review != null -> FinancesReviewContent(
            api = api,
            vm = vm,
            state = review,
            strings = strings,
            locale = locale,
        )
        else -> FinancesUploadContent(
            api = api,
            vm = vm,
            strings = strings,
        )
    }
}

@Composable
private fun FinancesUploadContent(
    api: ApiClient,
    vm: FinancesViewModel,
    strings: Strings,
) {
    val palette = LocalPalette.current
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val accounts = vm.accounts
    val account = vm.selectedAccount
    val picked = vm.pickedFile
    val extracting = vm.extracting
    var accountPicker by remember { mutableStateOf(false) }
    var showCreateAccount by remember { mutableStateOf(false) }
    var addBankForId by remember { mutableStateOf<String?>(null) }
    var bankId by remember(account?.id) { mutableStateOf(account?.bankAccounts?.firstOrNull()?.id) }
    var bankPicker by remember { mutableStateOf(false) }
    var localError by remember { mutableStateOf<String?>(null) }

    val picker = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        if (uri == null) return@rememberLauncherForActivityResult
        localError = null
        vm.setPickedFile(null)
        scope.launch {
            when (val result = readFinancesFile(context, uri)) {
                is FinancesPickResult.Ok -> vm.setPickedFile(result.file)
                FinancesPickResult.TooBig -> localError = strings.financesFileTooBig
                FinancesPickResult.Unreadable -> localError = strings.financesFileReadError
            }
        }
    }

    LaunchedEffect(account?.id, account?.bankAccounts?.size) {
        if (bankId == null || account?.bankAccounts?.none { it.id == bankId } == true) {
            bankId = account?.bankAccounts?.firstOrNull()?.id
        }
    }

    val bank = account?.bankAccounts?.firstOrNull { it.id == bankId }
    val viewer = account?.effectiveRole == "viewer"
    val canExtract = financesCanExtract(
        account = account,
        bank = bank,
        hasFile = picked != null,
        viewer = viewer,
        extracting = extracting,
    )

    Column(
        modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(vertical = 8.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        vm.error?.let { error ->
            FinancesErrorBanner(error)
            TextButton(onClick = { vm.error = null }) { Text(strings.close) }
        }
        vm.alreadyImportedAllCount?.let { count ->
            FinancesNoticeBanner(
                strings.financesAlreadyImportedAll.replace("{count}", count.toString()),
            )
        }
        FinancesSectionTitle(strings.financesImportTitle)
        FinancesCard {
            Text(strings.financesImportLead, fontSize = 12.sp, color = palette.mutedForeground)
            if (account == null) {
                Text(strings.financesNoAccounts, fontSize = 13.sp, color = palette.mutedForeground)
                Button(
                    onClick = { showCreateAccount = true },
                    modifier = Modifier.fillMaxWidth(),
                ) { Text(strings.financesCreateAccount, fontSize = 13.sp) }
                return@FinancesCard
            }
            if (viewer) {
                FinancesNoticeBanner(strings.financesViewerCannotImport, warning = true)
            }
            FinancesSelectField(
                label = strings.financesAccountSelector,
                value = account.name,
                onClick = { if (accounts.isNotEmpty()) accountPicker = true },
            )
            FinancesSelectField(
                label = strings.financesBankAccount,
                value = bank?.let { listOfNotNull(it.name, it.ibanLast4?.let { last -> "····$last" }).joinToString(" · ") }
                    ?: strings.financesNoBankAccounts,
                onClick = {
                    if (account.bankAccounts.isNotEmpty() || financesCanAddBankAccount(account)) {
                        bankPicker = true
                    }
                },
            )
            if (account.bankAccounts.isEmpty() && financesCanAddBankAccount(account)) {
                OutlinedButton(
                    onClick = { addBankForId = account.id },
                    enabled = !extracting,
                    modifier = Modifier.fillMaxWidth(),
                ) { Text(strings.financesAddBankAccount) }
            }
            OutlinedButton(
                onClick = {
                    picker.launch(
                        arrayOf(
                            "application/pdf",
                            "text/csv",
                            "text/comma-separated-values",
                            "text/plain",
                            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                            "application/vnd.ms-excel",
                            "application/octet-stream",
                        ),
                    )
                },
                enabled = !viewer && !extracting,
                modifier = Modifier.fillMaxWidth(),
            ) { Text(strings.financesChooseFile) }
            Text(strings.financesFileTypes, fontSize = 11.sp, color = palette.mutedForeground)
            picked?.let { file ->
                Text(
                    strings.financesSelectedFile.replace("{name}", file.name),
                    fontSize = 12.sp,
                    modifier = Modifier.fillMaxWidth(),
                )
            }
        }
        localError?.let { FinancesErrorBanner(it) }
        vm.extractError?.let { error ->
            FinancesErrorBanner(error)
            TextButton(onClick = { vm.clearExtractionError() }) { Text(strings.close) }
        }
        Button(
            onClick = {
                val currentAccount = account ?: return@Button
                val currentBank = bank ?: return@Button
                if (viewer) return@Button
                if (picked == null) return@Button
                localError = null
                vm.startExtraction(
                    api = api,
                    accountId = currentAccount.id,
                    bankAccountId = currentBank.id,
                    strings = strings,
                    context = context.applicationContext,
                )
            },
            enabled = canExtract,
            modifier = Modifier.fillMaxWidth().height(48.dp),
        ) {
            Text(
                if (extracting) strings.financesExtracting else strings.financesExtract,
                fontSize = 14.sp,
                fontWeight = FontWeight.SemiBold,
            )
        }
        if (extracting) {
            Spacer(Modifier.height(4.dp))
            androidx.compose.material3.CircularProgressIndicator(modifier = Modifier.align(Alignment.CenterHorizontally))
            Text(
                text = strings.financesExtractingHint,
                fontSize = 12.sp,
                color = palette.mutedForeground,
                textAlign = TextAlign.Center,
                modifier = Modifier
                    .fillMaxWidth()
                    .semantics { liveRegion = LiveRegionMode.Polite },
            )
        }
        Spacer(Modifier.height(16.dp))
    }

    if (accountPicker && account != null) {
        FinancesPickerSheet(
            title = strings.financesAccountSelector,
            options = accounts.map { it.id to it.name },
            selectedKey = account.id,
            onSelect = { id ->
                val next = accounts.firstOrNull { it.id == id }
                vm.selectAccount(id)
                vm.error = null
                bankId = next?.bankAccounts?.firstOrNull()?.id
                accountPicker = false
                scope.launch {
                    vm.imports = emptyList()
                    vm.members = emptyList()
                    runCatching { api.financesImports(id) }.onSuccess { vm.imports = it }
                    runCatching { api.financesMembers(id) }.onSuccess { vm.members = it }
                }
            },
            onDismiss = { accountPicker = false },
            actionLabel = "+ ${strings.financesNewAccount}",
            onAction = {
                accountPicker = false
                showCreateAccount = true
            },
        )
    }

    if (bankPicker && account != null) {
        FinancesPickerSheet(
            title = strings.financesBankAccount,
            options = account.bankAccounts.map { bankAccount ->
                bankAccount.id to listOfNotNull(
                    bankAccount.name,
                    bankAccount.institution,
                    bankAccount.ibanLast4?.let { "····$it" },
                ).joinToString(" · ")
            },
            selectedKey = bankId,
            onSelect = { id ->
                bankId = id
                bankPicker = false
            },
            onDismiss = { bankPicker = false },
            actionLabel = if (financesCanAddBankAccount(account)) "+ ${strings.financesAddBankAccount}" else null,
            onAction = {
                bankPicker = false
                addBankForId = account.id
            },
        )
    }

    if (showCreateAccount) {
        FinancesCreateAccountSheet(
            api = api,
            strings = strings,
            defaultCurrency = account?.baseCurrency ?: vm.defaultCurrency,
            onCreated = { created ->
                showCreateAccount = false
                scope.launch {
                    runCatching { vm.refreshAccounts(api, selectAccountId = created.id) }
                        .onFailure { vm.applyCreatedAccount(created) }
                }
            },
            onDismiss = { showCreateAccount = false },
        )
    }

    addBankForId?.let { accountId ->
        val target = vm.accounts.firstOrNull { it.id == accountId }
        if (target != null) {
            FinancesAddBankAccountSheet(
                api = api,
                account = target,
                strings = strings,
                onCreated = { createdBank ->
                    addBankForId = null
                    scope.launch {
                        runCatching { vm.refreshAccounts(api, selectAccountId = accountId) }
                            .onFailure { vm.applyCreatedBankAccount(accountId, createdBank) }
                        bankId = createdBank.id
                    }
                },
                onDismiss = { addBankForId = null },
            )
        }
    }
}

private data class FinancesReviewPicker(
    val targetKey: String,
    val concept: Boolean,
    val kind: String,
)

private fun financeRowAttributeSummary(row: FinancesReviewRow, strings: Strings): String =
    listOf(
        financesNatureLabel(row.nature, strings),
        financesRecurringLabel(row.recurring, strings),
        financesCostTypeLabel(row.costType, strings),
        financesBeneficiaryLabel(row.beneficiary, strings),
        financesReimbursableLabel(row.reimbursable, strings),
    ).joinToString(" · ")

private fun financeReviewStepLabel(step: Int, total: Int, strings: Strings): String = when (step) {
    FINANCES_REVIEW_STEP_BLOCKERS ->
        if (total == 3) strings.financesReviewStepBlockers3 else strings.financesReviewStepBlockers
    FINANCES_REVIEW_STEP_CONFIRM ->
        if (total == 3) strings.financesReviewStepConfirm3 else strings.financesReviewStepConfirm
    else -> strings.financesReviewStepIndividual3
}

@Composable
private fun FinancesReviewContent(
    api: ApiClient,
    vm: FinancesViewModel,
    state: FinancesReviewState,
    strings: Strings,
    locale: String,
) {
    val palette = LocalPalette.current
    val scope = rememberCoroutineScope()
    var expandedEdits by remember { mutableStateOf(emptySet<String>()) }
    var expandedMovements by remember { mutableStateOf(emptySet<String>()) }
    var picker by remember { mutableStateOf<FinancesReviewPicker?>(null) }
    var confirmDiscard by remember { mutableStateOf(false) }
    val account = vm.accounts.firstOrNull { it.id == state.accountId }
    val bankName = account?.bankAccounts?.firstOrNull { it.id == state.bankAccountId }?.name
    val envelopes = vm.envelopes.filter { it.accountId == state.accountId }
    val step = when {
        state.step == FINANCES_REVIEW_STEP_INDIVIDUAL && state.needsIndividualStep() ->
            FINANCES_REVIEW_STEP_INDIVIDUAL
        state.step == FINANCES_REVIEW_STEP_INDIVIDUAL || state.step == FINANCES_REVIEW_STEP_CONFIRM ->
            FINANCES_REVIEW_STEP_CONFIRM
        else -> FINANCES_REVIEW_STEP_BLOCKERS
    }
    val totalSteps = state.reviewStepTotal()

    fun applyCategory(value: String) {
        val target = picker ?: return
        vm.updateReview { current ->
            if (target.concept) current.withConceptCategory(target.targetKey, value)
            else current.withCategory(target.targetKey, value)
        }
        picker = null
    }

    fun applyClassification(transform: (FinancesReviewRow) -> FinancesReviewRow) {
        val target = picker ?: return
        vm.updateReview { current ->
            if (target.concept) {
                current.withUpdatedConcept(target.targetKey, transform)
            } else {
                current.withUpdatedRow(target.targetKey, transform)
            }
        }
        picker = null
    }

    fun confirm() {
        if (state.hasBlockers()) {
            vm.updateReview { it.withStep(FINANCES_REVIEW_STEP_CONFIRM) }
            return
        }
        if (!state.canConfirm()) return
        vm.setReviewSubmitting()
        vm.error = null
        scope.launch {
            runCatching { api.financesConfirm(buildConfirmBody(state), state.idempotencyKey) }
                .onSuccess { result ->
                    vm.reviewConfirmed(result)
                    runCatching { api.financesImports(state.accountId) }.onSuccess { vm.imports = it }
                    runCatching { api.financesMembers(state.accountId) }.onSuccess { vm.members = it }
                }
                .onFailure { failure ->
                    val reason = (failure as? ApiException)?.let { it.reason ?: it.detailsCode }
                    val expired = reason == "review_expired" || reason == "forbidden"
                    val blockerReason = reason == "uncategorised_movements" ||
                        reason == "checksum_ack_required" ||
                        reason == "invalid_rows" ||
                        reason == "invalid_category" ||
                        reason == "invalid_nature_for_category" ||
                        reason == "reimbursable_requires_work_category" ||
                        reason == "invalid_envelope"
                    vm.reviewFailed(financesErrorText(failure, strings), expired, blockerReason)
                }
        }
    }

    Column(modifier = Modifier.fillMaxSize().padding(vertical = 8.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Text(strings.financesReviewTitle, fontSize = 16.sp, fontWeight = FontWeight.Bold)
                Text(
                    financeReviewStepLabel(step, totalSteps, strings),
                    fontSize = 11.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = palette.accent,
                )
                Text(
                    strings.financesImportDestination,
                    fontSize = 10.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = palette.mutedForeground,
                )
                Text(
                    "${strings.financesAccountSelector}: ${account?.name ?: "—"} · " +
                        "${strings.financesBankAccount}: ${bankName ?: "—"}",
                    fontSize = 12.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = palette.foreground,
                )
                Text(
                    strings.financesPeriod
                        .replace("{from}", formatDay(state.periodStart, locale))
                        .replace("{to}", formatDay(state.periodEnd, locale)),
                    fontSize = 11.sp,
                    color = palette.mutedForeground,
                )
            }
            TextButton(onClick = { confirmDiscard = true }) {
                Text(strings.financesDiscardReview, fontSize = 11.sp, color = palette.destructive)
            }
        }
        vm.error?.let { error ->
            FinancesErrorBanner(error)
            TextButton(onClick = { vm.error = null }) { Text(strings.close) }
        }
        when (step) {
            FINANCES_REVIEW_STEP_BLOCKERS -> {
                Column(
                    modifier = Modifier.weight(1f).verticalScroll(rememberScrollState()).padding(top = 8.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    FinancesNoticeBanner(strings.financesMemoryWarning, warning = true)
                    if (state.alreadyImportedCount > 0) {
                        FinancesNoticeBanner(
                            strings.financesAlreadyImportedSkipped.replace(
                                "{count}",
                                state.alreadyImportedCount.toString(),
                            ),
                            warning = true,
                        )
                    }
                    ReviewBlockersCard(state, strings)
                    ChecksumCard(state, strings, locale) { checked ->
                        vm.updateReview { it.withAcknowledged(checked) }
                    }
                    val blocking = state.blockingConcepts()
                    if (blocking.isNotEmpty()) {
                        Text(
                            "${strings.financesReviewBlockingConcepts}: ${blocking.size}",
                            fontSize = 11.sp,
                            color = palette.mutedForeground,
                        )
                        for (group in blocking) {
                            FinancesConceptCard(
                                group = group,
                                mode = "blocking",
                                state = state,
                                vm = vm,
                                strings = strings,
                                locale = locale,
                                expanded = group.key in expandedEdits,
                                showMovements = group.key in expandedMovements,
                                onToggleExpanded = {
                                    expandedEdits = if (group.key in expandedEdits) {
                                        expandedEdits - group.key
                                    } else {
                                        expandedEdits + group.key
                                    }
                                },
                                onToggleMovements = {
                                    expandedMovements = if (group.key in expandedMovements) {
                                        expandedMovements - group.key
                                    } else {
                                        expandedMovements + group.key
                                    }
                                },
                                onPick = { kind ->
                                    picker = FinancesReviewPicker(group.key, concept = true, kind = kind)
                                },
                            )
                        }
                    }
                    Spacer(Modifier.height(8.dp))
                }
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .background(palette.surface, RoundedCornerShape(16.dp))
                        .border(1.dp, palette.border, RoundedCornerShape(16.dp))
                        .padding(12.dp),
                    verticalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    if (!state.canContinue()) {
                        val blockers = state.blockers()
                        val hint = when {
                            blockers.noRows -> strings.financesReviewNoRows
                            blockers.missingCategory > 0 -> strings.financesMissingCategoryHint
                                .replace("{count}", blockers.missingCategory.toString())
                            blockers.missingAttributes > 0 -> strings.financesMissingAttributesHint
                                .replace("{count}", blockers.missingAttributes.toString())
                            blockers.mixedProposal > 0 -> strings.financesReviewMixedProposal
                            blockers.ackMissing -> strings.financesAckHint
                            else -> null
                        }
                        if (hint != null) {
                            Text(hint, fontSize = 11.sp, color = palette.mutedForeground)
                        }
                    }
                    Button(
                        onClick = { vm.updateReview { it.withStep(FINANCES_REVIEW_STEP_CONFIRM) } },
                        enabled = state.canContinue(),
                        modifier = Modifier.fillMaxWidth().height(46.dp),
                    ) {
                        Text(
                            strings.financesReviewContinue,
                            fontSize = 14.sp,
                            fontWeight = FontWeight.SemiBold,
                        )
                    }
                }
            }
            FINANCES_REVIEW_STEP_CONFIRM -> {
                Column(
                    modifier = Modifier.weight(1f).verticalScroll(rememberScrollState()).padding(top = 8.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    FinancesNoticeBanner(strings.financesMemoryWarning, warning = true)
                    if (state.alreadyImportedCount > 0) {
                        FinancesNoticeBanner(
                            strings.financesAlreadyImportedSkipped.replace(
                                "{count}",
                                state.alreadyImportedCount.toString(),
                            ),
                            warning = true,
                        )
                    }
                    ReviewSummaryCard(state, strings, locale)
                    val groups = state.confirmableConcepts()
                    if (groups.isEmpty()) {
                        Text(
                            strings.financesReviewNoRowsToConfirm,
                            fontSize = 12.sp,
                            color = palette.mutedForeground,
                        )
                    } else {
                        Text(
                            "${strings.financesReviewConceptsToConfirm}: ${groups.size}",
                            fontSize = 11.sp,
                            color = palette.mutedForeground,
                        )
                        for (group in groups) {
                            FinancesConceptCard(
                                group = group,
                                mode = "confirm",
                                state = state,
                                vm = vm,
                                strings = strings,
                                locale = locale,
                                expanded = group.key in expandedEdits,
                                showMovements = group.key in expandedMovements,
                                onToggleExpanded = {
                                    expandedEdits = if (group.key in expandedEdits) {
                                        expandedEdits - group.key
                                    } else {
                                        expandedEdits + group.key
                                    }
                                },
                                onToggleMovements = {
                                    expandedMovements = if (group.key in expandedMovements) {
                                        expandedMovements - group.key
                                    } else {
                                        expandedMovements + group.key
                                    }
                                },
                                onPick = { kind ->
                                    picker = FinancesReviewPicker(group.key, concept = true, kind = kind)
                                },
                            )
                        }
                    }
                    Spacer(Modifier.height(8.dp))
                }
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .background(palette.surface, RoundedCornerShape(16.dp))
                        .border(1.dp, palette.border, RoundedCornerShape(16.dp))
                        .padding(12.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    if (state.hasBlockers()) {
                        Text(
                            strings.financesReviewBlockedNotice,
                            fontSize = 12.sp,
                            fontWeight = FontWeight.SemiBold,
                            color = palette.destructive,
                        )
                    }
                    OutlinedButton(
                        onClick = { vm.updateReview { it.withStep(FINANCES_REVIEW_STEP_BLOCKERS) } },
                        enabled = !state.submitting,
                        modifier = Modifier.fillMaxWidth().height(46.dp),
                    ) {
                        Text(strings.financesReviewBack, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
                    }
                    if (state.needsIndividualStep()) {
                        Button(
                            onClick = { vm.updateReview { it.withStep(FINANCES_REVIEW_STEP_INDIVIDUAL) } },
                            enabled = state.canContinueToIndividual(),
                            modifier = Modifier.fillMaxWidth().height(46.dp),
                        ) {
                            Text(
                                strings.financesReviewContinueIndividual,
                                fontSize = 14.sp,
                                fontWeight = FontWeight.SemiBold,
                            )
                        }
                    } else {
                        Button(
                            onClick = ::confirm,
                            enabled = state.canConfirm(),
                            modifier = Modifier.fillMaxWidth().height(46.dp),
                        ) {
                            Text(
                                if (state.submitting) strings.financesConfirming else strings.financesConfirmImport,
                                fontSize = 14.sp,
                                fontWeight = FontWeight.SemiBold,
                            )
                        }
                    }
                }
            }
            else -> {
                Column(
                    modifier = Modifier.weight(1f).verticalScroll(rememberScrollState()).padding(top = 8.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    FinancesNoticeBanner(strings.financesMemoryWarning, warning = true)
                    if (state.alreadyImportedCount > 0) {
                        FinancesNoticeBanner(
                            strings.financesAlreadyImportedSkipped.replace(
                                "{count}",
                                state.alreadyImportedCount.toString(),
                            ),
                            warning = true,
                        )
                    }
                    Text(
                        strings.financesReviewIndividualNote,
                        fontSize = 11.sp,
                        color = palette.mutedForeground,
                    )
                    val groups = state.conceptGroups { it.selected }
                        .filter { it.inIndividualStep && it.rows.isNotEmpty() }
                    for (group in groups) {
                        FinancesCard(Modifier.testTag("finances-individual-group-${group.key}")) {
                            Text(group.concept, fontSize = 13.sp, fontWeight = FontWeight.Bold)
                            Row(
                                horizontalArrangement = Arrangement.spacedBy(6.dp),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Text(
                                    "${if (group.direction == "debit") strings.financesOut else strings.financesIn} · " +
                                        strings.financesMovementsCount.replace("{count}", group.count.toString()),
                                    fontSize = 11.sp,
                                    color = palette.mutedForeground,
                                )
                                Text(
                                    "${strings.financesTotal}: ",
                                    fontSize = 11.sp,
                                    color = palette.mutedForeground,
                                )
                                FinancesAmount(
                                    amountMinor = group.totalMinor,
                                    currency = state.currency,
                                    locale = locale,
                                    fontSize = 11.sp,
                                )
                            }
                            when {
                                group.categoryVariable -> {
                                    Text(
                                        strings.financesVariableConcept,
                                        fontSize = 11.sp,
                                        color = palette.warning,
                                    )
                                    TextButton(
                                        onClick = {
                                            vm.updateReview { it.withConceptVariable(group.key, false) }
                                        },
                                        modifier = Modifier.fillMaxWidth(),
                                    ) {
                                        Text(
                                            strings.financesRememberCategory,
                                            fontSize = 12.sp,
                                            color = palette.accent,
                                        )
                                    }
                                }
                                group.individuallyChosen -> {
                                    TextButton(
                                        onClick = {
                                            vm.updateReview { it.withReturnedConcept(group.key) }
                                        },
                                        modifier = Modifier.fillMaxWidth(),
                                    ) {
                                        Text(
                                            strings.financesReviewReviewByConcept,
                                            fontSize = 12.sp,
                                            color = palette.accent,
                                        )
                                    }
                                }
                                else -> {
                                    Row(verticalAlignment = Alignment.CenterVertically) {
                                        Checkbox(
                                            checked = group.learnRule,
                                            onCheckedChange = {
                                                vm.updateReview { it.toggleConceptLearnRule(group.key) }
                                            },
                                        )
                                        Text(
                                            if (group.learnRule) strings.financesLearnRule
                                            else strings.financesReviewDoNotRemember,
                                            fontSize = 12.sp,
                                            fontWeight = FontWeight.SemiBold,
                                        )
                                    }
                                }
                            }
                            for (row in group.rows.filter { it.selected }) {
                                FinancesIndividualRowCard(
                                    row = row,
                                    state = state,
                                    vm = vm,
                                    strings = strings,
                                    locale = locale,
                                    onPick = { kind ->
                                        picker = FinancesReviewPicker(row.rowId, concept = false, kind = kind)
                                    },
                                )
                            }
                        }
                    }
                    if (state.invalidIndividualRows().isNotEmpty()) {
                        FinancesErrorBanner(strings.financesReviewResolveIndividual)
                    }
                    Spacer(Modifier.height(8.dp))
                }
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .background(palette.surface, RoundedCornerShape(16.dp))
                        .border(1.dp, palette.border, RoundedCornerShape(16.dp))
                        .padding(12.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    OutlinedButton(
                        onClick = { vm.updateReview { it.withStep(FINANCES_REVIEW_STEP_CONFIRM) } },
                        enabled = !state.submitting,
                        modifier = Modifier.fillMaxWidth().height(46.dp),
                    ) {
                        Text(strings.financesReviewBack, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
                    }
                    Button(
                        onClick = ::confirm,
                        enabled = state.canConfirm(),
                        modifier = Modifier.fillMaxWidth().height(46.dp),
                    ) {
                        Text(
                            if (state.submitting) strings.financesConfirming else strings.financesConfirmImport,
                            fontSize = 14.sp,
                            fontWeight = FontWeight.SemiBold,
                        )
                    }
                }
            }
        }
    }

    val activePicker = picker
    if (activePicker != null) {
        if (activePicker.concept) {
            val group = state.conceptGroups().firstOrNull { it.key == activePicker.targetKey }
            val row = group?.representative
            if (group == null || row == null) {
                picker = null
            } else {
                when (activePicker.kind) {
                    "category" -> FinancesCategorySheet(
                        catalogue = vm.catalogue,
                        selectedKey = row.categoryKey,
                        strings = strings,
                        onSelect = { key -> applyCategory(key) },
                        onDismiss = { picker = null },
                    )
                    "envelope" -> FinancesPickerSheet(
                        title = strings.financesEnvelope,
                        subtitle = strings.financesEnvelopeHint,
                        options = listOf("" to strings.financesNoEnvelope) + envelopes.map { it.id to it.name },
                        selectedKey = row.envelopeId ?: "",
                        onSelect = { value ->
                            applyClassification { it.copy(envelopeId = value.ifBlank { null }) }
                        },
                        onDismiss = { picker = null },
                    )
                    "nature" -> PickerForAttribute(
                        title = strings.financesNature,
                        options = listOf(
                            "one_off" to financesNatureLabel("one_off", strings),
                            "subscription" to financesNatureLabel("subscription", strings),
                            "refund" to financesNatureLabel("refund", strings),
                            "fee" to financesNatureLabel("fee", strings),
                            "transfer" to financesNatureLabel("transfer", strings),
                        ),
                        selected = row.nature,
                        onSelect = { value -> applyClassification { it.copy(nature = value) } },
                        onDismiss = { picker = null },
                    )
                    "recurring" -> PickerForAttribute(
                        title = strings.financesRecurring,
                        options = listOf("yes" to strings.financesYes, "no" to strings.financesNo),
                        selected = row.recurring,
                        onSelect = { value -> applyClassification { it.copy(recurring = value) } },
                        onDismiss = { picker = null },
                    )
                    "cost_type" -> PickerForAttribute(
                        title = strings.financesCostType,
                        options = listOf("fixed" to strings.financesFixed, "variable" to strings.financesVariable),
                        selected = row.costType,
                        onSelect = { value -> applyClassification { it.copy(costType = value) } },
                        onDismiss = { picker = null },
                    )
                    "beneficiary" -> PickerForAttribute(
                        title = strings.financesBeneficiary,
                        options = listOf(
                            "me" to financesBeneficiaryLabel("me", strings),
                            "partner" to financesBeneficiaryLabel("partner", strings),
                            "children" to financesBeneficiaryLabel("children", strings),
                            "household" to financesBeneficiaryLabel("household", strings),
                            "others" to financesBeneficiaryLabel("others", strings),
                        ),
                        selected = row.beneficiary,
                        onSelect = { value -> applyClassification { it.copy(beneficiary = value) } },
                        onDismiss = { picker = null },
                    )
                    "reimbursable" -> PickerForAttribute(
                        title = strings.financesReimbursable,
                        options = listOf(
                            "yes" to financesReimbursableLabel("yes", strings),
                            "pending" to financesReimbursableLabel("pending", strings),
                            "no" to financesReimbursableLabel("no", strings),
                        ),
                        selected = row.reimbursable,
                        onSelect = { value -> applyClassification { it.copy(reimbursable = value) } },
                        onDismiss = { picker = null },
                    )
                    else -> picker = null
                }
            }
        } else {
            val row = state.rows.firstOrNull { it.rowId == activePicker.targetKey }
            if (row == null) {
                picker = null
            } else {
                when (activePicker.kind) {
                    "category" -> FinancesCategorySheet(
                        catalogue = vm.catalogue,
                        selectedKey = row.categoryKey,
                        strings = strings,
                        onSelect = { key -> applyCategory(key) },
                        onDismiss = { picker = null },
                    )
                    "envelope" -> FinancesPickerSheet(
                        title = strings.financesEnvelope,
                        subtitle = strings.financesEnvelopeHint,
                        options = listOf("" to strings.financesNoEnvelope) + envelopes.map { it.id to it.name },
                        selectedKey = row.envelopeId ?: "",
                        onSelect = { value ->
                            applyClassification { it.copy(envelopeId = value.ifBlank { null }) }
                        },
                        onDismiss = { picker = null },
                    )
                    "nature" -> PickerForAttribute(
                        title = strings.financesNature,
                        options = listOf(
                            "one_off" to financesNatureLabel("one_off", strings),
                            "subscription" to financesNatureLabel("subscription", strings),
                            "refund" to financesNatureLabel("refund", strings),
                            "fee" to financesNatureLabel("fee", strings),
                            "transfer" to financesNatureLabel("transfer", strings),
                        ),
                        selected = row.nature,
                        onSelect = { value -> applyClassification { it.copy(nature = value) } },
                        onDismiss = { picker = null },
                    )
                    "recurring" -> PickerForAttribute(
                        title = strings.financesRecurring,
                        options = listOf("yes" to strings.financesYes, "no" to strings.financesNo),
                        selected = row.recurring,
                        onSelect = { value -> applyClassification { it.copy(recurring = value) } },
                        onDismiss = { picker = null },
                    )
                    "cost_type" -> PickerForAttribute(
                        title = strings.financesCostType,
                        options = listOf("fixed" to strings.financesFixed, "variable" to strings.financesVariable),
                        selected = row.costType,
                        onSelect = { value -> applyClassification { it.copy(costType = value) } },
                        onDismiss = { picker = null },
                    )
                    "beneficiary" -> PickerForAttribute(
                        title = strings.financesBeneficiary,
                        options = listOf(
                            "me" to financesBeneficiaryLabel("me", strings),
                            "partner" to financesBeneficiaryLabel("partner", strings),
                            "children" to financesBeneficiaryLabel("children", strings),
                            "household" to financesBeneficiaryLabel("household", strings),
                            "others" to financesBeneficiaryLabel("others", strings),
                        ),
                        selected = row.beneficiary,
                        onSelect = { value -> applyClassification { it.copy(beneficiary = value) } },
                        onDismiss = { picker = null },
                    )
                    "reimbursable" -> PickerForAttribute(
                        title = strings.financesReimbursable,
                        options = listOf(
                            "yes" to financesReimbursableLabel("yes", strings),
                            "pending" to financesReimbursableLabel("pending", strings),
                            "no" to financesReimbursableLabel("no", strings),
                        ),
                        selected = row.reimbursable,
                        onSelect = { value -> applyClassification { it.copy(reimbursable = value) } },
                        onDismiss = { picker = null },
                    )
                    else -> picker = null
                }
            }
        }
    }

    if (confirmDiscard) {
        AppAlertDialog(
            onDismissRequest = { confirmDiscard = false },
            title = { Text(strings.financesDiscardReview) },
            text = { Text(strings.financesDiscardConfirm) },
            confirmButton = {
                TextButton(
                    onClick = {
                        confirmDiscard = false
                        vm.discardReview()
                    },
                ) { Text(strings.financesDiscardReview, color = palette.destructive) }
            },
            dismissButton = {
                TextButton(onClick = { confirmDiscard = false }) { Text(strings.cancel) }
            },
        )
    }
}

@Composable
private fun FinancesConceptMovementList(
    group: FinancesReviewConceptGroup,
    state: FinancesReviewState,
    vm: FinancesViewModel,
    strings: Strings,
    locale: String,
) {
    val palette = LocalPalette.current
    val envelopes = vm.envelopes.filter { it.accountId == state.accountId }
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        for (row in group.rows) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(palette.background, RoundedCornerShape(10.dp))
                    .border(1.dp, palette.border, RoundedCornerShape(10.dp))
                    .padding(8.dp)
                    .testTag("review-row-${row.rowId}"),
                verticalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    Checkbox(
                        checked = row.selected,
                        onCheckedChange = { checked ->
                            vm.updateReview { it.withSelected(row.rowId, checked) }
                        },
                    )
                    Text(formatDay(row.occurredOn, locale), fontSize = 11.sp, color = palette.mutedForeground)
                    Text(
                        row.concept,
                        fontSize = 12.sp,
                        fontWeight = FontWeight.SemiBold,
                        modifier = Modifier.weight(1f),
                        maxLines = 2,
                    )
                    FinancesAmount(
                        amountMinor = row.amountMinor,
                        currency = state.currency,
                        locale = locale,
                        fontSize = 12.sp,
                        fontWeight = FontWeight.Bold,
                    )
                }
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    Text(
                        "${financesCategoryLabel(row.categoryKey, vm.catalogue, strings)} · " +
                            "${financesEnvelopeLabel(row.envelopeId, envelopes, strings)}",
                        fontSize = 11.sp,
                        color = palette.mutedForeground,
                        modifier = Modifier.weight(1f),
                    )
                    FinancesPill(
                        financesConfidenceLabel(row.confidence, strings),
                        palette.muted,
                        palette.mutedForeground,
                    )
                    TextButton(onClick = { vm.updateReview { it.withRemovedRow(row.rowId) } }) {
                        Text(strings.financesRemoveRow, fontSize = 11.sp, color = palette.destructive)
                    }
                }
                if (row.identicalInBatch) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text(
                            strings.financesIdenticalWarning,
                            fontSize = 11.sp,
                            color = palette.warning,
                            modifier = Modifier.weight(1f),
                        )
                        TextButton(onClick = { vm.updateReview { it.withRemovedRow(row.rowId) } }) {
                            Text(strings.remove, fontSize = 11.sp, color = palette.destructive)
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun FinancesConceptCard(
    group: FinancesReviewConceptGroup,
    mode: String,
    state: FinancesReviewState,
    vm: FinancesViewModel,
    strings: Strings,
    locale: String,
    expanded: Boolean,
    showMovements: Boolean,
    onToggleExpanded: () -> Unit,
    onToggleMovements: () -> Unit,
    onPick: (String) -> Unit,
) {
    val palette = LocalPalette.current
    val envelopes = vm.envelopes.filter { it.accountId == state.accountId }
    val representative = group.representative
    FinancesCard(Modifier.testTag("finances-concept-card-${group.key}")) {
        Row(verticalAlignment = Alignment.Top, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text(group.concept, fontSize = 14.sp, fontWeight = FontWeight.Bold, maxLines = 2)
                Text(
                    "${if (group.direction == "debit") strings.financesOut else strings.financesIn} · " +
                        strings.financesMovementsCount.replace("{count}", group.count.toString()),
                    fontSize = 11.sp,
                    color = palette.mutedForeground,
                )
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(4.dp),
                ) {
                    Text("${strings.financesTotal}: ", fontSize = 11.sp, color = palette.mutedForeground)
                    FinancesAmount(
                        amountMinor = group.totalMinor,
                        currency = state.currency,
                        locale = locale,
                        fontSize = 11.sp,
                        fontWeight = FontWeight.SemiBold,
                    )
                }
                if (group.selectedCount != group.count) {
                    Text(
                        "${group.selectedCount} / ${group.count}",
                        fontSize = 11.sp,
                        color = palette.mutedForeground,
                    )
                }
                Text(
                    strings.financesReviewConfidenceBreakdown
                        .replace("{high}", group.highCount.toString())
                        .replace("{medium}", group.mediumCount.toString())
                        .replace("{low}", group.lowCount.toString()),
                    fontSize = 11.sp,
                    color = palette.mutedForeground,
                )
            }
            FinancesPill(
                financesConfidenceLabel(group.worstConfidence, strings),
                palette.muted,
                palette.mutedForeground,
            )
        }
        if (representative != null) {
            Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text(
                    financesCategoryLabel(representative.categoryKey, vm.catalogue, strings),
                    fontSize = 12.sp,
                    fontWeight = FontWeight.SemiBold,
                )
                Text(
                    financeRowAttributeSummary(representative, strings),
                    fontSize = 11.sp,
                    color = palette.mutedForeground,
                )
                Text(
                    "${strings.financesEnvelope}: " +
                        financesEnvelopeLabel(representative.envelopeId, envelopes, strings),
                    fontSize = 11.sp,
                    color = palette.mutedForeground,
                )
            }
        }
        if (group.mixed) {
            Text(
                strings.financesReviewMixedProposal,
                fontSize = 11.sp,
                fontWeight = FontWeight.SemiBold,
                color = palette.destructive,
            )
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedButton(
                    onClick = {
                        vm.updateReview {
                            it.withAppliedConceptClassification(group.key, group.representative?.rowId)
                        }
                    },
                    modifier = Modifier.weight(1f),
                ) { Text(strings.financesReviewApplyAll, fontSize = 11.sp) }
                OutlinedButton(
                    onClick = { vm.updateReview { it.withIndividualConcept(group.key) } },
                    modifier = Modifier.weight(1f),
                ) { Text(strings.financesReviewResolveIndividually, fontSize = 11.sp) }
            }
        }
        if (mode == "confirm") {
            val learnLabel = when {
                group.learnRule -> strings.financesLearnRule
                group.hasMatchedRule -> strings.financesRuleExisting
                else -> strings.financesReviewDoNotRemember
            }
            Row(verticalAlignment = Alignment.CenterVertically) {
                Checkbox(
                    checked = group.learnRule,
                    onCheckedChange = {
                        vm.updateReview { it.toggleConceptLearnRule(group.key) }
                    },
                )
                Column(Modifier.weight(1f)) {
                    Text(learnLabel, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                    Text(
                        when {
                            group.learnRule -> strings.financesRuleWillLearn
                            group.hasMatchedRule -> strings.financesRuleExisting
                            else -> strings.financesReviewIndividualNote
                        },
                        fontSize = 11.sp,
                        color = palette.mutedForeground,
                    )
                }
            }
            if (!group.categoryVariable) {
                TextButton(
                    onClick = { vm.updateReview { it.withConceptVariable(group.key, true) } },
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Text(strings.financesMarkVariable, fontSize = 12.sp, color = palette.mutedForeground)
                }
            }
        }
        TextButton(onClick = onToggleExpanded, modifier = Modifier.fillMaxWidth()) {
            Text(
                if (expanded) strings.financesReviewCollapse else strings.financesReviewEdit,
                fontSize = 12.sp,
                color = palette.accent,
            )
        }
        if (expanded && representative != null) {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                FinancesSelectField(
                    label = strings.financesCategory,
                    value = financesCategoryLabel(representative.categoryKey, vm.catalogue, strings),
                    onClick = { onPick("category") },
                )
                FinancesSelectField(
                    label = strings.financesEnvelope,
                    value = financesEnvelopeLabel(representative.envelopeId, envelopes, strings),
                    onClick = { onPick("envelope") },
                )
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    FinancesSelectField(
                        label = strings.financesBeneficiary,
                        value = financesBeneficiaryLabel(representative.beneficiary, strings),
                        onClick = { onPick("beneficiary") },
                        modifier = Modifier.weight(1f),
                    )
                    FinancesSelectField(
                        label = strings.financesReimbursable,
                        value = financesReimbursableLabel(representative.reimbursable, strings),
                        onClick = { onPick("reimbursable") },
                        modifier = Modifier.weight(1f),
                    )
                }
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    FinancesSelectField(
                        label = strings.financesNature,
                        value = financesNatureLabel(representative.nature, strings),
                        onClick = { onPick("nature") },
                        modifier = Modifier.weight(1f),
                    )
                    FinancesSelectField(
                        label = strings.financesRecurring,
                        value = financesRecurringLabel(representative.recurring, strings),
                        onClick = { onPick("recurring") },
                        modifier = Modifier.weight(1f),
                    )
                }
                FinancesSelectField(
                    label = strings.financesCostType,
                    value = financesCostTypeLabel(representative.costType, strings),
                    onClick = { onPick("cost_type") },
                )
            }
        }
        TextButton(onClick = onToggleMovements, modifier = Modifier.fillMaxWidth()) {
            Text(
                if (showMovements) strings.financesReviewCollapse else strings.financesReviewSeeMovements,
                fontSize = 12.sp,
                color = palette.accent,
            )
        }
        if (showMovements) {
            FinancesConceptMovementList(group, state, vm, strings, locale)
        }
    }
}

@Composable
private fun FinancesIndividualRowCard(
    row: FinancesReviewRow,
    state: FinancesReviewState,
    vm: FinancesViewModel,
    strings: Strings,
    locale: String,
    onPick: (String) -> Unit,
) {
    val palette = LocalPalette.current
    val envelopes = vm.envelopes.filter { it.accountId == state.accountId }
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .background(palette.background, RoundedCornerShape(12.dp))
            .border(1.dp, palette.border, RoundedCornerShape(12.dp))
            .padding(10.dp)
            .testTag("review-row-${row.rowId}"),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            Checkbox(
                checked = row.selected,
                onCheckedChange = { checked ->
                    vm.updateReview { it.withSelected(row.rowId, checked) }
                },
            )
            Text(formatDay(row.occurredOn, locale), fontSize = 11.sp, color = palette.mutedForeground)
            Text(
                row.concept,
                fontSize = 12.sp,
                fontWeight = FontWeight.SemiBold,
                modifier = Modifier.weight(1f),
                maxLines = 2,
            )
            FinancesAmount(
                amountMinor = row.amountMinor,
                currency = state.currency,
                locale = locale,
                fontSize = 12.sp,
                fontWeight = FontWeight.Bold,
            )
            FinancesPill(
                financesConfidenceLabel(row.confidence, strings),
                palette.muted,
                palette.mutedForeground,
            )
        }
        row.modelEstimate?.let { estimate ->
            Text(
                strings.financesModelEstimate.replace("{value}", (estimate * 100).roundToInt().toString()),
                fontSize = 11.sp,
                color = palette.mutedForeground,
            )
        }
        if (row.identicalInBatch) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(
                    strings.financesIdenticalWarning,
                    fontSize = 11.sp,
                    color = palette.warning,
                    modifier = Modifier.weight(1f),
                )
                TextButton(onClick = { vm.updateReview { it.withRemovedRow(row.rowId) } }) {
                    Text(strings.remove, fontSize = 11.sp, color = palette.destructive)
                }
            }
        }
        FinancesSelectField(
            label = strings.financesCategory,
            value = financesCategoryLabel(row.categoryKey, vm.catalogue, strings),
            onClick = { onPick("category") },
        )
        FinancesSelectField(
            label = strings.financesEnvelope,
            value = financesEnvelopeLabel(row.envelopeId, envelopes, strings),
            onClick = { onPick("envelope") },
        )
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            FinancesSelectField(
                label = strings.financesBeneficiary,
                value = financesBeneficiaryLabel(row.beneficiary, strings),
                onClick = { onPick("beneficiary") },
                modifier = Modifier.weight(1f),
            )
            FinancesSelectField(
                label = strings.financesReimbursable,
                value = financesReimbursableLabel(row.reimbursable, strings),
                onClick = { onPick("reimbursable") },
                modifier = Modifier.weight(1f),
            )
        }
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            FinancesSelectField(
                label = strings.financesNature,
                value = financesNatureLabel(row.nature, strings),
                onClick = { onPick("nature") },
                modifier = Modifier.weight(1f),
            )
            FinancesSelectField(
                label = strings.financesRecurring,
                value = financesRecurringLabel(row.recurring, strings),
                onClick = { onPick("recurring") },
                modifier = Modifier.weight(1f),
            )
        }
        FinancesSelectField(
            label = strings.financesCostType,
            value = financesCostTypeLabel(row.costType, strings),
            onClick = { onPick("cost_type") },
        )
        TextButton(
            onClick = { vm.updateReview { it.withRemovedRow(row.rowId) } },
            modifier = Modifier.fillMaxWidth(),
        ) {
            Text(strings.financesRemoveRow, fontSize = 12.sp, color = palette.destructive)
        }
    }
}

@Composable
private fun ReviewBlockersCard(state: FinancesReviewState, strings: Strings) {
    val palette = LocalPalette.current
    val blockers = state.blockers()
    val lines = buildList {
        if (blockers.noRows) add(strings.financesReviewNoRows)
        if (blockers.missingCategory > 0) {
            add(strings.financesMissingCategoryHint.replace("{count}", blockers.missingCategory.toString()))
        }
        if (blockers.missingAttributes > 0) {
            add(strings.financesMissingAttributesHint.replace("{count}", blockers.missingAttributes.toString()))
        }
        if (blockers.mixedProposal > 0) add(strings.financesReviewMixedProposal)
        if (blockers.ackMissing) add(strings.financesAckHint)
    }
    val blocking = lines.isNotEmpty()
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .background(
                if (blocking) palette.destructive.copy(alpha = 0.08f) else palette.surface,
                RoundedCornerShape(16.dp),
            )
            .border(
                1.dp,
                if (blocking) palette.destructive.copy(alpha = 0.5f) else palette.border,
                RoundedCornerShape(16.dp),
            )
            .padding(14.dp),
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        if (state.blockedNotice || state.step == FINANCES_REVIEW_STEP_CONFIRM) {
            Text(
                strings.financesReviewBlockedNotice,
                fontSize = 12.sp,
                fontWeight = FontWeight.SemiBold,
                color = palette.destructive,
            )
        }
        if (!blocking) {
            Text(strings.financesReviewNoBlockers, fontSize = 12.sp, color = palette.mutedForeground)
        } else {
            Text(
                strings.financesReviewBlockingTitle,
                fontSize = 13.sp,
                fontWeight = FontWeight.Bold,
                color = palette.destructive,
            )
            for (line in lines) {
                Text("• $line", fontSize = 12.sp, color = palette.destructive)
            }
        }
    }
}

@Composable
private fun ReviewSummaryLine(text: String) {
    Text(text, fontSize = 12.sp, color = LocalPalette.current.foreground)
}

@Composable
private fun ReviewSummaryCard(state: FinancesReviewState, strings: Strings, locale: String) {
    val palette = LocalPalette.current
    val masked = LocalPrivacyMasked.current
    val summary = state.summary()
    val checksumLabel = when (state.checksum.status) {
        "ok" -> strings.financesChecksumOk
        "mismatch" -> strings.financesChecksumMismatch
        else -> strings.financesChecksumUnverifiable
    }
    val checksumValue = if (state.needsChecksumAck()) {
        "$checksumLabel · ${if (state.acknowledged) strings.financesReviewAcknowledged else strings.financesAckHint}"
    } else {
        checksumLabel
    }
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .background(palette.surface, RoundedCornerShape(16.dp))
            .border(1.dp, palette.border, RoundedCornerShape(16.dp))
            .padding(14.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Text(strings.financesReviewSummaryTitle, fontSize = 14.sp, fontWeight = FontWeight.Bold)
        ReviewSummaryLine(
            strings.financesPeriod
                .replace("{from}", formatDay(state.periodStart, locale))
                .replace("{to}", formatDay(state.periodEnd, locale)),
        )
        ReviewSummaryLine("${strings.financesCurrency}: ${state.currency}")
        ReviewSummaryLine("${strings.financesReviewConcepts}: ${summary.conceptCount}")
        ReviewSummaryLine("${strings.financesReviewMovementsToCreate}: ${summary.selectedCount}")
        ReviewSummaryLine(
            "${strings.financesTotal}: " +
                maskedMoney(masked, summary.selectedTotalMinor, state.currency, locale),
        )
        if (summary.omittedCount > 0) {
            ReviewSummaryLine("${strings.financesReviewRowsOmitted}: ${summary.omittedCount}")
        }
        ReviewSummaryLine("${strings.financesReviewRulesToLearn}: ${summary.learnRuleCount}")
        ReviewSummaryLine("${strings.financesReviewNewRows}: ${summary.newRowCount}")
        ReviewSummaryLine("${strings.financesReviewMatchedRuleRows}: ${summary.matchedRuleCount}")
        if (summary.individualCount > 0) {
            ReviewSummaryLine(
                "${strings.financesReviewIndividualReviewed}: ${summary.individualCount}",
            )
        }
        if (summary.identicalCount > 0) {
            ReviewSummaryLine("${strings.financesReviewIdenticalRows}: ${summary.identicalCount}")
            Text(strings.financesIdenticalWarning, fontSize = 12.sp, color = palette.warning)
        }
        ReviewSummaryLine(
            strings.financesReviewConfidenceBreakdown
                .replace("{high}", summary.highCount.toString())
                .replace("{medium}", summary.mediumCount.toString())
                .replace("{low}", summary.lowCount.toString()),
        )
        ReviewSummaryLine("${strings.financesChecksumTitle}: $checksumValue")
        if (state.warnings.isNotEmpty()) {
            Text(strings.financesReviewWarnings, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
            for (warning in state.warnings) {
                Text(
                    "• ${financesReviewWarningText(warning, strings)}",
                    fontSize = 12.sp,
                    color = palette.mutedForeground,
                )
            }
        }
    }
}

@Composable
private fun PickerForAttribute(
    title: String,
    options: List<Pair<String, String>>,
    selected: String?,
    onSelect: (String) -> Unit,
    onDismiss: () -> Unit,
) {
    FinancesPickerSheet(
        title = title,
        options = options,
        selectedKey = selected,
        onSelect = onSelect,
        onDismiss = onDismiss,
    )
}

@Composable
private fun ChecksumCard(
    state: FinancesReviewState,
    strings: Strings,
    locale: String,
    onAck: (Boolean) -> Unit,
) {
    val palette = LocalPalette.current
    val masked = LocalPrivacyMasked.current
    val needsAck = state.needsChecksumAck()
    val ok = !needsAck
    val statusColor = when {
        ok -> palette.success
        state.checksum.status == "mismatch" -> palette.destructive
        else -> palette.warning
    }
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .background(statusColor.copy(alpha = 0.08f), RoundedCornerShape(16.dp))
            .border(1.dp, statusColor.copy(alpha = 0.5f), RoundedCornerShape(16.dp))
            .padding(14.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Text(strings.financesChecksumTitle, fontSize = 14.sp, fontWeight = FontWeight.Bold, color = statusColor)
        val message = when {
            ok -> strings.financesChecksumOkMessage
            state.checksum.status == "mismatch" -> strings.financesChecksumMismatchDetail
            else -> strings.financesChecksumUnverifiableDetail
        }
        Text(message, fontSize = 12.sp, color = palette.foreground)
        for (check in state.checksum.checks) {
            val label = when (check.key) {
                "balance" -> strings.financesBalanceChange
                "total_in" -> strings.financesMoneyIn
                "total_out" -> strings.financesMoneyOut
                else -> check.key
            }
            Column(verticalArrangement = Arrangement.spacedBy(1.dp)) {
                Text(
                    label,
                    fontSize = 11.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = if (check.ok) palette.foreground else statusColor,
                )
                Text(
                    "${strings.financesDeclared} ${maskedMoney(masked, check.declared, state.currency, locale)} · " +
                        "${strings.financesCalculated} ${maskedMoney(masked, check.calculated, state.currency, locale)}",
                    fontSize = 11.sp,
                    color = palette.mutedForeground,
                )
                if (check.difference != 0L) {
                    Text(
                        "${strings.financesDifference} ${maskedMoney(masked, check.difference, state.currency, locale)}",
                        fontSize = 11.sp,
                        color = statusColor,
                    )
                }
            }
        }
        if (needsAck) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clickable { onAck(!state.acknowledged) }
                    .padding(vertical = 2.dp),
                verticalAlignment = Alignment.Top,
            ) {
                Checkbox(
                    checked = state.acknowledged,
                    onCheckedChange = { checked -> onAck(checked) },
                )
                Text(
                    if (state.checksum.status == "mismatch") strings.financesAckMismatch else strings.financesAckUnverifiable,
                    fontSize = 12.sp,
                    modifier = Modifier.weight(1f).padding(top = 12.dp),
                )
            }
        }
    }
}

@Composable
private fun FinancesImportResult(
    vm: FinancesViewModel,
    strings: Strings,
    onViewMovements: () -> Unit,
    onViewBudgets: () -> Unit = {},
) {
    val palette = LocalPalette.current
    val state = vm.review ?: return
    val result = state.result ?: return
    val account = vm.accounts.firstOrNull { it.id == state.accountId }
    val bankName = account?.bankAccounts?.firstOrNull { it.id == state.bankAccountId }?.name
    Column(
        modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(vertical = 8.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        FinancesNoticeBanner(strings.financesImportComplete)
        FinancesCard {
            Text(
                strings.financesImportDestination,
                fontSize = 10.sp,
                fontWeight = FontWeight.SemiBold,
                color = palette.mutedForeground,
            )
            Text(
                "${strings.financesAccountSelector}: ${account?.name ?: "—"} · " +
                    "${strings.financesBankAccount}: ${bankName ?: "—"}",
                fontSize = 12.sp,
                fontWeight = FontWeight.SemiBold,
            )
            Text(
                strings.financesCreatedMovements.replace("{count}", result.created.toString()),
                fontSize = 15.sp,
                fontWeight = FontWeight.Bold,
            )
            if (result.skipped.isNotEmpty()) {
                Text(
                    strings.financesSkippedRows.replace("{count}", result.skipped.size.toString()),
                    fontSize = 12.sp,
                    color = palette.mutedForeground,
                )
            }
        }
        if (result.budgetAlerts.isNotEmpty()) {
            FinancesCard(Modifier.testTag("finances-budget-alerts")) {
                Text(
                    strings.financesBudgetsAlertsTitle,
                    fontSize = 13.sp,
                    fontWeight = FontWeight.SemiBold,
                )
                Text(
                    strings.financesBudgetsAlertsNote,
                    fontSize = 11.sp,
                    color = palette.mutedForeground,
                )
                for (alert in result.budgetAlerts) {
                    val tone = if (alert.status == "exceeded") palette.destructive else palette.warning
                    Text(
                        financesBudgetAlertText(alert, vm.catalogue, strings),
                        fontSize = 12.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = tone,
                        modifier = Modifier.testTag("finances-budget-alert-${alert.groupKey}"),
                    )
                }
            }
        }
        Button(
            onClick = {
                vm.clearReview()
                onViewMovements()
            },
            modifier = Modifier.fillMaxWidth().height(46.dp),
        ) { Text(strings.financesViewMovements) }
        if (result.budgetAlerts.isNotEmpty()) {
            OutlinedButton(
                onClick = {
                    vm.clearReview()
                    onViewBudgets()
                },
                modifier = Modifier.fillMaxWidth().height(46.dp).testTag("finances-budget-alerts-view"),
            ) { Text(strings.financesBudgetsView) }
        }
        OutlinedButton(
            onClick = { vm.clearReview() },
            modifier = Modifier.fillMaxWidth().height(46.dp),
        ) { Text(strings.financesImportAnother) }
    }
}
