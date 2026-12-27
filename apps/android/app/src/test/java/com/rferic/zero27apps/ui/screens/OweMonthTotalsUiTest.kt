package com.rferic.zero27apps.ui.screens

import android.app.Application
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithText
import com.rferic.zero27apps.data.ApiClient
import com.rferic.zero27apps.data.OweMovementDto
import com.rferic.zero27apps.data.OweShareDto
import com.rferic.zero27apps.data.RefreshResult
import com.rferic.zero27apps.ui.i18n.AppStrings
import com.rferic.zero27apps.ui.i18n.LocalStrings
import com.rferic.zero27apps.ui.privacy.maskedMoney
import com.rferic.zero27apps.ui.theme.ThemePreference
import com.rferic.zero27apps.ui.theme.Zero27AppsTheme
import io.ktor.client.engine.mock.MockEngine
import io.ktor.client.engine.mock.respond
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpStatusCode
import io.ktor.http.headersOf
import java.time.LocalDate
import java.time.YearMonth
import kotlinx.coroutines.Dispatchers
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/**
 * The «This month» line on the activity tab shows both figures of the month,
 * each with its own label: the expenses and the settlements (payments), with
 * the group's currency and locale format. Both read zero when the month has
 * no movements, and other months never count.
 */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = "es-rES-w390dp-h844dp-xxhdpi", sdk = [35], application = Application::class)
class OweMonthTotalsUiTest {
    @get:Rule
    val compose = createComposeRule()

    private val strings = AppStrings.es
    private val month = LocalDate.now().toString().take(7)
    private val previousMonth = YearMonth.now().minusMonths(1).toString()

    private fun movement(
        id: String,
        kind: String,
        amountMinor: Long,
        occurredOn: String,
        paidBy: String = "m-me",
        receiver: String = "m-ana",
    ) = OweMovementDto(
        id = id,
        kind = kind,
        description = "",
        amountMinor = amountMinor,
        currency = "EUR",
        paidBy = paidBy,
        occurredOn = occurredOn,
        shares = listOf(OweShareDto(memberId = receiver, amountMinor = amountMinor)),
    )

    private fun expectedLine(expensesMinor: Long, paymentsMinor: Long): String {
        val expenses = maskedMoney(false, expensesMinor, "EUR", "es")
        val payments = maskedMoney(false, paymentsMinor, "EUR", "es")
        return "Este mes: $expenses en gastos · $payments en pagos"
    }

    private fun renderActivity(movements: List<OweMovementDto>) {
        val movementsJson = movements.joinToString(prefix = "[", postfix = "]") { movement ->
            """{"id":"${movement.id}","kind":"${movement.kind}","description":"","amount_minor":${movement.amountMinor},""" +
                """"currency":"${movement.currency}","paid_by":"${movement.paidBy}","occurred_on":"${movement.occurredOn}",""" +
                """"shares":[${movement.shares.joinToString(",") { """{"memberId":"${it.memberId}","amount_minor":${it.amountMinor}}""" }}]}"""
        }
        val engine = MockEngine.create {
            // Unconfined answers on the caller's dispatcher: Robolectric Compose
            // tests then see the loaded state on the next frame instead of racing
            // a worker thread.
            dispatcher = Dispatchers.Unconfined
            addHandler { request ->
                val path = request.url.encodedPath
                val body = when {
                    path == "/api/v1/owe-no/groups" ->
                        """{"groups":[{"id":"g1","name":"Viaje","currency":"EUR","members":2,"role":"active"}]}"""
                    path == "/api/v1/owe-no/groups/g1" ->
                        """{"group":{"id":"g1","name":"Viaje","currency":"EUR","members":2,"role":"active"},""" +
                            """"members":[{"id":"m-me","display_name":"Eric","state":"active","user_id":"u-me"},""" +
                            """{"id":"m-ana","display_name":"Ana","state":"active","user_id":"u-ana"}]}"""
                    path == "/api/v1/owe-no/groups/g1/movements" -> """{"movements":$movementsJson}"""
                    path == "/api/v1/owe-no/groups/g1/summary" -> """{"summary":{}}"""
                    path == "/api/v1/owe-no/groups/g1/balances" -> """{"balances":[]}"""
                    path == "/api/v1/owe-no/groups/g1/settlement" -> """{"exact":true,"transfers":[]}"""
                    path == "/api/v1/owe-no/groups/g1/categories" -> """{"categories":[]}"""
                    else -> "{}"
                }
                respond(
                    content = body,
                    status = HttpStatusCode.OK,
                    headers = headersOf(HttpHeaders.ContentType, "application/json"),
                )
            }
        }
        val api = ApiClient("https://example.test", engine, { "token" }, { RefreshResult.Rejected })
        compose.setContent {
            Zero27AppsTheme(preference = ThemePreference.LIGHT) {
                Surface(color = MaterialTheme.colorScheme.background, modifier = Modifier.fillMaxSize()) {
                    CompositionLocalProvider(LocalStrings provides strings) {
                        OweNoScreen(
                            api = api,
                            userId = "u-me",
                            locale = "es",
                            initialGroupId = "g1",
                            onBack = {},
                        )
                    }
                }
            }
        }
    }

    private fun assertMonthLine(expensesMinor: Long, paymentsMinor: Long) {
        val expected = expectedLine(expensesMinor, paymentsMinor)
        // Wait for the month line itself to render, not just for the screen's
        // shell: the assertion below checks the same node.
        compose.waitUntil(timeoutMillis = 10_000) {
            compose.onAllNodesWithText(expected, useUnmergedTree = true)
                .fetchSemanticsNodes().isNotEmpty()
        }
        compose.onNodeWithText(expected, useUnmergedTree = true).assertExists()
    }

    @Test
    fun `expenses and a partial payment in the month show both figures labeled`() {
        renderActivity(
            listOf(
                movement("e1", "expense", 410_000, "$month-20", paidBy = "m-ana", receiver = "m-me"),
                movement("s1", "settlement", 60_000, "$month-21"),
            ),
        )

        assertMonthLine(410_000, 60_000)
    }

    @Test
    fun `only expenses in the month show zero payments`() {
        renderActivity(
            listOf(
                movement("e1", "expense", 300_000, "$month-05", paidBy = "m-ana", receiver = "m-me"),
                movement("e2", "expense", 110_000, "$month-19", paidBy = "m-ana", receiver = "m-me"),
            ),
        )

        assertMonthLine(410_000, 0)
    }

    @Test
    fun `movements from another month do not count`() {
        renderActivity(
            listOf(
                movement("e-now", "expense", 100_000, "$month-10", paidBy = "m-ana", receiver = "m-me"),
                movement("e-old", "expense", 500_000, "$previousMonth-10", paidBy = "m-ana", receiver = "m-me"),
                movement("s-old", "settlement", 200_000, "$previousMonth-11"),
            ),
        )

        assertMonthLine(100_000, 0)
    }

    @Test
    fun `no movements in the month show both figures at zero`() {
        renderActivity(
            listOf(
                movement("e-old", "expense", 410_000, "$previousMonth-10", paidBy = "m-ana", receiver = "m-me"),
                movement("s-old", "settlement", 60_000, "$previousMonth-11"),
            ),
        )

        assertMonthLine(0, 0)
    }
}
