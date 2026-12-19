package com.rferic.zero27apps.ui.screens

import android.app.Application
import com.rferic.zero27apps.data.FinancesChecksumDto
import com.rferic.zero27apps.data.FinancesExtractionRunner
import com.rferic.zero27apps.data.FinancesExtractionStore
import com.rferic.zero27apps.data.FinancesReviewDto
import com.rferic.zero27apps.data.FinancesReviewRowDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], application = Application::class)
class FinancesReviewPersistenceTest {
    private fun review() = FinancesReviewDto(
        accountId = "a1",
        bankAccountId = "b1",
        periodStart = "2026-11-01",
        periodEnd = "2026-11-30",
        currency = "EUR",
        rows = listOf(
            FinancesReviewRowDto(
                rowId = "r1",
                occurredOn = "2026-11-04",
                amountMinor = -4250,
                concept = "COMPRA MERCADONA",
                categoryKey = "food.groceries",
                nature = "one_off",
                recurring = "no",
                costType = "variable",
                beneficiary = "household",
                reimbursable = "no",
                confidence = "high",
            ),
        ),
        rowCount = 1,
        checksum = FinancesChecksumDto(status = "ok", ok = true, ackRequired = false),
        checksumOk = true,
        checksumAckRequired = false,
        reviewToken = "token",
        tokenExpiresAt = "2099-01-01T00:00:00.000Z",
    )

    @Test
    fun `open review saves a draft, leaving keeps it and a new view model restores it`() {
        val app = RuntimeEnvironment.getApplication()
        val first = FinancesViewModel(FinancesExtractionRunner())
        first.attachDraftStore(app, "user-persist")
        first.openReview(review(), "key-persist")
        first.updateReview { it.withStep(FINANCES_REVIEW_STEP_CONFIRM) }

        first.leaveReviewKeepingDraft()
        assertNull(first.review)

        val second = FinancesViewModel(FinancesExtractionRunner())
        second.attachDraftStore(app, "user-persist")
        assertFalse(second.restoreReviewDraft(expectedAccountId = "other"))
        assertTrue(second.restoreReviewDraft(expectedAccountId = "a1"))
        assertEquals("a1", second.review?.accountId)
        assertEquals(FINANCES_REVIEW_STEP_CONFIRM, second.review?.step)
        assertEquals("COMPRA MERCADONA", second.review?.rows?.single()?.concept)

        second.discardReview()
        val third = FinancesViewModel(FinancesExtractionRunner())
        third.attachDraftStore(app, "user-persist")
        assertFalse(third.restoreReviewDraft())
    }

    @Test
    fun `cancel extraction clears the saved extraction job and progress maps chunks to a bar value`() {
        val app = RuntimeEnvironment.getApplication()
        val job = FinancesExtractionStore(app, "user-cancel-progress")
        job.begin("a1", "b1", "extracto.csv", "text/csv", byteArrayOf(1, 2, 3))
        job.savePlan(
            com.rferic.zero27apps.data.FinancesExtractionPlanDto(
                mode = "chunked",
                extractionId = "e1",
                planToken = "plan",
                expiresAt = "2099-01-01T00:00:00.000Z",
                chunkCount = 1,
                chunks = listOf(com.rferic.zero27apps.data.FinancesExtractionPlanChunkDto(0, "chunk")),
            ),
        )
        assertNotNull(job.load())

        val vm = FinancesViewModel(FinancesExtractionRunner())
        vm.attachDraftStore(app, "user-cancel-progress")
        vm.cancelExtraction()
        assertNull(job.load())

        assertEquals(0.25f, financesExtractionProgress(FinancesExtractionState.Extracting(1, 4)))
        assertEquals(-1f, financesExtractionProgress(FinancesExtractionState.Extracting(0, 0)))
        assertNull(financesExtractionProgress(FinancesExtractionState.Idle))
    }
}
