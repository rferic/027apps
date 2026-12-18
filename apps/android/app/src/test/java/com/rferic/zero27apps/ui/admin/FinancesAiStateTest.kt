package com.rferic.zero27apps.ui.admin

import com.rferic.zero27apps.data.AdminModuleSettingDto
import com.rferic.zero27apps.data.AiModelOptionDto
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put
import kotlinx.serialization.json.putJsonArray
import kotlinx.serialization.json.putJsonObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * The Finanzas AI selection must validate and convert exactly like the panel
 * (`apps/admin/src/lib/finances-ai.ts`): prices are required when unknown,
 * limits have floors, and the saved value is a JSON object.
 */
class FinancesAiStateTest {
    private val connector = "11111111-1111-4111-8111-111111111111"
    private val connector2 = "22222222-2222-4222-8222-222222222222"

    private fun choiceJson(
        connectorId: String = connector,
        model: String = "gpt-5-nano",
        inputPrice: Long = 50_000,
        outputPrice: Long = 400_000,
        maxInput: Long = 32_000,
        maxOutput: Long = 8_000,
    ): JsonObject = buildJsonObject {
        put("connector_id", connectorId)
        put("model", model)
        put("input_price_micros_per_mtok", inputPrice)
        put("output_price_micros_per_mtok", outputPrice)
        put("max_input_tokens", maxInput)
        put("max_output_tokens", maxOutput)
    }

    private fun settingJson(primary: JsonObject = choiceJson(), fallbacks: List<JsonObject> = emptyList()): JsonObject =
        buildJsonObject {
            put("primary", primary)
            putJsonArray("fallbacks") { for (fallback in fallbacks) add(fallback) }
        }

    private fun formChoice(
        connectorId: String = connector,
        model: String = "gpt-5-nano",
        inputPrice: String = "0.05",
        outputPrice: String = "0.4",
        maxInput: String = "32000",
        maxOutput: String = "8000",
    ) = FinancesAiFormChoice(
        connectorId = connectorId,
        model = model,
        inputPriceEuros = inputPrice,
        outputPriceEuros = outputPrice,
        maxInputTokens = maxInput,
        maxOutputTokens = maxOutput,
    )

    @Test
    fun `valid stored setting parses and round-trips into the same JSON object`() {
        val raw = settingJson(
            primary = choiceJson(),
            fallbacks = listOf(choiceJson(connectorId = connector2, model = "gpt-4.1-mini")),
        )
        val parsed = AiFinances.parseSetting(raw)
        assertNotNull(parsed)
        assertEquals("gpt-5-nano", parsed!!.primary.model)
        assertEquals(1, parsed.fallbacks.size)
        assertEquals(connector2, parsed.fallbacks.single().connectorId)
        assertEquals(raw, AiFinances.toJsonElement(parsed))
    }

    @Test
    fun `a stored JSON string is accepted like the panel does`() {
        val raw = settingJson().toString()
        val parsed = AiFinances.parseSetting(JsonPrimitive(raw))
        assertNotNull(parsed)
        assertEquals("gpt-5-nano", parsed!!.primary.model)
    }

    @Test
    fun `malformed or missing values parse as not configured`() {
        assertNull(AiFinances.parseSetting(null))
        assertNull(AiFinances.parseSetting(JsonNull))
        assertNull(AiFinances.parseSetting(JsonPrimitive("not json")))
        assertNull(AiFinances.parseSetting(JsonObject(emptyMap())))
        assertNull(AiFinances.parseSetting(JsonArray(emptyList())))
        assertNull(AiFinances.parseSetting(settingJson(primary = choiceJson(connectorId = "not-a-uuid"))))
        assertNull(AiFinances.parseSetting(settingJson(primary = choiceJson(model = ""))))
        assertNull(AiFinances.parseSetting(settingJson(primary = choiceJson(model = "x".repeat(121)))))
        assertNull(AiFinances.parseSetting(settingJson(primary = choiceJson(inputPrice = -1))))
        val fractional = JsonObject(
            choiceJson().toMutableMap().apply {
                put("output_price_micros_per_mtok", JsonPrimitive(1.5))
            },
        )
        assertNull(AiFinances.parseSetting(settingJson(primary = fractional)))
        assertNull(AiFinances.parseSetting(settingJson(primary = choiceJson(maxInput = 999))))
        assertNull(AiFinances.parseSetting(settingJson(primary = choiceJson(maxOutput = 99))))
    }

