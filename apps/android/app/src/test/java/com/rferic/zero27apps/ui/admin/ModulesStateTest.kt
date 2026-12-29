package com.rferic.zero27apps.ui.admin

import com.rferic.zero27apps.data.AdminModulePackageDto
import com.rferic.zero27apps.data.AdminModuleSettingDto
import com.rferic.zero27apps.data.AdminModuleSettingOptionDto
import com.rferic.zero27apps.data.ModuleBrandingDto
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Modules: the state machine the UI offers and how a setting is edited. The app
 * never decides whether a module is installed — the server does — but it must
 * not offer actions that cannot apply.
 */
class ModulesStateTest {
    @Test
    fun `each state maps to its own label`() {
        assertEquals("adminStateActive", Modules.stateKey("active"))
        assertEquals("adminStateInstalled", Modules.stateKey("installed"))
        assertEquals("adminStateDisabled", Modules.stateKey("disabled"))
        assertEquals("adminStateInstalled", Modules.stateKey("unknown-state"))
    }

    @Test
    fun `activation and deactivation are mutually exclusive`() {
        assertTrue(Modules.canActivate("installed"))
        assertTrue(Modules.canActivate("disabled"))
        assertFalse(Modules.canDeactivate("installed"))
        assertTrue(Modules.canDeactivate("active"))
        assertFalse(Modules.canActivate("active"))
    }

    @Test
    fun `installing is offered only for a module the list does not have`() {
        assertTrue(Modules.canInstall(null))
        assertFalse(Modules.canInstall("installed"))
    }

    @Test
    fun `the logo comes from the module branding, absent icon means the app fallback`() {
        val iconUrl = "https://027apps.test/api/v1/modules/owe-no/icon"
        assertEquals(iconUrl, Modules.logoUrl(ModuleBrandingDto(icon = "assets/icon.svg"), iconUrl))
        // No icon: null, so ModuleLogo paints the initial instead of a hole.
        assertNull(Modules.logoUrl(ModuleBrandingDto(icon = null), iconUrl))
        assertNull(Modules.logoUrl(ModuleBrandingDto(icon = "  "), iconUrl))
    }

    @Test
    fun `a setting is edited by the type it actually has`() {
        assertEquals(Modules.SettingKind.TEXT, Modules.settingKind(JsonPrimitive("hola")))
        assertEquals(Modules.SettingKind.NUMBER, Modules.settingKind(JsonPrimitive(3)))
        assertEquals(Modules.SettingKind.BOOLEAN, Modules.settingKind(JsonPrimitive(true)))
        assertEquals(Modules.SettingKind.TEXT, Modules.settingKind(JsonNull))
        assertEquals(Modules.SettingKind.TEXT, Modules.settingKind(null))
    }

    @Test
    fun `a select setting shows the option label and keeps an unknown value visible`() {
        val options = listOf(
            AdminModuleSettingOptionDto(value = "compact", label = "Compacta"),
            AdminModuleSettingOptionDto(value = "full", label = "Completa"),
        )
        val select = setting(key = "sample.view_mode", value = JsonPrimitive("full"))
            .copy(options = options)
        assertEquals(Modules.SettingKind.SELECT, Modules.settingKind("sample", select))
        assertEquals("Completa", Modules.settingText(select))
        assertEquals("Completa", Modules.selectLabel(select))

        // A stored value the manifest no longer offers stays visible instead of
        // pretending to be another option.
        val legacy = select.copy(value = JsonPrimitive("shared"))
        assertEquals(Modules.SettingKind.SELECT, Modules.settingKind("sample", legacy))
        assertEquals("shared", Modules.settingText(legacy))

        // No stored value shows a dash, never an empty option.
        val unset = select.copy(value = JsonNull)
        assertEquals("—", Modules.settingText(unset))
        assertEquals("", Modules.selectLabel(unset))

        // The write stays a JSON string with the option's stored value.
        assertEquals(
            JsonPrimitive("full"),
            Modules.settingValue(Modules.SettingKind.SELECT, "full", false),
        )
    }

    @Test
    fun `arrays and objects are read only, never edited from the phone`() {
        assertEquals(
            Modules.SettingKind.READ_ONLY,
            Modules.settingKind(buildJsonArray { add(JsonPrimitive("a")) }),
        )
        assertEquals(
            Modules.SettingKind.READ_ONLY,
            Modules.settingKind(buildJsonObject { put("k", JsonPrimitive("v")) }),
        )
    }

    @Test
    fun `a secret is never rendered, configured or not`() {
        val secret = setting(key = "token", value = JsonPrimitive("s3cr3t"), secret = true)
        assertEquals("••••••", Modules.settingText(secret))
        val configuredSecret = setting(key = "token", value = JsonNull, secret = true, configured = true)
        assertEquals("••••••", Modules.settingText(configuredSecret))
    }

