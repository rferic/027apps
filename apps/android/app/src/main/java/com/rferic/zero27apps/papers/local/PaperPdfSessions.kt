package com.rferic.zero27apps.papers.local

import java.util.UUID

/**
 * One-shot in-memory handoff from the authenticated app to its own
 * ContentProvider for a PDF viewer. Bytes are copied on register, read once by
 * the provider and wiped when the pipe finishes; expired sessions are purged.
 */
object PaperPdfSessions {
    const val DEFAULT_TTL_MS = 60_000L

    private data class Session(
        val attachmentId: String,
        val bytes: ByteArray,
        val expiresAt: Long,
    )

    private val sessions = HashMap<String, Session>()

    @Synchronized
    fun register(
        attachmentId: String,
        bytes: ByteArray,
        now: Long = System.currentTimeMillis(),
        ttlMs: Long = DEFAULT_TTL_MS,
    ): String {
        purgeLocked(now)
        val token = UUID.randomUUID().toString()
        sessions[token] = Session(attachmentId, bytes.copyOf(), now + ttlMs)
        return token
    }

    @Synchronized
    fun peek(token: String, now: Long = System.currentTimeMillis()): String? {
        purgeLocked(now)
        return sessions[token]?.attachmentId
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
