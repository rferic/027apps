package com.rferic.zero27apps.papers.local

import java.security.Security
import javax.crypto.Cipher
import javax.crypto.SecretKey
import javax.crypto.spec.SecretKeySpec

/**
 * Robolectric (and some transitive test dependencies) install Conscrypt and
 * BouncyCastle as JCE providers on the test JVM; their signed-jar verification
 * fails under the bundled JDK. The platform's SunJCE provider runs the same
 * AES-GCM code deterministically in unit tests.
 */
internal fun paperTestsUseSunJce() {
    Security.removeProvider("Conscrypt")
    Security.removeProvider("BC")
}

/** In-memory crypto double: one static AES-256 key and a counter of unlocks. */
internal class FakeUnlockableCrypto(
    val key: SecretKey = SecretKeySpec(ByteArray(32) { 0x5A }, "AES"),
) : PaperUnlockableCrypto {
    var prompts = 0
    var armed = 0
    var failure: PaperAttachmentError? = null

    override suspend fun <T> withUnlockedKey(block: (SecretKey) -> T): T {
        prompts++
        failure?.let { throw PaperAttachmentException(it) }
        return block(key)
    }

    override fun armExternalHandoff() {
        armed++
    }
}

/**
 * In-memory unlock session double: counts real key unwraps, so reuse through
 * [CachedPaperUnlockableCrypto] leaves [unlocks] untouched.
 */
internal class SessionFakeUnlockableCrypto(
    session: PaperUnlockSession,
    private val keyBytes: ByteArray = ByteArray(32) { (it + 1).toByte() },
) : CachedPaperUnlockableCrypto(session) {
    var unlocks = 0
    var beforeUnlock: suspend () -> Unit = {}

    override suspend fun unlockDataKey(): ByteArray {
        unlocks++
        beforeUnlock()
        return keyBytes.copyOf()
    }
}

internal class FakeAuthenticator(
    var secure: Boolean = true,
    var canAuth: Boolean = true,
) : PaperAuthenticator {
    var authorizeCalls = 0

    override fun isDeviceSecure(): Boolean = secure

    override fun canAuthenticate(): Boolean = canAuth

    override suspend fun authorize(cipher: Cipher): Cipher {
        authorizeCalls++
        return cipher
    }
}
