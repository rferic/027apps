package com.rferic.zero27apps.ui.screens

import com.rferic.zero27apps.data.ApiClient
import com.rferic.zero27apps.data.ApiException
import com.rferic.zero27apps.data.FinancesAccountDto
import com.rferic.zero27apps.data.FinancesBankAccountDto
import com.rferic.zero27apps.data.FinancesCatalogueDto
import com.rferic.zero27apps.data.FinancesCatalogueGroupDto
import com.rferic.zero27apps.data.FinancesCatalogueLeafDto
import com.rferic.zero27apps.data.FinancesImportDto
import com.rferic.zero27apps.data.FinancesReportDto
import com.rferic.zero27apps.data.FinancesReportCategoryGroupDto
import com.rferic.zero27apps.data.FinancesReportCategoryTotalDto
import com.rferic.zero27apps.data.FinancesResetAccountResponse
import com.rferic.zero27apps.data.FinancesResetDeletedDto
import com.rferic.zero27apps.data.FinancesReportMonthlyCategoryDto
import com.rferic.zero27apps.data.FinancesReportMonthlyCategoryGroupDto
import com.rferic.zero27apps.data.FinancesChecksumCalculatedDto
import com.rferic.zero27apps.data.FinancesChecksumDeclaredDto
import com.rferic.zero27apps.data.FinancesChecksumDto
import com.rferic.zero27apps.data.FinancesReviewDto
import com.rferic.zero27apps.data.FinancesReviewRowDto
import com.rferic.zero27apps.data.RefreshResult
import com.rferic.zero27apps.ui.i18n.AppStrings
import io.ktor.client.engine.mock.MockEngine
import io.ktor.client.engine.mock.respond
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpStatusCode
import io.ktor.http.headersOf
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNotSame
import org.junit.Assert.assertNull
import org.junit.Assert.assertSame
import org.junit.Assert.assertTrue
import org.junit.Test

class FinancesStateTest {
    private val strings = AppStrings.es

    private fun row(
        id: String = "r1",
        occurredOn: String = "2026-11-03",
        amountMinor: Long = -1250,
        direction: String = "debit",
        concept: String = "COMPRA MERCADONA",
        normalizedConcept: String = "",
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
    ) = FinancesReviewRowDto(
        rowId = id,
        occurredOn = occurredOn,
        amountMinor = amountMinor,
        direction = direction,
        concept = concept,
        normalizedConcept = normalizedConcept,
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
        rows: List<FinancesReviewRowDto>,
        checksumStatus: String = "ok",
        ackRequired: Boolean = false,
    ) = FinancesReviewDto(
        accountId = "a1",
        bankAccountId = "b1",
        periodStart = "2026-11-01",
        periodEnd = "2026-11-30",
        currency = "EUR",
        rows = rows,
        checksum = FinancesChecksumDto(
            status = checksumStatus,
            ok = if (checksumStatus == "ok") true else if (checksumStatus == "mismatch") false else null,
            ackRequired = ackRequired,
            declared = FinancesChecksumDeclaredDto(),
            calculated = FinancesChecksumCalculatedDto(),
        ),
        checksumOk = if (checksumStatus == "ok") true else if (checksumStatus == "mismatch") false else null,
        checksumAckRequired = ackRequired,
        reviewToken = "token",
    )

    @Test
    fun `merging a bank account keeps its reminder switch and a viewer cannot edit the flag`() {
        val account = FinancesAccountDto(
            id = "a1",
            name = "Familia",
            bankAccounts = listOf(FinancesBankAccountDto(id = "b1", name = "Nómina")),
        )
        assertTrue(financesCanEditBankAccounts(account))
        assertFalse(financesCanEditBankAccounts(account.copy(role = "viewer")))
        val merged = mergeFinancesBankAccount(
            listOf(account),
            "a1",
            FinancesBankAccountDto(id = "b1", name = "Nómina", statementReminderEnabled = false),
        )
        assertFalse(merged.single().bankAccounts.single().statementReminderEnabled)
    }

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
    fun `partial already-imported review keeps its count and confirms the row occurrence`() {
        val partial = review(
            listOf(row(id = "new").copy(occurrence = 2)),
        ).copy(alreadyImportedCount = 2, alreadyImportedAll = false)
        val state = createReviewState(partial, "key-1")
        assertEquals(2, state.alreadyImportedCount)
        assertFalse(state.alreadyImportedAll)
        assertEquals(2, state.summary().alreadyImportedCount)
        assertEquals(1, state.rows.size)
        assertEquals(2, state.rows.single().occurrence)
        val body = buildConfirmBody(state)
        assertEquals(2, body.rows.single().occurrence)
    }

