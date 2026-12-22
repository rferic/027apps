package com.rferic.zero27apps.papers.local

import java.util.UUID

/** Metadata a provider needs before the one-shot stream is consumed. */
data class PaperAttachmentSessionMeta(
    val attachmentId: String,
    val mime: String,
    val displayName: String?,
    val size: Long,
)

/**
 * One-shot in-memory handoff from the authenticated app to its own
 * ContentProvider for PDF viewers and the system share sheet. Bytes are copied
 * on register, read once by the provider and wiped when the pipe finishes;
 * expired sessions are purged.
 */
object PaperPdfSessions {
    const val DEFAULT_TTL_MS = 60_000L

    private data class Session(
        val attachmentId: String,
        val mime: String,
        val displayName: String?,
        val bytes: ByteArray,
        val expiresAt: Long,
    ) {
        val size: Long get() = bytes.size.toLong()
    }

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

    @Synchronized
    fun take(token: String, now: Long = System.currentTimeMillis()): ByteArray? {
        purgeLocked(now)
        return sessions.remove(token)?.bytes
    }

    @Synchronized
    fun discard(token: String) {
        sessions.remove(token)?.bytes?.fill(0)
    }

    @Synchronized
    fun discardAll(tokens: Collection<String>) {
        tokens.forEach { token -> sessions.remove(token)?.bytes?.fill(0) }
    }

    @Synchronized
    fun clear() {
        sessions.values.forEach { it.bytes.fill(0) }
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
                iterator.remove()
            }
        }
    }
}
