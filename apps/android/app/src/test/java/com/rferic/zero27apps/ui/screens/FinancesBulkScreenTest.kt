package com.rferic.zero27apps.ui.screens

import android.app.Application
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import com.rferic.zero27apps.data.ApiClient
import com.rferic.zero27apps.data.FinancesBulkChanges
import com.rferic.zero27apps.data.FinancesCatalogueDto
import com.rferic.zero27apps.data.FinancesCatalogueGroupDto
import com.rferic.zero27apps.data.FinancesCatalogueLeafDto
import com.rferic.zero27apps.data.FinancesExtractionRunner
import com.rferic.zero27apps.data.FinancesMovementBulkResultDto
import com.rferic.zero27apps.data.FinancesMovementBulkSampleDto
import com.rferic.zero27apps.data.RefreshResult
import com.rferic.zero27apps.ui.i18n.AppStrings
import com.rferic.zero27apps.ui.i18n.LocalStrings
import com.rferic.zero27apps.ui.theme.ThemePreference
import com.rferic.zero27apps.ui.theme.Zero27AppsTheme
import io.ktor.client.engine.mock.MockEngine
import io.ktor.client.engine.mock.respond
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpMethod
import io.ktor.http.HttpStatusCode
import io.ktor.http.content.OutgoingContent
import io.ktor.http.headersOf
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = "es-rES-w390dp-h844dp-xxhdpi", sdk = [35], application = Application::class)
class FinancesBulkScreenTest {
    @get:Rule
    val compose = createComposeRule()

    private val strings = AppStrings.es

    private val catalogue = FinancesCatalogueDto(
        groups = listOf(
            FinancesCatalogueGroupDto("food", "Alimentación", 1, "amber", "utensils"),
            FinancesCatalogueGroupDto("home", "Hogar", 2, "teal", "house"),
        ),
        leaves = listOf(
            FinancesCatalogueLeafDto("food.groceries", "food", "expense", "Supermercado", 1, "shopping-cart"),
            FinancesCatalogueLeafDto("home.goods", "home", "expense", "Muebles y hogar", 2, "sofa"),
        ),
    )

    private fun preview(
        matched: Int = 2,
        distinct: Int = 1,
        learnPossible: Boolean = true,
        truncated: Boolean = false,
    ) = FinancesMovementBulkResultDto(
        dryRun = true,
        matchedCount = matched,
        updatedCount = 0,
        ruleUpdated = false,
        distinctConcepts = distinct,
        learnRulePossible = learnPossible,
        truncated = truncated,
        sample = listOf(
            FinancesMovementBulkSampleDto(
                id = "44444444-4444-4444-8444-444444444444",
                occurredOn = "2026-11-03",
                concept = "COMPRA MERCADONA",
                amountMinor = -4250,
                currency = "EUR",
                categoryKey = "food.groceries",
                normalizedConcept = "mercadona",
            ),
        ),
    )

    private fun setContent(content: @androidx.compose.runtime.Composable () -> Unit) {
        compose.setContent {
            Zero27AppsTheme(preference = ThemePreference.LIGHT) {
                Surface(color = MaterialTheme.colorScheme.background, modifier = Modifier.fillMaxSize()) {
                    CompositionLocalProvider(LocalStrings provides strings) {
                        content()
                    }
                }
            }
        }
        compose.waitForIdle()
    }

    @Test
    fun previewWithOneConceptEnablesRuleCheckboxAndConfirms() {
        var confirmed = false
        var ruleChecked = false
        setContent {
            FinancesBulkPreviewBody(
                preview = preview(),
                learnRule = ruleChecked,
                busy = false,
                error = null,
                catalogue = catalogue,
                strings = strings,
                locale = "es",
                onLearnRuleChange = { ruleChecked = it },
                onBack = {},
                onConfirm = { confirmed = true },
            )
        }
        compose.onNodeWithTag("finances-bulk-preview-count").assertExists()
        compose.onNodeWithText("Se actualizarán 2 movimientos").assertExists()
        compose.onNodeWithText("COMPRA MERCADONA").assertExists()
        compose.onNodeWithTag("finances-bulk-learn-rule").assertIsEnabled().performClick()
        compose.waitForIdle()
        assertTrue(ruleChecked)
        compose.onNodeWithTag("finances-bulk-rule-hint").assertExists()
        compose.onNodeWithTag("finances-bulk-confirm").assertIsEnabled().performClick()
        compose.waitForIdle()
        assertTrue(confirmed)
    }

    @Test
    fun previewWithSeveralConceptsDisablesRuleCheckboxAndExplainsWhy() {
        setContent {
            FinancesBulkPreviewBody(
                preview = preview(distinct = 2, learnPossible = false),
                learnRule = false,
                busy = false,
                error = null,
                catalogue = catalogue,
                strings = strings,
                locale = "es",
                onLearnRuleChange = {},
                onBack = {},
                onConfirm = {},
            )
        }
        compose.onNodeWithTag("finances-bulk-learn-rule", useUnmergedTree = true).assertIsNotEnabled()
        compose.onNodeWithText(
            "Los movimientos filtrados tienen varios conceptos; acota el filtro a un comercio para actualizar su regla",
        ).assertExists()
    }

