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
import com.rferic.zero27apps.ui.privacy.LocalPrivacyMasked
import com.rferic.zero27apps.ui.privacy.maskedMoney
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
 * transfer (paid or received) with the remaining balance between payer and
 * receiver after it instead of the duplicated amount; an expense keeps its
 * pocket-impact colour, sign and secondary amount. The row title uses the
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

    private fun render(
        movements: List<OweMovementDto>,
        history: List<OweMovementDto> = movements,
        historyComplete: Boolean = true,
        masked: Boolean = false,
    ) {
        compose.setContent {
            Zero27AppsTheme(preference = ThemePreference.LIGHT) {
                Surface(color = MaterialTheme.colorScheme.background, modifier = Modifier.fillMaxSize()) {
                    CompositionLocalProvider(
                        LocalStrings provides strings,
                        LocalPrivacyMasked provides masked,
                    ) {
                        Movements(
                            movements = movements,
                            members = listOf(me, ana),
                            currency = "EUR",
                            locale = "es",
                            myMemberId = me.id,
                            emptyText = "Vacío",
                            history = history,
                            historyComplete = historyComplete,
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

    private fun remaining(amountMinor: Long): String =
        strings.settlementRemaining.replace("{amount}", formatMinor(amountMinor, "EUR", "es"))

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
    fun `settlement I paid is green and positive with its stored description and remaining balance`() {
        val paid = 60000L
        val debt = 410000L
        render(
            listOf(
                movement(
                    id = "s1",
                    kind = "settlement",
                    description = "Pago parcial",
                    amountMinor = paid,
                    paidBy = me.id,
                    shares = listOf(OweShareDto(memberId = ana.id, amountMinor = paid)),
                ),
                movement(
                    id = "e-debt",
                    kind = "expense",
                    description = "Cena",
                    amountMinor = debt,
                    paidBy = ana.id,
                    shares = listOf(OweShareDto(memberId = me.id, amountMinor = debt)),
                ),
            ),
        )

        val positive = "+" + formatMinor(paid, "EUR", "es")
        compose.onNodeWithText(positive, useUnmergedTree = true).assertExists()
        assertEquals(Tokens.light.accent, colorOf(positive))
        assertEquals(Tokens.light.accent, colorOf("↑"))
        compose.onNodeWithText("Pago parcial", useUnmergedTree = true).assertExists()
        assertAbsent(strings.settle)
        val leftover = remaining(debt - paid)
        compose.onNodeWithText(leftover, useUnmergedTree = true).assertExists()
        assertEquals(Tokens.light.mutedForeground, colorOf(leftover))
        assertAbsent(formatMinor(paid, "EUR", "es"))
        compose.onNodeWithText("Eric pagó a Ana", substring = true, useUnmergedTree = true).assertExists()
    }

    @Test
    fun `settlement I received is green and positive and falls back to Liquidar when undescribed`() {
        val paid = 60000L
        val debt = 410000L
        render(
            listOf(
                movement(
                    id = "s2",
                    kind = "settlement",
                    description = "",
                    amountMinor = paid,
                    paidBy = ana.id,
                    shares = listOf(OweShareDto(memberId = me.id, amountMinor = paid)),
                ),
                movement(
                    id = "e-debt",
                    kind = "expense",
                    description = "Compra",
                    amountMinor = debt,
                    paidBy = me.id,
                    shares = listOf(OweShareDto(memberId = ana.id, amountMinor = debt)),
                ),
            ),
        )

        val positive = "+" + formatMinor(paid, "EUR", "es")
        compose.onNodeWithText(positive, useUnmergedTree = true).assertExists()
        assertEquals(Tokens.light.accent, colorOf(positive))
        compose.onNodeWithText(strings.settle, useUnmergedTree = true).assertExists()
        compose.onNodeWithText(remaining(debt - paid), useUnmergedTree = true).assertExists()
        assertAbsent(formatMinor(paid, "EUR", "es"))
        compose.onNodeWithText("Ana pagó a Eric", substring = true, useUnmergedTree = true).assertExists()
    }

    @Test
    fun `settlement remaining uses the full group history when the visible list is filtered`() {
        val paid = 60000L
        val debt = 410000L
        val payment = movement(
            id = "s-filtered",
            kind = "settlement",
            description = "Pago parcial",
            amountMinor = paid,
            paidBy = me.id,
            shares = listOf(OweShareDto(memberId = ana.id, amountMinor = paid)),
        )
        val expense = movement(
            id = "e-debt",
            kind = "expense",
            description = "Cena",
            amountMinor = debt,
            paidBy = ana.id,
            shares = listOf(OweShareDto(memberId = me.id, amountMinor = debt)),
        )
        render(movements = listOf(payment), history = listOf(payment, expense))

        compose.onNodeWithText(remaining(debt - paid), useUnmergedTree = true).assertExists()
        assertAbsent("Cena")
    }

    @Test
    fun `settlement remaining is hidden while the group history has more pages`() {
        val paid = 60000L
        val debt = 410000L
        render(
            movements = listOf(
                movement(
                    id = "s-paged",
                    kind = "settlement",
                    description = "Pago parcial",
                    amountMinor = paid,
                    paidBy = me.id,
                    shares = listOf(OweShareDto(memberId = ana.id, amountMinor = paid)),
                ),
                movement(
                    id = "e-debt",
                    kind = "expense",
                    description = "Cena",
                    amountMinor = debt,
                    paidBy = ana.id,
                    shares = listOf(OweShareDto(memberId = me.id, amountMinor = debt)),
                ),
            ),
            historyComplete = false,
        )

        compose.onNodeWithText("+" + formatMinor(paid, "EUR", "es"), useUnmergedTree = true).assertExists()
        assertAbsent(remaining(debt - paid))
        assertAbsent(remaining(0L))
        assertAbsent(formatMinor(paid, "EUR", "es"))
    }

    @Test
    fun `settlement with a whitespace-only description falls back to Liquidar`() {
        val paid = 60000L
        val debt = 410000L
        render(
            listOf(
                movement(
                    id = "s-blank",
                    kind = "settlement",
                    description = "   ",
                    amountMinor = paid,
                    paidBy = me.id,
                    shares = listOf(OweShareDto(memberId = ana.id, amountMinor = paid)),
                ),
                movement(
                    id = "e-debt",
                    kind = "expense",
                    description = "Cena",
                    amountMinor = debt,
                    paidBy = ana.id,
                    shares = listOf(OweShareDto(memberId = me.id, amountMinor = debt)),
                ),
            ),
        )

        compose.onNodeWithText(strings.settle, useUnmergedTree = true).assertExists()
        assertAbsent("   ")
        compose.onNodeWithText(remaining(debt - paid), useUnmergedTree = true).assertExists()
    }

    @Test
    fun `settlement remaining respects the privacy mask`() {
        val paid = 60000L
        val debt = 410000L
        val obscured = maskedMoney(true, 0L, "EUR", "es")
        val payment = movement(
            id = "s-masked",
            kind = "settlement",
            description = "Pago parcial",
            amountMinor = paid,
            paidBy = me.id,
            shares = listOf(OweShareDto(memberId = ana.id, amountMinor = paid)),
        )
        val expense = movement(
            id = "e-debt",
            kind = "expense",
            description = "Cena",
            amountMinor = debt,
            paidBy = ana.id,
            shares = listOf(OweShareDto(memberId = me.id, amountMinor = debt)),
        )
        render(
            movements = listOf(payment),
            history = listOf(payment, expense),
            masked = true,
        )

        compose.onNodeWithText(
            strings.settlementRemaining.replace("{amount}", obscured),
            useUnmergedTree = true,
        ).assertExists()
        compose.onNodeWithText(obscured, useUnmergedTree = true).assertExists()
        assertAbsent(remaining(debt - paid))
        assertAbsent("+" + formatMinor(paid, "EUR", "es"))
    }

    @Test
    fun `settlement that clears the debt shows zero remaining`() {
        val amount = 60000L
        render(
            listOf(
                movement(
                    id = "s3",
                    kind = "settlement",
                    description = "Pago completo",
                    amountMinor = amount,
                    paidBy = me.id,
                    shares = listOf(OweShareDto(memberId = ana.id, amountMinor = amount)),
                ),
                movement(
                    id = "e-debt",
                    kind = "expense",
                    description = "Cena",
                    amountMinor = amount,
                    paidBy = ana.id,
                    shares = listOf(OweShareDto(memberId = me.id, amountMinor = amount)),
                ),
            ),
        )

        compose.onNodeWithText("+" + formatMinor(amount, "EUR", "es"), useUnmergedTree = true).assertExists()
        compose.onNodeWithText(remaining(0L), useUnmergedTree = true).assertExists()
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
