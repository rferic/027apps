package com.rferic.zero27apps.ui.admin

import com.rferic.zero27apps.data.AiUsageReportDto
import com.rferic.zero27apps.data.AiUsageRowDto

/**
 * Pure logic of the read-only AI usage view: which outcomes exist, when another
 * page can be requested, how pages merge and how each row is labelled.
 */
object AiUsage {
    /** The Core's `AI_USAGE_OUTCOMES`, in the panel's order. */
    val outcomes: List<String> = listOf("ok", "error", "quota", "rate_limited", "cap_blocked")

    fun outcomeTone(outcome: String): AiTone = when (outcome) {
        "ok" -> AiTone.SUCCESS
        "cap_blocked", "rate_limited" -> AiTone.WARNING
        else -> AiTone.DESTRUCTIVE
    }

    /** More rows exist while the loaded page is smaller than the server total. */
    fun canLoadMore(report: AiUsageReportDto?): Boolean =
        report != null && report.rows.isNotEmpty() && report.rows.size < report.total

    fun nextOffset(report: AiUsageReportDto): Int = report.rows.size

    /** Appends the next page, keeping the first page's distinct filter lists. */
    fun append(current: AiUsageReportDto, page: AiUsageReportDto): AiUsageReportDto =
        current.copy(
            rows = current.rows + page.rows,
            total = page.total,
            modules = page.modules.ifEmpty { current.modules },
            connectors = page.connectors.ifEmpty { current.connectors },
            monthly = page.monthly,
            limit = page.limit,
            offset = page.offset,
        )

    /** Filter chips need the active module in the list even if the server omits it. */
    fun moduleOptions(report: AiUsageReportDto?, selected: String?): List<String> {
        val modules = report?.modules.orEmpty().toMutableList()
        if (!selected.isNullOrBlank() && selected !in modules) modules.add(selected)
        return modules
    }

    /** One row's model, operation and token summary, never content. */
    fun tokenSummary(row: AiUsageRowDto, strings: com.rferic.zero27apps.ui.i18n.Strings, locale: String): String =
        "${strings.aiUsageInputTokens} ${AiFormat.formatTokens(row.inputTokens, locale)} · " +
            "${strings.aiUsageOutputTokens} ${AiFormat.formatTokens(row.outputTokens, locale)}"
}
