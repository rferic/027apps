package com.rferic.zero27apps.ui.admin

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.OutlinedTextField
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
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.rferic.zero27apps.data.AdminModuleSettingDto
import com.rferic.zero27apps.data.AiConnectorDto
import com.rferic.zero27apps.data.AiModelOptionDto
import com.rferic.zero27apps.data.ApiClient
import com.rferic.zero27apps.ui.components.AppSheet
import com.rferic.zero27apps.ui.components.SelectableText
import com.rferic.zero27apps.ui.i18n.AiText
import com.rferic.zero27apps.ui.i18n.LocalStrings
import com.rferic.zero27apps.ui.theme.LocalPalette
import kotlinx.coroutines.launch

/** Model catalogue state per choice: loaded from the connector endpoint. */
private data class CatalogUi(
    val loading: Boolean = false,
    val models: List<AiModelOptionDto> = emptyList(),
    val failed: Boolean = false,
    val source: String? = null,
)

/**
 * The proper Finanzas control for `finances.ai`, mirroring the panel: pick a
 * connector, then a model loaded from the provider through that connector
 * (with the curated fallback), auto-fill prices/limits, allow "Other model…"
 * and ordered fallbacks, and save the validated JSON object.
 */
@Composable
internal fun FinancesAiEditorSheet(
    api: ApiClient,
    moduleKey: String,
    setting: AdminModuleSettingDto,
    connectors: List<AiConnectorDto>?,
    connectorsError: String?,
    locale: String,
    onDismiss: () -> Unit,
    onSaved: (AdminModuleSettingDto) -> Unit,
    onOpenAiAdmin: (() -> Unit)?,
) {
    val palette = LocalPalette.current
    val strings = LocalStrings.current
    val scope = rememberCoroutineScope()

    val initial = remember(setting.key) {
        AiFinances.formStateFromSetting(AiFinances.parseSetting(setting.value))
    }
    var state by remember(setting.key) { mutableStateOf(initial) }
    var saving by remember { mutableStateOf(false) }
    var savedNotice by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    fun mutate(next: FinancesAiFormState) {
        savedNotice = false
        error = null
        state = next
    }

    fun save() {
        savedNotice = false
        error = null
        val built = when (val parsed = AiFinances.buildFinancesAiSetting(state)) {
            is AiBuild.Invalid -> {
                error = AiText.resolve(parsed.errorKey, strings)
                return
            }
            is AiBuild.Ok -> parsed.value
        }
        val body = AiFinances.toJsonElement(built)
        saving = true
        scope.launch {
            runCatching { api.adminWriteModuleSetting(moduleKey, setting.key, body) }
                .onSuccess { saved ->
                    onSaved(saved)
                    savedNotice = true
                }
                .onFailure { failure ->
                    error = "${strings.aiFinancesSaveFailed}: ${adminMessage(failure, strings)}"
                }
            saving = false
        }
    }

    AppSheet(
        onDismissRequest = { if (!saving) onDismiss() },
        title = setting.label.ifBlank { setting.key },
        subtitle = setting.key,
        primaryLabel = if (saving) strings.aiSaving else strings.aiSaveChanges,
        onPrimary = ::save,
        primaryEnabled = !saving,
        secondaryLabel = strings.cancel,
        onSecondary = { if (!saving) onDismiss() },
    ) {
        setting.help?.takeIf { it.isNotBlank() }?.let {
            SelectableText(it, fontSize = 11.sp, color = palette.mutedForeground)
        }

        connectorsError?.let {
            SelectableText(it, fontSize = 12.sp, color = palette.destructive, fontWeight = FontWeight.SemiBold)
        }
        if (connectors != null && connectors.isEmpty()) {
            SelectableText(
                strings.aiFinancesNoConnectors,
                fontSize = 12.sp,
                color = palette.mutedForeground,
                modifier = Modifier
                    .fillMaxWidth()
                    .background(palette.surface, RoundedCornerShape(12.dp))
                    .border(1.dp, palette.border, RoundedCornerShape(12.dp))
                    .padding(12.dp),
            )
        }

        FinancesAiChoiceEditor(
            api = api,
            label = strings.aiFinancesPrimary,
            choice = state.primary,
            connectors = connectors.orEmpty(),
            onChange = { mutate(AiFinances.withPrimary(state, it)) },
        )

        state.fallbacks.forEachIndexed { index, fallback ->
            androidx.compose.runtime.key(index) {
                FinancesAiChoiceEditor(
                    api = api,
                    label = strings.aiFinancesFallback.replace("{number}", (index + 1).toString()),
                    choice = fallback,
                    connectors = connectors.orEmpty(),
                    onChange = { mutate(AiFinances.withFallback(state, index, it)) },
                    onRemove = { mutate(AiFinances.removeFallback(state, index)) },
                    onMoveUp = if (index > 0) {
                        { mutate(AiFinances.moveFallback(state, index, -1)) }
                    } else {
                        null
                    },
                    onMoveDown = if (index < state.fallbacks.lastIndex) {
                        { mutate(AiFinances.moveFallback(state, index, 1)) }
                    } else {
                        null
                    },
                )
            }
        }

        FlowRow(
            horizontalArrangement = Arrangement.spacedBy(6.dp),
            verticalArrangement = Arrangement.spacedBy(2.dp),
        ) {
            TextButton(onClick = { mutate(AiFinances.addFallback(state)) }) {
                Text(strings.aiFinancesAddFallback)
            }
            if (onOpenAiAdmin != null) {
                TextButton(onClick = onOpenAiAdmin) {
                    Text(strings.aiFinancesManageConnectors)
                }
            }
        }

        if (savedNotice) {
            SelectableText(
                strings.aiFinancesSaved,
                fontSize = 12.sp,
                fontWeight = FontWeight.SemiBold,
                color = palette.success,
            )
        }
        error?.let {
            SelectableText(it, fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = palette.destructive)
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun FinancesAiChoiceEditor(
    api: ApiClient,
    label: String,
    choice: FinancesAiFormChoice,
    connectors: List<AiConnectorDto>,
    onChange: (FinancesAiFormChoice) -> Unit,
    onRemove: (() -> Unit)? = null,
    onMoveUp: (() -> Unit)? = null,
    onMoveDown: (() -> Unit)? = null,
) {
    val palette = LocalPalette.current
    val strings = LocalStrings.current

    var catalog by remember(choice.connectorId) { mutableStateOf<CatalogUi?>(null) }
    var customMode by remember(choice.connectorId) { mutableStateOf(false) }
    var connectorOpen by remember { mutableStateOf(false) }
    var modelOpen by remember { mutableStateOf(false) }
    var advancedOpen by remember(choice.connectorId) { mutableStateOf(false) }

    LaunchedEffect(choice.connectorId) {
        val id = choice.connectorId
        if (id.isBlank()) {
            catalog = null
            return@LaunchedEffect
        }
        catalog = CatalogUi(loading = true)
        runCatching { api.adminAiConnectorModels(id) }
            .onSuccess { result ->
                catalog = CatalogUi(
                    loading = false,
                    models = result.models,
                    failed = false,
                    source = result.source,
                )
                if (choice.model.isBlank() && result.models.isNotEmpty()) {
                    val preferred = result.models.firstOrNull { it.recommended == true }
                        ?: result.models.first()
                    onChange(AiFinances.formChoiceFromModelOption(id, preferred))
                }
            }
            .onFailure {
                catalog = CatalogUi(loading = false, models = emptyList(), failed = true)
            }
    }

    val loaded = catalog
    val models = loaded?.models.orEmpty()
    val loading = choice.connectorId.isNotBlank() && (loaded == null || loaded.loading)
    val loadFailed = loaded?.failed == true
    val source = loaded?.source
    val knownModel = models.any { it.model == choice.model }
    val selectedOption = models.firstOrNull { it.model == choice.model }
    val showIdentifier = customMode || (choice.model.isNotBlank() && !knownModel && !loading)
    val needsManualPrice = customMode || (
        choice.model.isNotBlank() && (
            selectedOption == null ||
                selectedOption.inputPriceMicrosPerMtok == null ||
                selectedOption.outputPriceMicrosPerMtok == null
            )
        )

    LaunchedEffect(needsManualPrice) {
        if (needsManualPrice) advancedOpen = true
    }

    val selectedConnector = connectors.firstOrNull { it.id == choice.connectorId }
    val selectedProvider = selectedConnector?.let { AiProviders.mark(it.provider) } ?: ""

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .background(palette.background, RoundedCornerShape(14.dp))
            .border(1.dp, palette.border, RoundedCornerShape(14.dp))
            .padding(12.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(
                label,
                fontSize = 12.sp,
                fontWeight = FontWeight.SemiBold,
                modifier = Modifier.weight(1f),
            )
            FlowRow(horizontalArrangement = Arrangement.spacedBy(2.dp)) {
                if (onMoveUp != null) {
                    TextButton(onClick = onMoveUp) { Text(strings.aiFinancesMoveUp, fontSize = 11.sp) }
                }
                if (onMoveDown != null) {
                    TextButton(onClick = onMoveDown) { Text(strings.aiFinancesMoveDown, fontSize = 11.sp) }
                }
                if (onRemove != null) {
                    TextButton(onClick = onRemove) {
                        Text(strings.aiFinancesRemove, fontSize = 11.sp, color = palette.destructive)
                    }
                }
            }
        }

        AiSelectBox(
            label = strings.aiFinancesConnector,
            value = selectedConnector?.let { "${it.name} · ${AiProviders.label(it.provider)}" }
                ?: strings.aiFinancesChooseConnector,
            leadingProvider = selectedProvider.takeIf { it.isNotBlank() },
            expanded = connectorOpen,
            enabled = true,
            testTag = "finances-ai-connector",
            onClick = {
                connectorOpen = !connectorOpen
                modelOpen = false
            },
        )
        if (connectorOpen) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(palette.surface, RoundedCornerShape(12.dp))
                    .border(1.dp, palette.border, RoundedCornerShape(12.dp)),
            ) {
                if (connectors.isEmpty()) {
                    Text(
                        strings.aiFinancesNoConnectors,
                        fontSize = 11.sp,
                        color = palette.mutedForeground,
                        modifier = Modifier.padding(10.dp),
                    )
                }
                for (connector in connectors) {
                    AiOptionRow(
                        provider = connector.provider,
                        title = connector.name,
                        subtitle = AiProviders.label(connector.provider),
                        selected = connector.id == choice.connectorId,
                        testTag = "finances-ai-connector-${connector.id}",
                        onClick = {
                            connectorOpen = false
                            customMode = false
                            onChange(FinancesAiFormChoice(connectorId = connector.id))
                        },
                    )
                }
            }
        }

        val modelValue = when {
            loading -> strings.aiFinancesLoadingModels
            showIdentifier -> strings.aiFinancesOtherModel
            selectedOption != null -> AiFinances.optionLabel(selectedOption, strings)
            choice.model.isNotBlank() -> choice.model
            else -> strings.aiFinancesChooseModel
        }
        AiSelectBox(
            label = strings.aiFinancesModel,
            value = modelValue,
            leadingProvider = selectedProvider.takeIf { it.isNotBlank() },
            expanded = modelOpen,
            enabled = choice.connectorId.isNotBlank() && !loading,
            testTag = "finances-ai-model",
            onClick = {
                modelOpen = !modelOpen
                connectorOpen = false
            },
        )
        if (modelOpen) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(palette.surface, RoundedCornerShape(12.dp))
                    .border(1.dp, palette.border, RoundedCornerShape(12.dp)),
            ) {
                for (option in models) {
                    AiOptionRow(
                        provider = selectedProvider.takeIf { it.isNotBlank() },
                        title = AiFinances.optionLabel(option, strings),
                        subtitle = option.model,
                        selected = option.model == choice.model,
                        testTag = "finances-ai-model-${option.model}",
                        onClick = {
                            modelOpen = false
                            customMode = false
                            onChange(AiFinances.formChoiceFromModelOption(choice.connectorId, option))
                        },
                    )
                }
                AiOptionRow(
                    provider = null,
                    title = strings.aiFinancesOtherModel,
                    subtitle = strings.aiFinancesModelId,
                    selected = customMode || (choice.model.isNotBlank() && !knownModel),
                    testTag = "finances-ai-model-other",
                    onClick = {
                        modelOpen = false
                        customMode = true
                        onChange(
                            choice.copy(model = "", inputPriceEuros = "", outputPriceEuros = ""),
                        )
                    },
                )
            }
        }

        if (loading) {
            SelectableText(strings.aiFinancesLoadingModels, fontSize = 11.sp, color = palette.mutedForeground)
        }
        if (loadFailed) {
            SelectableText(strings.aiFinancesModelsFailed, fontSize = 11.sp, color = palette.mutedForeground)
        }
        if (!loading && source == "curated" && !loadFailed) {
            SelectableText(strings.aiFinancesCurated, fontSize = 11.sp, color = palette.mutedForeground)
        }

        if (showIdentifier) {
            OutlinedTextField(
                value = choice.model,
                onValueChange = { onChange(choice.copy(model = it)) },
                label = { Text(strings.aiFinancesModelId) },
                singleLine = true,
                modifier = Modifier.fillMaxWidth().testTag("finances-ai-model-id"),
            )
        }

        if (needsManualPrice) {
            SelectableText(
                strings.aiFinancesManualPriceNotice,
                fontSize = 11.sp,
                color = palette.mutedForeground,
                modifier = Modifier
                    .fillMaxWidth()
                    .background(palette.muted, RoundedCornerShape(10.dp))
                    .border(1.dp, palette.border, RoundedCornerShape(10.dp))
                    .padding(10.dp),
            )
        }

        TextButton(onClick = { advancedOpen = !advancedOpen }) {
            Text(strings.aiAdvancedOptions)
        }
        if (advancedOpen) {
            SelectableText(strings.aiFinancesPricesNote, fontSize = 11.sp, color = palette.mutedForeground)
            OutlinedTextField(
                value = choice.inputPriceEuros,
                onValueChange = { onChange(choice.copy(inputPriceEuros = it)) },
                label = { Text(strings.aiFinancesInputPrice) },
                singleLine = true,
                modifier = Modifier.fillMaxWidth().testTag("finances-ai-input-price"),
            )
            OutlinedTextField(
                value = choice.outputPriceEuros,
                onValueChange = { onChange(choice.copy(outputPriceEuros = it)) },
                label = { Text(strings.aiFinancesOutputPrice) },
                singleLine = true,
                modifier = Modifier.fillMaxWidth().testTag("finances-ai-output-price"),
            )
            OutlinedTextField(
                value = choice.maxInputTokens,
                onValueChange = { onChange(choice.copy(maxInputTokens = it)) },
                label = { Text(strings.aiFinancesMaxInput) },
                singleLine = true,
                modifier = Modifier.fillMaxWidth().testTag("finances-ai-max-input"),
            )
            OutlinedTextField(
                value = choice.maxOutputTokens,
                onValueChange = { onChange(choice.copy(maxOutputTokens = it)) },
                label = { Text(strings.aiFinancesMaxOutput) },
                singleLine = true,
                modifier = Modifier.fillMaxWidth().testTag("finances-ai-max-output"),
            )
        }
    }
}

