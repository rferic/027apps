package com.rferic.zero27apps.ui.screens

import com.rferic.zero27apps.data.ModuleDto
import com.rferic.zero27apps.data.WidgetDto
import com.rferic.zero27apps.ui.i18n.Strings
import com.rferic.zero27apps.ui.privacy.maskedMoney
import java.text.Normalizer
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.longOrNull

/**
 * One line of live state on a module row in the Módulos list (direction B).
 * It comes from the dashboard widget the server already resolves for Inicio;
 * no extra request and no invented data.
 */
internal data class ModuleStatus(
    val text: String?,
    val badge: String? = null,
    val urgent: Boolean = false,
) {
    /** Counts for the «With news» filter: a counter or an urgent hint. */
    val news: Boolean get() = badge != null || urgent
}

private val EmptyStatus = ModuleStatus(null)

private val ThreeLetterCurrency = Regex("^[A-Z]{3}$")

/** The first widget that belongs to the module, preferring `<key>.` names. */
private fun widgetFor(module: ModuleDto, widgets: List<WidgetDto>): WidgetDto? {
    val own = widgets.filter { it.moduleKey == module.key }
    return own.firstOrNull { it.key.startsWith("${module.key}.") }
        ?: own.firstOrNull()
        ?: widgets.firstOrNull { it.key.startsWith("${module.key}.") }
}

private fun JsonObject.text(key: String): String? =
    (get(key) as? JsonPrimitive)?.contentOrNull?.takeIf { it.isNotBlank() }

private fun JsonObject.long(key: String): Long? = (get(key) as? JsonPrimitive)?.longOrNull

private fun JsonObject.params(): Map<String, String> =
    (get("params") as? JsonObject)?.mapNotNull { (key, value) ->
        val content = (value as? JsonPrimitive)?.contentOrNull ?: return@mapNotNull null
        key to content
    }?.toMap().orEmpty()

/**
 * The localized status of one module, from its app dashboard widget.
 * Known modules speak the product's copy; any other module falls back to the
 * widget's own detail/label/value without inventing extra text.
 */
internal fun moduleStatus(
    module: ModuleDto,
    widgets: List<WidgetDto>,
    strings: Strings,
    locale: String,
    masked: Boolean = false,
): ModuleStatus {
    val widget = widgetFor(module, widgets) ?: return EmptyStatus
    val data = widget.data as? JsonObject ?: return EmptyStatus
    return when (module.key) {
        "owe-no" -> oweNoStatus(data, strings)
        "todo" -> todoStatus(data, strings)
        "finances" -> financesStatus(data, strings, locale, masked)
        "dates" -> datesStatus(data, strings)
        "papers" -> papersStatus(data, strings)
        "routines" -> routinesStatus(data, strings)
        else -> genericStatus(data)
    }
}

private fun oweNoStatus(data: JsonObject, strings: Strings): ModuleStatus {
    val count = data.text("value")?.toIntOrNull() ?: return EmptyStatus
    val noun = if (count == 1) strings.groupOne else strings.groupMany
    return ModuleStatus("$count $noun")
}

private fun todoStatus(data: JsonObject, strings: Strings): ModuleStatus {
    val count = data.text("value")?.toIntOrNull() ?: return EmptyStatus
    if (count <= 0) return ModuleStatus(strings.widgetNothingPending)
    val text = if (count == 1) {
        strings.modulesOpenTaskOne
    } else {
        strings.modulesOpenTasks.replace("{count}", count.toString())
    }
    return ModuleStatus(text = text, badge = count.toString())
}

private fun financesStatus(
    data: JsonObject,
    strings: Strings,
    locale: String,
    masked: Boolean,
): ModuleStatus {
    val amount = data.long("month_total_minor") ?: data.text("value")?.toLongOrNull()
        ?: return EmptyStatus
    val currency = data.text("currency") ?: data.text("label") ?: "EUR"
    if (!ThreeLetterCurrency.matches(currency)) return EmptyStatus
    val money = maskedMoney(masked, amount, currency, locale)
    return ModuleStatus("$money · ${strings.financesWidgetSpentMonth}")
}

private fun datesStatus(data: JsonObject, strings: Strings): ModuleStatus {
    val days = data.text("value")?.toIntOrNull()
    val detail = data.text("detail")
    val params = data.params()
    val title = params["title"] ?: detail
    if (days == null || days <= 0 || title.isNullOrBlank()) {
        return ModuleStatus(strings.datesNoUpcoming)
    }
    return ModuleStatus(strings.modulesDatesNext.replace("{title}", title))
}

private fun papersStatus(data: JsonObject, strings: Strings): ModuleStatus {
    val label = data.text("label")
    val detail = data.text("detail")
    if (label == "No expiry date" || detail == null) {
        return ModuleStatus(strings.paperWidgetNoExpiry)
    }
    val days = data.text("value")?.toIntOrNull()
    val title = strings.paperCategoryLabel(detail)
    val labelText = when (label) {
        null, "", "Next renewal" -> strings.paperWidgetNextRenewal
        else -> label
    }
    val daysText = when {
        days == null || days <= 0 -> null
        days == 1 -> strings.modulesDayOne
        else -> strings.modulesDaysMany.replace("{count}", days.toString())
    }
    val text = if (daysText != null) "$labelText: $title · $daysText" else "$labelText: $title"
    return ModuleStatus(text = text, urgent = days != null && days in 0..30)
}

private fun routinesStatus(data: JsonObject, strings: Strings): ModuleStatus {
    val value = data.text("value")?.toIntOrNull()
    val title = data.params()["title"]
    return when (data.text("label")) {
        "Pending today" -> when {
            value == null || value <= 0 -> ModuleStatus(strings.routinesWidgetPendingTitle)
            title.isNullOrBlank() ->
                ModuleStatus(strings.routinesWidgetPendingDetail.replace("{count}", value.toString()))
            else -> ModuleStatus("${strings.routinesWidgetPendingTitle}: $title")
        }
        "Next routine" -> when {
            value != null && value <= 0 -> ModuleStatus(strings.routinesWidgetNoNext)
            !title.isNullOrBlank() -> ModuleStatus("${strings.routinesWidgetNextTitle}: $title")
            else -> genericStatus(data)
        }
        else -> genericStatus(data)
    }
}

private fun genericStatus(data: JsonObject): ModuleStatus {
    val text = data.text("detail") ?: data.text("label") ?: data.text("value")
    return ModuleStatus(text)
}

/** Case- and accent-insensitive search, so «papel» finds «Papeles». */
internal fun normalizeModuleSearch(value: String): String =
    Normalizer.normalize(value, Normalizer.Form.NFD)
        .replace(Regex("\\p{M}+"), "")
        .lowercase()
        .trim()

/** Filters by module name or visible status and by the news chip; never reorders. */
internal fun moduleRowMatches(
    module: ModuleDto,
    status: ModuleStatus,
    query: String,
    onlyNews: Boolean,
): Boolean {
    if (onlyNews && !status.news) return false
    val needle = normalizeModuleSearch(query)
    if (needle.isEmpty()) return true
    return normalizeModuleSearch("${module.name} ${status.text.orEmpty()}").contains(needle)
}

/** The header subtitle: «5 active modules», «1 active module» or none. */
internal fun activeModulesLabel(count: Int, strings: Strings): String = when (count) {
    0 -> strings.modulesNoActive
    1 -> strings.modulesActiveCountOne
    else -> strings.modulesActiveCount.replace("{count}", count.toString())
}
