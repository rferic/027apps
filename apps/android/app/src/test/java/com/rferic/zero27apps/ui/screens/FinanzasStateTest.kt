package com.rferic.zero27apps.ui.screens

import com.rferic.zero27apps.data.ApiException
import com.rferic.zero27apps.data.FinanzasChecksumCalculatedDto
import com.rferic.zero27apps.data.FinanzasChecksumDeclaredDto
import com.rferic.zero27apps.data.FinanzasChecksumDto
import com.rferic.zero27apps.data.FinanzasReviewDto
import com.rferic.zero27apps.data.FinanzasReviewRowDto
import com.rferic.zero27apps.ui.i18n.AppStrings
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class FinanzasStateTest {
    private val strings = AppStrings.es

    private fun row(
        id: String = "r1",
        occurredOn: String = "2026-11-03",
        amountMinor: Long = -1250,
        concept: String = "COMPRA MERCADONA",
        categoryKey: String? = "food.groceries",
        nature: String? = "one_off",
        recurring: String? = "no",
        costType: String? = "variable",
        beneficiary: String? = "household",
        reimbursable: String? = "no",
        envelopeId: String? = null,
        matchedRuleId: String? = null,
        categoryVariable: Boolean = false,
        confidence: String = "high",
    ) = FinanzasReviewRowDto(
        rowId = id,
        occurredOn = occurredOn,
        amountMinor = amountMinor,
        concept = concept,
        categoryKey = categoryKey,
        nature = nature,
        recurring = recurring,
        costType = costType,
        beneficiary = beneficiary,
        reimbursable = reimbursable,
        envelopeId = envelopeId,
        matchedRuleId = matchedRuleId,
        categoryVariable = categoryVariable,
        confidence = confidence,
    )

    private fun review(
        rows: List<FinanzasReviewRowDto>,
        checksumStatus: String = "ok",
        ackRequired: Boolean = false,
    ) = FinanzasReviewDto(
        accountId = "a1",
        bankAccountId = "b1",
        periodStart = "2026-11-01",
        periodEnd = "2026-11-30",
        currency = "EUR",
        rows = rows,
        checksum = FinanzasChecksumDto(
            status = checksumStatus,
            ok = if (checksumStatus == "ok") true else if (checksumStatus == "mismatch") false else null,
            ackRequired = ackRequired,
            declared = FinanzasChecksumDeclaredDto(),
            calculated = FinanzasChecksumCalculatedDto(),
        ),
        checksumOk = if (checksumStatus == "ok") true else if (checksumStatus == "mismatch") false else null,
        checksumAckRequired = ackRequired,
        reviewToken = "token",
    )

    @Test
    fun `review rows default learn_rule and variables do not learn`() {
        val state = createReviewState(
            review(
                listOf(
                    row(id = "new", concept = "UNO", matchedRuleId = null),
                    row(id = "ruled", concept = "DOS", matchedRuleId = "rule-1"),
                    row(id = "variable", concept = "TRES", categoryVariable = true),
                ),
            ),
            "key-1",
        )
        assertEquals(listOf(true, false, false), state.rows.map { it.learnRule })
        assertEquals(false, state.rows.first { it.rowId == "new" }.identicalInBatch)
        assertEquals("key-1", state.idempotencyKey)
    }

    @Test
    fun `identical rows are flagged, removing one clears the warning on its partner`() {
        val state = createReviewState(
            review(listOf(row(id = "a"), row(id = "b"), row(id = "c", concept = "OTRO"))),
            "key-1",
        )
        assertTrue(state.rows.first { it.rowId == "a" }.identicalInBatch)
        assertTrue(state.rows.first { it.rowId == "b" }.identicalInBatch)
        assertFalse(state.rows.first { it.rowId == "c" }.identicalInBatch)

        val after = state.withRemovedRow("a")
        assertEquals(listOf("b", "c"), after.rows.map { it.rowId })
        assertFalse(after.rows.first { it.rowId == "b" }.identicalInBatch)
    }

    @Test
    fun `confirm requires every row to be classified and the checksum acknowledged`() {
        val missingCategory = createReviewState(
            review(listOf(row(categoryKey = null, nature = null, recurring = null, costType = null, beneficiary = null, reimbursable = null))),
            "key-1",
        )
        assertFalse(missingCategory.canConfirm())
        assertEquals(1, missingCategory.blockers().missingCategory)

        val fixed = missingCategory.withCategory("r1", "food.groceries")
        assertTrue(fixed.canConfirm())
        assertEquals("one_off", fixed.rows.single().nature)
        assertEquals("household", fixed.rows.single().beneficiary)

        val mismatch = createReviewState(review(listOf(row()), checksumStatus = "mismatch"), "key-2")
        assertTrue(mismatch.needsChecksumAck())
        assertFalse(mismatch.canConfirm())
        assertTrue(mismatch.blockers().ackMissing)
        val acknowledged = mismatch.withAcknowledged(true)
        assertTrue(acknowledged.canConfirm())
        val body = buildConfirmBody(acknowledged)
        assertEquals(true, body.acknowledgeChecksum)
        assertEquals("mismatch", body.reason)

        val unverifiable = createReviewState(review(listOf(row()), checksumStatus = "unverifiable"), "key-3")
        assertFalse(unverifiable.canConfirm())
        val unverifiableBody = buildConfirmBody(unverifiable.withAcknowledged(true))
        assertEquals("unverifiable", unverifiableBody.reason)

        val ok = createReviewState(review(listOf(row())), "key-4")
        val okBody = buildConfirmBody(ok)
        assertNull(okBody.acknowledgeChecksum)
        assertNull(okBody.reason)
        assertEquals(1, okBody.rows.size)
        assertEquals("food.groceries", okBody.rows.single().categoryKey)
        assertEquals(true, okBody.rows.single().learnRule)
    }

    @Test
    fun `work categories reset reimbursable and internal transfer sets its nature`() {
        val state = createReviewState(
            review(listOf(row(categoryKey = "food.groceries", reimbursable = "no"))),
            "key-1",
        )
        val work = state.withCategory("r1", "trabajo.travel")
        assertEquals("trabajo.travel", work.rows.single().categoryKey)
        val back = work.withCategory("r1", "food.groceries")
        assertEquals("no", back.rows.single().reimbursable)

        val internal = state.withCategory("r1", "internal.transfer")
        assertEquals("transfer", internal.rows.single().nature)
    }

    @Test
    fun `movement filters validate dates and count active filters`() {
        val base = FinanzasMovementFilters()
        assertTrue(base.isEmpty())
        assertTrue(finanzasFiltersValid(base))
        assertFalse(finanzasFiltersValid(base.copy(from = "2026-13-01")))
        assertFalse(finanzasFiltersValid(base.copy(from = "2026-12-01", to = "2026-11-01")))
        assertTrue(finanzasFiltersValid(base.copy(from = "2026-11-01", to = "2026-11-30")))

        val filtered = base
            .copy(from = "2026-11-01", to = "2026-11-30", nature = "one_off", envelopeId = "e1")
            .toggleCategory("food.groceries")
            .toggleCategory("vehicle.fuel")
            .toggleCategory("food.cafes")
        assertEquals(4, filtered.activeCount)
        val cleared = filtered.clearCategory("vehicle.fuel")
        assertEquals(setOf("food.groceries", "food.cafes"), cleared.categories)
        assertTrue(filtered.clearAll().isEmpty())
    }

    @Test
    fun `finanzas errors map to actionable localized copy`() {
        assertEquals(
            "El fichero supera los 4 MB. Divídelo por meses o expórtalo en CSV.",
            finanzasErrorText(ApiException("payload_too_large", 413, reason = "file_too_large"), strings),
        )
        assertTrue(
            finanzasErrorText(ApiException("conflict", 409, reason = "review_expired"), strings)
                .contains("caducado"),
        )
        assertTrue(
            finanzasErrorText(ApiException("conflict", 409, detailsCode = "last_owner"), strings)
                .contains("último propietario"),
        )
    }

    @Test
    fun `marking a concept variable or remembering its category sends the explicit flag`() {
        val state = createReviewState(
            review(listOf(row(categoryVariable = true))),
            "key-1",
        )
        assertEquals(false, state.rows.single().learnRule)
        val remembered = state.withCategoryVariable("r1", false)
        assertEquals(false, remembered.rows.single().categoryVariable)
        assertEquals(true, remembered.rows.single().categoryVariableEdited)
        assertEquals(true, remembered.rows.single().learnRule)
        val rememberedBody = buildConfirmBody(remembered)
        assertEquals(false, rememberedBody.rows.single().categoryVariable)

        val marked = createReviewState(review(listOf(row())), "key-2")
        val variable = marked.withCategoryVariable("r1", true)
        assertEquals(true, variable.rows.single().categoryVariable)
        assertEquals(false, variable.rows.single().learnRule)
        assertEquals(true, buildConfirmBody(variable).rows.single().categoryVariable)

        val untouched = createReviewState(review(listOf(row())), "key-3")
        assertNull(buildConfirmBody(untouched).rows.single().categoryVariable)
    }

    @Test
    fun `view model keeps the review in memory until discarded or confirmed`() {
        val vm = FinanzasViewModel()
        vm.openReview(review(listOf(row())), "key-1")
        assertNotNull(vm.review)
        vm.updateReview { it.withCategory("r1", "food.cafes") }
        assertEquals("food.cafes", vm.review?.rows?.single()?.categoryKey)
        vm.clearReview()
        assertNull(vm.review)
    }
}
