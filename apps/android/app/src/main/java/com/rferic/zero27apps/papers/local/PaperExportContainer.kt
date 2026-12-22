package com.rferic.zero27apps.papers.local

import java.io.IOException
import java.io.InputStream
import java.io.OutputStream
import java.security.GeneralSecurityException
import java.security.SecureRandom
import javax.crypto.AEADBadTagException
import javax.crypto.Cipher
import javax.crypto.SecretKeyFactory
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.PBEKeySpec
import javax.crypto.spec.SecretKeySpec
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json

/** Minimum length of the user-chosen export passphrase (§2.1.4). */
const val PAPER_EXPORT_MIN_PASSPHRASE_LENGTH = 12

enum class PaperExportImportError {
    PASSPHRASE_TOO_SHORT,
    PASSPHRASE_MISMATCH,
    INVALID_FORMAT,
    UNSUPPORTED_VERSION,
    UNSUPPORTED_KDF,
    WRONG_PASSPHRASE,
    EMPTY_EXPORT,
    IO_FAILED,
}

class PaperExportImportException(
    val error: PaperExportImportError,
    cause: Throwable? = null,
) : Exception(error.name, cause)

/**
 * One attachment in the encrypted export container. It is the same metadata
 * that the local encrypted index stores; nothing here is sent to the server.
 */
@Serializable
data class PaperExportedAttachment(
    val documentId: String,
    val attachmentId: String,
    val kind: PaperAttachmentKind,
    val mime: String,
    val size: Long,
    val createdAt: Long,
    val originalName: String? = null,
    val cycleId: String? = null,
)

internal data class PaperExportItem(
    val metadata: PaperExportedAttachment,
    val bytes: ByteArray,
)

class PaperRestoredAttachment(
    val attachment: PaperAttachment,
    val bytes: ByteArray,
)

data class PaperRestoreResult(
    val restored: Int,
    val skipped: Int,
)

data class PaperImportSummary(
    val restored: Int,
    val unmatched: Int,
    val skipped: Int,
)

internal data class PaperExportReadResult(
    val attachments: List<PaperExportedAttachment>,
    val matched: List<PaperRestoredAttachment>,
)

@Serializable
internal data class PaperExportPayload(
    val version: Int = 1,
    val attachments: List<PaperExportedAttachment> = emptyList(),
)

internal class PaperContainerHeader(
    val iterations: Int,
    val salt: ByteArray,
    val nonce: ByteArray,
    val ciphertextLength: Long,
    val raw: ByteArray,
)

/** Pure passphrase rules shared by the export/import dialogs and container. */
object PaperExportRules {
    fun passphraseIssue(
        passphrase: String,
        confirmation: String? = passphrase,
    ): PaperExportImportError? {
        if (passphrase.length < PAPER_EXPORT_MIN_PASSPHRASE_LENGTH) {
            return PaperExportImportError.PASSPHRASE_TOO_SHORT
        }
        if (confirmation != null && passphrase != confirmation) {
            return PaperExportImportError.PASSPHRASE_MISMATCH
        }
        return null
    }
}

