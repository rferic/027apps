package com.rferic.zero27apps.auth

import android.content.SharedPreferences
import java.security.MessageDigest

/**
 * Replay suppression for one-shot deep links (invitation, migration and join
 * tokens). It never persists the raw link: only `SHA-256(link)` plus the
 * handled timestamp, so a bearer token cannot be read back out of preferences
 * after the activity finishes (F-06). The pre-fix plaintext key is removed on
 * first use so an already-handled token does not linger after the upgrade.
 */
internal object DeepLinkReplay {
    /** The pre-fix plaintext key, removed on upgrade. */
    private const val LEGACY_KEY = "handled_deep_link"

    /** The digest that stands in for the link: replay suppression, not a secret. */
    const val DIGEST_KEY = "handled_deep_link_sha256"

    /** When the digest above was last handled (epoch millis). */
    const val AT_KEY = "handled_deep_link_at"

    /** A link handled this recently is ignored, so a recreated activity does not replay it. */
    const val REPLAY_MS = 15_000L

    /** Lowercase hex SHA-256, the one thing preferences ever store about a link. */
    fun sha256(value: String): String {
        val digest = MessageDigest.getInstance("SHA-256").digest(value.toByteArray(Charsets.UTF_8))
        return digest.joinToString("") { byte -> "%02x".format(byte.toInt() and 0xff) }
    }

    /**
     * Returns `link` when it is new (or last handled outside the replay
     * window); null when the same link was handled moments ago. The raw link
     * never reaches preferences.
     */
    fun fresh(
        link: String,
        prefs: SharedPreferences,
        now: Long = System.currentTimeMillis(),
    ): String? {
        removeLegacyPlaintext(prefs)
        val digest = sha256(link)
        val previous = prefs.getString(DIGEST_KEY, null)
        val handledAt = prefs.getLong(AT_KEY, 0L)
        if (digest == previous && now - handledAt < REPLAY_MS) return null
        prefs.edit().putString(DIGEST_KEY, digest).putLong(AT_KEY, now).apply()
        return link
    }

    private fun removeLegacyPlaintext(prefs: SharedPreferences) {
        if (prefs.contains(LEGACY_KEY)) prefs.edit().remove(LEGACY_KEY).apply()
    }
}
