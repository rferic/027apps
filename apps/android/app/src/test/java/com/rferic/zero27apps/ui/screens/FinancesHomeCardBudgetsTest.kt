package com.rferic.zero27apps.ui.screens

import android.app.Application
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onAllNodesWithTag
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import com.rferic.zero27apps.data.UserDto
import com.rferic.zero27apps.data.WidgetDto
import com.rferic.zero27apps.ui.UpdateState
import com.rferic.zero27apps.ui.i18n.AppStrings
import com.rferic.zero27apps.ui.i18n.LocalStrings
import com.rferic.zero27apps.ui.theme.ThemePreference
import com.rferic.zero27apps.ui.theme.Zero27AppsTheme
import kotlinx.serialization.json.Json
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** FinancesHomeCard shows the compact top budgets from widget_summary.budgets. */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = "es-rES-w390dp-h844dp-xxhdpi", sdk = [35], application = Application::class)
class FinancesHomeCardBudgetsTest {
    @get:Rule
    val compose = createComposeRule()

    private val strings = AppStrings.es
    private val user = UserDto(id = "u1", displayName = "Ana", locale = "es", role = "user")

    private fun widget(data: String) = WidgetDto(
        key = "finances.summary",
        moduleKey = "finances",
        title = "Gastos",
        data = Json.parseToJsonElement(data),
    )

    private fun render(data: String) {
        compose.setContent {
            Zero27AppsTheme(preference = ThemePreference.LIGHT) {
                Surface(color = MaterialTheme.colorScheme.background, modifier = Modifier.fillMaxSize()) {
                    CompositionLocalProvider(LocalStrings provides strings) {
                        HomeScreen(
                            user = user,
                            modules = emptyList(),
                            widgets = listOf(widget(data)),
                            update = UpdateState.None,
                            onInstallUpdate = {},
                        )
                    }
                }
            }
        }
        compose.waitForIdle()
    }

    @Test
    fun homeCardShowsBudgetBarsWhenWidgetDataCarriesBudgets() {
        render(
            """
            {"value":"137232","label":"EUR","detail":"2","currency":"EUR",
             "month_total_minor":137232,"imports_this_month":2,"recent_imports":[],
             "budgets":[
               {"group_key":"leisure","amount_minor":20000,"spent_minor":22000,"percent":110,"status":"exceeded"},
               {"group_key":"food","amount_minor":50000,"spent_minor":42500,"percent":85,"status":"warning"},
               {"group_key":"home","amount_minor":100000,"spent_minor":50000,"percent":50,"status":"ok"},
               {"group_key":"vehicle","amount_minor":30000,"spent_minor":1000,"percent":3,"status":"ok"}
             ]}
            """.trimIndent(),
        )

        compose.onNodeWithTag("finances-home-budgets", useUnmergedTree = true).assertExists()
        compose.onNodeWithTag("finances-home-budget-leisure", useUnmergedTree = true).assertExists()
        compose.onNodeWithTag("finances-home-budget-food", useUnmergedTree = true).assertExists()
        compose.onNodeWithTag("finances-home-budget-home", useUnmergedTree = true).assertExists()
        assertTrue(compose.onAllNodesWithTag("finances-home-budget-vehicle", useUnmergedTree = true).fetchSemanticsNodes().isEmpty())
        compose.onNodeWithText("PRESUPUESTOS MENSUALES").assertExists()
        compose.onNodeWithText("Ocio").assertExists()
    }

    @Test
    fun homeCardHidesTheBudgetBlockWhenThereAreNoBudgets() {
        render(
            """
            {"value":"137232","label":"EUR","detail":"2","currency":"EUR",
             "month_total_minor":137232,"imports_this_month":2,"recent_imports":[],"budgets":[]}
            """.trimIndent(),
        )

        assertTrue(compose.onAllNodesWithTag("finances-home-budgets", useUnmergedTree = true).fetchSemanticsNodes().isEmpty())
        compose.onNodeWithText("Finanzas").assertExists()
    }
}
