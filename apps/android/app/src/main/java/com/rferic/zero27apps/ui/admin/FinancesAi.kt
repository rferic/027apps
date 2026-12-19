package com.rferic.zero27apps.ui.admin

import com.rferic.zero27apps.data.AiModelOptionDto
import com.rferic.zero27apps.ui.i18n.Strings
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.add
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.doubleOrNull
import kotlinx.serialization.json.longOrNull
import kotlinx.serialization.json.put

/**
 * Pure shape, validation and conversion of the Finanzas AI selection, mirroring
 * `apps/admin/src/lib/finances-ai.ts`:
 *
 * {
 *   primary: { connector_id, model, input_price_micros_per_mtok,
 *              output_price_micros_per_mtok, max_input_tokens, max_output_tokens },
 *   fallbacks: [ ...same shape ]
 * }
 *
 * A choice without prices is never accepted: an unknown price must be entered
 * explicitly, never assumed.
 */
data class FinancesAiChoice(
    val connectorId: String,
    val model: String,
    val inputPriceMicrosPerMtok: Long,
    val outputPriceMicrosPerMtok: Long,
    val maxInputTokens: Long,
    val maxOutputTokens: Long,
)

data class FinancesAiSetting(
    val primary: FinancesAiChoice,
    val fallbacks: List<FinancesAiChoice>,
)

data class FinancesAiFormChoice(
    val connectorId: String = "",
    val model: String = "",
    val inputPriceEuros: String = "",
    val outputPriceEuros: String = "",
    val maxInputTokens: String = AiFinances.DEFAULT_MAX_INPUT_TOKENS.toString(),
    val maxOutputTokens: String = AiFinances.DEFAULT_MAX_OUTPUT_TOKENS.toString(),
)

data class FinancesAiFormState(
    val primary: FinancesAiFormChoice = FinancesAiFormChoice(),
    val fallbacks: List<FinancesAiFormChoice> = emptyList(),
)

object AiFinances {
    const val SETTING_KEY = "finances.ai"
    const val DEFAULT_MAX_INPUT_TOKENS = 32_000L
    const val DEFAULT_MAX_OUTPUT_TOKENS = 8_000L

    private val UUID = Regex(
        "^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$",
        RegexOption.IGNORE_CASE,
    )

    // --- Reading and validation ---------------------------------------------

    fun validate(value: JsonElement?): AiBuild<FinancesAiSetting> {
        val root = value as? JsonObject ?: return AiBuild.Invalid("aiErrChooseConnectorModel")
        val primary = when (val parsed = validateChoice(root["primary"], fallback = false)) {
            is AiBuild.Invalid -> return AiBuild.Invalid(parsed.errorKey)
            is AiBuild.Ok -> parsed.value
        }
        val rawFallbacks = root["fallbacks"]
        if (rawFallbacks != null && rawFallbacks !is JsonNull && rawFallbacks !is JsonArray) {
            return AiBuild.Invalid("aiErrChooseConnectorModel")
        }
        val fallbacks = mutableListOf<FinancesAiChoice>()
        if (rawFallbacks is JsonArray) {
            for (entry in rawFallbacks) {
                when (val parsed = validateChoice(entry, fallback = true)) {
                    is AiBuild.Invalid -> return AiBuild.Invalid(parsed.errorKey)
                    is AiBuild.Ok -> fallbacks.add(parsed.value)
                }
            }
        }
        return AiBuild.Ok(FinancesAiSetting(primary, fallbacks))
    }

    private fun validateChoice(element: JsonElement?, fallback: Boolean): AiBuild<FinancesAiChoice> {
        val choice = element as? JsonObject ?: return AiBuild.Invalid("aiErrChooseConnectorModel")
        val connectorId = stringOf(choice["connector_id"])
        if (connectorId.isEmpty() || !UUID.matches(connectorId)) {
            return AiBuild.Invalid("aiErrChooseConnectorModel")
        }
        val model = stringOf(choice["model"])
        if (model.isEmpty() || model.length > 120) {
            return AiBuild.Invalid(if (fallback) "aiErrChooseFallbackModel" else "aiErrChooseModel")
        }
        val inputPrice = integerOf(choice["input_price_micros_per_mtok"])
        val outputPrice = integerOf(choice["output_price_micros_per_mtok"])
        if (inputPrice == null || outputPrice == null || inputPrice < 0 || outputPrice < 0) {
            return AiBuild.Invalid("aiErrPrices")
        }
        val maxInput = integerOf(choice["max_input_tokens"])
        val maxOutput = integerOf(choice["max_output_tokens"])
        if (maxInput == null || maxOutput == null || maxInput < 1000 || maxOutput < 100) {
            return AiBuild.Invalid("aiErrLimits")
        }
        return AiBuild.Ok(
            FinancesAiChoice(
                connectorId = connectorId,
                model = model,
                inputPriceMicrosPerMtok = inputPrice,
                outputPriceMicrosPerMtok = outputPrice,
                maxInputTokens = maxInput,
                maxOutputTokens = maxOutput,
            ),
        )
    }

