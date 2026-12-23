package com.rferic.zero27apps.papers.local

import android.app.KeyguardManager
import android.content.Context
import android.content.ContextWrapper
import android.os.Build
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyPermanentlyInvalidatedException
import android.security.keystore.KeyProperties
import android.security.keystore.UserNotAuthenticatedException
import androidx.biometric.BiometricManager
import androidx.biometric.BiometricPrompt
import androidx.core.content.ContextCompat
import androidx.fragment.app.FragmentActivity
import java.io.File
import java.io.IOException
import java.security.KeyStore
import java.security.SecureRandom
import java.security.UnrecoverableKeyException
import javax.crypto.AEADBadTagException
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext

/**
 * Gives the store the data key after the phone's lock has been authenticated
 * once for an unlock session; callers wipe the key copy in `finally`.
 */
interface PaperUnlockableCrypto {
    suspend fun <T> withUnlockedKey(block: (SecretKey) -> T): T

    /** Wipes any cached in-memory unlock session so the next use authenticates again. */
    fun clearUnlockSession() {}

    /**
     * Keeps the unlock session across the next app background stop caused by
     * handing a file to an external viewer or share target. One-shot.
     */
    fun armExternalHandoff() {}
}

/** Device lock and per-use authentication gate for the local attachments. */
interface PaperAuthenticator {
    fun isDeviceSecure(): Boolean
    fun canAuthenticate(): Boolean
    suspend fun authorize(cipher: Cipher): Cipher
}

/**
 * The new Keystore key for local files, separate from the session key: it is
 * AES-256-GCM and requires authentication on every use (timeout 0 on API 30+,
 * `-1` per-use on older releases). `AUTH_BIOMETRIC_STRONG` with the device
 * credential fallback is the authenticator set the spec requires (§2.1.1).
 */
internal fun paperFileKeySpec(alias: String): KeyGenParameterSpec {
    val builder = KeyGenParameterSpec.Builder(
        alias,
        KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT,
    )
        .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
        .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
        .setKeySize(256)
        .setUserAuthenticationRequired(true)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
        builder.setUserAuthenticationParameters(
            0,
            KeyProperties.AUTH_BIOMETRIC_STRONG or KeyProperties.AUTH_DEVICE_CREDENTIAL,
        )
    } else {
        @Suppress("DEPRECATION")
        builder.setUserAuthenticationValidityDurationSeconds(-1)
    }
    return builder.build()
}

/** Walks the context chain to the FragmentActivity that owns BiometricPrompt. */
fun Context.findFragmentActivity(): FragmentActivity? = when (this) {
    is FragmentActivity -> this
    is ContextWrapper -> baseContext.findFragmentActivity()
    else -> null
}

/**
 * BiometricPrompt backed by the AndroidX library. Every call creates a fresh
 * prompt for the given cipher and allows strong biometrics or the device
 * credential; that credential denial/cancellation is surfaced as an error.
 */
