package com.rferic.zero27apps.ui.admin

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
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
import com.rferic.zero27apps.ui.components.LoadingState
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

    suspend fun reload() {
        loading = true
        error = null
        runCatching { api.adminCategories() }
            .onSuccess { categories = it }
            .onFailure { error = adminMessage(it, strings) }
        loading = false
    }

    LaunchedEffect(Unit) { reload() }

    Column(modifier = modifier.fillMaxSize()) {
        Row(
            modifier = Modifier.fillMaxWidth().padding(start = 4.dp, end = 16.dp, top = 4.dp, bottom = 4.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            IconButton(onClick = onBack) {
                Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = strings.back, tint = palette.foreground)
            }
            Text(strings.adminAccess, fontSize = 18.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.weight(1f))
            TextButton(onClick = { creating = true }) { Text(strings.adminCategoryNew) }
        }

        when {
            error != null -> Text(error!!, color = palette.destructive, fontSize = 12.sp, modifier = Modifier.padding(16.dp))
            loading || categories.isEmpty() -> LoadingState(loading = loading, empty = strings.adminCategoryEmpty)
            else -> LazyColumn(
                modifier = Modifier.fillMaxSize().padding(horizontal = 16.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
                contentPadding = PaddingValues(bottom = 24.dp),
            ) {
                items(categories, key = { it.id }) { category ->
                    CategoryRow(
                        category = category,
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
    onRename: () -> Unit,
    onDelete: () -> Unit,
) {
    val palette = LocalPalette.current
    val strings = LocalStrings.current
    var confirmingDelete by remember { mutableStateOf(false) }

    Column(
        Modifier
            .fillMaxWidth()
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
            title = { Text(strings.todoDelete) },
            text = { Text(category.name) },
            confirmButton = {
                TextButton(onClick = { confirmingDelete = false; onDelete() }) {
                    Text(strings.todoDelete)
                }
            },
            dismissButton = { TextButton(onClick = { confirmingDelete = false }) { Text(strings.cancel) } },
        )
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
        title = { Text(title) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedTextField(
                    value = name,
                    onValueChange = { name = it },
                    singleLine = true,
                    label = { Text(strings.adminCategoryName) },
                )
                if (initialName.isEmpty() && name.isNotBlank()) {
                    Text(
                        "${strings.adminCategorySlug}: ${Categories.slug(name)}",
                        fontSize = 11.sp,
                        color = LocalPalette.current.mutedForeground,
                    )
                }
            }
        },
        confirmButton = {
            TextButton(enabled = Categories.canCreate(name), onClick = { onSave(name.trim()) }) {
                Text(strings.save)
            }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text(strings.cancel) } },
    )
}
