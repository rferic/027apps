package com.rferic.zero27apps.ui.papers

import android.app.Application
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onAllNodesWithTag
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import com.rferic.zero27apps.papers.local.PaperImportSummary
import com.rferic.zero27apps.ui.i18n.AppStrings
import com.rferic.zero27apps.ui.i18n.LocalStrings
import com.rferic.zero27apps.ui.theme.ThemePreference
import com.rferic.zero27apps.ui.theme.Zero27AppsTheme
import org.junit.Assert.assertEquals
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
class PaperImportResultCardTest {
    @get:Rule
    val compose = createComposeRule()

    private var dismissed = 0
    private var retried = 0

    private fun render(content: @androidx.compose.runtime.Composable () -> Unit) {
        compose.setContent {
            Zero27AppsTheme(preference = ThemePreference.LIGHT) {
                CompositionLocalProvider(LocalStrings provides AppStrings.es) {
                    content()
                }
            }
        }
        compose.waitForIdle()
    }

    @Test
    fun `success card lists the restored count and only offers dismiss`() {
        render {
            PaperImportResultCard(
                result = paperImportResult(PaperImportSummary(restored = 2, unmatched = 0, skipped = 0)),
                onDismiss = { dismissed++ },
                onRetry = { retried++ },
            )
        }
        compose.onNodeWithTag("paper-import-result-success").assertExists()
        compose.onNodeWithText(AppStrings.es.paperImportResultRestored).assertExists()
        compose.onNodeWithText("Archivos restaurados: 2").assertExists()
        assertTrue(
            compose.onAllNodesWithTag("paper-import-retry").fetchSemanticsNodes().isEmpty(),
        )
        compose.onNodeWithTag("paper-import-dismiss").performClick()
        compose.waitForIdle()
        assertEquals(1, dismissed)
    }

    @Test
    fun `partial card shows unmatched and skipped counts`() {
        render {
            PaperImportResultCard(
                result = paperImportResult(PaperImportSummary(restored = 1, unmatched = 2, skipped = 3)),
                onDismiss = {},
                onRetry = {},
            )
        }
        compose.onNodeWithTag("paper-import-result-partial").assertExists()
        compose.onNodeWithText(AppStrings.es.paperImportResultPartial).assertExists()
        compose.onNodeWithText("Archivos restaurados: 1").assertExists()
        compose.onNodeWithText("Archivos sin documento visible (omitidos): 2").assertExists()
        compose.onNodeWithText("Archivos omitidos (ya existían o superan el límite): 3").assertExists()
    }

    @Test
    fun `failure card shows the error and retries`() {
        render {
            PaperImportResultCard(
                result = paperImportFailure("La frase de paso no es correcta o la copia está dañada"),
                onDismiss = {},
                onRetry = { retried++ },
            )
        }
        compose.onNodeWithTag("paper-import-result-failure").assertExists()
        compose.onNodeWithText(AppStrings.es.paperImportResultFailed).assertExists()
        compose.onNodeWithText("La frase de paso no es correcta o la copia está dañada").assertExists()
        compose.onNodeWithTag("paper-import-retry").performClick()
        compose.waitForIdle()
        assertEquals(1, retried)
    }

    @Test
    fun `progress card announces the import in progress`() {
        render { PaperImportProgressCard() }
        compose.onNodeWithTag("paper-import-progress").assertExists()
        compose.onNodeWithText(AppStrings.es.paperImportInProgress).assertExists()
    }
}
