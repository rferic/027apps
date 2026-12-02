package com.rferic.zero27apps.auth

import io.github.jan.supabase.auth.user.UserSession
import kotlinx.serialization.json.Json
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import kotlin.time.Instant

/**
 * A boot that comes up without a session is not a revocation: the blob is read
 * again and, when it is a session, it goes back into the SDK.
 */
class StoredSessionRecoveryTest {
    private val json = Json { encodeDefaults = true }

    private fun blob(expiresAtMillis: Long) = json.encodeToString(
        UserSession.serializer(),
        UserSession(
            accessToken = "access-token",
            refreshToken = "refresh-token",
            expiresIn = 900,
            tokenType = "bearer",
            expiresAt = Instant.fromEpochMilliseconds(expiresAtMillis),
        ),
    )

    @Test
    fun `a readable blob comes back as the session it holds`() {
        val session = storedSessionOf(blob(10_000_000))

        assertEquals("access-token", session?.accessToken)
        assertEquals("refresh-token", session?.refreshToken)
    }

    @Test
    fun `an old token is still returned and the SDK decides whether to renew it`() {
        assertEquals("refresh-token", storedSessionOf(blob(1))?.refreshToken)
    }

    @Test
    fun `nothing or garbage is nothing to restore`() {
        assertNull(storedSessionOf(null))
        assertNull(storedSessionOf("not a session"))
        assertNull(storedSessionOf(""))
    }
}
