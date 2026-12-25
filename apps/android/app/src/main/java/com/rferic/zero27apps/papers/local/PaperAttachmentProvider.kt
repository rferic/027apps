package com.rferic.zero27apps.papers.local

import android.content.ContentProvider
import android.content.ContentValues
import android.content.res.AssetFileDescriptor
import android.database.Cursor
import android.database.MatrixCursor
import android.net.Uri
import android.os.ParcelFileDescriptor
import android.provider.OpenableColumns
import java.io.FileNotFoundException
import java.io.IOException

/**
 * Private, non-exported provider that serves a decrypted attachment stream to
 * the viewer or share target chosen by the user. The app grants a temporary
 * read permission on the exact URI; PDFs and shares are returned through a
 * pipe fed from memory and the session bytes are wiped when the copy finishes,
 * with no plaintext file created on disk.
 *
 * Photo attachments opened in an external viewer are the exception: gallery
 * and photo apps need a seekable descriptor with a known length and may open
 * the URI more than once, so they are served from a short-lived, owner-only
 * copy in the app's private cache (`PaperAttachmentViewCache`) that is deleted
 * when the session expires or is discarded.
 */
class PaperAttachmentProvider : ContentProvider() {
    private companion object {
        /** Fits in any fresh Linux pipe (PIPE_BUF is 4096 bytes). */
        const val SYNC_PIPE_LIMIT = 4096
        val ACCESS_PATHS = setOf("pdf", "view", "share")
    }

    override fun onCreate(): Boolean = true

    override fun getType(uri: Uri): String? {
        val token = tokenOf(uri) ?: return null
        return PaperPdfSessions.metadata(token)?.mime
    }

    override fun openFile(uri: Uri, mode: String): ParcelFileDescriptor {
        if (mode != "r") throw FileNotFoundException("Attachments are read-only")
        val token = tokenOf(uri) ?: throw FileNotFoundException("Unknown attachment")
        val backingFile = PaperPdfSessions.fileSessionFile(token)
        if (backingFile != null) {
            return openBackingFile(backingFile)
        }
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
            if (bytes.size <= SYNC_PIPE_LIMIT) {
                // A fresh pipe has at least PIPE_BUF (4096) bytes of room, so
                // writing and closing the write end here cannot block. The
                // reader then finds every byte as soon as it gets the
                // descriptor, and the session bytes are wiped right away.
                ParcelFileDescriptor.AutoCloseOutputStream(writeSide).use { output ->
                    output.write(bytes)
                }
                bytes.fill(0)
            } else {
                startStreamingThread(bytes, writeSide)
            }
        } catch (error: Throwable) {
            bytes.fill(0)
            runCatching { readSide.close() }
            runCatching { writeSide.close() }
            throw FileNotFoundException(error.message ?: "Could not start stream")
        }
        return readSide
    }

    /**
     * Gallery apps often ask for an AssetFileDescriptor to read the length
     * before decoding; a real file lets us report the exact size instead of
     * the unknown length a pipe forces.
     */
    override fun openAssetFile(uri: Uri, mode: String): AssetFileDescriptor? {
        if (mode != "r") throw FileNotFoundException("Attachments are read-only")
        val token = tokenOf(uri) ?: throw FileNotFoundException("Unknown attachment")
        val backingFile = PaperPdfSessions.fileSessionFile(token)
            ?: return super.openAssetFile(uri, mode)
        val descriptor = openBackingFile(backingFile)
        return AssetFileDescriptor(descriptor, 0L, backingFile.length())
    }

    private fun openBackingFile(file: java.io.File): ParcelFileDescriptor {
        if (!file.isFile) throw FileNotFoundException("Unknown attachment")
        return try {
            ParcelFileDescriptor.open(file, ParcelFileDescriptor.MODE_READ_ONLY)
        } catch (error: FileNotFoundException) {
            throw error
        } catch (error: Exception) {
            throw FileNotFoundException(error.message ?: "Could not open attachment")
        }
    }

    private fun startStreamingThread(bytes: ByteArray, writeSide: ParcelFileDescriptor) {
        Thread(
            {
                try {
                    ParcelFileDescriptor.AutoCloseOutputStream(writeSide).use { output ->
                        output.write(bytes)
                        output.flush()
                    }
                } catch (_: IOException) {
                    runCatching { writeSide.close() }
                } finally {
                    // Only after the whole payload was written and the write
                    // end closed does the reader see EOF; the session bytes
                    // are wiped at that point.
                    bytes.fill(0)
                }
            },
            "paper-pdf-stream",
        ).apply { isDaemon = true }.start()
    }

    override fun query(
        uri: Uri,
        projection: Array<out String>?,
        selection: String?,
        selectionArgs: Array<out String>?,
        sortOrder: String?,
    ): Cursor? {
        val token = tokenOf(uri) ?: return null
        val meta = PaperPdfSessions.metadata(token) ?: return null
        val columns = projection?.takeIf { it.isNotEmpty() }
            ?: arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE)
        val cursor = MatrixCursor(columns)
        cursor.addRow(
            columns.map { column ->
                when (column) {
                    OpenableColumns.DISPLAY_NAME ->
                        meta.displayName ?: PaperAttachmentShareNames.defaultDisplayName(meta.mime)
                    OpenableColumns.SIZE -> meta.size
                    else -> null
                }
            },
        )
        return cursor
    }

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
        if (uri.pathSegments.size != 2 || uri.pathSegments[0] !in ACCESS_PATHS) return null
        return uri.pathSegments[1].takeIf { it.isNotBlank() }
    }
}
