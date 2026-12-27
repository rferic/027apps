package com.rferic.zero27apps.ui.admin

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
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
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.rferic.zero27apps.data.AiConnectorDto
import com.rferic.zero27apps.data.AiConnectorTestDto
import com.rferic.zero27apps.data.ApiClient
import com.rferic.zero27apps.data.ApiException
import com.rferic.zero27apps.ui.components.AppAlertDialog
import com.rferic.zero27apps.ui.components.AppSheet
import com.rferic.zero27apps.ui.components.DialogConfirmButton
import com.rferic.zero27apps.ui.components.DialogDismissButton
import com.rferic.zero27apps.ui.components.LoadingState
import com.rferic.zero27apps.ui.components.SelectableText
import com.rferic.zero27apps.ui.components.WordsKeyboardOptions
import com.rferic.zero27apps.ui.i18n.AiText
import com.rferic.zero27apps.ui.i18n.LocalStrings
import com.rferic.zero27apps.ui.privacy.LocalPrivacyMasked
import com.rferic.zero27apps.ui.theme.LocalPalette
import kotlinx.coroutines.launch

/**
 * Administración → IA: the same two blocks the panel offers — Conectores
 * (create, test, edit, archive, restore; the key is write-only and only its
 * last four characters ever come back) and Uso (read-only ledger metadata).
 * Only admin and super_admin reach it, the same role gate as every section.
 */
