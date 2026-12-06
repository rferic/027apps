package com.rferic.zero27apps.ui.admin

import com.rferic.zero27apps.data.AdminSettingCategoryDto
import com.rferic.zero27apps.data.AdminSettingDto
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** Which settings a role may open, and how a value is shown. */
class InstanceSettingsStateTest {
    @Test
    fun `security is super_admin only, the rest is for any admin`() {
        assertFalse(InstanceSettings.canOpen("security", "admin"))
        assertTrue(InstanceSettings.canOpen("security", "super_admin"))
        assertTrue(InstanceSettings.canOpen("instance", "admin"))
        assertTrue(InstanceSettings.canOpen("rate_limit", "admin"))
        assertFalse(InstanceSettings.canOpen("instance", "user"))
    }

    @Test
    fun `the sections list drops security for a plain admin`() {
        val categories = listOf(
            AdminSettingCategoryDto("instance", "Instance"),
            AdminSettingCategoryDto("security", "Security"),
        )
        assertEquals(
            listOf("instance"),
            InstanceSettings.sectionsFor("admin", categories).map { it.categoryKey },
        )
        assertEquals(2, InstanceSettings.sectionsFor("super_admin", categories).size)
    }

    @Test
    fun `a secret is never rendered`() {
        assertEquals("••••••", InstanceSettings.display(setting(isSecret = true, value = JsonPrimitive("clave"))))
    }

    @Test
    fun `an unset value shows a dash`() {
        assertEquals("—", InstanceSettings.display(setting(value = null)))
        assertEquals("—", InstanceSettings.display(setting(value = JsonNull)))
    }

    @Test
    fun `a scalar shows its content and reuses the module kind rule`() {
        assertEquals("hola", InstanceSettings.display(setting(value = JsonPrimitive("hola"))))
        assertEquals(Modules.SettingKind.NUMBER, InstanceSettings.kind(JsonPrimitive(2)))
        assertEquals(Modules.SettingKind.BOOLEAN, InstanceSettings.kind(JsonPrimitive(false)))
    }

    private fun setting(isSecret: Boolean = false, value: kotlinx.serialization.json.JsonElement?) =
        AdminSettingDto(key = "k", label = "k", isSecret = isSecret, value = value)
}
