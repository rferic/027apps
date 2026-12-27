package com.rferic.zero27apps.ui.admin

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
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
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.rferic.zero27apps.data.AdminCategoryDto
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

/**
 * Accesos y categorías: the categories the instance groups people into, with
 * their modules. Creating one derives its slug from the name; renaming keeps
 * the slug, because it is what links and filters already use.
 */
@Composable
fun CategoriesScreen(
    api: ApiClient,
    onBack: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val palette = LocalPalette.current
    val strings = LocalStrings.current
    val scope = rememberCoroutineScope()

    var categories by remember { mutableStateOf<List<AdminCategoryDto>>(emptyList()) }
    var loading by remember { mutableStateOf(true) }
    var error by remember { mutableStateOf<String?>(null) }
    var creating by remember { mutableStateOf(false) }
    var renaming by remember { mutableStateOf<AdminCategoryDto?>(null) }
    var open by remember { mutableStateOf<AdminCategoryDto?>(null) }
    var allModules by remember { mutableStateOf<List<com.rferic.zero27apps.data.AdminModuleDto>>(emptyList()) }

    suspend fun reload() {
        loading = true
        error = null
        runCatching { api.adminCategories() }
            .onSuccess { categories = it }
            .onFailure { error = adminMessage(it, strings) }
        loading = false
    }

    LaunchedEffect(Unit) {
        reload()
        runCatching { api.adminModules() }.onSuccess { allModules = it.modules }
    }

    AdminFrame(modifier = modifier) {
        Row(
            modifier = Modifier.fillMaxWidth().padding(start = 4.dp, end = 16.dp, top = 4.dp, bottom = 4.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            IconButton(onClick = { if (open != null) open = null else onBack() }) {
                Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = strings.back, tint = palette.foreground)
            }
            SelectableText(
                open?.name ?: strings.adminAccess,
                fontSize = 18.sp,
                fontWeight = FontWeight.SemiBold,
                modifier = Modifier.weight(1f),
            )
            TextButton(onClick = { creating = true }, modifier = Modifier.heightIn(min = 44.dp)) {
                Text(strings.adminCategoryNew)
            }
        }

        val current = open
        when {
            error != null -> SelectableText(error!!, color = palette.destructive, fontSize = 12.sp, modifier = Modifier.padding(16.dp))
            current != null -> CategoryDetail(
                api = api,
                category = current,
                modules = allModules,
                onChanged = { updated ->
                    categories = categories.map { if (it.id == updated.id) updated else it }
                    open = updated
                },
            )
            loading || categories.isEmpty() -> LoadingState(loading = loading, empty = strings.adminCategoryEmpty)
            else -> LazyColumn(
                modifier = Modifier.fillMaxSize().padding(horizontal = 16.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
                contentPadding = PaddingValues(bottom = 24.dp),
            ) {
                items(categories, key = { it.id }) { category ->
                    CategoryRow(
                        category = category,
                        onOpen = { open = category },
                        onRename = { renaming = category },
                        onDelete = {
                            scope.launch {
                                runCatching { api.adminDeleteCategory(category.id) }
                                    .onFailure { error = adminMessage(it, strings) }
                                reload()
                            }
                        },
                    )
                }
            }
        }
    }

    if (creating) {
        CategoryDialog(
            initialName = "",
            title = strings.adminCategoryNew,
            onDismiss = { creating = false },
            onSave = { name ->
                scope.launch {
                    runCatching { api.adminCreateCategory(name, Categories.slug(name)) }
                        .onFailure { error = adminMessage(it, strings) }
                    creating = false
                    reload()
                }
            },
        )
    }

    val rename = renaming
    if (rename != null) {
        CategoryDialog(
            initialName = rename.name,
            title = rename.name,
            onDismiss = { renaming = null },
            onSave = { name ->
                scope.launch {
                    runCatching { api.adminRenameCategory(rename.id, name) }
                        .onFailure { error = adminMessage(it, strings) }
                    renaming = null
                    reload()
                }
            },
        )
    }
}

@Composable
private fun CategoryRow(
    category: AdminCategoryDto,
    onOpen: () -> Unit,
    onRename: () -> Unit,
    onDelete: () -> Unit,
) {
    val palette = LocalPalette.current
    val strings = LocalStrings.current
    var confirmingDelete by remember { mutableStateOf(false) }

    Column(
        Modifier
            .fillMaxWidth()
            .clickable(onClick = onOpen)
            .background(palette.surface, RoundedCornerShape(16.dp))
            .border(1.dp, palette.border, RoundedCornerShape(16.dp))
            .padding(14.dp),
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Text(category.name, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
                Text("${category.slug} · ${category.memberCount}", fontSize = 11.sp, color = palette.mutedForeground)
            }
            TextButton(onClick = onRename) { Text(strings.save) }
            TextButton(onClick = { confirmingDelete = true }) {
                Text(strings.todoDelete, color = palette.destructive)
            }
        }
        if (category.modules.isNotEmpty()) {
            Text(category.modules.joinToString(", ") { it.name }, fontSize = 11.sp, color = palette.mutedForeground)
        }
    }

    if (confirmingDelete) {
        AppAlertDialog(
            onDismissRequest = { confirmingDelete = false },
            title = { SelectableText(strings.todoDelete) },
            text = { SelectableText(category.name) },
            confirmButton = {
                DialogConfirmButton(
                    label = strings.todoDelete,
                    onClick = { confirmingDelete = false; onDelete() },
                    destructive = true,
                )
            },
            dismissButton = { DialogDismissButton(strings.cancel, onClick = { confirmingDelete = false }) },
        )
    }
}