/**
 * Encrypted file container for moving local papers attachments to another
 * phone (§2.1.4). An export is one single file, user-chosen through
 * `ACTION_CREATE_DOCUMENT`, and never passes through the server.
 *
 * ## Format (version 1)
 *
 * All integers are big-endian. The fixed 68-byte header is authenticated as
 * AES-GCM additional authenticated data (AAD):
 *
 * | Offset | Size | Field |
 * |---|---|---|
 * | 0 | 8 | magic ASCII `PAPEREXP` |
 * | 8 | 1 | container version (`1`) |
 * | 9 | 1 | KDF id (`1` = PBKDF2-HMAC-SHA256) |
 * | 10 | 4 | PBKDF2 iterations (uint32, default 210000) |
 * | 14 | 1 | salt length (`32`) |
 * | 15 | 32 | random salt |
 * | 47 | 1 | nonce length (`12`) |
 * | 48 | 12 | random AES-GCM nonce |
 * | 60 | 8 | ciphertext length (uint64, plaintext length + 16-byte tag) |
 *
 * The key is `PBKDF2-HMAC-SHA256(passphrase, salt, iterations, 256 bits)`
 * and the cipher is AES-256-GCM with a 128-bit tag. A fresh random salt and
 * nonce are generated on every export, so two exports of the same files never
 * produce the same bytes.
 *
 * The plaintext payload (never written to disk or cache) is:
 *
 * 1. 4 bytes uint32: UTF-8 JSON metadata length;
 * 2. the JSON `PaperExportPayload` (`version = 1`, ordered attachments with
 *    `documentId`, `attachmentId`, `kind`, `mime`, `size`, `createdAt`,
 *    optional `originalName`);
 * 3. the raw attachment bytes concatenated in the same order.
 *
 * Import first decrypts and authenticates the whole stream (verifying the tag
 * and the exact length) to distinguish a wrong passphrase or damaged file
 * from a format problem, then decrypts a second time to restore only the
 * entries whose `documentId` is visible on this phone. Full format and size
 * validation runs before any bytes reach the local store.
 */
object PaperExportContainer {
    internal const val FORMAT_VERSION = 1
    internal const val MAGIC_SIZE = 8
    internal const val KDF_PBKDF2_SHA256 = 1
    internal const val DEFAULT_ITERATIONS = 210_000
    internal const val SALT_SIZE = 32
    internal const val NONCE_SIZE = 12
    internal const val TAG_BITS = 128
    internal const val TAG_BYTES = TAG_BITS / 8
    internal const val HEADER_SIZE = 68
    internal const val PAYLOAD_VERSION = 1
    private const val MIN_ITERATIONS = 100_000
    private const val MAX_ITERATIONS = 2_000_000
    private const val MAX_METADATA_BYTES = 4 * 1024 * 1024
    private const val CHUNK_SIZE = 64 * 1024
    private const val TRANSFORMATION = "AES/GCM/NoPadding"
    private const val KEY_ALGORITHM = "AES"
    private const val KEY_BITS = 256
    private val MAGIC = "PAPEREXP".toByteArray(Charsets.US_ASCII)
    private val json = Json {
        ignoreUnknownKeys = false
        explicitNulls = false
    }

    fun validatePassphrase(passphrase: String, confirmation: String? = passphrase): PaperExportImportError? =
        PaperExportRules.passphraseIssue(passphrase, confirmation)

    /** True when [prefix] starts with the backup container magic (`PAPEREXP`). */
    internal fun hasBackupMagic(prefix: ByteArray): Boolean =
        prefix.size >= MAGIC_SIZE &&
            prefix.copyOfRange(0, MAGIC_SIZE).contentEquals(MAGIC)

