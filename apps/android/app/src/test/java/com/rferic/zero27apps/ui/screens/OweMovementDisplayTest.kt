package com.rferic.zero27apps.ui.screens

import android.app.Application
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.text.TextLayoutResult
import com.rferic.zero27apps.data.OweMemberDto
import com.rferic.zero27apps.data.OweMovementDto
import com.rferic.zero27apps.data.OweShareDto
import com.rferic.zero27apps.ui.i18n.AppStrings
import com.rferic.zero27apps.ui.i18n.LocalStrings
import com.rferic.zero27apps.ui.theme.ThemePreference
import com.rferic.zero27apps.ui.theme.Tokens
import com.rferic.zero27apps.ui.theme.Zero27AppsTheme
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/**
 * Movement rows in OweNo: a settlement is always a favourable, positive green
 * transfer (paid or received) with no duplicated small amount; an expense keeps
 * its pocket-impact colour, sign and secondary amount. The row title uses the
 * stored description, falling back to "settle" only when it is empty.
 */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = "es-rES-w390dp-h844dp-xxhdpi", sdk = [35], application = Application::class)
class OweMovementDisplayTest {
    @get:Rule
    val compose = createComposeRule()

    private val strings = AppStrings.es
    private val me = OweMemberDto(id = "m-me", displayName = "Eric", state = "active", userId = "user-me")
    private val ana = OweMemberDto(id = "m-ana", displayName = "Ana", state = "active", userId = "user-ana")

    private fun render(movements: List<OweMovementDto>) {
        compose.setContent {
            Zero27AppsTheme(preference = ThemePreference.LIGHT) {
                Surface(color = MaterialTheme.colorScheme.background, modifier = Modifier.fillMaxSize()) {
                    CompositionLocalProvider(LocalStrings provides strings) {
                        Movements(
                            movements = movements,
                            members = listOf(me, ana),
                            currency = "EUR",
                            locale = "es",
                            myMemberId = me.id,
                            emptyText = "Vacío",
                        )
                    }
                }
            }
        }
        compose.waitForIdle()
    }

    private fun colorOf(text: String): Color {
        val node = compose.onNodeWithText(text, useUnmergedTree = true).fetchSemanticsNode()
        val action = node.config[SemanticsActions.GetTextLayoutResult]
        val results = mutableListOf<TextLayoutResult>()
        assertTrue("No text layout for '$text'", action.action?.invoke(results) == true)
        return results.first().layoutInput.style.color
    }

    private fun assertAbsent(text: String) {
        assertEquals(
            "Unexpected text '$text'",
            0,
            compose.onAllNodesWithText(text, useUnmergedTree = true).fetchSemanticsNodes().size,
        )
    }

    private fun movement(
        id: String,
        kind: String,
        description: String,
        amountMinor: Long,
        paidBy: String,
        shares: List<OweShareDto>,
    ) = OweMovementDto(
        id = id,
        kind = kind,
        description = description,
        amountMinor = amountMinor,
        currency = "EUR",
        paidBy = paidBy,
        occurredOn = "2026-12-20",
        shares = shares,
    )

    @Test
    fun `settlement I paid is green and positive with its stored description`() {
        val amount = 60000L
        render(
            listOf(
                movement(
                    id = "s1",
                    kind = "settlement",
                    description = "Pago parcial",
                    amountMinor = amount,
                    paidBy = me.id,
                    shares = listOf(OweShareDto(memberId = ana.id, amountMinor = amount)),
                ),
            ),
        )

        val positive = "+" + formatMinor(amount, "EUR", "es")
        compose.onNodeWithText(positive, useUnmergedTree = true).assertExists()
        assertEquals(Tokens.light.accent, colorOf(positive))
        assertEquals(Tokens.light.accent, colorOf("↑"))
        compose.onNodeWithText("Pago parcial", useUnmergedTree = true).assertExists()
        assertAbsent(strings.settle)
        assertAbsent(formatMinor(amount, "EUR", "es"))
        compose.onNodeWithText("Eric pagó a Ana", substring = true, useUnmergedTree = true).assertExists()
    }

    @Test
    fun `settlement I received is green and positive and falls back to Liquidar when undescribed`() {
        val amount = 60000L
        render(
            listOf(
                movement(
                    id = "s2",
                    kind = "settlement",
                    description = "",
                    amountMinor = amount,
                    paidBy = ana.id,
                    shares = listOf(OweShareDto(memberId = me.id, amountMinor = amount)),
                ),
            ),
        )

        val positive = "+" + formatMinor(amount, "EUR", "es")
        compose.onNodeWithText(positive, useUnmergedTree = true).assertExists()
        assertEquals(Tokens.light.accent, colorOf(positive))
        assertEquals(Tokens.light.accent, colorOf("↑"))
        compose.onNodeWithText(strings.settle, useUnmergedTree = true).assertExists()
        assertAbsent(formatMinor(amount, "EUR", "es"))
        compose.onNodeWithText("Ana pagó a Eric", substring = true, useUnmergedTree = true).assertExists()
    }

    @Test
    fun `expense I owe keeps the destructive negative amount and the small total`() {
        val amount = 20000L
        render(
            listOf(
                movement(
                    id = "e1",
                    kind = "expense",
                    description = "Cena",
                    amountMinor = amount,
                    paidBy = ana.id,
                    shares = listOf(OweShareDto(memberId = me.id, amountMinor = amount)),
                ),
            ),
        )

        val negative = "−" + formatMinor(amount, "EUR", "es")
        compose.onNodeWithText(negative, useUnmergedTree = true).assertExists()
        assertEquals(Tokens.light.destructive, colorOf(negative))
        assertEquals(Tokens.light.destructive, colorOf("↓"))
        compose.onNodeWithText("Cena", useUnmergedTree = true).assertExists()
        compose.onNodeWithText(formatMinor(amount, "EUR", "es"), useUnmergedTree = true).assertExists()
    }

    @Test
    fun `favourable expense still shows positive accent amount and its small total`() {
        val amount = 30000L
        render(
            listOf(
                movement(
                    id = "e2",
                    kind = "expense",
                    description = "Compra",
                    amountMinor = amount,
                    paidBy = me.id,
                    shares = listOf(OweShareDto(memberId = ana.id, amountMinor = amount)),
                ),
            ),
        )

        val positive = "+" + formatMinor(amount, "EUR", "es")
        compose.onNodeWithText(positive, useUnmergedTree = true).assertExists()
        assertEquals(Tokens.light.accent, colorOf(positive))
        compose.onNodeWithText(formatMinor(amount, "EUR", "es"), useUnmergedTree = true).assertExists()
    }
}
