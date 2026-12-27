package com.rferic.zero27apps.ui.screens

import android.app.Application
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.hasAnyAncestor
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isDialog
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onAllNodesWithTag
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextInput
import com.rferic.zero27apps.data.ApiClient
import com.rferic.zero27apps.data.RefreshResult
import com.rferic.zero27apps.ui.i18n.AppStrings
import com.rferic.zero27apps.ui.i18n.LocalStrings
import com.rferic.zero27apps.ui.theme.ThemePreference
import com.rferic.zero27apps.ui.theme.Zero27AppsTheme
import io.ktor.client.engine.mock.MockEngine
import io.ktor.client.engine.mock.respond
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpMethod
import io.ktor.http.HttpStatusCode
import io.ktor.http.headersOf
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicReference
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** The bank accounts tab adds bank accounts and toggles reminders; groups still create from the chooser. */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = "es-rES-w390dp-h844dp-xxhdpi", sdk = [35], application = Application::class)
class FinancesScreenTest {
    @get:Rule
    val compose = createComposeRule()

    private val strings = AppStrings.es

    private fun clickDialogAction(text: String) {
        compose.onNode(
            hasText(text) and hasClickAction() and hasAnyAncestor(isDialog()),
        ).performClick()
        compose.waitForIdle()
    }

    private fun enterGroup(accountId: String = "a1") {
        compose.waitUntil(timeoutMillis = 5_000) {
            compose.onAllNodesWithTag("finances-group-$accountId").fetchSemanticsNodes().isNotEmpty()
        }
        compose.onNodeWithTag("finances-group-$accountId").performClick()
        compose.waitForIdle()
    }

    private fun backToGroups() {
        compose.onNodeWithTag("finances-change-group").performClick()
        compose.waitForIdle()
    }

    private fun openBankAccountsTab() {
        compose.onNodeWithTag("finances-tab-bank-accounts").performScrollTo().performClick()
        compose.waitForIdle()
    }