    internal fun writeContainer(
        output: OutputStream,
        passphrase: String,
        items: List<PaperExportItem>,
        random: SecureRandom = SecureRandom(),
    ) {
        validatePassphrase(passphrase, passphrase)?.let { throw PaperExportImportException(it) }
        if (items.isEmpty()) throw PaperExportImportException(PaperExportImportError.EMPTY_EXPORT)
        var payloadBytes = 0L
        for (item in items) {
            validateMetadata(item.metadata)
            if (item.bytes.isEmpty()) throw PaperExportImportException(PaperExportImportError.INVALID_FORMAT)
            if (item.metadata.size != item.bytes.size.toLong()) {
                throw PaperExportImportException(PaperExportImportError.INVALID_FORMAT)
            }
            payloadBytes = checkedAdd(payloadBytes, item.metadata.size)
        }
        val payload = PaperExportPayload(attachments = items.map { it.metadata })
        val metadataBytes = json.encodeToString(PaperExportPayload.serializer(), payload).encodeToByteArray()
        if (metadataBytes.isEmpty() || metadataBytes.size > MAX_METADATA_BYTES) {
            throw PaperExportImportException(PaperExportImportError.INVALID_FORMAT)
        }
        val plaintextLength = checkedAdd(4L + metadataBytes.size, payloadBytes)
        val ciphertextLength = checkedAdd(plaintextLength, TAG_BYTES.toLong())
        val salt = ByteArray(SALT_SIZE).also(random::nextBytes)
        val nonce = ByteArray(NONCE_SIZE).also(random::nextBytes)
        val header = encodeHeader(DEFAULT_ITERATIONS, salt, nonce, ciphertextLength)
        val keyBytes = deriveKey(passphrase, salt, DEFAULT_ITERATIONS)
        try {
            val cipher = Cipher.getInstance(TRANSFORMATION)
            cipher.init(
                Cipher.ENCRYPT_MODE,
                SecretKeySpec(keyBytes, KEY_ALGORITHM),
                GCMParameterSpec(TAG_BITS, nonce),
            )
            cipher.updateAAD(header)
            try {
                output.write(header)
                encryptChunk(cipher, intBytes(metadataBytes.size), output)
                encryptChunk(cipher, metadataBytes, output)
                for (item in items) encryptChunk(cipher, item.bytes, output)
                val tail = cipher.doFinal()
                if (tail.isNotEmpty()) output.write(tail)
                output.flush()
            } catch (error: IOException) {
                throw PaperExportImportException(PaperExportImportError.IO_FAILED, error)
            } catch (error: GeneralSecurityException) {
                throw PaperExportImportException(PaperExportImportError.IO_FAILED, error)
            }
        } finally {
            keyBytes.fill(0)
        }
    }

    /**
     * Verifies and decrypts [openInput] (called twice for the same file: once
     * for authentication, once to read the matching payload bytes). The
     * caller must wipe the returned matched byte arrays after restoring them.
     */
    internal fun readMatched(
        openInput: () -> InputStream?,
        passphrase: String,
        visibleDocumentIds: Set<String>,
    ): PaperExportReadResult {
        validatePassphrase(passphrase, null)?.let { throw PaperExportImportException(it) }
        val header: PaperContainerHeader
        val metadata: List<PaperExportedAttachment>
        val derivedKey = try {
            val stream = openSource(openInput)
            stream.use { input ->
                header = readHeader(input)
                val key = deriveKey(passphrase, header.salt, header.iterations)
                try {
                    metadata = verifyAndReadMetadata(input, header, key)
                    key
                } catch (error: Exception) {
                    key.fill(0)
                    throw error
                }
            }
        } catch (error: PaperExportImportException) {
            throw error
        } catch (error: IOException) {
            throw PaperExportImportException(PaperExportImportError.IO_FAILED, error)
        }
        val matchedIndices = metadata.indices.filter { metadata[it].documentId in visibleDocumentIds }
        val matched = mutableListOf<PaperRestoredAttachment>()
        try {
            if (matchedIndices.isNotEmpty()) {
                val second = openSource(openInput)
                second.use { input ->
                    val secondHeader = readHeader(input)
                    if (!secondHeader.raw.contentEquals(header.raw)) {
                        throw PaperExportImportException(PaperExportImportError.INVALID_FORMAT)
                    }
                    extractMatched(input, header, derivedKey, metadata, matchedIndices.toSet(), matched)
                }
            }
            return PaperExportReadResult(metadata, matched)
        } catch (error: PaperExportImportException) {
            matched.forEach { it.bytes.fill(0) }
            throw error
        } catch (error: IOException) {
            matched.forEach { it.bytes.fill(0) }
            throw PaperExportImportException(PaperExportImportError.IO_FAILED, error)
        } finally {
            derivedKey.fill(0)
        }
    }

    internal fun parseHeaderForTest(bytes: ByteArray): PaperContainerHeader {
        if (bytes.size < HEADER_SIZE) throw PaperExportImportException(PaperExportImportError.INVALID_FORMAT)
        return parseHeader(bytes.copyOfRange(0, HEADER_SIZE))
    }