class AndroidPaperAuthenticator(
    context: Context,
    private val activityProvider: () -> FragmentActivity?,
    private val title: () -> String,
    private val subtitle: () -> String,
) : PaperAuthenticator {
    private val applicationContext = context.applicationContext
    private val keyguard: KeyguardManager? =
        applicationContext.getSystemService(Context.KEYGUARD_SERVICE) as? KeyguardManager
    private val biometricManager = BiometricManager.from(applicationContext)

    override fun isDeviceSecure(): Boolean = keyguard?.isDeviceSecure == true

    override fun canAuthenticate(): Boolean =
        biometricManager.canAuthenticate(ALLOWED_AUTHENTICATORS) == BiometricManager.BIOMETRIC_SUCCESS

    override suspend fun authorize(cipher: Cipher): Cipher {
        if (!isDeviceSecure()) throw PaperAttachmentException(PaperAttachmentError.SCREEN_LOCK_REQUIRED)
        if (!canAuthenticate()) throw PaperAttachmentException(PaperAttachmentError.AUTH_UNAVAILABLE)
        val activity = activityProvider()
            ?: throw PaperAttachmentException(PaperAttachmentError.AUTH_FAILED)
        return withContext(Dispatchers.Main.immediate) {
            suspendCancellableCoroutine { continuation ->
                val callback = object : BiometricPrompt.AuthenticationCallback() {
                    override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) {
                        if (!continuation.isActive) return
                        val authorized = result.cryptoObject?.cipher
                        if (authorized != null) {
                            continuation.resume(authorized)
                        } else {
                            continuation.resumeWithException(
                                PaperAttachmentException(PaperAttachmentError.AUTH_FAILED),
                            )
                        }
                    }

                    override fun onAuthenticationError(errorCode: Int, errString: CharSequence) {
                        if (!continuation.isActive) return
                        continuation.resumeWithException(
                            PaperAttachmentException(authError(errorCode)),
                        )
                    }
                }
                val prompt = BiometricPrompt(
                    activity,
                    ContextCompat.getMainExecutor(activity),
                    callback,
                )
                val info = BiometricPrompt.PromptInfo.Builder()
                    .setTitle(title())
                    .setSubtitle(subtitle())
                    .setAllowedAuthenticators(ALLOWED_AUTHENTICATORS)
                    .setConfirmationRequired(false)
                    .build()
                try {
                    prompt.authenticate(info, BiometricPrompt.CryptoObject(cipher))
                } catch (error: Exception) {
                    if (continuation.isActive) {
                        continuation.resumeWithException(
                            PaperAttachmentException(PaperAttachmentError.AUTH_FAILED, error),
                        )
                    }
                }
            }
        }
    }

    companion object {
        const val ALLOWED_AUTHENTICATORS: Int =
            BiometricManager.Authenticators.BIOMETRIC_STRONG or
                BiometricManager.Authenticators.DEVICE_CREDENTIAL

        internal fun authError(code: Int): PaperAttachmentError = when (code) {
            BiometricPrompt.ERROR_NEGATIVE_BUTTON,
            BiometricPrompt.ERROR_USER_CANCELED,
            BiometricPrompt.ERROR_CANCELED,
            -> PaperAttachmentError.AUTH_CANCELLED
            else -> PaperAttachmentError.AUTH_FAILED
        }
    }
}

private const val PAPER_KEY_BLOB_VERSION: Byte = 1

/**
 * Seals [dataKey] into the `.store.key` envelope with the auth-bound Keystore
 * key. Split from [KeystorePaperAttachmentCrypto] so unit tests can pin the
 * cipher initialization against Android Keystore's randomized-encryption rule
 * without a real Android Keystore.
 *
 * The cipher is initialized WITHOUT a caller-provided IV: the Keystore key
 * requires randomized encryption, so `Cipher.init(ENCRYPT_MODE, key,
 * GCMParameterSpec(...))` fails with `Caller-provided IV not permitted`. The
 * generated IV is read from the initialized cipher and stored in the envelope.
 */
internal suspend fun sealDataKeyWithKey(
    key: SecretKey,
    dataKey: ByteArray,
    newCipher: () -> Cipher,
    authorize: suspend (Cipher) -> Cipher,
): ByteArray {
    val cipher = newCipher()
    cipher.init(Cipher.ENCRYPT_MODE, key)
    val authorized = authorize(cipher)
    val iv = authorized.iv
        ?: throw PaperAttachmentException(PaperAttachmentError.WRITE_FAILED)
    if (iv.size != PaperEncryptedBlob.IV_SIZE) {
        throw PaperAttachmentException(PaperAttachmentError.WRITE_FAILED)
    }
    val ciphertext = try {
        authorized.updateAAD(byteArrayOf(PAPER_KEY_BLOB_VERSION))
        authorized.doFinal(dataKey)
    } catch (error: Exception) {
        throw mapKeyError(error, PaperAttachmentError.WRITE_FAILED)
    }
    return ByteArray(1 + PaperEncryptedBlob.IV_SIZE + ciphertext.size).also { blob ->
        blob[0] = PAPER_KEY_BLOB_VERSION
        iv.copyInto(blob, 1)
        ciphertext.copyInto(blob, 1 + PaperEncryptedBlob.IV_SIZE)
    }
}

private fun mapKeyError(
    error: Throwable,
    fallback: PaperAttachmentError,
): PaperAttachmentException = when (error) {
    is PaperAttachmentException -> error
    is UserNotAuthenticatedException -> PaperAttachmentException(PaperAttachmentError.AUTH_FAILED, error)
    is KeyPermanentlyInvalidatedException -> PaperAttachmentException(PaperAttachmentError.KEY_INVALIDATED, error)
    is UnrecoverableKeyException -> PaperAttachmentException(PaperAttachmentError.KEY_INVALIDATED, error)
    is AEADBadTagException -> PaperAttachmentException(PaperAttachmentError.KEY_INVALIDATED, error)
    else -> PaperAttachmentException(fallback, error)
}

