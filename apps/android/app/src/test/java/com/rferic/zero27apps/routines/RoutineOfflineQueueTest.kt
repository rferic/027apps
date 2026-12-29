package com.rferic.zero27apps.routines

import com.rferic.zero27apps.data.ApiClient
import com.rferic.zero27apps.data.RefreshResult
import com.rferic.zero27apps.data.RoutineDto
import com.rferic.zero27apps.data.RoutineOccurrenceDto
import com.rferic.zero27apps.data.RoutineTodayResponseDto
import io.ktor.client.engine.mock.MockEngine
import io.ktor.client.engine.mock.respond
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpStatusCode
import io.ktor.http.content.TextContent
import io.ktor.http.headersOf
import java.io.File
import java.time.Instant
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Offline actions: optimistic state, stable Idempotency-Key + marked_at, conflicts and persistence. */
class RoutineOfflineQueueTest {
    private val tz = "Europe/Madrid"
    private val now = Instant.parse("2026-06-15T06:00:00Z").toEpochMilli()

    private fun snapshot(): RoutineSnapshot {
        val routine = RoutineDto(
            id = "r1",
            title = "Vitamin",
            category = "medication",
            times = listOf("09:00"),
            startDate = "2026-06-01",
            tz = tz,
        )
        val occurrence = RoutineOccurrenceDto(
            routineId = "r1",
            title = "Vitamin",
            category = "medication",
            date = "2026-06-15",
            time = "09:00",
            scheduledAt = RoutineTimes.scheduledInstant("2026-06-15", "09:00", tz).toString(),
            state = "pending",
        )
        return RoutineSnapshot(
            routines = listOf(routine),
            today = RoutineTodayResponseDto(date = "2026-06-15", occurrences = listOf(occurrence)),
            meUserId = "u1",
            meName = "Ana",
        )
    }

    private fun client(handler: (path: String, headers: Map<String, String>, body: String) -> Pair<String, HttpStatusCode>): ApiClient {
        val engine = MockEngine { request ->
            val path = request.url.encodedPath
            val headers = request.headers.entries().associate { it.key to it.value.joinToString(",") }
            val body = (request.body as? TextContent)?.text.orEmpty()
            val (content, status) = handler(path, headers, body)
            respond(content, status, headersOf(HttpHeaders.ContentType, "application/json"))
        }
        return ApiClient("https://example.test", engine, { "token" }, { RefreshResult.Rejected })
    }

    @Test
    fun `resolve is optimistic with marked_at and a stable idempotency key`() {
        val base = snapshot()
        val action = RoutineOfflineQueue.newAction(
            kind = QueuedRoutineAction.RESOLVE,
            routineId = "r1",
            date = "2026-06-15",
            time = "09:00",
            nowMs = now,
            state = "done",
            id = "key-1",
        )
        assertEquals("key-1", action.id)
        assertEquals(Instant.ofEpochMilli(now).toString(), action.markedAt)
        val updated = RoutineOfflineQueue.request(base, action, now)
        val row = updated.occurrence("r1", "2026-06-15", "09:00")
        assertEquals("done", row?.state)
        assertEquals("u1", row?.resolvedBy)
        assertEquals("Ana", row?.resolvedByName)
        assertEquals(action.markedAt, row?.resolvedAt)
        assertEquals(1, updated.queue.size)
        assertEquals("key-1", updated.queue.single().id)
    }

    @Test
    fun `snooze is personal, counts up to the limit and sets snoozed_until`() {
        var state = snapshot()
        repeat(3) { index ->
            val action = RoutineOfflineQueue.newAction(
                kind = QueuedRoutineAction.SNOOZE,
                routineId = "r1",
                date = "2026-06-15",
                time = "09:00",
                nowMs = now,
                id = "snooze-$index",
            )
            assertTrue(RoutineOfflineQueue.canSnooze(state, "r1", "2026-06-15", "09:00"))
            state = RoutineOfflineQueue.request(state, action, now)
            val row = state.occurrence("r1", "2026-06-15", "09:00")
            assertEquals(index + 1, row?.my?.snoozeCount)
            assertEquals(Instant.ofEpochMilli(now + 10 * 60_000L).toString(), row?.my?.snoozedUntil)
            assertEquals("pending", row?.state)
        }
        assertFalse(RoutineOfflineQueue.canSnooze(state, "r1", "2026-06-15", "09:00"))
        val fourth = RoutineOfflineQueue.newAction(
            kind = QueuedRoutineAction.SNOOZE,
            routineId = "r1",
            date = "2026-06-15",
            time = "09:00",
            nowMs = now,
            id = "snooze-4",
        )
        val after = RoutineOfflineQueue.request(state, fourth, now)
        assertEquals(3, after.queue.size)
        assertEquals(3, after.occurrence("r1", "2026-06-15", "09:00")?.my?.snoozeCount)
    }

