package com.rferic.zero27apps.ui.admin

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.KeyboardArrowDown
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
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
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.rferic.zero27apps.data.AdminModuleDto
import com.rferic.zero27apps.data.AdminModuleJobRunDto
import com.rferic.zero27apps.data.AdminModulePackageDto
import com.rferic.zero27apps.data.AdminModuleScreenDto
import com.rferic.zero27apps.data.AdminModuleSettingDto
import com.rferic.zero27apps.data.ApiClient
import com.rferic.zero27apps.ui.components.AppAlertDialog
import com.rferic.zero27apps.ui.components.AppSheet
import com.rferic.zero27apps.ui.components.DialogConfirmButton
import com.rferic.zero27apps.ui.components.DialogDismissButton
import com.rferic.zero27apps.ui.components.DockAction
import com.rferic.zero27apps.ui.components.DockActionButton
import com.rferic.zero27apps.ui.components.DockActionStyle
import com.rferic.zero27apps.ui.components.LoadingState
import com.rferic.zero27apps.ui.components.ModuleLogo
import com.rferic.zero27apps.ui.components.SelectableText
import com.rferic.zero27apps.ui.components.SentencesKeyboardOptions
import com.rferic.zero27apps.ui.i18n.LocalStrings
import com.rferic.zero27apps.ui.i18n.Strings
import com.rferic.zero27apps.ui.theme.LocalPalette
import kotlinx.coroutines.launch
import kotlinx.serialization.json.JsonNull

/**
 * Módulos: the catalogue, one module's file (state, settings, tasks) and the
 * install action. Settings are edited by the type their value already has;
 * arrays and objects stay read-only on the phone.
 */
