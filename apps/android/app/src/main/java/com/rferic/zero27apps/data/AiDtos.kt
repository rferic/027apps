package com.rferic.zero27apps.data

import io.ktor.http.encodeURLParameter
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonElement

// --- Administración: conectores de IA (paridad con el panel) -----------------
//
// The Core returns connector views in camelCase (the masking view used by the
// panel); write payloads use the snake_case keys its zod schemas accept. No
// response ever carries the API key: only `apiKeyLast4` and `keyStatus`.

@Serializable
data class AiConnectorDto(
    val id: String,
    val name: String,
    val provider: String,
    val apiKeyLast4: String = "",
    val keyStatus: String = "ok",
    val status: String = "active",
    val statusChangedAt: String? = null,
    val lastTestAt: String? = null,
    val lastTestOk: Boolean? = null,
    val lastTestError: String? = null,
    val monthlyCapMicros: Long? = null,
    val billingCurrency: String = "EUR",
    val zeroRetentionConfirmedAt: String? = null,
    val zeroRetentionConfirmedBy: String? = null,
    val sortOrder: Int = 0,
    val archivedAt: String? = null,
    val createdBy: String? = null,
    val createdAt: String = "",
    val updatedAt: String = "",
    /** Spend of the current calendar month; null when the ledger is not wired. */
    val monthlySpentMicros: Long? = null,
    /** The panel's loader adds whether a module setting references it. */
    val referenced: Boolean = false,
    val referencedAsPrimary: Boolean = false,
)

@Serializable
data class AiConnectorListDto(val connectors: List<AiConnectorDto> = emptyList())

@Serializable
data class AiConnectorResponseDto(val connector: AiConnectorDto)

@Serializable
data class AiConnectorReferencesDto(
    val primary: Boolean = false,
    val fallbacks: List<String> = emptyList(),
)

@Serializable
data class AiConnectorArchiveDto(
    val connector: AiConnectorDto,
    val archived: Boolean = true,
    val inUse: Boolean = false,
    val references: AiConnectorReferencesDto = AiConnectorReferencesDto(),
)

@Serializable
data class AiConnectorTestDto(
    val ok: Boolean,
    val error: String? = null,
    val latencyMs: Long? = null,
)

@Serializable
data class AiConnectorTestResponseDto(
    val connector: AiConnectorDto,
    val test: AiConnectorTestDto,
)

@Serializable
data class AiModelOptionDto(
    val model: String,
    val label: String? = null,
    @SerialName("input_price_micros_per_mtok") val inputPriceMicrosPerMtok: Long? = null,
    @SerialName("output_price_micros_per_mtok") val outputPriceMicrosPerMtok: Long? = null,
    @SerialName("max_input_tokens") val maxInputTokens: Long? = null,
    @SerialName("max_output_tokens") val maxOutputTokens: Long? = null,
    val recommended: Boolean? = null,
)

@Serializable
data class AiConnectorModelsDto(
    val provider: String,
    val source: String = "curated",
    val models: List<AiModelOptionDto> = emptyList(),
) {
    fun isCurated(): Boolean = source == "curated"
}

/**
 * `POST /settings/ai/connectors` body. Required fields carry no defaults so
 * the client's `encodeDefaults = false` never drops `zero_retention_confirmed`.
 */
@Serializable
data class AiConnectorCreateBody(
    val name: String,
    val provider: String,
    @SerialName("api_key") val apiKey: String,
    @SerialName("monthly_cap_micros") val monthlyCapMicros: Long? = null,
    @SerialName("billing_currency") val billingCurrency: String,
    @SerialName("zero_retention_confirmed") val zeroRetentionConfirmed: Boolean,
)

/**
 * `PATCH /settings/ai/connectors/{id}` body. A cap is sent as a JSON element so
 * an explicit `null` (clear the cap) survives `explicitNulls = false`, while an
 * omitted property keeps the stored value.
 */
@Serializable
data class AiConnectorUpdateBody(
    val name: String? = null,
    @SerialName("api_key") val apiKey: String? = null,
    @SerialName("monthly_cap_micros") val monthlyCapMicros: JsonElement? = null,
    @SerialName("billing_currency") val billingCurrency: String? = null,
    val archived: Boolean? = null,
)

// --- Administración: uso de IA ------------------------------------------------

/** `GET /settings/ai/usage` filters; the server clamps and validates them. */
data class AiUsageQuery(
    val moduleKey: String? = null,
    val connectorId: String? = null,
    val outcome: String? = null,
    val limit: Int = 50,
    val offset: Int = 0,
) {
    fun params(): List<Pair<String, String>> = buildList {
        moduleKey?.takeIf { it.isNotBlank() }?.let { add("module_key" to it) }
        connectorId?.takeIf { it.isNotBlank() }?.let { add("connector_id" to it) }
        outcome?.takeIf { it.isNotBlank() }?.let { add("outcome" to it) }
        if (limit != 50) add("limit" to limit.toString())
        if (offset > 0) add("offset" to offset.toString())
    }

    fun path(): String {
        val query = params().joinToString("&") { (key, value) ->
            "$key=${value.encodeURLParameter()}"
        }
        return if (query.isEmpty()) "/api/v1/settings/ai/usage" else "/api/v1/settings/ai/usage?$query"
    }
}

@Serializable
data class AiUsageRowDto(
    val id: String,
    val connectorId: String,
    val model: String = "",
    val connectorName: String = "",
    val connectorProvider: String = "",
    val billingCurrency: String = "EUR",
    val moduleKey: String = "",
    val operation: String = "",
    val inputTokens: Long = 0,
    val outputTokens: Long = 0,
    val estimatedMicros: Long = 0,
    val costMicros: Long = 0,
    val outcome: String = "ok",
    val createdAt: String = "",
)

@Serializable
data class AiUsageConnectorTotalDto(
    val connectorId: String,
    val connectorName: String = "",
    val connectorProvider: String = "",
    val billingCurrency: String = "EUR",
    val calls: Long = 0,
    val inputTokens: Long = 0,
    val outputTokens: Long = 0,
    val estimatedMicros: Long = 0,
    val costMicros: Long = 0,
)

@Serializable
data class AiUsageModuleTotalDto(
    val moduleKey: String,
    val calls: Long = 0,
    val inputTokens: Long = 0,
    val outputTokens: Long = 0,
    val estimatedMicros: Long = 0,
    val costMicros: Long = 0,
)

@Serializable
data class AiUsageConnectorRefDto(
    val id: String,
    val name: String = "",
    val provider: String = "",
)

@Serializable
data class AiUsageMonthlyDto(
    val since: String = "",
    val byConnector: List<AiUsageConnectorTotalDto> = emptyList(),
    val byModule: List<AiUsageModuleTotalDto> = emptyList(),
)

@Serializable
data class AiUsageReportDto(
    val rows: List<AiUsageRowDto> = emptyList(),
    val total: Int = 0,
    val modules: List<String> = emptyList(),
    val connectors: List<AiUsageConnectorRefDto> = emptyList(),
    val monthly: AiUsageMonthlyDto = AiUsageMonthlyDto(),
    val limit: Int = 50,
    val offset: Int = 0,
)
