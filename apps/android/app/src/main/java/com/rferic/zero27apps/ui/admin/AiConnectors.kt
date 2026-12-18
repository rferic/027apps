package com.rferic.zero27apps.ui.admin

import com.rferic.zero27apps.data.AiConnectorCreateBody
import com.rferic.zero27apps.data.AiConnectorDto
import com.rferic.zero27apps.data.AiConnectorUpdateBody
import com.rferic.zero27apps.data.ApiException
import com.rferic.zero27apps.ui.i18n.Strings
import com.rferic.zero27apps.ui.privacy.currencySymbol
import java.math.BigDecimal
import java.text.NumberFormat
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.time.format.FormatStyle
import java.util.Currency
import java.util.Locale
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonPrimitive

/** The five providers the Core gateway ships, in the panel's order. */
object AiProviders {
    enum class Provider(val id: String, val label: String, val descriptionKey: String) {
        OPENAI("openai", "OpenAI", "aiProviderOpenaiDescription"),
        GEMINI("gemini", "Google Gemini", "aiProviderGeminiDescription"),
        ANTHROPIC("anthropic", "Claude (Anthropic)", "aiProviderAnthropicDescription"),
        OPENROUTER("openrouter", "OpenRouter", "aiProviderOpenRouterDescription"),
        OPENCODE_CONSOLE("opencode_console", "OpenCode Console", "aiProviderOpencodeDescription"),
    }

    fun all(): List<Provider> = Provider.entries.toList()

    fun byId(id: String): Provider? = Provider.entries.firstOrNull { it.id == id }

    /** Brand name for a known provider; an unknown id keeps its raw value. */
    fun label(provider: String): String = byId(provider)?.label ?: provider

    /** The mark to paint: a known provider id, or `unknown` for the neutral glyph. */
    fun mark(provider: String): String = byId(provider)?.id ?: UNKNOWN_MARK

    const val UNKNOWN_MARK = "unknown"
}

/** Badge tone the admin screens paint; never a raw colour. */
enum class AiTone { SUCCESS, WARNING, DESTRUCTIVE, NEUTRAL }

/** Result of a pure payload builder: the value to send, or a string key. */
sealed interface AiBuild<out T> {
    data class Ok<T>(val value: T) : AiBuild<T>
    data class Invalid(val errorKey: String) : AiBuild<Nothing>
}

sealed interface PriceParse {
    data object Blank : PriceParse
    data class Valid(val micros: Long) : PriceParse
    data object Invalid : PriceParse
}

object AiFormat {
    /** Micros of the connector's currency as money (2 to 4 decimals). */
    fun formatMicros(micros: Long, currency: String, locale: String): String {
        val amount = micros / 1_000_000.0
        return runCatching {
            NumberFormat.getCurrencyInstance(Locale.forLanguageTag(locale)).apply {
                this.currency = Currency.getInstance(currency)
                minimumFractionDigits = 2
                maximumFractionDigits = 4
            }.format(amount)
        }.getOrDefault("$amount $currency")
    }

    /** Privacy-aware money: the eye masks every amount the screen prints. */
    fun formatMicrosMasked(masked: Boolean, micros: Long, currency: String, locale: String): String =
        if (masked) "••• ${currencySymbol(currency)}" else formatMicros(micros, currency, locale)

    fun formatTokens(value: Long, locale: String): String =
        runCatching { NumberFormat.getIntegerInstance(Locale.forLanguageTag(locale)).format(value) }
            .getOrDefault(value.toString())

    fun formatDate(iso: String?, locale: String, zone: ZoneId = ZoneId.systemDefault()): String? {
        if (iso.isNullOrBlank()) return null
        return runCatching {
            DateTimeFormatter.ofLocalizedDate(FormatStyle.MEDIUM)
                .withLocale(Locale.forLanguageTag(locale))
                .withZone(zone)
                .format(Instant.parse(iso))
        }.getOrNull()
    }

    fun formatDateTime(iso: String?, locale: String, zone: ZoneId = ZoneId.systemDefault()): String? {
        if (iso.isNullOrBlank()) return null
        return runCatching {
            DateTimeFormatter.ofLocalizedDateTime(FormatStyle.MEDIUM, FormatStyle.SHORT)
                .withLocale(Locale.forLanguageTag(locale))
                .withZone(zone)
                .format(Instant.parse(iso))
        }.getOrNull()
    }

