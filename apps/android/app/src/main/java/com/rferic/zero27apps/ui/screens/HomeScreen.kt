package com.rferic.zero27apps.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Notifications
import androidx.compose.material3.Button
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.setValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.getValue
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.runtime.remember
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.rferic.zero27apps.data.DocumentDto
import com.rferic.zero27apps.data.ModuleDto
import com.rferic.zero27apps.data.WidgetDto
import com.rferic.zero27apps.data.UserDto
import com.rferic.zero27apps.ui.UpdateState
import androidx.compose.material3.Surface
import com.rferic.zero27apps.ui.components.DockActionButton
import com.rferic.zero27apps.ui.components.ModuleLogo
import com.rferic.zero27apps.ui.components.primaryDockAction
import com.rferic.zero27apps.ui.i18n.LocalStrings
import kotlinx.serialization.json.JsonArray
import com.rferic.zero27apps.ui.i18n.Strings
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.longOrNull
import com.rferic.zero27apps.ui.theme.LocalIsDark
import com.rferic.zero27apps.ui.theme.LocalPalette
import com.rferic.zero27apps.ui.theme.moduleAccentFor

/**
 * Inicio: who you are and what you can open. The mockup's widget cards become
 * one card per module until the widget host lands.
 */
@Composable
fun HomeScreen(
    user: UserDto,
    modules: List<ModuleDto>,
    widgets: List<WidgetDto>,
    update: UpdateState,
    onInstallUpdate: () -> Unit,
    onOpenModule: (String) -> Unit = {},
    onAddExpense: () -> Unit = {},
    paperRenewals: List<DocumentDto> = emptyList(),
    onOpenPaper: (String) -> Unit = {},
    iconUrl: (String) -> String? = { null },
    headers: Map<String, String> = emptyMap(),
    clubCard: @Composable () -> Unit = {},
) {
    val palette = LocalPalette.current
    val strings = LocalStrings.current

    Column(
        modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(20.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Avatar(name = user.displayName)
            Spacer(Modifier.size(12.dp))
            Column {
                Text(
                    strings.hello,
                    fontSize = 13.sp,
                    color = palette.mutedForeground,
                )
                Text(
                    user.displayName,
                    fontSize = 20.sp,
                    fontWeight = FontWeight.Bold,
                    color = palette.foreground,
                )
            }
            Spacer(Modifier.weight(1f))
            com.rferic.zero27apps.ui.components.PrivacyEye()
        }

        Text(
            strings.mySpace.uppercase(),
            fontSize = 11.sp,
            letterSpacing = 1.sp,
            fontWeight = FontWeight.SemiBold,
            color = palette.mutedForeground,
        )

        UpdateBanner(update, onInstallUpdate)

        clubCard()

        when {
            // A module that contributes a widget takes the home; the modules
            // without one stay reachable from the Módulos tab.
            widgets.isNotEmpty() -> for (widget in widgets) {
                val module = moduleForWidget(widget, modules)
                val moduleKey = widget.moduleKey.ifBlank { module?.key ?: "" }
                val open = { if (moduleKey.isNotEmpty()) onOpenModule(moduleKey) }
                if (widget.moduleKey == "owe-no") {
                    OweNoHomeCard(
                        module = module,
                        iconUrl = iconUrl,
                        headers = headers,
                        onOpen = open,
                        onAddExpense = onAddExpense,
                    )
                } else if (widget.moduleKey == "finances" || widget.key == "finances.summary") {
                    FinancesHomeCard(
                        widget = widget,
                        module = module,
                        iconUrl = iconUrl,
                        headers = headers,
                        onOpen = open,
                        locale = user.locale,
                    )
                } else if (widget.moduleKey == "papers" || widget.key.startsWith("papers")) {
                    PapersHomeCard(
                        widget = widget,
                        documents = paperRenewals,
                        module = module,
                        iconUrl = iconUrl,
                        headers = headers,
                        onOpen = open,
                        onOpenDocument = onOpenPaper,
                    )
                } else if (widget.moduleKey == "routines" || widget.key.startsWith("routines")) {
                    RoutinesHomeCard(
                        widget = widget,
                        module = module,
                        iconUrl = iconUrl,
                        headers = headers,
                        onOpen = open,
                    )
                } else {
                    WidgetCard(widget, module, iconUrl, headers, onOpen = open)
                }
            }
            modules.isEmpty() -> Text(strings.noModulesHome, color = palette.mutedForeground, fontSize = 13.sp)
            else -> for (module in modules) {
                ModuleCard(
                    module = module,
                    iconUrl = iconUrl,
                    headers = headers,
                    onClick = { onOpenModule(module.key) },
                )
            }
        }
    }
}