    private fun verifyAndReadMetadata(
        input: InputStream,
        header: PaperContainerHeader,
        keyBytes: ByteArray,
    ): List<PaperExportedAttachment> {
        val plaintextLength = header.ciphertextLength - TAG_BYTES
        if (plaintextLength < 4) throw PaperExportImportException(PaperExportImportError.INVALID_FORMAT)
        val plain = openDecrypting(input, header, keyBytes)
        val lengthBytes = readFully(plain, 4)
        val metadataLength = getIntBE(lengthBytes, 0)
        if (metadataLength <= 0 || metadataLength > MAX_METADATA_BYTES ||
            metadataLength.toLong() > plaintextLength - 4
        ) {
            throw PaperExportImportException(PaperExportImportError.INVALID_FORMAT)
        }
        val metadataBytes = readFully(plain, metadataLength)
        val payload = try {
            json.decodeFromString(PaperExportPayload.serializer(), metadataBytes.decodeToString())
        } catch (error: Exception) {
            throw PaperExportImportException(PaperExportImportError.INVALID_FORMAT, error)
        }
        if (payload.version != PAYLOAD_VERSION) {
            throw PaperExportImportException(PaperExportImportError.UNSUPPORTED_VERSION)
        }
        var attachmentBytes = 0L
        for (attachment in payload.attachments) {
            validateMetadata(attachment)
            attachmentBytes = checkedAdd(attachmentBytes, attachment.size)
        }
        val expectedAttachmentBytes = plaintextLength - 4L - metadataLength
        if (attachmentBytes != expectedAttachmentBytes) {
            throw PaperExportImportException(PaperExportImportError.INVALID_FORMAT)
        }
        // Drain the rest so GCM checks the tag and the ciphertext has no extra bytes.
        drain(plain)
        return payload.attachments
    }

    private fun extractMatched(
        input: InputStream,
        header: PaperContainerHeader,
        keyBytes: ByteArray,
        metadata: List<PaperExportedAttachment>,
        matchedIndices: Set<Int>,
        result: MutableList<PaperRestoredAttachment>,
    ) {
        val plain = openDecrypting(input, header, keyBytes)
        val lengthBytes = readFully(plain, 4)
        val metadataLength = getIntBE(lengthBytes, 0)
        if (metadataLength <= 0 || metadataLength > MAX_METADATA_BYTES) {
            throw PaperExportImportException(PaperExportImportError.INVALID_FORMAT)
        }
        skipFully(plain, metadataLength.toLong())
        val discard = ByteArray(CHUNK_SIZE)
        metadata.forEachIndexed { index, attachment ->
            if (index in matchedIndices) {
                val size = attachment.size
                if (size > Int.MAX_VALUE) throw PaperExportImportException(PaperExportImportError.INVALID_FORMAT)
                val bytes = readFully(plain, size.toInt())
                result += PaperRestoredAttachment(attachment.toAttachment(), bytes)
            } else {
                skipFully(plain, attachment.size)
            }
        }
        val extra = plain.read(discard, 0, 1)
        if (extra != -1) throw PaperExportImportException(PaperExportImportError.INVALID_FORMAT)
    }

    private fun openDecrypting(
        input: InputStream,
        header: PaperContainerHeader,
        keyBytes: ByteArray,
    ): InputStream {
        val cipher = try {
            Cipher.getInstance(TRANSFORMATION).apply {
                init(
                    Cipher.DECRYPT_MODE,
                    SecretKeySpec(keyBytes, KEY_ALGORITHM),
                    GCMParameterSpec(TAG_BITS, header.nonce),
                )
                updateAAD(header.raw)
            }
        } catch (error: GeneralSecurityException) {
            throw PaperExportImportException(PaperExportImportError.INVALID_FORMAT, error)
        }
        return DecryptingStream(input, cipher, header.ciphertextLength)
    }

