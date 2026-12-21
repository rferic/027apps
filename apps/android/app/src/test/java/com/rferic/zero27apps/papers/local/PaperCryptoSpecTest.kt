package com.rferic.zero27apps.papers.local

import android.app.Application
import android.security.keystore.KeyProperties
import androidx.biometric.BiometricManager
import androidx.biometric.BiometricPrompt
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
    fun `key alias is separate from the session key`() {
        assertEquals("027apps_papers_files", KeystorePaperAttachmentCrypto.DEFAULT_KEY_ALIAS)
        assertTrue(
            KeystorePaperAttachmentCrypto.DEFAULT_KEY_ALIAS != "027apps_session",
        )
        assertEquals("AES/GCM/NoPadding", KeystorePaperAttachmentCrypto.TRANSFORMATION)
    }
}
