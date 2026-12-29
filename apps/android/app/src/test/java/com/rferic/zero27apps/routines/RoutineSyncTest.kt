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
import io.ktor.http.headersOf
import java.io.File
import java.nio.file.Files
import java.time.Instant
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Spec R18 (two people on one Android device): the snapshot, the offline queue
 * and the alarms belong to the active session. A different account that syncs
 * on the device must never show or flush what the previous user left behind.
 */
class RoutineSyncTest {
    private val now = Instant.parse("2026-06-15T06:00:00Z").toEpochMilli()

    private fun previousUserSnapshot(): RoutineSnapshot {
        val routine = RoutineDto(
            id = "r1",
            title = "Vitamin",
            category = "medication",
            times = listOf("09:00"),
            startDate = "2026-06-01",
            tz = "Europe/Madrid",
            notes = "secret note",
        )
        val occurrence = RoutineOccurrenceDto(
            routineId = "r1",
            title = "Vitamin",
            category = "medication",
            date = "2026-06-15",
            time = "09:00",
            scheduledAt = RoutineTimes.scheduledInstant("2026-06-15", "09:00", "Europe/Madrid").toString(),
            state = "pending",
        )
        val base = RoutineSnapshot(
            routines = listOf(routine),
            today = RoutineTodayResponseDto(date = "2026-06-15", occurrences = listOf(occurrence)),
            meUserId = "u1",
            meName = "Ana",
        )
        val action = RoutineOfflineQueue.newAction(
            kind = QueuedRoutineAction.RESOLVE,
            routineId = "r1",
            date = "2026-06-15",
            time = "09:00",
            nowMs = now,
            state = "done",
            id = "key-a",
        )
        return RoutineOfflineQueue.request(base, action, now)
    }

    private fun store(): RoutineSnapshotStore {
        val dir = Files.createTempDirectory("routines-sync-test").toFile()
        dir.deleteOnExit()
        val file = File(dir, "snapshot.json")
        file.deleteOnExit()
        return RoutineSnapshotStore.forFile(file)
    }

    private fun client(
        requests: MutableList<String>,
        handler: (method: String, path: String) -> Pair<String, HttpStatusCode>,
    ): ApiClient {
        val engine = MockEngine { request ->
            val method = request.method.value
            val path = request.url.encodedPath
            requests += "$method $path"
            val (content, status) = handler(method, path)
            respond(content, status, headersOf(HttpHeaders.ContentType, "application/json"))
        }
        return ApiClient("https://example.test", engine, { "token" }, { RefreshResult.Rejected })
    }

    @Test
    fun `a different account never flushes or sees the previous user's routines`() = runTest {
        val store = store()
        store.write(previousUserSnapshot())
        assertEquals(1, store.read().queue.size)
        val requests = mutableListOf<String>()
        val api = client(requests) { _, path ->
            when {
                path == "/api/v1/routines" -> """{"routines":[]}""" to HttpStatusCode.OK
                path == "/api/v1/routines/today" -> """{"date":"2026-06-15","occurrences":[]}""" to HttpStatusCode.OK
                path == "/api/v1/routines/categories" -> """{"locale":"en","categories":[]}""" to HttpStatusCode.OK
                else -> """{"error":{"code":"internal"}}""" to HttpStatusCode.InternalServerError
            }
        }

        val result = RoutineSync.perform(
            api = api,
            store = store,
            context = null,
            locale = "en",
            nowMs = now,
            meUserId = "u2",
            meName = "B",
        )

        assertFalse(
            "the previous user's queued action must not be sent as the new account",
            requests.any { it.contains("occurrences") },
        )
        assertTrue(result.snapshot.routines.isEmpty())
        assertTrue(result.snapshot.queue.isEmpty())
        assertTrue(result.snapshot.today.occurrences.isEmpty())
        assertEquals("u2", result.snapshot.meUserId)
        assertEquals("B", result.snapshot.meName)
        val persisted = store.read()
        assertEquals("u2", persisted.meUserId)
        assertTrue(persisted.queue.isEmpty())
    }

    @Test
    fun `the same account still flushes its queued action and syncs its routines`() = runTest {
        val store = store()
        store.write(previousUserSnapshot())
        val requests = mutableListOf<String>()
        val api = client(requests) { _, path ->
            when {
                path == "/api/v1/routines/r1/occurrences/resolve" ->
                    """{"occurrence":{"routine_id":"r1","title":"Vitamin","category":"medication","date":"2026-06-15","time":"09:00","scheduled_at":"2026-06-15T07:00:00Z","state":"done"}}""" to HttpStatusCode.OK
                path == "/api/v1/routines" -> """{"routines":[]}""" to HttpStatusCode.OK
                path == "/api/v1/routines/today" -> """{"date":"2026-06-15","occurrences":[]}""" to HttpStatusCode.OK
                path == "/api/v1/routines/categories" -> """{"locale":"en","categories":[]}""" to HttpStatusCode.OK
                else -> """{"error":{"code":"internal"}}""" to HttpStatusCode.InternalServerError
            }
        }

        val result = RoutineSync.perform(
            api = api,
            store = store,
            context = null,
            locale = "en",
            nowMs = now,
            meUserId = "u1",
            meName = "Ana",
        )

        assertTrue(requests.contains("POST /api/v1/routines/r1/occurrences/resolve"))
        assertTrue(result.snapshot.queue.isEmpty())
        assertEquals("u1", result.snapshot.meUserId)
    }

    @Test
    fun `forUser hides a snapshot that belongs to another account`() {
        val other = previousUserSnapshot()
        val seen = RoutineSync.forUser("u2", other)
        assertTrue(seen.routines.isEmpty())
        assertTrue(seen.queue.isEmpty())
        assertEquals("u2", seen.meUserId)
        val own = RoutineSync.forUser("u1", other)
        assertEquals(other, own)
    }
}
