package com.rferic.zero27apps.ui.admin

import androidx.compose.runtime.saveable.Saver
import androidx.compose.runtime.saveable.SaverScope
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * The invitation list logic. What matters here: the app never invents a state
 * the server did not send, and never offers an action on an invitation that can
 * no longer take it.
 */
class InvitationsStateTest {
    @Test
    fun `only a pending invitation can be resent, renewed, linked or revoked`() {
        assertTrue(Invitations.isPending("pending"))
        assertTrue(Invitations.canRevoke("pending"))
        assertTrue(Invitations.canResend("pending"))
        for (status in listOf("used", "expired", "revoked")) {
            assertFalse(Invitations.isPending(status))
            assertFalse(Invitations.canRevoke(status))
            assertFalse(Invitations.canResend(status))
        }
    }

    @Test
    fun `the status maps to its own label and an unknown one is not pretended`() {
        assertEquals("adminStatusUsed", Invitations.statusKey("used"))
        assertEquals("adminStatusExpired", Invitations.statusKey("expired"))
        assertEquals("adminStatusRevoked", Invitations.statusKey("revoked"))
        assertEquals("adminStatusPending", Invitations.statusKey("pending"))
        assertEquals("adminStatusPending", Invitations.statusKey("something-new"))
    }

    @Test
    fun `the link needs a real instance and a token`() {
        assertEquals(
            "https://027apps.example.com/invite/abc123",
            Invitations.inviteLink("https://027apps.example.com/", "abc123"),
        )
        assertNull(Invitations.inviteLink("027apps.example.com", "abc123"))
        assertNull(Invitations.inviteLink("https://027apps.example.com", "  "))
    }

    @Test
    fun `the row shows the name, or the address when there is none`() {
        assertEquals("Ana", Invitations.displayName("ana@ejemplo.com", "Ana"))
        assertEquals("ana@ejemplo.com", Invitations.displayName("ana@ejemplo.com", "  "))
        assertEquals("—", Invitations.displayName(null, null))
    }

    @Test
    fun `days left never goes negative`() {
        assertEquals(5, Invitations.daysLeft(5))
        assertEquals(0, Invitations.daysLeft(0))
        assertEquals(0, Invitations.daysLeft(-3))
        assertNull(Invitations.daysLeft(null))
    }

    @Test
    fun `days left only belong to a pending invitation`() {
        assertEquals(5, Invitations.daysLeftFor("pending", 5))
        assertNull(Invitations.daysLeftFor("used", 0))
        assertNull(Invitations.daysLeftFor("expired", 0))
        assertNull(Invitations.daysLeftFor("revoked", 3))
        assertNull(Invitations.daysLeftFor("pending", null))
    }

    @Test
    fun `a query always sends the status and the page`() {
        val params = Invitations.Query().toData().params()
        assertTrue(params.contains("status" to "pending"))
        assertTrue(params.contains("limit" to "20"))
        assertTrue(params.contains("offset" to "0"))
    }

    @Test
    fun `changing the filter starts again at the first page`() {
        val query = Invitations.Query(offset = 40).withStatus("revoked")
        assertEquals("revoked", query.status)
        assertEquals(0, query.offset)
    }

    @Test
    fun `the next page exists only while there is something left`() {
        assertEquals(20, Invitations.Query(limit = 20, offset = 0).nextPage(total = 25)?.offset)
        assertNull(Invitations.Query(limit = 20, offset = 20).nextPage(total = 25))
    }

    @Test
    fun `the status filter survives a process death through its saver`() {
        val query = Invitations.Query(status = "expired", offset = 20)

        assertEquals(query, Invitations.QuerySaver.roundTrip(query))
    }

    /** What `rememberSaveable` does: write to the Bundle and read it back. */
    private fun <T> Saver<T, Any>.roundTrip(value: T): T? {
        val scope = object : SaverScope {
            override fun canBeSaved(value: Any): Boolean = true
        }
        val saved = with(this) { scope.save(value) } ?: return null
        return restore(saved)
    }

    @Test
    fun `the create form needs an address and a name`() {
        assertTrue(Invitations.isSubmittable("ana@ejemplo.com", "Ana"))
        assertFalse(Invitations.isSubmittable("", "Ana"))
        assertFalse(Invitations.isSubmittable("ana", "Ana"))
        assertFalse(Invitations.isSubmittable("ana@ejemplo.com", "  "))
    }
}