    @Test
    fun bankAccountsTabAddsABankAccountAndChooserCreatesAGroup() {
        val hasBank = AtomicBoolean(false)
        val hasSecondAccount = AtomicBoolean(false)
        val engine = MockEngine { request ->
            val path = request.url.encodedPath
            val body: String
            val status: HttpStatusCode
            when {
                request.method == HttpMethod.Get && path == "/api/v1/finances/accounts" -> {
                    val banks = if (hasBank.get()) """[{"id":"b1","name":"Nómina","kind":"checking","currency":"EUR"}]""" else "[]"
                    val second = if (hasSecondAccount.get()) {
                        """{"id":"a2","name":"Personal","base_currency":"EUR","role":"owner","bank_accounts":[]}"""
                    } else {
                        ""
                    }
                    val accounts = """{"id":"a1","name":"Familia","base_currency":"EUR","role":"owner","bank_accounts":$banks}""" +
                        (if (second.isNotEmpty()) ",$second" else "")
                    body = """{"accounts":[$accounts]}"""
                    status = HttpStatusCode.OK
                }
                request.method == HttpMethod.Post && path == "/api/v1/finances/accounts/a1/bank-accounts" -> {
                    hasBank.set(true)
                    body = """{"bank_account":{"id":"b1","name":"Nómina","kind":"checking","currency":"EUR"}}"""
                    status = HttpStatusCode.Created
                }
                request.method == HttpMethod.Post && path == "/api/v1/finances/accounts" -> {
                    hasSecondAccount.set(true)
                    body = """{"account":{"id":"a2","name":"Personal","base_currency":"EUR","role":"owner","bank_accounts":[]}}"""
                    status = HttpStatusCode.Created
                }
                path == "/api/v1/finances/envelopes" -> { body = """{"envelopes":[]}"""; status = HttpStatusCode.OK }
                path == "/api/v1/finances/categories" -> { body = "{}"; status = HttpStatusCode.OK }
                path == "/api/v1/finances/imports" -> { body = """{"imports":[]}"""; status = HttpStatusCode.OK }
                path == "/api/v1/finances/accounts/a1/members" ||
                    path == "/api/v1/finances/accounts/a2/members" -> {
                    body = """{"members":[]}"""; status = HttpStatusCode.OK
                }
                path == "/api/v1/currencies" -> {
                    body = """{"default":"EUR","currencies":[{"code":"EUR","enabled":true,"isDefault":true}]}"""
                    status = HttpStatusCode.OK
                }
                else -> { body = "{}"; status = HttpStatusCode.OK }
            }
            respond(content = body, status = status, headers = headersOf(HttpHeaders.ContentType, "application/json"))
        }
        val api = ApiClient("https://example.test", engine, { "token" }, { RefreshResult.Rejected })

        compose.setContent {
            Zero27AppsTheme(preference = ThemePreference.LIGHT) {
                Surface(color = MaterialTheme.colorScheme.background, modifier = Modifier.fillMaxSize()) {
                    CompositionLocalProvider(LocalStrings provides strings) {
                        FinancesScreen(
                            api = api,
                            userId = "u1",
                            locale = "es",
                            onBack = {},
                        )
                    }
                }
            }
        }
        compose.waitForIdle()
        compose.waitUntil(timeoutMillis = 5_000) {
            compose.onAllNodesWithText("Entrar al grupo").fetchSemanticsNodes().isNotEmpty()
        }
        enterGroup("a1")
        openBankAccountsTab()
        compose.onNodeWithText("Sin cuentas bancarias").assertExists()

        compose.onNodeWithTag("finances-add-bank").performClick()
        compose.waitForIdle()
        compose.onAllNodes(hasSetTextAction())[0].performTextInput("Nómina")
        compose.waitForIdle()
        clickDialogAction("Añadir cuenta bancaria")
        compose.waitUntil(timeoutMillis = 5_000) {
            compose.onAllNodesWithTag("finances-bank-b1").fetchSemanticsNodes().isNotEmpty()
        }
        compose.onNodeWithText("Nómina").assertExists()

        backToGroups()
        compose.onNodeWithText("Nuevo grupo").performClick()
        compose.waitForIdle()
        compose.onNode(hasText("Nuevo grupo") and hasAnyAncestor(isDialog())).assertExists()
        compose.onAllNodes(hasSetTextAction())[0].performTextInput("Personal")
        compose.waitForIdle()
        clickDialogAction("Crear grupo")
        compose.waitUntil(timeoutMillis = 5_000) {
            compose.onAllNodesWithTag("finances-change-group").fetchSemanticsNodes().isNotEmpty()
        }
        compose.onNodeWithText("Personal").assertExists()
        assertTrue(hasSecondAccount.get())
    }

