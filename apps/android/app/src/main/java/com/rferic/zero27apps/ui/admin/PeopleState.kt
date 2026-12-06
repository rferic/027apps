package com.rferic.zero27apps.ui.admin

import androidx.compose.runtime.saveable.Saver
import androidx.compose.runtime.saveable.listSaver

/**
 * The people list's pure logic: the query the API receives, which role changes
 * the UI may offer, and what a destructive confirmation must match.
 *
 * Mirrors `packages/core/src/users/service.ts` (an `admin` never touches a
 * `super_admin`, nobody changes their own role, the last super_admin cannot be
 * demoted) but never replaces it: the server still answers `403`/`conflict` and
 * the screen shows that answer.
 */
object People {
    const val PAGE = 20

    /**
     * The filter survives a process death, so `rememberSaveable` needs a saver:
     * a data class is not Bundle-storable as is, and a `rememberSaveable`
     * without one throws as soon as the screen composes.
     */
    val QuerySaver: Saver<Query, Any> = listSaver(
        save = { listOf(it.q, it.role ?: "", it.state, it.limit, it.offset) },
        restore = { saved ->
            Query(
                q = saved[0] as String,
                role = (saved[1] as String).ifEmpty { null },
                state = saved[2] as String,
                limit = saved[3] as Int,
                offset = saved[4] as Int,
            )
        },
    )

    /** What the list asks for. `state` is the server's enum, not a boolean. */
    data class Query(
        val q: String = "",
        val role: String? = null,
        val state: String = "active",
        val limit: Int = PAGE,
        val offset: Int = 0,
    ) {
        /** The data-layer query, so the URL is built in exactly one place. */
        fun toData(): com.rferic.zero27apps.data.AdminUsersQuery =
            com.rferic.zero27apps.data.AdminUsersQuery(
                q = q,
                role = role,
                state = state,
                limit = limit,
                offset = offset,
            )

        /** Query string in the order the endpoint documents, always `state`. */
        fun params(): List<Pair<String, String>> = toData().params()

        fun withQuery(value: String): Query = copy(q = value, offset = 0)

        /** A filter with a null role means "all"; that is a real choice, not a reset. */
        fun withRole(value: String?): Query = copy(role = value, offset = 0)

        fun withState(value: String): Query = copy(state = value, offset = 0)

        fun nextPage(total: Int): Query? =
            if (offset + limit >= total) null else copy(offset = offset + limit)

        fun firstPage(): Query = copy(offset = 0)
    }

    /**
     * Whether the caller may offer a role change for this person. The same rules
     * the service enforces, so the UI does not offer what would come back as
     * `403`/`conflict`: own role is fixed, an `admin` never touches a
     * `super_admin` (in either direction).
     */
    fun canChangeRole(callerId: String?, callerRole: String?, targetId: String, targetRole: String): Boolean {
        if (callerId != null && callerId == targetId) return false
        return when (callerRole) {
            AdminAccess.SUPER_ADMIN -> true
            AdminAccess.ADMIN -> targetRole != AdminAccess.SUPER_ADMIN
            else -> false
        }
    }

    /** Roles a caller may assign, in the order the sheet shows them. */
    fun assignableRoles(callerRole: String?): List<String> = when (callerRole) {
        AdminAccess.SUPER_ADMIN -> listOf(AdminAccess.USER, AdminAccess.ADMIN, AdminAccess.SUPER_ADMIN)
        AdminAccess.ADMIN -> listOf(AdminAccess.USER, AdminAccess.ADMIN)
        else -> emptyList()
    }

    /**
     * A destructive action asks the administrator to type the person's name.
     * Trimmed and case-insensitive: the point is deliberate intent, not typing
     * practice. An empty name never confirms.
     */
    fun confirmsName(typed: String, name: String): Boolean {
        val expected = name.trim()
        return expected.isNotEmpty() && typed.trim().equals(expected, ignoreCase = true)
    }

    /** What the row shows: a deactivated profile is never "active". */
    fun isActive(user: AdminUserRow): Boolean = user.deactivatedAt == null

    /** The person's initials for the avatar, at most two letters. */
    fun initials(name: String): String =
        name.trim().split(" ")
            .filter { it.isNotBlank() }
            .take(2)
            .map { it.first().uppercaseChar() }
            .joinToString("")

    fun roleLabelKey(role: String): String = when (role) {
        AdminAccess.SUPER_ADMIN -> "adminRoleSuper"
        AdminAccess.ADMIN -> "adminRoleAdmin"
        else -> "adminRoleUser"
    }
}

/** The fields of a person the list and the detail share, without the DTO. */
data class AdminUserRow(
    val id: String,
    val displayName: String,
    val email: String?,
    val role: String,
    val deactivatedAt: String?,
)
