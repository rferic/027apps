package com.rferic.zero27apps.auth

import com.rferic.zero27apps.data.RefreshResult

/** What a renewal left the app with. */
internal enum class RenewalOutcome {
    /** There is a usable session: the boot goes on. */
    USABLE,

    /**
     * Nothing came back and no server judged anything: the login is shown plain,
     * with no notice and with the stored blob untouched.
     */
    PLAIN_LOGIN,

    /** The auth server rejected a token it was shown: clear it and explain why. */
    REVOKED,

    /** A network failure while renewing: retryable, and nothing is destroyed. */
    UNREACHABLE,
}

/**
 * Turns a renewal outcome into what the app must do with the stored session.
 *
 * The invariant is that only the auth server rejecting a token that was
 * presented ends a session. A renewal that found no session locally is not that
 * — the SDK can lose it after a resume while the encrypted blob is still fine —
 * so it goes through [restore] once and, when the blob cannot come back, leaves
 * a plain login instead of clearing anything or claiming a revocation.
 */
internal class SessionRenewal(
    /** Puts the stored session back into the SDK; true when there is a session again. */
    private val restore: suspend () -> Boolean,
    /** Clears the stored session. Only a real rejection reaches it. */
    private val clear: () -> Unit,
) {
    suspend fun apply(outcome: RefreshResult): RenewalOutcome = when (outcome) {
        RefreshResult.Refreshed -> RenewalOutcome.USABLE
        RefreshResult.Kept ->
            if (restore()) RenewalOutcome.USABLE else RenewalOutcome.PLAIN_LOGIN
        RefreshResult.Rejected -> {
            clear()
            RenewalOutcome.REVOKED
        }
        RefreshResult.Network -> RenewalOutcome.UNREACHABLE
    }
}
