package com.rferic.zero27apps.ui.screens

import android.app.Application
import androidx.activity.ComponentActivity
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.Surface
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.assertCountEquals
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsOff
import androidx.compose.ui.test.assertIsOn
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextInput
import com.rferic.zero27apps.data.AppActionDto
import com.rferic.zero27apps.data.ModuleBrandingDto
import com.rferic.zero27apps.data.ModuleDto
import com.rferic.zero27apps.data.WidgetDto
import com.rferic.zero27apps.ui.i18n.AppStrings
import com.rferic.zero27apps.ui.i18n.LocalStrings
import com.rferic.zero27apps.ui.theme.ThemePreference
import com.rferic.zero27apps.ui.theme.Zero27AppsTheme
import kotlinx.serialization.json.Json
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/**
 * Módulos as the approved live list (direction B): one row per active module
 * in panel order, normal rows at five modules, compact rows + sticky search +
 * news filter from eight, the empty and no-results states, and the Add dock
 * opening the shared module actions sheet.
 */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = "es-rES-w390dp-h844dp-xxhdpi", sdk = [35], application = Application::class)
class ModulesScreenTest {
    @get:Rule
    val compose = createAndroidComposeRule<ComponentActivity>()

    private val strings = AppStrings.es
    private val json = Json { ignoreUnknownKeys = true }

    private fun module(
        key: String,
        name: String,
        color: String = "emerald",
        actions: List<AppActionDto> = emptyList(),
    ) = ModuleDto(
        key = key,
        name = name,
        version = "1.0.0",
        appActions = actions,
        branding = ModuleBrandingDto(color = color),
    )

    private fun widget(key: String, moduleKey: String, data: String) = WidgetDto(
        key = key,
        moduleKey = moduleKey,
        title = key,
        data = json.parseToJsonElement(data),
    )

    private val addExpense = AppActionDto(
        key = "add_expense",
        label = "Add expense",
        screen = "owe_expense",
    )
    private val newTask = AppActionDto(key = "new_task", label = "New task", screen = "new_task")

    private val five = listOf(
        module("owe-no", "OweNo", actions = listOf(addExpense)),
        module("todo", "NotNow", "indigo", actions = listOf(newTask)),
        module("finances", "Finanzas", "graphite"),
        module("dates", "Fechas", "fuchsia"),
        module("papers", "Papeles", "cyan"),
    )

    private val eight = five + listOf(
        module("events", "Eventos", "violet"),
        module("documents", "Documentos", "blue"),
        module("notes", "Notas", "amber"),
    )

    private val widgets = listOf(
        widget("owe-no.summary", "owe-no", """{"value":"3","label":"groups"}"""),
        widget("todo.my_tasks", "todo", """{"value":"4","label":"Your tasks","detail":"With a date"}"""),
        widget(
            "finances.summary",
            "finances",
            """{"value":"124000","label":"EUR","currency":"EUR","month_total_minor":124000}""",
        ),
        widget(
            "dates.next",
            "dates",
            """{"value":"2","label":"Days to next event","detail":"{title}","params":{"title":"Dentista"}}""",
        ),
        widget(
            "papers.summary",
            "papers",
            """{"value":"12","label":"Next renewal","detail":"Identity card"}""",
        ),
    )

    private fun render(
        modules: List<ModuleDto> = five,
        widgets: List<WidgetDto> = this.widgets,
        onOpen: (String) -> Unit = {},
        onAction: (AppActionDto) -> Unit = {},
    ) {
        compose.setContent {
            Zero27AppsTheme(preference = ThemePreference.LIGHT) {
                Surface(modifier = Modifier.fillMaxSize()) {
                    CompositionLocalProvider(LocalStrings provides strings) {
                        ModulesScreen(
                            modules = modules,
                            onOpen = onOpen,
                            widgets = widgets,
                            onAction = onAction,
                            locale = "es",
                        )
                    }
                }
            }
        }
        compose.waitForIdle()
    }

    @Test
    fun `tapping a module row opens that module`() {
        var opened: String? = null
        render(onOpen = { key -> opened = key })

        compose.onNodeWithTag("module-row-todo").performClick()
        compose.waitForIdle()

        assertEquals("todo", opened)
    }