    /** Friendly module name for a `module_key`; unknown keys keep their key. */
    fun moduleLabel(moduleKey: String, financesLabel: String): String = when (moduleKey) {
        "finances" -> financesLabel
        "notnow", "todo" -> "NotNow"
        "oweno", "owe-no" -> "OweNo"
        "fixture" -> "Fixture"
        else -> moduleKey.replaceFirstChar { it.uppercase() }
    }
}

object AiConnectors {
    fun active(connectors: List<AiConnectorDto>): List<AiConnectorDto> =
        connectors.filter { it.archivedAt == null }

    fun archived(connectors: List<AiConnectorDto>): List<AiConnectorDto> =
        connectors.filter { it.archivedAt != null }

    fun statusLabel(status: String, strings: Strings): String = when (status) {
        "active" -> strings.aiStatusActive
        "no_balance" -> strings.aiStatusNoBalance
        else -> strings.aiStatusError
    }

    fun statusTone(status: String): AiTone = when (status) {
        "active" -> AiTone.SUCCESS
        "no_balance" -> AiTone.WARNING
        else -> AiTone.DESTRUCTIVE
    }

    fun keyLabel(keyStatus: String, strings: Strings): String =
        if (keyStatus == "ok") strings.aiKeyOk else strings.aiKeyUnreadable

    fun keyTone(keyStatus: String): AiTone =
        if (keyStatus == "ok") AiTone.SUCCESS else AiTone.DESTRUCTIVE

    /** Only the masked fragment is ever rendered; no response carries the key. */
    fun maskedKey(connector: AiConnectorDto): String = "····${connector.apiKeyLast4}"

    fun isInUse(connector: AiConnectorDto): Boolean = connector.referenced || connector.referencedAsPrimary

    /** Spend against the monthly cap, 0..100; null when the connector has no cap. */
    fun spendPercent(connector: AiConnectorDto): Int? {
        val cap = connector.monthlyCapMicros ?: return null
        val spent = connector.monthlySpentMicros ?: 0L
        return when {
            cap <= 0L -> if (spent > 0L) 100 else 0
            else -> ((spent.toDouble() / cap.toDouble()) * 100).toInt().coerceIn(0, 100)
        }
    }

    /** The last stored test as one line, like the panel card. */
    fun lastTestText(
        connector: AiConnectorDto,
        strings: Strings,
        locale: String,
        zone: ZoneId = ZoneId.systemDefault(),
    ): String {
        val at = connector.lastTestAt ?: return strings.aiNeverTested
        val date = AiFormat.formatDate(at, locale, zone) ?: at
        val outcome = if (connector.lastTestOk == true) strings.aiLastTestOk else strings.aiLastTestFailed
        val error = connector.lastTestError?.takeIf { it.isNotBlank() }?.let { " ($it)" } ?: ""
        return "$outcome · $date$error"
    }

    fun liveTestText(test: com.rferic.zero27apps.data.AiConnectorTestDto, strings: Strings): String =
        if (test.ok) strings.aiTestSucceeded
        else strings.aiTestFailed.replace("{error}", test.error ?: "error")

    fun archiveConfirmText(connector: AiConnectorDto, strings: Strings): String =
        if (isInUse(connector)) strings.aiArchiveInUseCopy else strings.aiArchiveCopy

    fun archiveNoticeKey(inUse: Boolean): String =
        if (inUse) "aiArchivedInUseNotice" else "aiArchivedNotice"

    /** Maps the server's refusal to the panel's wording (only-primary-without-fallback). */
    fun archiveFailureKey(error: Throwable): String =
        if (error is ApiException && error.code == "conflict" &&
            error.reason == "connector_is_primary_without_fallback"
        ) {
            "aiArchiveRefusedPrimary"
        } else {
            "aiArchiveFailed"
        }

    fun restoreFailureKey(): String = "aiRestoreFailed"
}

/** Editable fields of the connector sheet (same conversions as the panel form). */
data class AiConnectorFormValues(
    val provider: String = "openai",
    val name: String = "",
    val apiKey: String = "",
    val monthlyCapEuros: String = "",
    val billingCurrency: String = "EUR",
    val zeroRetentionConfirmed: Boolean = false,
)

object AiConnectorForm {
    fun initial(): AiConnectorFormValues = AiConnectorFormValues()

    /** Micros → the decimal euro text pre-filled in the form. */
    fun microsToEuroInput(micros: Long): String =
        BigDecimal(micros).movePointLeft(6).stripTrailingZeros().toPlainString()

