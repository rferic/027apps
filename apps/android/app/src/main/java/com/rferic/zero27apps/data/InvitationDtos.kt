package com.rferic.zero27apps.data

import io.ktor.http.encodeURLParameter
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

/**
 * An invitation as `/api/v1/invitations` returns it. The server sends the
 * status already resolved (`pending`, `used`, `expired`, `revoked`); the app
 * never derives it from dates on its own clock.
 */
@Serializable
data class AdminInvitationDto(
    val id: String,
    val email: String? = null,
    val name: String? = null,
    val role: String = "user",
    val status: String = "pending",
    val mode: String = "sent",
    val source: String = "admin",
    @SerialName("expires_at") val expiresAt: String = "",
    @SerialName("expires_in_days") val expiresInDays: Int? = null,
    @SerialName("created_at") val createdAt: String = "",
    @SerialName("used_at") val usedAt: String? = null,
    @SerialName("revoked_at") val revokedAt: String? = null,
)

@Serializable
data class AdminInvitationListDto(
    val invitations: List<AdminInvitationDto> = emptyList(),
    val total: Int = 0,
    val limit: Int = 20,
    val offset: Int = 0,
)

/** `POST /invitations`: the fields the app writes. `link` delivery skips email. */
@Serializable
data class AdminInvitationCreateBody(
    val email: String,
    val name: String,
    val role: String = "user",
    val delivery: String = "link",
    @SerialName("expires_in_days") val expiresInDays: Int? = null,
    val locale: String? = null,
)

@Serializable
data class AdminInvitationCreatedDto(
    val invitation: AdminInvitationDto,
    val token: String = "",
    @SerialName("account_exists") val accountExists: Boolean = false,
)

@Serializable
data class AdminInvitationLinkDto(
    val invitation: AdminInvitationDto,
    val token: String = "",
)

/** The list filters the endpoint documents, always with the page. */
data class AdminInvitationsQuery(
    val status: String = "pending",
    val source: String? = null,
    val limit: Int = 20,
    val offset: Int = 0,
) {
    fun params(): List<Pair<String, String>> = buildList {
        add("status" to status)
        source?.let { add("source" to it) }
        add("limit" to limit.toString())
        add("offset" to offset.toString())
    }

    fun path(): String = "/api/v1/invitations?" + params().joinToString("&") { (key, value) ->
        "$key=${value.encodeURLParameter()}"
    }
}
