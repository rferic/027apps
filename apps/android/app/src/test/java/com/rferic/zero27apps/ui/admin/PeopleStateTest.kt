package com.rferic.zero27apps.ui.admin

import androidx.compose.runtime.saveable.Saver
import androidx.compose.runtime.saveable.SaverScope
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * The people list logic. The role rules are the server's, mirrored so the UI
 * does not offer what would come back as `403` or `conflict` — but never
 * instead of the server.
 */
class PeopleStateTest {
    // --- query --------------------------------------------------------------

    @Test
    fun `the query always sends the state and the page`() {
        val params = People.Query().params()
        assertTrue(params.contains("state" to "active"))
        assertTrue(params.contains("limit" to "20"))
        assertTrue(params.contains("offset" to "0"))
    }

    @Test
    fun `a blank search never reaches the server`() {
        val params = People.Query(q = "   ").params()
        assertTrue(params.none { it.first == "q" })
    }

    @Test
    fun `a search is trimmed and resets the page`() {
        val query = People.Query(q = "  ana  ", offset = 40)
        assertEquals("ana", query.params().first { it.first == "q" }.second)
        assertEquals(0, query.withQuery("ana").offset)
    }

    @Test
    fun `choosing all roles is a filter, not a reset of everything`() {
        val query = People.Query(q = "ana", role = "admin").withRole(null)
        assertNull(query.role)
        assertEquals("ana", query.q)
        assertEquals(0, query.offset)
    }

    @Test
    fun `the next page exists only while there is something left`() {
        val first = People.Query(limit = 20, offset = 0)
        assertEquals(20, first.nextPage(total = 45)?.offset)
        assertEquals(40, People.Query(limit = 20, offset = 20).nextPage(total = 45)?.offset)
        assertNull(People.Query(limit = 20, offset = 40).nextPage(total = 45))
        assertNull(People.Query(limit = 20, offset = 0).nextPage(total = 0))
    }

    // --- roles --------------------------------------------------------------

    @Test
    fun `nobody changes their own role`() {
        assertFalse(People.canChangeRole("u1", "super_admin", "u1", "super_admin"))
        assertFalse(People.canChangeRole("u1", "admin", "u1", "admin"))
    }

    @Test
    fun `an admin never touches a super admin`() {
        assertFalse(People.canChangeRole("a1", "admin", "s1", "super_admin"))
        assertEquals(listOf("user", "admin"), People.assignableRoles("admin"))
    }

    @Test
    fun `an admin may still manage users and other admins`() {
        assertTrue(People.canChangeRole("a1", "admin", "u1", "user"))
        assertTrue(People.canChangeRole("a1", "admin", "a2", "admin"))
    }

    @Test
    fun `a super admin may change any other role`() {
        assertTrue(People.canChangeRole("s1", "super_admin", "u1", "user"))
        assertTrue(People.canChangeRole("s1", "super_admin", "a1", "admin"))
        assertEquals(listOf("user", "admin", "super_admin"), People.assignableRoles("super_admin"))
    }

    @Test
    fun `a plain user may change no role at all`() {
        assertFalse(People.canChangeRole("u1", "user", "u2", "user"))
        assertTrue(People.assignableRoles("user").isEmpty())
    }

    // --- destructive confirmation ------------------------------------------

    @Test
    fun `the typed name must match, trimmed and case-insensitive`() {
        assertTrue(People.confirmsName("Ana Gil", "Ana Gil"))
        assertTrue(People.confirmsName("  ana gil ", "Ana Gil"))
        assertFalse(People.confirmsName("Ana", "Ana Gil"))
        assertFalse(People.confirmsName("", "Ana Gil"))
    }

    @Test
    fun `an empty person name never confirms, even when nothing is typed`() {
        assertFalse(People.confirmsName("", "   "))
    }

    // --- rows ---------------------------------------------------------------

    @Test
    fun `a deactivated profile is not active`() {
        assertTrue(People.isActive(row(deactivatedAt = null)))
        assertFalse(People.isActive(row(deactivatedAt = "2026-12-01T10:00:00Z")))
    }

    @Test
    fun `initials take at most two words and never blow up on spaces`() {
        assertEquals("AG", People.initials("Ana Gil"))
        assertEquals("AM", People.initials("Ana María López"))
        assertEquals("A", People.initials("Ana"))
        assertEquals("", People.initials("   "))
    }

    @Test
    fun `the filter survives a process death through its saver`() {
        val query = People.Query(q = "ana", role = "admin", state = "deactivated", offset = 20)

        assertEquals(query, People.QuerySaver.roundTrip(query))
        // A filter with no role round-trips as "all", not as the empty role.
        assertNull(People.QuerySaver.roundTrip(People.Query())?.role)
    }

    /** What `rememberSaveable` does: write to the Bundle and read it back. */
    private fun <T> Saver<T, Any>.roundTrip(value: T): T? {
        val scope = object : SaverScope {
            override fun canBeSaved(value: Any): Boolean = true
        }
        val saved = with(this) { scope.save(value) } ?: return null
        return restore(saved)
    }

    private fun row(deactivatedAt: String?) = AdminUserRow(
        id = "u1",
        displayName = "Ana Gil",
        email = "ana@ejemplo.com",
        role = "user",
        deactivatedAt = deactivatedAt,
    )
}
