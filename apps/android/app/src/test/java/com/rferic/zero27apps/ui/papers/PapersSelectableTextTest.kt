package com.rferic.zero27apps.ui.papers

import android.app.Application
import androidx.compose.foundation.layout.Column
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.test.isRoot
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.longClick
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performTouchInput
import com.rferic.zero27apps.ui.i18n.AppStrings
import com.rferic.zero27apps.ui.i18n.LocalStrings
import com.rferic.zero27apps.ui.screens.DocumentDetailFacts
import com.rferic.zero27apps.ui.screens.DocumentNumberReveal
import com.rferic.zero27apps.ui.screens.projectExpiry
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
 * Android has no selectable text by default: the regression is that a long press
 * on a read-only text of a document detail opened no selection at all. Compose
 * selection handles live in their own popup roots, so the number of roots grows
 * as soon as the text sits inside a SelectionContainer. Robolectric's magnifier
 * crashes on SDK 35, so these tests run on SDK 27, where selection still works
 * without the API 28 magnifier.
 */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = "es-rES-w390dp-h844dp-xxhdpi", sdk = [27], application = Application::class)
class PapersSelectableTextTest {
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
    fun `the document detail title and subject are selectable with a long press`() {
        render {
            DocumentDetailFacts(
                categoryLabel = "DNI",
                groupLabel = "Personal",
                projection = projectExpiry("2027-06-01", "2026-12-20"),
                title = "Pasaporte renovado",
                subject = "Número de solicitud 1234",
            )
        }
        assertLongPressSelects("Pasaporte renovado")
    }

    @Test
    fun `the document subject is selectable with a long press`() {
        render {
            DocumentDetailFacts(
                categoryLabel = "DNI",
                groupLabel = "Personal",
                projection = projectExpiry("2027-06-01", "2026-12-20"),
                title = "Pasaporte renovado",
                subject = "Número de solicitud 1234",
            )
        }
        assertLongPressSelects("Número de solicitud 1234")
    }

    @Test
    fun `the masked document number is selectable with a long press`() {
        render {
            DocumentNumberReveal(
                documentId = "doc-1",
                numberLast4 = "678Z",
                label = AppStrings.es.documentNumber,
                revealLabel = AppStrings.es.revealNumber,
                hideLabel = AppStrings.es.hideNumber,
                failedLabel = AppStrings.es.documentNumberRevealFailed,
                emptyLabel = AppStrings.es.documentNumberEmpty,
                reveal = { "12345678Z" },
            )
        }
        compose.onNodeWithText("•••• 678Z").assertExists()
        assertLongPressSelects("•••• 678Z")
    }
}
