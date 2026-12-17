package com.rferic.zero27apps.ui.screens

import com.rferic.zero27apps.data.FinancesBudgetAlertDto
import com.rferic.zero27apps.data.FinancesBudgetProgressDto
import com.rferic.zero27apps.data.FinancesCatalogueDto
import com.rferic.zero27apps.data.FinancesCatalogueGroupDto
import com.rferic.zero27apps.data.FinancesExtractionRunner
import com.rferic.zero27apps.ui.i18n.AppStrings
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class FinancesBudgetsStateTest {
    private val strings = AppStrings.es

    private val catalogue = FinancesCatalogueDto(
        groups = listOf(
            FinancesCatalogueGroupDto("home", "Hogar", 1, "teal", "house"),
            FinancesCatalogueGroupDto("food", "Alimentación", 2, "amber", "utensils"),
            FinancesCatalogueGroupDto("leisure", "Ocio", 3, "violet", "sparkles"),
            FinancesCatalogueGroupDto("banca", "Ahorro e inversión", 4, "sky", "piggy-bank"),
            FinancesCatalogueGroupDto("trabajo", "Trabajo", 5, "indigo", "briefcase"),
        ),
    )

    @Test
    fun `allows only personal spending groups and offers unused allowed groups`() {
        assertEquals(10, FINANCES_BUDGET_GROUP_KEYS.size)
        assertTrue(financesBudgetGroupAllowed("food"))
        assertTrue(financesBudgetGroupAllowed("otros"))
        assertFalse(financesBudgetGroupAllowed("banca"))
        assertFalse(financesBudgetGroupAllowed("trabajo"))
        assertFalse(financesBudgetGroupAllowed("income"))
        assertFalse(financesBudgetGroupAllowed("internal"))
        val choices = financesBudgetGroupChoices(
            catalogue,
            listOf(FinancesBudgetProgressDto(groupKey = "food")),
        )
        assertEquals(listOf("home", "leisure"), choices.map { it.key })
    }

    @Test
    fun `labels groups, statuses, spent and remaining amounts in the profile locale`() {
        assertEquals("Alimentación", financesBudgetGroupLabel("food", catalogue, strings))
        assertEquals("Ocio", financesBudgetGroupLabel("leisure", FinancesCatalogueDto(), strings))
        assertEquals("Aviso", financesBudgetStatusLabel("warning", strings))
        assertEquals("Superado", financesBudgetStatusLabel("exceeded", strings))
        assertEquals("En rango", financesBudgetStatusLabel("ok", strings))

        val budget = FinancesBudgetProgressDto(
            groupKey = "food",
            month = "2026-12",
            amountMinor = 50000,
            spentMinor = 42500,
            remainingMinor = 7500,
            percent = 85,
            status = "warning",
        )
        assertEquals("Gastado 425,00\u00a0€ de 500,00\u00a0€", financesBudgetSpentText(budget, "EUR", "es", strings))
        assertEquals("Restante: 75,00\u00a0€", financesBudgetRemainingText(budget, "EUR", "es", strings))
        val over = budget.copy(spentMinor = 52000, remainingMinor = -2000, percent = 104, status = "exceeded")
        assertEquals("Excedido en 20,00\u00a0€", financesBudgetRemainingText(over, "EUR", "es", strings))
    }

    @Test
    fun `alert line names the group and status and the bar fraction is clamped`() {
        val alert = FinancesBudgetAlertDto(
            groupKey = "food",
            month = "2026-12",
            amountMinor = 50000,
            spentMinor = 42500,
            percent = 85,
            status = "warning",
        )
        assertEquals("Alimentación: 85 % (Aviso)", financesBudgetAlertText(alert, catalogue, strings))
        val exceeded = alert.copy(groupKey = "leisure", percent = 110, status = "exceeded")
        assertEquals("Ocio: 110 % (Superado)", financesBudgetAlertText(exceeded, catalogue, strings))

        assertEquals(0.85f, financesBudgetBarFraction(85), 0.0001f)
        assertEquals(1f, financesBudgetBarFraction(140), 0.0001f)
        assertEquals(0f, financesBudgetBarFraction(-10), 0.0001f)
    }

    @Test
    fun `parses positive amounts with either decimal separator and rejects invalid input`() {
        assertEquals(5000L, financesParseBudgetAmount("50"))
        assertEquals(5050L, financesParseBudgetAmount("50,50"))
        assertEquals(5050L, financesParseBudgetAmount("50.50"))
        assertEquals(1L, financesParseBudgetAmount(" 0,01 "))
        assertNull(financesParseBudgetAmount("0"))
        assertNull(financesParseBudgetAmount("-5"))
        assertNull(financesParseBudgetAmount("abc"))
        assertNull(financesParseBudgetAmount("1,234"))
        assertEquals("125,00", financesBudgetAmountInput(12500, "es"))
        assertEquals("125.00", financesBudgetAmountInput(12500, "en"))
    }

    @Test
    fun `parses home widget budgets defensively and caps them to three rows`() {
        val data = Json.parseToJsonElement(
            """
            {
              "value": "137232",
              "currency": "EUR",
              "budgets": [
                {"group_key":"leisure","amount_minor":20000,"spent_minor":22000,"percent":110,"status":"exceeded"},
                {"group_key":"banca","amount_minor":10000,"spent_minor":1000,"percent":10,"status":"ok"},
                {"group_key":"food","amount_minor":50000,"spent_minor":42500,"percent":85,"status":"warning"},
                {"group_key":"home","amount_minor":100000,"spent_minor":50000,"percent":50,"status":"ok"},
                {"group_key":"vehicle","amount_minor":30000,"spent_minor":1000,"percent":3,"status":"ok"}
              ]
            }
            """.trimIndent(),
        ) as JsonObject
        val budgets = financesHomeBudgets(data)
        assertEquals(listOf("leisure", "food", "home"), budgets.map { it.groupKey })
        assertEquals(110, budgets.first().percent)
        assertEquals("exceeded", budgets.first().status)
        assertTrue(financesHomeBudgets(Json.parseToJsonElement("{}") as JsonObject).isEmpty())
        assertTrue(financesHomeBudgets(null).isEmpty())
        assertTrue(
            financesHomeBudgets(
                Json.parseToJsonElement("""{"budgets":[{"group_key":"banca"}]}""") as JsonObject,
            ).isEmpty(),
        )
    }

    @Test
    fun `confirming an import bumps the budget refresh tick`() {
        val vm = FinancesViewModel(FinancesExtractionRunner())
        val before = vm.budgetRefreshTick
        vm.openReview(
            com.rferic.zero27apps.data.FinancesReviewDto(
                accountId = "a1",
                bankAccountId = "b1",
                periodStart = "2026-12-01",
                periodEnd = "2026-12-31",
                currency = "EUR",
                reviewToken = "token",
            ),
            "key",
        )
        vm.reviewConfirmed(
            com.rferic.zero27apps.data.FinancesConfirmResponse(
                importId = "i1",
                created = 1,
                budgetAlerts = listOf(
                    FinancesBudgetAlertDto(groupKey = "food", month = "2026-12", percent = 85, status = "warning"),
                ),
            ),
        )
        assertEquals(before + 1, vm.budgetRefreshTick)
        assertEquals(1, vm.review?.result?.budgetAlerts?.size)
    }
}
