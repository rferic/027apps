package com.rferic.zero27apps.ui.admin

import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull

/**
 * The modules block's pure logic. The server owns installation; the app only
 * decides what it may offer and how a setting's current value is edited.
 *
 * A module setting declares no type over the API — the value is plain JSON. The
 * app therefore edits the type it receives: text, number or switch. Arrays and
 * objects are shown, never edited: that is desktop work.
 */
object Modules {
    /** The three states a module reports. */
    fun stateKey(state: String): String = when (state) {
        "active" -> "adminStateActive"
        "disabled" -> "adminStateDisabled"
        else -> "adminStateInstalled"
    }

    fun isActive(state: String): Boolean = state == "active"

    /** Activation is offered for anything not active; deactivation only while active. */
    fun canActivate(state: String): Boolean = state != "active"

    fun canDeactivate(state: String): Boolean = state == "active"

    fun canInstall(state: String?): Boolean = state == null

    /**
     * The logo URL a module resolves to: its icon endpoint only when the
     * branding declares an icon. Without one the URL is null, so [ModuleLogo]
     * paints the module's initial instead of an empty square.
     */
    fun logoUrl(branding: com.rferic.zero27apps.data.ModuleBrandingDto, iconUrl: String): String? =
        if (branding.icon.isNullOrBlank()) null else iconUrl

    /** How a setting's current value is edited, from that value alone. */
    fun settingKind(value: JsonElement?): SettingKind = when {
        value == null || value is JsonNull -> SettingKind.TEXT
        value is JsonPrimitive && value.isString -> SettingKind.TEXT
        value is JsonPrimitive && value.booleanOrNull != null -> SettingKind.BOOLEAN
        value is JsonPrimitive -> SettingKind.NUMBER
        else -> SettingKind.READ_ONLY
    }

    /** `finances.ai` has its own structured editor; everything else keeps the generic rule. */
    fun isFinancesAi(moduleKey: String, settingKey: String): Boolean =
        moduleKey == "finances" && settingKey == AiFinances.SETTING_KEY

    fun settingKind(moduleKey: String, setting: com.rferic.zero27apps.data.AdminModuleSettingDto): SettingKind =
        when {
            isFinancesAi(moduleKey, setting.key) -> SettingKind.FINANCES_AI
            // Options are the server's translated choices: the control is a select.
            setting.options.isNotEmpty() -> SettingKind.SELECT
            else -> settingKind(setting.value)
        }

    enum class SettingKind { TEXT, NUMBER, BOOLEAN, SELECT, READ_ONLY, FINANCES_AI }

    /** Label of the current choice; an unknown stored value stays visible as-is. */
    fun selectLabel(setting: com.rferic.zero27apps.data.AdminModuleSettingDto): String {
        val current = (setting.value as? JsonPrimitive)?.takeIf { it !is JsonNull }?.content ?: ""
        if (current.isEmpty()) return ""
        return setting.options.firstOrNull { it.value == current }?.label ?: current
    }

    /** One-line summary of `finances.ai`: the primary model, or null if unset. */
    fun financesAiSummary(value: JsonElement?): String? = AiFinances.summary(value)

    /** A boolean value as the reader's yes/no; null when it is not a boolean. */
    fun booleanText(value: JsonElement?, yes: String, no: String): String? =
        (value as? JsonPrimitive)?.booleanOrNull?.let { if (it) yes else no }

    /**
     * Module settings are free text by default; currency codes and the
     * reminder unit (hours/days) are codes and keep their keyboard as is.
     */
    fun capitalizesTextSetting(key: String): Boolean =
        key != "default_currency" && key != "default_reminder_unit"

    /** What the row shows: a secret is never rendered, configured or not. */
    fun settingText(setting: com.rferic.zero27apps.data.AdminModuleSettingDto): String {
        if (setting.isSecret) return "••••••"
        val value = setting.value
        if (value == null || value is JsonNull) return "—"
        if (setting.options.isNotEmpty()) return selectLabel(setting)
        return when (settingKind(value)) {
            SettingKind.READ_ONLY -> "…"
            else -> (value as JsonPrimitive).content
        }
    }

    /** Typed value for a write, so a number does not become a string. */
    fun settingValue(kind: SettingKind, text: String, boolean: Boolean): JsonElement = when (kind) {
        SettingKind.BOOLEAN -> JsonPrimitive(boolean)
        // A number that is not a number keeps its text and the server answers
        // validation_failed; turning it into 0 would hide the mistake.
        SettingKind.NUMBER -> text.trim().toDoubleOrNull()?.let { JsonPrimitive(it) } ?: JsonPrimitive(text)
        else -> JsonPrimitive(text)
    }

    /** Runs newest first; the endpoint may already sort, this keeps it explicit. */
    fun runsNewestFirst(runs: List<com.rferic.zero27apps.data.AdminModuleJobRunDto>) =
        runs // the server returns the page in its own order; the UI keeps it

    /** The label of a job run, never the raw key alone. */
    fun jobStatusKey(status: String): String = when (status) {
        "error" -> "adminJobError"
        "skipped" -> "adminJobSkipped"
        else -> "adminJobOk"
    }

    /** What the install sheet may offer for one package. */
    enum class PackageAction { INSTALL, UPDATE, ACTIVATE, NONE }

    /**
     * The single action a package row offers. Invalid packages are never
     * installable; an installed package offers an update first, then activation
     * while it is not active, and nothing once it is active and up to date.
     */
    fun packageAction(pkg: com.rferic.zero27apps.data.AdminModulePackageDto): PackageAction = when {
        !pkg.valid -> PackageAction.NONE
        !pkg.installed -> PackageAction.INSTALL
        pkg.updateAvailable -> PackageAction.UPDATE
        pkg.state != "active" -> PackageAction.ACTIVATE
        else -> PackageAction.NONE
    }

    /** The localized reason key a package row shows when the server rejects it. */
    fun packageReasonKey(reason: String?): String =
        if (reason == "key_mismatch") "adminInstallKeyMismatch" else "adminInstallInvalidManifest"

    /**
     * Installable packages first, then installed ones with an update or pending
     * activation, then everything else; each group stays ordered by `key`.
     */
    fun sortedPackages(packages: List<com.rferic.zero27apps.data.AdminModulePackageDto>) =
        packages.sortedWith(compareBy({ packageGroup(it) }, { it.key }))

    private fun packageGroup(pkg: com.rferic.zero27apps.data.AdminModulePackageDto): Int = when {
        !pkg.valid -> 2
        !pkg.installed -> 0
        pkg.updateAvailable || pkg.state != "active" -> 1
        else -> 2
    }
}
