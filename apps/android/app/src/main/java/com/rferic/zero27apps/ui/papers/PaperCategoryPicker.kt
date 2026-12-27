package com.rferic.zero27apps.ui.papers

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Search
import androidx.compose.material3.Icon
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.rferic.zero27apps.ui.components.AppSheet
import com.rferic.zero27apps.ui.i18n.LocalStrings
import com.rferic.zero27apps.ui.screens.DocumentCategoryOption
import com.rferic.zero27apps.ui.screens.DocumentGroupOption
import com.rferic.zero27apps.ui.screens.searchPaperCategories
import com.rferic.zero27apps.ui.theme.LocalPalette

/**
 * Searchable category picker for the Papers form and list filter: a bottom
 * sheet with a search field that filters the catalogue by category and group
 * label (accents and case ignored), showing each matching group and its
 * categories with colour and icon. Tapping a category selects it and closes the
 * sheet. With [showAllOption] the sheet starts with an "all categories" row at
 * the very top that clears the filter through [onSelectAll].
 */
@Composable
internal fun PaperCategoryPickerSheet(
    categories: List<DocumentCategoryOption>,
    groups: List<DocumentGroupOption>,
    selectedKey: String,
    onSelect: (String) -> Unit,
    onDismiss: () -> Unit,
    showAllOption: Boolean = false,
    onSelectAll: (() -> Unit)? = null,
) {
    val strings = LocalStrings.current
    val palette = LocalPalette.current
    var query by remember { mutableStateOf("") }
    val results = remember(query, categories, groups) {
        searchPaperCategories(query, categories, groups)
    }
    AppSheet(
        onDismissRequest = onDismiss,
        title = strings.paperSelectCategory,
    ) {
        if (showAllOption) {
            val allSelected = selectedKey.isEmpty()
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(min = 48.dp)
                    .background(
                        if (allSelected) palette.accent.copy(alpha = 0.10f) else Color.Transparent,
                        RoundedCornerShape(12.dp),
                    )
                    .clickable { onSelectAll?.invoke() }
                    .testTag("paper-category-all")
                    .padding(horizontal = 6.dp, vertical = 4.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Text(
                    strings.documentAllCategories,
                    fontSize = 14.sp,
                    fontWeight = if (allSelected) FontWeight.SemiBold else FontWeight.Normal,
                    color = palette.foreground,
                    modifier = Modifier.weight(1f),
                )
                if (allSelected) {
                    Icon(
                        Icons.Filled.Check,
                        contentDescription = null,
                        tint = palette.accent,
                    )
                }
            }
        }
        OutlinedTextField(
            value = query,
            onValueChange = { query = it },
            placeholder = { Text(strings.paperCategorySearchHint) },
            leadingIcon = {
                Icon(
                    Icons.Filled.Search,
                    contentDescription = null,
                    tint = palette.mutedForeground,
                )
            },
            singleLine = true,
            modifier = Modifier
                .fillMaxWidth()
                .testTag("paper-category-search"),
        )
        if (results.isEmpty()) {
            Text(
                strings.paperCategoryNoResults,
                fontSize = 13.sp,
                color = palette.mutedForeground,
            )
        }
        results.forEach { entry ->
            PaperCategoryChip(
                label = entry.group.label,
                color = entry.group.color,
                icon = entry.group.icon,
                group = true,
            )
            entry.categories.forEach { category ->
                val selected = category.key == selectedKey
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(min = 48.dp)
                        .background(
                            if (selected) palette.accent.copy(alpha = 0.10f) else Color.Transparent,
                            RoundedCornerShape(12.dp),
                        )
                        .clickable { onSelect(category.key) }
                        .testTag("paper-category-${category.key}")
                        .padding(horizontal = 6.dp, vertical = 4.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    PaperCategoryChip(
                        label = category.label,
                        color = category.color,
                        icon = category.icon,
                        modifier = Modifier.weight(1f),
                    )
                    if (selected) {
                        Icon(
                            Icons.Filled.Check,
                            contentDescription = null,
                            tint = palette.accent,
                        )
                    }
                }
            }
        }
    }
}
