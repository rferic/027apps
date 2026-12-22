package com.rferic.zero27apps.papers.local

import android.app.Application
import android.security.keystore.KeyProperties
import androidx.biometric.BiometricManager
import androidx.biometric.BiometricPrompt
import java.nio.ByteBuffer
import java.security.AlgorithmParameters
import java.security.InvalidAlgorithmParameterException
import java.security.Key
import java.security.NoSuchAlgorithmException
import java.security.Provider
import java.security.SecureRandom
import java.security.spec.AlgorithmParameterSpec
import javax.crypto.Cipher
import javax.crypto.CipherSpi
import javax.crypto.NoSuchPaddingException
import javax.crypto.spec.SecretKeySpec
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], application = Application::class)
class PaperCryptoSpecTest {
    @Before
    fun setUp() {
        paperTestsUseSunJce()
    }

    @Test
    fun `file key is a new AES-256-GCM keystore key requiring authentication per use`() {
        val spec = paperFileKeySpec("027apps_papers_files_test")
        assertNotNull(spec)
        assertTrue(spec.isUserAuthenticationRequired)
        assertEquals(0, spec.userAuthenticationValidityDurationSeconds)
        assertEquals(
            KeyProperties.AUTH_BIOMETRIC_STRONG or KeyProperties.AUTH_DEVICE_CREDENTIAL,
            spec.userAuthenticationType,
        )
        assertEquals(256, spec.keySize)
        assertEquals(listOf(KeyProperties.BLOCK_MODE_GCM), spec.blockModes.toList())
        assertEquals(
            listOf(KeyProperties.ENCRYPTION_PADDING_NONE),
            spec.encryptionPaddings.toList(),
        )
        assertEquals(
            KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT,
            spec.purposes,
        )
        assertTrue(spec.isRandomizedEncryptionRequired)
        assertEquals("027apps_papers_files_test", spec.keystoreAlias)
    }

    @Test
    fun `allowed authenticators include strong biometrics and device credential`() {
        assertEquals(
            BiometricManager.Authenticators.BIOMETRIC_STRONG or
                BiometricManager.Authenticators.DEVICE_CREDENTIAL,
            AndroidPaperAuthenticator.ALLOWED_AUTHENTICATORS,
        )
    }

    @Test
    fun `prompt cancellation and failure map to distinct errors`() {
        assertEquals(
            PaperAttachmentError.AUTH_CANCELLED,
            AndroidPaperAuthenticator.authError(BiometricPrompt.ERROR_USER_CANCELED),
        )
        assertEquals(
            PaperAttachmentError.AUTH_CANCELLED,
            AndroidPaperAuthenticator.authError(BiometricPrompt.ERROR_NEGATIVE_BUTTON),
        )
        assertEquals(
            PaperAttachmentError.AUTH_CANCELLED,
            AndroidPaperAuthenticator.authError(BiometricPrompt.ERROR_CANCELED),
        )
        assertEquals(
            PaperAttachmentError.AUTH_FAILED,
            AndroidPaperAuthenticator.authError(BiometricPrompt.ERROR_LOCKOUT),
        )
    }

    @Test
    fun `seals the store key letting the keystore generate the GCM IV`() = runBlocking {
        // Android Keystore keys require randomized encryption by default and
        // reject a caller-provided IV at Cipher.init with
        // InvalidAlgorithmParameterException("Caller-provided IV not permitted").
        // The strict cipher SPI below mirrors that rule on the JVM.
        val key = SecretKeySpec(ByteArray(32) { 0x2A }, "AES")
        val dataKey = ByteArray(32) { (it + 1).toByte() }

        val blob = sealDataKeyWithKey(
            key = key,
            dataKey = dataKey,
            newCipher = { StrictKeystoreCipher() },
            authorize = { it },
        )

        assertEquals(
            1 + PaperEncryptedBlob.IV_SIZE + dataKey.size + PaperEncryptedBlob.TAG_BITS / 8,
            blob.size,
        )
        assertArrayEquals(dataKey, PaperEncryptedBlob.open(key, blob))
    }

