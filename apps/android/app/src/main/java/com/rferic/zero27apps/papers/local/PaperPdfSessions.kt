package com.rferic.zero27apps.papers.local

import java.io.File
import java.util.UUID

/** Metadata a provider needs before the one-shot stream is consumed. */
data class PaperAttachmentSessionMeta(
    val attachmentId: String,
    val mime: String,
    val displayName: String?,
    val size: Long,
)

/**
 * Short-lived handoff from the authenticated app to its own ContentProvider for
 * PDF viewers, external image viewers and the system share sheet.
 *
 * Memory sessions (PDFs and shares) copy the bytes on register, are read once
 * by the provider and are wiped when the pipe finishes. File-backed sessions
 * (external image view) point to a seekable cache copy so gallery apps can
 * query its length, seek and reopen the URI while the session lives; the cache
 * file is deleted when the session expires or is discarded. Expired sessions
 * are purged on every access.
 */
object PaperPdfSessions {
    const val DEFAULT_TTL_MS = 60_000L

    /** Image viewers may reopen the URI a few times; keep the file copy available briefly. */
    const val VIEW_FILE_TTL_MS = 2 * 60 * 1000L

    private data class Session(
        val attachmentId: String,
        val mime: String,
        val displayName: String?,
        val bytes: ByteArray,
        val size: Long,
        val file: File?,
        val expiresAt: Long,
    )

    private val sessions = HashMap<String, Session>()

    @Synchronized
    fun register(
        attachmentId: String,
        bytes: ByteArray,
        now: Long = System.currentTimeMillis(),
        ttlMs: Long = DEFAULT_TTL_MS,
    ): String = registerAttachment(
        attachmentId = attachmentId,
        bytes = bytes,
        mime = PaperAttachmentMimes.PDF,
        displayName = null,
        now = now,
        ttlMs = ttlMs,
    )

    @Synchronized
    fun registerAttachment(
        attachmentId: String,
        bytes: ByteArray,
        mime: String,
        displayName: String?,
        now: Long = System.currentTimeMillis(),
        ttlMs: Long = DEFAULT_TTL_MS,
    ): String {
        purgeLocked(now)
        val token = UUID.randomUUID().toString()
        sessions[token] = Session(
            attachmentId = attachmentId,
            mime = mime,
            displayName = displayName,
            bytes = bytes.copyOf(),
            size = bytes.size.toLong(),
            file = null,
            expiresAt = now + ttlMs,
        )
        return token
    }

    /**
     * Registers a view session backed by an already decrypted cache [file].
     * The provider serves a seekable descriptor on that file and may open it
     * more than once while the session is alive; the file is wiped from cache
     * when the session expires, is discarded or is cleared.
     */
    @Synchronized
    fun registerFileAttachment(
        attachmentId: String,
        file: File,
        mime: String,
        displayName: String?,
        size: Long,
        now: Long = System.currentTimeMillis(),
        ttlMs: Long = VIEW_FILE_TTL_MS,
    ): String {
        purgeLocked(now)
        val token = UUID.randomUUID().toString()
        sessions[token] = Session(
            attachmentId = attachmentId,
            mime = mime,
            displayName = displayName,
            bytes = ByteArray(0),
            size = size,
            file = file,
            expiresAt = now + ttlMs,
        )
        return token
    }

    @Synchronized
    fun peek(token: String, now: Long = System.currentTimeMillis()): String? {
        purgeLocked(now)
        return sessions[token]?.attachmentId
    }

    @Synchronized
    fun metadata(token: String, now: Long = System.currentTimeMillis()): PaperAttachmentSessionMeta? {
        purgeLocked(now)
        val session = sessions[token] ?: return null
        return PaperAttachmentSessionMeta(
            attachmentId = session.attachmentId,
            mime = session.mime,
            displayName = session.displayName,
            size = session.size,
        )
    }

    /**
     * Backing file for a file-backed view session, or null when the token is
     * unknown or belongs to a one-shot memory session.
     */
    @Synchronized
    fun fileSessionFile(token: String, now: Long = System.currentTimeMillis()): File? {
        purgeLocked(now)
        return sessions[token]?.file
    }

    /** Paths of the cache files referenced by live sessions, purging expired ones. */
    @Synchronized
    fun activeFilePaths(now: Long = System.currentTimeMillis()): Set<String> {
        purgeLocked(now)
        return sessions.values.mapNotNull { it.file?.absolutePath }.toSet()
    }

    @Synchronized
    fun take(token: String, now: Long = System.currentTimeMillis()): ByteArray? {
        purgeLocked(now)
        val session = sessions.remove(token) ?: return null
        val file = session.file
        if (file != null) {
            // File-backed sessions are served directly, never drained into a pipe.
            PaperAttachmentViewCache.delete(file)
            return null
        }
        return session.bytes
    }

    @Synchronized
    fun discard(token: String) {
        val session = sessions.remove(token) ?: return
        session.bytes.fill(0)
        session.file?.let(PaperAttachmentViewCache::delete)
    }

    @Synchronized
    fun discardAll(tokens: Collection<String>) {
        tokens.forEach { token ->
            val session = sessions.remove(token) ?: return@forEach
            session.bytes.fill(0)
            session.file?.let(PaperAttachmentViewCache::delete)
        }
    }

    @Synchronized
    fun clear() {
        sessions.values.forEach { session ->
            session.bytes.fill(0)
            session.file?.let(PaperAttachmentViewCache::delete)
        }
        sessions.clear()
    }

    @Synchronized
    fun activeCount(now: Long = System.currentTimeMillis()): Int {
        purgeLocked(now)
        return sessions.size
    }

    private fun purgeLocked(now: Long) {
        val iterator = sessions.entries.iterator()
        while (iterator.hasNext()) {
            val entry = iterator.next()
            if (entry.value.expiresAt <= now) {
                entry.value.bytes.fill(0)
                entry.value.file?.let(PaperAttachmentViewCache::delete)
                iterator.remove()
            }
        }
    }
}
