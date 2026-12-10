package com.rferic.zero27apps.auth

import io.github.jan.supabase.auth.user.UserSession

/** What putting the stored session back into the SDK left behind. */
internal enum class RestoreOutcome {
    /** The SDK holds a session again. */
    RESTORED,

    /** There is nothing stored: a fresh install, or a session that was signed out. */
    NOTHING_STORED,

    /**
     * A blob is stored and could not be put back. It was kept: the session it
     * holds may still be alive, and only the Core — with the token on the wire —
     * is allowed to call it dead.
     */
    KEPT,
}

/**
 * Puts the stored session back into the SDK without ever reading a failure as a
 * revocation.
 *
 * A boot can come up with no session in memory while the encrypted blob is
 * still there and readable (Android killed the process while the app was in the
 * background), and the SDK instance itself can be the broken part after that
 * resume. The first attempt uses the client that is already there; when it
 * fails, a brand new client gets exactly one more chance. Nothing is cleared
 * either way, and one line per failed branch reaches the log with the exception
 * class and never a token, so a recurrence names the branch.
 */
internal class SessionRestore(
    private val store: EncryptedStringStore,
    /** The session the SDK already has, if any: then there is nothing to do. */
    private val currentSession: () -> UserSession?,
    /**
     * Imports [session] into the client in place ([fresh] false) or into a new
     * one, and answers what it threw — null when the SDK has a session after.
     */
    private val importInto: suspend (session: UserSession, fresh: Boolean) -> Throwable?,
    private val log: (String) -> Unit = { message -> android.util.Log.w("027apps", message) },
) {
    suspend fun run(): RestoreOutcome {
        if (currentSession() != null) return RestoreOutcome.RESTORED
        val plain = runCatching { store.load() }.getOrNull() ?: return RestoreOutcome.NOTHING_STORED
        val session = storedSessionOf(plain)
        if (session == null) {
            log("stored session is not a session")
            return RestoreOutcome.KEPT
        }
        importInto(session, false)?.let { error ->
            log("stored session import failed on the current client: ${error.javaClass.simpleName}")
            importInto(session, true)?.let { second ->
                log("stored session import failed on a fresh client: ${second.javaClass.simpleName}")
                return RestoreOutcome.KEPT
            }
        }
        return RestoreOutcome.RESTORED
    }
}
