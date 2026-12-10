package com.rferic.zero27apps.data

/**
 * Outcome of renewing the Supabase session.
 *
 * [Kept] and [Rejected] were one value once, and that conflation signed people
 * out of sessions that were still alive: the SDK can come up with no session at
 * all after a resume — nothing was judged, and the encrypted blob may still be
 * fine — while only the auth server can say that a refresh token it was shown is
 * dead. [Network] is retryable and must never clear the stored session
 * (sprint 16, task 03).
 */
sealed interface RefreshResult {
    data object Refreshed : RefreshResult

    /** There is no session locally: the SDK lost it. Not a verdict; a restore can fix it. */
    data object Kept : RefreshResult

    /** The auth server rejected a token it was shown: a verdict, and the session is over. */
    data object Rejected : RefreshResult

    data object Network : RefreshResult
}
