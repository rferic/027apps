package com.rferic.zero27apps.ui.admin

import androidx.compose.runtime.saveable.Saver
import androidx.compose.runtime.saveable.listSaver

/**
 * The invitation list's pure logic. The status is the server's; these helpers
 * only decide what the list offers, never what is true.
 */
object Invitations {
    const val PAGE = 20

    /**
     * The status filter survives a process death; `rememberSaveable` needs this
     * saver because a data class cannot be written into a Bundle as is.
     */
    val QuerySaver: Saver<Query, Any> = listSaver(
        save = { listOf(it.status, it.limit, it.offset) },
        restore = { saved -> Query(saved[0] as String, saved[1] as Int, saved[2] as Int) },
    )

    /** The four states the endpoint filters by, plus "all". */
    val STATUSES = listOf("pending", "used", "expired", "revoked", "all")

    data class Query(
        val status: String = "pending",
        val limit: Int = PAGE,
        val offset: Int = 0,
    ) {
        fun toData(): com.rferic.zero27apps.data.AdminInvitationsQuery =
            com.rferic.zero27apps.data.AdminInvitationsQuery(
                status = status,
                limit = limit,
                offset = offset,
            )

        fun withStatus(value: String): Query = copy(status = value, offset = 0)

        fun nextPage(total: Int): Query? =
            if (offset + limit >= total) null else copy(offset = offset + limit)
    }

    /**
     * Only a pending invitation can be resent, renewed, linked or revoked.
     * Offering an action on a used or expired row is a dead end the server would
     * answer with a conflict.
     */
    fun isPending(status: String): Boolean = status == "pending"

    fun canRevoke(status: String): Boolean = isPending(status)

    fun canResend(status: String): Boolean = isPending(status)

    /** A link is a shareable URL; only `https` instances are linked. */
    fun inviteLink(instance: String, token: String): String? {
        val base = instance.trim().trimEnd('/')
        if (!base.startsWith("https://") && !base.startsWith("http://")) return null
        if (token.isBlank()) return null
        return "$base/invite/$token"
    }

    /** The name the invitation carries, falling back to the address. */
    fun displayName(email: String?, name: String?): String =
        name?.takeIf { it.isNotBlank() } ?: email?.takeIf { it.isNotBlank() } ?: "—"

    /** Days left, never negative: negative is the server's "expired". */
    fun daysLeft(expiresInDays: Int?): Int? = expiresInDays?.coerceAtLeast(0)

    /**
     * The days badge only belongs to a pending invitation: a used, expired or
     * revoked row has no countdown left, so "0 d" there would be a lie.
     */
    fun daysLeftFor(status: String, expiresInDays: Int?): Int? =
        if (isPending(status)) daysLeft(expiresInDays) else null

    fun statusKey(status: String): String = when (status) {
        "used" -> "adminStatusUsed"
        "expired" -> "adminStatusExpired"
        "revoked" -> "adminStatusRevoked"
        else -> "adminStatusPending"
    }

    /** A minimal, honest form check: the server validates the address itself. */
    fun isSubmittable(email: String, name: String): Boolean =
        email.isNotBlank() && email.contains("@") && name.isNotBlank()
}
