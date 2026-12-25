package com.rferic.zero27apps.ui.screens

import android.app.Application
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.mutableStateOf
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onAllNodesWithTag
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import com.rferic.zero27apps.data.DocumentDto
import com.rferic.zero27apps.data.UserDto
import com.rferic.zero27apps.data.WidgetDto
import com.rferic.zero27apps.ui.UpdateState
import com.rferic.zero27apps.ui.i18n.AppStrings
import com.rferic.zero27apps.ui.i18n.LocalStrings
import com.rferic.zero27apps.ui.theme.ThemePreference
import com.rferic.zero27apps.ui.theme.Zero27AppsTheme
import kotlinx.serialization.json.Json
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** The Papers home widget lists up to 3 documents to renew and keeps its compact empty state. */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = "es-rES-w390dp-h844dp-xxhdpi", sdk = [35], application = Application::class)
class PapersHomeWidgetTest {
    @get:Rule
    val compose = createComposeRule()

    private val strings = AppStrings.es
    private val user = UserDto(id = "u1", displayName = "Ana", locale = "es", role = "user")

    private fun widget(data: String) = WidgetDto(
        key = "papers.summary",
        moduleKey = "papers",
        title = "Next renewal",
        data = Json.parseToJsonElement(data),
    )

    private fun doc(
        id: String,
        daysLeft: Int?,
        name: String,
        expiresOn: String? = "2026-12-31",
        archivedAt: String? = null,
    ) = DocumentDto(
        id = id,
        categoryKey = "personal.passport",
        categoryLabel = "Pasaporte",
        title = name,
        expiresOn = expiresOn,
        daysLeft = daysLeft,
        expiryStatus = when {
            daysLeft == null -> "none"
            daysLeft < 0 -> "expired"
            daysLeft <= 7 -> "due_7"
            daysLeft <= 30 -> "due_30"
            daysLeft <= 60 -> "due_60"
            else -> "ok"
        },
        archivedAt = archivedAt,
    )

    private fun render(
        data: String = """{"value":"0","label":"No expiry date"}""",
        documents: List<DocumentDto> = emptyList(),
        onOpenModule: (String) -> Unit = {},
        onOpenPaper: (String) -> Unit = {},
    ) {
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
                            onOpenModule = onOpenModule,
                            paperRenewals = documents,
                            onOpenPaper = onOpenPaper,
                        )
                    }
                }
            }
        }
        compose.waitForIdle()
    }

    @Test
    fun listShowsTheNextThreeDocumentsSortedByExpiry() {
        render(
            data = """{"value":"2","label":"Next renewal","detail":"Pasaporte"}""",
            documents = listOf(
                doc("later", 40, "Contrato de alquiler"),
                doc("first", 0, "Pasaporte"),
                doc("third", 12, "Seguro de coche"),
                doc("second", 2, "Carnet de conducir"),
            ),
        )

        compose.onNodeWithText("Próximas renovaciones", useUnmergedTree = true).assertExists()
        compose.onNodeWithTag("papers-home-renewals", useUnmergedTree = true).assertExists()
        compose.onNodeWithTag("papers-home-renewal-first", useUnmergedTree = true).assertExists()
        compose.onNodeWithTag("papers-home-renewal-second", useUnmergedTree = true).assertExists()
        compose.onNodeWithTag("papers-home-renewal-third", useUnmergedTree = true).assertExists()
        assertTrue(
            compose.onAllNodesWithTag("papers-home-renewal-later", useUnmergedTree = true)
                .fetchSemanticsNodes().isEmpty(),
        )
        compose.onNodeWithText("Pasaporte", useUnmergedTree = true).assertExists()
        compose.onNodeWithText("Caduca hoy", useUnmergedTree = true).assertExists()
        compose.onNodeWithText("Caduca en 2 días", useUnmergedTree = true).assertExists()
        compose.onNodeWithText("Caduca en 12 días", useUnmergedTree = true).assertExists()
    }

    @Test
    fun noDocumentsToRenewKeepsTheCompactEmptyStateWithoutAList() {
        render(
            data = """{"value":"0","label":"No expiry date"}""",
            documents = listOf(
                doc("expired", -5, "Pasaporte caducado"),
                doc("no-expiry", null, "Sin fecha", expiresOn = null),
                doc("archived", 3, "Archivado", archivedAt = "2026-12-01"),
            ),
        )

        compose.onNodeWithText("Próxima renovación", useUnmergedTree = true).assertExists()
        compose.onNodeWithText("Sin caducidad", useUnmergedTree = true).assertExists()
        compose.onNodeWithTag("papers-home-card").assertExists()
        assertTrue(
            compose.onAllNodesWithText("0", useUnmergedTree = true)
                .fetchSemanticsNodes().isEmpty(),
        )
        assertTrue(
            compose.onAllNodesWithTag("papers-home-renewals", useUnmergedTree = true)
                .fetchSemanticsNodes().isEmpty(),
        )
        assertTrue(
            compose.onAllNodesWithTag("papers-home-renewal-expired", useUnmergedTree = true)
                .fetchSemanticsNodes().isEmpty(),
        )
    }

    @Test
    fun tappingARowOpensThatDocument() {
        var opened: String? = null
        var module: String? = null
        render(
            data = """{"value":"2","label":"Next renewal","detail":"Pasaporte"}""",
            documents = listOf(doc("first", 2, "Pasaporte"), doc("second", 5, "Carnet")),
            onOpenModule = { module = it },
            onOpenPaper = { opened = it },
        )

        compose.onNodeWithTag("papers-home-renewal-second").performClick()
        compose.waitForIdle()
        assertEquals("second", opened)
        assertNull(module)
    }

    @Test
    fun tappingTheCardOpensThePapersModule() {
        var opened: String? = null
        var module: String? = null
        render(
            data = """{"value":"0","label":"No expiry date"}""",
            onOpenModule = { module = it },
            onOpenPaper = { opened = it },
        )

        compose.onNodeWithTag("papers-home-card").performClick()
        compose.waitForIdle()
        assertEquals("papers", module)
        assertNull(opened)
    }

    @Test
    fun listUpdatesWhenTheRenewalDocumentsChange() {
        val documents = mutableStateOf(listOf(doc("old", 5, "Pasaporte")))
        compose.setContent {
            Zero27AppsTheme(preference = ThemePreference.LIGHT) {
                Surface(color = MaterialTheme.colorScheme.background, modifier = Modifier.fillMaxSize()) {
                    CompositionLocalProvider(LocalStrings provides strings) {
                        HomeScreen(
                            user = user,
                            modules = emptyList(),
                            widgets = listOf(
                                widget("""{"value":"5","label":"Next renewal","detail":"Pasaporte"}"""),
                            ),
                            update = UpdateState.None,
                            onInstallUpdate = {},
                            paperRenewals = documents.value,
                        )
                    }
                }
            }
        }
        compose.waitForIdle()
        compose.onNodeWithTag("papers-home-renewal-old", useUnmergedTree = true).assertExists()

        compose.runOnIdle { documents.value = listOf(doc("new", 1, "DNI")) }
        compose.waitForIdle()
        compose.onNodeWithTag("papers-home-renewal-new", useUnmergedTree = true).assertExists()
        assertTrue(
            compose.onAllNodesWithTag("papers-home-renewal-old", useUnmergedTree = true)
                .fetchSemanticsNodes().isEmpty(),
        )
        compose.onNodeWithText("Caduca en 1 día", useUnmergedTree = true).assertExists()
    }
}