    @Test
    fun `key alias is separate from the session key`() {
        assertEquals("027apps_papers_files", KeystorePaperAttachmentCrypto.DEFAULT_KEY_ALIAS)
        assertTrue(
            KeystorePaperAttachmentCrypto.DEFAULT_KEY_ALIAS != "027apps_session",
        )
        assertEquals("AES/GCM/NoPadding", KeystorePaperAttachmentCrypto.TRANSFORMATION)
    }
}

private class StrictKeystoreProvider : Provider(
    "StrictKeystoreTest",
    1.0,
    "Rejects caller-provided IVs when encrypting, like Android Keystore",
)

private val STRICT_KEYSTORE_PROVIDER = StrictKeystoreProvider()

/** A directly constructed Cipher (no JCE provider signature needed) with the strict SPI. */
private class StrictKeystoreCipher : Cipher(
    StrictKeystoreCipherSpi(),
    STRICT_KEYSTORE_PROVIDER,
    KeystorePaperAttachmentCrypto.TRANSFORMATION,
)

private class StrictKeystoreCipherSpi : CipherSpi() {
    private val delegate: Cipher = Cipher.getInstance(
        KeystorePaperAttachmentCrypto.TRANSFORMATION,
        "SunJCE",
    )

    override fun engineSetMode(mode: String) {
        if (!mode.equals("GCM", ignoreCase = true)) throw NoSuchAlgorithmException("Unsupported mode: $mode")
    }

    override fun engineSetPadding(padding: String) {
        if (!padding.equals("NoPadding", ignoreCase = true)) throw NoSuchPaddingException("Unsupported padding: $padding")
    }

    override fun engineGetBlockSize(): Int = delegate.blockSize

    override fun engineGetOutputSize(inputLen: Int): Int = delegate.getOutputSize(inputLen)

    override fun engineGetIV(): ByteArray? = delegate.iv

    override fun engineGetParameters(): AlgorithmParameters? = delegate.parameters

    override fun engineInit(opmode: Int, key: Key, random: SecureRandom?) {
        delegate.init(opmode, key, random)
    }

    override fun engineInit(
        opmode: Int,
        key: Key,
        params: AlgorithmParameterSpec?,
        random: SecureRandom?,
    ) {
        if ((opmode == Cipher.ENCRYPT_MODE || opmode == Cipher.WRAP_MODE) && params != null) {
            throw InvalidAlgorithmParameterException("Caller-provided IV not permitted")
        }
        delegate.init(opmode, key, params, random)
    }

    override fun engineInit(
        opmode: Int,
        key: Key,
        params: AlgorithmParameters?,
        random: SecureRandom?,
    ) {
        if ((opmode == Cipher.ENCRYPT_MODE || opmode == Cipher.WRAP_MODE) && params != null) {
            throw InvalidAlgorithmParameterException("Caller-provided IV not permitted")
        }
        delegate.init(opmode, key, params, random)
    }

    override fun engineUpdate(input: ByteArray, inputOffset: Int, inputLen: Int): ByteArray =
        delegate.update(input, inputOffset, inputLen)

    override fun engineUpdate(input: ByteBuffer, output: ByteBuffer): Int =
        delegate.update(input, output)

    override fun engineUpdate(input: ByteArray, inputOffset: Int, inputLen: Int, output: ByteArray, outputOffset: Int): Int =
        delegate.update(input, inputOffset, inputLen, output, outputOffset)

    override fun engineDoFinal(input: ByteArray, inputOffset: Int, inputLen: Int): ByteArray =
        delegate.doFinal(input, inputOffset, inputLen)

    override fun engineDoFinal(input: ByteArray, inputOffset: Int, inputLen: Int, output: ByteArray, outputOffset: Int): Int =
        delegate.doFinal(input, inputOffset, inputLen, output, outputOffset)

    override fun engineDoFinal(input: ByteBuffer, output: ByteBuffer): Int =
        delegate.doFinal(input, output)

    override fun engineUpdateAAD(aad: ByteArray, offset: Int, length: Int) {
        delegate.updateAAD(aad, offset, length)
    }

    override fun engineUpdateAAD(src: ByteBuffer) {
        delegate.updateAAD(src)
    }
}