    @Test
    fun `all-already-imported extraction opens no review and exposes the count notice`() {
        val vm = FinancesViewModel()
        vm.openReview(
            review(emptyList()).copy(alreadyImportedCount = 4, alreadyImportedAll = true),
            "key-1",
        )
        assertNull(vm.review)
        assertEquals(4, vm.alreadyImportedAllCount)

        vm.setPickedFile(FinancesPickedFile("otro.csv", "text/csv", byteArrayOf(1)))
        assertNull(vm.alreadyImportedAllCount)

        vm.openReview(review(listOf(row())).copy(alreadyImportedCount = 1), "key-2")
        assertNotNull(vm.review)
        assertEquals(1, vm.review?.alreadyImportedCount)
        assertNull(vm.alreadyImportedAllCount)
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
    fun `loaded internal transfer rows normalize their nature to transfer`() {
        val state = createReviewState(
            review(listOf(row(categoryKey = "internal.transfer", nature = "one_off"))),
            "key-1",
        )
        assertEquals("internal.transfer", state.rows.single().categoryKey)
        assertEquals("transfer", state.rows.single().nature)
        assertTrue(state.canConfirm())
    }

    @Test
    fun `review progress counts checksum, blocking groups and individual rows`() {
        val base = createReviewState(
            review(
                listOf(
                    row(id = "r1", concept = "COMPRA MERCADONA"),
                    row(id = "r2", concept = "DINERS", categoryKey = null),
                ),
                checksumStatus = "mismatch",
                ackRequired = true,
            ),
            "key-progress",
        )
        assertEquals(FinancesReviewProgress(1, 3, 33), base.reviewProgress())
        val acknowledged = base.withAcknowledged(true)
        assertEquals(FinancesReviewProgress(2, 3, 67), acknowledged.reviewProgress())
        val fixed = acknowledged.withCategory("r2", "otros.varios")
        assertEquals(FinancesReviewProgress(3, 3, 100), fixed.reviewProgress())

        val individual = createReviewState(
            review(
                listOf(
                    row(id = "r1", concept = "BIZUM", categoryVariable = true),
                    row(id = "r2", concept = "BIZUM", categoryKey = null, categoryVariable = true),
                ),
            ),
            "key-progress-2",
        )
        assertEquals(FinancesReviewProgress(1, 2, 50), individual.reviewProgress())
        val resolved = individual.withCategory("r2", "otros.transferencias")
        assertEquals(FinancesReviewProgress(2, 2, 100), resolved.reviewProgress())
    }

    @Test
    fun `review draft roundtrip keeps rows, step, selections and expiry`() {
        val expires = "2099-01-01T00:00:00.000Z"
        val base = createReviewState(
            review(listOf(row(id = "r1", concept = "BIZUM A MARIA", categoryKey = "food.groceries"))).copy(
                tokenExpiresAt = expires,
            ),
            "key-draft",
        )
        val state = base
            .withAcknowledged(true)
            .withIndividualConcept(financesConceptKey(base.rows.single()))
            .withUpdatedRow("r1") { it.copy(beneficiary = "children") }
            .copy(step = FINANCES_REVIEW_STEP_INDIVIDUAL)

        val draft = state.toDraft(savedAt = 1234L)
        assertEquals(1, draft.version)
        assertEquals(1234L, draft.savedAt)
        assertEquals(expires, draft.tokenExpiresAt)
        assertEquals("key-draft", draft.idempotencyKey)
        assertEquals(1, draft.rows.size)

        val restored = draft.toReviewState()
        assertEquals(state.rows, restored.rows)
        assertEquals("children", restored.rows.single().beneficiary)
        assertEquals(FINANCES_REVIEW_STEP_INDIVIDUAL, restored.step)
        assertEquals(state.individualConcepts, restored.individualConcepts)
        assertTrue(restored.acknowledged)
        assertEquals(expires, restored.tokenExpiresAt)
        assertFalse(restored.submitting)
        assertNull(restored.result)
        assertFalse(restored.expired)
    }


    @Test
    fun `review starts at step 1 and advances only after blockers are resolved`() {
        val blocked = createReviewState(
            review(listOf(row(categoryKey = null, nature = null, recurring = null, costType = null, beneficiary = null, reimbursable = null))),
            "key-1",
        )
        assertEquals(FINANCES_REVIEW_STEP_BLOCKERS, blocked.step)
        assertTrue(blocked.hasBlockers())
        assertFalse(blocked.canContinue())
        val refused = blocked.withStep(FINANCES_REVIEW_STEP_CONFIRM)
        assertEquals(FINANCES_REVIEW_STEP_BLOCKERS, refused.step)
        assertTrue(refused.blockedNotice)

        val fixed = blocked.withCategory("r1", "food.groceries")
        assertFalse(fixed.hasBlockers())
        assertTrue(fixed.canContinue())
        val step2 = fixed.withStep(FINANCES_REVIEW_STEP_CONFIRM)
        assertEquals(FINANCES_REVIEW_STEP_CONFIRM, step2.step)
        assertFalse(step2.blockedNotice)

        val edited = step2.withUpdatedRow("r1") { it.copy(beneficiary = "children") }
        val back = edited.withStep(FINANCES_REVIEW_STEP_BLOCKERS)
        assertEquals(FINANCES_REVIEW_STEP_BLOCKERS, back.step)
        assertEquals("children", back.rows.single().beneficiary)
        assertEquals(buildConfirmBody(edited), buildConfirmBody(back))
        val again = back.withStep(FINANCES_REVIEW_STEP_CONFIRM)
        assertEquals(FINANCES_REVIEW_STEP_CONFIRM, again.step)
        assertEquals(buildConfirmBody(edited), buildConfirmBody(again))
    }

    @Test
    fun `blocking rows are rows missing category or required attributes and removal drops them`() {
        val state = createReviewState(
            review(
                listOf(
                    row(id = "complete", concept = "COMPLETA"),
                    row(id = "no-cat", concept = "SIN CATEGORIA", categoryKey = null),
                    row(id = "no-attrs", concept = "SIN ATRIBUTOS", beneficiary = null),
                ),
            ),
            "key-1",
        )
        assertEquals(listOf("no-cat", "no-attrs"), state.blockingRows().map { it.rowId })
        assertEquals(listOf("complete"), state.nonBlockingRows().map { it.rowId })

        val afterDrop = state.withRemovedRow("no-cat")
        assertEquals(listOf("no-attrs"), afterDrop.blockingRows().map { it.rowId })
        assertEquals(listOf("complete"), afterDrop.nonBlockingRows().map { it.rowId })
    }

    @Test
    fun `step two edits that create a blocker disable confirm and stay on step two until going back`() {
        val state = createReviewState(review(listOf(row())), "key-1")
            .withStep(FINANCES_REVIEW_STEP_CONFIRM)
        assertEquals(FINANCES_REVIEW_STEP_CONFIRM, state.step)
        val edited = state.withUpdatedRow("r1") { it.copy(categoryKey = null) }
        assertTrue(edited.hasBlockers())
        assertEquals(FINANCES_REVIEW_STEP_CONFIRM, edited.step)
        assertFalse(edited.canConfirm())
        assertEquals(listOf("r1"), edited.blockingRows().map { it.rowId })
        assertTrue(edited.nonBlockingRows().isEmpty())

        val back = edited.withStep(FINANCES_REVIEW_STEP_BLOCKERS)
        assertEquals(FINANCES_REVIEW_STEP_BLOCKERS, back.step)
        assertEquals(listOf("r1"), back.blockingRows().map { it.rowId })
    }

    @Test
    fun `checksum mismatch blocks continue until acknowledged and ok skips the ack`() {
        val mismatch = createReviewState(
            review(listOf(row()), checksumStatus = "mismatch", ackRequired = true),
            "key-1",
        )
        assertTrue(mismatch.blockers().ackMissing)
        assertFalse(mismatch.canContinue())
        assertTrue(mismatch.withStep(FINANCES_REVIEW_STEP_CONFIRM).blockedNotice)
        val acknowledged = mismatch.withAcknowledged(true)
        assertTrue(acknowledged.canContinue())
        assertEquals(FINANCES_REVIEW_STEP_CONFIRM, acknowledged.withStep(FINANCES_REVIEW_STEP_CONFIRM).step)

        val ok = createReviewState(review(listOf(row()), checksumStatus = "ok"), "key-2")
        assertFalse(ok.needsChecksumAck())
        assertFalse(ok.blockers().ackMissing)
        assertTrue(ok.canContinue())
    }

    @Test
    fun `summary reports rows to create omitted rules identical rows and confidence`() {
        val state = createReviewState(
            review(
                listOf(
                    row(id = "a", concept = "CAFE", matchedRuleId = null, confidence = "high"),
                    row(id = "b", concept = "CAFE", matchedRuleId = "rule-1", confidence = "medium"),
                    row(id = "c", concept = "COCHE", confidence = "low"),
                ),
            ).copy(droppedRows = 1, warnings = listOf("deterministic_fallback")),
            "key-1",
        )
        val afterDrop = state.withRemovedRow("c")
        val summary = afterDrop.summary()
        assertEquals(2, summary.selectedCount)
        assertEquals(3, summary.totalCount)
        assertEquals(2, summary.omittedCount)
        assertEquals(1, summary.learnRuleCount)
        assertEquals(1, summary.newRowCount)
        assertEquals(1, summary.matchedRuleCount)
        assertEquals(2, summary.identicalCount)
        assertEquals(1, summary.highCount)
        assertEquals(1, summary.mediumCount)
        assertEquals(0, summary.lowCount)
        assertTrue(financesReviewWarningText("deterministic_fallback", strings).contains("analizador determinista"))
        assertTrue(financesReviewWarningText("ai_rows_dropped:3", strings).contains("3"))
        assertEquals("model note", financesReviewWarningText("model note", strings))
        assertEquals(true, state.hasDeterministicFallbackWarning())
        assertEquals(false, state.copy(warnings = emptyList()).hasDeterministicFallbackWarning())
    }

    @Test
    fun `review failure returns to step 1 when blockers remain and a new review resets the step`() {
        val vm = FinancesViewModel()
        vm.openReview(review(listOf(row())), "key-1")
        vm.updateReview { it.withStep(FINANCES_REVIEW_STEP_CONFIRM) }
        assertEquals(FINANCES_REVIEW_STEP_CONFIRM, vm.review?.step)
        vm.reviewFailed("error", returnToBlockers = true)
        assertEquals(FINANCES_REVIEW_STEP_BLOCKERS, vm.review?.step)
        assertEquals(true, vm.review?.blockedNotice)
        vm.updateReview { it.withStep(FINANCES_REVIEW_STEP_CONFIRM) }
        vm.openReview(review(listOf(row(id = "r2"))), "key-2")
        assertEquals(FINANCES_REVIEW_STEP_BLOCKERS, vm.review?.step)
        assertEquals(false, vm.review?.blockedNotice)
    }

    @Test
    fun `movement filters validate dates and count active filters`() {
        val base = FinancesMovementFilters()
        assertTrue(base.isEmpty())
        assertTrue(financesFiltersValid(base))
        assertFalse(financesFiltersValid(base.copy(from = "2026-13-01")))
        assertFalse(financesFiltersValid(base.copy(from = "2026-12-01", to = "2026-11-01")))
        assertTrue(financesFiltersValid(base.copy(from = "2026-11-01", to = "2026-11-30")))
        val concept = base.copy(concept = "mercadona")
        assertEquals(1, concept.activeCount)
        assertTrue(concept.copy(concept = "").isEmpty())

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
    fun `finances errors map to actionable localized copy`() {
        assertEquals(
            "El fichero supera los 4 MB. Divídelo por meses o expórtalo en CSV.",
            financesErrorText(ApiException("payload_too_large", 413, reason = "file_too_large"), strings),
        )
        assertTrue(
            financesErrorText(ApiException("conflict", 409, reason = "review_expired"), strings)
                .contains("caducado"),
        )
        assertTrue(
            financesErrorText(ApiException("conflict", 409, detailsCode = "last_owner"), strings)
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
    fun `category breakdown groups leaf totals by catalogue group and keeps shares inside the category`() {
        val catalogue = FinancesCatalogueDto(
            groups = listOf(
                FinancesCatalogueGroupDto("food", "Alimentación", 1),
                FinancesCatalogueGroupDto("vehicle", "Vehículo", 2),
            ),
            leaves = listOf(
                FinancesCatalogueLeafDto("food.groceries", "food", "expense", "Supermercado", 1),
                FinancesCatalogueLeafDto("food.restaurants", "food", "expense", "Restaurantes", 2),
                FinancesCatalogueLeafDto("vehicle.fuel", "vehicle", "expense", "Combustible", 3),
            ),
        )
        val report = FinancesReportDto(
            personalTotalMinor = 4500,
            categoryGroups = listOf(
                FinancesReportCategoryGroupDto(
                    key = "food",
                    label = "Alimentación",
                    amountMinor = 4000,
                    movementCount = 2,
                    leaves = listOf(
                        FinancesReportCategoryTotalDto("food.groceries", "Supermercado", 3000, 1),
                        FinancesReportCategoryTotalDto("food.restaurants", "Restaurantes", 1000, 1),
                    ),
                ),
                FinancesReportCategoryGroupDto(
                    key = "vehicle",
                    label = "Vehículo",
                    amountMinor = 500,
                    movementCount = 1,
                    leaves = listOf(
                        FinancesReportCategoryTotalDto("vehicle.fuel", "Combustible", 500, 1),
                    ),
                ),
            ),
        )

        val groups = financesCategoryGroups(catalogue, report)
        assertEquals(listOf("food", "vehicle"), groups.map { it.key })
        val food = groups.first()
        assertEquals("Alimentación", food.label)
        assertEquals(4000L, food.totalMinor)
        assertEquals(4000.0 / 4500.0, food.share, 0.0001)
        assertEquals(listOf("food.groceries", "food.restaurants"), food.leaves.map { it.key })
        assertEquals(listOf(3000L, 1000L), food.leaves.map { it.amountMinor })
        assertEquals(listOf(0.75, 0.25), food.leaves.map { it.share })

        val detail = financesCategoryGroup(
            catalogue = catalogue,
            groupKey = "food",
            report = FinancesReportDto(
                personalTotalMinor = 4000,
                categoryGroups = listOf(
                    FinancesReportCategoryGroupDto(
                        key = "food",
                        label = "Alimentación",
                        amountMinor = 4000,
                        movementCount = 2,
                        leaves = listOf(
                            FinancesReportCategoryTotalDto("food.groceries", "Supermercado", 3000, 1),
                            FinancesReportCategoryTotalDto("food.restaurants", "Restaurantes", 1000, 1),
                        ),
                    ),
                ),
            ),
            allowedLeafKeys = setOf("food.groceries", "food.restaurants"),
            personalTotal = 4000,
        )
        requireNotNull(detail)
        assertEquals(4000L, detail.totalMinor)
        assertEquals(listOf(0.75, 0.25), detail.leaves.map { it.share })
    }

    @Test
    fun `category groups and leaves sort by absolute amount so refunds do not invert the order`() {
        val catalogue = FinancesCatalogueDto(
            groups = listOf(
                FinancesCatalogueGroupDto("food", "Alimentación", 1),
                FinancesCatalogueGroupDto("vehicle", "Vehículo", 2),
            ),
            leaves = listOf(
                FinancesCatalogueLeafDto("food.groceries", "food", "expense", "Supermercado", 1),
                FinancesCatalogueLeafDto("vehicle.fuel", "vehicle", "expense", "Combustible", 2),
                FinancesCatalogueLeafDto("vehicle.insurance", "vehicle", "expense", "Seguro", 3),
            ),
        )
        val report = FinancesReportDto(
            personalTotalMinor = 5000,
            categoryGroups = listOf(
                // Signed order would put the positive food group first; the
                // refund-heavy vehicle group is larger in magnitude.
                FinancesReportCategoryGroupDto(
                    key = "food",
                    label = "Alimentación",
                    amountMinor = 2000,
                    leaves = listOf(FinancesReportCategoryTotalDto("food.groceries", "Supermercado", 2000, 1)),
                ),
                FinancesReportCategoryGroupDto(
                    key = "vehicle",
                    label = "Vehículo",
                    amountMinor = -2500,
                    leaves = listOf(
                        FinancesReportCategoryTotalDto("vehicle.insurance", "Seguro", 500, 1),
                        FinancesReportCategoryTotalDto("vehicle.fuel", "Combustible", -3000, 1),
                    ),
                ),
            ),
        )

        val groups = financesCategoryGroups(catalogue, report)
        assertEquals(listOf("vehicle", "food"), groups.map { it.key })
        val vehicle = groups.first()
        assertEquals(-2500L, vehicle.totalMinor)
        assertEquals(-0.5, vehicle.share, 0.0001)
        assertEquals(listOf("vehicle.fuel", "vehicle.insurance"), vehicle.leaves.map { it.key })
        assertEquals(listOf(-3000L, 500L), vehicle.leaves.map { it.amountMinor })
    }

    @Test
    fun `category detail keeps all catalogue leaves with zero when a leaf has no movements`() {
        val catalogue = FinancesCatalogueDto(
            groups = listOf(FinancesCatalogueGroupDto("food", "Alimentación", 1)),
            leaves = listOf(
                FinancesCatalogueLeafDto("food.groceries", "food", "expense", "Supermercado", 1),
                FinancesCatalogueLeafDto("food.cafes", "food", "expense", "Cafeterías", 2),
            ),
        )
        val detail = financesCategoryGroup(
            catalogue = catalogue,
            groupKey = "food",
            report = FinancesReportDto(
                personalTotalMinor = 2000,
                categoryGroups = listOf(
                    FinancesReportCategoryGroupDto(
                        key = "food",
                        label = "Alimentación",
                        amountMinor = 2000,
                        movementCount = 1,
                        leaves = listOf(
                            FinancesReportCategoryTotalDto("food.groceries", "Supermercado", 2000, 1),
                        ),
                    ),
                ),
            ),
        )
        requireNotNull(detail)
        assertEquals(listOf(2000L, 0L), detail.leaves.map { it.amountMinor })
        assertEquals(listOf(1.0, 0.0), detail.leaves.map { it.share })
    }

    @Test
    fun `view model keeps the review in memory until discarded or confirmed`() {
        val vm = FinancesViewModel()
        vm.openReview(review(listOf(row())), "key-1")
        assertNotNull(vm.review)
        vm.updateReview { it.withCategory("r1", "food.cafes") }
        assertEquals("food.cafes", vm.review?.rows?.single()?.categoryKey)
        vm.clearReview()
        assertNull(vm.review)
    }

    @Test
    fun `extract needs the shared account, the bank account and a file from a writer`() {
        val account = FinancesAccountDto(id = "a1", name = "Familia")
        val bank = FinancesBankAccountDto(id = "b1", name = "Nómina")
        assertTrue(financesCanExtract(account, bank, hasFile = true, viewer = false, extracting = false))
        assertFalse(financesCanExtract(null, bank, hasFile = true, viewer = false, extracting = false))
        assertFalse(financesCanExtract(account, null, hasFile = true, viewer = false, extracting = false))
        assertFalse(financesCanExtract(account, bank, hasFile = false, viewer = false, extracting = false))
        assertFalse(financesCanExtract(account, bank, hasFile = true, viewer = true, extracting = false))
        assertFalse(financesCanExtract(account, bank, hasFile = true, viewer = false, extracting = true))
    }

    @Test
    fun `selecting an account keeps the shared account selection synced`() {
        val vm = FinancesViewModel()
        vm.accounts = listOf(
            FinancesAccountDto(id = "a1", name = "Familia"),
            FinancesAccountDto(id = "a2", name = "Ahorros"),
        )
        vm.selectAccount("a2")
        assertEquals("a2", vm.selectedAccountId)
        assertEquals("Ahorros", vm.selectedAccount?.name)
    }

    @Test
    fun `creating an account selects it as owned and adding a bank account refreshes its list`() {
        val vm = FinancesViewModel()
        vm.accounts = listOf(FinancesAccountDto(id = "a1", name = "Familia", role = "owner"))
        vm.selectedAccountId = "a1"
        vm.applyCreatedAccount(
            FinancesAccountDto(id = "a2", name = "Personal", baseCurrency = "USD"),
        )
        assertEquals("a2", vm.selectedAccountId)
        assertEquals("owner", vm.selectedAccount?.effectiveRole)
        assertEquals(listOf("a1", "a2"), vm.accounts.map { it.id })

        vm.applyCreatedBankAccount("a2", FinancesBankAccountDto(id = "b2", name = "Nómina"))
        assertEquals(listOf("b2"), vm.accounts.first { it.id == "a2" }.bankAccounts.map { it.id })
        vm.applyCreatedBankAccount("a2", FinancesBankAccountDto(id = "b3", name = "Ahorro"))
        assertEquals(listOf("b2", "b3"), vm.accounts.first { it.id == "a2" }.bankAccounts.map { it.id })
        // Replacing an existing bank id does not duplicate it.
        vm.applyCreatedBankAccount("a2", FinancesBankAccountDto(id = "b2", name = "Nómina 2"))
        assertEquals(listOf("Nómina 2", "Ahorro"), vm.accounts.first { it.id == "a2" }.bankAccounts.map { it.name })
    }

    @Test
    fun `only owners and members can add bank accounts`() {
        val owner = FinancesAccountDto(id = "a1", name = "Familia", role = "owner")
        val member = FinancesAccountDto(id = "a2", name = "Compartida", role = "member")
        val viewer = FinancesAccountDto(id = "a3", name = "Solo lectura", role = "viewer")
        assertTrue(financesCanAddBankAccount(owner))
        assertTrue(financesCanAddBankAccount(member))
        assertFalse(financesCanAddBankAccount(viewer))
        assertFalse(financesCanAddBankAccount(null))
    }

    @Test
    fun `account and bank account validators reject malformed input`() {
        assertTrue(financesValidAccountName("Familia"))
        assertFalse(financesValidAccountName("   "))
        assertFalse(financesValidAccountName("x".repeat(81)))
        assertTrue(financesValidCurrency("eur"))
        assertFalse(financesValidCurrency("EU"))
        assertFalse(financesValidCurrency("EURO"))
        assertTrue(financesValidIbanLast4(""))
        assertTrue(financesValidIbanLast4("4a2B"))
        assertFalse(financesValidIbanLast4("123"))
        assertFalse(financesValidIbanLast4("12-4"))
        assertTrue(financesValidBankName("Nómina"))
        assertFalse(financesValidBankName("  "))
        assertEquals("Ahorro", financesBankKindLabel("savings", strings))
        assertEquals("Tarjeta", financesBankKindLabel("card", strings))
        assertEquals("Efectivo", financesBankKindLabel("cash", strings))
        assertEquals("Corriente", financesBankKindLabel("checking", strings))
        assertTrue(
            financesErrorText(ApiException("validation_failed", 400, reason = "currency_not_enabled"), strings)
                .contains("moneda"),
        )
    }

    @Test
    fun `reset confirmation requires the exact trimmed group name and reports counts`() {
        assertTrue(financesResetConfirmationMatches("Familia", "Familia"))
        assertTrue(financesResetConfirmationMatches("Familia", "  Familia "))
        assertFalse(financesResetConfirmationMatches("Familia", "familia"))
        assertFalse(financesResetConfirmationMatches("Familia", "Casa"))
        assertFalse(financesResetConfirmationMatches("", ""))
        assertEquals(
            "Datos importados eliminados: 38 movimientos y 3 importaciones borrados.",
            financesResetSuccessText(
                FinancesResetAccountResponse("a1", FinancesResetDeletedDto(38, 3)),
                strings,
            ),
        )
        assertEquals(
            "El nombre del grupo no coincide.",
            financesErrorText(
                ApiException("validation_failed", 400, reason = "confirmation_mismatch"),
                strings,
            ),
        )
    }

    @Test
    fun `clearing imported data empties the cached imports of the selected group and keeps accounts`() {
        val vm = FinancesViewModel()
        val account = FinancesAccountDto(
            id = "a1",
            name = "Familia",
            role = "owner",
            bankAccounts = listOf(FinancesBankAccountDto(id = "b1", name = "Nómina")),
        )
        vm.accounts = listOf(account)
        vm.selectedAccountId = "a1"
        vm.imports = listOf(
            FinancesImportDto(id = "i1", accountId = "a1"),
            FinancesImportDto(id = "i2", accountId = "a1"),
        )
        vm.members = listOf(
            com.rferic.zero27apps.data.FinancesMemberDto(id = "m1", role = "owner", userId = "u1"),
        )
        vm.applyImportedDataCleared("a1")
        assertTrue(vm.imports.isEmpty())
        assertEquals(listOf("a1"), vm.accounts.map { it.id })
        assertEquals(listOf("b1"), vm.accounts.single().bankAccounts.map { it.id })
        assertEquals(1, vm.members.size)
        // Clearing a different account leaves the current cache alone.
        vm.imports = listOf(FinancesImportDto(id = "i3", accountId = "a1"))
        vm.applyImportedDataCleared("a-other")
        assertEquals(listOf("i3"), vm.imports.map { it.id })
    }

    @Test
    fun `last twelve months range covers twelve calendar months ending in the current month`() {
        assertEquals(
            "2026-01-01" to "2026-12-31",
            financesLastTwelveMonthsRange(java.time.LocalDate.of(2026, 12, 17)),
        )
        assertEquals(
            "2026-03-01" to "2027-02-28",
            financesLastTwelveMonthsRange(java.time.LocalDate.of(2027, 2, 10)),
        )
        assertEquals(
            "2027-03-01" to "2028-02-29",
            financesLastTwelveMonthsRange(java.time.LocalDate.of(2028, 2, 10)),
        )
    }

    @Test
    fun `monthly trend orders groups consistently and keeps positive segments for stacking`() {
        val trend = financesMonthlyTrend(
            listOf(
                FinancesReportMonthlyCategoryDto(
                    month = "2026-01",
                    totalMinor = 5000,
                    byGroup = listOf(
                        FinancesReportMonthlyCategoryGroupDto("food", 3000, 1),
                        FinancesReportMonthlyCategoryGroupDto("vehicle", 2000, 1),
                    ),
                ),
                FinancesReportMonthlyCategoryDto(
                    month = "2026-02",
                    totalMinor = -500,
                    byGroup = listOf(
                        FinancesReportMonthlyCategoryGroupDto("food", 4000, 1),
                        FinancesReportMonthlyCategoryGroupDto("vehicle", -4500, 1),
                    ),
                ),
                FinancesReportMonthlyCategoryDto(month = "2026-03", totalMinor = 0),
            ),
        )
        assertFalse(trend.empty)
        assertEquals(listOf("food", "vehicle"), trend.groupOrder)
        assertEquals(5000L, trend.maxStackMinor)
        assertEquals(listOf("2026-01", "2026-02", "2026-03"), trend.months.map { it.month })
        assertEquals(listOf("food"), trend.months[1].segments.map { it.key })
        assertEquals(4000L, trend.months[1].segments.single().amountMinor)
        assertEquals(4000L, trend.months[1].stackTotalMinor)

        val empty = financesMonthlyTrend(
            listOf(FinancesReportMonthlyCategoryDto(month = "2026-01", totalMinor = 0)),
        )
        assertTrue(empty.empty)
        assertTrue(financesMonthlyTrend(emptyList()).empty)
    }

    @Test
    fun `bulk preview helpers gate the rule checkbox and build the success notice`() {
        val single = com.rferic.zero27apps.data.FinancesMovementBulkResultDto(
            matchedCount = 3,
            distinctConcepts = 1,
            learnRulePossible = true,
        )
        assertTrue(financesBulkCanLearnRule(single))
        assertEquals(
            "3 movimientos actualizados. La regla se ha actualizado.",
            financesBulkSuccessText(single.copy(updatedCount = 3, ruleUpdated = true), strings),
        )
        val multiple = single.copy(distinctConcepts = 2, learnRulePossible = false)
        assertFalse(financesBulkCanLearnRule(multiple))
        val zero = single.copy(matchedCount = 0, distinctConcepts = 0, learnRulePossible = false)
        assertFalse(financesBulkCanLearnRule(zero))
        assertEquals(
            "Ningún movimiento coincide con estos filtros.",
            financesBulkSuccessText(zero, strings),
        )
        assertTrue(com.rferic.zero27apps.data.FinancesBulkChanges().isEmpty)
        assertFalse(com.rferic.zero27apps.data.FinancesBulkChanges(categoryKey = "home.goods").isEmpty)
        assertFalse(com.rferic.zero27apps.data.FinancesBulkChanges(clearEnvelope = true).isEmpty)
    }

    @Test
    fun `refreshAccounts reloads accounts and envelopes and preselects the requested account`() = runTest {
        val engine = MockEngine { request ->
            val body = when (request.url.encodedPath) {
                "/api/v1/finances/accounts" ->
                    """
                    {"accounts":[{"id":"a1","name":"Familia","base_currency":"EUR","role":"owner",
                      "bank_accounts":[{"id":"b1","name":"Nómina"}]},
                     {"id":"a2","name":"Personal","base_currency":"USD","role":"owner",
                      "bank_accounts":[{"id":"b2","name":"Ahorro"}]}]}
                    """
                "/api/v1/finances/envelopes" ->
                    """{"envelopes":[{"id":"e2","account_id":"a2","name":"Casa","color_slot":"teal"}]}"""
                else -> error("unexpected path ${request.url.encodedPath}")
            }
            respond(
                content = body,
                status = HttpStatusCode.OK,
                headers = headersOf(HttpHeaders.ContentType, "application/json"),
            )
        }
        val api = ApiClient("https://example.test", engine, { "token" }, { RefreshResult.Rejected })
        val vm = FinancesViewModel()
        vm.accounts = listOf(FinancesAccountDto(id = "a1", name = "Familia", role = "owner"))
        vm.selectedAccountId = "a1"
        vm.refreshAccounts(api, selectAccountId = "a2")
        assertEquals("a2", vm.selectedAccountId)
        assertEquals(listOf("b2"), vm.selectedAccount?.bankAccounts?.map { it.id })
        assertEquals(listOf("e2"), vm.envelopes.map { it.id })
        assertEquals(listOf("a1", "a2"), vm.accounts.map { it.id })
    }

    @Test
    fun `module entry stays on the group chooser and the bank filter resets per group`() {
        val vm = FinancesViewModel()
        val banksA = listOf(
            FinancesBankAccountDto(id = "b1", name = "Nómina"),
            FinancesBankAccountDto(id = "b2", name = "Ahorro"),
        )
        vm.accounts = listOf(
            FinancesAccountDto(id = "a1", name = "Familia", role = "owner", bankAccounts = banksA),
            FinancesAccountDto(
                id = "a2",
                name = "Personal",
                role = "owner",
                bankAccounts = listOf(FinancesBankAccountDto(id = "b3", name = "Cuenta única")),
            ),
        )
        assertNull("the module root starts on the group chooser", vm.selectedAccount)
        vm.selectAccount("a1")
        assertEquals("a1", vm.selectedAccount?.id)
        vm.selectBankAccount("b2")
        assertEquals("b2", vm.selectedBankAccount?.id)
        vm.selectBankAccount("unknown")
        assertNull(vm.selectedBankAccount)
        vm.selectBankAccount("b1")
        assertEquals("b1", vm.selectedBankAccountId)

        vm.selectAccount("a2")
        assertNull("changing group resets the bank filter", vm.selectedBankAccountId)
        vm.selectBankAccount("b3")
        assertNull("a single bank account never applies a filter", vm.selectedBankAccountId)

        vm.selectAccount("a1")
        vm.selectBankAccount("b1")
        vm.leaveGroup()
        assertNull(vm.selectedAccountId)
        assertNull(vm.selectedBankAccountId)
    }

    @Test
    fun `refreshDefaultCurrency reads the instance default`() = runTest {
        val engine = MockEngine {
            respond(
                content = """{"default":"gbp","currencies":[{"code":"GBP","enabled":true,"isDefault":true}]}""",
                status = HttpStatusCode.OK,
                headers = headersOf(HttpHeaders.ContentType, "application/json"),
            )
        }
        val api = ApiClient("https://example.test", engine, { "token" }, { RefreshResult.Rejected })
        val vm = FinancesViewModel()
        vm.refreshDefaultCurrency(api)
        assertEquals("GBP", vm.defaultCurrency)
    }

    @Test
    fun `concept grouping uses normalised concept and direction and keeps totals and worst confidence`() {
        val state = createReviewState(
            review(
                listOf(
                    row(id = "a", concept = "COMPRA MERCADONA", normalizedConcept = "mercadona", amountMinor = -1000, confidence = "high"),
                    row(id = "b", concept = "MERCADONA S.L.", normalizedConcept = "mercadona", amountMinor = -2500, confidence = "low"),
                    row(
                        id = "c",
                        concept = "ABONO MERCADONA",
                        normalizedConcept = "mercadona",
                        direction = "credit",
                        amountMinor = 500,
                        categoryKey = "income.refund",
                        confidence = "medium",
                    ),
                ),
            ),
            "key-1",
        )
        val groups = state.conceptGroups()
        assertEquals(2, groups.size)
        val debit = groups.first { it.key == "debit:mercadona" }
        assertEquals("COMPRA MERCADONA", debit.concept)
        assertEquals(2, debit.count)
        assertEquals(-3500L, debit.totalMinor)
        assertEquals("low", debit.worstConfidence)
        assertEquals(1, debit.highCount)
        assertEquals(1, debit.lowCount)
        val credit = groups.first { it.key == "credit:mercadona" }
        assertEquals(1, credit.count)
        assertEquals(500L, credit.totalMinor)
        assertEquals("medium", credit.worstConfidence)
        assertEquals("credit", state.rows.first { it.rowId == "c" }.direction)
        assertEquals("mercadona", state.rows.first { it.rowId == "c" }.normalizedConcept)
    }

    @Test
    fun `one step 1 concept card resolves every occurrence of the concept`() {
        val missing = row(id = "r1", concept = "SIN CATEGORIA", categoryKey = null, nature = null, recurring = null, costType = null, beneficiary = null, reimbursable = null)
        val missing2 = row(id = "r2", concept = "SIN CATEGORIA", categoryKey = null, nature = null, recurring = null, costType = null, beneficiary = null, reimbursable = null)
        val state = createReviewState(review(listOf(missing, missing2)), "key-1")
        val key = financesConceptKey(state.rows.first())
        assertEquals(1, state.blockingConcepts().size)
        assertTrue(state.hasBlockers())
        assertFalse(state.canContinue())
        val resolved = state.withConceptCategory(key, "food.groceries")
        assertTrue(resolved.rows.all { it.categoryKey == "food.groceries" })
        assertFalse(resolved.hasBlockers())
        assertTrue(resolved.canContinue())
        val edited = resolved.withUpdatedConcept(key) { it.copy(beneficiary = "children") }
        assertTrue(edited.rows.all { it.beneficiary == "children" })
    }

    @Test
    fun `mixed proposals block until applied to all or resolved individually in step 3`() {
        val first = row(id = "r1", categoryKey = "food.groceries")
        val second = row(id = "r2", categoryKey = "vehicle.fuel")
        val base = createReviewState(review(listOf(first, second)), "key-1")
        val key = financesConceptKey(base.rows.first())
        assertEquals(1, base.blockers().mixedProposal)
        assertTrue(base.hasBlockers())
        val applied = base.withAppliedConceptClassification(key, "r1")
        assertTrue(applied.rows.all { it.categoryKey == "food.groceries" })
        assertFalse(applied.hasBlockers())

        val individual = base.withIndividualConcept(key)
        assertFalse(individual.hasBlockers())
        assertTrue(individual.needsIndividualStep())
        val step2 = individual.withStep(FINANCES_REVIEW_STEP_CONFIRM)
        assertEquals(FINANCES_REVIEW_STEP_CONFIRM, step2.step)
        assertEquals(3, step2.reviewStepTotal())
        val step3 = step2.withStep(FINANCES_REVIEW_STEP_INDIVIDUAL)
        assertEquals(FINANCES_REVIEW_STEP_INDIVIDUAL, step3.step)
        assertTrue(buildConfirmBody(step3).rows.all { it.learnRule == false })
        val returned = step3.withReturnedConcept(key)
        assertEquals(FINANCES_REVIEW_STEP_BLOCKERS, returned.step)
        assertTrue(returned.blockedNotice)
        assertEquals(1, returned.blockers().mixedProposal)
    }

    @Test
    fun `step 2 concept edits apply to all rows and one rule is counted per concept`() {
        val first = row(id = "r1", occurredOn = "2026-11-03", amountMinor = -1000)
        val second = row(id = "r2", occurredOn = "2026-11-04", amountMinor = -2000)
        val state = createReviewState(review(listOf(first, second)), "key-1")
        val key = financesConceptKey(state.rows.first())
        val edited = state
            .withStep(FINANCES_REVIEW_STEP_CONFIRM)
            .withUpdatedConcept(key) { it.copy(beneficiary = "children", envelopeId = "e1") }
        assertTrue(edited.rows.all { it.beneficiary == "children" && it.envelopeId == "e1" })
        val summary = edited.summary()
        assertEquals(1, summary.conceptCount)
        assertEquals(2, summary.selectedCount)
        assertEquals(-3000L, summary.selectedTotalMinor)
        assertEquals(1, summary.learnRuleCount)
        assertEquals(0, summary.individualCount)
        assertTrue(buildConfirmBody(edited).rows.all { it.learnRule == true && it.beneficiary == "children" })
    }

    @Test
    fun `existing matched rule does not re-learn by default and can be updated once`() {
        val state = createReviewState(
            review(listOf(row(id = "r1", matchedRuleId = "rule-1"), row(id = "r2", matchedRuleId = "rule-1"))),
            "key-1",
        )
        assertTrue(state.rows.all { !it.learnRule })
        assertEquals(0, state.summary().learnRuleCount)
        assertEquals(1, state.summary().matchedRuleCount)
        val updated = state.toggleConceptLearnRule(financesConceptKey(state.rows.first()))
        assertTrue(updated.rows.all { it.learnRule })
        assertEquals(1, updated.summary().learnRuleCount)
        assertTrue(buildConfirmBody(updated).rows.all { it.learnRule == true })
    }

    @Test
    fun `no-record concept moves to step 3 and toggling back preserves concept edits`() {
        val first = row(id = "r1", amountMinor = -1000)
        val second = row(id = "r2", amountMinor = -2000)
        val key = financesConceptKey(createReviewState(review(listOf(first)), "k").rows.first())
        val base = createReviewState(review(listOf(first, second)), "key-1")
            .withStep(FINANCES_REVIEW_STEP_CONFIRM)
            .withUpdatedConcept(key) { it.copy(beneficiary = "children") }
        val noRecord = base.toggleConceptLearnRule(key)
        assertTrue(noRecord.rows.all { !it.learnRule })
        assertTrue(noRecord.needsIndividualStep())
        assertEquals(3, noRecord.reviewStepTotal())
        val step3 = noRecord.withStep(FINANCES_REVIEW_STEP_INDIVIDUAL)
        assertEquals(FINANCES_REVIEW_STEP_INDIVIDUAL, step3.step)
        assertTrue(buildConfirmBody(step3).rows.all { it.learnRule == false })
        val edited = step3.withUpdatedRow("r1") { it.copy(categoryKey = "vehicle.fuel") }
        assertEquals("vehicle.fuel", edited.rows.first { it.rowId == "r1" }.categoryKey)
        assertEquals("children", edited.rows.first { it.rowId == "r1" }.beneficiary)
        val back = edited.withStep(FINANCES_REVIEW_STEP_CONFIRM)
        assertEquals("vehicle.fuel", back.rows.first { it.rowId == "r1" }.categoryKey)
        val again = back.withStep(FINANCES_REVIEW_STEP_INDIVIDUAL)
        assertEquals("vehicle.fuel", again.rows.first { it.rowId == "r1" }.categoryKey)

        val consistent = base
            .toggleConceptLearnRule(key)
            .withStep(FINANCES_REVIEW_STEP_INDIVIDUAL)
            .toggleConceptLearnRule(key)
        assertEquals(FINANCES_REVIEW_STEP_CONFIRM, consistent.step)
        assertTrue(consistent.rows.all { it.learnRule && it.beneficiary == "children" })
    }

    @Test
    fun `step 3 is skipped when no concept needs individual review`() {
        val state = createReviewState(review(listOf(row())), "key-1")
            .withStep(FINANCES_REVIEW_STEP_CONFIRM)
        assertFalse(state.needsIndividualStep())
        assertEquals(2, state.reviewStepTotal())
        assertEquals(FINANCES_REVIEW_STEP_CONFIRM, state.withStep(FINANCES_REVIEW_STEP_INDIVIDUAL).step)
        assertTrue(state.canConfirm())
    }

    @Test
    fun `variable concepts go to step 3 and validate only selected movements without learning`() {
        val missing = row(
            id = "r1",
            concept = "BIZUM A MARIA",
            normalizedConcept = "bizum a maria",
            categoryVariable = true,
            categoryKey = null,
            nature = null,
            recurring = null,
            costType = null,
            beneficiary = null,
            reimbursable = null,
        )
        val complete = row(
            id = "r2",
            concept = "BIZUM A MARIA",
            normalizedConcept = "bizum a maria",
            categoryVariable = true,
        )
        val base = createReviewState(review(listOf(missing, complete)), "key-1")
        assertTrue(base.rows.all { !it.learnRule })
        assertFalse(base.hasBlockers())
        assertTrue(base.canContinue())
        assertEquals(1, base.invalidIndividualRows().size)
        assertTrue(base.needsIndividualStep())
        val step2 = base.withStep(FINANCES_REVIEW_STEP_CONFIRM)
        assertTrue(step2.canContinueToIndividual())
        val step3 = step2.withStep(FINANCES_REVIEW_STEP_INDIVIDUAL)
        assertEquals(FINANCES_REVIEW_STEP_INDIVIDUAL, step3.step)
        assertFalse(step3.canConfirm())
        val resolved = step3.withCategory("r1", "food.groceries")
        assertTrue(resolved.canConfirm())
        assertTrue(buildConfirmBody(resolved).rows.all { it.learnRule == false })
        val excluded = resolved.withSelected("r1", false)
        assertEquals(listOf("r2"), excluded.individualStepRows().map { it.rowId })
        assertEquals(listOf("r2"), buildConfirmBody(excluded).rows.map { it.rowId })
    }

    @Test
    fun `debit and credit concept decisions stay independent`() {
        val debit = row(id = "r1", concept = "COMPRA MERCADONA", normalizedConcept = "compra mercadona")
        val credit = row(
            id = "r2",
            concept = "ABONO MERCADONA",
            normalizedConcept = "compra mercadona",
            direction = "credit",
            amountMinor = 500,
            categoryKey = "income.refund",
        )
        val base = createReviewState(review(listOf(debit, credit)), "key-1")
        val debitKey = financesConceptKey(base.rows.first { it.rowId == "r1" })
        val creditKey = financesConceptKey(base.rows.first { it.rowId == "r2" })
        assertTrue(debitKey != creditKey)
        val edited = base.withUpdatedConcept(debitKey) { it.copy(beneficiary = "children") }
        assertEquals("children", edited.rows.first { it.rowId == "r1" }.beneficiary)
        assertEquals("household", edited.rows.first { it.rowId == "r2" }.beneficiary)
    }

    @Test
    fun `subscription coherence is enforced on rows, edits, copies and confirm payloads`() {
        val contradictory = createReviewState(
            review(
                listOf(
                    row(
                        id = "r1",
                        concept = "NETFLIX",
                        categoryKey = "leisure.subscriptions",
                        nature = "subscription",
                        recurring = "no",
                        costType = "variable",
                    ),
                ),
            ),
            "key-1",
        )
        assertEquals("yes", contradictory.rows.single().recurring)
        assertEquals("fixed", contradictory.rows.single().costType)

        val regular = createReviewState(
            review(listOf(row(id = "r1", concept = "NETFLIX", nature = "one_off", recurring = "no", costType = "variable"))),
            "key-1",
        )
        val subscribed = regular.withUpdatedRow("r1") { it.copy(nature = "subscription") }
        assertEquals("yes", subscribed.rows.single().recurring)
        assertEquals("fixed", subscribed.rows.single().costType)

        // Contradictory values against a subscription are normalised away.
        val attempted = subscribed.withUpdatedRow("r1") { it.copy(recurring = "no", costType = "variable") }
        assertEquals("subscription", attempted.rows.single().nature)
        assertEquals("yes", attempted.rows.single().recurring)
        assertEquals("fixed", attempted.rows.single().costType)

        // Leaving subscription unlocks the values and preserves them.
        val unlocked = attempted.withUpdatedRow("r1") { it.copy(nature = "one_off") }
        val varied = unlocked.withUpdatedRow("r1") { it.copy(recurring = "no", costType = "variable") }
        assertEquals("one_off", varied.rows.single().nature)
        assertEquals("no", varied.rows.single().recurring)
        assertEquals("variable", varied.rows.single().costType)

        val copied = varied.withUpdatedConcept(financesConceptKey(varied.rows.single())) { row ->
            row.copy(nature = "subscription", recurring = "no", costType = "variable")
        }
        assertEquals("yes", copied.rows.single().recurring)
        assertEquals("fixed", copied.rows.single().costType)
        val body = buildConfirmBody(copied)
        assertEquals("subscription", body.rows.single().nature)
        assertEquals("yes", body.rows.single().recurring)
        assertEquals("fixed", body.rows.single().costType)
    }

    @Test
    fun `subscription display labels show implied recurrence and cost type`() {
        val state = createReviewState(
            review(
                listOf(
                    row(nature = "subscription", recurring = "no", costType = "variable"),
                    row(id = "r2", nature = "one_off", recurring = "yes", costType = "variable"),
                ),
            ),
            "key-1",
        )
        val subscription = state.rows.first { it.rowId == "r1" }
        assertEquals(strings.financesYesSubscription, financesRecurringDisplayLabel(subscription, strings))
        assertEquals(strings.financesFixedSubscription, financesCostTypeDisplayLabel(subscription, strings))
        val regular = state.rows.first { it.rowId == "r2" }
        assertEquals(strings.financesYes, financesRecurringDisplayLabel(regular, strings))
        assertEquals(strings.financesVariable, financesCostTypeDisplayLabel(regular, strings))
    }

    @Test
    fun `category search filters accent and case insensitively and hides empty groups`() {
        val catalogue = FinancesCatalogueDto(
            locale = "es",
            groups = listOf(
                FinancesCatalogueGroupDto(key = "food", label = "Alimentación", colorSlot = "amber", icon = "bowl"),
                FinancesCatalogueGroupDto(key = "trabajo", label = "Trabajo", colorSlot = "violet", icon = "briefcase"),
            ),
            leaves = listOf(
                FinancesCatalogueLeafDto(key = "food.groceries", groupKey = "food", label = "Supermercado", icon = "shopping-cart"),
                FinancesCatalogueLeafDto(key = "food.meals", groupKey = "food", label = "Comidas", icon = "utensils"),
                FinancesCatalogueLeafDto(key = "trabajo.training", groupKey = "trabajo", label = "Formación", icon = "graduation-cap"),
            ),
        )
        val byLeaf = financesFilterCatalogue(catalogue, "FORMACION")
        assertEquals(listOf("trabajo"), byLeaf.map { it.group.key })
        assertEquals(listOf("trabajo.training"), byLeaf.single().leaves.map { it.key })

        val byAccent = financesFilterCatalogue(catalogue, "alimentacion")
        assertEquals(listOf("food"), byAccent.map { it.group.key })
        assertEquals(2, byAccent.single().leaves.size)

        val byKey = financesFilterCatalogue(catalogue, "TRABAJO.")
        assertEquals(listOf("trabajo"), byKey.map { it.group.key })
        assertTrue(financesFilterCatalogue(catalogue, "zzz").isEmpty())
        assertEquals(2, financesFilterCatalogue(catalogue, "").size)
        assertEquals("sin categoría", strings.financesNoCategory.lowercase())
    }

    @Test
    fun `derived review state is computed once per snapshot and reused by every helper`() {
        val state = createReviewState(
            review(
                listOf(
                    row(id = "r1", concept = "UNO"),
                    row(id = "r2", concept = "DOS", categoryVariable = true),
                ),
            ),
            "key-1",
        )
        val derived = state.derived
        assertSame(derived, state.derived)
        assertSame(derived.statuses, state.conceptStatuses())
        assertSame(derived.groups, state.conceptGroups())
        assertSame(derived.blockingGroups, state.blockingConcepts())
        assertSame(derived.confirmableGroups, state.confirmableConcepts())
        assertSame(derived.selectedGroups, state.selectedConceptGroups())
        assertSame(derived.individualStepGroups, state.individualStepGroups())
        assertSame(derived.individualStepRows, state.individualStepRows())
        assertSame(derived.invalidIndividualRows, state.invalidIndividualRows())
        assertSame(derived.blockingRows, state.blockingRows())
        assertSame(derived.nonBlockingRows, state.nonBlockingRows())
        assertSame(derived.blockers, state.blockers())
        assertSame(derived.summary, state.summary())

        repeat(5) {
            state.conceptStatuses()
            state.conceptGroups()
            state.blockingConcepts()
            state.confirmableConcepts()
            state.blockingRows()
            state.nonBlockingRows()
            state.blockers()
            state.summary()
            state.reviewStepTotal()
            state.needsIndividualStep()
            state.canConfirm()
            state.canContinue()
        }
        assertSame(derived, state.derived)
        assertEquals(3, state.reviewStepTotal())
        assertTrue(state.needsIndividualStep())
        assertEquals(2, state.summary().conceptCount)
        assertEquals(1, state.summary().individualConceptCount)

        val copied = state.withStep(FINANCES_REVIEW_STEP_CONFIRM)
        assertNotSame(derived, copied.derived)
        assertSame(copied.derived.groups, copied.conceptGroups())
        val edited = state.withUpdatedRow("r1") { it.copy(beneficiary = "children") }
        assertNotSame(derived, edited.derived)
    }
}
