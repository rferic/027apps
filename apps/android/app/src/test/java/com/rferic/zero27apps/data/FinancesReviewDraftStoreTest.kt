package com.rferic.zero27apps.data

import android.app.Application

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], application = Application::class)
class FinancesReviewDraftStoreTest {
    private fun draft(expires: String = "2099-01-01T00:00:00.000Z") = FinancesReviewDraftDto(
        savedAt = 10L,
        tokenExpiresAt = expires,
        accountId = "a1",
        bankAccountId = "b1",
        periodStart = "2026-11-01",
        periodEnd = "2026-11-30",
        currency = "EUR",
        reviewToken = "token",
        rows = listOf(
            FinancesReviewDraftRowDto(
                rowId = "r1",
                occurredOn = "2026-11-04",
                amountMinor = -4250,
                direction = "debit",
                concept = "COMPRA MERCADONA",
                normalizedConcept = "mercadona",
                categoryKey = "food.groceries",
                nature = "one_off",
                recurring = "no",
                costType = "variable",
                beneficiary = "household",
                reimbursable = "no",
                envelopeId = null,
                matchedRuleId = null,
                confidence = "high",
                identicalInBatch = false,
                occurrence = 1,
                categoryVariable = false,
                categoryVariableEdited = false,
                modelEstimate = 0.9,
                learnRule = true,
                selected = true,
            ),
        ),
        initialRowCount = 1,
        idempotencyKey = "key-1",
    )

    @Test
    fun `saves, loads and clears a draft per user`() {
        val context = RuntimeEnvironment.getApplication()
        val store = FinancesReviewDraftStore(context, "user-draft-a")
        store.save(draft())

        val loaded = store.load()
        assertNotNull(loaded)
        assertEquals("a1", loaded?.accountId)
        assertEquals("key-1", loaded?.idempotencyKey)
        assertEquals("mercadona", loaded?.rows?.single()?.normalizedConcept)
        assertNull(FinancesReviewDraftStore(context, "user-draft-b").load())

        store.clear()
        assertNull(store.load())
    }

    @Test
    fun `drops and clears a draft whose signed review token expired`() {
        val context = RuntimeEnvironment.getApplication()
        val store = FinancesReviewDraftStore(context, "user-draft-expired")
        store.save(draft(expires = "2026-11-09T10:00:00.000Z"))

        assertNotNull(store.load(nowMillis = 1_700_000_000_000L))
        val expiredNow = java.time.Instant.parse("2026-11-09T10:00:01.000Z").toEpochMilli()
        assertNull(store.load(nowMillis = expiredNow))
        assertNull(store.load(nowMillis = 1_700_000_000_000L))
    }
}