@Composable
private fun Avatar(name: String) {
    val palette = LocalPalette.current
    Box(
        modifier = Modifier
            .size(44.dp)
            .background(palette.accent, CircleShape),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            com.rferic.zero27apps.ui.components.avatarInitials(name),
            color = palette.background,
            fontWeight = FontWeight.Bold,
            fontSize = 18.sp,
        )
    }
}

/** The module that owns a widget: by `module_key`, else by the widget key's prefix. */
internal fun moduleForWidget(widget: WidgetDto, modules: List<ModuleDto>): ModuleDto? {
    if (widget.moduleKey.isNotBlank()) {
        modules.firstOrNull { it.key == widget.moduleKey }?.let { return it }
    }
    return modules.firstOrNull { module ->
        widget.key == module.key ||
            widget.key.startsWith("${module.key}.") ||
            widget.key.startsWith("${module.key}-")
    }
}

/** The glyph a module shows when it has no icon: the euro OweNo is named after, else its initial. */
internal fun moduleFallbackGlyph(module: ModuleDto): String =
    if (module.key.startsWith("owe")) "€" else module.name.trim().take(1).uppercase().ifEmpty { "•" }

/** Only request an icon when the manifest declared one; otherwise keep the glyph. */
internal fun moduleIconUrlFor(module: ModuleDto, iconUrl: (String) -> String?): String? =
    if (module.branding.icon.isNullOrBlank()) null else iconUrl(module.key)

/**
 * A module's branded tile for the home cards: its real icon tinted with its
 * branding tone, or the fallback glyph in a neutral tile when the module is
 * unknown or the icon fails to load.
 */
@Composable
private fun ModuleCardTile(
    module: ModuleDto?,
    iconUrl: (String) -> String?,
    headers: Map<String, String>,
    size: Dp,
    fallback: String,
) {
    val palette = LocalPalette.current
    val dark = LocalIsDark.current
    val accent = module?.let { moduleAccentFor(it.branding.color, dark) } ?: palette.accent
    ModuleLogo(
        url = module?.let { moduleIconUrlFor(it, iconUrl) },
        headers = headers,
        size = size,
        fallback = fallback,
        accent = accent,
        tileBackground = if (module == null) palette.successSubtle else null,
    )
}

/** One module tile, as the mockup's dashboard card: icon, name, version. */
@Composable
private fun ModuleCard(
    module: ModuleDto,
    iconUrl: (String) -> String? = { null },
    headers: Map<String, String> = emptyMap(),
    onClick: () -> Unit = {},
) {
    val palette = LocalPalette.current
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clickable(onClick = onClick)
            .background(palette.surface, RoundedCornerShape(16.dp))
            .border(1.dp, palette.border, RoundedCornerShape(16.dp))
            .padding(16.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        ModuleCardTile(
            module = module,
            iconUrl = iconUrl,
            headers = headers,
            size = 40.dp,
            fallback = moduleFallbackGlyph(module),
        )
        Column(Modifier.weight(1f)) {
            Text(module.name, fontWeight = FontWeight.SemiBold, fontSize = 15.sp)
            Text("v${module.version}", color = palette.mutedForeground, fontSize = 12.sp)
        }
    }
}

/** A newer build is on the instance: download it and hand it to the installer. */
@Composable
private fun UpdateBanner(update: UpdateState, onInstall: () -> Unit) {
    val palette = LocalPalette.current
    val strings = LocalStrings.current
    if (update is UpdateState.Available) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .background(palette.successSubtle, RoundedCornerShape(16.dp))
                .padding(14.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Column(Modifier.weight(1f)) {
                Text(
                    "${strings.updateAvailable} · v${update.version}",
                    fontWeight = FontWeight.SemiBold,
                    fontSize = 13.sp,
                )
            }
            DockActionButton(primaryDockAction(strings.updateInstall, onInstall))
        }
    }
    val note = when (update) {
        UpdateState.Checking -> strings.checking
        UpdateState.UpToDate -> strings.upToDate
        UpdateState.Downloading -> strings.updateDownloading
        UpdateState.Installing -> strings.updateInstalling
        UpdateState.Failed -> strings.updateFailed
        else -> null
    }
    if (note != null) {
        Text(note, color = palette.mutedForeground, fontSize = 12.sp)
    }
}

