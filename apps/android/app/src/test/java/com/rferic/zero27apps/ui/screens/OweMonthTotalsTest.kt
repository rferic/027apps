package com.rferic.zero27apps.ui.screens

import com.rferic.zero27apps.data.OweMovementDto
import com.rferic.zero27apps.ui.privacy.maskedMoney
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * The activity tab's month summary keeps the two figures apart: expenses in
 * the month and settlements (payments) in the month. Other months and unknown
 * kinds do not count, and an empty history leaves both at zero money.
 */
class OweMonthTotalsTest {
    private fun movement(
        id: String,
        kind: String,
        amountMinor: Long,
        occurredOn: String,
    ) = OweMovementDto(
        id = id,
        kind = kind,
        description = "",
        amountMinor = amountMinor,
        currency = "EUR",
        paidBy = "me",
        occurredOn = occurredOn,
    )

    @Test
    fun `an empty history leaves both figures at zero formatted as money`() {
        val totals = monthTotals(emptyList(), "2026-12")

        assertEquals(0L, totals.expensesMinor)
        assertEquals(0L, totals.settlementsMinor)
        val formattedExpenses = maskedMoney(false, totals.expensesMinor, "EUR", "es")
        val formattedSettlements = maskedMoney(false, totals.settlementsMinor, "EUR", "es")
        assertTrue(formattedExpenses.contains("0,00"))
        assertTrue(formattedSettlements.contains("0,00"))
    }

    @Test
    fun `expenses and a partial settlement in the month are summed separately`() {
        val movements = listOf(
            movement("e1", "expense", 410_000, "2026-12-20"),
            movement("s1", "settlement", 60_000, "2026-12-21"),
        )

        val totals = monthTotals(movements, "2026-12")

        assertEquals(410_000L, totals.expensesMinor)
        assertEquals(60_000L, totals.settlementsMinor)
    }

    @Test
    fun `only expenses in the month leave payments at zero`() {
        val movements = listOf(
            movement("e1", "expense", 300_000, "2026-12-05"),
            movement("e2", "expense", 110_000, "2026-12-19"),
        )

        val totals = monthTotals(movements, "2026-12")

        assertEquals(410_000L, totals.expensesMinor)
        assertEquals(0L, totals.settlementsMinor)
    }

    @Test
    fun `other months and unknown kinds do not count`() {
        val movements = listOf(
            movement("e1", "expense", 100_000, "2026-12-01"),
            movement("e2", "expense", 500_000, "2026-11-30"),
            movement("s2", "settlement", 200_000, "2026-11-30"),
            movement("x1", "other", 999_999, "2026-12-15"),
        )

        val totals = monthTotals(movements, "2026-12")

        assertEquals(100_000L, totals.expensesMinor)
        assertEquals(0L, totals.settlementsMinor)
    }
}