/**
 * In-memory unlock session for the store data key. One successful
 * authentication opens the session; protected operations reuse the cached key
 * until [timeoutMillis] of inactivity pass, [clear] runs or the process dies.
 * The key is never persisted and [clear] wipes it from memory. Expiry is
 * enforced on the next access, and each successful access refreshes the
 * inactivity window.
 */
class PaperUnlockSession(
    private val timeoutMillis: Long = DEFAULT_INACTIVITY_TIMEOUT_MS,
    private val clock: () -> Long = System::currentTimeMillis,
) {
    private var key: ByteArray? = null
    private var lastUsedAt: Long = 0L
    private var keepForExternalOpen: Boolean = false

    /**
     * Returns a private copy of the unlocked data key and refreshes the
     * inactivity window, or null when there is no live session. Callers must
     * wipe the returned array after use.
     */
    @Synchronized
    fun acquireKey(): ByteArray? {
        val current = key ?: return null
        val now = clock()
        if (now - lastUsedAt >= timeoutMillis) {
            clear()
            return null
        }
        lastUsedAt = now
        return current.copyOf()
    }

    /** Stores a private copy of [dataKey] and starts a fresh inactivity window. */
    @Synchronized
    fun remember(dataKey: ByteArray) {
        clear()
        key = dataKey.copyOf()
        lastUsedAt = clock()
    }

    /** Marks the next app stop as an authorized external file handoff. */
    @Synchronized
    fun armExternalHandoff() {
        if (key != null) keepForExternalOpen = true
    }

    /**
     * Called when the app goes to the background. An armed one-shot external
     * handoff (launching a viewer or share sheet) keeps the live session, still
     * bounded by the sliding inactivity window; any other background stop wipes
     * the cached key.
     */
    @Synchronized
    fun onAppStopped() {
        if (keepForExternalOpen) {
            keepForExternalOpen = false
            return
        }
        clear()
    }

    /** Wipes the cached key; the next protected operation authenticates again. */
    @Synchronized
    fun clear() {
        key?.fill(0)
        key = null
        lastUsedAt = 0L
        keepForExternalOpen = false
    }

    companion object {
        /** Inactivity window of the in-memory unlock session: two minutes. */
        const val DEFAULT_INACTIVITY_TIMEOUT_MS = 2 * 60 * 1000L
    }
}

/**
 * Base for encrypted stores that keep one successful authentication as a
 * short-lived in-memory unlock session. [unlockDataKey] runs once per session
 * under a mutex, so concurrent callers wait for that single prompt and then
 * reuse the unlocked key. [clearUnlockSession] wipes it for the next prompt.
 */
abstract class CachedPaperUnlockableCrypto(
    private val session: PaperUnlockSession,
) : PaperUnlockableCrypto {
    private val unlockMutex = Mutex()

    /** Unwraps or creates the store data key, authenticating when required. */
    protected abstract suspend fun unlockDataKey(): ByteArray

    final override suspend fun <T> withUnlockedKey(block: (SecretKey) -> T): T {
        val dataKey = unlockedKeyBytes()
        return try {
            block(SecretKeySpec(dataKey, DATA_KEY_ALGORITHM))
        } finally {
            dataKey.fill(0)
        }
    }

    private suspend fun unlockedKeyBytes(): ByteArray {
        session.acquireKey()?.let { return it }
        return unlockMutex.withLock {
            session.acquireKey()?.let { return@withLock it }
            unlockDataKey().also { session.remember(it) }
        }
    }

    final override fun clearUnlockSession() {
        session.clear()
    }

    final override fun armExternalHandoff() {
        session.armExternalHandoff()
    }

    private companion object {
        const val DATA_KEY_ALGORITHM = "AES"
    }
}

/**
 * Envelope encryption for the local store. A new auth-bound AES-256-GCM
 * Android Keystore key wraps a random 256-bit store data key; the wrapped data
 * key lives in `filesDir/027apps/papers/.store.key`. The first protected
 * operation unwraps it with the Keystore key (timeout 0, one prompt) and keeps
 * it in the in-memory [PaperUnlockSession]; later operations reuse that key
 * until two minutes of inactivity, [clearUnlockSession] (app going to the
 * background) or process death. File and index encryption stay AES-256-GCM
 * with fresh IVs, and the cached key is never persisted.
 */
