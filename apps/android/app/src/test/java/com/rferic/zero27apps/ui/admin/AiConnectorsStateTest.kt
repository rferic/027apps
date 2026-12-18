package com.rferic.zero27apps.ui.admin

import com.rferic.zero27apps.data.AiConnectorDto
import com.rferic.zero27apps.data.AiConnectorTestDto
import com.rferic.zero27apps.data.ApiException
import com.rferic.zero27apps.ui.i18n.AppStrings
import java.time.ZoneId
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class AiConnectorsStateTest {
    private val es = AppStrings.es
    private val en = AppStrings.en
    private val json = Json {
        ignoreUnknownKeys = true
        explicitNulls = false
        encodeDefaults = false
    }

    private fun connector(
        id: String = "11111111-1111-4111-8111-111111111111",
        name: String = "Casa",
        provider: String = "openai",
        last4: String = "wxyz",
        archivedAt: String? = null,
        status: String = "active",
        keyStatus: String = "ok",
        cap: Long? = 5_000_000,
        spent: Long? = 1_250_000,
        referenced: Boolean = false,
    ) = AiConnectorDto(
        id = id,
        name = name,
        provider = provider,
        apiKeyLast4 = last4,
        status = status,
        keyStatus = keyStatus,
        archivedAt = archivedAt,
        monthlyCapMicros = cap,
        monthlySpentMicros = spent,
        referenced = referenced,
    )

    @Test
    fun `providers keep the panel order, labels and neutral fallback`() {
        assertEquals(
            listOf("openai", "gemini", "anthropic", "openrouter", "opencode_console"),
            AiProviders.all().map { it.id },
        )
        assertEquals("OpenAI", AiProviders.label("openai"))
        assertEquals("Claude (Anthropic)", AiProviders.label("anthropic"))
        assertEquals("OpenCode Console", AiProviders.label("opencode_console"))
        assertEquals("unknown", AiProviders.mark("not-a-provider"))
        assertEquals("openai", AiProviders.mark("openai"))
        assertEquals("whatever", AiProviders.label("whatever"))
        for (provider in AiProviders.all()) {
            assertTrue("${provider.id} needs a description key", en.getString(provider.descriptionKey).isNotBlank())
            assertEquals(provider.id, AiProviderMarks.kind(provider.id))
        }
        assertEquals("unknown", AiProviderMarks.kind("mystery"))
    }

    private fun com.rferic.zero27apps.ui.i18n.Strings.getString(name: String): String =
        when (name) {
            "aiProviderOpenaiDescription" -> aiProviderOpenaiDescription
            "aiProviderGeminiDescription" -> aiProviderGeminiDescription
            "aiProviderAnthropicDescription" -> aiProviderAnthropicDescription
            "aiProviderOpenRouterDescription" -> aiProviderOpenRouterDescription
            "aiProviderOpencodeDescription" -> aiProviderOpencodeDescription
            else -> ""
        }

    @Test
    fun `active and archived lists split on archivedAt`() {
        val live = connector(id = "a")
        val gone = connector(id = "b", archivedAt = "2026-12-14T10:00:00Z")
        assertEquals(listOf("a"), AiConnectors.active(listOf(live, gone)).map { it.id })
        assertEquals(listOf("b"), AiConnectors.archived(listOf(live, gone)).map { it.id })
    }

    @Test
    fun `status and key badges map to labels and tones`() {
        assertEquals("Activo", AiConnectors.statusLabel("active", es))
        assertEquals("Sin saldo", AiConnectors.statusLabel("no_balance", es))
        assertEquals("Error", AiConnectors.statusLabel("error", es))
        assertEquals(AiTone.SUCCESS, AiConnectors.statusTone("active"))
        assertEquals(AiTone.WARNING, AiConnectors.statusTone("no_balance"))
        assertEquals(AiTone.DESTRUCTIVE, AiConnectors.statusTone("error"))
        assertEquals("Clave OK", AiConnectors.keyLabel("ok", es))
        assertEquals("Clave ilegible", AiConnectors.keyLabel("unreadable", es))
        assertEquals(AiTone.SUCCESS, AiConnectors.keyTone("ok"))
        assertEquals(AiTone.DESTRUCTIVE, AiConnectors.keyTone("unreadable"))
    }

    @Test
    fun `the key is only ever shown masked`() {
        val masked = AiConnectors.maskedKey(connector(last4 = "wxyz"))
        assertEquals("····wxyz", masked)
        assertFalse(masked.contains("sk-live"))
    }

    @Test
    fun `spend percent handles no cap, zero cap and overflow`() {
        assertNull(AiConnectors.spendPercent(connector(cap = null)))
        assertEquals(25, AiConnectors.spendPercent(connector(cap = 5_000_000, spent = 1_250_000)))
        assertEquals(100, AiConnectors.spendPercent(connector(cap = 1_000_000, spent = 9_000_000)))
        assertEquals(0, AiConnectors.spendPercent(connector(cap = 0, spent = 0)))
        assertEquals(100, AiConnectors.spendPercent(connector(cap = 0, spent = 1)))
        assertEquals(0, AiConnectors.spendPercent(connector(cap = 5_000_000, spent = 0)))
    }

    @Test
    fun `in-use badge reflects either reference flag`() {
        assertFalse(AiConnectors.isInUse(connector(referenced = false)))
        assertTrue(AiConnectors.isInUse(connector(referenced = true)))
        assertTrue(
            AiConnectors.isInUse(connector(referenced = false).copy(referencedAsPrimary = true)),
        )
    }

    @Test
    fun `last test text reads the stored result or never tested`() {
        val never = connector()
        assertEquals("Nunca probado", AiConnectors.lastTestText(never, es, "es", ZoneId.of("UTC")))
        val ok = never.copy(lastTestAt = "2026-12-14T10:00:00Z", lastTestOk = true, lastTestError = null)
        val text = AiConnectors.lastTestText(ok, es, "es", ZoneId.of("UTC"))
        assertTrue(text, text.startsWith("Última prueba correcta · "))
        val failed = ok.copy(lastTestOk = false, lastTestError = "test_failed")
        val failedText = AiConnectors.lastTestText(failed, es, "es", ZoneId.of("UTC"))
        assertTrue(failedText, failedText.startsWith("Última prueba fallida · "))
        assertTrue(failedText, failedText.endsWith("(test_failed)"))
    }

    @Test
    fun `live test result text is friendly`() {
        assertEquals("Prueba correcta.", AiConnectors.liveTestText(AiConnectorTestDto(ok = true), es))
        assertEquals(
            "Prueba fallida: test_failed",
            AiConnectors.liveTestText(AiConnectorTestDto(ok = false, error = "test_failed"), es),
        )
    }

    @Test
    fun `archive refusal maps the primary-without-fallback reason`() {
        val refusal = ApiException(
            code = "conflict",
            status = 409,
            message = "conflict",
            reason = "connector_is_primary_without_fallback",
        )
        assertEquals("aiArchiveRefusedPrimary", AiConnectors.archiveFailureKey(refusal))
        assertEquals("aiArchiveFailed", AiConnectors.archiveFailureKey(ApiException("internal", 500)))
        assertEquals("aiRestoreFailed", AiConnectors.restoreFailureKey())
        assertEquals("aiArchivedInUseNotice", AiConnectors.archiveNoticeKey(inUse = true))
        assertEquals("aiArchivedNotice", AiConnectors.archiveNoticeKey(inUse = false))
    }

    @Test
    fun `euro input parses comma, decimals and rejects garbage`() {
        assertEquals(PriceParse.Blank, AiConnectorForm.parseEuroInput("  "))
        assertEquals(PriceParse.Valid(3_000_000), AiConnectorForm.parseEuroInput("3"))
        assertEquals(PriceParse.Valid(3_500_000), AiConnectorForm.parseEuroInput("3,5"))
        assertEquals(PriceParse.Valid(3_500_000), AiConnectorForm.parseEuroInput(" 3.500000 "))
        assertEquals(PriceParse.Valid(0), AiConnectorForm.parseEuroInput("0"))
        assertEquals(PriceParse.Invalid, AiConnectorForm.parseEuroInput("abc"))
        assertEquals(PriceParse.Invalid, AiConnectorForm.parseEuroInput("-1"))
        assertEquals(PriceParse.Invalid, AiConnectorForm.parseEuroInput("1.1234567"))
        assertEquals("3.5", AiConnectorForm.microsToEuroInput(3_500_000))
        assertEquals("0", AiConnectorForm.microsToEuroInput(0))
    }

    @Test
    fun `edit form keeps the key empty and pre-fills the rest`() {
        val values = AiConnectorForm.formValuesFromConnector(
            connector(name = "Casa", cap = 5_000_000, last4 = "wxyz"),
        )
        assertEquals("openai", values.provider)
        assertEquals("Casa", values.name)
        assertEquals("", values.apiKey)
        assertEquals("5", values.monthlyCapEuros)
        assertEquals("EUR", values.billingCurrency)
        assertFalse(values.zeroRetentionConfirmed)
        val noCap = AiConnectorForm.formValuesFromConnector(connector(cap = null))
        assertEquals("", noCap.monthlyCapEuros)
    }

    @Test
    fun `create requires zero retention, key and valid fields`() {
        val base = AiConnectorForm.initial()
        fun keyOf(values: AiConnectorFormValues): String? =
            (AiConnectorForm.buildCreatePayload(values) as? AiBuild.Invalid)?.errorKey

        assertEquals("aiZeroRetentionRequired", keyOf(base.copy(apiKey = "sk-live-1234")))
        assertEquals(
            "aiErrEnterKey",
            keyOf(base.copy(zeroRetentionConfirmed = true)),
        )
        assertEquals(
            "aiErrKeyShort",
            keyOf(base.copy(zeroRetentionConfirmed = true, apiKey = "abc")),
        )
        assertEquals(
            "aiErrKeyLong",
            keyOf(base.copy(zeroRetentionConfirmed = true, apiKey = "x".repeat(513))),
        )
        assertEquals(
            "aiErrInvalidNumbers",
            keyOf(base.copy(zeroRetentionConfirmed = true, apiKey = "sk-live-1234", monthlyCapEuros = "abc")),
        )
        assertEquals(
            "aiErrCurrency",
            keyOf(base.copy(zeroRetentionConfirmed = true, apiKey = "sk-live-1234", billingCurrency = "EURO")),
        )
        assertEquals(
            "aiErrNameTooLong",
            keyOf(
                base.copy(
                    zeroRetentionConfirmed = true,
                    apiKey = "sk-live-1234",
                    name = "x".repeat(81),
                ),
            ),
        )
        assertEquals(
            "aiErrSelectProvider",
            keyOf(base.copy(zeroRetentionConfirmed = true, apiKey = "sk-live-1234", provider = "mystery")),
        )
    }

    @Test
    fun `create payload defaults the name to the provider and always confirms retention`() {
        val values = AiConnectorForm.initial().copy(
            provider = "gemini",
            apiKey = " AIza-secret-key ",
            monthlyCapEuros = "3,5",
            billingCurrency = "usd",
            zeroRetentionConfirmed = true,
        )
        val payload = (AiConnectorForm.buildCreatePayload(values) as AiBuild.Ok).value
        assertEquals("Google Gemini", payload.name)
        assertEquals("gemini", payload.provider)
        assertEquals("AIza-secret-key", payload.apiKey)
        assertEquals(3_500_000L, payload.monthlyCapMicros)
        assertEquals("USD", payload.billingCurrency)
        assertTrue(payload.zeroRetentionConfirmed)
        val jsonText = json.encodeToString(com.rferic.zero27apps.data.AiConnectorCreateBody.serializer(), payload)
        val encoded = json.parseToJsonElement(jsonText).jsonObject
        assertEquals("true", encoded["zero_retention_confirmed"]?.jsonPrimitive?.content)
        assertEquals(3_500_000L, encoded["monthly_cap_micros"]?.jsonPrimitive?.content?.toLong())
    }

    @Test
    fun `update omits a blank key and sends null to clear the cap`() {
        val values = AiConnectorForm.formValuesFromConnector(connector(cap = 5_000_000))
        val unchanged = (AiConnectorForm.buildUpdatePayload(values) as AiBuild.Ok).value
        assertNull(unchanged.apiKey)
        val encoded = json.parseToJsonElement(
            json.encodeToString(com.rferic.zero27apps.data.AiConnectorUpdateBody.serializer(), unchanged),
        ).jsonObject
        assertFalse(encoded.containsKey("api_key"))
        assertEquals(5_000_000L, encoded["monthly_cap_micros"]?.jsonPrimitive?.content?.toLong())
        assertEquals("Casa", encoded["name"]?.jsonPrimitive?.content)
        assertEquals("EUR", encoded["billing_currency"]?.jsonPrimitive?.content)

        val cleared = (AiConnectorForm.buildUpdatePayload(values.copy(monthlyCapEuros = "")) as AiBuild.Ok).value
        assertEquals(JsonNull, cleared.monthlyCapMicros)
        val clearedJson = json.parseToJsonElement(
            json.encodeToString(com.rferic.zero27apps.data.AiConnectorUpdateBody.serializer(), cleared),
        ).jsonObject
        assertTrue(clearedJson.containsKey("monthly_cap_micros"))
        assertTrue(clearedJson["monthly_cap_micros"] is JsonNull)

        val rotated = (
            AiConnectorForm.buildUpdatePayload(values.copy(apiKey = "sk-new-key-9999")) as AiBuild.Ok
            ).value
        assertEquals("sk-new-key-9999", rotated.apiKey)
    }

    @Test
    fun `update validation rejects a short replacement key`() {
        val values = AiConnectorForm.formValuesFromConnector(connector()).copy(apiKey = "abc")
        assertEquals("aiErrKeyShort", (AiConnectorForm.buildUpdatePayload(values) as AiBuild.Invalid).errorKey)
    }

    @Test
    fun `restore body only carries archived false`() {
        val body = AiConnectorForm.restoreBody()
        val encoded = json.parseToJsonElement(
            json.encodeToString(com.rferic.zero27apps.data.AiConnectorUpdateBody.serializer(), body),
        ).jsonObject
        assertEquals(setOf("archived"), encoded.keys)
        assertEquals("false", encoded["archived"]?.jsonPrimitive?.content)
    }

    @Test
    fun `update without provider validation accepts an unknown stored provider as openai`() {
        val values = AiConnectorForm.formValuesFromConnector(connector(provider = "mystery"))
        assertEquals("openai", values.provider)
        assertNotNull(AiConnectorForm.buildUpdatePayload(values) as? AiBuild.Ok)
    }

    @Test
    fun `archive copy switches when a module still uses the connector`() {
        val unused = connector(referenced = false)
        val used = connector(referenced = true)
        assertEquals(es.aiArchiveCopy, AiConnectors.archiveConfirmText(unused, es))
        assertEquals(es.aiArchiveInUseCopy, AiConnectors.archiveConfirmText(used, es))
        assertTrue(unused.copy(referencedAsPrimary = true).let { AiConnectors.isInUse(it) })
    }

    @Test
    fun `cap element helper keeps null explicit`() {
        assertEquals(JsonNull, AiConnectorForm.capElement(null))
        assertEquals(JsonPrimitive(3L), AiConnectorForm.capElement(3L))
        val updated = (AiConnectorForm.buildUpdatePayload(
            AiConnectorForm.initial().copy(name = "Casa", billingCurrency = "EUR", monthlyCapEuros = ""),
        ) as AiBuild.Ok).value
        assertEquals("Casa", updated.name)
        assertEquals("EUR", updated.billingCurrency)
        assertEquals(JsonNull, updated.monthlyCapMicros)
    }
}
