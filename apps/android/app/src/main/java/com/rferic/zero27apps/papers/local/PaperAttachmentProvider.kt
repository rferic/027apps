package com.rferic.zero27apps.papers.local

import android.content.ContentProvider
import android.content.ContentValues
import android.database.Cursor
import android.net.Uri
import android.os.ParcelFileDescriptor
import java.io.FileNotFoundException
import java.io.IOException

/**
 * Private, non-exported provider that serves a decrypted PDF stream to the
 * viewer chosen by the user. The app grants a temporary read permission on the
 * exact URI; the provider returns a pipe fed from memory and wipes the session
 * bytes when the copy finishes. No plaintext file is ever created on disk.
 */
class PaperAttachmentProvider : ContentProvider() {
    override fun onCreate(): Boolean = true

    override fun getType(uri: Uri): String? {
        val token = tokenOf(uri) ?: return null
        return if (PaperPdfSessions.peek(token) != null) PaperAttachmentMimes.PDF else null
    }

    override fun openFile(uri: Uri, mode: String): ParcelFileDescriptor {
        if (mode != "r") throw FileNotFoundException("Attachments are read-only")
        val token = tokenOf(uri) ?: throw FileNotFoundException("Unknown attachment")
        val bytes = PaperPdfSessions.take(token) ?: throw FileNotFoundException("Unknown attachment")
        val pipe = try {
            ParcelFileDescriptor.createPipe()
        } catch (error: IOException) {
            bytes.fill(0)
            throw FileNotFoundException(error.message ?: "Could not open stream")
        }
        val readSide = pipe[0]
        val writeSide = pipe[1]
        try {
            Thread(
                {
                    try {
                        ParcelFileDescriptor.AutoCloseOutputStream(writeSide).use { output ->
                            output.write(bytes)
                        }
                    } catch (_: IOException) {
                        runCatching { writeSide.close() }
                    } finally {
                        bytes.fill(0)
                    }
                },
                "paper-pdf-stream",
            ).start()
        } catch (error: Throwable) {
            bytes.fill(0)
            runCatching { readSide.close() }
            runCatching { writeSide.close() }
            throw FileNotFoundException(error.message ?: "Could not start stream")
        }
        return readSide
    }

    override fun query(
        uri: Uri,
        projection: Array<out String>?,
        selection: String?,
        selectionArgs: Array<out String>?,
        sortOrder: String?,
    ): Cursor? = null

    override fun insert(uri: Uri, values: ContentValues?): Uri? {
        throw UnsupportedOperationException("Attachments are read-only")
    }

    override fun delete(uri: Uri, selection: String?, selectionArgs: Array<out String>?): Int {
        throw UnsupportedOperationException("Attachments are read-only")
    }

    override fun update(
        uri: Uri,
        values: ContentValues?,
        selection: String?,
        selectionArgs: Array<out String>?,
    ): Int {
        throw UnsupportedOperationException("Attachments are read-only")
    }

    private fun tokenOf(uri: Uri): String? {
        val authority = context?.let { PaperAttachmentOpener.authority(it) } ?: return null
        if (uri.scheme != "content" || uri.authority != authority) return null
        if (uri.pathSegments.size != 2 || uri.pathSegments[0] != "pdf") return null
        return uri.pathSegments[1].takeIf { it.isNotBlank() }
    }
}