class KeystorePaperAttachmentCrypto(
    private val rootDir: File,
    private val authenticator: PaperAuthenticator,
    private val keyAlias: String = DEFAULT_KEY_ALIAS,
    private val random: SecureRandom = SecureRandom(),
    unlockSession: PaperUnlockSession = PaperUnlockSession(),
) : CachedPaperUnlockableCrypto(unlockSession) {
    override suspend fun unlockDataKey(): ByteArray {
        val wrapper = PaperAttachmentPaths.keyWrapper(rootDir)
        return if (wrapper.exists()) unlock(wrapper) else create(wrapper)
    }

    private suspend fun create(wrapper: File): ByteArray {
        if (!rootDir.exists() && !rootDir.mkdirs()) {
            throw PaperAttachmentException(PaperAttachmentError.WRITE_FAILED)
        }
        val dataKey = ByteArray(DATA_KEY_BYTES).also(random::nextBytes)
        try {
            val key = createKey()
            val blob = sealDataKeyWithKey(
                key = key,
                dataKey = dataKey,
                newCipher = { Cipher.getInstance(TRANSFORMATION) },
                authorize = ::authorize,
            )
            try {
                writeFileAtomically(wrapper, blob)
            } catch (error: IOException) {
                throw PaperAttachmentException(PaperAttachmentError.WRITE_FAILED, error)
            }
            return dataKey
        } catch (error: PaperAttachmentException) {
            dataKey.fill(0)
            throw error
        } catch (error: Exception) {
            dataKey.fill(0)
            throw mapKeyError(error, PaperAttachmentError.WRITE_FAILED)
        }
    }

    private suspend fun unlock(wrapper: File): ByteArray {
        val blob = try {
            wrapper.readBytes()
        } catch (error: IOException) {
            throw PaperAttachmentException(PaperAttachmentError.READ_FAILED, error)
        }
        if (blob.size < PaperEncryptedBlob.MIN_BLOB_SIZE || blob[0] != PAPER_KEY_BLOB_VERSION) {
            throw PaperAttachmentException(PaperAttachmentError.KEY_INVALIDATED)
        }
        val key = existingKey() ?: throw PaperAttachmentException(PaperAttachmentError.KEY_INVALIDATED)
        return try {
            val iv = blob.copyOfRange(1, 1 + PaperEncryptedBlob.IV_SIZE)
            val cipher = Cipher.getInstance(TRANSFORMATION)
            cipher.init(Cipher.DECRYPT_MODE, key, GCMParameterSpec(PaperEncryptedBlob.TAG_BITS, iv))
            val authorized = authorize(cipher)
            try {
                authorized.updateAAD(byteArrayOf(PAPER_KEY_BLOB_VERSION))
                authorized.doFinal(blob, 1 + PaperEncryptedBlob.IV_SIZE, blob.size - 1 - PaperEncryptedBlob.IV_SIZE)
            } catch (error: AEADBadTagException) {
                throw PaperAttachmentException(PaperAttachmentError.KEY_INVALIDATED, error)
            }
        } catch (error: PaperAttachmentException) {
            throw error
        } catch (error: Exception) {
            throw mapKeyError(error, PaperAttachmentError.READ_FAILED)
        }
    }

    private suspend fun authorize(cipher: Cipher): Cipher = try {
        authenticator.authorize(cipher)
    } catch (error: PaperAttachmentException) {
        throw error
    } catch (error: Exception) {
        throw PaperAttachmentException(PaperAttachmentError.AUTH_FAILED, error)
    }

    private fun existingKey(): SecretKey? = try {
        val keyStore = KeyStore.getInstance(ANDROID_KEYSTORE).apply { load(null) }
        (keyStore.getEntry(keyAlias, null) as? KeyStore.SecretKeyEntry)?.secretKey
    } catch (_: KeyPermanentlyInvalidatedException) {
        null
    } catch (_: UnrecoverableKeyException) {
        null
    } catch (_: Exception) {
        null
    }

    private fun createKey(): SecretKey {
        existingKey()?.let { return it }
        return try {
            val generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, ANDROID_KEYSTORE)
            generator.init(paperFileKeySpec(keyAlias))
            generator.generateKey()
        } catch (error: Exception) {
            throw mapKeyError(error, PaperAttachmentError.AUTH_FAILED)
        }
    }

    companion object {
        const val DEFAULT_KEY_ALIAS = "027apps_papers_files"
        const val ANDROID_KEYSTORE = "AndroidKeyStore"
        const val TRANSFORMATION = "AES/GCM/NoPadding"
        const val DATA_KEY_BYTES = 32
    }
}
