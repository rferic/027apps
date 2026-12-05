package com.rferic.zero27apps.data

import io.ktor.http.encodeURLParameter
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

/** One category the person belongs to, as the people list returns it. */
@Serializable
data class AdminUserCategoryDto(val id: String, val name: String)

/**
 * A profile as `/api/v1/users` returns it. `email` is only present for a
 * `super_admin` caller: the server decides, the app never asks for more.
 */
@Serializable
data class AdminUserDto(
    val id: String,
    @SerialName("display_name") val displayName: String,
    val email: String? = null,
    val locale: String = "en",
    val timezone: String = "UTC",
    val theme: String = "system",
    val role: String = "user",
    @SerialName("invite_level") val inviteLevel: Int? = null,
    @SerialName("created_at") val createdAt: String = "",
    @SerialName("deactivated_at") val deactivatedAt: String? = null,
    val categories: List<AdminUserCategoryDto> = emptyList(),
)

@Serializable
data class AdminUserListDto(
    val users: List<AdminUserDto> = emptyList(),
    val total: Int = 0,
    @SerialName("active_total") val activeTotal: Int = 0,
    val limit: Int = 20,
    val offset: Int = 0,
)

@Serializable
data class AdminUserResponse(val user: AdminUserDto)

/**
 * The people-list query. One builder for both the client and the screen: the
 * server's enums, the page, and `q` only when it has content.
 */
data class AdminUsersQuery(
    val q: String = "",
    val role: String? = null,
    val state: String = "active",
    val limit: Int = 20,
    val offset: Int = 0,
) {
    fun params(): List<Pair<String, String>> = buildList {
        if (q.isNotBlank()) add("q" to q.trim())
        role?.let { add("role" to it) }
        add("state" to state)
        add("limit" to limit.toString())
        add("offset" to offset.toString())
    }

    fun path(): String = "/api/v1/users?" + params().joinToString("&") { (key, value) ->
        "$key=${value.encodeURLParameter()}"
    }
}

/** `PATCH /users/{id}`: only the fields the app writes. */
@Serializable
data class AdminUserPatch(
    @SerialName("display_name") val displayName: String? = null,
    val role: String? = null,
) {
    /** An empty patch is a 400 from the server; the app should not send it. */
    fun isEmpty(): Boolean = displayName == null && role == null
}
