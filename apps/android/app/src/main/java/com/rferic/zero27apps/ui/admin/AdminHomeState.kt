package com.rferic.zero27apps.ui.admin

import com.rferic.zero27apps.data.AdminInvitationRequestDto

/**
 * The administration home and the invitation requests: what the overview shows
 * and which requests still accept an action.
 */
object AdminHome {
    /** A quota request is actionable only while pending. */
    fun canResolve(request: AdminInvitationRequestDto): Boolean = request.state == "pending"

    /** Approving grants at most what was asked; the server validates it too. */
    fun approveAmount(request: AdminInvitationRequestDto): Int = request.amount.coerceAtLeast(0)

    /** A rejection without a reason is refused by the server; the form asks first. */
    fun canReject(reason: String): Boolean = reason.trim().isNotEmpty()

    fun stateKey(state: String): String = when (state) {
        "approved" -> "adminRequestApproved"
        "rejected" -> "adminRequestRejected"
        "cancelled" -> "adminRequestCancelled"
        else -> "adminStatusPending"
    }

    /** The requester's name, never a blank row. */
    fun who(request: AdminInvitationRequestDto): String =
        request.requester.displayName.ifBlank { request.requester.id.ifBlank { "—" } }
}
