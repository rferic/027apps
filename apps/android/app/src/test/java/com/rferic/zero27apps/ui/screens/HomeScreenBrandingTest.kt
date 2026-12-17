package com.rferic.zero27apps.ui.screens

import android.app.Application
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithText
import com.rferic.zero27apps.data.ModuleBrandingDto
import com.rferic.zero27apps.data.ModuleDto
import com.rferic.zero27apps.data.UserDto
import com.rferic.zero27apps.data.WidgetDto
import com.rferic.zero27apps.ui.UpdateState
import com.rferic.zero27apps.ui.theme.ThemePreference
import com.rferic.zero27apps.ui.theme.Zero27AppsTheme
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/**
 * Inicio paints each module tile and widget header with the module's own
 * branding: its icon and colour when known, and the initial/euro glyph in a
 * neutral tile when it is not. A missing icon must never leave a blank square.
 */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = "es-rES-w390dp-h844dp-xxhdpi", sdk = [35], application = Application::class)
class HomeScreenBrandingTest {
    @get:Rule
    val compose = createComposeRule()

    private val user = UserDto(id = "u1", displayName = "Ana", locale = "es", role = "user")

    private fun module(
        key: String,
        name: String,
        color: String = "emerald",
        icon: String? = null,
    ) = ModuleDto(
        key = key,
        name = name,
        version = "1.0.0",
        branding = ModuleBrandingDto(color = color, icon = icon),
    )

    private fun widget(
        key: String,
        moduleKey: String,
        title: String = "Summary",
    ) = WidgetDto(key = key, moduleKey = moduleKey, title = title)

    private fun render(modules: List<ModuleDto>, widgets: List<WidgetDto> = emptyList()) {
        compose.setContent {
            Zero27AppsTheme(preference = ThemePreference.LIGHT) {
                Surface(color = MaterialTheme.colorScheme.background, modifier = Modifier.fillMaxSize()) {
                    HomeScreen(
                        user = user,
                        modules = modules,
                        widgets = widgets,
                        update = UpdateState.None,
                        onInstallUpdate = {},
                        iconUrl = { null },
                        headers = mapOf("Authorization" to "Bearer test"),
                    )
                }
            }
        }
        compose.waitForIdle()
    }

    @Test
    fun `module cards paint the module initial when the manifest declares no icon`() {
        render(listOf(module("todo", "NotNow", color = "indigo")))

        compose.onNodeWithText("NotNow").assertExists()
        compose.onNodeWithText("v1.0.0").assertExists()
        compose.onNodeWithText("N").assertExists()
    }

    @Test
    fun `owe-no module card keeps the euro glyph when it has no icon`() {
        render(listOf(module("owe-no", "OweNo")))

        compose.onNodeWithText("OweNo").assertExists()
        compose.onNodeWithText("€").assertExists()
    }

    @Test
    fun `finances widget header paints the module glyph and keeps its title`() {
        render(
            modules = listOf(module("finances", "Finanzas", color = "graphite")),
            widgets = listOf(widget("finances.summary", "finances")),
        )

        compose.onNodeWithText("Finances").assertExists()
        compose.onNodeWithText("F").assertExists()
    }

    @Test
    fun `widget header falls back to the title initial when its module is absent`() {
        render(
            modules = emptyList(),
            widgets = listOf(widget("notes.recent", "notes", title = "Notes")),
        )

        compose.onNodeWithText("Notes").assertExists()
        compose.onNodeWithText("N").assertExists()
    }

    @Test
    fun `a widget resolves its module by module key or by widget key prefix`() {
        val todo = module("todo", "NotNow", color = "indigo")
        val finances = module("finances", "Finanzas", color = "graphite")
        val modules = listOf(todo, finances)

        assertEquals(todo, moduleForWidget(widget("todo-mine", "todo"), modules))
        assertEquals(finances, moduleForWidget(widget("finances.summary", ""), modules))
        assertNull(moduleForWidget(widget("notes.recent", "notes"), modules))
    }

    @Test
    fun `the icon url is requested only when the manifest declares an icon`() {
        val requested = mutableListOf<String>()
        val withIcon = module("todo", "NotNow", icon = "assets/icon.svg")
        val withoutIcon = module("owe-no", "OweNo", icon = null)

        assertEquals(
            "https://example.test/api/v1/modules/todo/icon",
            moduleIconUrlFor(withIcon) {
                requested += it
                "https://example.test/api/v1/modules/$it/icon"
            },
        )
        assertNull(moduleIconUrlFor(withoutIcon) { requested += it; "unused" })
        assertEquals(listOf("todo"), requested)
    }

    @Test
    fun `fallback glyphs match the module family`() {
        assertEquals("€", moduleFallbackGlyph(module("owe-no", "OweNo")))
        assertEquals("N", moduleFallbackGlyph(module("todo", "NotNow")))
        assertEquals("•", moduleFallbackGlyph(module("blank", "  ")))
        assertTrue(moduleFallbackGlyph(module("todo", "NotNow")).isNotEmpty())
    }
}