/** The shape every widget resolves to: `{ value, label?, detail?, params }`. */
internal data class WidgetValue(
    val value: String,
    val label: String?,
    val detail: String?,
    val params: Map<String, String> = emptyMap(),
)

internal fun widgetValue(widget: WidgetDto): WidgetValue? {
    val data = widget.data as? JsonObject ?: return null
    val value: JsonPrimitive = data["value"]?.jsonPrimitive ?: return null
    if (value.isString && value.content.isBlank()) return null
    val params = (data["params"] as? JsonObject)?.mapNotNull { (key, element) ->
        val primitive = element as? JsonPrimitive ?: return@mapNotNull null
        key to primitive.content
    }?.toMap().orEmpty()
    return WidgetValue(
        value = value.content,
        label = (data["label"] as? JsonPrimitive)?.content?.takeIf { it.isNotBlank() },
        detail = (data["detail"] as? JsonPrimitive)?.content?.takeIf { it.isNotBlank() },
        params = params,
    )
}

/** Replaces `{key}` placeholders with the scalar params a module widget sent. */
internal fun substituteWidgetParams(template: String?, params: Map<String, String>): String? {
    if (template == null) return null
    var text: String = template
    for ((key, value) in params) text = text.replace("{$key}", value)
    return text
}

/** One dashboard card, rendered natively: the module never sends HTML. */
@Composable
private fun WidgetCard(
    widget: WidgetDto,
    module: ModuleDto? = null,
    iconUrl: (String) -> String? = { null },
    headers: Map<String, String> = emptyMap(),
    onOpen: () -> Unit,
) {
    val palette = LocalPalette.current
    val strings = LocalStrings.current
    val resolved = widgetValue(widget)
    val copy = widgetCopy(widget, resolved, strings)
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clickable(onClick = onOpen)
            .background(palette.surface, RoundedCornerShape(16.dp))
            .border(1.dp, palette.border, RoundedCornerShape(16.dp))
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            ModuleCardTile(
                module = module,
                iconUrl = iconUrl,
                headers = headers,
                size = 32.dp,
                fallback = module?.let(::moduleFallbackGlyph)
                    ?: copy.title.take(1).uppercase().ifEmpty { "•" },
            )
            Text(copy.title, fontWeight = FontWeight.SemiBold, fontSize = 14.sp)
            Spacer(Modifier.weight(1f))
            Text(
                strings.widgetBadge,
                fontSize = 10.sp,
                letterSpacing = 0.6.sp,
                color = palette.mutedForeground,
                modifier = Modifier
                    .background(palette.muted, RoundedCornerShape(999.dp))
                    .padding(horizontal = 8.dp, vertical = 3.dp),
            )
        }
        if (resolved != null) {
            Row(verticalAlignment = Alignment.Bottom, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(
                    resolved.value,
                    fontSize = 30.sp,
                    fontWeight = FontWeight.Bold,
                    color = palette.foreground,
                )
                if (copy.label != null) {
                    Text(
                        copy.label,
                        fontSize = 12.sp,
                        color = palette.mutedForeground,
                        modifier = Modifier.padding(bottom = 5.dp),
                    )
                }
            }
            if (copy.detail != null) {
                Text(copy.detail, fontSize = 12.sp, color = palette.mutedForeground)
            }
        } else {
            Text("—", fontSize = 24.sp, fontWeight = FontWeight.Bold, color = palette.mutedForeground)
        }
    }
}

/**
 * OweNo lives on the home with the two numbers that matter (what you owe and
 * what you are owed) and the groups that move them, from the same encrypted
 * snapshot the launcher widget uses.
 */