    @Test
    fun `an unset setting shows a dash, not an empty value`() {
        assertEquals("—", Modules.settingText(setting(key = "a", value = null)))
        assertEquals("—", Modules.settingText(setting(key = "a", value = JsonNull)))
    }

    @Test
    fun `a boolean setting reads as yes or no, other values keep their text`() {
        assertEquals("Sí", Modules.booleanText(JsonPrimitive(true), "Sí", "No"))
        assertEquals("No", Modules.booleanText(JsonPrimitive(false), "Sí", "No"))
        assertNull(Modules.booleanText(JsonPrimitive("texto"), "Sí", "No"))
        assertNull(Modules.booleanText(null, "Sí", "No"))
    }

    @Test
    fun `a write keeps the type the value had`() {
        assertEquals(JsonPrimitive(3.0), Modules.settingValue(Modules.SettingKind.NUMBER, "3", false))
        assertEquals(JsonPrimitive(true), Modules.settingValue(Modules.SettingKind.BOOLEAN, "", true))
        assertEquals(JsonPrimitive("hola"), Modules.settingValue(Modules.SettingKind.TEXT, "hola", false))
        // A non-numeric text where a number was expected is still sent as text and
        // the server answers validation_failed; the app does not swallow it.
        assertEquals(JsonPrimitive("abc"), Modules.settingValue(Modules.SettingKind.NUMBER, "abc", false))
    }

    @Test
    fun `finances ai is the one object setting with its own editor`() {
        val ai = setting(key = "finances.ai", value = buildJsonObject { put("primary", JsonPrimitive("x")) })
        assertEquals(Modules.SettingKind.FINANCES_AI, Modules.settingKind("finances", ai))
        assertEquals(Modules.SettingKind.READ_ONLY, Modules.settingKind("finances", ai.copy(key = "finances.other")))
        assertEquals(Modules.SettingKind.READ_ONLY, Modules.settingKind("owe-no", ai))
    }

    @Test
    fun `free text module settings capitalize while currency and unit codes stay as typed`() {
        assertTrue(Modules.capitalizesTextSetting("display_name"))
        assertFalse(Modules.capitalizesTextSetting("default_currency"))
        assertFalse(Modules.capitalizesTextSetting("default_reminder_unit"))
    }

    @Test
    fun `a job run maps to its label`() {
        assertEquals("adminJobOk", Modules.jobStatusKey("ok"))
        assertEquals("adminJobError", Modules.jobStatusKey("error"))
        assertEquals("adminJobSkipped", Modules.jobStatusKey("skipped"))
    }

    @Test
    fun `a package offers the one action its state allows`() {
        assertEquals(
            Modules.PackageAction.NONE,
            Modules.packageAction(pkg(key = "bad", valid = false, installed = false)),
        )
        assertEquals(
            Modules.PackageAction.INSTALL,
            Modules.packageAction(pkg(key = "new", installed = false)),
        )
        assertEquals(
            Modules.PackageAction.UPDATE,
            Modules.packageAction(pkg(key = "old", installed = true, state = "active", updateAvailable = true)),
        )
        assertEquals(
            Modules.PackageAction.ACTIVATE,
            Modules.packageAction(pkg(key = "off", installed = true, state = "installed")),
        )
        assertEquals(
            Modules.PackageAction.NONE,
            Modules.packageAction(pkg(key = "done", installed = true, state = "active")),
        )
    }

    @Test
    fun `a package reason maps to its translated key`() {
        assertEquals("adminInstallKeyMismatch", Modules.packageReasonKey("key_mismatch"))
        assertEquals("adminInstallInvalidManifest", Modules.packageReasonKey("invalid_manifest"))
        assertEquals("adminInstallInvalidManifest", Modules.packageReasonKey(null))
    }

    @Test
    fun `the picker lists installable first, then pending action, then the rest by key`() {
        val input = listOf(
            pkg(key = "done", installed = true, state = "active"),
            pkg(key = "new-b", installed = false),
            pkg(key = "bad", valid = false),
            pkg(key = "old", installed = true, state = "active", updateAvailable = true),
            pkg(key = "off", installed = true, state = "installed"),
            pkg(key = "new-a", installed = false),
        )

        assertEquals(
            listOf("new-a", "new-b", "off", "old", "bad", "done"),
            Modules.sortedPackages(input).map { it.key },
        )
    }

    private fun pkg(
        key: String,
        installed: Boolean = false,
        state: String? = null,
        valid: Boolean = true,
        updateAvailable: Boolean = false,
    ) = AdminModulePackageDto(
        key = key,
        name = key,
        valid = valid,
        installed = installed,
        state = state,
        updateAvailable = updateAvailable,
    )

    private fun setting(
        key: String,
        value: kotlinx.serialization.json.JsonElement?,
        secret: Boolean = false,
        configured: Boolean = false,
    ) = AdminModuleSettingDto(
        key = key,
        label = key,
        isSecret = secret,
        configured = configured,
        value = value,
    )
}
