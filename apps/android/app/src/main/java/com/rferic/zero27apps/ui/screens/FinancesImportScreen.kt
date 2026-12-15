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
import androidx.compose.ui.text.font.FontWeight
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
import java.util.UUID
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

internal data class FinancesPickedFile(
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
) {
    val review = vm.review
    when {
        review?.result != null -> FinancesImportResult(
            vm = vm,
            strings = strings,
            onViewMovements = onViewMovements,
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
    var accountPicker by remember { mutableStateOf(false) }
    var showCreateAccount by remember { mutableStateOf(false) }
    var addBankForId by remember { mutableStateOf<String?>(null) }
    var bankId by remember(account?.id) { mutableStateOf(account?.bankAccounts?.firstOrNull()?.id) }
    var bankPicker by remember { mutableStateOf(false) }
    var picked by remember { mutableStateOf<FinancesPickedFile?>(null) }
    var localError by remember { mutableStateOf<String?>(null) }
    var extracting by remember { mutableStateOf(false) }

    val picker = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        if (uri == null) return@rememberLauncherForActivityResult
        localError = null
        picked = null
        scope.launch {
            when (val result = readFinancesFile(context, uri)) {
                is FinancesPickResult.Ok -> picked = result.file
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
        Button(
            onClick = {
                val currentAccount = account ?: return@Button
                val currentBank = bank ?: return@Button
                val file = picked ?: return@Button
                extracting = true
                vm.error = null
                localError = null
                scope.launch {
                    runCatching {
                        api.financesExtract(
                            accountId = currentAccount.id,
                            bankAccountId = currentBank.id,
                            fileName = file.name,
                            mime = file.mime,
                            bytes = file.bytes,
                        )
                    }.onSuccess { review ->
                        vm.openReview(review, UUID.randomUUID().toString())
                        picked = null
                    }.onFailure { failure ->
                        localError = financesErrorText(failure, strings)
                    }
                    extracting = false
                }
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

private data class FinancesReviewPicker(val rowId: String, val kind: String)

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
    var expandedRowId by remember { mutableStateOf<String?>(null) }
    var picker by remember { mutableStateOf<FinancesReviewPicker?>(null) }
    var confirmDiscard by remember { mutableStateOf(false) }
    val account = vm.accounts.firstOrNull { it.id == state.accountId }
    val bankName = account?.bankAccounts?.firstOrNull { it.id == state.bankAccountId }?.name
    val blockers = state.blockers()
    val envelopes = vm.envelopes.filter { it.accountId == state.accountId }

    fun confirm() {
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
                    vm.reviewFailed(financesErrorText(failure, strings), expired)
                }
        }
    }

    Column(modifier = Modifier.fillMaxSize().padding(vertical = 8.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Text(strings.financesReviewTitle, fontSize = 16.sp, fontWeight = FontWeight.Bold)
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
        Column(
            modifier = Modifier.weight(1f).verticalScroll(rememberScrollState()).padding(top = 8.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            FinancesNoticeBanner(strings.financesMemoryWarning, warning = true)
            ChecksumCard(state, strings, locale) { checked ->
                vm.updateReview { it.withAcknowledged(checked) }
            }
            Text(
                strings.financesMovementsCount.replace("{count}", state.rows.size.toString()),
                fontSize = 11.sp,
                color = palette.mutedForeground,
            )
            for (row in state.rows) {
                ReviewRowCard(
                    row = row,
                    expanded = expandedRowId == row.rowId,
                    state = state,
                    vm = vm,
                    strings = strings,
                    locale = locale,
                    onToggle = {
                        expandedRowId = if (expandedRowId == row.rowId) null else row.rowId
                    },
                    onPick = { kind -> picker = FinancesReviewPicker(row.rowId, kind) },
                )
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
            val hint = when {
                blockers.missingCategory > 0 -> strings.financesMissingCategoryHint
                    .replace("{count}", blockers.missingCategory.toString())
                blockers.missingAttributes > 0 -> strings.financesMissingAttributesHint
                    .replace("{count}", blockers.missingAttributes.toString())
                blockers.ackMissing -> strings.financesAckHint
                else -> null
            }
            if (hint != null) {
                Text(hint, fontSize = 11.sp, color = palette.mutedForeground)
            }
            Button(
                onClick = ::confirm,
                enabled = state.canConfirm(),
                modifier = Modifier.fillMaxWidth().height(46.dp),
            ) {
                Text(
                    if (state.submitting) {
                        strings.financesConfirming
                    } else {
                        strings.financesConfirmWithCount.replace("{count}", state.rows.size.toString())
                    },
                    fontSize = 14.sp,
                    fontWeight = FontWeight.SemiBold,
                )
            }
        }
    }

    picker?.let { target ->
        val row = state.rows.firstOrNull { it.rowId == target.rowId }
        if (row == null) {
            picker = null
        } else {
            when (target.kind) {
                "category" -> FinancesCategorySheet(
                    catalogue = vm.catalogue,
                    selectedKey = row.categoryKey,
                    strings = strings,
                    onSelect = { key ->
                        vm.updateReview { it.withCategory(target.rowId, key) }
                        picker = null
                    },
                    onDismiss = { picker = null },
                )
                "envelope" -> FinancesPickerSheet(
                    title = strings.financesEnvelope,
                    options = listOf("" to strings.financesNoEnvelope) + envelopes.map { it.id to it.name },
                    selectedKey = row.envelopeId ?: "",
                    onSelect = { value ->
                        vm.updateReview {
                            it.withUpdatedRow(target.rowId) { current ->
                                current.copy(envelopeId = value.ifBlank { null })
                            }
                        }
                        picker = null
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
                    onSelect = { value ->
                        vm.updateReview { it.withUpdatedRow(target.rowId) { current -> current.copy(nature = value) } }
                        picker = null
                    },
                    onDismiss = { picker = null },
                )
                "recurring" -> PickerForAttribute(
                    title = strings.financesRecurring,
                    options = listOf("yes" to strings.financesYes, "no" to strings.financesNo),
                    selected = row.recurring,
                    onSelect = { value ->
                        vm.updateReview { it.withUpdatedRow(target.rowId) { current -> current.copy(recurring = value) } }
                        picker = null
                    },
                    onDismiss = { picker = null },
                )
                "cost_type" -> PickerForAttribute(
                    title = strings.financesCostType,
                    options = listOf("fixed" to strings.financesFixed, "variable" to strings.financesVariable),
                    selected = row.costType,
                    onSelect = { value ->
                        vm.updateReview { it.withUpdatedRow(target.rowId) { current -> current.copy(costType = value) } }
                        picker = null
                    },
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
                    onSelect = { value ->
                        vm.updateReview { it.withUpdatedRow(target.rowId) { current -> current.copy(beneficiary = value) } }
                        picker = null
                    },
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
                    onSelect = { value ->
                        vm.updateReview { it.withUpdatedRow(target.rowId) { current -> current.copy(reimbursable = value) } }
                        picker = null
                    },
                    onDismiss = { picker = null },
                )
                else -> picker = null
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
private fun ReviewRowCard(
    row: FinancesReviewRow,
    expanded: Boolean,
    state: FinancesReviewState,
    vm: FinancesViewModel,
    strings: Strings,
    locale: String,
    onToggle: () -> Unit,
    onPick: (String) -> Unit,
) {
    val palette = LocalPalette.current
    val confidenceColor = when (row.confidence) {
        "high" -> palette.success
        "medium" -> palette.warning
        else -> palette.destructive
    }
    val confidenceBg = when (row.confidence) {
        "high" -> palette.successSubtle
        "medium" -> palette.warning.copy(alpha = 0.14f)
        else -> palette.destructive.copy(alpha = 0.12f)
    }
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .background(palette.surface, RoundedCornerShape(16.dp))
            .border(
                if (expanded) 1.5.dp else 1.dp,
                if (expanded) palette.accent else palette.border,
                RoundedCornerShape(16.dp),
            )
            .padding(12.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth().clickable(onClick = onToggle),
            verticalAlignment = Alignment.Top,
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text(formatDay(row.occurredOn, locale), fontSize = 11.sp, color = palette.mutedForeground)
                Text(
                    row.concept,
                    fontSize = 13.sp,
                    fontWeight = FontWeight.SemiBold,
                    maxLines = 2,
                )
                val category = financesCategoryLabel(row.categoryKey, vm.catalogue, strings)
                Text(
                    "$category · ${financesEnvelopeLabel(row.envelopeId, vm.envelopes.filter { it.accountId == state.accountId }, strings)}",
                    fontSize = 11.sp,
                    color = if (row.categoryKey == null) palette.destructive else palette.mutedForeground,
                )
                val leaf = vm.catalogue.allLeaves.firstOrNull { it.key == row.categoryKey }
                val groupLabel = vm.catalogue.groups.firstOrNull { it.key == leaf?.groupKey }?.label
                if (groupLabel != null || row.categoryKey != null) {
                    Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                        if (groupLabel != null) {
                            FinancesPill(groupLabel, palette.muted, palette.mutedForeground)
                        }
                        if (row.categoryKey?.startsWith("banca.") == true) {
                            FinancesPill(
                                strings.financesNotSpending,
                                palette.warning.copy(alpha = 0.14f),
                                palette.warning,
                            )
                        }
                        if (row.categoryKey?.startsWith("trabajo.") == true) {
                            FinancesPill(
                                strings.financesWork,
                                palette.accent.copy(alpha = 0.14f),
                                palette.accent,
                            )
                        }
                    }
                }
            }
            Column(horizontalAlignment = Alignment.End, verticalArrangement = Arrangement.spacedBy(4.dp)) {
                FinancesAmount(
                    amountMinor = row.amountMinor,
                    currency = state.currency,
                    locale = locale,
                    fontSize = 13.sp,
                    fontWeight = FontWeight.Bold,
                    color = if (row.amountMinor > 0) palette.success else palette.foreground,
                )
                FinancesPill(financesConfidenceLabel(row.confidence, strings), confidenceBg, confidenceColor)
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
        if (row.categoryVariable) {
            Text(strings.financesVariableConcept, fontSize = 11.sp, color = palette.warning)
        }
        if (expanded) {
            if (row.categoryVariable) {
                TextButton(
                    onClick = { vm.updateReview { it.withCategoryVariable(row.rowId, false) } },
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Text(strings.financesRememberCategory, fontSize = 12.sp, color = palette.accent)
                }
            }
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                FinancesSelectField(
                    label = strings.financesCategory,
                    value = financesCategoryLabel(row.categoryKey, vm.catalogue, strings),
                    onClick = { onPick("category") },
                )
                FinancesSelectField(
                    label = strings.financesEnvelope,
                    value = financesEnvelopeLabel(
                        row.envelopeId,
                        vm.envelopes.filter { it.accountId == state.accountId },
                        strings,
                    ),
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
                if (!row.categoryVariable) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Checkbox(
                            checked = row.learnRule,
                            onCheckedChange = { checked ->
                                vm.updateReview { it.withLearnRule(row.rowId, checked) }
                            },
                        )
                        Column(Modifier.weight(1f)) {
                            Text(strings.financesLearnRule, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                            Text(
                                if (row.learnRule) strings.financesRuleWillLearn else strings.financesRuleExisting,
                                fontSize = 11.sp,
                                color = palette.mutedForeground,
                            )
                        }
                    }
                    TextButton(
                        onClick = { vm.updateReview { it.withCategoryVariable(row.rowId, true) } },
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Text(strings.financesMarkVariable, fontSize = 12.sp, color = palette.mutedForeground)
                    }
                }
                row.modelEstimate?.let { estimate ->
                    Text(
                        strings.financesModelEstimate.replace("{value}", (estimate * 100).roundToInt().toString()),
                        fontSize = 11.sp,
                        color = palette.mutedForeground,
                    )
                }
                TextButton(
                    onClick = { vm.updateReview { it.withRemovedRow(row.rowId) } },
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Text(strings.financesRemoveRow, color = palette.destructive, fontSize = 12.sp)
                }
            }
        }
    }
}

@Composable
private fun FinancesImportResult(
    vm: FinancesViewModel,
    strings: Strings,
    onViewMovements: () -> Unit,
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
        Button(
            onClick = {
                vm.clearReview()
                onViewMovements()
            },
            modifier = Modifier.fillMaxWidth().height(46.dp),
        ) { Text(strings.financesViewMovements) }
        OutlinedButton(
            onClick = { vm.clearReview() },
            modifier = Modifier.fillMaxWidth().height(46.dp),
        ) { Text(strings.financesImportAnother) }
    }
}