    @Test
    fun `form state seeds from a stored setting and price conversion is exact`() {
        val stored = AiFinances.parseSetting(settingJson())!!
        val form = AiFinances.formStateFromSetting(stored)
        assertEquals(connector, form.primary.connectorId)
        assertEquals("gpt-5-nano", form.primary.model)
        assertEquals("0.05", form.primary.inputPriceEuros)
        assertEquals("0.4", form.primary.outputPriceEuros)
        assertEquals("32000", form.primary.maxInputTokens)
        assertEquals("8000", form.primary.maxOutputTokens)
        assertTrue(form.fallbacks.isEmpty())
        assertEquals(32_000L, AiFinances.DEFAULT_MAX_INPUT_TOKENS)
        assertEquals(8_000L, AiFinances.DEFAULT_MAX_OUTPUT_TOKENS)
        val empty = AiFinances.formStateFromSetting(null)
        assertEquals("", empty.primary.connectorId)
        assertEquals("32000", empty.primary.maxInputTokens)
        assertEquals("8000", empty.primary.maxOutputTokens)
    }

    @Test
    fun `validation errors follow the panel order for primary then fallbacks`() {
        fun errorOf(state: FinancesAiFormState): String =
            (AiFinances.buildFinancesAiSetting(state) as AiBuild.Invalid).errorKey

        val base = FinancesAiFormState(primary = formChoice())

        assertEquals(
            "aiErrChooseConnectorModel",
            errorOf(base.copy(primary = formChoice(connectorId = ""))),
        )
        assertEquals(
            "aiErrChooseConnectorModel",
            errorOf(base.copy(primary = formChoice(connectorId = "not-a-uuid"))),
        )
        assertEquals("aiErrChooseModel", errorOf(base.copy(primary = formChoice(model = "  "))))
        assertEquals("aiErrChooseModel", errorOf(base.copy(primary = formChoice(model = "x".repeat(121)))))
        assertEquals("aiErrPrices", errorOf(base.copy(primary = formChoice(inputPrice = ""))))
        assertEquals("aiErrPrices", errorOf(base.copy(primary = formChoice(outputPrice = "abc"))))
        assertEquals("aiErrPrices", errorOf(base.copy(primary = formChoice(inputPrice = "-1"))))
        assertEquals("aiErrLimits", errorOf(base.copy(primary = formChoice(maxInput = "999"))))
        assertEquals("aiErrLimits", errorOf(base.copy(primary = formChoice(maxOutput = "99"))))
        assertEquals("aiErrLimits", errorOf(base.copy(primary = formChoice(maxInput = "12.5"))))

        // A broken fallback names the fallback's model, after a valid primary.
        assertEquals(
            "aiErrChooseFallbackModel",
            errorOf(base.copy(fallbacks = listOf(formChoice(model = "")))),
        )
        assertEquals(
            "aiErrChooseConnectorModel",
            errorOf(base.copy(fallbacks = listOf(formChoice(connectorId = "bad")))),
        )
        assertEquals(
            "aiErrPrices",
            errorOf(base.copy(fallbacks = listOf(formChoice(inputPrice = "")))),
        )
        assertEquals(
            "aiErrLimits",
            errorOf(base.copy(fallbacks = listOf(formChoice(maxOutput = "50")))),
        )
    }

    @Test
    fun `a valid form builds the JSON object the module setting PATCH expects`() {
        val state = FinancesAiFormState(
            primary = formChoice(),
            fallbacks = listOf(formChoice(connectorId = connector2, model = "gpt-4.1-mini", inputPrice = "0.4", outputPrice = "1.6")),
        )
        val built = (AiFinances.buildFinancesAiSetting(state) as AiBuild.Ok).value
        val json = AiFinances.toJsonElement(built)
        val primary = json["primary"]!!.jsonObject
        assertEquals(connector, primary["connector_id"]?.jsonPrimitive?.content)
        assertEquals("gpt-5-nano", primary["model"]?.jsonPrimitive?.content)
        assertEquals(50_000L, primary["input_price_micros_per_mtok"]?.jsonPrimitive?.content?.toLong())
        assertEquals(400_000L, primary["output_price_micros_per_mtok"]?.jsonPrimitive?.content?.toLong())
        assertEquals(32_000L, primary["max_input_tokens"]?.jsonPrimitive?.content?.toLong())
        assertEquals(8_000L, primary["max_output_tokens"]?.jsonPrimitive?.content?.toLong())
        val fallbacks = json["fallbacks"]!!.jsonArray
        assertEquals(1, fallbacks.size)
        assertEquals(connector2, fallbacks.single().jsonObject["connector_id"]?.jsonPrimitive?.content)
        assertEquals(400_000L, fallbacks.single().jsonObject["input_price_micros_per_mtok"]?.jsonPrimitive?.content?.toLong())
        // Serialised the setting PATCH sends the object, never a quoted string.
        val text = json.toString()
        assertTrue(text.startsWith("{"))
        assertFalse(text.startsWith("\""))
        assertTrue(Json.parseToJsonElement(text) is JsonObject)
    }

