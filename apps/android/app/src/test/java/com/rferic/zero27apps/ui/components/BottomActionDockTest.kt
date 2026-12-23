package com.rferic.zero27apps.ui.components

import android.app.Application
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Delete
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.test.assertHasClickAction
import androidx.compose.ui.test.assertHeightIsAtLeast
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performClick
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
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
class BottomActionDockTest {
    @get:Rule
    val compose = createComposeRule()

    private val density get() = compose.onRoot().fetchSemanticsNode().layoutInfo.density.density

    private fun render(
        rtl: Boolean = false,
        content: @androidx.compose.runtime.Composable () -> Unit,
    ) {
        compose.setContent {
            Zero27AppsTheme(preference = ThemePreference.LIGHT) {
                CompositionLocalProvider(
                    LocalStrings provides AppStrings.es,
                    LocalLayoutDirection provides if (rtl) LayoutDirection.Rtl else LayoutDirection.Ltr,
                ) {
                    Box(Modifier.fillMaxWidth()) { content() }
                }
            }
        }
        compose.waitForIdle()
    }

    @Test
    fun `primary sits at the end right of the grouped secondary actions and destructive at the start`() {
        render {
            BottomActionDock(
                navigationBarsPadding = false,
                leading = listOf(
                    destructiveDockAction(
                        label = "Eliminar",
                        onClick = {},
                        icon = Icons.Filled.Delete,
                        iconOnly = true,
                        testTag = "destructive",
                    ),
                ),
                actions = listOf(
                    secondaryDockAction("Compartir", {}, testTag = "secondary"),
                    primaryDockAction("Editar", {}, testTag = "primary"),
                ),
            )
        }
        val rootWidth = compose.onRoot().fetchSemanticsNode().size.width
        val destructive = compose.onNodeWithTag("destructive").fetchSemanticsNode().boundsInRoot
        val secondary = compose.onNodeWithTag("secondary").fetchSemanticsNode().boundsInRoot
        val primary = compose.onNodeWithTag("primary").fetchSemanticsNode().boundsInRoot

        assertTrue("destructive is at the start", destructive.left <= 16.dp.value * density)
        assertTrue("secondary is left of primary", secondary.right <= primary.left)
        assertTrue("primary is at the end", primary.right >= rootWidth - 16.dp.value * density)
        assertTrue("destructive is isolated from the group", destructive.right < secondary.left)
        assertTrue("primary is wider than icon-only destructive", primary.width > destructive.width)
        compose.onNodeWithTag("destructive").assertHeightIsAtLeast(44.dp)
        compose.onNodeWithTag("primary").assertHeightIsAtLeast(44.dp)
    }

    @Test
    fun `more than three actions fold extras into the More overflow menu`() {
        var clicked = ""
        var secondaryA by mutableIntStateOf(0)
        render {
            BottomActionDock(
                navigationBarsPadding = false,
                actions = listOf(
                    secondaryDockAction("Uno", {}, testTag = "a"),
                    secondaryDockAction("Dos", { clicked = "dos" }, testTag = "b"),
                    secondaryDockAction("Tres", {}, testTag = "c"),
                    primaryDockAction("Guardar", {}, testTag = "save"),
                ),
            )
        }
        compose.onNodeWithTag("b").assertDoesNotExist()
        compose.onNodeWithTag("c").assertDoesNotExist()
        compose.onNodeWithTag("bottom-action-more").assertIsDisplayed().assertHasClickAction()
        compose.onNodeWithTag("bottom-action-more").performClick()
        compose.waitForIdle()
        compose.onNodeWithText("Dos").assertIsDisplayed().performClick()
        compose.waitForIdle()
        assertEquals("dos", clicked)
        compose.onNodeWithTag("save").assertIsDisplayed()
    }

    @Test
    fun `rtl mirrors start and end so destructive is at the right and primary at the left`() {
        render(rtl = true) {
            BottomActionDock(
                navigationBarsPadding = false,
                leading = listOf(
                    destructiveDockAction("Eliminar", {}, iconOnly = true, testTag = "destructive"),
                ),
                actions = listOf(primaryDockAction("Editar", {}, testTag = "primary")),
            )
        }
        val destructive = compose.onNodeWithTag("destructive").fetchSemanticsNode().boundsInRoot
        val primary = compose.onNodeWithTag("primary").fetchSemanticsNode().boundsInRoot
        assertTrue("primary is at the end (left in RTL)", primary.right <= destructive.left)
        assertTrue("destructive is at the start (right in RTL)", destructive.left > primary.left)
    }

    @Test
    fun `dialog confirm is at the right of dismiss and destructive confirm uses the danger row`() {
        var confirmed = false
        render {
            AppAlertDialog(
                onDismissRequest = {},
                title = { androidx.compose.material3.Text("¿Eliminar?") },
                text = { androidx.compose.material3.Text("No se puede deshacer") },
                confirmButton = {
                    DialogConfirmButton(
                        label = "Eliminar",
                        onClick = { confirmed = true },
                        destructive = true,
                        testTag = "dialog-confirm",
                    )
                },
                dismissButton = {
                    DialogDismissButton(
                        label = "Cancelar",
                        onClick = {},
                        testTag = "dialog-dismiss",
                    )
                },
            )
        }
        val dismiss = compose.onNodeWithTag("dialog-dismiss").fetchSemanticsNode().boundsInRoot
        val confirm = compose.onNodeWithTag("dialog-confirm").fetchSemanticsNode().boundsInRoot
        assertTrue("dismiss is left of confirm", dismiss.right <= confirm.left)
        compose.onNodeWithTag("dialog-confirm").assertIsDisplayed().performClick()
        compose.waitForIdle()
        assertTrue(confirmed)
    }
}

@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = "es-rES-w360dp-h800dp-xxhdpi", sdk = [35], application = Application::class)
class BottomActionDockNarrowTest {
    @get:Rule
    val compose = createComposeRule()

    @Test
    fun `long labels wrap instead of truncating or scrolling at 360dp`() {
        compose.setContent {
            Zero27AppsTheme(preference = ThemePreference.LIGHT) {
                CompositionLocalProvider(LocalStrings provides AppStrings.es) {
                    Box(Modifier.fillMaxWidth()) {
                        BottomActionDock(
                            navigationBarsPadding = false,
                            leading = listOf(
                                destructiveDockAction(
                                    label = "Eliminar documento",
                                    onClick = {},
                                    iconOnly = true,
                                    testTag = "destructive",
                                ),
                            ),
                            actions = listOf(
                                secondaryDockAction("Cancelar renovación", {}, testTag = "secondary"),
                                primaryDockAction("Guardar cambios", {}, testTag = "primary"),
                            ),
                        )
                    }
                }
            }
        }
        compose.waitForIdle()
        val root = compose.onRoot().fetchSemanticsNode().boundsInRoot
        val tags = listOf("destructive", "secondary", "primary")
        for (tag in tags) {
            val node = compose.onNodeWithTag(tag)
            node.assertIsDisplayed()
            val bounds = node.fetchSemanticsNode().boundsInRoot
            assertTrue("$tag stays inside the 360dp width", bounds.left >= root.left && bounds.right <= root.right)
        }
        compose.onNodeWithText("Guardar cambios").assertIsDisplayed()
        compose.onNodeWithText("Cancelar renovación").assertIsDisplayed()
    }
}
