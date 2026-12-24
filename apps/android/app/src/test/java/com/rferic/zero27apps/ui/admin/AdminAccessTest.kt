package com.rferic.zero27apps.ui.admin

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * The role gate of the Administración section. The server is the barrier (a
 * `user` gets `403` on every administration endpoint); this only decides what
 * the app shows, and it must never widen: an unknown, empty or differently
 * cased role is not an administrator.
 */
class AdminAccessTest {
    @Test
    fun `only admin and super_admin may open the section`() {
        assertTrue(AdminAccess.canOpen("admin"))
        assertTrue(AdminAccess.canOpen("super_admin"))
    }

    @Test
    fun `user, an absent session and a differently cased role may not`() {
        assertFalse(AdminAccess.canOpen("user"))
        assertFalse(AdminAccess.canOpen(null))
        assertFalse(AdminAccess.canOpen(""))
        assertFalse(AdminAccess.canOpen("Admin"))
        assertFalse(AdminAccess.canOpen("super-admin"))
        assertFalse(AdminAccess.canOpen("administrator"))
    }

    @Test
    fun `account lifecycle actions are super_admin only`() {
        // `users:deactivate` in guard.ts/users api.ts: an admin must never be
        // offered deactivate, reactivate or purge.
        assertTrue(AdminAccess.canDeactivateUsers("super_admin"))
        assertFalse(AdminAccess.canDeactivateUsers("admin"))
        assertFalse(AdminAccess.canDeactivateUsers("user"))
        assertFalse(AdminAccess.canDeactivateUsers(null))
    }

    @Test
    fun `security settings are super_admin only`() {
        assertTrue(AdminAccess.canEditSecurity("super_admin"))
        assertFalse(AdminAccess.canEditSecurity("admin"))
        assertFalse(AdminAccess.canEditSecurity("user"))
        assertFalse(AdminAccess.canEditSecurity(null))
    }

    @Test
    fun `a banned role resolves to the denial state, not an empty section`() {
        assertEquals(AdminAccess.State.Denied, AdminAccess.state("user"))
        assertEquals(AdminAccess.State.Denied, AdminAccess.state(null))
    }

    @Test
    fun `an administrator resolves to the full section in the approved order`() {
        val state = AdminAccess.state("admin")
        assertTrue(state is AdminAccess.State.Ready)
        val sections = (state as AdminAccess.State.Ready).sections
        assertEquals(
            listOf(
                "people",
                "invitations",
                "requests",
                "access",
                "modules",
                "backups",
                "ai",
                "keys",
                "settings",
            ),
            sections.map { it.key },
        )
    }

    @Test
    fun `section keys are unique, so navigation never opens the wrong block`() {
        val keys = ADMIN_SECTIONS.map { it.key }
        assertEquals(keys.size, keys.toSet().size)
        assertTrue(keys.none { it.isBlank() })
    }
}