@Composable
fun ModulesScreen(
    api: ApiClient,
    onBack: () -> Unit,
    modifier: Modifier = Modifier,
    locale: String = "en",
    onOpenAiAdmin: (() -> Unit)? = null,
) {
    val palette = LocalPalette.current
    val strings = LocalStrings.current
    val scope = rememberCoroutineScope()
    // Coil does not go through `request`: the icon needs the same bearer.
    val iconHeaders = api.imageHeaders()

    var modules by remember { mutableStateOf<List<AdminModuleDto>>(emptyList()) }
    var loading by remember { mutableStateOf(true) }
    var error by remember { mutableStateOf<String?>(null) }
    var selected by remember { mutableStateOf<AdminModuleDto?>(null) }
    var installing by remember { mutableStateOf(false) }

    suspend fun reload() {
        loading = true
        error = null
        runCatching { api.adminModules() }
            .onSuccess { modules = it.modules }
            .onFailure { error = adminMessage(it, strings) }
        loading = false
    }

    LaunchedEffect(Unit) { reload() }

    val current = selected
    AdminFrame(modifier = modifier) {
        Row(
            modifier = Modifier.fillMaxWidth().padding(start = 4.dp, end = 16.dp, top = 4.dp, bottom = 4.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            IconButton(onClick = { if (current != null) selected = null else onBack() }) {
                Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = strings.back, tint = palette.foreground)
            }
            if (current != null) {
                ModuleLogo(
                    url = Modules.logoUrl(current.branding, api.moduleIconUrl(current.key)),
                    headers = iconHeaders,
                    size = 30.dp,
                    fallback = current.name,
                )
                Spacer(Modifier.width(10.dp))
            }
            SelectableText(
                if (current == null) strings.adminModules else current.name,
                fontSize = 18.sp,
                fontWeight = FontWeight.SemiBold,
                modifier = Modifier.weight(1f),
            )
            if (current == null) {
                TextButton(onClick = { installing = true }, modifier = Modifier.heightIn(min = 44.dp)) {
                    Text(strings.adminInstall)
                }
            }
        }

        when {
            error != null -> SelectableText(error!!, color = palette.destructive, fontSize = 12.sp, modifier = Modifier.padding(16.dp))
            loading -> LoadingState(loading = true, empty = strings.adminModules)
            current == null -> LazyColumn(
                modifier = Modifier.fillMaxSize().padding(horizontal = 16.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
                contentPadding = PaddingValues(bottom = 24.dp),
            ) {
                itemsIndexed(modules, key = { _, module -> module.key }) { index, module ->
                    ModuleRow(
                        module = module,
                        logoUrl = Modules.logoUrl(module.branding, api.moduleIconUrl(module.key)),
                        iconHeaders = iconHeaders,
                        canMoveUp = index > 0,
                        canMoveDown = index < modules.lastIndex,
                        onClick = { selected = module },
                        onMove = { delta ->
                            val target = index + delta
                            if (target in modules.indices) {
                                val reordered = modules.toMutableList()
                                val moved = reordered.removeAt(index)
                                reordered.add(target, moved)
                                modules = reordered
                                scope.launch {
                                    runCatching { api.adminReorderModules(reordered.map { it.key }) }
                                        .onFailure {
                                            error = adminMessage(it, strings)
                                            reload()
                                        }
                                }
                            }
                        },
                    )
                }
            }
            else -> ModuleDetail(
                api = api,
                module = current,
                locale = locale,
                onOpenAiAdmin = onOpenAiAdmin,
                onChanged = { updated ->
                    modules = modules.map { if (it.key == updated.key) updated else it }
                    selected = updated
                },
            )
        }
    }

    if (installing) {
        ModuleInstallSheet(
            api = api,
            iconHeaders = iconHeaders,
            onDismiss = { installing = false },
            onChanged = { scope.launch { reload() } },
        )
    }
}

@Composable
private fun ModuleRow(
    module: AdminModuleDto,
    logoUrl: String?,
    iconHeaders: Map<String, String>,
    canMoveUp: Boolean,
    canMoveDown: Boolean,
    onClick: () -> Unit,
    onMove: (Int) -> Unit,
) {
    val palette = LocalPalette.current
    val strings = LocalStrings.current
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clickable(onClick = onClick)
            .background(palette.surface, RoundedCornerShape(16.dp))
            .border(1.dp, palette.border, RoundedCornerShape(16.dp))
            .padding(14.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        ModuleLogo(logoUrl, iconHeaders, 40.dp, module.name)
        Spacer(Modifier.width(12.dp))
        Column(Modifier.weight(1f)) {
            Text(module.name, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
            Text("v${module.version}", fontSize = 11.sp, color = palette.mutedForeground)
        }
        Text(moduleStateLabel(module.state, strings), fontSize = 10.sp, color = palette.mutedForeground)
        TextButton(enabled = canMoveUp, onClick = { onMove(-1) }) { Text("↑") }
        TextButton(enabled = canMoveDown, onClick = { onMove(1) }) { Text("↓") }
    }
}

@Composable
private fun ModuleDetail(
    api: ApiClient,
    module: AdminModuleDto,
    locale: String,
    onOpenAiAdmin: (() -> Unit)?,
    onChanged: (AdminModuleDto) -> Unit,
) {
    val palette = LocalPalette.current
    val strings = LocalStrings.current
    val scope = rememberCoroutineScope()
    var busy by remember { mutableStateOf(false) }
    var failure by remember { mutableStateOf<String?>(null) }
    var settings by remember { mutableStateOf<List<AdminModuleSettingDto>>(emptyList()) }
    var runs by remember { mutableStateOf<List<AdminModuleJobRunDto>>(emptyList()) }
    var screens by remember { mutableStateOf<List<AdminModuleScreenDto>>(emptyList()) }
    var editing by remember { mutableStateOf<AdminModuleSettingDto?>(null) }
    var editingAi by remember { mutableStateOf<AdminModuleSettingDto?>(null) }
    var aiConnectors by remember { mutableStateOf<List<com.rferic.zero27apps.data.AiConnectorDto>?>(null) }
    var aiConnectorsError by remember { mutableStateOf<String?>(null) }
    var screenNotice by remember { mutableStateOf<AdminModuleScreenDto?>(null) }

    suspend fun run(action: suspend () -> Unit) {
        busy = true
        failure = null
        runCatching { action() }.onFailure { failure = adminMessage(it, strings) }
        busy = false
    }

    LaunchedEffect(module.key, module.state) {
        runCatching { api.adminModule(module.key) }
            .onSuccess { detail -> screens = detail.module.adminScreens }
        runCatching { api.adminModuleSettings(module.key) }.onSuccess { settings = it }
        runCatching { api.adminModuleJobs(module.key) }.onSuccess { runs = it }
        if (module.key == "finances") {
            runCatching { api.adminAiConnectors() }
                .onSuccess {
                    aiConnectors = AiConnectors.active(it)
                    aiConnectorsError = null
                }
                .onFailure { aiConnectorsError = adminMessage(it, strings) }
        }
    }

    Column(
        Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(horizontal = 16.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        if (failure != null) SelectableText(failure!!, color = palette.destructive, fontSize = 12.sp)

        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            if (Modules.canActivate(module.state)) {
                TextButton(
                    enabled = !busy,
                    onClick = { scope.launch { run { onChanged(api.adminActivateModule(module.key)) } } },
                ) { Text(strings.adminActivate) }
            }
            if (Modules.canDeactivate(module.state)) {
                TextButton(
                    enabled = !busy,
                    onClick = { scope.launch { run { onChanged(api.adminDeactivateModule(module.key)) } } },
                ) { Text(strings.adminDeactivateModule, color = palette.destructive) }
            }
        }

        if (screens.isNotEmpty()) {
            SelectableText(strings.adminModuleScreens, fontSize = 11.sp, fontWeight = FontWeight.SemiBold)
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                for (screen in screens) {
                    ModuleScreenRow(screen = screen, onClick = { screenNotice = screen })
                }
            }
        }

        SelectableText(strings.adminModuleSettings, fontSize = 11.sp, fontWeight = FontWeight.SemiBold)
        if (settings.isEmpty()) {
            SelectableText("—", fontSize = 12.sp, color = palette.mutedForeground)
        } else {
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                for (setting in settings.sortedBy { it.sortOrder }) {
                    SettingRow(
                        moduleKey = module.key,
                        setting = setting,
                        onClick = {
                            if (Modules.settingKind(module.key, setting) == Modules.SettingKind.FINANCES_AI) {
                                editingAi = setting
                            } else {
                                editing = setting
                            }
                        },
                    )
                }
            }
        }

        SelectableText(strings.adminJobs, fontSize = 11.sp, fontWeight = FontWeight.SemiBold)
        if (runs.isEmpty()) {
            SelectableText("—", fontSize = 12.sp, color = palette.mutedForeground)
        } else {
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                for (run in runs.take(10)) {
                    Row(Modifier.fillMaxWidth()) {
                        SelectableText(run.jobKey, fontSize = 12.sp, modifier = Modifier.weight(1f))
                        SelectableText(
                            "${runLabel(run.status, strings)} · ${run.durationMs} ms",
                            fontSize = 11.sp,
                            color = if (run.status == "error") palette.destructive else palette.mutedForeground,
                        )
                    }
                }
                for (job in runs.map { it.jobKey }.distinct()) {
                    TextButton(
                        enabled = !busy,
                        onClick = { scope.launch { run { api.adminRunModuleJob(module.key, job) } } },
                    ) { Text("${strings.adminRunJob} · $job") }
                }
            }
        }
    }

    val notice = screenNotice
    if (notice != null) {
        AppAlertDialog(
            onDismissRequest = { screenNotice = null },
            title = { SelectableText(notice.title) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    SelectableText(strings.adminModuleScreenPending, fontSize = 12.sp)
                    notice.apiRoute?.let {
                        SelectableText("API · $it", fontSize = 11.sp, color = palette.mutedForeground)
                    }
                }
            },
            confirmButton = { DialogConfirmButton(strings.close, onClick = { screenNotice = null }) },
        )
    }

    val setting = editing
    if (setting != null) {
        EditSettingDialog(
            moduleKey = module.key,
            setting = setting,
            onDismiss = { editing = null },
            onSave = { value ->
                scope.launch {
                    busy = true
                    failure = null
                    runCatching { api.adminWriteModuleSetting(module.key, setting.key, value) }
                        .onSuccess { saved -> settings = settings.map { if (it.key == saved.key) saved else it } }
                        .onFailure { failure = adminMessage(it, strings) }
                    busy = false
                    editing = null
                }
            },
        )
    }

    val aiSetting = editingAi
    if (aiSetting != null) {
        FinancesAiEditorSheet(
            api = api,
            moduleKey = module.key,
            setting = aiSetting,
            connectors = aiConnectors,
            connectorsError = aiConnectorsError,
            locale = locale,
            onDismiss = { editingAi = null },
            onSaved = { saved ->
                settings = settings.map { if (it.key == saved.key) saved else it }
            },
            onOpenAiAdmin = onOpenAiAdmin?.let {
                {
                    editingAi = null
                    it()
                }
            },
        )
    }
}