@Composable
private fun OweNoHomeCard(
    module: ModuleDto? = null,
    iconUrl: (String) -> String? = { null },
    headers: Map<String, String> = emptyMap(),
    onOpen: () -> Unit,
    onAddExpense: () -> Unit,
) {
    val palette = LocalPalette.current
    val strings = LocalStrings.current
    val privacyMasked = com.rferic.zero27apps.ui.privacy.LocalPrivacyMasked.current
    val context = LocalContext.current
    val accent = module?.let { moduleAccentFor(it.branding.color, LocalIsDark.current) } ?: palette.accent
    val store = remember { com.rferic.zero27apps.widget.WidgetSnapshotStore(context) }
    var snapshot by remember { mutableStateOf(store.read()) }
    LaunchedEffect(Unit) {
        val before = store.read().updatedAt
        com.rferic.zero27apps.widget.OweWidgetWorker.refreshNow(context)
        // The worker runs off the main thread and, on a cold start, makes a
        // handful of calls: wait for it to write instead of guessing a delay.
        repeat(12) {
            kotlinx.coroutines.delay(500)
            if (store.read().updatedAt != before) return@LaunchedEffect
        }
        snapshot = store.read()
    }
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clickable(onClick = onOpen)
            .background(palette.surface, RoundedCornerShape(16.dp))
            .border(1.dp, palette.border, RoundedCornerShape(16.dp))
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            ModuleCardTile(
                module = module,
                iconUrl = iconUrl,
                headers = headers,
                size = 32.dp,
                fallback = module?.let(::moduleFallbackGlyph) ?: "€",
            )
            Text("OweNo", fontWeight = FontWeight.SemiBold, fontSize = 14.sp)
            Spacer(Modifier.weight(1f))
            Row(
                modifier = Modifier
                    .background(accent.copy(alpha = 0.12f), RoundedCornerShape(10.dp))
                    .clickable(onClick = onAddExpense)
                    .padding(horizontal = 10.dp, vertical = 6.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text("+", fontSize = 13.sp, fontWeight = FontWeight.Bold, color = accent)
                Spacer(Modifier.size(6.dp))
                Text(strings.addExpenseShort, fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = accent)
            }
            Spacer(Modifier.size(8.dp))
            Text("›", fontSize = 18.sp, color = palette.mutedForeground)
        }
        if (snapshot.totals.size > 1) {
            // One line per currency: euros and pounds are never added together.
            Row(horizontalArrangement = Arrangement.spacedBy(24.dp)) {
                for (total in snapshot.totals) {
                    Column {
                        Text(total.currency, fontSize = 11.sp, color = palette.mutedForeground)
                        Text(
                            moneyText(total.netMinor, total.currency, snapshot.locale, privacyMasked),
                            fontSize = 18.sp,
                            fontWeight = FontWeight.Bold,
                            color = if (total.netMinor >= 0) accent else palette.destructive,
                        )
                    }
                }
            }
        } else {
            Row(horizontalArrangement = Arrangement.spacedBy(24.dp)) {
                Column {
                    Text(strings.owedToYouLabel, fontSize = 11.sp, color = palette.mutedForeground)
                    Text(
                        moneyText(snapshot.owedToYouMinor, snapshot.currency, snapshot.locale, privacyMasked),
                        fontSize = 18.sp,
                        fontWeight = FontWeight.Bold,
                        color = if (snapshot.owedToYouMinor > 0) accent else palette.mutedForeground,
                    )
                }
                Column {
                    Text(strings.youOweLabel, fontSize = 11.sp, color = palette.mutedForeground)
                    Text(
                        moneyText(snapshot.youOweMinor, snapshot.currency, snapshot.locale, privacyMasked),
                        fontSize = 18.sp,
                        fontWeight = FontWeight.Bold,
                        color = if (snapshot.youOweMinor > 0) palette.destructive else palette.mutedForeground,
                    )
                }
            }
        }
        if (snapshot.groups.isNotEmpty()) {
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                for (group in snapshot.groups.subList(0, minOf(3, snapshot.groups.size))) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text(group.name, modifier = Modifier.weight(1f), fontSize = 13.sp)
                        Text(
                            moneyText(group.amountMinor, snapshot.currency, snapshot.locale, privacyMasked),
                            fontSize = 12.sp,
                            fontWeight = FontWeight.SemiBold,
                            color = if (group.amountMinor < 0) palette.destructive else accent,
                        )
                    }
                }
            }
        } else {
            Text(strings.activityEmpty, fontSize = 12.sp, color = palette.mutedForeground)
        }
        val last = snapshot.lastDescription
        if (last != null) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(
                    "${strings.lastActivity}: $last",
                    modifier = Modifier.weight(1f),
                    fontSize = 12.sp,
                    color = palette.mutedForeground,
                    maxLines = 1,
                )
                Text(
                    moneyText(snapshot.lastAmountMinor, snapshot.currency, snapshot.locale, privacyMasked),
                    fontSize = 12.sp,
                    color = palette.mutedForeground,
                )
            }
        }
    }
}

