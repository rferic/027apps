package com.rferic.zero27apps.ui.admin

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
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
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.rferic.zero27apps.data.AdminSettingCategoryDto
import com.rferic.zero27apps.data.AdminSettingDto
import com.rferic.zero27apps.data.ApiClient
import com.rferic.zero27apps.ui.components.AppAlertDialog
import com.rferic.zero27apps.ui.components.DialogConfirmButton
import com.rferic.zero27apps.ui.components.DialogDismissButton
import com.rferic.zero27apps.ui.components.LoadingState
import com.rferic.zero27apps.ui.components.SelectableText
import com.rferic.zero27apps.ui.components.WordsKeyboardOptions
import com.rferic.zero27apps.ui.i18n.LocalStrings
import com.rferic.zero27apps.ui.theme.LocalPalette
import kotlinx.coroutines.launch
import kotlinx.serialization.json.JsonNull

/**
 * Ajustes de la instancia: the six sections the panel offers, each with its
 * fields. `security` never reaches a plain `admin`, in the app or in the API.
 */
@Composable
fun InstanceSettingsScreen(
    api: ApiClient,
    callerRole: String?,
    onBack: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val palette = LocalPalette.current
    val strings = LocalStrings.current
    val scope = rememberCoroutineScope()

    var categories by remember { mutableStateOf<List<AdminSettingCategoryDto>>(emptyList()) }
    var loading by remember { mutableStateOf(true) }
    var error by remember { mutableStateOf<String?>(null) }
    var open by remember { mutableStateOf<AdminSettingCategoryDto?>(null) }

    suspend fun reload() {
        loading = true
        runCatching { api.adminSettingCategories() }
            .onSuccess { categories = InstanceSettings.sectionsFor(callerRole, it) }
            .onFailure { error = adminMessage(it, strings) }
        loading = false
    }

    LaunchedEffect(Unit) { reload() }

    val current = open
    AdminFrame(modifier = modifier) {
        Row(
            modifier = Modifier.fillMaxWidth().padding(start = 4.dp, end = 16.dp, top = 4.dp, bottom = 4.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            IconButton(onClick = { if (current != null) open = null else onBack() }) {
                Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = strings.back, tint = palette.foreground)
            }
            SelectableText(
                if (current == null) {
                    strings.adminSettings
                } else {
                    InstanceSettings.categoryLabel(current.categoryKey, strings)
                        ?: current.label.ifBlank { current.categoryKey }
                },
                fontSize = 18.sp,
                fontWeight = FontWeight.SemiBold,
            )
        }

        when {
            error != null -> SelectableText(error!!, color = palette.destructive, fontSize = 12.sp, modifier = Modifier.padding(16.dp))
            loading -> LoadingState(loading = true, empty = strings.adminSettings)
            current == null -> LazyColumn(
                Modifier.fillMaxSize().padding(horizontal = 16.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
                contentPadding = PaddingValues(bottom = 24.dp),
            ) {
                items(categories, key = { it.categoryKey }) { category ->
                    val label = InstanceSettings.categoryLabel(category.categoryKey, strings)
                        ?: category.label.ifBlank { category.categoryKey }
                    val help = InstanceSettings.categoryHelp(category.categoryKey, strings) ?: category.help
                    Row(
                        Modifier
                            .fillMaxWidth()
                            .clickable(role = androidx.compose.ui.semantics.Role.Button) { open = category }
                            .background(palette.surface, RoundedCornerShape(16.dp))
                            .border(1.dp, palette.border, RoundedCornerShape(16.dp))
                            .padding(14.dp),
                    ) {
                        Column(Modifier.weight(1f)) {
                            Text(label, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
                            if (help.isNotBlank()) {
                                Text(help, fontSize = 11.sp, color = palette.mutedForeground)
                            }
                        }
                        Text("${category.settings.size}", fontSize = 11.sp, color = palette.mutedForeground)
                    }
                }
            }
            else -> SectionDetail(
                api = api,
                category = current,
                onSaved = { updated ->
                    categories = categories.map { c ->
                        if (c.categoryKey == current.categoryKey) {
                            c.copy(settings = c.settings.map { if (it.key == updated.key) updated else it })
                        } else {
                            c
                        }
                    }
                    open = categories.firstOrNull { it.categoryKey == current.categoryKey }
                },
            )
        }
    }
}

@Composable
private fun SectionDetail(
    api: ApiClient,
    category: AdminSettingCategoryDto,
    onSaved: (AdminSettingDto) -> Unit,
) {
    val palette = LocalPalette.current
    val strings = LocalStrings.current
    val scope = rememberCoroutineScope()
    var editing by remember { mutableStateOf<AdminSettingDto?>(null) }
    var failure by remember { mutableStateOf<String?>(null) }
    var busy by remember { mutableStateOf(false) }

    Column(
        Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(horizontal = 16.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        failure?.let { SelectableText(it, color = palette.destructive, fontSize = 12.sp) }
        for (setting in category.settings.sortedBy { it.sortOrder }) {
            val kind = InstanceSettings.kind(setting.value)
            AdminSettingRow(
                label = setting.label.ifBlank { setting.key },
                help = setting.help.ifBlank { null },
                value = if (kind == Modules.SettingKind.READ_ONLY && !setting.isSecret) strings.adminSettingsReadOnly
                else Modules.booleanText(setting.value, strings.adminYes, strings.adminNo)
                    ?: InstanceSettings.display(setting),
                enabled = kind != Modules.SettingKind.READ_ONLY && !setting.isSecret,
                onClick = { editing = setting },
            )
        }
    }

    val setting = editing
    if (setting != null) {
        val kind = InstanceSettings.kind(setting.value)
        var text by rememberSaveable(setting.key) {
            mutableStateOf(if (setting.value is JsonNull) "" else InstanceSettings.display(setting))
        }
        var flag by rememberSaveable(setting.key) {
            mutableStateOf(setting.value == kotlinx.serialization.json.JsonPrimitive(true))
        }

        AppAlertDialog(
            onDismissRequest = { editing = null },
            title = { SelectableText(setting.label.ifBlank { setting.key }) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    if (setting.help.isNotBlank()) SelectableText(setting.help, fontSize = 11.sp)
                    when (kind) {
                        Modules.SettingKind.BOOLEAN -> Row(verticalAlignment = Alignment.CenterVertically) {
                            Switch(checked = flag, onCheckedChange = { flag = it })
                            SelectableText(if (flag) strings.adminYes else strings.adminNo, fontSize = 12.sp)
                        }
                        else -> OutlinedTextField(
                            value = text,
                            onValueChange = { text = it },
                            singleLine = true,
                            keyboardOptions = if (
                                kind == Modules.SettingKind.TEXT &&
                                InstanceSettings.capitalizesText(setting.key)
                            ) {
                                WordsKeyboardOptions
                            } else {
                                KeyboardOptions.Default
                            },
                        )
                    }
                }
            },
            confirmButton = {
                DialogConfirmButton(
                    label = strings.save,
                    enabled = !busy,
                    onClick = {
                        busy = true
                        failure = null
                        scope.launch {
                            val (pathCategory, pathKey) = InstanceSettings.path(setting)
                            runCatching {
                                api.adminWriteSetting(
                                    pathCategory,
                                    pathKey,
                                    InstanceSettings.value(kind, text, flag),
                                )
                            }.onSuccess { saved ->
                                onSaved(saved)
                            }.onFailure { failure = adminMessage(it, strings) }
                            busy = false
                            editing = null
                        }
                    },
                )
            },
            dismissButton = { DialogDismissButton(strings.cancel, onClick = { editing = null }) },
        )
    }
}