    private fun stringOf(element: JsonElement?): String {
        val primitive = element as? JsonPrimitive ?: return ""
        if (!primitive.isString) return ""
        return primitive.content.trim()
    }

    private fun integerOf(element: JsonElement?): Long? {
        val primitive = element as? JsonPrimitive ?: return null
        if (primitive.isString) return null
        primitive.longOrNull?.let { return it }
        val double = primitive.doubleOrNull ?: return null
        if (!double.isFinite() || double != Math.floor(double) || Math.abs(double) > 9_007_199_254_740_991.0) {
            return null
        }
        return double.toLong()
    }

    /**
     * Reads a stored setting: `null` means not configured or malformed. A JSON
     * string carrying the object (older rows) is parsed too, like the panel.
     */
    fun parseSetting(value: JsonElement?): FinancesAiSetting? {
        if (value == null || value is JsonNull) return null
        val element: JsonElement = if (value is JsonPrimitive && value.isString) {
            runCatching { Json.parseToJsonElement(value.content) }.getOrNull() ?: return null
        } else {
            value
        }
        return (validate(element) as? AiBuild.Ok)?.value
    }

    // --- Form state ----------------------------------------------------------

    fun emptyFormChoice(): FinancesAiFormChoice = FinancesAiFormChoice()

    fun formatEuro(micros: Long): String = AiConnectorForm.microsToEuroInput(micros)

    private fun formChoiceFromSetting(choice: FinancesAiChoice): FinancesAiFormChoice =
        FinancesAiFormChoice(
            connectorId = choice.connectorId,
            model = choice.model,
            inputPriceEuros = formatEuro(choice.inputPriceMicrosPerMtok),
            outputPriceEuros = formatEuro(choice.outputPriceMicrosPerMtok),
            maxInputTokens = choice.maxInputTokens.toString(),
            maxOutputTokens = choice.maxOutputTokens.toString(),
        )

    fun formStateFromSetting(setting: FinancesAiSetting?): FinancesAiFormState {
        if (setting == null) return FinancesAiFormState()
        return FinancesAiFormState(
            primary = formChoiceFromSetting(setting.primary),
            fallbacks = setting.fallbacks.map(::formChoiceFromSetting),
        )
    }

    private fun parseLimit(raw: String): Long? {
        val trimmed = raw.trim()
        if (!Regex("^\\d+$").matches(trimmed)) return null
        return trimmed.toLongOrNull()
    }

    private fun formChoiceToChoice(choice: FinancesAiFormChoice, fallback: Boolean): AiBuild<FinancesAiChoice> {
        val connectorId = choice.connectorId.trim()
        if (connectorId.isEmpty() || !UUID.matches(connectorId)) {
            return AiBuild.Invalid("aiErrChooseConnectorModel")
        }
        val model = choice.model.trim()
        if (model.isEmpty() || model.length > 120) {
            return AiBuild.Invalid(if (fallback) "aiErrChooseFallbackModel" else "aiErrChooseModel")
        }
        val inputPrice = when (val parsed = AiConnectorForm.parseEuroInput(choice.inputPriceEuros)) {
            is PriceParse.Valid -> parsed.micros
            else -> return AiBuild.Invalid("aiErrPrices")
        }
        val outputPrice = when (val parsed = AiConnectorForm.parseEuroInput(choice.outputPriceEuros)) {
            is PriceParse.Valid -> parsed.micros
            else -> return AiBuild.Invalid("aiErrPrices")
        }
        val maxInput = parseLimit(choice.maxInputTokens)
        val maxOutput = parseLimit(choice.maxOutputTokens)
        if (maxInput == null || maxOutput == null || maxInput < 1000 || maxOutput < 100) {
            return AiBuild.Invalid("aiErrLimits")
        }
        return AiBuild.Ok(
            FinancesAiChoice(
                connectorId = connectorId,
                model = model,
                inputPriceMicrosPerMtok = inputPrice,
                outputPriceMicrosPerMtok = outputPrice,
                maxInputTokens = maxInput,
                maxOutputTokens = maxOutput,
            ),
        )
    }

