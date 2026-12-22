package com.rferic.zero27apps.papers.local

import java.security.SecureRandom
import javax.crypto.Cipher
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/**
 * AES-256-GCM envelope for one local blob: `version || iv(12) || ciphertext+tag`.
 * The version is authenticated as AAD so a downgraded header cannot be accepted.
 */
internal object PaperEncryptedBlob {
    private const val VERSION: Byte = 1
    internal const val IV_SIZE = 12
    internal const val TAG_BITS = 128
    private const val TRANSFORMATION = "AES/GCM/NoPadding"
    internal const val MIN_BLOB_SIZE = 1 + IV_SIZE + TAG_BITS / 8

    fun seal(key: SecretKey, plain: ByteArray, random: SecureRandom = SecureRandom()): ByteArray {
        val iv = ByteArray(IV_SIZE).also(random::nextBytes)
        val cipher = Cipher.getInstance(TRANSFORMATION)
        cipher.init(Cipher.ENCRYPT_MODE, key, GCMParameterSpec(TAG_BITS, iv))
        cipher.updateAAD(byteArrayOf(VERSION))
        val ciphertext = cipher.doFinal(plain)
        return ByteArray(1 + IV_SIZE + ciphertext.size).also { out ->
            out[0] = VERSION
            iv.copyInto(out, 1)
            ciphertext.copyInto(out, 1 + IV_SIZE)
        }
    }

    fun open(key: SecretKey, blob: ByteArray): ByteArray {
        if (blob.size < MIN_BLOB_SIZE || blob[0] != VERSION) {
            throw IllegalArgumentException("invalid encrypted blob")
        }
        val iv = blob.copyOfRange(1, 1 + IV_SIZE)
        val cipher = Cipher.getInstance(TRANSFORMATION)
        cipher.init(Cipher.DECRYPT_MODE, key, GCMParameterSpec(TAG_BITS, iv))
        cipher.updateAAD(byteArrayOf(VERSION))
        return cipher.doFinal(blob, 1 + IV_SIZE, blob.size - 1 - IV_SIZE)
    }
}