    /** "3", "3,5" or "3.500000" into micros; blank and invalid are distinct. */
    fun parseEuroInput(raw: String): PriceParse {
        val normalized = raw.trim().replace(Regex("\\s"), "").replace(',', '.')
        if (normalized.isEmpty()) return PriceParse.Blank
        if (!Regex("^\\d+(\\.\\d{1,6})?$").matches(normalized)) return PriceParse.Invalid
        return runCatching {
            val micros = BigDecimal(normalized).movePointRight(6).toBigInteger().longValueExact()
            if (micros < 0) PriceParse.Invalid else PriceParse.Valid(micros)
        }.getOrDefault(PriceParse.Invalid)
    }

    fun formValuesFromConnector(connector: AiConnectorDto): AiConnectorFormValues = AiConnectorFormValues(
        provider = AiProviders.byId(connector.provider)?.id ?: AiProviders.Provider.OPENAI.id,
        name = connector.name,
        apiKey = "",
        monthlyCapEuros = connector.monthlyCapMicros?.let { microsToEuroInput(it) } ?: "",
        billingCurrency = connector.billingCurrency,
        zeroRetentionConfirmed = false,
    )

    private fun normalizeCurrency(raw: String): String? {
        val currency = raw.trim().uppercase(Locale.ROOT)
        if (currency.isEmpty()) return "EUR"
        return if (Regex("^[A-Z]{3}$").matches(currency)) currency else null
    }

    private sealed interface Common {
        data class Valid(
            val provider: AiProviders.Provider,
            val name: String,
            val cap: Long?,
            val currency: String,
        ) : Common

        data class Invalid(val errorKey: String) : Common
    }

    private fun common(values: AiConnectorFormValues): Common {
        val provider = AiProviders.byId(values.provider)
            ?: return Common.Invalid("aiErrSelectProvider")
        val name = values.name.trim().ifEmpty { provider.label }
        if (name.length > 80) return Common.Invalid("aiErrNameTooLong")
        val cap = when (val parsed = parseEuroInput(values.monthlyCapEuros)) {
            PriceParse.Blank -> null
            PriceParse.Invalid -> return Common.Invalid("aiErrInvalidNumbers")
            is PriceParse.Valid -> parsed.micros
        }
        val currency = normalizeCurrency(values.billingCurrency)
            ?: return Common.Invalid("aiErrCurrency")
        return Common.Valid(provider, name, cap, currency)
    }

    private fun keyError(raw: String, required: Boolean): String? {
        val key = raw.trim()
        if (key.isEmpty()) return if (required) "aiErrEnterKey" else null
        if (key.length < 4) return "aiErrKeyShort"
        if (key.length > 512) return "aiErrKeyLong"
        return null
    }

    fun buildCreatePayload(values: AiConnectorFormValues): AiBuild<AiConnectorCreateBody> {
        val common = when (val result = common(values)) {
            is Common.Invalid -> return AiBuild.Invalid(result.errorKey)
            is Common.Valid -> result
        }
        keyError(values.apiKey, required = true)?.let { return AiBuild.Invalid(it) }
        if (!values.zeroRetentionConfirmed) return AiBuild.Invalid("aiZeroRetentionRequired")
        return AiBuild.Ok(
            AiConnectorCreateBody(
                name = common.name,
                provider = common.provider.id,
                apiKey = values.apiKey.trim(),
                monthlyCapMicros = common.cap,
                billingCurrency = common.currency,
                zeroRetentionConfirmed = true,
            ),
        )
    }

    fun buildUpdatePayload(values: AiConnectorFormValues): AiBuild<AiConnectorUpdateBody> {
        val common = when (val result = common(values)) {
            is Common.Invalid -> return AiBuild.Invalid(result.errorKey)
            is Common.Valid -> result
        }
        keyError(values.apiKey, required = false)?.let { return AiBuild.Invalid(it) }
        val key = values.apiKey.trim().ifEmpty { null }
        return AiBuild.Ok(
            AiConnectorUpdateBody(
                name = common.name,
                apiKey = key,
                monthlyCapMicros = common.cap?.let { JsonPrimitive(it) } ?: JsonNull,
                billingCurrency = common.currency,
            ),
        )
    }

    /** Restoring is the same PATCH with `archived: false` and nothing else. */
    fun restoreBody(): AiConnectorUpdateBody = AiConnectorUpdateBody(archived = false)

    /** Test helper: serialised cap element for `buildUpdatePayload`. */
    fun capElement(value: Long?): JsonElement = value?.let { JsonPrimitive(it) } ?: JsonNull
}