@Composable
private fun AiSelectBox(
    label: String,
    value: String,
    leadingProvider: String?,
    expanded: Boolean,
    enabled: Boolean,
    testTag: String,
    onClick: () -> Unit,
) {
    val palette = LocalPalette.current
    Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(3.dp)) {
        SelectableText(label, fontSize = 11.sp, fontWeight = FontWeight.SemiBold, color = palette.mutedForeground)
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .background(palette.muted, RoundedCornerShape(10.dp))
                .border(1.dp, palette.border, RoundedCornerShape(10.dp))
                .clickable(enabled = enabled, onClick = onClick)
                .testTag(testTag)
                .padding(horizontal = 12.dp, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            if (!leadingProvider.isNullOrBlank()) {
                AiProviderLogo(provider = leadingProvider, size = 20.dp)
            }
            Text(
                value,
                fontSize = 13.sp,
                color = if (enabled) palette.foreground else palette.mutedForeground,
                modifier = Modifier.weight(1f),
            )
            Text(if (expanded) "▴" else "▾", fontSize = 13.sp, color = palette.mutedForeground)
        }
    }
}

@Composable
private fun AiOptionRow(
    provider: String?,
    title: String,
    subtitle: String,
    selected: Boolean,
    testTag: String,
    onClick: () -> Unit,
) {
    val palette = LocalPalette.current
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clickable(onClick = onClick)
            .background(if (selected) palette.accent.copy(alpha = 0.10f) else palette.surface)
            .testTag(testTag)
            .padding(horizontal = 10.dp, vertical = 9.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (!provider.isNullOrBlank()) {
            AiProviderLogo(provider = provider, size = 20.dp)
            Spacer(Modifier.width(8.dp))
        }
        Column(Modifier.weight(1f)) {
            Text(title, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
            Text(
                subtitle,
                fontSize = 10.sp,
                fontFamily = FontFamily.Monospace,
                color = palette.mutedForeground,
            )
        }
    }
}