    @Test
    fun `dismiss is personal and leaves the take pending`() {
        val action = RoutineOfflineQueue.newAction(
            kind = QueuedRoutineAction.DISMISS,
            routineId = "r1",
            date = "2026-06-15",
            time = "09:00",
            nowMs = now,
            id = "dismiss-1",
        )
        val updated = RoutineOfflineQueue.request(snapshot(), action, now)
        val row = updated.occurrence("r1", "2026-06-15", "09:00")
        assertEquals("pending", row?.state)
        assertEquals(Instant.ofEpochMilli(now).toString(), row?.my?.dismissedAt)
    }

    @Test
    fun `snapshot persists to a private json file`() {
        val dir = File(System.getProperty("java.io.tmpdir"), "routine-store-${System.nanoTime()}").apply { mkdirs() }
        val file = File(dir, "snapshot.json")
        val store = RoutineSnapshotStore.forFile(file)
        val action = RoutineOfflineQueue.newAction("resolve", "r1", "2026-06-15", "09:00", now, state = "skipped", id = "k")
        val updated = RoutineOfflineQueue.request(snapshot(), action, now)
        store.write(updated)
        val read = store.read()
        assertEquals(1, read.routines.size)
        assertEquals("skipped", read.occurrence("r1", "2026-06-15", "09:00")?.state)
        assertEquals(1, read.queue.size)
        assertEquals("k", read.queue.single().id)
        // An unreadable file degrades to an empty snapshot instead of crashing the app.
        file.writeText("not json")
        assertEquals(0, store.read().routines.size)
    }

    @Test
    fun `switching accounts discards the previous snapshot, queue, conflicts and alarms`() {
        val previous = snapshot().let { base ->
            val queued = RoutineOfflineQueue.request(
                base,
                RoutineOfflineQueue.newAction("resolve", "r1", "2026-06-15", "09:00", now, state = "done", id = "old-key"),
                now,
            )
            queued.copy(
                conflicts = listOf(RoutineConflict("r1", "2026-06-15", "09:00", winnerState = "done", winnerBy = "u2")),
                alarmQueue = listOf(
                    RoutinePlannedAlarm(
                        routineId = "r1",
                        title = "Vitamin",
                        category = "medication",
                        date = "2026-06-15",
                        time = "09:00",
                        scheduledAtMs = now,
                        triggerAtMs = now,
                        snoozed = false,
                        soundEnabled = true,
                        vibrateEnabled = true,
                        tz = tz,
                    ),
                ),
            )
        }
        val next = RoutineSync.forUser("u2", previous, "Luis")
        assertEquals("u2", next.meUserId)
        assertEquals("Luis", next.meName)
        assertTrue(next.routines.isEmpty())
        assertTrue(next.today.occurrences.isEmpty())
        assertTrue(next.queue.isEmpty())
        assertTrue(next.conflicts.isEmpty())
        assertTrue(next.alarmQueue.isEmpty())
        assertEquals(0L, next.lastSyncAt)

        // Same account keeps its queue and settings; an unknown previous account adopts the id.
        val same = RoutineSync.forUser("u1", previous, "Ana")
        assertEquals(1, same.queue.size)
        assertEquals("old-key", same.queue.single().id)
        val adopted = RoutineSync.forUser("u1", RoutineSnapshot(), "Ana")
        assertEquals("u1", adopted.meUserId)
        assertEquals("Ana", adopted.meName)
    }

    @Test
    fun `clearing the snapshot store removes the private file and its queue`() {
        val dir = File(System.getProperty("java.io.tmpdir"), "routine-clear-${System.nanoTime()}").apply { mkdirs() }
        val file = File(dir, "snapshot.json")
        val store = RoutineSnapshotStore.forFile(file)
        val action = RoutineOfflineQueue.newAction("resolve", "r1", "2026-06-15", "09:00", now, state = "done", id = "k-old")
        store.write(RoutineOfflineQueue.request(snapshot(), action, now))
        assertTrue(file.isFile)
        store.clear()
        assertFalse(file.exists())
        assertTrue(store.read().queue.isEmpty())
        assertTrue(store.read().routines.isEmpty())
        // Clearing an absent file is a no-op.
        store.clear()
    }

    @Test
    fun `flush sends queued actions in order with their idempotency key and marked_at`() = runTest {
        val seen = mutableListOf<Triple<String, String?, String>>()
        val api = client { path, headers, body ->
            seen += Triple(path, headers["Idempotency-Key"], body)
            val response = """{"occurrence":{"routine_id":"r1","title":"Vitamin","category":"medication",
                "date":"2026-06-15","time":"09:00","scheduled_at":"2026-06-15T07:00:00Z",
                "state":"done","resolved_by":"u1","resolved_by_name":"Ana","resolved_at":"2026-06-15T06:00:00Z",
                "my":{"snooze_count":0}}}"""
            response to HttpStatusCode.OK
        }
        val first = RoutineOfflineQueue.newAction("resolve", "r1", "2026-06-15", "09:00", now, state = "done", id = "key-done")
        val second = RoutineOfflineQueue.newAction("dismiss", "r1", "2026-06-15", "09:00", now, id = "key-dismiss")
        var state = RoutineOfflineQueue.request(snapshot(), first, now)
        state = RoutineOfflineQueue.request(state, second, now)
        val result = RoutineOfflineQueue.flush(api, state, now)
        assertTrue(result.snapshot.queue.isEmpty())
        assertFalse(result.networkError)
        assertEquals(2, result.sent)
        assertTrue(seen[0].first.endsWith("/occurrences/resolve"))
        assertEquals("key-done", seen[0].second)
        assertTrue(seen[0].third.contains("\"marked_at\":\"${Instant.ofEpochMilli(now)}\""))
        assertTrue(seen[1].first.endsWith("/occurrences/dismiss"))
        assertEquals("key-dismiss", seen[1].second)
    }

