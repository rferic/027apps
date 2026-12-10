package com.rferic.zero27apps.auth

import com.rferic.zero27apps.data.RefreshResult
import io.github.jan.supabase.auth.exception.AuthErrorCode
import io.github.jan.supabase.auth.exception.AuthRestException
import io.github.jan.supabase.auth.exception.AuthSessionMissingException
import java.io.IOException

/**
 * Turns a `refreshCurrentSession` failure into the outcomes the app needs.
 *
 * `AuthSessionMissingException` means the SDK has no session at all: it is not a
 * verdict, so the encrypted blob may still be fine and a restore can fix it
 * ([RefreshResult.Kept]). Only an [AuthRestException] with one of the codes
 * below means the auth server was shown a token and refused it, and only that
 * ends the session ([RefreshResult.Rejected]). A network problem, a 5xx or an
 * unknown error keeps everything for the next attempt.
 */
fun refreshOutcome(error: Throwable): RefreshResult {
    if (error is kotlinx.coroutines.CancellationException) throw error
    if (error is AuthSessionMissingException) return RefreshResult.Kept
    if (error is AuthRestException) {
        return when (error.errorCode) {
            AuthErrorCode.SessionNotFound,
            AuthErrorCode.SessionExpired,
            AuthErrorCode.RefreshTokenNotFound,
            AuthErrorCode.RefreshTokenAlreadyUsed,
            AuthErrorCode.UserNotFound,
            AuthErrorCode.UserBanned,
            -> RefreshResult.Rejected

            else -> RefreshResult.Network
        }
    }
    // IOException, timeouts, TLS and unknown failures are retryable.
    if (error is IOException || error.cause is IOException) return RefreshResult.Network
    return RefreshResult.Network
}