    private class DecryptingStream(
        private val source: InputStream,
        private val cipher: Cipher,
        expectedCiphertextLength: Long,
    ) : InputStream() {
        private val cipherInput = ByteArray(CHUNK_SIZE)
        private val plainOutput = ByteArray(CHUNK_SIZE)
        private var plainStart = 0
        private var plainEnd = 0
        private var remaining = expectedCiphertextLength
        private var verified = false

        override fun read(): Int {
            val one = plainOutput
            val count = read(one, 0, 1)
            return if (count < 0) -1 else one[0].toInt() and 0xFF
        }

        override fun read(buffer: ByteArray, offset: Int, length: Int): Int {
            if (length == 0) return 0
            if (plainStart >= plainEnd && !fill()) return -1
            val count = minOf(length, plainEnd - plainStart)
            plainOutput.copyInto(buffer, destinationOffset = offset, startIndex = plainStart, endIndex = plainStart + count)
            plainStart += count
            return count
        }

        private fun fill(): Boolean {
            if (verified) return false
            while (plainStart >= plainEnd) {
                if (remaining == 0L) {
                    val tail = try {
                        cipher.doFinal()
                    } catch (error: AEADBadTagException) {
                        throw PaperExportImportException(PaperExportImportError.WRONG_PASSPHRASE, error)
                    } catch (error: GeneralSecurityException) {
                        throw PaperExportImportException(PaperExportImportError.INVALID_FORMAT, error)
                    }
                    val trailing = try {
                        source.read()
                    } catch (error: IOException) {
                        throw PaperExportImportException(PaperExportImportError.IO_FAILED, error)
                    }
                    if (trailing != -1) {
                        throw PaperExportImportException(PaperExportImportError.INVALID_FORMAT)
                    }
                    verified = true
                    if (tail.isEmpty()) return false
                    if (tail.size > plainOutput.size) {
                        throw PaperExportImportException(PaperExportImportError.INVALID_FORMAT)
                    }
                    tail.copyInto(plainOutput, 0)
                    plainStart = 0
                    plainEnd = tail.size
                    return true
                }
                val toRead = minOf(CHUNK_SIZE.toLong(), remaining).toInt()
                val read = try {
                    source.read(cipherInput, 0, toRead)
                } catch (error: IOException) {
                    throw PaperExportImportException(PaperExportImportError.IO_FAILED, error)
                }
                if (read <= 0) throw PaperExportImportException(PaperExportImportError.INVALID_FORMAT)
                remaining -= read
                val plain = try {
                    cipher.update(cipherInput, 0, read)
                } catch (error: GeneralSecurityException) {
                    throw PaperExportImportException(PaperExportImportError.WRONG_PASSPHRASE, error)
                }
                if (plain != null && plain.isNotEmpty()) {
                    if (plain.size > plainOutput.size) {
                        throw PaperExportImportException(PaperExportImportError.INVALID_FORMAT)
                    }
                    plain.copyInto(plainOutput, 0)
                    plainStart = 0
                    plainEnd = plain.size
                    return true
                }
            }
            return true
        }

        override fun close() {
            source.close()
        }
    }

    private fun readHeader(input: InputStream): PaperContainerHeader {
        val bytes = readFully(input, HEADER_SIZE)
        return parseHeader(bytes)
    }

