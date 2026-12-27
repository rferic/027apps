package com.rferic.zero27apps.ui.screens

import com.rferic.zero27apps.data.OweMovementDto
import com.rferic.zero27apps.ui.privacy.maskedMoney
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * The month's net is its expenses minus its settlements: a partial payment
 * reduces the month's spending, other months and unknown kinds are ignored,
 * and an empty history is zero formatted as money.
 */
class OweMonthNetTest {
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
    fun `an empty history is zero formatted as money`() {
        assertEquals(0L, monthNetMinor(emptyList(), "2026-12"))
        val formatted = maskedMoney(false, monthNetMinor(emptyList(), "2026-12"), "EUR", "es")
        assertTrue(formatted.contains("0,00"))
    }

    @Test
    fun `expenses minus a partial settlement in the month give the net`() {
        val movements = listOf(
            movement("e1", "expense", 410_000, "2026-12-20"),
            movement("s1", "settlement", 60_000, "2026-12-21"),
        )

        assertEquals(350_000L, monthNetMinor(movements, "2026-12"))
    }

    @Test
    fun `other months and unknown kinds do not count`() {
        val movements = listOf(
            movement("e1", "expense", 100_000, "2026-12-01"),
            movement("e2", "expense", 500_000, "2026-11-30"),
            movement("s2", "settlement", 200_000, "2026-11-30"),
            movement("x1", "other", 999_999, "2026-12-15"),
        )

        assertEquals(100_000L, monthNetMinor(movements, "2026-12"))
    }

    @Test
    fun `a negative net keeps its minus sign`() {
        val movements = listOf(movement("s1", "settlement", 100_000, "2026-12-12"))
        val net = monthNetMinor(movements, "2026-12")
        val formatted = maskedMoney(false, net, "EUR", "es")

        assertEquals(-100_000L, net)
        assertTrue(formatted.startsWith("-"))
    }
}
