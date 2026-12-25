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
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Close
import androidx.compose.material3.Button
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedButton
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
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import com.rferic.zero27apps.data.ApiClient
import com.rferic.zero27apps.data.ApiException
import com.rferic.zero27apps.data.FinancesAccountDto
import com.rferic.zero27apps.data.FinancesBankAccountDto
import com.rferic.zero27apps.data.FinancesCatalogueDto
import com.rferic.zero27apps.data.FinancesEnvelopeDto
import com.rferic.zero27apps.data.FinancesReviewDto
import com.rferic.zero27apps.data.FinancesReviewRowDto
import com.rferic.zero27apps.ui.components.ActionDockRow
import com.rferic.zero27apps.ui.components.AppAlertDialog
import com.rferic.zero27apps.ui.components.BottomActionDock
import com.rferic.zero27apps.ui.components.DialogConfirmButton
import com.rferic.zero27apps.ui.components.DialogDismissButton
import com.rferic.zero27apps.ui.components.DockAction
import com.rferic.zero27apps.ui.components.DockActionButton
import com.rferic.zero27apps.ui.components.DockActionStyle
import com.rferic.zero27apps.ui.components.destructiveDockAction
import com.rferic.zero27apps.ui.components.ghostDockAction
import com.rferic.zero27apps.ui.components.primaryDockAction
import com.rferic.zero27apps.ui.components.secondaryDockAction
import com.rferic.zero27apps.ui.components.textDockAction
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

/** Full-screen blocking progress overlay for extraction and confirmation. */
@Composable
private fun FinancesFullScreenProgressDialog(
    title: String,
    testTag: String,
    hint: String? = null,
    progress: Float? = null,
    cancelLabel: String? = null,
    cancelConfirmText: String? = null,
    keepWaitingLabel: String? = null,
    onCancel: (() -> Unit)? = null,
) {
    val palette = LocalPalette.current
    var confirmCancel by remember { mutableStateOf(false) }
    Dialog(
        // Back is consumed by the dialog and its no-op dismiss keeps the
        // blocking overlay on screen until the request itself finishes.
        onDismissRequest = {},
        properties = DialogProperties(
            usePlatformDefaultWidth = false,
            dismissOnBackPress = true,
            dismissOnClickOutside = false,
        ),
    ) {
        Box(
            modifier = Modifier
                .fillMaxSize()
                .background(palette.surface)
                .safeDrawingPadding()
                .testTag(testTag),
            contentAlignment = Alignment.Center,
        ) {
            Column(
                modifier = Modifier.fillMaxWidth().padding(horizontal = 28.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                CircularProgressIndicator(
                    color = palette.accent,
                    modifier = Modifier.testTag("$testTag-spinner"),
                )
                if (progress != null) {
                    if (progress < 0f) {
                        LinearProgressIndicator(
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(6.dp)
                                .clip(RoundedCornerShape(3.dp))
                                .testTag("$testTag-bar"),
                            color = palette.accent,
                            trackColor = palette.muted,
                        )
                    } else {
                        LinearProgressIndicator(
                            progress = { progress.coerceIn(0f, 1f) },
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(6.dp)
                                .clip(RoundedCornerShape(3.dp))
                                .testTag("$testTag-bar"),
                            color = palette.accent,
                            trackColor = palette.muted,
                        )
                    }
                }
                Text(
                    title,
                    fontSize = 16.sp,
                    fontWeight = FontWeight.Bold,
                    color = palette.foreground,
                    textAlign = TextAlign.Center,
                )
                if (hint != null) {
                    Text(
                        hint,
                        fontSize = 12.sp,
                        color = palette.mutedForeground,
                        textAlign = TextAlign.Center,
                        modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite },
                    )
                }
                if (onCancel != null && cancelLabel != null) {
                    if (confirmCancel) {
                        if (cancelConfirmText != null) {
                            Text(
                                cancelConfirmText,
                                fontSize = 12.sp,
                                color = palette.mutedForeground,
                                textAlign = TextAlign.Center,
                                modifier = Modifier.testTag("finances-cancel-import-confirm-text"),
                            )
                        }
                        ActionDockRow(
                            actions = listOf(
                                DockAction(
                                    label = keepWaitingLabel ?: "",
                                    onClick = { confirmCancel = false },
                                    style = DockActionStyle.Ghost,
                                    testTag = "finances-cancel-import-keep",
                                ),
                                DockAction(
                                    label = cancelLabel,
                                    onClick = onCancel,
                                    style = DockActionStyle.Danger,
                                    testTag = "finances-cancel-import-confirm",
                                ),
                            ),
                        )
                    } else {
                        DockActionButton(
                            destructiveDockAction(
                                label = cancelLabel,
                                onClick = { confirmCancel = true },
                                testTag = "finances-cancel-import",
                            ),
                        )
                    }
                }
            }
        }
    }
}

private data class FinancesReviewEdit(
    val targetKey: String,
    val concept: Boolean,
    val title: String,
    val direction: String,
    val count: Int?,
    val occurredOn: String?,
    val amountMinor: Long,
    val totalMinor: Long?,
    val draft: FinancesReviewRow,
)