    @Test
    fun bankAccountsAndGroupFormsCapitalizeNamesBeforeSubmitting() {
        val bodies = CopyOnWriteArrayList<String>()
        val hasBank = AtomicBoolean(false)
        val hasSecondAccount = AtomicBoolean(false)
        val engine = MockEngine { request ->
            val path = request.url.encodedPath
            val body: String
            val status: HttpStatusCode
            if (request.method == HttpMethod.Post) {
                bodies += (request.body as io.ktor.http.content.OutgoingContent.ByteArrayContent)
                    .bytes()
                    .decodeToString()
            }
            when {
                request.method == HttpMethod.Get && path == "/api/v1/finances/accounts" -> {
                    val banks = if (hasBank.get()) {
                        """[{"id":"b1","name":"Cuenta Nómina","kind":"checking","currency":"EUR"}]"""
                    } else {
                        "[]"
                    }
                    val second = if (hasSecondAccount.get()) {
                        ""","{"id":"a2","name":"Familia","base_currency":"EUR","role":"owner","bank_accounts":[]}"""
                    } else {
                        ""
                    }
                    body = """{"accounts":[{"id":"a1","name":"Casa","base_currency":"EUR","role":"owner","bank_accounts":$banks}$second]}"""
                    status = HttpStatusCode.OK
                }
                request.method == HttpMethod.Post && path == "/api/v1/finances/accounts/a1/bank-accounts" -> {
                    hasBank.set(true)
                    body = """{"bank_account":{"id":"b1","name":"Cuenta Nómina","institution":"IBERDROLA","kind":"checking","currency":"EUR"}}"""
                    status = HttpStatusCode.Created
                }
                request.method == HttpMethod.Post && path == "/api/v1/finances/accounts" -> {
                    hasSecondAccount.set(true)
                    body = """{"account":{"id":"a2","name":"Familia","base_currency":"EUR","role":"owner","bank_accounts":[]}}"""
                    status = HttpStatusCode.Created
                }
                path == "/api/v1/finances/envelopes" -> { body = """{"envelopes":[]}"""; status = HttpStatusCode.OK }
                path == "/api/v1/finances/categories" -> { body = "{}"; status = HttpStatusCode.OK }
                path == "/api/v1/finances/imports" -> { body = """{"imports":[]}"""; status = HttpStatusCode.OK }
                path == "/api/v1/finances/accounts/a1/members" ||
                    path == "/api/v1/finances/accounts/a2/members" -> {
                    body = """{"members":[]}"""; status = HttpStatusCode.OK
                }
                path == "/api/v1/currencies" -> {
                    body = """{"default":"EUR","currencies":[{"code":"EUR","enabled":true,"isDefault":true}]}"""
                    status = HttpStatusCode.OK
                }
                else -> { body = "{}"; status = HttpStatusCode.OK }
            }
            respond(content = body, status = status, headers = headersOf(HttpHeaders.ContentType, "application/json"))
        }
        val api = ApiClient("https://example.test", engine, { "token" }, { RefreshResult.Rejected })

        compose.setContent {
            Zero27AppsTheme(preference = ThemePreference.LIGHT) {
                Surface(color = MaterialTheme.colorScheme.background, modifier = Modifier.fillMaxSize()) {
                    CompositionLocalProvider(LocalStrings provides strings) {
                        FinancesScreen(
                            api = api,
                            userId = "u1",
                            locale = "es",
                            onBack = {},
                        )
                    }
                }
            }
        }
        compose.waitForIdle()
        compose.waitUntil(timeoutMillis = 5_000) {
            compose.onAllNodesWithText("Entrar al grupo").fetchSemanticsNodes().isNotEmpty()
        }
        enterGroup("a1")
        openBankAccountsTab()

        compose.onNodeWithTag("finances-add-bank").performClick()
        compose.waitForIdle()
        compose.onAllNodes(hasSetTextAction())[0].performTextInput("cuenta nómina")
        compose.onAllNodes(hasSetTextAction())[1].performTextInput("IBERDROLA")
        compose.waitForIdle()
        clickDialogAction("Añadir cuenta bancaria")
        compose.waitUntil(timeoutMillis = 5_000) {
            compose.onAllNodesWithTag("finances-bank-b1").fetchSemanticsNodes().isNotEmpty()
        }

        backToGroups()
        compose.onNodeWithText("Nuevo grupo").performClick()
        compose.waitForIdle()
        compose.onAllNodes(hasSetTextAction())[0].performTextInput("familia")
        compose.waitForIdle()
        clickDialogAction("Crear grupo")
        compose.waitUntil(timeoutMillis = 5_000) {
            compose.onAllNodesWithTag("finances-change-group").fetchSemanticsNodes().isNotEmpty()
        }
        compose.onNodeWithText("Familia").assertExists()

        val bankBody = bodies.first { it.contains("institution") }
        assertTrue(bankBody.contains("\"name\":\"Cuenta Nómina\""))
        assertTrue(bankBody.contains("\"institution\":\"IBERDROLA\""))
        val accountBody = bodies.first { it.contains("\"base_currency\"") }
        assertTrue(accountBody.contains("\"name\":\"Familia\""))
    }