/**
 * A category's members and modules. The list endpoint carries counts only, so
 * the detail is re-read on open and after every membership change: what the
 * screen shows is what the server has.
 */
@Composable
private fun CategoryDetail(
    api: ApiClient,
    category: AdminCategoryDto,
    modules: List<com.rferic.zero27apps.data.AdminModuleDto>,
    onChanged: (AdminCategoryDto) -> Unit,
) {
    val palette = LocalPalette.current
    val strings = LocalStrings.current
    val scope = rememberCoroutineScope()
    var busy by remember { mutableStateOf(false) }
    var failure by remember { mutableStateOf<String?>(null) }
    var members by remember(category.id) { mutableStateOf(category.members) }
    var search by rememberSaveable(category.id) { mutableStateOf("") }
    var people by remember { mutableStateOf<List<com.rferic.zero27apps.data.AdminUserDto>>(emptyList()) }
    var searching by remember { mutableStateOf(false) }

    suspend fun reload() {
        runCatching { api.adminCategory(category.id) }
            .onSuccess {
                members = it.members
                onChanged(it)
            }
            .onFailure { failure = adminMessage(it, strings) }
    }

    LaunchedEffect(category.id) { reload() }

    LaunchedEffect(search) {
        if (!Categories.canSearch(search)) {
            people = emptyList()
            return@LaunchedEffect
        }
        searching = true
        // Typing must not fire a request per keystroke.
        kotlinx.coroutines.delay(300)
        runCatching { api.adminUsers(com.rferic.zero27apps.data.AdminUsersQuery(q = search.trim())) }
            .onSuccess { people = Categories.addable(it.users, members) }
            .onFailure { failure = adminMessage(it, strings) }
        searching = false
    }

    val granted = category.modules.map { it.key }.toSet()
    val active = modules.filter { Modules.isActive(it.state) }

    Column(
        Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(horizontal = 16.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        if (failure != null) SelectableText(failure!!, color = palette.destructive, fontSize = 12.sp)

        SelectableText(strings.adminCategoryMembers, fontSize = 11.sp, fontWeight = FontWeight.SemiBold)
        if (members.isEmpty()) {
            SelectableText(strings.adminCategoryMemberEmpty, fontSize = 12.sp, color = palette.mutedForeground)
        } else {
            for (member in members) {
                Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        SelectableText(member.displayName, fontSize = 13.sp)
                        SelectableText(adminRoleLabel(member.role, strings), fontSize = 10.sp, color = palette.mutedForeground)
                    }
                    TextButton(
                        enabled = !busy,
                        onClick = {
                            busy = true
                            scope.launch {
                                runCatching { api.adminRemoveCategoryMember(category.id, member.id) }
                                    .onFailure { failure = adminMessage(it, strings) }
                                busy = false
                                search = ""
                                reload()
                            }
                        },
                    ) { Text(strings.todoRemove, color = palette.destructive) }
                }
            }
        }

        OutlinedTextField(
            value = search,
            onValueChange = { search = it },
            singleLine = true,
            placeholder = { Text(strings.adminSearchPeople) },
            modifier = Modifier.fillMaxWidth(),
        )
        val candidates = Categories.addable(people, members)
        if (Categories.canSearch(search) && !searching) {
            if (candidates.isEmpty()) {
                SelectableText(strings.adminPeopleEmpty, fontSize = 11.sp, color = palette.mutedForeground)
            } else {
                for (person in candidates) {
                    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                        SelectableText(person.displayName, fontSize = 13.sp, modifier = Modifier.weight(1f))
                        AdminChip(strings.add, selected = false) {
                            scope.launch {
                                busy = true
                                runCatching { api.adminAddCategoryMember(category.id, person.id) }
                                    .onFailure { failure = adminMessage(it, strings) }
                                busy = false
                                search = ""
                                reload()
                            }
                        }
                    }
                }
            }
        }

        SelectableText(strings.adminModulesAccess, fontSize = 11.sp, fontWeight = FontWeight.SemiBold)
        for (module in active) {
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    SelectableText(module.name, fontSize = 13.sp)
                    if (!module.delegable) {
                        SelectableText(
                            strings.adminNotDelegable,
                            fontSize = 10.sp,
                            color = palette.mutedForeground,
                        )
                    }
                }
                androidx.compose.material3.Switch(
                    checked = module.key in granted,
                    enabled = !busy && module.delegable,
                    onCheckedChange = { on ->
                        if (!busy && module.delegable) {
                            busy = true
                            scope.launch {
                                runCatching { api.adminCategoryModule(category.id, module.key, on) }
                                    .onFailure { failure = adminMessage(it, strings) }
                                busy = false
                                reload()
                            }
                        }
                    },
                )
            }
        }
        if (active.isEmpty()) {
            SelectableText("—", fontSize = 12.sp, color = palette.mutedForeground)
        }
    }
}

@Composable
private fun CategoryDialog(
    initialName: String,
    title: String,
    onDismiss: () -> Unit,
    onSave: (String) -> Unit,
) {
    val strings = LocalStrings.current
    var name by rememberSaveable { mutableStateOf(initialName) }
    AppAlertDialog(
        onDismissRequest = onDismiss,
        title = { SelectableText(title) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedTextField(
                    value = name,
                    onValueChange = { name = it },
                    singleLine = true,
                    keyboardOptions = WordsKeyboardOptions,
                    label = { Text(strings.adminCategoryName) },
                )
                if (initialName.isEmpty() && name.isNotBlank()) {
                    SelectableText(
                        "${strings.adminCategorySlug}: ${Categories.slug(name)}",
                        fontSize = 11.sp,
                        color = LocalPalette.current.mutedForeground,
                    )
                }
            }
        },
        confirmButton = {
            DialogConfirmButton(
                label = strings.save,
                enabled = Categories.canCreate(name),
                onClick = { onSave(name.trim()) },
            )
        },
        dismissButton = { DialogDismissButton(strings.cancel, onClick = onDismiss) },
    )
}