@Composable
private fun FinancesClassificationSelects(
    row: FinancesReviewRow,
    envelopes: List<FinancesEnvelopeDto>,
    catalogue: FinancesCatalogueDto,
    strings: Strings,
    onPick: (String) -> Unit,
) {
    val palette = LocalPalette.current
    val categoryLabel = financesCategoryLabel(row.categoryKey, catalogue, strings)
    val leaf = financesCategoryLeaf(row.categoryKey, catalogue)
    val group = financesCatalogueGroupFor(row.categoryKey, catalogue)
    val subscription = financesIsSubscription(row)
    FinancesSelectField(
        label = strings.financesCategory,
        value = categoryLabel,
        onClick = { onPick("category") },
        icon = leaf?.icon,
        slot = group?.colorSlot,
        attributeIcon = if (leaf == null) FinancesAttributeKind.Warning else FinancesAttributeKind.Category,
        valueColor = if (leaf == null) palette.warning else null,
        testTag = "finances-edit-category",
    )
    FinancesSelectField(
        label = strings.financesEnvelope,
        value = financesEnvelopeLabel(row.envelopeId, envelopes, strings),
        onClick = { onPick("envelope") },
        attributeIcon = FinancesAttributeKind.Envelope,
        testTag = "finances-edit-envelope",
    )
    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        FinancesSelectField(
            label = strings.financesBeneficiary,
            value = financesBeneficiaryLabel(row.beneficiary, strings),
            onClick = { onPick("beneficiary") },
            attributeIcon = FinancesAttributeKind.Beneficiary,
            modifier = Modifier.weight(1f),
            testTag = "finances-edit-beneficiary",
        )
        FinancesSelectField(
            label = strings.financesReimbursable,
            value = financesReimbursableLabel(row.reimbursable, strings),
            onClick = { onPick("reimbursable") },
            attributeIcon = FinancesAttributeKind.Reimbursable,
            modifier = Modifier.weight(1f),
            testTag = "finances-edit-reimbursable",
        )
    }
    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        FinancesSelectField(
            label = strings.financesNature,
            value = financesNatureLabel(row.nature, strings),
            onClick = { onPick("nature") },
            attributeIcon = FinancesAttributeKind.Nature,
            modifier = Modifier.weight(1f),
            testTag = "finances-edit-nature",
        )
        FinancesSelectField(
            label = strings.financesRecurring,
            value = financesRecurringDisplayLabel(row, strings),
            onClick = { onPick("recurring") },
            attributeIcon = FinancesAttributeKind.Recurring,
            enabled = !subscription,
            modifier = Modifier.weight(1f),
            testTag = "finances-edit-recurring",
        )
    }
    if (subscription) {
        Text(
            strings.financesSubscriptionHint,
            fontSize = 11.sp,
            color = palette.mutedForeground,
            modifier = Modifier
                .fillMaxWidth()
                .testTag("finances-edit-subscription-hint"),
        )
    }
    FinancesSelectField(
        label = strings.financesCostType,
        value = financesCostTypeDisplayLabel(row, strings),
        onClick = { onPick("cost_type") },
        attributeIcon = FinancesAttributeKind.CostType,
        enabled = !subscription,
        testTag = "finances-edit-cost-type",
    )
}

/**
 * Edit modal: edge-to-edge full screen on phones and a bounded-width panel on
 * wide screens. Back, Cancel and outside taps discard the draft; Save is
 * disabled while the draft is incomplete or a confirmation is in flight.
 */
@Composable
private fun FinancesEditDialog(
    edit: FinancesReviewEdit,
    state: FinancesReviewState,
    vm: FinancesViewModel,
    envelopes: List<FinancesEnvelopeDto>,
    strings: Strings,
    locale: String,
    onPick: (String) -> Unit,
    onCancel: () -> Unit,
    onSave: () -> Unit,
) {
    val palette = LocalPalette.current
    val draft = edit.draft
    val canSave = financesHasCompleteClassification(draft) && !state.submitting
    Dialog(
        onDismissRequest = onCancel,
        properties = DialogProperties(
            usePlatformDefaultWidth = false,
            dismissOnBackPress = true,
            dismissOnClickOutside = false,
        ),
    ) {
        Box(
            modifier = Modifier
                .fillMaxSize()
                .background(palette.background)
                .safeDrawingPadding()
                .imePadding()
                .testTag("finances-edit-dialog"),
            contentAlignment = Alignment.Center,
        ) {
            Column(
                modifier = Modifier
                    .widthIn(max = 560.dp)
                    .fillMaxWidth()
                    .fillMaxHeight()
                    .background(palette.surface)
                    .padding(horizontal = 20.dp, vertical = 12.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Text(
                    strings.financesReviewEdit,
                    fontSize = 11.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = palette.accent,
                )
                Text(
                    edit.title,
                    fontSize = 18.sp,
                    fontWeight = FontWeight.Bold,
                    color = palette.foreground,
                )
                if (edit.concept) {
                    Text(
                        "${if (edit.direction == "debit") strings.financesOut else strings.financesIn} · " +
                            strings.financesMovementsCount.replace("{count}", (edit.count ?: 0).toString()),
                        fontSize = 12.sp,
                        color = palette.mutedForeground,
                    )
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(4.dp),
                    ) {
                        Text(
                            "${strings.financesTotal}: ",
                            fontSize = 12.sp,
                            color = palette.mutedForeground,
                        )
                        FinancesAmount(
                            amountMinor = edit.totalMinor ?: 0L,
                            currency = state.currency,
                            locale = locale,
                            fontSize = 12.sp,
                            fontWeight = FontWeight.SemiBold,
                        )
                    }
                } else {
                    Text(
                        "${formatDay(edit.occurredOn ?: "", locale)} · " +
                            (if (edit.direction == "debit") strings.financesOut else strings.financesIn),
                        fontSize = 12.sp,
                        color = palette.mutedForeground,
                    )
                    FinancesAmount(
                        amountMinor = edit.amountMinor,
                        currency = state.currency,
                        locale = locale,
                        fontSize = 14.sp,
                        fontWeight = FontWeight.Bold,
                    )
                }
                Column(
                    modifier = Modifier.weight(1f).verticalScroll(rememberScrollState()),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    FinancesClassificationSummary(
                        row = draft,
                        catalogue = vm.catalogue,
                        envelopes = envelopes,
                        strings = strings,
                        testTagPrefix = "finances-edit-classification",
                    )
                    FinancesClassificationSelects(
                        row = draft,
                        envelopes = envelopes,
                        catalogue = vm.catalogue,
                        strings = strings,
                        onPick = onPick,
                    )
                }
                ActionDockRow(
                    leading = listOf(
                        textDockAction(strings.cancel, onCancel),
                    ),
                    actions = listOf(
                        primaryDockAction(
                            label = strings.save,
                            onClick = onSave,
                            enabled = canSave,
                        ),
                    ),
                )
            }
        }
    }
}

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
    val extractionState = vm.extractionState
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

    fun startExtract() {
        val currentAccount = account ?: return
        val currentBank = bank ?: return
        if (viewer || picked == null || extracting) return
        localError = null
        vm.startExtraction(
            api = api,
            accountId = currentAccount.id,
            bankAccountId = currentBank.id,
            strings = strings,
            context = context.applicationContext,
        )
    }

    Column(Modifier.fillMaxSize()) {
    Column(
        modifier = Modifier.weight(1f).fillMaxWidth().verticalScroll(rememberScrollState()).padding(vertical = 8.dp),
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
                ActionDockRow(
                    actions = listOf(
                        primaryDockAction(
                            label = strings.financesCreateAccount,
                            onClick = { showCreateAccount = true },
                        ),
                    ),
                )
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
                ActionDockRow(
                    actions = listOf(
                        secondaryDockAction(
                            label = strings.financesAddBankAccount,
                            onClick = { addBankForId = account.id },
                            enabled = !extracting,
                        ),
                    ),
                )
            }
            ActionDockRow(
                actions = listOf(
                    secondaryDockAction(
                        label = strings.financesChooseFile,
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
                    ),
                ),
            )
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
    }
    BottomActionDock(
        navigationBarsPadding = false,
        actions = listOf(
            primaryDockAction(
                label = if (extracting) strings.financesExtracting else strings.financesExtract,
                onClick = ::startExtract,
                enabled = canExtract,
                testTag = "finances-extract-button",
            ),
        ),
    )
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

    if (extracting) {
        FinancesFullScreenProgressDialog(
            title = financesExtractionTitle(extractionState, strings),
            hint = strings.financesExtractingHint,
            testTag = "finances-extract-progress",
            progress = financesExtractionProgress(extractionState),
            cancelLabel = strings.financesCancelImport,
            cancelConfirmText = strings.financesCancelImportConfirm,
            keepWaitingLabel = strings.back,
            onCancel = { vm.cancelExtraction() },
        )
    }
}