    @Test
    fun previewWithZeroMatchesDisablesConfirmation() {
        setContent {
            FinancesBulkPreviewBody(
                preview = preview(matched = 0, distinct = 0, learnPossible = false),
                learnRule = false,
                busy = false,
                error = null,
                catalogue = catalogue,
                strings = strings,
                locale = "es",
                onLearnRuleChange = {},
                onBack = {},
                onConfirm = {},
            )
        }
        compose.onNodeWithText("Se actualizarán 0 movimientos").assertExists()
        compose.onNodeWithTag("finances-bulk-zero").assertExists()
        compose.onNodeWithTag("finances-bulk-confirm").assertIsNotEnabled()
        compose.onNodeWithTag("finances-bulk-learn-rule", useUnmergedTree = true).assertIsNotEnabled()
    }

    @Test
    fun sheetValidatesEmptyChangesThenPreviewsAndAppliesWithTheRule() {
        var calls = 0
        var learnedRule = false
        val engine = MockEngine { request ->
            assertEquals(HttpMethod.Post, request.method)
            assertEquals("/api/v1/finances/movements/bulk", request.url.encodedPath)
            val body = Json.parseToJsonElement(
                (request.body as OutgoingContent.ByteArrayContent).bytes().decodeToString(),
            ).jsonObject
            val dryRun = body["dry_run"]?.jsonPrimitive?.content == "true"
            if (dryRun) {
                calls += 1
                assertEquals("home.goods", body["changes"]!!.jsonObject["category_key"]?.jsonPrimitive?.content)
                respond(
                    content =
                        """{"dry_run":true,"matched_count":2,"updated_count":0,"rule_updated":false,
                           "distinct_concepts":1,"learn_rule_possible":true,"truncated":false,
                           "sample":[{"id":"44444444-4444-4444-8444-444444444444","occurred_on":"2026-11-03",
                             "concept":"COMPRA MERCADONA","amount_minor":-4250,"currency":"EUR",
                             "category_key":"food.groceries","normalized_concept":"mercadona"}]}""",
                    status = HttpStatusCode.OK,
                    headers = headersOf(HttpHeaders.ContentType, "application/json"),
                )
            } else {
                learnedRule = body["learn_rule"]?.jsonPrimitive?.content == "true"
                respond(
                    content =
                        """{"dry_run":false,"matched_count":2,"updated_count":2,"rule_updated":true,
                           "distinct_concepts":1,"learn_rule_possible":true,"truncated":false,"sample":[]}""",
                    status = HttpStatusCode.OK,
                    headers = headersOf(HttpHeaders.ContentType, "application/json"),
                )
            }
        }
        val api = ApiClient("https://example.test", engine, { "token" }, { RefreshResult.Rejected })
        val vm = FinancesViewModel(FinancesExtractionRunner()).also { it.catalogue = catalogue }
        var applied: FinancesMovementBulkResultDto? = null
        setContent {
            FinancesBulkSheet(
                api = api,
                accountId = "a1",
                filters = FinancesMovementFilters(),
                vm = vm,
                strings = strings,
                locale = "es",
                onApplied = { applied = it },
                onDismiss = {},
            )
        }
        compose.onNodeWithTag("finances-bulk-preview").performClick()
        compose.waitForIdle()
        compose.onNodeWithText("Elige al menos un campo para cambiar.").assertExists()

        compose.onNodeWithTag("finances-bulk-field-category").performClick()
        compose.waitForIdle()
        compose.onNodeWithText("Muebles y hogar").performClick()
        compose.waitForIdle()
        compose.onNodeWithTag("finances-bulk-preview").performClick()
        compose.waitUntil(timeoutMillis = 5_000) {
            compose.onAllNodesWithTextCount("Se actualizarán 2 movimientos") > 0
        }
        compose.onNodeWithTag("finances-bulk-learn-rule").assertIsEnabled().performClick()
        compose.waitForIdle()
        compose.onNodeWithTag("finances-bulk-confirm").performClick()
        compose.waitUntil(timeoutMillis = 5_000) { applied != null }
        assertEquals(1, calls)
        assertTrue(learnedRule)
        assertNotNull(applied)
        assertEquals(2, applied?.updatedCount)
        assertEquals(true, applied?.ruleUpdated)
    }
}

private fun androidx.compose.ui.test.junit4.ComposeContentTestRule.onAllNodesWithTextCount(text: String): Int =
    onAllNodes(androidx.compose.ui.test.hasText(text)).fetchSemanticsNodes().size
