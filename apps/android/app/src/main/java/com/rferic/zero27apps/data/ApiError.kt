package com.rferic.zero27apps.data

import java.io.IOException

/**
 * A failed API call. The `code` is the Core's envelope code (ADR 0007), which
 * is what the UI switches on; `message` is only a fallback for logs and rare
 * unknown codes, never the primary UI text.
 */
class ApiException(
    val code: String,
    val status: Int,
    override val message: String = code,
    /** Domain detail (`member_has_balance`, `multi_currency`…), when present. */
    val detailsCode: String? = null,
    /** True when the request never reached the server (offline, DNS, TLS). */
    val network: Boolean = false,
    /** Domain reason (`review_expired`, `last_owner`, `checksum_ack_required`…), when present. */
    val reason: String? = null,
    /** The full `details` object of the error envelope (e.g. the 409 winner). */
    val payload: kotlinx.serialization.json.JsonObject? = null,
) : Exception(message) {
    companion object {
        fun networkFailure(cause: IOException): ApiException =
            ApiException("network_error", 0, cause.message ?: "network error", network = true)
    }
}
