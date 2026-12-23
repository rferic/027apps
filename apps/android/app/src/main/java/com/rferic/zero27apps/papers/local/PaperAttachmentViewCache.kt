package com.rferic.zero27apps.papers.local

import android.content.Context
import java.io.File
import java.io.IOException

/**
 * Short-lived decrypted copies for external image viewers. Many gallery and
 * photo apps expect a seekable file descriptor with a known length and reopen
 * the content URI more than once, which an in-memory pipe cannot serve. Copies
 * live only in the app's private cache directory with the proper extension and
 * owner-only permissions; the viewer reads them through the non-exported
 * provider with a temporary grant. They are deleted when the session expires
 * or is discarded, and leftovers from a killed process are pruned best-effort.
 * Stored attachments stay AES-256-GCM encrypted in `filesDir`; nothing here
 * changes encryption at rest.
 */
internal object PaperAttachmentViewCache {
    private const val ROOT_DIR = "027apps"
    private const val VIEW_DIR = "papers-view"
    private const val NOMEDIA = ".nomedia"

    /** Orphan copies older than this are removed even if no session tracked them. */
    const val STALE_AGE_MS = 10 * 60 * 1000L

    fun directory(context: Context): File =
        File(File(context.cacheDir, ROOT_DIR), VIEW_DIR)

    /**
     * Writes [bytes] to a fresh owner-only cache file with the extension of
     * [mime]. Returns null when the cache cannot be written so callers can
     * fall back to the in-memory stream.
     */
    fun write(context: Context, mime: String, bytes: ByteArray): File? {
        val dir = directory(context)
        if (!dir.exists() && !dir.mkdirs()) return null
        runCatching {
            val marker = File(dir, NOMEDIA)
            if (!marker.exists()) marker.createNewFile()
        }
        val extension = PaperAttachmentShareNames.extensionFor(mime)
        val file = try {
            File.createTempFile("paper-view-", ".$extension", dir)
        } catch (_: IOException) {
            return null
        }
        return try {
            file.outputStream().use { output -> output.write(bytes) }
            if (file.length() != bytes.size.toLong()) throw IOException("short cache write")
            runCatching {
                file.setReadable(false, false)
                file.setReadable(true, true)
                file.setWritable(false, true)
            }
            file
        } catch (_: IOException) {
            PaperAttachmentViewCache.delete(file)
            null
        }
    }

    /**
     * Removes cache copies older than [maxAgeMs] that are not in [keepPaths];
     * pass `maxAgeMs = 0` to purge every orphan copy on app start.
     */
    fun prune(
        context: Context,
        keepPaths: Set<String> = emptySet(),
        maxAgeMs: Long = STALE_AGE_MS,
        now: Long = System.currentTimeMillis(),
    ) {
        val files = directory(context).listFiles() ?: return
        for (file in files) {
            if (!file.isFile || file.name == NOMEDIA) continue
            if (file.absolutePath in keepPaths) continue
            if (now - file.lastModified() >= maxAgeMs) {
                delete(file)
            }
        }
    }

    fun delete(file: File) {
        runCatching { if (file.exists()) file.delete() }
    }
}