private data class FinancesReviewPicker(
    val targetKey: String,
    val concept: Boolean,
    val kind: String,
)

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
    var movementGroupKey by rememberSaveable { mutableStateOf<String?>(null) }
    var picker by remember { mutableStateOf<FinancesReviewPicker?>(null) }
    var edit by remember { mutableStateOf<FinancesReviewEdit?>(null) }
    var confirmDiscard by remember { mutableStateOf(false) }
    var checksumExpanded by remember { mutableStateOf(false) }
    var summaryExpanded by remember { mutableStateOf(false) }
    var showAllIndividual by rememberSaveable { mutableStateOf(false) }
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
    val reviewProgress = state.reviewProgress()
    val reviewListState = remember(step) { LazyListState() }

    fun applyCategory(value: String) {
        if (picker == null) return
        edit = edit?.let { current ->
            val next = if (value.isBlank()) {
                current.draft.copy(categoryKey = null)
            } else {
                current.draft.withCategory(value)
            }
            current.copy(draft = financesNormalizeCoherence(next))
        }
        picker = null
    }

    fun applyClassification(transform: (FinancesReviewRow) -> FinancesReviewRow) {
        if (picker == null) return
        edit = edit?.let { current ->
            current.copy(draft = financesNormalizeCoherence(transform(current.draft)))
        }
        picker = null
    }


    fun openConceptEdit(group: FinancesReviewConceptGroup) {
        val representative = group.representative ?: return
        edit = FinancesReviewEdit(
            targetKey = group.key,
            concept = true,
            title = group.concept,
            direction = group.direction,
            count = group.count,
            occurredOn = null,
            amountMinor = 0L,
            totalMinor = group.totalMinor,
            draft = financesNormalizeCoherence(representative.copy()),
        )
    }

    fun openRowEdit(row: FinancesReviewRow) {
        edit = FinancesReviewEdit(
            targetKey = row.rowId,
            concept = false,
            title = row.concept,
            direction = row.direction,
            count = null,
            occurredOn = row.occurredOn,
            amountMinor = row.amountMinor,
            totalMinor = null,
            draft = financesNormalizeCoherence(row.copy()),
        )
    }

    fun confirm() {
        val current = vm.review ?: return
        if (current.hasBlockers()) {
            vm.updateReview { it.withStep(FINANCES_REVIEW_STEP_CONFIRM) }
            return
        }
        if (!current.canConfirm()) return
        if (!vm.setReviewSubmitting()) return
        vm.error = null
        scope.launch {
            runCatching {
                val body = withContext(Dispatchers.Default) { buildConfirmBody(current) }
                api.financesConfirm(body, current.idempotencyKey)
            }
                .onSuccess { result ->
                    vm.reviewConfirmed(result)
                    runCatching { api.financesImports(current.accountId) }.onSuccess { vm.imports = it }
                    runCatching { api.financesMembers(current.accountId) }.onSuccess { vm.members = it }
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
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            Text(
                strings.financesReviewTitle,
                fontSize = 16.sp,
                fontWeight = FontWeight.Bold,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.weight(1f).testTag("finances-review-title"),
            )
            Text(
                financeReviewStepLabel(step, totalSteps, strings),
                fontSize = 10.sp,
                fontWeight = FontWeight.SemiBold,
                color = palette.accent,
                maxLines = 1,
                modifier = Modifier
                    .background(palette.accent.copy(alpha = 0.12f), RoundedCornerShape(999.dp))
                    .padding(horizontal = 8.dp, vertical = 3.dp)
                    .testTag("finances-review-step-chip"),
            )
            IconButton(
                onClick = { confirmDiscard = true },
                modifier = Modifier.testTag("finances-discard-review"),
            ) {
                Icon(
                    Icons.Filled.Close,
                    contentDescription = strings.financesDiscardReview,
                    tint = palette.destructive,
                )
            }
        }
        Text(
            "${account?.name ?: "—"} · ${bankName ?: "—"} · " +
                strings.financesPeriod
                    .replace("{from}", formatDay(state.periodStart, locale))
                    .replace("{to}", formatDay(state.periodEnd, locale)),
            fontSize = 11.sp,
            color = palette.mutedForeground,
            maxLines = 2,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.fillMaxWidth().testTag("finances-review-meta"),
        )
        Row(
            modifier = Modifier.fillMaxWidth().padding(top = 4.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            LinearProgressIndicator(
                progress = { reviewProgress.percent / 100f },
                modifier = Modifier
                    .weight(1f)
                    .height(6.dp)
                    .clip(RoundedCornerShape(3.dp))
                    .testTag("finances-review-progress"),
                color = palette.accent,
                trackColor = palette.muted,
            )
            Text(
                "${reviewProgress.percent}%",
                fontSize = 11.sp,
                fontWeight = FontWeight.SemiBold,
                color = palette.mutedForeground,
                modifier = Modifier.testTag("finances-review-progress-value"),
            )
        }
        if (state.hasDeterministicFallbackWarning()) {
            FinancesCompactNote(
                strings.financesReviewFallbackNotice,
                color = palette.warning,
                modifier = Modifier
                    .padding(top = 4.dp)
                    .testTag("finances-review-fallback-warning"),
            )
        }
        vm.error?.let { error ->
            FinancesErrorBanner(error)
            TextButton(onClick = { vm.error = null }) { Text(strings.close) }
        }
        when (step) {
            FINANCES_REVIEW_STEP_BLOCKERS -> {
                LazyColumn(
                    modifier = Modifier
                        .weight(1f)
                        .fillMaxWidth()
                        .padding(top = 6.dp)
                        .testTag("finances-review-list"),
                    state = reviewListState,
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    item(key = "memory-note") {
                        FinancesCompactNote(
                            strings.financesMemoryWarning,
                            modifier = Modifier.testTag("finances-memory-note"),
                        )
                    }
                    if (state.alreadyImportedCount > 0) {
                        item(key = "already-imported-note") {
                            FinancesCompactNote(
                                strings.financesAlreadyImportedSkipped.replace(
                                    "{count}",
                                    state.alreadyImportedCount.toString(),
                                ),
                                color = palette.warning,
                                modifier = Modifier.testTag("finances-already-imported-note"),
                            )
                        }
                    }
                    item(key = "checksum") {
                        ChecksumCard(
                            state = state,
                            strings = strings,
                            locale = locale,
                            expanded = checksumExpanded,
                            onToggleExpanded = { checksumExpanded = !checksumExpanded },
                        ) { checked ->
                            vm.updateReview { it.withAcknowledged(checked) }
                        }
                    }
                    if (state.blockedNotice) {
                        item(key = "blocked-notice") {
                            Text(
                                strings.financesReviewBlockedNotice,
                                fontSize = 11.sp,
                                fontWeight = FontWeight.SemiBold,
                                color = palette.destructive,
                                modifier = Modifier.testTag("finances-blocked-notice"),
                            )
                        }
                    }
                    val blocking = state.blockingConcepts()
                    if (blocking.isNotEmpty()) {
                        item(key = "blocking-summary") {
                            Text(
                                "${strings.financesReviewBlockingConcepts}: ${blocking.size}",
                                fontSize = 11.sp,
                                color = palette.mutedForeground,
                                modifier = Modifier.testTag("finances-blocking-summary"),
                            )
                        }
                        items(blocking, key = { "blocking-${it.key}" }) { group ->
                            FinancesConceptCard(
                                group = group,
                                mode = "blocking",
                                state = state,
                                vm = vm,
                                strings = strings,
                                locale = locale,
                                onEdit = { openConceptEdit(group) },
                                onShowMovements = { movementGroupKey = group.key },
                            )
                        }
                    } else if (!state.blockedNotice) {
                        item(key = "no-blockers-note") {
                            Text(
                                strings.financesReviewNoBlockers,
                                fontSize = 11.sp,
                                color = palette.mutedForeground,
                                modifier = Modifier.testTag("finances-no-blockers-note"),
                            )
                        }
                    }
                    item(key = "bottom-space") { Spacer(Modifier.height(8.dp)) }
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
                    ActionDockRow(
                        actions = listOf(
                            primaryDockAction(
                                label = strings.financesReviewContinue,
                                onClick = { vm.updateReview { it.withStep(FINANCES_REVIEW_STEP_CONFIRM) } },
                                enabled = state.canContinue(),
                            ),
                        ),
                    )
                }
            }
            FINANCES_REVIEW_STEP_CONFIRM -> {
                LazyColumn(
                    modifier = Modifier
                        .weight(1f)
                        .fillMaxWidth()
                        .padding(top = 6.dp)
                        .testTag("finances-review-list"),
                    state = reviewListState,
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    item(key = "memory-note") {
                        FinancesCompactNote(
                            strings.financesMemoryWarning,
                            modifier = Modifier.testTag("finances-memory-note"),
                        )
                    }
                    if (state.alreadyImportedCount > 0) {
                        item(key = "already-imported-note") {
                            FinancesCompactNote(
                                strings.financesAlreadyImportedSkipped.replace(
                                    "{count}",
                                    state.alreadyImportedCount.toString(),
                                ),
                                color = palette.warning,
                                modifier = Modifier.testTag("finances-already-imported-note"),
                            )
                        }
                    }
                    item(key = "summary") {
                        ReviewSummaryCard(
                            state = state,
                            strings = strings,
                            locale = locale,
                            expanded = summaryExpanded,
                            onToggleExpanded = { summaryExpanded = !summaryExpanded },
                        )
                    }
                    val groups = state.confirmableConcepts()
                    if (groups.isEmpty()) {
                        item(key = "no-rows") {
                            Text(
                                strings.financesReviewNoRowsToConfirm,
                                fontSize = 12.sp,
                                color = palette.mutedForeground,
                            )
                        }
                    } else {
                        item(key = "groups-title") {
                            Text(
                                "${strings.financesReviewConceptsToConfirm}: ${groups.size}",
                                fontSize = 11.sp,
                                color = palette.mutedForeground,
                            )
                        }
                        items(groups, key = { "confirm-${it.key}" }) { group ->
                            FinancesConceptCard(
                                group = group,
                                mode = "confirm",
                                state = state,
                                vm = vm,
                                strings = strings,
                                locale = locale,
                                onEdit = { openConceptEdit(group) },
                                onShowMovements = { movementGroupKey = group.key },
                            )
                        }
                    }
                    item(key = "bottom-space") { Spacer(Modifier.height(8.dp)) }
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
                    ActionDockRow(
                        leading = listOf(
                            textDockAction(
                                label = strings.financesReviewBack,
                                onClick = { vm.updateReview { it.withStep(FINANCES_REVIEW_STEP_BLOCKERS) } },
                                enabled = !state.submitting,
                            ),
                        ),
                        actions = if (state.needsIndividualStep()) {
                            listOf(
                                primaryDockAction(
                                    label = strings.financesReviewContinueIndividual,
                                    onClick = { vm.updateReview { it.withStep(FINANCES_REVIEW_STEP_INDIVIDUAL) } },
                                    enabled = state.canContinueToIndividual(),
                                ),
                            )
                        } else {
                            listOf(
                                primaryDockAction(
                                    label = if (state.submitting) strings.financesConfirming else strings.financesConfirmImport,
                                    onClick = ::confirm,
                                    enabled = state.canConfirm(),
                                    testTag = "finances-confirm-button",
                                ),
                            )
                        },
                    )
                }
            }
            else -> {
                val allIndividualGroups = state.individualStepGroups()
                val invalidIndividualRows = state.invalidIndividualRows()
                val allIndividualRows = state.individualStepRows()
                val invalidIndividualIds = invalidIndividualRows.map { it.rowId }.toSet()
                val individualPending = invalidIndividualRows.isNotEmpty()
                val pendingIndividualGroups = allIndividualGroups.filter { it.invalidRows.isNotEmpty() }
                val groups = if (individualPending && !showAllIndividual) {
                    pendingIndividualGroups
                } else {
                    allIndividualGroups
                }
                val individualListHeaderCount = 2 + if (state.alreadyImportedCount > 0) 1 else 0
                fun goToPendingIndividual() {
                    showAllIndividual = false
                    scope.launch { reviewListState.animateScrollToItem(individualListHeaderCount) }
                }
                if (individualPending) {
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(top = 4.dp)
                            .background(palette.destructive.copy(alpha = 0.08f), RoundedCornerShape(12.dp))
                            .border(1.dp, palette.destructive.copy(alpha = 0.35f), RoundedCornerShape(12.dp))
                            .padding(horizontal = 10.dp, vertical = 8.dp)
                            .testTag("finances-individual-pending"),
                        verticalArrangement = Arrangement.spacedBy(4.dp),
                    ) {
                        TextButton(
                            onClick = { goToPendingIndividual() },
                            modifier = Modifier.testTag("finances-individual-pending-jump"),
                        ) {
                            Text(
                                "${strings.financesReviewResolveIndividual} (${invalidIndividualRows.size})",
                                fontSize = 12.sp,
                                fontWeight = FontWeight.SemiBold,
                                color = palette.destructive,
                            )
                        }
                        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            TextButton(
                                onClick = { goToPendingIndividual() },
                                modifier = Modifier.testTag("finances-individual-show-pending"),
                            ) {
                                Text(
                                    strings.financesReviewPendingFilter.replace(
                                        "{count}",
                                        invalidIndividualRows.size.toString(),
                                    ),
                                    fontSize = 12.sp,
                                    fontWeight = if (!showAllIndividual) FontWeight.Bold else FontWeight.Normal,
                                )
                            }
                            TextButton(
                                onClick = { showAllIndividual = true },
                                modifier = Modifier.testTag("finances-individual-show-all"),
                            ) {
                                Text(
                                    strings.financesReviewAllFilter.replace(
                                        "{count}",
                                        allIndividualRows.size.toString(),
                                    ),
                                    fontSize = 12.sp,
                                    fontWeight = if (showAllIndividual) FontWeight.Bold else FontWeight.Normal,
                                )
                            }
                        }
                    }
                }
                LazyColumn(
                    modifier = Modifier
                        .weight(1f)
                        .fillMaxWidth()
                        .padding(top = 6.dp)
                        .testTag("finances-review-list"),
                    state = reviewListState,
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    item(key = "memory-note") {
                        FinancesCompactNote(
                            strings.financesMemoryWarning,
                            modifier = Modifier.testTag("finances-memory-note"),
                        )
                    }
                    if (state.alreadyImportedCount > 0) {
                        item(key = "already-imported-note") {
                            FinancesCompactNote(
                                strings.financesAlreadyImportedSkipped.replace(
                                    "{count}",
                                    state.alreadyImportedCount.toString(),
                                ),
                                color = palette.warning,
                                modifier = Modifier.testTag("finances-already-imported-note"),
                            )
                        }
                    }
                    item(key = "individual-note") {
                        Text(
                            strings.financesReviewIndividualNote,
                            fontSize = 11.sp,
                            color = palette.mutedForeground,
                        )
                    }
                    items(groups, key = { "individual-${it.key}" }) { group ->
                        FinancesCard(Modifier.testTag("finances-individual-group-${group.key}")) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Text(
                                    group.concept,
                                    fontSize = 13.sp,
                                    fontWeight = FontWeight.Bold,
                                    modifier = Modifier.weight(1f),
                                )
                                TextButton(
                                    onClick = { openConceptEdit(group) },
                                    modifier = Modifier.testTag("finances-individual-edit-${group.key}"),
                                ) {
                                    Text(
                                        strings.financesReviewEdit,
                                        fontSize = 12.sp,
                                        color = palette.accent,
                                    )
                                }
                            }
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
                            if (group.invalidRows.isNotEmpty()) {
                                Text(
                                    "${strings.financesReviewResolveIndividual} (${group.invalidRows.size})",
                                    fontSize = 11.sp,
                                    fontWeight = FontWeight.SemiBold,
                                    color = palette.destructive,
                                    modifier = Modifier.testTag("finances-individual-blocked-${group.key}"),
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
                            for (row in group.rows.filter { candidate ->
                                    candidate.selected &&
                                        (!individualPending || showAllIndividual ||
                                            candidate.rowId in invalidIndividualIds)
                                }) {
                                FinancesIndividualRowCard(
                                    row = row,
                                    state = state,
                                    vm = vm,
                                    strings = strings,
                                    locale = locale,
                                    onEdit = { openRowEdit(row) },
                                )
                            }
                        }
                    }
                    if (invalidIndividualRows.isNotEmpty()) {
                        item(key = "invalid-individual") {
                            FinancesErrorBanner(
                                "${strings.financesReviewResolveIndividual} (${invalidIndividualRows.size})",
                                modifier = Modifier.testTag("finances-individual-blocked"),
                            )
                        }
                    }
                    item(key = "bottom-space") { Spacer(Modifier.height(8.dp)) }
                }
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .background(palette.surface, RoundedCornerShape(16.dp))
                        .border(1.dp, palette.border, RoundedCornerShape(16.dp))
                        .padding(12.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    ActionDockRow(
                        leading = if (individualPending) {
                            listOf(
                                ghostDockAction(
                                    label = "${strings.financesReviewResolveIndividual} (${invalidIndividualRows.size})",
                                    onClick = { goToPendingIndividual() },
                                    testTag = "finances-individual-pending-footer",
                                ),
                            )
                        } else {
                            emptyList()
                        },
                        actions = listOf(
                            textDockAction(
                                label = strings.financesReviewBack,
                                onClick = { vm.updateReview { it.withStep(FINANCES_REVIEW_STEP_CONFIRM) } },
                                enabled = !state.submitting,
                            ),
                            primaryDockAction(
                                label = if (state.submitting) strings.financesConfirming else strings.financesConfirmImport,
                                onClick = ::confirm,
                                enabled = state.canConfirm(),
                                testTag = "finances-confirm-button",
                            ),
                        ),
                    )
                }
            }
        }
    }

    edit?.let { current ->
        FinancesEditDialog(
            edit = current,
            state = state,
            vm = vm,
            envelopes = envelopes,
            strings = strings,
            locale = locale,
            onPick = { kind ->
                picker = FinancesReviewPicker(current.targetKey, concept = current.concept, kind = kind)
            },
            onCancel = {
                edit = null
                picker = null
            },
            onSave = {
                if (financesHasCompleteClassification(current.draft)) {
                    vm.updateReview { review ->
                        if (current.concept) {
                            review.withUpdatedConcept(current.targetKey) { row ->
                                row.copyClassificationFrom(current.draft)
                            }
                        } else {
                            review.withUpdatedRow(current.targetKey) { row ->
                                row.copyClassificationFrom(current.draft)
                            }
                        }
                    }
                    edit = null
                    picker = null
                }
            },
        )
    }

    val activePicker = picker
    val draft = edit?.draft
    if (activePicker != null && draft != null) {
        when (activePicker.kind) {
            "category" -> FinancesCategorySheet(
                catalogue = vm.catalogue,
                selectedKey = draft.categoryKey,
                strings = strings,
                unchangedLabel = strings.financesNoCategory,
                onSelect = { key -> applyCategory(key) },
                onDismiss = { picker = null },
            )
            "envelope" -> FinancesPickerSheet(
                title = strings.financesEnvelope,
                subtitle = strings.financesEnvelopeHint,
                options = listOf("" to strings.financesNoEnvelope) + envelopes.map { it.id to it.name },
                selectedKey = draft.envelopeId ?: "",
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
                selected = draft.nature,
                onSelect = { value -> applyClassification { it.copy(nature = value) } },
                onDismiss = { picker = null },
            )
            "recurring" -> PickerForAttribute(
                title = strings.financesRecurring,
                options = listOf("yes" to strings.financesYes, "no" to strings.financesNo),
                selected = draft.recurring,
                onSelect = { value -> applyClassification { it.copy(recurring = value) } },
                onDismiss = { picker = null },
            )
            "cost_type" -> PickerForAttribute(
                title = strings.financesCostType,
                options = listOf("fixed" to strings.financesFixed, "variable" to strings.financesVariable),
                selected = draft.costType,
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
                selected = draft.beneficiary,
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
                selected = draft.reimbursable,
                onSelect = { value -> applyClassification { it.copy(reimbursable = value) } },
                onDismiss = { picker = null },
            )
            else -> Unit
        }
    }

    if (confirmDiscard) {
        AppAlertDialog(
            onDismissRequest = { confirmDiscard = false },
            title = { Text(strings.financesDiscardReview) },
            text = { Text(strings.financesDiscardConfirm) },
            confirmButton = {
                DialogConfirmButton(
                    label = strings.financesDiscardReview,
                    onClick = {
                        confirmDiscard = false
                        vm.discardReview()
                    },
                    destructive = true,
                )
            },
            dismissButton = {
                DialogDismissButton(strings.cancel, onClick = { confirmDiscard = false })
            },
        )
    }

    val activeMovementKey = movementGroupKey
    if (activeMovementKey != null) {
        val movementGroup = state.conceptGroups().firstOrNull { it.key == activeMovementKey }
        if (movementGroup != null) {
            FinancesMovementsDialog(
                group = movementGroup,
                state = state,
                vm = vm,
                strings = strings,
                locale = locale,
                onDismiss = { movementGroupKey = null },
            )
        } else {
            LaunchedEffect(activeMovementKey) { movementGroupKey = null }
        }
    }

    if (state.submitting) {
        FinancesFullScreenProgressDialog(
            title = strings.financesConfirming,
            testTag = "finances-confirm-progress",
        )
    }
}