/**
 * The Papers home widget (`papers.summary`): when there are documents to
 * renew it lists the next 3 (name and compact due copy); with none it keeps
 * the server summary's compact empty state and never paints an empty list.
 */
@Composable
private fun PapersHomeCard(
    widget: WidgetDto,
    documents: List<DocumentDto>,
    module: ModuleDto? = null,
    iconUrl: (String) -> String? = { null },
    headers: Map<String, String> = emptyMap(),
    onOpen: () -> Unit,
    onOpenDocument: (String) -> Unit = {},
) {
    val palette = LocalPalette.current
    val strings = LocalStrings.current
    val resolved = widgetValue(widget)
    val copy = widgetCopy(widget, resolved, strings)
    val rows = remember(documents) { paperRenewalRows(documents) }
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clickable(onClick = onOpen)
            .background(palette.surface, RoundedCornerShape(16.dp))
            .border(1.dp, palette.border, RoundedCornerShape(16.dp))
            .padding(16.dp)
            .testTag("papers-home-card"),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            ModuleCardTile(
                module = module,
                iconUrl = iconUrl,
                headers = headers,
                size = 32.dp,
                fallback = module?.let(::moduleFallbackGlyph)
                    ?: copy.title.take(1).uppercase().ifEmpty { "•" },
            )
            Text(
                if (rows.isNotEmpty()) strings.paperWidgetUpcomingRenewals else copy.title,
                modifier = Modifier.weight(1f),
                fontWeight = FontWeight.SemiBold,
                fontSize = 14.sp,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            Text(
                strings.widgetBadge,
                fontSize = 10.sp,
                letterSpacing = 0.6.sp,
                color = palette.mutedForeground,
                modifier = Modifier
                    .background(palette.muted, RoundedCornerShape(999.dp))
                    .padding(horizontal = 8.dp, vertical = 3.dp),
            )
            Text("›", fontSize = 18.sp, color = palette.mutedForeground)
        }
        if (rows.isNotEmpty()) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .testTag("papers-home-renewals"),
                verticalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                for (row in rows) {
                    val tone = when {
                        row.daysLeft <= 7 -> palette.destructive
                        row.daysLeft <= 30 -> palette.warning
                        else -> palette.mutedForeground
                    }
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .heightIn(min = 44.dp)
                            .clip(RoundedCornerShape(10.dp))
                            .clickable { onOpenDocument(row.id) }
                            .testTag("papers-home-renewal-${row.id}")
                            .padding(vertical = 6.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        Text(
                            row.name,
                            modifier = Modifier.weight(1f),
                            fontSize = 13.sp,
                            fontWeight = FontWeight.SemiBold,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                        Text(
                            paperRenewalDueLabel(row.daysLeft, strings),
                            fontSize = 12.sp,
                            fontWeight = FontWeight.Medium,
                            color = tone,
                            maxLines = 1,
                        )
                    }
                }
            }
        } else if (resolved != null) {
            // With no expiry the server sends value 0: hide the misleading zero
            // and keep only the honest empty label.
            val hideZero = resolved.value == "0" && copy.label != null
            if (hideZero) {
                Text(
                    copy.label.orEmpty(),
                    fontSize = 13.sp,
                    fontWeight = FontWeight.Medium,
                    color = palette.mutedForeground,
                )
            } else {
                Row(verticalAlignment = Alignment.Bottom, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(
                        resolved.value,
                        fontSize = 30.sp,
                        fontWeight = FontWeight.Bold,
                        color = palette.foreground,
                    )
                    if (copy.label != null) {
                        Text(
                            copy.label,
                            fontSize = 12.sp,
                            color = palette.mutedForeground,
                            modifier = Modifier.padding(bottom = 5.dp),
                        )
                    }
                }
            }
            if (copy.detail != null) {
                Text(copy.detail, fontSize = 12.sp, color = palette.mutedForeground)
            }
        } else {
            Text("—", fontSize = 24.sp, fontWeight = FontWeight.Bold, color = palette.mutedForeground)
        }
    }
}