@Composable
fun AiAdminScreen(
    api: ApiClient,
    locale: String,
    onBack: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val palette = LocalPalette.current
    val strings = LocalStrings.current
    var tab by rememberSaveable { mutableStateOf(0) }

    AdminFrame(modifier = modifier) {
        Row(
            modifier = Modifier.fillMaxWidth().padding(start = 4.dp, end = 16.dp, top = 4.dp, bottom = 4.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            IconButton(onClick = onBack) {
                Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = strings.back, tint = palette.foreground)
            }
            SelectableText(strings.adminAi, fontSize = 18.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.weight(1f))
        }
        Row(
            modifier = Modifier.fillMaxWidth().padding(start = 16.dp, end = 16.dp, bottom = 8.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Box(Modifier.testTag("ai-tab-connectors")) {
                AdminChip(strings.aiTabConnectors, selected = tab == 0) { tab = 0 }
            }
            Box(Modifier.testTag("ai-tab-usage")) {
                AdminChip(strings.aiTabUsage, selected = tab == 1) { tab = 1 }
            }
        }
        if (tab == 0) {
            AiConnectorsTab(api = api, locale = locale)
        } else {
            AiUsageTab(api = api, locale = locale)
        }
    }
}

@Composable
internal fun AiBadge(label: String, tone: AiTone) {
    val palette = LocalPalette.current
    val background: Color
    val foreground: Color
    when (tone) {
        AiTone.SUCCESS -> {
            background = palette.successSubtle
            foreground = palette.success
        }
        AiTone.WARNING -> {
            background = palette.warning.copy(alpha = 0.14f)
            foreground = palette.warning
        }
        AiTone.DESTRUCTIVE -> {
            background = palette.destructive.copy(alpha = 0.12f)
            foreground = palette.destructive
        }
        AiTone.NEUTRAL -> {
            background = palette.muted
            foreground = palette.mutedForeground
        }
    }
    SelectableText(
        label,
        fontSize = 10.sp,
        fontWeight = FontWeight.SemiBold,
        color = foreground,
        modifier = Modifier
            .background(background, RoundedCornerShape(999.dp))
            .padding(horizontal = 8.dp, vertical = 3.dp),
    )
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun AiConnectorsTab(api: ApiClient, locale: String) {
    val palette = LocalPalette.current
    val strings = LocalStrings.current
    val scope = rememberCoroutineScope()
    val masked = LocalPrivacyMasked.current

    var connectors by remember { mutableStateOf<List<AiConnectorDto>>(emptyList()) }
    var loaded by remember { mutableStateOf(false) }
    var loading by remember { mutableStateOf(true) }
    var error by remember { mutableStateOf<String?>(null) }
    var notice by remember { mutableStateOf<String?>(null) }
    var actionError by remember { mutableStateOf<String?>(null) }
    var testingId by remember { mutableStateOf<String?>(null) }
    var testResults by remember { mutableStateOf<Map<String, AiConnectorTestDto>>(emptyMap()) }
    var archiveTarget by remember { mutableStateOf<AiConnectorDto?>(null) }
    var archivingId by remember { mutableStateOf<String?>(null) }
    var restoringId by remember { mutableStateOf<String?>(null) }
    var formOpen by remember { mutableStateOf(false) }
    var formConnector by remember { mutableStateOf<AiConnectorDto?>(null) }

    suspend fun reload() {
        loading = true
        error = null
        runCatching { api.adminAiConnectors() }
            .onSuccess {
                connectors = it
                loaded = true
            }
            .onFailure { error = adminMessage(it, strings) }
        loading = false
    }

    LaunchedEffect(Unit) { reload() }

    fun replace(updated: AiConnectorDto) {
        connectors = connectors.map { if (it.id == updated.id) updated else it }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(start = 16.dp, end = 16.dp, bottom = 24.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        error?.let { SelectableText(it, color = palette.destructive, fontSize = 12.sp) }

        Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.fillMaxWidth()) {
            SelectableText(
                strings.aiActiveConnectors,
                fontSize = 12.sp,
                fontWeight = FontWeight.SemiBold,
                modifier = Modifier.weight(1f),
            )
            TextButton(
                onClick = {
                    notice = null
                    actionError = null
                    formConnector = null
                    formOpen = true
                },
                modifier = Modifier.testTag("ai-new-connector"),
            ) { Text(strings.aiNewConnector) }
        }

        notice?.let {
            SelectableText(
                it,
                fontSize = 12.sp,
                color = palette.accent,
                modifier = Modifier
                    .fillMaxWidth()
                    .background(palette.successSubtle, RoundedCornerShape(12.dp))
                    .padding(10.dp),
            )
        }
        actionError?.let {
            SelectableText(
                it,
                fontSize = 12.sp,
                fontWeight = FontWeight.SemiBold,
                color = palette.destructive,
                modifier = Modifier
                    .fillMaxWidth()
                    .border(1.dp, palette.destructive.copy(alpha = 0.4f), RoundedCornerShape(12.dp))
                    .padding(10.dp),
            )
        }

        if (loading && !loaded) {
            LoadingState(loading = true, empty = strings.aiNoConnectors)
        } else {
            val active = AiConnectors.active(connectors)
            val archived = AiConnectors.archived(connectors)
            if (active.isEmpty()) {
                SelectableText(
                    strings.aiNoConnectors,
                    fontSize = 12.sp,
                    color = palette.mutedForeground,
                    modifier = Modifier
                        .fillMaxWidth()
                        .background(palette.surface, RoundedCornerShape(14.dp))
                        .border(1.dp, palette.border, RoundedCornerShape(14.dp))
                        .padding(14.dp),
                )
            } else {
                for (connector in active) {
                    ActiveConnectorCard(
                        connector = connector,
                        locale = locale,
                        masked = masked,
                        testing = testingId == connector.id,
                        testResult = testResults[connector.id],
                        onTest = {
                            testingId = connector.id
                            actionError = null
                            testResults = testResults - connector.id
                            scope.launch {
                                runCatching { api.adminTestAiConnector(connector.id) }
                                    .onSuccess { result ->
                                        replace(result.connector)
                                        testResults = testResults + (connector.id to result.test)
                                    }
                                    .onFailure { failure ->
                                        testResults = testResults + (
                                            connector.id to AiConnectorTestDto(
                                                ok = false,
                                                error = (failure as? ApiException)?.code
                                                    ?: adminMessage(failure, strings),
                                            )
                                            )
                                    }
                                testingId = null
                            }
                        },
                        onEdit = {
                            notice = null
                            actionError = null
                            formConnector = connector
                            formOpen = true
                        },
                        onAskArchive = {
                            notice = null
                            actionError = null
                            archiveTarget = connector
                        },
                    )
                }
            }

            if (archived.isNotEmpty()) {
                Spacer(Modifier.height(4.dp))
                SelectableText(strings.aiArchivedConnectors, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                SelectableText(strings.aiArchivedNote, fontSize = 11.sp, color = palette.mutedForeground)
                for (connector in archived) {
                    ArchivedConnectorCard(
                        connector = connector,
                        locale = locale,
                        restoring = restoringId == connector.id,
                        onRestore = {
                            restoringId = connector.id
                            actionError = null
                            notice = null
                            scope.launch {
                                runCatching {
                                    api.adminUpdateAiConnector(connector.id, AiConnectorForm.restoreBody())
                                }.onSuccess { updated ->
                                    replace(updated)
                                    notice = strings.aiRestoredNotice
                                }.onFailure {
                                    actionError = AiText.resolve(AiConnectors.restoreFailureKey(), strings)
                                }
                                restoringId = null
                            }
                        },
                    )
                }
            }
        }
    }

    val target = archiveTarget
    if (target != null) {
        val archiving = archivingId == target.id
        AppAlertDialog(
            onDismissRequest = { if (!archiving) archiveTarget = null },
            title = { SelectableText(strings.aiArchiveQuestion) },
            text = { SelectableText(AiConnectors.archiveConfirmText(target, strings), fontSize = 12.sp) },
            confirmButton = {
                DialogConfirmButton(
                    label = if (archiving) strings.aiArchiving else strings.aiArchive,
                    enabled = !archiving,
                    destructive = true,
                    onClick = {
                        archivingId = target.id
                        actionError = null
                        notice = null
                        scope.launch {
                            runCatching { api.adminArchiveAiConnector(target.id) }
                                .onSuccess { result ->
                                    replace(result.connector)
                                    notice = AiText.resolve(
                                        AiConnectors.archiveNoticeKey(result.inUse),
                                        strings,
                                    )
                                }
                                .onFailure { failure ->
                                    actionError = AiText.resolve(
                                        AiConnectors.archiveFailureKey(failure),
                                        strings,
                                    )
                                }
                            archivingId = null
                            archiveTarget = null
                        }
                    },
                )
            },
            dismissButton = {
                DialogDismissButton(
                    label = strings.cancel,
                    onClick = { if (!archiving) archiveTarget = null },
                )
            },
        )
    }

    if (formOpen) {
        AiConnectorFormSheet(
            api = api,
            connector = formConnector,
            onDismiss = { formOpen = false },
            onSaved = { saved ->
                val exists = connectors.any { it.id == saved.id }
                connectors = if (exists) {
                    connectors.map { if (it.id == saved.id) saved else it }
                } else {
                    connectors + saved
                }
                loaded = true
                notice = strings.aiConnectorSaved
                formOpen = false
            },
        )
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun ActiveConnectorCard(
    connector: AiConnectorDto,
    locale: String,
    masked: Boolean,
    testing: Boolean,
    testResult: AiConnectorTestDto?,
    onTest: () -> Unit,
    onEdit: () -> Unit,
    onAskArchive: () -> Unit,
) {
    val palette = LocalPalette.current
    val strings = LocalStrings.current
    val spent = connector.monthlySpentMicros ?: 0L
    val cap = connector.monthlyCapMicros
    val percent = AiConnectors.spendPercent(connector)

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .background(palette.surface, RoundedCornerShape(16.dp))
            .border(1.dp, palette.border, RoundedCornerShape(16.dp))
            .padding(14.dp),
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        Row(verticalAlignment = Alignment.Top) {
            AiProviderLogo(provider = connector.provider, size = 28.dp)
            Spacer(Modifier.width(10.dp))
            Column(Modifier.weight(1f)) {
                SelectableText(connector.name, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
                SelectableText(
                    AiProviders.label(connector.provider),
                    fontSize = 11.sp,
                    color = palette.mutedForeground,
                )
                FlowRow(
                    modifier = Modifier.padding(top = 4.dp),
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                    verticalArrangement = Arrangement.spacedBy(4.dp),
                ) {
                    AiBadge(AiConnectors.statusLabel(connector.status, strings), AiConnectors.statusTone(connector.status))
                    AiBadge(AiConnectors.keyLabel(connector.keyStatus, strings), AiConnectors.keyTone(connector.keyStatus))
                    if (AiConnectors.isInUse(connector)) {
                        AiBadge(strings.aiInUse, AiTone.NEUTRAL)
                    }
                }
                SelectableText(
                    AiConnectors.maskedKey(connector),
                    fontSize = 11.sp,
                    color = palette.mutedForeground,
                    modifier = Modifier.padding(top = 4.dp),
                )
                val statusDate = if (connector.status == "active") null else {
                    AiFormat.formatDate(connector.statusChangedAt, locale)
                }
                if (statusDate != null) {
                    SelectableText(
                        strings.aiSince.replace("{date}", statusDate),
                        fontSize = 11.sp,
                        color = palette.mutedForeground,
                    )
                }
                SelectableText(
                    AiConnectors.lastTestText(connector, strings, locale),
                    fontSize = 11.sp,
                    color = palette.mutedForeground,
                )
            }
        }

        Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                SelectableText(
                    strings.aiMonthlySpend,
                    fontSize = 11.sp,
                    color = palette.mutedForeground,
                    modifier = Modifier.weight(1f),
                )
                val spentText = AiFormat.formatMicrosMasked(masked, spent, connector.billingCurrency, locale)
                val capText = if (cap != null) {
                    " / " + AiFormat.formatMicrosMasked(masked, cap, connector.billingCurrency, locale)
                } else {
                    " · ${strings.aiNoCap}"
                }
                SelectableText(
                    spentText + capText,
                    fontSize = 11.sp,
                    color = palette.foreground,
                    modifier = if (masked) {
                        Modifier.semantics { contentDescription = strings.amountHidden }
                    } else {
                        Modifier
                    },
                )
            }
            if (percent != null) {
                Box(
                    Modifier
                        .fillMaxWidth()
                        .height(6.dp)
                        .background(palette.muted, RoundedCornerShape(999.dp))
                        .semantics { contentDescription = strings.aiCapProgress },
                ) {
                    Box(
                        Modifier
                            .fillMaxWidth(percent / 100f)
                            .height(6.dp)
                            .background(
                                if (percent >= 100) palette.destructive else palette.accent,
                                RoundedCornerShape(999.dp),
                            ),
                    )
                }
            }
        }

        testResult?.let { result ->
            val ok = result.ok
            SelectableText(
                AiConnectors.liveTestText(result, strings),
                fontSize = 11.sp,
                fontWeight = FontWeight.SemiBold,
                color = if (ok) palette.success else palette.destructive,
            )
        }

        FlowRow(
            horizontalArrangement = Arrangement.spacedBy(4.dp),
            verticalArrangement = Arrangement.spacedBy(2.dp),
        ) {
            TextButton(enabled = !testing, onClick = onTest) {
                Text(if (testing) strings.aiTesting else strings.aiTest)
            }
            TextButton(onClick = onEdit) { Text(strings.aiEdit) }
            TextButton(onClick = onAskArchive) {
                Text(strings.aiArchive, color = palette.destructive)
            }
        }
    }
}

@Composable
private fun ArchivedConnectorCard(
    connector: AiConnectorDto,
    locale: String,
    restoring: Boolean,
    onRestore: () -> Unit,
) {
    val palette = LocalPalette.current
    val strings = LocalStrings.current
    val archivedOn = AiFormat.formatDate(connector.archivedAt, locale)

    Row(
        modifier = Modifier
            .fillMaxWidth()
            .background(palette.surface, RoundedCornerShape(16.dp))
            .border(1.dp, palette.border, RoundedCornerShape(16.dp))
            .padding(14.dp),
        verticalAlignment = Alignment.Top,
    ) {
        AiProviderLogo(provider = connector.provider, size = 24.dp)
        Spacer(Modifier.width(10.dp))
        Column(Modifier.weight(1f)) {
            SelectableText(connector.name, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
            SelectableText(AiProviders.label(connector.provider), fontSize = 11.sp, color = palette.mutedForeground)
            SelectableText(
                strings.aiArchived,
                fontSize = 10.sp,
                fontWeight = FontWeight.SemiBold,
                color = palette.mutedForeground,
                modifier = Modifier
                    .padding(top = 3.dp)
                    .background(palette.muted, RoundedCornerShape(999.dp))
                    .padding(horizontal = 8.dp, vertical = 3.dp),
            )
            SelectableText(
                AiConnectors.maskedKey(connector),
                fontSize = 11.sp,
                color = palette.mutedForeground,
                modifier = Modifier.padding(top = 4.dp),
            )
            if (archivedOn != null) {
                SelectableText(
                    strings.aiArchivedOn.replace("{date}", archivedOn),
                    fontSize = 11.sp,
                    color = palette.mutedForeground,
                )
            }
        }
        TextButton(enabled = !restoring, onClick = onRestore) {
            Text(if (restoring) strings.aiRestoring else strings.aiRestore)
        }
    }
}

@Composable
private fun AiConnectorFormSheet(
    api: ApiClient,
    connector: AiConnectorDto?,
    onDismiss: () -> Unit,
    onSaved: (AiConnectorDto) -> Unit,
) {
    val palette = LocalPalette.current
    val strings = LocalStrings.current
    val scope = rememberCoroutineScope()
    val editing = connector != null
    var values by remember {
        mutableStateOf(
            connector?.let { AiConnectorForm.formValuesFromConnector(it) } ?: AiConnectorForm.initial(),
        )
    }
    var showKey by rememberSaveable { mutableStateOf(false) }
    var advancedOpen by rememberSaveable { mutableStateOf(false) }
    var saving by remember { mutableStateOf(false) }
    var failure by remember { mutableStateOf<String?>(null) }

    fun update(next: AiConnectorFormValues) {
        failure = null
        values = next
    }

    fun submit() {
        failure = null
        val action: suspend () -> AiConnectorDto = if (connector != null) {
            when (val built = AiConnectorForm.buildUpdatePayload(values)) {
                is AiBuild.Invalid -> {
                    failure = AiText.resolve(built.errorKey, strings)
                    return
                }
                is AiBuild.Ok -> {
                    val body = built.value
                    { api.adminUpdateAiConnector(connector.id, body) }
                }
            }
        } else {
            when (val built = AiConnectorForm.buildCreatePayload(values)) {
                is AiBuild.Invalid -> {
                    failure = AiText.resolve(built.errorKey, strings)
                    return
                }
                is AiBuild.Ok -> {
                    val body = built.value
                    { api.adminCreateAiConnector(body) }
                }
            }
        }
        saving = true
        scope.launch {
            runCatching { action() }
                .onSuccess(onSaved)
                .onFailure { error ->
                    failure = when {
                        error is ApiException && error.code == "conflict" && error.reason == "name_taken" ->
                            strings.aiConnectorNameTaken
                        error is ApiException && error.code == "validation_failed" -> strings.aiSaveFailed
                        else -> adminMessage(error, strings)
                    }
                }
            saving = false
        }
    }

    AppSheet(
        onDismissRequest = { if (!saving) onDismiss() },
        title = if (editing) strings.aiEditConnector else strings.aiNewConnector,
        subtitle = connector?.let { "${AiProviders.label(it.provider)} · ${AiConnectors.maskedKey(it)}" },
        primaryLabel = if (saving) strings.aiSaving else {
            if (editing) strings.aiSaveChanges else strings.aiCreateConnector
        },
        onPrimary = ::submit,
        primaryEnabled = !saving,
        secondaryLabel = strings.cancel,
        onSecondary = { if (!saving) onDismiss() },
    ) {
        if (!editing) {
            Text(strings.aiProvider, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                for (provider in AiProviders.all()) {
                    val selected = values.provider == provider.id
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clickable { update(values.copy(provider = provider.id)) }
                            .background(
                                if (selected) palette.accent.copy(alpha = 0.10f) else palette.background,
                                RoundedCornerShape(12.dp),
                            )
                            .border(
                                1.dp,
                                if (selected) palette.accent else palette.border,
                                RoundedCornerShape(12.dp),
                            )
                            .padding(10.dp),
                        verticalAlignment = Alignment.Top,
                    ) {
                        AiProviderLogo(provider = provider.id, size = 24.dp)
                        Spacer(Modifier.width(8.dp))
                        Column(Modifier.weight(1f)) {
                            Text(provider.label, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                            Text(
                                strings.aiProviderDescription(provider),
                                fontSize = 11.sp,
                                color = palette.mutedForeground,
                            )
                        }
                    }
                }
            }
        }

        OutlinedTextField(
            value = values.name,
            onValueChange = { update(values.copy(name = it)) },
            label = { Text(strings.aiName) },
            supportingText = { Text(strings.aiNameHint, fontSize = 11.sp) },
            singleLine = true,
            keyboardOptions = WordsKeyboardOptions,
            modifier = Modifier.fillMaxWidth(),
        )

        OutlinedTextField(
            value = values.apiKey,
            onValueChange = { update(values.copy(apiKey = it)) },
            label = { Text(strings.aiApiKey) },
            supportingText = if (editing && connector != null) {
                {
                    Text(
                        strings.aiEditKeyHint.replace("{last4}", connector.apiKeyLast4),
                        fontSize = 11.sp,
                    )
                }
            } else {
                null
            },
            singleLine = true,
            visualTransformation = if (showKey) VisualTransformation.None else PasswordVisualTransformation(),
            modifier = Modifier.fillMaxWidth(),
        )
        Row(verticalAlignment = Alignment.CenterVertically) {
            TextButton(onClick = { showKey = !showKey }) {
                Text(if (showKey) strings.aiHideKey else strings.aiShowKey)
            }
        }

        if (!editing) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clickable { update(values.copy(zeroRetentionConfirmed = !values.zeroRetentionConfirmed)) },
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Checkbox(
                    checked = values.zeroRetentionConfirmed,
                    onCheckedChange = { update(values.copy(zeroRetentionConfirmed = it)) },
                )
                Text(strings.aiZeroRetentionLabel, fontSize = 11.sp, modifier = Modifier.weight(1f))
            }
        }

        TextButton(onClick = { advancedOpen = !advancedOpen }) {
            Text(strings.aiAdvancedOptions)
        }
        if (advancedOpen) {
            OutlinedTextField(
                value = values.monthlyCapEuros,
                onValueChange = { update(values.copy(monthlyCapEuros = it)) },
                label = { Text(strings.aiMonthlyCap) },
                supportingText = { Text(strings.aiMonthlyCapHint, fontSize = 11.sp) },
                placeholder = { Text(strings.aiNoLimit) },
                singleLine = true,
                modifier = Modifier.fillMaxWidth(),
            )
            OutlinedTextField(
                value = values.billingCurrency,
                onValueChange = { update(values.copy(billingCurrency = it.uppercase())) },
                label = { Text(strings.aiBillingCurrency) },
                supportingText = { Text(strings.aiBillingCurrencyHint, fontSize = 11.sp) },
                singleLine = true,
                modifier = Modifier.fillMaxWidth(),
            )
        }

        failure?.let { Text(it, color = palette.destructive, fontSize = 12.sp, fontWeight = FontWeight.SemiBold) }
    }
}

/** Provider description resolved from the locale's strings map. */
private fun com.rferic.zero27apps.ui.i18n.Strings.aiProviderDescription(provider: AiProviders.Provider): String =
    when (provider) {
        AiProviders.Provider.OPENAI -> aiProviderOpenaiDescription
        AiProviders.Provider.GEMINI -> aiProviderGeminiDescription
        AiProviders.Provider.ANTHROPIC -> aiProviderAnthropicDescription
        AiProviders.Provider.OPENROUTER -> aiProviderOpenRouterDescription
        AiProviders.Provider.OPENCODE_CONSOLE -> aiProviderOpencodeDescription
    }