    private fun parseHeader(header: ByteArray): PaperContainerHeader {
        if (header.size != HEADER_SIZE) {
            throw PaperExportImportException(PaperExportImportError.INVALID_FORMAT)
        }
        if (!header.copyOfRange(0, MAGIC.size).contentEquals(MAGIC)) {
            throw PaperExportImportException(PaperExportImportError.INVALID_FORMAT)
        }
        if (header[8].toInt() != FORMAT_VERSION) {
            throw PaperExportImportException(PaperExportImportError.UNSUPPORTED_VERSION)
        }
        if (header[9].toInt() != KDF_PBKDF2_SHA256) {
            throw PaperExportImportException(PaperExportImportError.UNSUPPORTED_KDF)
        }
        val iterations = getIntBE(header, 10)
        if (iterations !in MIN_ITERATIONS..MAX_ITERATIONS) {
            throw PaperExportImportException(PaperExportImportError.INVALID_FORMAT)
        }
        val saltLength = header[14].toInt() and 0xFF
        if (saltLength != SALT_SIZE) {
            throw PaperExportImportException(PaperExportImportError.INVALID_FORMAT)
        }
        val salt = header.copyOfRange(15, 15 + SALT_SIZE)
        val nonceLength = header[47].toInt() and 0xFF
        if (nonceLength != NONCE_SIZE) {
            throw PaperExportImportException(PaperExportImportError.INVALID_FORMAT)
        }
        val nonce = header.copyOfRange(48, 48 + NONCE_SIZE)
        val ciphertextLength = getLongBE(header, 60)
        if (ciphertextLength < TAG_BYTES) {
            throw PaperExportImportException(PaperExportImportError.INVALID_FORMAT)
        }
        return PaperContainerHeader(iterations, salt, nonce, ciphertextLength, header.copyOf())
    }

    private fun encodeHeader(
        iterations: Int,
        salt: ByteArray,
        nonce: ByteArray,
        ciphertextLength: Long,
    ): ByteArray {
        val header = ByteArray(HEADER_SIZE)
        MAGIC.copyInto(header, 0)
        header[8] = FORMAT_VERSION.toByte()
        header[9] = KDF_PBKDF2_SHA256.toByte()
        putIntBE(header, 10, iterations)
        header[14] = salt.size.toByte()
        salt.copyInto(header, 15)
        header[47] = nonce.size.toByte()
        nonce.copyInto(header, 48)
        putLongBE(header, 60, ciphertextLength)
        return header
    }

    private fun validateMetadata(metadata: PaperExportedAttachment) {
        try {
            PaperAttachmentPaths.requireDocumentId(metadata.documentId)
            PaperAttachmentPaths.requireAttachmentId(metadata.attachmentId)
            metadata.cycleId?.let { PaperAttachmentPaths.requireCycleId(it) }
        } catch (error: PaperAttachmentException) {
            throw PaperExportImportException(PaperExportImportError.INVALID_FORMAT, error)
        }
        val mime = PaperAttachmentMimes.normalize(metadata.mime)
        if (mime == null || mime != metadata.mime || !PaperAttachmentMimes.isAccepted(mime)) {
            throw PaperExportImportException(PaperExportImportError.INVALID_FORMAT)
        }
        if (metadata.kind != PaperAttachmentMimes.kindOf(mime)) {
            throw PaperExportImportException(PaperExportImportError.INVALID_FORMAT)
        }
        if (metadata.size <= 0 || metadata.size > PAPER_MAX_ATTACHMENT_BYTES) {
            throw PaperExportImportException(PaperExportImportError.INVALID_FORMAT)
        }
        if (metadata.createdAt < 0) throw PaperExportImportException(PaperExportImportError.INVALID_FORMAT)
        val originalName = metadata.originalName
        if (originalName != null && originalName.length > PAPER_MAX_ORIGINAL_NAME_LENGTH) {
            throw PaperExportImportException(PaperExportImportError.INVALID_FORMAT)
        }
    }

    private fun PaperExportedAttachment.toAttachment(): PaperAttachment = PaperAttachment(
        documentId = documentId,
        attachmentId = attachmentId,
        kind = kind,
        mime = mime,
        size = size,
        createdAt = createdAt,
        originalName = originalName,
        cycleId = cycleId,
    )

    private fun encryptChunk(cipher: Cipher, bytes: ByteArray, output: OutputStream) {
        var offset = 0
        while (offset < bytes.size) {
            val length = minOf(CHUNK_SIZE, bytes.size - offset)
            val encrypted = cipher.update(bytes, offset, length)
            if (encrypted != null && encrypted.isNotEmpty()) output.write(encrypted)
            offset += length
        }
    }

