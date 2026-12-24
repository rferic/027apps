package com.rferic.zero27apps.ui.screens

import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Search
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil.imageLoader
import coil.request.ImageRequest
import com.rferic.zero27apps.data.AppActionDto
import com.rferic.zero27apps.data.ModuleDto
import com.rferic.zero27apps.data.WidgetDto
import com.rferic.zero27apps.ui.components.BottomActionDock
import com.rferic.zero27apps.ui.components.GridIcon
import com.rferic.zero27apps.ui.components.ModuleActionsSheet
import com.rferic.zero27apps.ui.components.ModuleLogo
import com.rferic.zero27apps.ui.components.primaryDockAction
import com.rferic.zero27apps.ui.i18n.LocalStrings
import com.rferic.zero27apps.ui.i18n.Strings
import com.rferic.zero27apps.ui.privacy.LocalPrivacyMasked
import com.rferic.zero27apps.ui.theme.LocalIsDark
import com.rferic.zero27apps.ui.theme.LocalPalette
import com.rferic.zero27apps.ui.theme.moduleAccentFor

/** From eight active modules the list compacts and search + news filter appear. */
internal const val MODULES_COMPACT_THRESHOLD = 8

/**
 * Módulos: the approved live list (direction B). One column in the panel's
 * order, each module with its own icon and colour, its live status from the
 * dashboard widgets and a row that opens the module. From eight active modules
 * the rows compact (40 dp tile, 62 dp minimum), search sticks to the top and
 * the «With news» chip filters by counter or urgent hint; the dock «Add» stays
 * above the tab bar and opens the active modules' actions. Filtering never
 * reorders the list or trims the sheet's actions.
 */
@OptIn(ExperimentalFoundationApi::class)
@Composable
fun ModulesScreen(
    modules: List<ModuleDto>,
    onOpen: (String) -> Unit,
    iconUrl: (String) -> String? = { null },
    headers: Map<String, String> = emptyMap(),
    widgets: List<WidgetDto> = emptyList(),
    onAction: (AppActionDto) -> Unit = {},
    locale: String = "en",
) {
    val palette = LocalPalette.current
    val strings = LocalStrings.current
    val context = LocalContext.current
    val dark = LocalIsDark.current
    val masked = LocalPrivacyMasked.current
    var query by rememberSaveable { mutableStateOf("") }
    var onlyNews by rememberSaveable { mutableStateOf(false) }
    var showActions by rememberSaveable { mutableStateOf(false) }

    // Warm the image cache as soon as the list exists: the icons then appear
    // without a blank beat when the tab opens.
    LaunchedEffect(modules.size, headers) {
        val loader = context.imageLoader
        modules.forEach { module ->
            iconUrl(module.key)?.let { url ->
                loader.enqueue(
                    ImageRequest.Builder(context)
                        .data(url)
                        .apply { headers.forEach { (name, value) -> addHeader(name, value) } }
                        .build(),
                )
            }
        }
    }

    val compact = modules.size >= MODULES_COMPACT_THRESHOLD
    LaunchedEffect(compact) {
        if (!compact) {
            query = ""
            onlyNews = false
        }
    }
    val rows = remember(modules, widgets, strings, locale, masked) {
        modules.map { module -> module to moduleStatus(module, widgets, strings, locale, masked) }
    }
    val actions = remember(modules) { modules.flatMap { it.appActions }.distinctBy { it.key } }
    val newsCount = rows.count { it.second.news }
    val shown = if (!compact) {
        rows
    } else {
        rows.filter { (module, status) -> moduleRowMatches(module, status, query, onlyNews) }
    }
    val filtering = query.isNotBlank() || onlyNews
    val resultText = if (compact && filtering) {
        strings.modulesResultCount
            .replace("{count}", shown.size.toString())
            .replace("{total}", rows.size.toString())
    } else {
        ""
    }

    Box(modifier = Modifier.fillMaxSize()) {
        Column(modifier = Modifier.fillMaxSize()) {
            LazyColumn(
                modifier = Modifier
                    .weight(1f)
                    .fillMaxWidth()
                    .testTag("modules-list"),
                contentPadding = PaddingValues(top = 18.dp, bottom = 18.dp),
            ) {
                item(key = "header") {
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 20.dp)
                            .padding(bottom = 14.dp),
                    ) {
                        Text(
                            strings.modules,
                            fontSize = 26.sp,
                            lineHeight = 30.sp,
                            fontWeight = FontWeight.ExtraBold,
                            letterSpacing = (-0.6).sp,
                            color = palette.foreground,
                        )
                        Spacer(Modifier.height(4.dp))
                        Text(
                            activeModulesLabel(modules.size, strings),
                            fontSize = 13.sp,
                            lineHeight = 18.sp,
                            fontWeight = FontWeight.Medium,
                            color = palette.mutedForeground,
                        )
                    }
                }
                if (modules.isEmpty()) {
                    item(key = "empty") {
                        ModulesEmpty(strings)
                    }
                } else {
                    if (compact) {
                        stickyHeader(key = "tools") {
                            ModulesTools(
                                query = query,
                                onQuery = { query = it },
                                onlyNews = onlyNews,
                                onToggleNews = { onlyNews = !onlyNews },
                                newsCount = newsCount,
                                resultText = resultText,
                                strings = strings,
                                onClearSearch = { query = "" },
                            )
                        }
                    }
                    if (shown.isNotEmpty()) {
                        items(shown, key = { it.first.key }) { (module, status) ->
                            ModuleRow(
                                module = module,
                                status = status,
                                compact = compact,
                                iconUrl = iconUrl(module.key),
                                headers = headers,
                                dark = dark,
                                onClick = { onOpen(module.key) },
                                modifier = Modifier
                                    .padding(horizontal = 20.dp)
                                    .padding(bottom = if (compact) 8.dp else 10.dp),
                            )
                        }
                    } else if (compact) {
                        item(key = "no-results") {
                            ModulesNoResults(
                                strings = strings,
                                onClear = {
                                    query = ""
                                    onlyNews = false
                                },
                            )
                        }
                    }
                }
            }
            if (modules.isNotEmpty() && actions.isNotEmpty()) {
                BottomActionDock(
                    navigationBarsPadding = false,
                    actions = listOf(
                        primaryDockAction(
                            label = strings.add,
                            onClick = { showActions = true },
                            icon = Icons.Filled.Add,
                            testTag = "modules-add",
                        ),
                    ),
                )
            }
        }
    }

    if (showActions) {
        ModuleActionsSheet(
            actions = actions,
            onDismiss = { showActions = false },
            onAction = { action ->
                showActions = false
                onAction(action)
            },
        )
    }
}