    @Test
    fun `model option auto-fills prices and limits, blank prices when unknown`() {
        val known = AiModelOptionDto(
            model = "gpt-5-nano",
            label = "GPT-5 Nano",
            inputPriceMicrosPerMtok = 50_000,
            outputPriceMicrosPerMtok = 400_000,
            maxInputTokens = 400_000,
            maxOutputTokens = 128_000,
            recommended = true,
        )
        val filled = AiFinances.formChoiceFromModelOption(connector, known)
        assertEquals(connector, filled.connectorId)
        assertEquals("gpt-5-nano", filled.model)
        assertEquals("0.05", filled.inputPriceEuros)
        assertEquals("0.4", filled.outputPriceEuros)
        assertEquals("400000", filled.maxInputTokens)
        assertEquals("128000", filled.maxOutputTokens)
        assertEquals("Recomendado · GPT-5 Nano", AiFinances.optionLabel(known, com.rferic.zero27apps.ui.i18n.AppStrings.es))
        assertEquals("GPT-5 Nano", AiFinances.optionLabel(known.copy(recommended = null), com.rferic.zero27apps.ui.i18n.AppStrings.en))

        val unknown = AiModelOptionDto(model = "custom/model", label = null)
        val manual = AiFinances.formChoiceFromModelOption(connector, unknown)
        assertEquals("", manual.inputPriceEuros)
        assertEquals("", manual.outputPriceEuros)
        assertEquals("32000", manual.maxInputTokens)
        assertEquals("8000", manual.maxOutputTokens)
        assertEquals("custom/model", AiFinances.optionLabel(unknown, com.rferic.zero27apps.ui.i18n.AppStrings.en))
    }

    @Test
    fun `fallbacks add, update, remove and reorder without touching prices`() {
        val a = formChoice(model = "a")
        val b = formChoice(model = "b")
        val c = formChoice(model = "c")
        var state = FinancesAiFormState(primary = a, fallbacks = emptyList())
        state = AiFinances.addFallback(state)
        assertEquals(1, state.fallbacks.size)
        assertEquals("", state.fallbacks.single().connectorId)
        state = AiFinances.withFallback(state, 0, b)
        state = AiFinances.addFallback(state)
        state = AiFinances.withFallback(state, 1, c)
        assertEquals(listOf("b", "c"), state.fallbacks.map { it.model })
        state = AiFinances.moveFallback(state, 1, -1)
        assertEquals(listOf("c", "b"), state.fallbacks.map { it.model })
        state = AiFinances.moveFallback(state, 0, -1)
        assertEquals(listOf("c", "b"), state.fallbacks.map { it.model })
        state = AiFinances.moveFallback(state, 1, 1)
        assertEquals(listOf("c", "b"), state.fallbacks.map { it.model })
        state = AiFinances.moveFallback(state, 0, 1)
        assertEquals(listOf("b", "c"), state.fallbacks.map { it.model })
        state = AiFinances.removeFallback(state, 0)
        assertEquals(listOf("c"), state.fallbacks.map { it.model })
        assertEquals("0.05", state.fallbacks.single().inputPriceEuros)
        state = AiFinances.withPrimary(state, c.copy(connectorId = connector2))
        assertEquals(connector2, state.primary.connectorId)
    }

    @Test
    fun `summary shows the primary model or nothing when unset`() {
        assertNull(AiFinances.summary(null))
        assertNull(AiFinances.summary(JsonNull))
        assertNull(AiFinances.summary(JsonObject(emptyMap())))
        assertEquals("gpt-5-nano", AiFinances.summary(settingJson()))
    }

    @Test
    fun `finances ai setting is its own kind and other objects stay read only`() {
        val aiValue = settingJson()
        val ai = AdminModuleSettingDto(
            key = "finances.ai",
            label = "AI connector and model",
            value = aiValue,
        )
        assertEquals(Modules.SettingKind.FINANCES_AI, Modules.settingKind("finances", ai))
        assertEquals("gpt-5-nano", Modules.financesAiSummary(aiValue))
        assertEquals(
            Modules.SettingKind.READ_ONLY,
            Modules.settingKind("finances", ai.copy(key = "finances.other")),
        )
        assertEquals(
            Modules.SettingKind.READ_ONLY,
            Modules.settingKind("owe-no", ai),
        )
        assertEquals(
            Modules.SettingKind.READ_ONLY,
            Modules.settingKind(JsonObject(emptyMap())),
        )
        val unset = AdminModuleSettingDto(key = "finances.ai", label = "AI", value = JsonNull)
        assertEquals(Modules.SettingKind.FINANCES_AI, Modules.settingKind("finances", unset))
        assertNull(Modules.financesAiSummary(unset.value))
    }
}
