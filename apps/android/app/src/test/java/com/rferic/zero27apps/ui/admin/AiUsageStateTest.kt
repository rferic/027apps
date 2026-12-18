package com.rferic.zero27apps.ui.admin

import com.rferic.zero27apps.data.AiUsageConnectorRefDto
import com.rferic.zero27apps.data.AiUsageConnectorTotalDto
import com.rferic.zero27apps.data.AiUsageMonthlyDto
import com.rferic.zero27apps.data.AiUsageModuleTotalDto
import com.rferic.zero27apps.data.AiUsageReportDto
import com.rferic.zero27apps.data.AiUsageRowDto
import com.rferic.zero27apps.ui.i18n.AppStrings
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class AiUsageStateTest {
    private fun row(id: String) = AiUsageRowDto(
        id = id,
        connectorId = "c1",
        model = "gpt-5-nano",
        connectorName = "Casa",
        connectorProvider = "openai",
        moduleKey = "finances",
        operation = "extract_statement",
        inputTokens = 1200,
        outputTokens = 300,
        estimatedMicros = 216_000,
        costMicros = 180_000,
        outcome = "ok",
        createdAt = "2026-12-14T10:00:00Z",
    )

    private fun report(rows: List<AiUsageRowDto>, total: Int) = AiUsageReportDto(
        rows = rows,
        total = total,
        modules = listOf("finances"),
        connectors = listOf(AiUsageConnectorRefDto(id = "c1", name = "Casa", provider = "openai")),
        monthly = AiUsageMonthlyDto(
            since = "2026-12-01T00:00:00Z",
            byConnector = listOf(
                AiUsageConnectorTotalDto(
                    connectorId = "c1",
                    connectorName = "Casa",
                    connectorProvider = "openai",
                    billingCurrency = "EUR",
                    calls = 3,
                    inputTokens = 3600,
                    outputTokens = 900,
                    estimatedMicros = 648_000,
                    costMicros = 540_000,
                ),
            ),
            byModule = listOf(
                AiUsageModuleTotalDto(
                    moduleKey = "finances",
                    calls = 3,
                    inputTokens = 3600,
                    outputTokens = 900,
                    estimatedMicros = 648_000,
                    costMicros = 540_000,
                ),
            ),
        ),
        limit = 50,
        offset = 0,
    )

    @Test
    fun `more pages are offered only while loaded rows are below the total`() {
        assertFalse(AiUsage.canLoadMore(null))
        assertFalse(AiUsage.canLoadMore(report(emptyList(), 0)))
        assertTrue(AiUsage.canLoadMore(report(listOf(row("u1")), 2)))
        assertFalse(AiUsage.canLoadMore(report(listOf(row("u1")), 1)))
        assertEquals(1, AiUsage.nextOffset(report(listOf(row("u1")), 2)))
    }

    @Test
    fun `appending a page keeps the first filter lists and the newest total`() {
        val first = report(listOf(row("u1")), 2)
        val second = report(listOf(row("u2")), 2).copy(offset = 1, modules = emptyList(), connectors = emptyList())
        val merged = AiUsage.append(first, second)
        assertEquals(listOf("u1", "u2"), merged.rows.map { it.id })
        assertEquals(2, merged.total)
        assertEquals(listOf("finances"), merged.modules)
        assertEquals(listOf("c1"), merged.connectors.map { it.id })
        assertEquals(1, merged.offset)
        assertFalse(AiUsage.canLoadMore(merged))
    }

    @Test
    fun `a selected module stays in the filter chips even if the server omits it`() {
        val options = AiUsage.moduleOptions(report(emptyList(), 0), "owe-no")
        assertEquals(listOf("finances", "owe-no"), options)
        assertEquals(listOf("finances"), AiUsage.moduleOptions(report(emptyList(), 0), "finances"))
    }

    @Test
    fun `outcomes keep the panel order and map to tones`() {
        assertEquals(listOf("ok", "error", "quota", "rate_limited", "cap_blocked"), AiUsage.outcomes)
        assertEquals(AiTone.SUCCESS, AiUsage.outcomeTone("ok"))
        assertEquals(AiTone.WARNING, AiUsage.outcomeTone("cap_blocked"))
        assertEquals(AiTone.WARNING, AiUsage.outcomeTone("rate_limited"))
        assertEquals(AiTone.DESTRUCTIVE, AiUsage.outcomeTone("error"))
        assertEquals(AiTone.DESTRUCTIVE, AiUsage.outcomeTone("quota"))
        assertEquals(AiTone.DESTRUCTIVE, AiUsage.outcomeTone("unknown"))
    }

    @Test
    fun `token summary reads input and output in the locale`() {
        val es = AppStrings.es
        val summary = AiUsage.tokenSummary(row("u1"), es, "es")
        assertTrue(summary, summary.contains("Tokens de entrada"))
        assertTrue(summary, summary.contains("Tokens de salida"))
        assertTrue(summary, summary.contains("1.200") || summary.contains("1200"))
    }

    @Test
    fun `money formatting uses the connector currency with micros precision`() {
        val formatted = AiFormat.formatMicros(216_000, "EUR", "es")
        assertTrue(formatted, formatted.contains("0,216") || formatted.contains("0.216"))
        assertTrue(formatted, formatted.contains("€") || formatted.contains("EUR"))
        val masked = AiFormat.formatMicrosMasked(true, 216_000, "EUR", "es")
        assertEquals("••• €", masked)
        assertEquals("••• $", AiFormat.formatMicrosMasked(true, 0, "USD", "en"))
        assertEquals("••• CHF", AiFormat.formatMicrosMasked(true, 0, "CHF", "en"))
    }

    @Test
    fun `module labels are friendly and unknown keys keep their capitalization`() {
        assertEquals("Finanzas", AiFormat.moduleLabel("finances", "Finanzas"))
        assertEquals("NotNow", AiFormat.moduleLabel("todo", "Finanzas"))
        assertEquals("OweNo", AiFormat.moduleLabel("owe-no", "Finanzas"))
        assertEquals("Fixture", AiFormat.moduleLabel("fixture", "Finanzas"))
        assertEquals("Custom", AiFormat.moduleLabel("custom", "Finanzas"))
    }

    @Test
    fun `date formatting tolerates invalid values`() {
        assertEquals(null, AiFormat.formatDateTime(null, "es"))
        assertEquals(null, AiFormat.formatDateTime("not-a-date", "es"))
        assertEquals(null, AiFormat.formatDate("", "es"))
        assertTrue(AiFormat.formatDateTime("2026-12-14T10:00:00Z", "es")!!.isNotBlank())
    }
}
