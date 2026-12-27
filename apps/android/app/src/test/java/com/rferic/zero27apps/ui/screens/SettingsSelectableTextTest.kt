package com.rferic.zero27apps.ui.screens

import android.app.Application
import androidx.compose.foundation.layout.Column
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.test.isRoot
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.longClick
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performTouchInput
import com.rferic.zero27apps.data.OweCategoryTotalDto
import com.rferic.zero27apps.data.OweGroupSummaryDto
import com.rferic.zero27apps.ui.i18n.AppStrings
import com.rferic.zero27apps.ui.i18n.LocalStrings
import com.rferic.zero27apps.ui.theme.ThemePreference
import com.rferic.zero27apps.ui.theme.Zero27AppsTheme
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/**
 * Ajustes and OweNo read-only screens must be selectable too: the first PR left
 * Soporte, Conexiones, the OweNo summary and some Administration screens out.
 * As in PapersSelectableTextTest, selection handles live in their own popup
 * roots and the tests run on SDK 27 to avoid Robolectric's API 28 magnifier.
 */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = "es-rES-w390dp-h844dp-xxhdpi", sdk = [27], application = Application::class)
class SettingsSelectableTextTest {
    @get:Rule
    val compose = createComposeRule()

    private fun render(content: @Composable () -> Unit) {
        compose.setContent {
            Zero27AppsTheme(preference = ThemePreference.LIGHT) {
                CompositionLocalProvider(LocalStrings provides AppStrings.es) {
                    Column { content() }
                }
            }
        }
        compose.waitForIdle()
    }

    private fun assertLongPressSelects(text: String) {
        val before = compose.onAllNodes(isRoot()).fetchSemanticsNodes().size
        compose.onNodeWithText(text).performTouchInput { longClick() }
        compose.waitForIdle()
        val after = compose.onAllNodes(isRoot()).fetchSemanticsNodes().size
        assertTrue(
            "long press on \"$text\" opened no selection handles (roots before=$before, after=$after)",
            after > before,
        )
    }

    @Test
    fun `Support heading is selectable with a long press`() {
        render {
            SupportScreen(instance = "https://familia.example.com", onBack = {})
        }
        assertLongPressSelects(AppStrings.es.support)
    }

    @Test
    fun `Support lead is selectable with a long press`() {
        render {
            SupportScreen(instance = "https://familia.example.com", onBack = {})
        }
        assertLongPressSelects(AppStrings.es.supportLead)
    }

    @Test
    fun `OweNo summary figures are selectable with a long press`() {
        render {
            OweSummaryScreen(
                summary = OweGroupSummaryDto(
                    monthTotal = 12345,
                    categoryTotals = listOf(OweCategoryTotalDto("Supermercado", 12345)),
                ),
                balances = emptyList(),
                settlementCount = 0,
                currency = "EUR",
                locale = "es",
                embedded = true,
            )
        }
        assertLongPressSelects("Supermercado")
    }
}
