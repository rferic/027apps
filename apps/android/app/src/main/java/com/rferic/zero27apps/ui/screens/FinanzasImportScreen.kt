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
import com.rferic.zero27apps.data.FinanzasReviewDto
import com.rferic.zero27apps.data.FinanzasReviewRowDto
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

internal const val FINANZAS_MAX_FILE_BYTES = 4 * 1024 * 1024

internal data class FinanzasPickedFile(
    val name: String,
    val mime: String,
    val bytes: ByteArray,
)

private sealed interface FinanzasPickResult {
    data class Ok(val file: FinanzasPickedFile) : FinanzasPickResult
    data object TooBig : FinanzasPickResult
    data object Unreadable : FinanzasPickResult
}

private suspend fun readFinanzasFile(context: Context, uri: Uri): FinanzasPickResult =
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
        if (size != null && size > FINANZAS_MAX_FILE_BYTES) return@withContext FinanzasPickResult.TooBig
        val bytes = runCatching {
            resolver.openInputStream(uri)?.use { stream ->
                val buffer = ByteArray(FINANZAS_MAX_FILE_BYTES + 1)
                var read = 0
                while (read < buffer.size) {
                    val chunk = stream.read(buffer, read, buffer.size - read)
                    if (chunk <= 0) break
                    read += chunk
                }
                if (read > FINANZAS_MAX_FILE_BYTES) null else buffer.copyOf(read)
            }
        }.getOrNull() ?: return@withContext FinanzasPickResult.Unreadable
        val mime = resolver.getType(uri)?.takeIf { it.isNotBlank() } ?: run {
            when (name.substringAfterLast('.', "").lowercase()) {
                "pdf" -> "application/pdf"
                "csv" -> "text/csv"
                "xlsx" -> "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                "xls" -> "application/vnd.ms-excel"
                else -> "application/octet-stream"
            }
        }
        FinanzasPickResult.Ok(FinanzasPickedFile(name, mime, bytes))
    }

@Composable
internal fun FinanzasImportContent(
    api: ApiClient,
    vm: FinanzasViewModel,
    strings: Strings,
    locale: String,
    onViewMovements: () -> Unit,
) {
    val review = vm.review
    when {
        review?.result != null -> FinanzasImportResult(
            vm = vm,
            strings = strings,
            onViewMovements = onViewMovements,
        )
        review != null -> FinanzasReviewContent(
            api = api,
            vm = vm,
            state = review,
            strings = strings,
            locale = locale,
        )
        else -> FinanzasUploadContent(
            api = api,
            vm = vm,
            strings = strings,
        )
    }
}