/**
 * The Finances home widget (`finances.summary`): what the month costs and the
 * latest confirmed imports, read from the dashboard widget data the Core
 * resolves from `module_finances.widget_summary`.
 */
@Composable
private fun FinancesHomeCard(
    widget: WidgetDto,
    module: ModuleDto? = null,
    iconUrl: (String) -> String? = { null },
    headers: Map<String, String> = emptyMap(),
    onOpen: () -> Unit,
    locale: String = "en",
) {
    val palette = LocalPalette.current
    val strings = LocalStrings.current
    val privacyMasked = com.rferic.zero27apps.ui.privacy.LocalPrivacyMasked.current
    val data = widget.data as? JsonObject
    val currency = (data?.get("currency") as? JsonPrimitive)?.contentOrNull ?: "EUR"
    val monthTotal = (data?.get("month_total_minor") as? JsonPrimitive)?.longOrNull ?: 0L
    val importsThisMonth = (data?.get("imports_this_month") as? JsonPrimitive)?.contentOrNull?.toIntOrNull() ?: 0
    val recent = (data?.get("recent_imports") as? JsonArray)
        ?.mapNotNull { it as? JsonObject }
        ?.take(2)
        .orEmpty()
    val budgets = financesHomeBudgets(data)
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clickable(onClick = onOpen)
            .background(palette.surface, RoundedCornerShape(16.dp))
            .border(1.dp, palette.border, RoundedCornerShape(16.dp))
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            ModuleCardTile(
                module = module,
                iconUrl = iconUrl,
                headers = headers,
                size = 32.dp,
                fallback = module?.let(::moduleFallbackGlyph) ?: "€",
            )
            Text(strings.financesWidgetTitle, fontWeight = FontWeight.SemiBold, fontSize = 14.sp)
            Spacer(Modifier.weight(1f))
            Text(
                strings.widgetBadge,
                fontSize = 10.sp,
                letterSpacing = 0.6.sp,
                color = palette.mutedForeground,
                modifier = Modifier
                    .background(palette.muted, RoundedCornerShape(999.dp))
                    .padding(horizontal = 8.dp, vertical = 3.dp),
            )
            Text("›", fontSize = 18.sp, color = palette.mutedForeground)
        }
        Column {
            Text(strings.financesWidgetSpentMonth, fontSize = 11.sp, color = palette.mutedForeground)
            Text(
                moneyText(monthTotal, currency, locale, privacyMasked),
                fontSize = 24.sp,
                fontWeight = FontWeight.Bold,
                color = palette.foreground,
            )
        }
        Text(
            strings.financesWidgetImportsMonth.replace("{count}", importsThisMonth.toString()),
            fontSize = 12.sp,
            color = palette.mutedForeground,
        )
        if (recent.isNotEmpty()) {
            Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text(
                    strings.financesWidgetRecent.uppercase(),
                    fontSize = 10.sp,
                    letterSpacing = 0.8.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = palette.mutedForeground,
                )
                for (item in recent) {
                    val from = (item["period_start"] as? JsonPrimitive)?.contentOrNull.orEmpty()
                    val to = (item["period_end"] as? JsonPrimitive)?.contentOrNull.orEmpty()
                    val created = (item["movements_created"] as? JsonPrimitive)?.contentOrNull ?: "0"
                    val skipped = (item["movements_skipped"] as? JsonPrimitive)?.contentOrNull ?: "0"
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text(
                            strings.financesPeriod
                                .replace("{from}", formatDay(from, locale))
                                .replace("{to}", formatDay(to, locale)),
                            fontSize = 12.sp,
                            modifier = Modifier.weight(1f),
                        )
                        Text(
                            strings.financesImportSummary
                                .replace("{created}", created)
                                .replace("{skipped}", skipped),
                            fontSize = 11.sp,
                            color = palette.mutedForeground,
                        )
                    }
                }
            }
        }
        if (budgets.isNotEmpty()) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .testTag("finances-home-budgets"),
                verticalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                Text(
                    strings.financesBudgetsTitle.uppercase(),
                    fontSize = 10.sp,
                    letterSpacing = 0.8.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = palette.mutedForeground,
                )
                for (budget in budgets) {
                    val tone = when (budget.status) {
                        "exceeded" -> palette.destructive
                        "warning" -> palette.warning
                        else -> palette.success
                    }
                    val label = financesBudgetGroupKeyLabel(budget.groupKey, strings)
                    val spent = moneyText(budget.spentMinor, currency, locale, privacyMasked)
                    val amount = moneyText(budget.amountMinor, currency, locale, privacyMasked)
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .testTag("finances-home-budget-${budget.groupKey}"),
                        verticalArrangement = Arrangement.spacedBy(3.dp),
                    ) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Text(
                                label,
                                fontSize = 11.5.sp,
                                modifier = Modifier.weight(1f),
                                maxLines = 1,
                            )
                            Text(
                                "${budget.percent}% · $spent / $amount",
                                fontSize = 11.sp,
                                fontWeight = FontWeight.SemiBold,
                                color = tone,
                            )
                        }
                        Box(
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(6.dp)
                                .background(palette.muted, RoundedCornerShape(999.dp)),
                        ) {
                            Box(
                                modifier = Modifier
                                    .fillMaxWidth(financesBudgetBarFraction(budget.percent))
                                    .height(6.dp)
                                    .background(tone, RoundedCornerShape(999.dp)),
                            )
                        }
                    }
                }
            }
        }
    }
}

