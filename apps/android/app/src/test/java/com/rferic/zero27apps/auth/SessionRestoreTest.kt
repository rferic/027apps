package com.rferic.zero27apps.auth

import com.rferic.zero27apps.StringStore
import com.rferic.zero27apps.data.ApiClient
import com.rferic.zero27apps.data.ApiException
import com.rferic.zero27apps.data.RefreshResult
import io.github.jan.supabase.auth.user.UserSession
import io.ktor.client.engine.mock.MockEngine
import io.ktor.client.engine.mock.respondError
import io.ktor.http.HttpStatusCode
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.Json
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test
import kotlin.time.Instant

private class RestoreStore : StringStore {
    val values = mutableMapOf<String, String>()

    override fun get(key: String): String? = values[key]
    override fun put(key: String, value: String) {
        values[key] = value
    }

    override fun remove(key: String) {
        values.remove(key)
    }
}

/** Reverses the bytes and marks them, so a round-trip is provable by eye. */
private class RestoreCipher : SecretCipher {
    override fun encrypt(plain: ByteArray): ByteArray = plain.reversedArray() + 0x7F
    override fun decrypt(data: ByteArray): ByteArray {
        require(data.last() == 0x7F.toByte()) { "not our blob" }
        return data.dropLast(1).toByteArray().reversedArray()
    }
}

/**
 * A stored session that cannot be put back into the SDK is not a rejection: it
 * is kept, and the app shows a plain login. Only the Core may call a session
 * dead, and it does that with the token on the wire.
 */
class SessionRestoreTest {
    private val json = Json { encodeDefaults = true }
    private val prefs = RestoreStore()
    private val store = EncryptedStringStore(RestoreCipher(), prefs, "session")
    private val lines = mutableListOf<String>()

    private fun blob() = json.encodeToString(
        UserSession.serializer(),
        UserSession(
            accessToken = "access-token",
            refreshToken = "refresh-token",
            expiresIn = 900,
            tokenType = "bearer",
            expiresAt = Instant.fromEpochMilliseconds(10_000_000),
        ),
    )

    private fun restore(
        session: () -> UserSession? = { null },
        importInto: suspend (UserSession, Boolean) -> Throwable?,
    ) = SessionRestore(
        store = store,
        currentSession = session,
        importInto = importInto,
        log = { lines += it },
    )

    @Test
    fun `an import that works on the current client is not retried`() = runTest {
        store.save(blob())
        var attempts = 0

        val outcome = restore(importInto = { _, _ ->
            attempts++
            null
        }).run()

        assertEquals(RestoreOutcome.RESTORED, outcome)
        assertEquals(1, attempts)
        assertTrue(lines.isEmpty())
    }

    // The case we could not explain in production: after a resume the SDK
    // instance itself can be the broken part, so a brand new one gets one more
    // chance before the person is asked to sign in.
    @Test
    fun `an import that only works on a fresh client is restored`() = runTest {
        store.save(blob())
        val attempts = mutableListOf<Boolean>()

        val outcome = restore(importInto = { _, fresh ->
            attempts += fresh
            if (fresh) null else IllegalStateException("first client is stuck")
        }).run()

        assertEquals(RestoreOutcome.RESTORED, outcome)
        assertEquals(listOf(false, true), attempts)
        assertTrue(lines.any { it.contains("current client") && it.contains("IllegalStateException") })
    }

    // The mandate of the fix: two failed imports keep the blob and ask for a
    // login. Clearing it would destroy a session that may still be alive.
    @Test
    fun `a blob that fails on both clients is kept, not blamed`() = runTest {
        store.save(blob())
        var attempts = 0

        val outcome = restore(importInto = { _, _ ->
            attempts++
            IllegalStateException("import refused")
        }).run()

        assertEquals(RestoreOutcome.KEPT, outcome)
        assertEquals(2, attempts)
        assertNotNull(store.load())
        assertEquals(2, lines.size)
        assertTrue(lines[0].contains("current client"))
        assertTrue(lines[0].contains("IllegalStateException"))
        assertTrue(lines[1].contains("fresh client"))
        assertTrue(lines[1].contains("IllegalStateException"))
    }

    @Test
    fun `nothing stored is not a failure`() = runTest {
        var attempts = 0

        val outcome = restore(importInto = { _, _ ->
            attempts++
            null
        }).run()

        assertEquals(RestoreOutcome.NOTHING_STORED, outcome)
        assertEquals(0, attempts)
    }

    @Test
    fun `a blob that is not a session is kept instead of decoded away`() = runTest {
        store.save("not a session")
        var attempts = 0

        val outcome = restore(importInto = { _, _ ->
            attempts++
            null
        }).run()

        assertEquals(RestoreOutcome.KEPT, outcome)
        assertEquals(0, attempts)
        assertEquals("not a session", store.load())
    }

    // The whole path, joined: ApiClient finds no credential, the restore fails
    // on two clients, and the caller gets "needs login" with the store intact
    // and without a revocation.
    @Test
    fun `a blob that cannot be restored twice only asks for a login`() = runTest {
        store.save(blob())
        var attempts = 0
        var ended = 0
        var needsLogin = 0
        val api = ApiClient(
            baseUrl = "https://example.test",
            engine = MockEngine { respondError(HttpStatusCode.Unauthorized) },
            token = { null },
            refresh = { RefreshResult.NoSession },
            onSessionEnded = { ended++ },
            restoreSession = {
                restore(importInto = { _, _ ->
                    attempts++
                    IllegalStateException("import refused")
                }).run() == RestoreOutcome.RESTORED
            },
            onNeedsLogin = { needsLogin++ },
        )

        val error = runCatching { api.me() }.exceptionOrNull()

        assertEquals(2, attempts)
        assertNotNull(store.load())
        assertEquals(0, ended)
        assertEquals(1, needsLogin)
        assertEquals("session_missing", (error as ApiException).code)
    }
}