    /** Turns the form texts into the validated setting, or an error key. */
    fun buildFinancesAiSetting(state: FinancesAiFormState): AiBuild<FinancesAiSetting> {
        val primary = when (val parsed = formChoiceToChoice(state.primary, fallback = false)) {
            is AiBuild.Invalid -> return AiBuild.Invalid(parsed.errorKey)
            is AiBuild.Ok -> parsed.value
        }
        val fallbacks = mutableListOf<FinancesAiChoice>()
        for (choice in state.fallbacks) {
            when (val parsed = formChoiceToChoice(choice, fallback = true)) {
                is AiBuild.Invalid -> return AiBuild.Invalid(parsed.errorKey)
                is AiBuild.Ok -> fallbacks.add(parsed.value)
            }
        }
        return AiBuild.Ok(FinancesAiSetting(primary, fallbacks))
    }

    /** Auto-fills prices and limits from a known catalogue option. */
    fun formChoiceFromModelOption(connectorId: String, option: AiModelOptionDto): FinancesAiFormChoice =
        FinancesAiFormChoice(
            connectorId = connectorId,
            model = option.model,
            inputPriceEuros = option.inputPriceMicrosPerMtok?.let(::formatEuro) ?: "",
            outputPriceEuros = option.outputPriceMicrosPerMtok?.let(::formatEuro) ?: "",
            maxInputTokens = (option.maxInputTokens ?: DEFAULT_MAX_INPUT_TOKENS).toString(),
            maxOutputTokens = (option.maxOutputTokens ?: DEFAULT_MAX_OUTPUT_TOKENS).toString(),
        )

    // --- Fallback ordering ---------------------------------------------------

    fun withPrimary(state: FinancesAiFormState, choice: FinancesAiFormChoice): FinancesAiFormState =
        state.copy(primary = choice)

    fun withFallback(state: FinancesAiFormState, index: Int, choice: FinancesAiFormChoice): FinancesAiFormState =
        state.copy(
            fallbacks = state.fallbacks.mapIndexed { entryIndex, entry ->
                if (entryIndex == index) choice else entry
            },
        )

    fun addFallback(state: FinancesAiFormState): FinancesAiFormState =
        state.copy(fallbacks = state.fallbacks + emptyFormChoice())

    fun removeFallback(state: FinancesAiFormState, index: Int): FinancesAiFormState =
        state.copy(fallbacks = state.fallbacks.filterIndexed { entryIndex, _ -> entryIndex != index })

    fun moveFallback(state: FinancesAiFormState, index: Int, delta: Int): FinancesAiFormState {
        val target = index + delta
        if (target !in state.fallbacks.indices || index !in state.fallbacks.indices) return state
        val next = state.fallbacks.toMutableList()
        val moved = next.removeAt(index)
        next.add(target, moved)
        return state.copy(fallbacks = next)
    }

    // --- Stored JSON ---------------------------------------------------------

    fun choiceToJson(choice: FinancesAiChoice): JsonObject = buildJsonObject {
        put("connector_id", choice.connectorId)
        put("model", choice.model)
        put("input_price_micros_per_mtok", choice.inputPriceMicrosPerMtok)
        put("output_price_micros_per_mtok", choice.outputPriceMicrosPerMtok)
        put("max_input_tokens", choice.maxInputTokens)
        put("max_output_tokens", choice.maxOutputTokens)
    }

    fun toJsonElement(setting: FinancesAiSetting): JsonObject = buildJsonObject {
        put("primary", choiceToJson(setting.primary))
        put("fallbacks", buildJsonArray { for (fallback in setting.fallbacks) add(choiceToJson(fallback)) })
    }

    /** One-line row summary: the primary model, or null when not configured. */
    fun summary(value: JsonElement?): String? = parseSetting(value)?.primary?.model

    /** Model option label as the panel select shows it. */
    fun optionLabel(option: AiModelOptionDto, strings: Strings): String {
        val label = option.label?.takeIf { it.isNotBlank() } ?: option.model
        return if (option.recommended == true) "${strings.aiFinancesRecommended} · $label" else label
    }
}
