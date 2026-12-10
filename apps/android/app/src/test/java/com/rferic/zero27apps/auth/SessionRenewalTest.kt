package com.rferic.zero27apps.auth

import com.rferic.zero27apps.data.RefreshResult
import io.github.jan.supabase.auth.exception.AuthRestException
import io.github.jan.supabase.auth.exception.AuthSessionMissingException
import io.ktor.client.HttpClient
import io.ktor.client.engine.mock.MockEngine
import io.ktor.client.engine.mock.respond
import io.ktor.client.request.get
import io.ktor.client.statement.HttpResponse
import io.ktor.http.HttpStatusCode
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Test

/**
 * Only the auth server rejecting a token it was shown ends the session. A
 * renewal that finds no session locally is not that: the SDK can lose it after a
 * resume while the encrypted blob is still fine.
 */
class SessionRenewalTest {
    private suspend fun response(): HttpResponse =
        HttpClient(MockEngine { respond(content = "", status = HttpStatusCode.BadRequest) })
            .get("https://example.test/auth/v1/token")

    private suspend fun missingSession(): Throwable =
        AuthSessionMissingException(response())

    private suspend fun rejected(code: String): Throwable =
        AuthRestException(code, "rejected by the auth server", response())

    private fun renewal(restores: Boolean, cleared: () -> Unit = {}) =
        SessionRenewal(restore = { restores }, clear = cleared)

    // The case we could not explain in production: the SDK comes up with no
    // session, the blob is fine, and the boot must not wipe it or claim a
    // revocation. It goes through the blob once and then shows a plain login.
    @Test
    fun `an init that finds no session keeps the blob and asks for a plain login`() = runTest {
        var cleared = 0
        var restores = 0
        val verdict = SessionRenewal(
            restore = {
                restores++
                false
            },
            clear = { cleared++ },
        ).apply(refreshOutcome(missingSession()))

        assertEquals(RefreshResult.Kept, refreshOutcome(missingSession()))
        assertEquals(RenewalOutcome.PLAIN_LOGIN, verdict)
        assertEquals(1, restores)
        assertEquals(0, cleared)
        // No endSession and no revocation notice anywhere on this path: the
        // caller shows NeedsLogin with a null notice.
    }

    @Test
    fun `an init whose blob comes back goes on with the session`() = runTest {
        var cleared = 0
        var restores = 0
        val verdict = SessionRenewal(
            restore = {
                restores++
                true
            },
            clear = { cleared++ },
        ).apply(refreshOutcome(missingSession()))

        assertEquals(RenewalOutcome.USABLE, verdict)
        assertEquals(1, restores)
        assertEquals(0, cleared)
    }

    // A rotated token presented twice. The auth server judged it, so the session
    // is over and the app says so, once.
    @Test
    fun `an init the auth server rejects still revokes once`() = runTest {
        var cleared = 0
        var restores = 0
        val error = rejected("refresh_token_already_used")
        val verdict = SessionRenewal(
            restore = {
                restores++
                true
            },
            clear = { cleared++ },
        ).apply(refreshOutcome(error))

        assertEquals(RefreshResult.Rejected, refreshOutcome(error))
        assertEquals(RenewalOutcome.REVOKED, verdict)
        assertEquals(1, cleared)
        // A verdict is not repaired by the blob: restoring it would only
        // present a token the server already refused.
        assertEquals(0, restores)
    }

    @Test
    fun `every auth rejection that ends a session maps to rejected`() = runTest {
        for (code in listOf(
            "session_not_found",
            "session_expired",
            "refresh_token_not_found",
            "refresh_token_already_used",
            "user_not_found",
            "user_banned",
        )) {
            assertEquals(code, RefreshResult.Rejected, refreshOutcome(rejected(code)))
        }
    }

    @Test
    fun `a network failure while renewing destroys nothing`() = runTest {
        var cleared = 0
        val verdict = renewal(restores = true) { cleared++ }
            .apply(refreshOutcome(java.io.IOException("offline")))

        assertEquals(RenewalOutcome.UNREACHABLE, verdict)
        assertEquals(0, cleared)
    }
}