    @Test
    fun bankAccountsTabTogglesTheBankAccountReminder() {
        var reminderEnabled = true
        val patchBody = AtomicReference<String?>(null)
        val engine = MockEngine { request ->
            val path = request.url.encodedPath
            val body: String
            val status: HttpStatusCode
            when {
                request.method == HttpMethod.Get && path == "/api/v1/finances/accounts" -> {
                    body =
                        """{"accounts":[{"id":"a1","name":"Familia","base_currency":"EUR","role":"owner","bank_accounts":[
                            {"id":"b1","name":"Nómina","kind":"checking","currency":"EUR",
                             "statement_reminder_enabled":$reminderEnabled}]}]}"""
                    status = HttpStatusCode.OK
                }
                request.method == HttpMethod.Patch &&
                    path == "/api/v1/finances/accounts/a1/bank-accounts/b1" -> {
                    patchBody.set(
                        (request.body as io.ktor.http.content.OutgoingContent.ByteArrayContent)
                            .bytes()
                            .decodeToString(),
                    )
                    reminderEnabled = false
                    body =
                        """{"bank_account":{"id":"b1","name":"Nómina","kind":"checking","currency":"EUR",
                            "statement_reminder_enabled":false}}"""
                    status = HttpStatusCode.OK
                }
                path == "/api/v1/finances/envelopes" -> { body = """{"envelopes":[]}"""; status = HttpStatusCode.OK }
                path == "/api/v1/finances/categories" -> { body = "{}"; status = HttpStatusCode.OK }
                path == "/api/v1/finances/imports" -> { body = """{"imports":[]}"""; status = HttpStatusCode.OK }
                path == "/api/v1/finances/accounts/a1/members" -> { body = """{"members":[]}"""; status = HttpStatusCode.OK }
                path == "/api/v1/currencies" -> {
                    body = """{"default":"EUR","currencies":[{"code":"EUR","enabled":true,"isDefault":true}]}"""
                    status = HttpStatusCode.OK
                }
                else -> { body = "{}"; status = HttpStatusCode.OK }
            }
            respond(content = body, status = status, headers = headersOf(HttpHeaders.ContentType, "application/json"))
        }
        val api = ApiClient("https://example.test", engine, { "token" }, { RefreshResult.Rejected })

        compose.setContent {
            Zero27AppsTheme(preference = ThemePreference.LIGHT) {
                Surface(color = MaterialTheme.colorScheme.background, modifier = Modifier.fillMaxSize()) {
                    CompositionLocalProvider(LocalStrings provides strings) {
                        FinancesScreen(
                            api = api,
                            userId = "u1",
                            locale = "es",
                            onBack = {},
                        )
                    }
                }
            }
        }
        compose.waitForIdle()
        enterGroup("a1")
        openBankAccountsTab()
        compose.onNodeWithText("Recordatorio de extracto pendiente").assertExists()
        compose.onNodeWithTag("finances-bank-reminder-b1").performClick()
        compose.waitUntil(timeoutMillis = 5_000) { patchBody.get() != null }
        assertTrue(patchBody.get()!!.contains("\"statement_reminder_enabled\":false"))
    }

    @Test
    fun initialLoadFailureShowsRetryInsteadOfNoGroupsEmptyState() {
        var failFirst = true
        val engine = MockEngine { request ->
            val path = request.url.encodedPath
            if (request.method == HttpMethod.Get && path == "/api/v1/finances/accounts" && failFirst) {
                failFirst = false
                respond(
                    content = """{"error":{"code":"internal","message":"unavailable"}}""",
                    status = HttpStatusCode.InternalServerError,
                    headers = headersOf(HttpHeaders.ContentType, "application/json"),
                )
            } else {
                val body = when (path) {
                    "/api/v1/finances/accounts" ->
                        """{"accounts":[{"id":"a1","name":"Familia","base_currency":"EUR","role":"owner","bank_accounts":[]}]}"""
                    "/api/v1/finances/envelopes" -> """{"envelopes":[]}"""
                    "/api/v1/finances/categories" -> "{}"
                    "/api/v1/currencies" ->
                        """{"default":"EUR","currencies":[{"code":"EUR","enabled":true,"isDefault":true}]}"""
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
                        FinancesScreen(api = api, userId = "u1", locale = "es", onBack = {})
                    }
                }
            }
        }
        compose.waitForIdle()
        compose.waitUntil(timeoutMillis = 5_000) {
            compose.onAllNodesWithTag("finances-load-retry").fetchSemanticsNodes().isNotEmpty()
        }
        compose.onNodeWithTag("finances-load-error").assertExists()
        assertTrue(compose.onAllNodesWithText("Nuevo grupo").fetchSemanticsNodes().isEmpty())
        compose.onNodeWithTag("finances-load-retry").performClick()
        compose.waitForIdle()
        compose.waitUntil(timeoutMillis = 5_000) {
            compose.onAllNodesWithTag("finances-group-a1").fetchSemanticsNodes().isNotEmpty()
        }
        assertTrue(compose.onAllNodesWithTag("finances-load-retry").fetchSemanticsNodes().isEmpty())
    }
}
