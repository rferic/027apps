package com.rferic.zero27apps.ui.admin

import com.rferic.zero27apps.data.AdminCategoryMemberDto
import com.rferic.zero27apps.data.AdminModuleDto
import com.rferic.zero27apps.data.AdminModuleRefDto
import com.rferic.zero27apps.data.AdminUserDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** Category slugs and the grantable set: the two decisions the screen makes alone. */
class CategoriesStateTest {
    @Test
    fun `a slug folds accents and spaces`() {
        assertEquals("ana-maria", Categories.slug("Ana María"))
        assertEquals("grupo-de-verano", Categories.slug("  Grupo de verano  "))
        assertEquals("cano-nunez", Categories.slug("Caño Núñez"))
        assertEquals("cafe", Categories.slug("Café"))
    }

    @Test
    fun `a name with no letters has no slug, so it cannot be created`() {
        assertEquals("", Categories.slug("!!!"))
        assertFalse(Categories.canCreate("!!!"))
        assertFalse(Categories.canCreate("   "))
        assertTrue(Categories.canCreate("Familia"))
    }

    @Test
    fun `grants are matched by module key`() {
        val grants = listOf(AdminModuleRefDto("todo", "NotNow"))
        assertTrue(Categories.isGranted(grants, "todo"))
        assertFalse(Categories.isGranted(grants, "owe-no"))
    }

    @Test
    fun `only active modules the person lacks are offered`() {
        val modules = listOf(
            module("todo", "active"),
            module("owe-no", "disabled"),
            module("notas", "installed"),
            module("ops", "active"),
        )
        val grants = listOf(AdminModuleRefDto("ops", "Ops"))
        assertEquals(listOf("todo"), Categories.grantable(modules, grants).map { it.key })
    }

    @Test
    fun `a non-delegable module is listed as not grantable`() {
        val modules = listOf(
            module("todo", "active", delegable = true),
            module("owe-no", "active", delegable = false),
            module("ops", "active", delegable = true),
        )
        val grants = listOf(AdminModuleRefDto("ops", "Ops"))
        val offers = Categories.offers(modules, grants)
        assertEquals(listOf("todo", "owe-no"), offers.map { it.module.key })
        assertEquals(listOf(true, false), offers.map { it.allowed })
    }

    @Test
    fun `a search waits for two characters`() {
        assertFalse(Categories.canSearch(""))
        assertFalse(Categories.canSearch(" a "))
        assertTrue(Categories.canSearch("an"))
        assertTrue(Categories.canSearch("  Ana "))
    }

    @Test
    fun `people already in the category are not offered again`() {
        val members = listOf(AdminCategoryMemberDto(id = "u1", displayName = "Ana"))
        val people = listOf(
            AdminUserDto(id = "u1", displayName = "Ana"),
            AdminUserDto(id = "u2", displayName = "Luis"),
        )
        assertEquals(listOf("u2"), Categories.addable(people, members).map { it.id })
    }

    private fun module(key: String, state: String, delegable: Boolean = false) =
        AdminModuleDto(key = key, name = key, state = state, delegable = delegable)
}