private fun moneyText(
    amountMinor: Long,
    currency: String,
    locale: String = "en",
    masked: Boolean = false,
): String = if (masked) {
    "••• ${com.rferic.zero27apps.ui.privacy.currencySymbol(currency)}"
} else runCatching {
        java.text.NumberFormat.getCurrencyInstance(java.util.Locale.forLanguageTag(locale)).apply {
            this.currency = java.util.Currency.getInstance(currency)
        }.format(amountMinor / 100.0)
    }.getOrDefault("${amountMinor / 100.0} $currency")

/** The server sends widget text in English: our own modules get a local copy. */

/**
 * The Routines home widget (`routines.next_app` / `routines.today_app`):
 * next routine (minutes away + title) and pending takes today. Both open the
 * module and translate the server's English keys with the app strings.
 */
@Composable
private fun RoutinesHomeCard(
    widget: WidgetDto,
    module: ModuleDto? = null,
    iconUrl: (String) -> String? = { null },
    headers: Map<String, String> = emptyMap(),
    onOpen: () -> Unit,
) {
    val palette = LocalPalette.current
    val strings = LocalStrings.current
    val resolved = widgetValue(widget)
    val copy = widgetCopy(widget, resolved, strings)
    val pending = widget.key.contains("today") || widget.key.contains("pending")
    val value = resolved?.value?.toIntOrNull() ?: 0
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clickable(onClick = onOpen)
            .background(palette.surface, RoundedCornerShape(16.dp))
            .border(1.dp, palette.border, RoundedCornerShape(16.dp))
            .padding(16.dp)
            .testTag("routines-home-card"),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            ModuleCardTile(
                module = module,
                iconUrl = iconUrl,
                headers = headers,
                size = 32.dp,
                fallback = module?.let(::moduleFallbackGlyph) ?: "Routines",
            )
            Text(
                copy.title,
                modifier = Modifier.weight(1f),
                fontWeight = FontWeight.SemiBold,
                fontSize = 14.sp,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            Text(
                strings.widgetBadge,
                fontSize = 10.sp,
                letterSpacing = 0.6.sp,
                color = palette.mutedForeground,
                modifier = Modifier
                    .background(palette.muted, RoundedCornerShape(999.dp))
                    .padding(horizontal = 8.dp, vertical = 3.dp),
            )
            Text("›", fontSize = 18.sp, color = palette.mutedForeground)
        }
        if (pending) {
            Row(verticalAlignment = Alignment.Bottom, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(
                    value.toString(),
                    fontSize = 30.sp,
                    fontWeight = FontWeight.Bold,
                    color = palette.foreground,
                )
                if (copy.label != null) {
                    Text(
                        copy.label,
                        fontSize = 12.sp,
                        color = palette.mutedForeground,
                        modifier = Modifier.padding(bottom = 5.dp),
                    )
                }
            }
            if (copy.detail != null) {
                Text(copy.detail, fontSize = 12.sp, color = palette.mutedForeground)
            }
        } else if (value <= 0) {
            Text(
                strings.routinesWidgetNoNext,
                fontSize = 13.sp,
                fontWeight = FontWeight.Medium,
                color = palette.mutedForeground,
            )
        } else {
            Text(
                copy.detail ?: "—",
                fontSize = 18.sp,
                fontWeight = FontWeight.Bold,
                color = palette.foreground,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            Text(
                "$value min",
                fontSize = 12.sp,
                color = palette.mutedForeground,
            )
        }
    }
}