@Composable
private fun FinancesMovementsDialog(
    group: FinancesReviewConceptGroup,
    state: FinancesReviewState,
    vm: FinancesViewModel,
    strings: Strings,
    locale: String,
    onDismiss: () -> Unit,
) {
    val palette = LocalPalette.current
    Dialog(
        onDismissRequest = onDismiss,
        properties = DialogProperties(
            usePlatformDefaultWidth = false,
            dismissOnBackPress = true,
            dismissOnClickOutside = false,
        ),
    ) {
        Box(
            modifier = Modifier
                .fillMaxSize()
                .background(palette.background)
                .safeDrawingPadding()
                .imePadding()
                .testTag("finances-movements-dialog"),
            contentAlignment = Alignment.Center,
        ) {
            Column(
                modifier = Modifier
                    .widthIn(max = 560.dp)
                    .fillMaxWidth()
                    .fillMaxHeight()
                    .background(palette.surface)
                    .padding(horizontal = 20.dp, vertical = 12.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                        Text(
                            strings.financesMovementsTitle,
                            fontSize = 11.sp,
                            fontWeight = FontWeight.SemiBold,
                            color = palette.accent,
                        )
                        Text(
                            group.concept,
                            fontSize = 18.sp,
                            fontWeight = FontWeight.Bold,
                            color = palette.foreground,
                            maxLines = 2,
                            overflow = TextOverflow.Ellipsis,
                        )
                        Text(
                            "${if (group.direction == "debit") strings.financesOut else strings.financesIn} · " +
                                strings.financesMovementsCount.replace("{count}", group.count.toString()) +
                                if (group.selectedCount != group.count) {
                                    " · ${group.selectedCount} / ${group.count}"
                                } else {
                                    ""
                                },
                            fontSize = 12.sp,
                            color = palette.mutedForeground,
                        )
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(4.dp),
                        ) {
                            Text(
                                "${strings.financesTotal}: ",
                                fontSize = 12.sp,
                                color = palette.mutedForeground,
                            )
                            FinancesAmount(
                                amountMinor = group.totalMinor,
                                currency = state.currency,
                                locale = locale,
                                fontSize = 12.sp,
                                fontWeight = FontWeight.SemiBold,
                            )
                        }
                    }
                    IconButton(
                        onClick = onDismiss,
                        modifier = Modifier.testTag("finances-movements-close"),
                    ) {
                        Icon(
                            Icons.Filled.Close,
                            contentDescription = strings.close,
                            tint = palette.foreground,
                        )
                    }
                }
                Column(
                    modifier = Modifier
                        .weight(1f)
                        .verticalScroll(rememberScrollState())
                        .testTag("finances-movements-list"),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    FinancesConceptMovementList(group, state, vm, strings, locale)
                }
                ActionDockRow(
                    actions = listOf(
                        ghostDockAction(
                            label = strings.close,
                            onClick = onDismiss,
                            testTag = "finances-movements-close-button",
                        ),
                    ),
                )
            }
        }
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
    onEdit: () -> Unit,
    onShowMovements: () -> Unit,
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
            FinancesClassificationSummary(
                row = representative,
                catalogue = vm.catalogue,
                envelopes = envelopes,
                strings = strings,
                testTagPrefix = "finances-concept-classification-${group.key}",
            )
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
        TextButton(
            onClick = onEdit,
            modifier = Modifier.fillMaxWidth().testTag("finances-concept-edit-${group.key}"),
        ) {
            Text(
                strings.financesReviewEdit,
                fontSize = 12.sp,
                color = palette.accent,
            )
        }
        TextButton(
            onClick = onShowMovements,
            modifier = Modifier
                .fillMaxWidth()
                .testTag("finances-concept-movements-${group.key}"),
        ) {
            Text(
                strings.financesReviewSeeMovements,
                fontSize = 12.sp,
                color = palette.accent,
            )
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
    onEdit: () -> Unit,
) {
    val palette = LocalPalette.current
    val missingCategory = row.missingCategory()
    val missingAttributes = row.missingAttributes()
    val statusColor = when {
        missingCategory -> palette.destructive
        missingAttributes -> palette.warning
        else -> palette.border
    }
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .background(
                if (missingCategory || missingAttributes) {
                    statusColor.copy(alpha = 0.06f)
                } else {
                    palette.background
                },
                RoundedCornerShape(12.dp),
            )
            .border(
                1.dp,
                if (missingCategory || missingAttributes) statusColor.copy(alpha = 0.45f) else palette.border,
                RoundedCornerShape(12.dp),
            )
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
        if (missingCategory || missingAttributes) {
            Row(
                modifier = Modifier.testTag("finances-row-missing-${row.rowId}"),
                horizontalArrangement = Arrangement.spacedBy(6.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                FinancesPill(
                    if (missingCategory) {
                        strings.financesMissingCategoryLabel
                    } else {
                        strings.financesMissingAttributesLabel
                    },
                    statusColor.copy(alpha = 0.14f),
                    statusColor,
                )
            }
        }
        FinancesClassificationSummary(
            row = row,
            catalogue = vm.catalogue,
            envelopes = vm.envelopes.filter { it.accountId == state.accountId },
            strings = strings,
            testTagPrefix = "finances-row-classification-${row.rowId}",
        )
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
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            TextButton(
                onClick = onEdit,
                modifier = Modifier.weight(1f).testTag("finances-row-edit-${row.rowId}"),
            ) {
                Text(strings.financesReviewEdit, fontSize = 12.sp, color = palette.accent)
            }
            TextButton(
                onClick = { vm.updateReview { it.withRemovedRow(row.rowId) } },
                modifier = Modifier.weight(1f),
            ) {
                Text(strings.financesRemoveRow, fontSize = 12.sp, color = palette.destructive)
            }
        }
    }
}