@Composable
private fun ModuleRow(
    module: ModuleDto,
    status: ModuleStatus,
    compact: Boolean,
    iconUrl: String?,
    headers: Map<String, String>,
    dark: Boolean,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val palette = LocalPalette.current
    val accent = moduleAccentFor(module.branding.color, dark)
    val shape = RoundedCornerShape(if (compact) 16.dp else 18.dp)
    Row(
        modifier = modifier
            .fillMaxWidth()
            .heightIn(min = if (compact) 62.dp else 76.dp)
            .clip(shape)
            .background(palette.surface)
            .border(1.dp, palette.border, shape)
            .clickable(onClick = onClick)
            .padding(
                start = if (compact) 12.dp else 14.dp,
                end = if (compact) 10.dp else 12.dp,
                top = if (compact) 9.dp else 12.dp,
                bottom = if (compact) 9.dp else 12.dp,
            )
            .testTag("module-row-${module.key}"),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(if (compact) 10.dp else 12.dp),
    ) {
        ModuleLogo(
            url = iconUrl,
            headers = headers,
            size = if (compact) 40.dp else 46.dp,
            fallback = moduleFallbackGlyph(module),
            accent = accent,
        )
        Column(modifier = Modifier.weight(1f)) {
            Text(
                module.name,
                fontSize = if (compact) 14.5.sp else 15.5.sp,
                lineHeight = if (compact) 18.sp else 20.sp,
                fontWeight = FontWeight.Bold,
                letterSpacing = (-0.15).sp,
                color = palette.foreground,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
            if (status.text != null) {
                Spacer(Modifier.height(if (compact) 1.dp else 2.dp))
                Text(
                    status.text,
                    fontSize = if (compact) 12.sp else 12.5.sp,
                    lineHeight = if (compact) 16.sp else 17.sp,
                    fontWeight = if (status.urgent) FontWeight.SemiBold else FontWeight.Normal,
                    color = if (status.urgent) palette.warning else palette.mutedForeground,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                )
            }
        }
        if (status.badge != null) {
            val badgeShape = RoundedCornerShape(999.dp)
            Box(
                modifier = Modifier
                    .heightIn(min = if (compact) 22.dp else 24.dp)
                    .defaultMinSize(minWidth = if (compact) 22.dp else 24.dp)
                    .clip(badgeShape)
                    .background(accent.copy(alpha = 0.16f))
                    .border(1.dp, accent.copy(alpha = 0.34f), badgeShape)
                    .padding(horizontal = if (compact) 6.dp else 7.dp)
                    .clearAndSetSemantics {},
                contentAlignment = Alignment.Center,
            ) {
                Text(
                    status.badge,
                    fontSize = if (compact) 11.sp else 11.5.sp,
                    lineHeight = 14.sp,
                    fontWeight = FontWeight.ExtraBold,
                    color = palette.foreground,
                )
            }
        }
        Icon(
            Icons.AutoMirrored.Filled.KeyboardArrowRight,
            contentDescription = null,
            tint = palette.mutedForeground,
            modifier = Modifier.size(20.dp),
        )
    }
}

@Composable
private fun ModulesTools(
    query: String,
    onQuery: (String) -> Unit,
    onlyNews: Boolean,
    onToggleNews: () -> Unit,
    newsCount: Int,
    resultText: String,
    strings: Strings,
    onClearSearch: () -> Unit,
) {
    val palette = LocalPalette.current
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .background(palette.background)
            .padding(horizontal = 20.dp)
            .padding(top = 8.dp, bottom = 10.dp)
            .testTag("modules-tools"),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        BasicTextField(
            value = query,
            onValueChange = onQuery,
            singleLine = true,
            textStyle = TextStyle(
                fontSize = 16.sp,
                lineHeight = 20.sp,
                color = palette.foreground,
            ),
            cursorBrush = SolidColor(palette.accent),
            keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
            modifier = Modifier
                .fillMaxWidth()
                .heightIn(min = 44.dp)
                .testTag("modules-search"),
            decorationBox = { inner ->
                val fieldShape = RoundedCornerShape(14.dp)
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(min = 44.dp)
                        .clip(fieldShape)
                        .background(palette.surface)
                        .border(1.dp, palette.border, fieldShape)
                        .padding(start = 12.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Icon(
                        Icons.Filled.Search,
                        contentDescription = null,
                        tint = palette.mutedForeground,
                        modifier = Modifier.size(18.dp),
                    )
                    Spacer(Modifier.width(8.dp))
                    Box(modifier = Modifier.weight(1f)) {
                        if (query.isEmpty()) {
                            Text(
                                strings.modulesSearchPlaceholder,
                                fontSize = 14.sp,
                                lineHeight = 18.sp,
                                color = palette.mutedForeground,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                        }
                        inner()
                    }
                    if (query.isNotEmpty()) {
                        Box(
                            modifier = Modifier
                                .size(44.dp)
                                .clip(RoundedCornerShape(12.dp))
                                .clickable(onClick = onClearSearch)
                                .semantics {
                                    role = Role.Button
                                    contentDescription = strings.modulesClearSearch
                                }
                                .testTag("modules-search-clear"),
                            contentAlignment = Alignment.Center,
                        ) {
                            Icon(
                                Icons.Filled.Close,
                                contentDescription = null,
                                tint = palette.mutedForeground,
                                modifier = Modifier.size(18.dp),
                            )
                        }
                    }
                }
            },
        )
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .heightIn(min = 44.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            if (newsCount > 0) {
                val chipShape = RoundedCornerShape(999.dp)
                val pressedContent = palette.background
                val content = if (onlyNews) pressedContent else palette.foreground
                Row(
                    modifier = Modifier
                        .heightIn(min = 44.dp)
                        .clip(chipShape)
                        .background(if (onlyNews) palette.foreground else palette.surface)
                        .border(
                            1.dp,
                            if (onlyNews) palette.foreground else palette.border,
                            chipShape,
                        )
                        .toggleable(
                            value = onlyNews,
                            role = Role.Button,
                            onValueChange = { onToggleNews() },
                        )
                        .padding(horizontal = 12.dp)
                        .testTag("modules-news-filter"),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(5.dp),
                ) {
                    Text(
                        strings.modulesWithNews,
                        fontSize = 12.5.sp,
                        lineHeight = 16.sp,
                        fontWeight = FontWeight.Bold,
                        color = content,
                    )
                    Text(
                        "($newsCount)",
                        fontSize = 12.5.sp,
                        lineHeight = 16.sp,
                        fontWeight = FontWeight.ExtraBold,
                        color = if (onlyNews) content.copy(alpha = 0.8f) else palette.mutedForeground,
                    )
                }
            }
            Spacer(Modifier.weight(1f))
            if (resultText.isNotEmpty()) {
                Text(
                    resultText,
                    fontSize = 12.sp,
                    lineHeight = 16.sp,
                    color = palette.mutedForeground,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier
                        .semantics { liveRegion = LiveRegionMode.Polite }
                        .testTag("modules-result-count"),
                )
            }
        }
    }
}

@Composable
private fun ModulesEmpty(strings: Strings, modifier: Modifier = Modifier) {
    val palette = LocalPalette.current
    val shape = RoundedCornerShape(20.dp)
    Column(
        modifier = modifier
            .fillMaxWidth()
            .padding(horizontal = 20.dp)
            .padding(top = 30.dp, bottom = 18.dp)
            .testTag("modules-empty"),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Box(
            modifier = Modifier
                .size(64.dp)
                .background(palette.surface, shape)
                .border(1.dp, palette.border, shape),
            contentAlignment = Alignment.Center,
        ) {
            GridIcon(tint = palette.accent, modifier = Modifier.size(30.dp))
        }
        Spacer(Modifier.height(12.dp))
        Text(
            strings.modulesEmptyTitle,
            fontSize = 17.sp,
            lineHeight = 22.sp,
            fontWeight = FontWeight.ExtraBold,
            color = palette.foreground,
            textAlign = TextAlign.Center,
        )
        Spacer(Modifier.height(8.dp))
        Text(
            strings.modulesEmptyBody,
            fontSize = 13.5.sp,
            lineHeight = 20.sp,
            color = palette.mutedForeground,
            textAlign = TextAlign.Center,
            modifier = Modifier.widthIn(max = 260.dp),
        )
        Spacer(Modifier.height(14.dp))
        HorizontalDivider(
            thickness = 1.dp,
            color = palette.border,
            modifier = Modifier.widthIn(max = 280.dp),
        )
        Spacer(Modifier.height(10.dp))
        Text(
            strings.modulesEmptyNote,
            fontSize = 12.sp,
            lineHeight = 17.sp,
            color = palette.mutedForeground,
            textAlign = TextAlign.Center,
            modifier = Modifier.widthIn(max = 280.dp),
        )
    }
}

@Composable
private fun ModulesNoResults(strings: Strings, onClear: () -> Unit) {
    val palette = LocalPalette.current
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 20.dp)
            .padding(top = 26.dp, bottom = 14.dp)
            .testTag("modules-no-results"),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Text(
            strings.modulesNoResults,
            fontSize = 16.sp,
            lineHeight = 21.sp,
            fontWeight = FontWeight.Bold,
            color = palette.foreground,
            textAlign = TextAlign.Center,
        )
        Spacer(Modifier.height(8.dp))
        Text(
            strings.modulesNoResultsBody,
            fontSize = 13.sp,
            lineHeight = 19.sp,
            color = palette.mutedForeground,
            textAlign = TextAlign.Center,
            modifier = Modifier.widthIn(max = 260.dp),
        )
        Spacer(Modifier.height(12.dp))
        Button(
            onClick = onClear,
            shape = RoundedCornerShape(14.dp),
            colors = ButtonDefaults.buttonColors(
                containerColor = palette.accent,
                contentColor = palette.accentForeground,
            ),
            contentPadding = PaddingValues(horizontal = 18.dp, vertical = 0.dp),
            modifier = Modifier
                .heightIn(min = 44.dp)
                .testTag("modules-clear-filters"),
        ) {
            Text(strings.modulesClearFilters, fontSize = 14.sp, fontWeight = FontWeight.Bold)
        }
    }
}