@Composable
private fun ModuleScreenRow(screen: AdminModuleScreenDto, onClick: () -> Unit) {
    val palette = LocalPalette.current
    Row(
        Modifier
            .fillMaxWidth()
            .clickable(onClick = onClick)
            .background(palette.surface, RoundedCornerShape(14.dp))
            .border(1.dp, palette.border, RoundedCornerShape(14.dp))
            .padding(12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(Modifier.weight(1f)) {
            Text(screen.title, fontSize = 13.sp, fontWeight = FontWeight.Medium)
            screen.apiRoute?.let { Text(it, fontSize = 10.sp, color = palette.mutedForeground) }
        }
    }
}

@Composable
private fun SettingRow(moduleKey: String, setting: AdminModuleSettingDto, onClick: () -> Unit) {
    val strings = LocalStrings.current
    val kind = Modules.settingKind(moduleKey, setting)
    val value = when (kind) {
        Modules.SettingKind.FINANCES_AI -> Modules.financesAiSummary(setting.value) ?: strings.aiFinancesNotConfigured
        Modules.SettingKind.READ_ONLY -> if (setting.isSecret) Modules.settingText(setting) else strings.adminSettingsReadOnly
        else -> Modules.booleanText(setting.value, strings.adminYes, strings.adminNo) ?: Modules.settingText(setting)
    }
    AdminSettingRow(
        label = setting.label.ifBlank { setting.key },
        help = setting.help,
        value = value,
        enabled = (kind != Modules.SettingKind.READ_ONLY || kind == Modules.SettingKind.FINANCES_AI) && !setting.isSecret,
        onClick = onClick,
    )
}

@Composable
private fun EditSettingDialog(
    moduleKey: String,
    setting: AdminModuleSettingDto,
    onDismiss: () -> Unit,
    onSave: (kotlinx.serialization.json.JsonElement) -> Unit,
) {
    val strings = LocalStrings.current
    val palette = LocalPalette.current
    val kind = Modules.settingKind(moduleKey, setting)
    val initialValue = (setting.value as? kotlinx.serialization.json.JsonPrimitive)
        ?.takeIf { it !is JsonNull }
        ?.content
        ?: ""
    var text by rememberSaveable {
        mutableStateOf(
            if (kind == Modules.SettingKind.SELECT) initialValue
            else if (setting.value is JsonNull) "" else Modules.settingText(setting),
        )
    }
    var flag by rememberSaveable { mutableStateOf(setting.value == kotlinx.serialization.json.JsonPrimitive(true)) }

    AppAlertDialog(
        onDismissRequest = onDismiss,
        title = { SelectableText(setting.label.ifBlank { setting.key }) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                setting.help?.let { SelectableText(it, fontSize = 11.sp) }
                when (kind) {
                    Modules.SettingKind.BOOLEAN -> Row(verticalAlignment = Alignment.CenterVertically) {
                        Switch(checked = flag, onCheckedChange = { flag = it })
                        SelectableText(if (flag) strings.adminYes else strings.adminNo, fontSize = 12.sp)
                    }
                    Modules.SettingKind.SELECT -> SettingSelect(
                        value = text,
                        options = setting.options.map { it.value to it.label },
                        palette = palette,
                        onSelect = { text = it },
                    )
                    else -> OutlinedTextField(
                        value = text,
                        onValueChange = { text = it },
                        singleLine = true,
                        keyboardOptions = if (
                            kind == Modules.SettingKind.TEXT &&
                            Modules.capitalizesTextSetting(setting.key)
                        ) {
                            SentencesKeyboardOptions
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
                onClick = { onSave(Modules.settingValue(kind, text, flag)) },
            )
        },
        dismissButton = { DialogDismissButton(strings.cancel, onClick = onDismiss) },
    )
}

/** A bordered select inside the edit dialog, with the server's translated choices. */
@Composable
private fun SettingSelect(
    value: String,
    options: List<Pair<String, String>>,
    palette: com.rferic.zero27apps.ui.theme.Palette,
    onSelect: (String) -> Unit,
) {
    var expanded by rememberSaveable { mutableStateOf(false) }
    val label = options.firstOrNull { it.first == value }?.second ?: value.ifBlank { "—" }
    Box(Modifier.fillMaxWidth()) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(12.dp))
                .border(1.dp, palette.border, RoundedCornerShape(12.dp))
                .clickable { expanded = true }
                .padding(horizontal = 12.dp, vertical = 9.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                label,
                fontSize = 13.sp,
                color = palette.foreground,
                modifier = Modifier.weight(1f),
            )
            Icon(
                Icons.Filled.KeyboardArrowDown,
                contentDescription = null,
                tint = palette.mutedForeground,
                modifier = Modifier.width(18.dp),
            )
        }
        DropdownMenu(
            expanded = expanded,
            onDismissRequest = { expanded = false },
            containerColor = palette.surface,
        ) {
            options.forEach { (optionValue, optionLabel) ->
                DropdownMenuItem(
                    text = { Text(optionLabel, fontSize = 13.sp) },
                    onClick = {
                        expanded = false
                        onSelect(optionValue)
                    },
                )
            }
        }
    }
}