    @Test
    fun `a 409 occurrence_closed makes the winner authoritative and explains the conflict`() = runTest {
        val api = client { _, _, _ ->
            """{"error":{"code":"occurrence_closed","message":"closed","details":{"state":"skipped","resolved_by":"u2","resolved_at":"2026-06-15T06:05:00Z"}}}""" to HttpStatusCode.Conflict
        }
        val action = RoutineOfflineQueue.newAction("resolve", "r1", "2026-06-15", "09:00", now, state = "done", id = "k1")
        val state = RoutineOfflineQueue.request(snapshot(), action, now)
        val result = RoutineOfflineQueue.flush(api, state, now)
        assertTrue(result.snapshot.queue.isEmpty())
        assertEquals(1, result.conflicts)
        val row = result.snapshot.occurrence("r1", "2026-06-15", "09:00")
        assertEquals("skipped", row?.state)
        assertEquals("u2", row?.resolvedBy)
        assertEquals("2026-06-15T06:05:00Z", row?.resolvedAt)
        val conflict = result.snapshot.conflicts.single()
        assertEquals("occurrence_closed", conflict.kind)
        assertEquals("skipped", conflict.winnerState)
    }

    @Test
    fun `snooze limit 409 clears the queued snooze and caps the local count`() = runTest {
        val api = client { _, _, _ ->
            """{"error":{"code":"snooze_limit_reached","message":"limit","details":{"snooze_count":3,"snooze_max":3}}}""" to HttpStatusCode.Conflict
        }
        val action = RoutineOfflineQueue.newAction("snooze", "r1", "2026-06-15", "09:00", now, id = "s1")
        val state = RoutineOfflineQueue.request(snapshot(), action, now)
        val result = RoutineOfflineQueue.flush(api, state, now)
        assertTrue(result.snapshot.queue.isEmpty())
        assertEquals(3, result.snapshot.occurrence("r1", "2026-06-15", "09:00")?.my?.snoozeCount)
        assertEquals("snooze_limit_reached", result.snapshot.conflicts.single().kind)
    }

    @Test
    fun `404 not_found removes the deleted routine from the snapshot`() = runTest {
        val api = client { _, _, _ ->
            """{"error":{"code":"not_found","message":"gone"}}""" to HttpStatusCode.NotFound
        }
        val action = RoutineOfflineQueue.newAction("resolve", "r1", "2026-06-15", "09:00", now, state = "done", id = "k")
        val state = RoutineOfflineQueue.request(snapshot(), action, now)
        val result = RoutineOfflineQueue.flush(api, state, now)
        assertTrue(result.snapshot.routines.isEmpty())
        assertTrue(result.snapshot.today.occurrences.isEmpty())
        assertTrue(result.snapshot.queue.isEmpty())
    }

    @Test
    fun `network failure keeps the rest queued`() = runTest {
        val engine = MockEngine { throw java.io.IOException("offline") }
        val api = ApiClient("https://example.test", engine, { "token" }, { RefreshResult.Rejected })
        val first = RoutineOfflineQueue.newAction("resolve", "r1", "2026-06-15", "09:00", now, state = "done", id = "k1")
        val second = RoutineOfflineQueue.newAction("dismiss", "r1", "2026-06-15", "09:00", now, id = "k2")
        var state = RoutineOfflineQueue.request(snapshot(), first, now)
        state = RoutineOfflineQueue.request(state, second, now)
        val result = RoutineOfflineQueue.flush(api, state, now)
        assertTrue(result.networkError)
        assertEquals(2, result.snapshot.queue.size)
        assertEquals(0, result.sent)
    }

    @Test
    fun `correct applies locally and preserves the personal state`() {
        val action = RoutineOfflineQueue.newAction(
            kind = QueuedRoutineAction.CORRECT,
            routineId = "r1",
            date = "2026-06-15",
            time = "09:00",
            nowMs = now,
            state = "done",
            note = "was mistaken",
            id = "c1",
        )
        val updated = RoutineOfflineQueue.request(snapshot(), action, now)
        val row = updated.occurrence("r1", "2026-06-15", "09:00")
        assertEquals("done", row?.state)
        assertEquals("Ana", row?.resolvedByName)
        assertNotNull(updated.queue.firstOrNull { it.id == "c1" })
        assertNull(updated.conflicts.lastOrNull())
    }
}