internal data class WidgetCopy(val title: String, val label: String?, val detail: String?)

internal fun widgetCopy(widget: WidgetDto, resolved: WidgetValue?, strings: Strings): WidgetCopy {
    val key = widget.key
    return when {
        key.startsWith("owe-no") || key.contains("groups") -> WidgetCopy(
            title = "OweNo",
            label = if (resolved?.value == "1") strings.groupOne else strings.groupMany,
            detail = null,
        )
        key.startsWith("todo") -> WidgetCopy(
            title = strings.widgetTasksTitle,
            label = when (resolved?.value) {
                "1" -> strings.widgetTaskOne
                else -> strings.widgetTaskMany
            },
            // The server names the case: "Nothing pending" only with zero tasks,
            // "No due dates" when there are pending tasks and none has a date.
            detail = when {
                resolved?.value == "0" -> strings.widgetNothingPending
                resolved?.detail == "No due dates" -> strings.widgetNoDueDates
                else -> null
            },
        )
        key.contains("notes") -> WidgetCopy(
            title = strings.notesTitle,
            label = if (resolved?.value == "1") strings.noteOne else strings.noteMany,
            detail = null,
        )
        // Sprint 27: the app widget shows the days to the next event and its
        // title. The server sends the English keys and `params.title`; the
        // derived 09:00 anchor of an all-day event is already in `starts_at`.
        key.startsWith("dates") -> WidgetCopy(
            title = strings.datesWidgetTitle,
            label = strings.datesWidgetDaysLabel,
            detail = when {
                resolved?.value == "0" -> strings.datesNoUpcoming
                else -> substituteWidgetParams(resolved?.detail, resolved?.params.orEmpty())
            },
        )
        // Sprint 30: Routines' home widgets (next take in minutes, pending today).
        key.startsWith("routines") -> {
            val pending = key.contains("today") || key.contains("pending")
            WidgetCopy(
                title = if (pending) strings.routinesWidgetPendingTitle else strings.routinesWidgetNextTitle,
                label = when (resolved?.label) {
                    "Next routine" -> strings.routinesWidgetNextTitle
                    "Pending today" -> strings.routinesWidgetPendingTitle
                    else -> resolved?.label
                },
                detail = when {
                    resolved?.value == "0" && !pending -> strings.routinesWidgetNoNext
                    resolved?.params?.get("title") != null -> resolved?.params?.get("title")
                    else -> resolved?.detail?.replace("Next: ", "")
                },
            )
        }
        // Sprint 28: the papers widgets send English labels and category names;
        // the app translates both with its own copies and the module catalogue.
        key.startsWith("papers") -> {
            val params = resolved?.params.orEmpty()
            val metric = key.contains("metric") || resolved?.label == "Renewals in window"
            fun paperText(raw: String?): String? = when (raw) {
                null -> null
                "Next renewal" -> strings.paperWidgetNextRenewal
                "No expiry date" -> strings.paperWidgetNoExpiry
                "Renewals in window" -> strings.paperWidgetRenewalsWindow
                "In progress {in_progress} · Expired {expired}" ->
                    substituteWidgetParams(strings.paperWidgetRenewalDetail, params)
                else -> strings.paperCategoryLabel(raw)
            }
            WidgetCopy(
                title = if (metric) strings.paperWidgetRenewalsWindow else strings.paperWidgetNextRenewal,
                label = paperText(resolved?.label),
                detail = paperText(resolved?.detail),
            )
        }
        else -> WidgetCopy(
            title = widget.title,
            label = resolved?.label,
            detail = resolved?.detail,
        )
    }
}
