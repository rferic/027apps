package com.rferic.zero27apps.ui.components

import android.app.Application
import androidx.compose.foundation.text.selection.SelectionState
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithText
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = "es-rES-w360dp-h800dp-xxhdpi", sdk = [27], application = Application::class)
class SelectableTextTest {
    @get:Rule
    val compose = createComposeRule()

    @Test
    fun `SelectableText makes its text selectable and keeps the content`() {
        val state = SelectionState()
        compose.setContent {
            SelectableText(
                text = "Pasaporte renovado",
                selectionState = state,
            )
        }
        compose.waitForIdle()
        compose.onNodeWithText("Pasaporte renovado").assertExists()
        compose.runOnIdle { state.selectAll() }
        assertEquals(
            listOf("Pasaporte renovado"),
            state.selectedTexts.map { it.text },
        )
    }
}
