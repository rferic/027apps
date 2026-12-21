package com.rferic.zero27apps.papers.local

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.provider.OpenableColumns
import java.io.ByteArrayOutputStream
import java.io.InputStream
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

class PaperPickedAttachment(
    val mime: String,
    val bytes: ByteArray,
    val originalName: String?,
) {
    fun toInput(qrType: Boolean = false): PaperAttachmentInput =
        PaperAttachmentInput(mime, bytes, originalName, qrType)
}

/**
 * "Elegir archivo": system document picker (`ACTION_OPEN_DOCUMENT`) with no
 * storage permission. The provider grants a one-off read of the chosen URI;
 * bytes are read into memory with the 20 MB cap and never copied to disk in
 * clear before [PaperAttachmentStore] encrypts them into `filesDir`.
 */
object PaperFilePicker {
    val MIME_TYPES: Array<String> = arrayOf("image/*", "application/pdf")

    fun openDocumentIntent(): Intent =
        Intent(Intent.ACTION_OPEN_DOCUMENT)
            .addCategory(Intent.CATEGORY_OPENABLE)
            .setType("*/*")
            .putExtra(Intent.EXTRA_MIME_TYPES, MIME_TYPES)
            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)

    suspend fun readSelection(context: Context, uri: Uri): PaperPickedAttachment =
        withContext(Dispatchers.IO) {
            val resolver = context.contentResolver
            var displayName: String? = null
            var declaredSize: Long? = null
            runCatching {
                resolver.query(
                    uri,
                    arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE),
                    null,
                    null,
                    null,
                )?.use { cursor ->
                    if (cursor.moveToFirst()) {
                        val nameIndex = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                        if (nameIndex >= 0 && !cursor.isNull(nameIndex)) {
                            displayName = cursor.getString(nameIndex)
                        }
                        val sizeIndex = cursor.getColumnIndex(OpenableColumns.SIZE)
                        if (sizeIndex >= 0 && !cursor.isNull(sizeIndex)) {
                            declaredSize = cursor.getLong(sizeIndex)
                        }
                    }
                }
            }
            if (declaredSize?.let { it > PAPER_MAX_ATTACHMENT_BYTES } == true) {
                throw PaperAttachmentException(PaperAttachmentError.FILE_TOO_LARGE)
            }
            val bytes = try {
                resolver.openInputStream(uri)?.use { readWithLimit(it) }
                    ?: throw PaperAttachmentException(PaperAttachmentError.READ_FAILED)
            } catch (error: PaperAttachmentException) {
                throw error
            } catch (error: Exception) {
                throw PaperAttachmentException(PaperAttachmentError.READ_FAILED, error)
            }
            if (bytes.isEmpty()) throw PaperAttachmentException(PaperAttachmentError.EMPTY_FILE)
            if (bytes.size.toLong() > PAPER_MAX_ATTACHMENT_BYTES) {
                throw PaperAttachmentException(PaperAttachmentError.FILE_TOO_LARGE)
            }
            val mime = PaperMimeSniffer.canonicalMime(bytes)
                ?: throw PaperAttachmentException(PaperAttachmentError.UNSUPPORTED_TYPE)
            PaperPickedAttachment(mime, bytes, displayName)
        }

    internal fun readWithLimit(
        input: InputStream,
        limit: Long = PAPER_MAX_ATTACHMENT_BYTES,
    ): ByteArray {
        val output = ByteArrayOutputStream()
        val buffer = ByteArray(8192)
        var total = 0L
        while (true) {
            val read = input.read(buffer)
            if (read < 0) break
            total += read
            if (total > limit) {
                throw PaperAttachmentException(PaperAttachmentError.FILE_TOO_LARGE)
            }
            output.write(buffer, 0, read)
        }
        return output.toByteArray()
    }
}
