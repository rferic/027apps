package com.rferic.zero27apps.ui.screens

import com.rferic.zero27apps.data.OweMovementDto
import com.rferic.zero27apps.data.OweShareDto
import org.junit.Assert.assertEquals
import org.junit.Test

/**
 * The remaining balance under a settlement is the net pending debt between its
 * payer and receiver after applying it, folded deterministically from the
 * group's movements up to and including that settlement.
 */
class OweSettlementRemainingTest {
    private fun movement(
        id: String,
        kind: String,
        amountMinor: Long,
        paidBy: String,
        shares: List<OweShareDto>,
    ) = OweMovementDto(
        id = id,
        kind = kind,
        description = "",
        amountMinor = amountMinor,
        currency = "EUR",
        paidBy = paidBy,
        occurredOn = "2026-12-20",
        shares = shares,
    )

    private val expenseDebt = movement(
        id = "e-debt",
        kind = "expense",
        amountMinor = 410000,
        paidBy = "ana",
        shares = listOf(OweShareDto(memberId = "eric", amountMinor = 410000)),
    )

    @Test
    fun `a partial payment leaves the share of the debt still pending`() {
        val payment = movement(
            id = "s-pay",
            kind = "settlement",
            amountMinor = 60000,
            paidBy = "eric",
            shares = listOf(OweShareDto(memberId = "ana", amountMinor = 60000)),
        )

        // Newest first, as the API returns the group's movements.
        assertEquals(350000L, settlementRemainingMinor(listOf(payment, expenseDebt), payment))
    }

    @Test
    fun `movements newer than the settlement do not affect what remains`() {
        val newerExpense = movement(
            id = "e-newer",
            kind = "expense",
            amountMinor = 100000,
            paidBy = "ana",
            shares = listOf(OweShareDto(memberId = "eric", amountMinor = 100000)),
        )
        val payment = movement(
            id = "s-pay",
            kind = "settlement",
            amountMinor = 60000,
            paidBy = "eric",
            shares = listOf(OweShareDto(memberId = "ana", amountMinor = 60000)),
        )

        assertEquals(
            350000L,
            settlementRemainingMinor(listOf(newerExpense, payment, expenseDebt), payment),
        )
    }

    @Test
    fun `third-party shares net the member balances instead of counting gross pairwise debt`() {
        val sharedExpense = movement(
            id = "e-shared",
            kind = "expense",
            amountMinor = 30000,
            paidBy = "ana",
            shares = listOf(
                OweShareDto(memberId = "eric", amountMinor = 15000),
                OweShareDto(memberId = "luis", amountMinor = 15000),
            ),
        )
        val unrelatedExpense = movement(
            id = "e-other",
            kind = "expense",
            amountMinor = 8000,
            paidBy = "luis",
            shares = listOf(OweShareDto(memberId = "eric", amountMinor = 8000)),
        )
        val otherSettlement = movement(
            id = "s-other",
            kind = "settlement",
            amountMinor = 8000,
            paidBy = "eric",
            shares = listOf(OweShareDto(memberId = "luis", amountMinor = 8000)),
        )
        val payment = movement(
            id = "s-pair",
            kind = "settlement",
            amountMinor = 10000,
            paidBy = "eric",
            shares = listOf(OweShareDto(memberId = "ana", amountMinor = 10000)),
        )

        assertEquals(
            5000L,
            settlementRemainingMinor(
                listOf(payment, otherSettlement, unrelatedExpense, sharedExpense),
                payment,
            ),
        )
    }

    @Test
    fun `a simplified payment across a chain clears the remaining balance`() {
        // Luis paid 100 for Eric, Ana paid 100 for Luis: the plan lets Eric pay Ana directly.
        val olderExpense = movement(
            id = "e-anchor",
            kind = "expense",
            amountMinor = 10000,
            paidBy = "ana",
            shares = listOf(OweShareDto(memberId = "luis", amountMinor = 10000)),
        )
        val middleExpense = movement(
            id = "e-chain",
            kind = "expense",
            amountMinor = 10000,
            paidBy = "luis",
            shares = listOf(OweShareDto(memberId = "eric", amountMinor = 10000)),
        )
        val partial = movement(
            id = "s-partial",
            kind = "settlement",
            amountMinor = 4000,
            paidBy = "eric",
            shares = listOf(OweShareDto(memberId = "ana", amountMinor = 4000)),
        )
        val full = movement(
            id = "s-full-chain",
            kind = "settlement",
            amountMinor = 10000,
            paidBy = "eric",
            shares = listOf(OweShareDto(memberId = "ana", amountMinor = 10000)),
        )

        assertEquals(
            6000L,
            settlementRemainingMinor(listOf(partial, middleExpense, olderExpense), partial),
        )
        assertEquals(
            0L,
            settlementRemainingMinor(listOf(full, middleExpense, olderExpense), full),
        )
    }

    @Test
    fun `an overpayment does not report a pending debt from the payer`() {
        val payment = movement(
            id = "s-over",
            kind = "settlement",
            amountMinor = 60000,
            paidBy = "eric",
            shares = listOf(OweShareDto(memberId = "ana", amountMinor = 60000)),
        )
        val smallDebt = movement(
            id = "e-small",
            kind = "expense",
            amountMinor = 50000,
            paidBy = "ana",
            shares = listOf(OweShareDto(memberId = "eric", amountMinor = 50000)),
        )

        assertEquals(0L, settlementRemainingMinor(listOf(payment, smallDebt), payment))
    }

    @Test
    fun `earlier settlements between the same pair count up to each one`() {
        val later = movement(
            id = "s-later",
            kind = "settlement",
            amountMinor = 60000,
            paidBy = "eric",
            shares = listOf(OweShareDto(memberId = "ana", amountMinor = 60000)),
        )
        val earlier = movement(
            id = "s-earlier",
            kind = "settlement",
            amountMinor = 30000,
            paidBy = "eric",
            shares = listOf(OweShareDto(memberId = "ana", amountMinor = 30000)),
        )

        assertEquals(
            320000L,
            settlementRemainingMinor(listOf(later, earlier, expenseDebt), later),
        )
        assertEquals(
            380000L,
            settlementRemainingMinor(listOf(later, earlier, expenseDebt), earlier),
        )
    }

    @Test
    fun `a settlement that clears the debt leaves zero`() {
        val payment = movement(
            id = "s-full",
            kind = "settlement",
            amountMinor = 410000,
            paidBy = "eric",
            shares = listOf(OweShareDto(memberId = "ana", amountMinor = 410000)),
        )

        assertEquals(0L, settlementRemainingMinor(listOf(payment, expenseDebt), payment))
    }
}