@Composable
private fun FinanzasUploadContent(
    api: ApiClient,
    vm: FinanzasViewModel,
    strings: Strings,
) {
    val palette = LocalPalette.current
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val account = vm.selectedAccount
    var bankId by remember(account?.id) { mutableStateOf(account?.bankAccounts?.firstOrNull()?.id) }
    var bankPicker by remember { mutableStateOf(false) }
    var picked by remember { mutableStateOf<FinanzasPickedFile?>(null) }
    var localError by remember { mutableStateOf<String?>(null) }
    var extracting by remember { mutableStateOf(false) }

    val picker = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        if (uri == null) return@rememberLauncherForActivityResult
        localError = null
        picked = null
        scope.launch {
            when (val result = readFinanzasFile(context, uri)) {
                is FinanzasPickResult.Ok -> picked = result.file
                FinanzasPickResult.TooBig -> localError = strings.finanzasFileTooBig
                FinanzasPickResult.Unreadable -> localError = strings.finanzasFileReadError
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
    val canExtract = account != null && bank != null && picked != null && !viewer && !extracting

    Column(
        modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(vertical = 8.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        vm.error?.let { error ->
            FinanzasErrorBanner(error)
            TextButton(onClick = { vm.error = null }) { Text(strings.close) }
        }
        FinanzasSectionTitle(strings.finanzasImportTitle)
        FinanzasCard {
            Text(strings.finanzasImportLead, fontSize = 12.sp, color = palette.mutedForeground)
            if (account == null) {
                Text(strings.finanzasNoAccounts, fontSize = 13.sp, color = palette.mutedForeground)
                return@FinanzasCard
            }
            if (viewer) {
                FinanzasNoticeBanner(strings.finanzasViewerCannotImport, warning = true)
            }
            FinanzasSelectField(
                label = strings.finanzasBankAccount,
                value = bank?.let { listOfNotNull(it.name, it.ibanLast4?.let { last -> "····$last" }).joinToString(" · ") }
                    ?: strings.finanzasNoBankAccounts,
                onClick = { if (account.bankAccounts.isNotEmpty()) bankPicker = true },
            )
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
            ) { Text(strings.finanzasChooseFile) }
            Text(strings.finanzasFileTypes, fontSize = 11.sp, color = palette.mutedForeground)
            picked?.let { file ->
                Text(
                    strings.finanzasSelectedFile.replace("{name}", file.name),
                    fontSize = 12.sp,
                    modifier = Modifier.fillMaxWidth(),
                )
            }
        }
        localError?.let { FinanzasErrorBanner(it) }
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
                        api.finanzasExtract(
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
                        localError = finanzasErrorText(failure, strings)
                    }
                    extracting = false
                }
            },
            enabled = canExtract,
            modifier = Modifier.fillMaxWidth().height(48.dp),
        ) {
            Text(
                if (extracting) strings.finanzasExtracting else strings.finanzasExtract,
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

    if (bankPicker && account != null) {
        FinanzasPickerSheet(
            title = strings.finanzasBankAccount,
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
        )
    }
}

private data class FinanzasReviewPicker(val rowId: String, val kind: String)

@Composable
private fun FinanzasReviewContent(
    api: ApiClient,
    vm: FinanzasViewModel,
    state: FinanzasReviewState,
    strings: Strings,
    locale: String,
) {
    val palette = LocalPalette.current
    val scope = rememberCoroutineScope()
    var expandedRowId by remember { mutableStateOf<String?>(null) }
    var picker by remember { mutableStateOf<FinanzasReviewPicker?>(null) }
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
            runCatching { api.finanzasConfirm(buildConfirmBody(state), state.idempotencyKey) }
                .onSuccess { result ->
                    vm.reviewConfirmed(result)
                    runCatching { api.finanzasImports(state.accountId) }.onSuccess { vm.imports = it }
                    runCatching { api.finanzasMembers(state.accountId) }.onSuccess { vm.members = it }
                }
                .onFailure { failure ->
                    val reason = (failure as? ApiException)?.let { it.reason ?: it.detailsCode }
                    val expired = reason == "review_expired" || reason == "forbidden"
                    vm.reviewFailed(finanzasErrorText(failure, strings), expired)
                }
        }
    }

    Column(modifier = Modifier.fillMaxSize().padding(vertical = 8.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Text(strings.finanzasReviewTitle, fontSize = 16.sp, fontWeight = FontWeight.Bold)
                Text(
                    listOfNotNull(
                        account?.name,
                        bankName,
                        strings.finanzasPeriod
                            .replace("{from}", formatDay(state.periodStart, locale))
                            .replace("{to}", formatDay(state.periodEnd, locale)),
                    ).joinToString(" · "),
                    fontSize = 11.sp,
                    color = palette.mutedForeground,
                )
            }
            TextButton(onClick = { confirmDiscard = true }) {
                Text(strings.finanzasDiscardReview, fontSize = 11.sp, color = palette.destructive)
            }
        }
        vm.error?.let { error ->
            FinanzasErrorBanner(error)
            TextButton(onClick = { vm.error = null }) { Text(strings.close) }
        }
        Column(
            modifier = Modifier.weight(1f).verticalScroll(rememberScrollState()).padding(top = 8.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            FinanzasNoticeBanner(strings.finanzasMemoryWarning, warning = true)
            ChecksumCard(state, strings, locale) { checked ->
                vm.updateReview { it.withAcknowledged(checked) }
            }
            Text(
                strings.finanzasMovementsCount.replace("{count}", state.rows.size.toString()),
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
                    onPick = { kind -> picker = FinanzasReviewPicker(row.rowId, kind) },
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
                blockers.missingCategory > 0 -> strings.finanzasMissingCategoryHint
                    .replace("{count}", blockers.missingCategory.toString())
                blockers.missingAttributes > 0 -> strings.finanzasMissingAttributesHint
                    .replace("{count}", blockers.missingAttributes.toString())
                blockers.ackMissing -> strings.finanzasAckHint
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
                        strings.finanzasConfirming
                    } else {
                        strings.finanzasConfirmWithCount.replace("{count}", state.rows.size.toString())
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
                "category" -> FinanzasCategorySheet(
                    catalogue = vm.catalogue,
                    selectedKey = row.categoryKey,
                    strings = strings,
                    onSelect = { key ->
                        vm.updateReview { it.withCategory(target.rowId, key) }
                        picker = null
                    },
                    onDismiss = { picker = null },
                )
                "envelope" -> FinanzasPickerSheet(
                    title = strings.finanzasEnvelope,
                    options = listOf("" to strings.finanzasNoEnvelope) + envelopes.map { it.id to it.name },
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
                    title = strings.finanzasNature,
                    options = listOf(
                        "one_off" to finanzasNatureLabel("one_off", strings),
                        "subscription" to finanzasNatureLabel("subscription", strings),
                        "refund" to finanzasNatureLabel("refund", strings),
                        "fee" to finanzasNatureLabel("fee", strings),
                        "transfer" to finanzasNatureLabel("transfer", strings),
                    ),
                    selected = row.nature,
                    onSelect = { value ->
                        vm.updateReview { it.withUpdatedRow(target.rowId) { current -> current.copy(nature = value) } }
                        picker = null
                    },
                    onDismiss = { picker = null },
                )
                "recurring" -> PickerForAttribute(
                    title = strings.finanzasRecurring,
                    options = listOf("yes" to strings.finanzasYes, "no" to strings.finanzasNo),
                    selected = row.recurring,
                    onSelect = { value ->
                        vm.updateReview { it.withUpdatedRow(target.rowId) { current -> current.copy(recurring = value) } }
                        picker = null
                    },
                    onDismiss = { picker = null },
                )
                "cost_type" -> PickerForAttribute(
                    title = strings.finanzasCostType,
                    options = listOf("fixed" to strings.finanzasFixed, "variable" to strings.finanzasVariable),
                    selected = row.costType,
                    onSelect = { value ->
                        vm.updateReview { it.withUpdatedRow(target.rowId) { current -> current.copy(costType = value) } }
                        picker = null
                    },
                    onDismiss = { picker = null },
                )
                "beneficiary" -> PickerForAttribute(
                    title = strings.finanzasBeneficiary,
                    options = listOf(
                        "me" to finanzasBeneficiaryLabel("me", strings),
                        "partner" to finanzasBeneficiaryLabel("partner", strings),
                        "children" to finanzasBeneficiaryLabel("children", strings),
                        "household" to finanzasBeneficiaryLabel("household", strings),
                        "others" to finanzasBeneficiaryLabel("others", strings),
                    ),
                    selected = row.beneficiary,
                    onSelect = { value ->
                        vm.updateReview { it.withUpdatedRow(target.rowId) { current -> current.copy(beneficiary = value) } }
                        picker = null
                    },
                    onDismiss = { picker = null },
                )
                "reimbursable" -> PickerForAttribute(
                    title = strings.finanzasReimbursable,
                    options = listOf(
                        "yes" to finanzasReimbursableLabel("yes", strings),
                        "pending" to finanzasReimbursableLabel("pending", strings),
                        "no" to finanzasReimbursableLabel("no", strings),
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
            title = { Text(strings.finanzasDiscardReview) },
            text = { Text(strings.finanzasDiscardConfirm) },
            confirmButton = {
                TextButton(
                    onClick = {
                        confirmDiscard = false
                        vm.discardReview()
                    },
                ) { Text(strings.finanzasDiscardReview, color = palette.destructive) }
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
    FinanzasPickerSheet(
        title = title,
        options = options,
        selectedKey = selected,
        onSelect = onSelect,
        onDismiss = onDismiss,
    )
}

@Composable
private fun ChecksumCard(
    state: FinanzasReviewState,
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
        Text(strings.finanzasChecksumTitle, fontSize = 14.sp, fontWeight = FontWeight.Bold, color = statusColor)
        val message = when {
            ok -> strings.finanzasChecksumOkMessage
            state.checksum.status == "mismatch" -> strings.finanzasChecksumMismatchDetail
            else -> strings.finanzasChecksumUnverifiableDetail
        }
        Text(message, fontSize = 12.sp, color = palette.foreground)
        for (check in state.checksum.checks) {
            val label = when (check.key) {
                "balance" -> strings.finanzasBalanceChange
                "total_in" -> strings.finanzasMoneyIn
                "total_out" -> strings.finanzasMoneyOut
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
                    "${strings.finanzasDeclared} ${maskedMoney(masked, check.declared, state.currency, locale)} · " +
                        "${strings.finanzasCalculated} ${maskedMoney(masked, check.calculated, state.currency, locale)}",
                    fontSize = 11.sp,
                    color = palette.mutedForeground,
                )
                if (check.difference != 0L) {
                    Text(
                        "${strings.finanzasDifference} ${maskedMoney(masked, check.difference, state.currency, locale)}",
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
                    if (state.checksum.status == "mismatch") strings.finanzasAckMismatch else strings.finanzasAckUnverifiable,
                    fontSize = 12.sp,
                    modifier = Modifier.weight(1f).padding(top = 12.dp),
                )
            }
        }
    }
}

@Composable
private fun ReviewRowCard(
    row: FinanzasReviewRow,
    expanded: Boolean,
    state: FinanzasReviewState,
    vm: FinanzasViewModel,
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
                val category = finanzasCategoryLabel(row.categoryKey, vm.catalogue, strings)
                Text(
                    "$category · ${finanzasEnvelopeLabel(row.envelopeId, vm.envelopes.filter { it.accountId == state.accountId }, strings)}",
                    fontSize = 11.sp,
                    color = if (row.categoryKey == null) palette.destructive else palette.mutedForeground,
                )
                val leaf = vm.catalogue.allLeaves.firstOrNull { it.key == row.categoryKey }
                val groupLabel = vm.catalogue.groups.firstOrNull { it.key == leaf?.groupKey }?.label
                if (groupLabel != null || row.categoryKey != null) {
                    Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                        if (groupLabel != null) {
                            FinanzasPill(groupLabel, palette.muted, palette.mutedForeground)
                        }
                        if (row.categoryKey?.startsWith("banca.") == true) {
                            FinanzasPill(
                                strings.finanzasNotSpending,
                                palette.warning.copy(alpha = 0.14f),
                                palette.warning,
                            )
                        }
                        if (row.categoryKey?.startsWith("trabajo.") == true) {
                            FinanzasPill(
                                strings.finanzasWork,
                                palette.accent.copy(alpha = 0.14f),
                                palette.accent,
                            )
                        }
                    }
                }
            }
            Column(horizontalAlignment = Alignment.End, verticalArrangement = Arrangement.spacedBy(4.dp)) {
                FinanzasAmount(
                    amountMinor = row.amountMinor,
                    currency = state.currency,
                    locale = locale,
                    fontSize = 13.sp,
                    fontWeight = FontWeight.Bold,
                    color = if (row.amountMinor > 0) palette.success else palette.foreground,
                )
                FinanzasPill(finanzasConfidenceLabel(row.confidence, strings), confidenceBg, confidenceColor)
            }
        }
        if (row.identicalInBatch) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(
                    strings.finanzasIdenticalWarning,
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
            Text(strings.finanzasVariableConcept, fontSize = 11.sp, color = palette.warning)
        }
        if (expanded) {
            if (row.categoryVariable) {
                TextButton(
                    onClick = { vm.updateReview { it.withCategoryVariable(row.rowId, false) } },
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Text(strings.finanzasRememberCategory, fontSize = 12.sp, color = palette.accent)
                }
            }
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                FinanzasSelectField(
                    label = strings.finanzasCategory,
                    value = finanzasCategoryLabel(row.categoryKey, vm.catalogue, strings),
                    onClick = { onPick("category") },
                )
                FinanzasSelectField(
                    label = strings.finanzasEnvelope,
                    value = finanzasEnvelopeLabel(
                        row.envelopeId,
                        vm.envelopes.filter { it.accountId == state.accountId },
                        strings,
                    ),
                    onClick = { onPick("envelope") },
                )
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    FinanzasSelectField(
                        label = strings.finanzasBeneficiary,
                        value = finanzasBeneficiaryLabel(row.beneficiary, strings),
                        onClick = { onPick("beneficiary") },
                        modifier = Modifier.weight(1f),
                    )
                    FinanzasSelectField(
                        label = strings.finanzasReimbursable,
                        value = finanzasReimbursableLabel(row.reimbursable, strings),
                        onClick = { onPick("reimbursable") },
                        modifier = Modifier.weight(1f),
                    )
                }
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    FinanzasSelectField(
                        label = strings.finanzasNature,
                        value = finanzasNatureLabel(row.nature, strings),
                        onClick = { onPick("nature") },
                        modifier = Modifier.weight(1f),
                    )
                    FinanzasSelectField(
                        label = strings.finanzasRecurring,
                        value = finanzasRecurringLabel(row.recurring, strings),
                        onClick = { onPick("recurring") },
                        modifier = Modifier.weight(1f),
                    )
                }
                FinanzasSelectField(
                    label = strings.finanzasCostType,
                    value = finanzasCostTypeLabel(row.costType, strings),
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
                            Text(strings.finanzasLearnRule, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                            Text(
                                if (row.learnRule) strings.finanzasRuleWillLearn else strings.finanzasRuleExisting,
                                fontSize = 11.sp,
                                color = palette.mutedForeground,
                            )
                        }
                    }
                    TextButton(
                        onClick = { vm.updateReview { it.withCategoryVariable(row.rowId, true) } },
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Text(strings.finanzasMarkVariable, fontSize = 12.sp, color = palette.mutedForeground)
                    }
                }
                row.modelEstimate?.let { estimate ->
                    Text(
                        strings.finanzasModelEstimate.replace("{value}", (estimate * 100).roundToInt().toString()),
                        fontSize = 11.sp,
                        color = palette.mutedForeground,
                    )
                }
                TextButton(
                    onClick = { vm.updateReview { it.withRemovedRow(row.rowId) } },
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Text(strings.finanzasRemoveRow, color = palette.destructive, fontSize = 12.sp)
                }
            }
        }
    }
}

@Composable
private fun FinanzasImportResult(
    vm: FinanzasViewModel,
    strings: Strings,
    onViewMovements: () -> Unit,
) {
    val palette = LocalPalette.current
    val result = vm.review?.result ?: return
    Column(
        modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(vertical = 8.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        FinanzasNoticeBanner(strings.finanzasImportComplete)
        FinanzasCard {
            Text(
                strings.finanzasCreatedMovements.replace("{count}", result.created.toString()),
                fontSize = 15.sp,
                fontWeight = FontWeight.Bold,
            )
            if (result.skipped.isNotEmpty()) {
                Text(
                    strings.finanzasSkippedRows.replace("{count}", result.skipped.size.toString()),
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
        ) { Text(strings.finanzasViewMovements) }
        OutlinedButton(
            onClick = { vm.clearReview() },
            modifier = Modifier.fillMaxWidth().height(46.dp),
        ) { Text(strings.finanzasImportAnother) }
    }
}
