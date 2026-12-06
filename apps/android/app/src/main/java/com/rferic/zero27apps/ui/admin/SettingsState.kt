package com.rferic.zero27apps.ui.admin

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

    fun value(kind: Modules.SettingKind, text: String, boolean: Boolean) =
        Modules.settingValue(kind, text, boolean)
}
