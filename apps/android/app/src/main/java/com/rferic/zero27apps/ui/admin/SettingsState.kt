package com.rferic.zero27apps.ui.admin

import com.rferic.zero27apps.ui.i18n.Strings

/**
 * Instance settings: which section a role may open, and the same value-kind
 * inference the module settings use (one rule, not two).
 *
 * `security` is the only section a plain `admin` never edits, because it holds
 * the instance's own protection; the server enforces it too (`super_admin` only).
 */
object InstanceSettings {
    const val SECURITY = "security"

    fun canOpen(categoryKey: String, role: String?): Boolean {
        // Nobody outside administration opens a section at all, and `security`
        // is the one section a plain admin never edits.
        if (!AdminAccess.canOpen(role)) return false
        return categoryKey != SECURITY || AdminAccess.canEditSecurity(role)
    }

    fun sectionsFor(role: String?, categories: List<com.rferic.zero27apps.data.AdminSettingCategoryDto>) =
        categories.filter { canOpen(it.categoryKey, role) }

    /**
     * Localized title for a known settings category. The server catalog sends
     * `label`/`help` in English as data; the app translates the canonical keys
     * (same copy as the panel's `setting-text.ts`) and falls back to the API
     * text for anything unknown.
     */
    fun categoryLabel(categoryKey: String, strings: Strings): String? = when (categoryKey) {
        "instance" -> strings.adminSettingsInstance
        "localization" -> strings.adminSettingsLocalization
        "security" -> strings.adminSettingsSecurity
        "notifications" -> strings.adminSettingsNotifications
        "rate_limit" -> strings.adminSettingsRateLimits
        "invitations" -> strings.adminSettingsInvitations
        "backups" -> strings.adminSettingsBackups
        "integrations" -> strings.adminSettingsIntegrations
        "ai" -> strings.adminAi
        else -> null
    }

    fun categoryHelp(categoryKey: String, strings: Strings): String? = when (categoryKey) {
        "instance" -> strings.adminSettingsInstanceHelp
        "localization" -> strings.adminSettingsLocalizationHelp
        "security" -> strings.adminSettingsSecurityHelp
        "notifications" -> strings.adminSettingsNotificationsHelp
        "rate_limit" -> strings.adminSettingsRateLimitsHelp
        "invitations" -> strings.adminSettingsInvitationsHelp
        "backups" -> strings.adminSettingsBackupsHelp
        "integrations" -> strings.adminSettingsIntegrationsHelp
        else -> null
    }

    /** A secret is never rendered, configured or not. */
    fun display(setting: com.rferic.zero27apps.data.AdminSettingDto): String {
        if (setting.isSecret) return "••••••"
        val value = setting.value
        if (value == null || value is kotlinx.serialization.json.JsonNull) return "—"
        return when (Modules.settingKind(value)) {
            Modules.SettingKind.READ_ONLY -> "…"
            else -> (value as kotlinx.serialization.json.JsonPrimitive).content
        }
    }

    /** Reuses the module rule: the value's type decides how it is edited. */
    fun kind(value: kotlinx.serialization.json.JsonElement?) = Modules.settingKind(value)

    /**
     * Only the instance's display name is free text and gets word
     * capitalization; URLs, timezones, push IDs and keys stay technical.
     */
    fun capitalizesText(key: String): Boolean = key == "instance.name"

    /**
     * The two path segments `PATCH /settings/{category}/{key}` needs.
     *
     * The server rebuilds the full key as `${category}.${key}`, but the DTO's
     * `key` already carries the category prefix (`instance.name`). Sending the
     * whole key repeated the category and the server answered `404`: the path
     * becomes `instance.instance.name`. The key must be the suffix.
     */
    fun path(setting: com.rferic.zero27apps.data.AdminSettingDto): Pair<String, String> {
        val category = setting.category.ifBlank { setting.key.substringBefore('.', "") }
        val key = if (category.isNotBlank() && setting.key.startsWith("$category.")) {
            setting.key.removePrefix("$category.")
        } else {
            setting.key
        }
        return category to key
    }

    fun value(kind: Modules.SettingKind, text: String, boolean: Boolean) =
        Modules.settingValue(kind, text, boolean)
}