/**
 * The install action is a picker, not a key prompt: the server owns the
 * catalogue, so the sheet lists the packages already on the server and lets the
 * administrator choose one. Invalid packages stay disabled with their reason.
 */
@Composable
private fun ModuleInstallSheet(
    api: ApiClient,
    iconHeaders: Map<String, String>,
    onDismiss: () -> Unit,
    onChanged: () -> Unit,
) {
    val palette = LocalPalette.current
    val strings = LocalStrings.current
    val scope = rememberCoroutineScope()

    var packages by remember { mutableStateOf<List<AdminModulePackageDto>>(emptyList()) }
    var loading by remember { mutableStateOf(true) }
    var error by remember { mutableStateOf<String?>(null) }
    var busyKey by remember { mutableStateOf<String?>(null) }
    var actionError by remember { mutableStateOf<String?>(null) }
    var offerActivate by remember { mutableStateOf<AdminModulePackageDto?>(null) }
    var offerError by remember { mutableStateOf<String?>(null) }

    suspend fun loadPackages() {
        loading = true
        error = null
        runCatching { api.adminModulePackages() }
            .onSuccess { packages = Modules.sortedPackages(it) }
            .onFailure { error = adminMessage(it, strings) }
        loading = false
    }

    LaunchedEffect(Unit) { loadPackages() }

    AppSheet(
        onDismissRequest = { if (busyKey == null) onDismiss() },
        title = strings.adminInstallModule,
        subtitle = strings.adminInstallHint,
        dismissEnabled = busyKey == null,
    ) {
        when {
            error != null -> {
                SelectableText(error!!, color = palette.destructive, fontSize = 12.sp)
                TextButton(
                    onClick = { scope.launch { loadPackages() } },
                    modifier = Modifier.fillMaxWidth().heightIn(min = 44.dp),
                ) { Text(strings.tryAgain) }
            }
            loading -> LoadingState(loading = true, empty = strings.adminInstallEmpty)
            packages.isEmpty() -> SelectableText(
                strings.adminInstallEmpty,
                fontSize = 12.sp,
                color = palette.mutedForeground,
            )
            else -> {
                if (actionError != null) {
                    SelectableText(actionError!!, color = palette.destructive, fontSize = 12.sp)
                }
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    for (pkg in packages) {
                        PackageRow(
                            pkg = pkg,
                            logoUrl = Modules.logoUrl(pkg.branding, api.moduleIconUrl(pkg.key)),
                            iconHeaders = iconHeaders,
                            busy = busyKey != null,
                            busyThis = busyKey == pkg.key,
                            onClick = { action ->
                                if (busyKey == null) {
                                    busyKey = pkg.key
                                    actionError = null
                                    scope.launch {
                                        runCatching {
                                            when (action) {
                                                Modules.PackageAction.INSTALL -> api.adminInstallModule(pkg.key)
                                                Modules.PackageAction.UPDATE -> api.adminUpgradeModule(pkg.key)
                                                Modules.PackageAction.ACTIVATE -> api.adminActivateModule(pkg.key)
                                                Modules.PackageAction.NONE -> null
                                            }
                                        }.onSuccess {
                                            loadPackages()
                                            onChanged()
                                            if (action == Modules.PackageAction.INSTALL) {
                                                offerError = null
                                                offerActivate = pkg
                                            }
                                        }.onFailure { actionError = adminMessage(it, strings) }
                                        busyKey = null
                                    }
                                }
                            },
                        )
                    }
                }
            }
        }
    }

    val offer = offerActivate
    if (offer != null) {
        AppAlertDialog(
            onDismissRequest = { if (busyKey == null) offerActivate = null },
            title = { SelectableText(offer.name) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    SelectableText(strings.adminInstalledActivate)
                    offerError?.let { SelectableText(it, color = palette.destructive, fontSize = 11.sp) }
                }
            },
            confirmButton = {
                DialogConfirmButton(
                    label = strings.adminActivate,
                    enabled = busyKey == null,
                    testTag = "module-activate-confirm",
                    onClick = {
                        if (busyKey == null) {
                            busyKey = offer.key
                            offerError = null
                            scope.launch {
                                runCatching { api.adminActivateModule(offer.key) }
                                    .onSuccess {
                                        offerActivate = null
                                        loadPackages()
                                        onChanged()
                                    }
                                    .onFailure { offerError = adminMessage(it, strings) }
                                busyKey = null
                            }
                        }
                    },
                )
            },
            dismissButton = {
                DialogDismissButton(
                    strings.close,
                    enabled = busyKey == null,
                    testTag = "module-activate-dismiss",
                    onClick = { offerActivate = null },
                )
            },
        )
    }
}