    @Test
    fun `five modules keep the normal rows, statuses and the Add dock`() {
        render()

        compose.onNodeWithText("Módulos").assertIsDisplayed()
        compose.onNodeWithText("5 módulos activos").assertIsDisplayed()
        compose.onNodeWithTag("modules-search").assertDoesNotExist()
        compose.onNodeWithTag("modules-news-filter").assertDoesNotExist()
        compose.onNodeWithTag("module-row-owe-no").assertIsDisplayed()
        compose.onNodeWithText("3 grupos").assertExists()
        compose.onNodeWithText("4 tareas abiertas").assertExists()
        compose.onNodeWithText("Próxima renovación: DNI · 12 días").assertExists()
        compose.onNodeWithTag("modules-add").assertIsDisplayed()
        compose.onAllNodesWithText("v1.0.0").assertCountEquals(0)
    }

    @Test
    fun `eight modules compact the rows and search filters by name or status`() {
        render(modules = eight)

        compose.onNodeWithText("8 módulos activos").assertIsDisplayed()
        compose.onNodeWithTag("modules-search").assertIsDisplayed()
        compose.onNodeWithTag("modules-news-filter").assertIsDisplayed()
        compose.onNodeWithText("(2)").assertExists()
        compose.onNodeWithTag("module-row-owe-no").assertIsDisplayed()

        compose.onNodeWithTag("modules-search").performTextInput("papel")
        compose.waitForIdle()
        compose.onNodeWithText("1 de 8 módulos").assertIsDisplayed()
        compose.onNodeWithTag("module-row-papers").assertIsDisplayed()
        compose.onNodeWithTag("module-row-owe-no").assertDoesNotExist()

        compose.onNodeWithTag("modules-search-clear").performClick()
        compose.waitForIdle()
        compose.onNodeWithTag("modules-result-count").assertDoesNotExist()
        compose.onNodeWithTag("module-row-owe-no").assertIsDisplayed()

        compose.onNodeWithTag("modules-search").performTextInput("tareas")
        compose.waitForIdle()
        compose.onNodeWithTag("module-row-todo").assertIsDisplayed()
        compose.onNodeWithText("1 de 8 módulos").assertIsDisplayed()
    }

    @Test
    fun `news chip combines with search and no-results clears every filter`() {
        render(modules = eight)

        compose.onNodeWithTag("modules-news-filter").performClick()
        compose.waitForIdle()
        compose.onNodeWithTag("modules-news-filter").assertIsOn()
        compose.onNodeWithText("2 de 8 módulos").assertIsDisplayed()
        compose.onNodeWithTag("module-row-todo").assertIsDisplayed()
        compose.onNodeWithTag("module-row-owe-no").assertDoesNotExist()

        compose.onNodeWithTag("modules-search").performTextInput("zzz")
        compose.waitForIdle()
        compose.onNodeWithText("0 de 8 módulos").assertIsDisplayed()
        compose.onNodeWithTag("modules-no-results").assertIsDisplayed()

        compose.onNodeWithTag("modules-clear-filters").performClick()
        compose.waitForIdle()
        compose.onNodeWithTag("modules-news-filter").assertIsOff()
        compose.onNodeWithTag("modules-no-results").assertDoesNotExist()
        compose.onNodeWithTag("modules-result-count").assertDoesNotExist()
        compose.onNodeWithTag("module-row-owe-no").assertIsDisplayed()
    }

    @Test
    fun `empty catalogue shows the approved empty state without search or dock`() {
        render(modules = emptyList(), widgets = emptyList())

        compose.onNodeWithText("Sin módulos activos").assertIsDisplayed()
        compose.onNodeWithText("Aún no hay módulos").assertIsDisplayed()
        compose.onNodeWithText(
            "Pide a un administrador que active uno para ti. Cuando lo haga, aparecerá aquí.",
        ).assertIsDisplayed()
        compose.onNodeWithText(
            "La app no tiene tienda: los módulos los activa quien administra la instancia.",
        ).assertIsDisplayed()
        compose.onNodeWithTag("modules-add").assertDoesNotExist()
        compose.onNodeWithTag("modules-search").assertDoesNotExist()
    }

    @Test
    fun `Add dock opens the actions sheet and routes the chosen action`() {
        var picked: String? = null
        render(
            modules = five,
            widgets = widgets,
            onAction = { action ->
                picked = action.key
            },
        )

        compose.onNodeWithTag("modules-add").performClick()
        compose.waitForIdle()
        compose.onNodeWithTag("module-actions-sheet").assertIsDisplayed()
        compose.onNodeWithText("Añadir gasto").assertIsDisplayed()
        compose.onNodeWithText("Añadir tarea").assertExists()

        compose.onNodeWithTag("module-action-add_expense").performClick()
        compose.waitForIdle()
        assertEquals("add_expense", picked)
        compose.onNodeWithTag("module-actions-sheet").assertDoesNotExist()
    }
}
