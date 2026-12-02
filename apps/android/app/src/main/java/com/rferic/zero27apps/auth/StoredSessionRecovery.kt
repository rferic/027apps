package com.rferic.zero27apps.auth

import io.github.jan.supabase.auth.user.UserSession
import kotlinx.serialization.json.Json

private val json = Json { ignoreUnknownKeys = true }

/**
 * A stored blob decoded as the session it holds, or null when it is not one.
 *
 * The app has seen the SDK come up with no session while the encrypted blob
 * was still there and perfectly readable (a resume after Android killed the
 * process), and the boot then threw the session away and blamed a revocation
 * that never happened. Decoding it here lets that boot put the session back
 * before deciding the person is signed out. Freshness is the SDK's call: if the
 * token is old it will renew it, and if Supabase rejects that renewal the boot
 * fails the way it already did.
 */
internal fun storedSessionOf(plain: String?): UserSession? {
    val text = plain ?: return null
    return runCatching { json.decodeFromString(UserSession.serializer(), text) }.getOrNull()
}