@Composable
private fun FinancesCompactNote(
    text: String,
    modifier: Modifier = Modifier,
    color: Color? = null,
) {
    Text(
        text,
        fontSize = 11.sp,
        color = color ?: LocalPalette.current.mutedForeground,
        modifier = modifier.fillMaxWidth(),
    )
}

@Composable
private fun ReviewSummaryDetails(
    state: FinancesReviewState,
    strings: Strings,
    locale: String,
    summary: FinancesReviewSummary,
    checksumValue: String,
) {
    val palette = LocalPalette.current
    val masked = LocalPrivacyMasked.current
    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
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
private fun ReviewSummaryLine(text: String) {
    Text(text, fontSize = 12.sp, color = LocalPalette.current.foreground)
}

@Composable
private fun ReviewSummaryCard(
    state: FinancesReviewState,
    strings: Strings,
    locale: String,
    expanded: Boolean,
    onToggleExpanded: () -> Unit,
) {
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
            .background(palette.surface, RoundedCornerShape(12.dp))
            .border(1.dp, palette.border, RoundedCornerShape(12.dp))
            .padding(horizontal = 12.dp, vertical = 8.dp)
            .testTag("finances-review-summary"),
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .clickable(onClick = onToggleExpanded)
                .testTag("finances-review-summary-toggle"),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            Text(
                strings.financesReviewSummaryTitle,
                fontSize = 13.sp,
                fontWeight = FontWeight.Bold,
                modifier = Modifier.weight(1f),
            )
            Text(
                if (expanded) "▴" else "▾",
                fontSize = 12.sp,
                color = palette.mutedForeground,
            )
        }
        Text(
            "${strings.financesReviewConcepts}: ${summary.conceptCount} · " +
                "${strings.financesReviewMovementsToCreate}: ${summary.selectedCount} · " +
                "${strings.financesTotal}: " +
                maskedMoney(masked, summary.selectedTotalMinor, state.currency, locale),
            fontSize = 11.sp,
            color = palette.foreground,
            modifier = Modifier.testTag("finances-review-summary-chips"),
        )
        Text(
            "${strings.financesReviewRulesToLearn}: ${summary.learnRuleCount} · " +
                strings.financesReviewConfidenceBreakdown
                    .replace("{high}", summary.highCount.toString())
                    .replace("{medium}", summary.mediumCount.toString())
                    .replace("{low}", summary.lowCount.toString()),
            fontSize = 11.sp,
            color = palette.mutedForeground,
        )
        if (expanded) {
            ReviewSummaryDetails(
                state = state,
                strings = strings,
                locale = locale,
                summary = summary,
                checksumValue = checksumValue,
            )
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
private fun ChecksumDetails(
    state: FinancesReviewState,
    strings: Strings,
    locale: String,
    statusColor: Color,
) {
    val palette = LocalPalette.current
    val masked = LocalPrivacyMasked.current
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
}

@Composable
private fun ChecksumCard(
    state: FinancesReviewState,
    strings: Strings,
    locale: String,
    expanded: Boolean,
    onToggleExpanded: () -> Unit,
    onAck: (Boolean) -> Unit,
) {
    val palette = LocalPalette.current
    val needsAck = state.needsChecksumAck()
    if (!needsAck) {
        Column(modifier = Modifier.fillMaxWidth().testTag("finances-checksum-ok")) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clickable(onClick = onToggleExpanded)
                    .padding(vertical = 2.dp)
                    .testTag("finances-checksum-ok-toggle"),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                Text(
                    "${strings.financesChecksumTitle}: ${strings.financesChecksumOkMessage}",
                    fontSize = 11.sp,
                    color = palette.success,
                    modifier = Modifier.weight(1f),
                )
                Text(if (expanded) "▴" else "▾", fontSize = 11.sp, color = palette.success)
            }
            if (expanded) {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(top = 4.dp)
                        .testTag("finances-checksum-details"),
                    verticalArrangement = Arrangement.spacedBy(4.dp),
                ) {
                    ChecksumDetails(state, strings, locale, palette.success)
                }
            }
        }
        return
    }
    val statusColor = if (state.checksum.status == "mismatch") palette.destructive else palette.warning
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .background(statusColor.copy(alpha = 0.08f), RoundedCornerShape(16.dp))
            .border(1.dp, statusColor.copy(alpha = 0.5f), RoundedCornerShape(16.dp))
            .padding(14.dp)
            .testTag("finances-checksum-full"),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Text(strings.financesChecksumTitle, fontSize = 14.sp, fontWeight = FontWeight.Bold, color = statusColor)
        val message = if (state.checksum.status == "mismatch") {
            strings.financesChecksumMismatchDetail
        } else {
            strings.financesChecksumUnverifiableDetail
        }
        Text(message, fontSize = 12.sp, color = palette.foreground)
        ChecksumDetails(state, strings, locale, statusColor)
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
    Column(Modifier.fillMaxSize()) {
    Column(
        modifier = Modifier.weight(1f).fillMaxWidth().verticalScroll(rememberScrollState()).padding(vertical = 8.dp),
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
    }
    BottomActionDock(
        navigationBarsPadding = false,
        actions = buildList {
            add(
                ghostDockAction(
                    label = strings.financesImportAnother,
                    onClick = { vm.clearReview() },
                ),
            )
            if (result.budgetAlerts.isNotEmpty()) {
                add(
                    secondaryDockAction(
                        label = strings.financesBudgetsView,
                        onClick = {
                            vm.clearReview()
                            onViewBudgets()
                        },
                        testTag = "finances-budget-alerts-view",
                    ),
                )
            }
            add(
                primaryDockAction(
                    label = strings.financesViewMovements,
                    onClick = {
                        vm.clearReview()
                        onViewMovements()
                    },
                ),
            )
        },
    )
    }
}