    private fun deriveKey(passphrase: String, salt: ByteArray, iterations: Int): ByteArray {
        val chars = passphrase.toCharArray()
        val spec = PBEKeySpec(chars, salt, iterations, KEY_BITS)
        try {
            val factory = SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256")
            return factory.generateSecret(spec).encoded
        } catch (error: Exception) {
            throw PaperExportImportException(PaperExportImportError.IO_FAILED, error)
        } finally {
            spec.clearPassword()
            chars.fill('\u0000')
        }
    }

    private fun openSource(openInput: () -> InputStream?): InputStream {
        val stream = try {
            openInput()
        } catch (error: IOException) {
            throw PaperExportImportException(PaperExportImportError.IO_FAILED, error)
        } catch (error: SecurityException) {
            throw PaperExportImportException(PaperExportImportError.IO_FAILED, error)
        }
        return stream ?: throw PaperExportImportException(PaperExportImportError.IO_FAILED)
    }

    private fun readFully(input: InputStream, size: Int): ByteArray {
        val bytes = ByteArray(size)
        readFully(input, bytes, size.toLong())
        return bytes
    }

    private fun readFully(input: InputStream, buffer: ByteArray, count: Long) {
        var offset = 0
        var remaining = count
        while (remaining > 0) {
            val length = minOf(remaining, (buffer.size - offset).toLong()).toInt()
            val read = try {
                input.read(buffer, offset, length)
            } catch (error: IOException) {
                throw PaperExportImportException(PaperExportImportError.IO_FAILED, error)
            }
            if (read <= 0) throw PaperExportImportException(PaperExportImportError.INVALID_FORMAT)
            offset += read
            remaining -= read
        }
    }

    private fun skipFully(input: InputStream, count: Long) {
        val discard = ByteArray(CHUNK_SIZE)
        var remaining = count
        while (remaining > 0) {
            val length = minOf(remaining, discard.size.toLong()).toInt()
            val read = try {
                input.read(discard, 0, length)
            } catch (error: IOException) {
                throw PaperExportImportException(PaperExportImportError.IO_FAILED, error)
            }
            if (read <= 0) throw PaperExportImportException(PaperExportImportError.INVALID_FORMAT)
            remaining -= read
        }
    }

    private fun drain(input: InputStream) {
        val discard = ByteArray(CHUNK_SIZE)
        while (true) {
            val read = try {
                input.read(discard)
            } catch (error: IOException) {
                throw PaperExportImportException(PaperExportImportError.IO_FAILED, error)
            }
            if (read < 0) return
            if (read == 0) continue
        }
    }

    private fun intBytes(value: Int): ByteArray = ByteArray(4).also { putIntBE(it, 0, value) }

    private fun putIntBE(target: ByteArray, offset: Int, value: Int) {
        target[offset] = (value ushr 24).toByte()
        target[offset + 1] = (value ushr 16).toByte()
        target[offset + 2] = (value ushr 8).toByte()
        target[offset + 3] = value.toByte()
    }

    private fun putLongBE(target: ByteArray, offset: Int, value: Long) {
        for (index in 0 until 8) {
            target[offset + index] = (value ushr (56 - index * 8)).toByte()
        }
    }

    private fun getIntBE(source: ByteArray, offset: Int): Int =
        ((source[offset].toInt() and 0xFF) shl 24) or
            ((source[offset + 1].toInt() and 0xFF) shl 16) or
            ((source[offset + 2].toInt() and 0xFF) shl 8) or
            (source[offset + 3].toInt() and 0xFF)

    private fun getLongBE(source: ByteArray, offset: Int): Long {
        var result = 0L
        for (index in 0 until 8) {
            result = (result shl 8) or (source[offset + index].toLong() and 0xFF)
        }
        return result
    }

    private fun checkedAdd(left: Long, right: Long): Long {
        if (right < 0 || left > Long.MAX_VALUE - right) {
            throw PaperExportImportException(PaperExportImportError.INVALID_FORMAT)
        }
        return left + right
    }
}
