package com.rferic.zero27apps.ui.admin

import com.rferic.zero27apps.data.AdminInvitationRequestDto
import com.rferic.zero27apps.data.RequestRequesterDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** Quota requests: who may be resolved, with what amount, and what a rejection needs. */
class AdminHomeStateTest {
    @Test
    fun `only a pending request accepts an action`() {
        assertTrue(AdminHome.canResolve(request(state = "pending")))
        for (state in listOf("approved", "rejected", "cancelled")) {
            assertFalse(AdminHome.canResolve(request(state = state)))
        }
    }

    @Test
    fun `approving grants what was asked, never a negative amount`() {
        assertEquals(3, AdminHome.approveAmount(request(amount = 3)))
        assertEquals(0, AdminHome.approveAmount(request(amount = -2)))
    }

    @Test
    fun `a rejection needs a reason`() {
        assertTrue(AdminHome.canReject("Sin cupo este mes"))
        assertFalse(AdminHome.canReject("   "))
    }

    @Test
    fun `each state maps to its own label`() {
        assertEquals("adminRequestApproved", AdminHome.stateKey("approved"))
        assertEquals("adminRequestRejected", AdminHome.stateKey("rejected"))
        assertEquals("adminRequestCancelled", AdminHome.stateKey("cancelled"))
        assertEquals("adminStatusPending", AdminHome.stateKey("pending"))
    }

    @Test
    fun `the requester is a name, or the id, never a blank row`() {
        assertEquals("Ana", AdminHome.who(request(name = "Ana")))
        assertEquals("u1", AdminHome.who(request(name = "")))
        assertEquals("—", AdminHome.who(request(name = "", id = "")))
    }

    private fun request(
        state: String = "pending",
        amount: Int = 1,
        name: String = "Ana",
        id: String = "u1",
    ) = AdminInvitationRequestDto(
        id = "r1",
        state = state,
        amount = amount,
        requester = RequestRequesterDto(id = id, displayName = name),
    )
}