@Composable
private fun PackageRow(
    pkg: AdminModulePackageDto,
    logoUrl: String?,
    iconHeaders: Map<String, String>,
    busy: Boolean,
    busyThis: Boolean,
    onClick: (Modules.PackageAction) -> Unit,
) {
    val palette = LocalPalette.current
    val strings = LocalStrings.current
    val action = Modules.packageAction(pkg)

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .background(palette.surface, RoundedCornerShape(16.dp))
            .border(1.dp, palette.border, RoundedCornerShape(16.dp))
            .padding(14.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Row(verticalAlignment = Alignment.Top) {
            ModuleLogo(logoUrl, iconHeaders, 40.dp, pkg.name)
            Spacer(Modifier.width(12.dp))
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text(pkg.name, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
                Text("v${pkg.version}", fontSize = 11.sp, color = palette.mutedForeground)
                if (pkg.description.isNotBlank()) {
                    Text(pkg.description, fontSize = 12.sp, color = palette.mutedForeground)
                }
            }
            if (pkg.installed) {
                Text(
                    moduleStateLabel(pkg.state ?: "installed", strings),
                    fontSize = 10.sp,
                    color = palette.mutedForeground,
                )
            }
        }

        if (!pkg.valid) {
            SelectableText(
                packageReasonText(pkg.reason, strings),
                fontSize = 11.sp,
                color = palette.destructive,
            )
        }

        when (action) {
            Modules.PackageAction.INSTALL -> DockActionButton(
                DockAction(
                    label = if (busyThis) strings.adminInstalling else strings.adminInstall,
                    onClick = { onClick(action) },
                    enabled = !busy,
                    style = DockActionStyle.Secondary,
                    testTag = "package-install-${pkg.key}",
                ),
                modifier = Modifier.fillMaxWidth(),
            )
            Modules.PackageAction.UPDATE -> DockActionButton(
                DockAction(
                    label = if (busyThis) strings.adminUpdating else "${strings.adminUpdate} v${pkg.version}",
                    onClick = { onClick(action) },
                    enabled = !busy,
                    style = DockActionStyle.Secondary,
                    testTag = "package-update-${pkg.key}",
                ),
                modifier = Modifier.fillMaxWidth(),
            )
            Modules.PackageAction.ACTIVATE -> DockActionButton(
                DockAction(
                    label = strings.adminActivate,
                    onClick = { onClick(action) },
                    enabled = !busy,
                    style = DockActionStyle.Secondary,
                    testTag = "package-activate-${pkg.key}",
                ),
                modifier = Modifier.fillMaxWidth(),
            )
            Modules.PackageAction.NONE -> if (!pkg.valid) {
                DockActionButton(
                    DockAction(
                        label = strings.adminInstall,
                        onClick = {},
                        enabled = false,
                        style = DockActionStyle.Secondary,
                        testTag = "package-disabled-${pkg.key}",
                    ),
                    modifier = Modifier.fillMaxWidth(),
                )
            }
        }
    }
}

private fun packageReasonText(reason: String?, strings: Strings): String =
    when (Modules.packageReasonKey(reason)) {
        "adminInstallKeyMismatch" -> strings.adminInstallKeyMismatch
        else -> strings.adminInstallInvalidManifest
    }

private fun moduleStateLabel(state: String, strings: Strings): String = when (Modules.stateKey(state)) {
    "adminStateActive" -> strings.adminStateActive
    "adminStateDisabled" -> strings.adminStateDisabled
    else -> strings.adminStateInstalled
}

private fun runLabel(status: String, strings: Strings): String = when (Modules.jobStatusKey(status)) {
    "adminJobError" -> strings.adminJobError
    "adminJobSkipped" -> strings.adminJobSkipped
    else -> strings.adminJobOk
}
