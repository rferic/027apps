package com.rferic.zero27apps.routines

import com.rferic.zero27apps.data.ApiClient
import com.rferic.zero27apps.data.ApiException
import com.rferic.zero27apps.data.RoutineOccurrenceDto
import java.time.Instant
import java.util.UUID
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull

/**
 * The offline action queue: a tap on Hecha / No hecha / Posponer / Cerrar
 * aviso is applied to the snapshot immediately and queued with its local
 * `marked_at` and a stable `Idempotency-Key` (the queue id), then sent in
 * order when the network returns. A 409 `occurrence_closed` makes the server's
 * winner authoritative and leaves an explanation for the UI.
 */
object RoutineOfflineQueue {

    fun iso(ms: Long): String = Instant.ofEpochMilli(ms).toString()

    fun newAction(
        kind: String,
        routineId: String,
        date: String,
        time: String,
        nowMs: Long,
        state: String? = null,
        note: String? = null,
        id: String = UUID.randomUUID().toString(),
    ): QueuedRoutineAction = QueuedRoutineAction(
        id = id,
        kind = kind,
        routineId = routineId,
        date = date,
        time = time,
        state = state,
        markedAt = if (kind == QueuedRoutineAction.RESOLVE) iso(nowMs) else null,
        note = note,
        createdAtMs = nowMs,
    )

    /**
     * Applies the action to the local snapshot: an optimistic occurrence for
     * resolve/correct, personal snooze (respecting the limit) and personal
     * dismiss. Returns the snapshot unchanged when the snooze limit is reached.
     */
    fun applyLocal(
        snapshot: RoutineSnapshot,
        action: QueuedRoutineAction,
        nowMs: Long,
    ): RoutineSnapshot {
        val routine = snapshot.routine(action.routineId)
        val current = snapshot.occurrence(action.routineId, action.date, action.time)
        fun base(): RoutineOccurrenceDto = current ?: RoutineOccurrenceDto(
            routineId = action.routineId,
            title = routine?.title.orEmpty(),
            category = routine?.category ?: "other",
            date = action.date,
            time = action.time,
            scheduledAt = runCatching {
                RoutineTimes.scheduledInstant(action.date, action.time, routine?.tz ?: "UTC").toString()
            }.getOrDefault(""),
            state = "pending",
        )
        return when (action.kind) {
            QueuedRoutineAction.RESOLVE -> {
                val updated = base().copy(
                    state = action.state ?: "done",
                    resolvedBy = snapshot.meUserId,
                    resolvedByName = snapshot.meName,
                    resolvedAt = action.markedAt ?: iso(nowMs),
                )
                snapshot.withOccurrence(updated).copy(
                    conflicts = snapshot.conflicts.filterNot {
                        it.routineId == action.routineId && it.date == action.date && it.time == action.time
                    },
                )
            }
            QueuedRoutineAction.CORRECT -> {
                val updated = base().copy(
                    state = action.state ?: "done",
                    resolvedBy = snapshot.meUserId,
                    resolvedByName = snapshot.meName,
                    resolvedAt = iso(nowMs),
                )
                snapshot.withOccurrence(updated).copy(
                    conflicts = snapshot.conflicts.filterNot {
                        it.routineId == action.routineId && it.date == action.date && it.time == action.time
                    },
                )
            }
            QueuedRoutineAction.SNOOZE -> {
                val row = current ?: return snapshot
                if (row.state != "pending" || row.my.snoozeCount >= snapshot.snoozeMax) return snapshot
                val updated = row.copy(
                    my = row.my.copy(
                        snoozeCount = row.my.snoozeCount + 1,
                        snoozedUntil = iso(nowMs + snapshot.snoozeMinutes * 60_000L),
                    ),
                )
                snapshot.withOccurrence(updated)
            }
            QueuedRoutineAction.DISMISS -> {
                val row = current ?: return snapshot
                val updated = row.copy(my = row.my.copy(dismissedAt = iso(nowMs)))
                snapshot.withOccurrence(updated)
            }
            else -> snapshot
        }
    }

    /** Applies locally and appends the action to the queue (one shot). */
    fun request(
        snapshot: RoutineSnapshot,
        action: QueuedRoutineAction,
        nowMs: Long,
    ): RoutineSnapshot {
        val applied = applyLocal(snapshot, action, nowMs)
        if (applied === snapshot) return snapshot
        return applied.copy(queue = applied.queue + action)
    }

    /** Whether a personal snooze is still possible for this take. */
    fun canSnooze(snapshot: RoutineSnapshot, routineId: String, date: String, time: String): Boolean {
        val row = snapshot.occurrence(routineId, date, time) ?: return false
        return row.state == "pending" && row.my.snoozeCount < snapshot.snoozeMax
    }

    /** Triggers a local cancellation hook after a personal dismiss or a resolve. */
    fun shouldCancelAlarm(action: QueuedRoutineAction): Boolean =
        action.kind == QueuedRoutineAction.RESOLVE ||
            action.kind == QueuedRoutineAction.CORRECT ||
            action.kind == QueuedRoutineAction.DISMISS

    data class FlushResult(
        val snapshot: RoutineSnapshot,
        val networkError: Boolean = false,
        val sent: Int = 0,
        val conflicts: Int = 0,
    )

    /**
     * Sends the queued actions in order. A network failure stops the flush and
     * keeps the rest queued; a terminal server answer removes the action and
     * reconciles the server's truth into the snapshot.
     */
    suspend fun flush(
        api: ApiClient,
        snapshot: RoutineSnapshot,
        nowMs: Long = System.currentTimeMillis(),
    ): FlushResult {
        var current = snapshot
        var sent = 0
        var conflicts = 0
        var networkError = false
        var index = 0
        while (index < current.queue.size) {
            val action = current.queue[index]
            try {
                val updatedOccurrence: RoutineOccurrenceDto? = when (action.kind) {
                    QueuedRoutineAction.RESOLVE -> api.routineResolve(
                        action.routineId,
                        action.date,
                        action.time,
                        action.state ?: "done",
                        markedAt = action.markedAt,
                        idempotencyKey = action.id,
                    )
                    QueuedRoutineAction.CORRECT -> api.routineCorrect(
                        action.routineId,
                        action.date,
                        action.time,
                        action.state ?: "done",
                        note = action.note,
                        idempotencyKey = action.id,
                    )
                    QueuedRoutineAction.SNOOZE -> {
                        val result = api.routineSnooze(
                            action.routineId,
                            action.date,
                            action.time,
                            idempotencyKey = action.id,
                        )
                        result.occurrence?.let { occurrence ->
                            current = current.withOccurrence(occurrence.copy(my = result.my))
                        }
                        result.occurrence
                    }
                    QueuedRoutineAction.DISMISS -> {
                        val result = api.routineDismiss(
                            action.routineId,
                            action.date,
                            action.time,
                            idempotencyKey = action.id,
                        )
                        result.occurrence?.let { occurrence ->
                            current = current.withOccurrence(occurrence.copy(my = result.my))
                        }
                        result.occurrence
                    }
                    else -> null
                }
                if (action.kind == QueuedRoutineAction.RESOLVE || action.kind == QueuedRoutineAction.CORRECT) {
                    if (updatedOccurrence != null) current = current.withOccurrence(updatedOccurrence)
                }
                current = current.copy(queue = current.queue.filterNot { it.id == action.id })
                sent += 1
                index = 0
            } catch (error: ApiException) {
                if (error.network || error.status == 0 || error.status >= 500 || error.status == 401 || error.status == 403) {
                    networkError = error.network || error.status == 0 || error.status >= 500
                    break
                }
                current = resolveFailure(current, action, error, nowMs)
                if (error.code == "occurrence_closed") conflicts += 1
                index = 0
            }
        }
        return FlushResult(current, networkError = networkError, sent = sent, conflicts = conflicts)
    }

    private fun resolveFailure(
        snapshot: RoutineSnapshot,
        action: QueuedRoutineAction,
        error: ApiException,
        nowMs: Long,
    ): RoutineSnapshot {
        val withoutAction = snapshot.copy(queue = snapshot.queue.filterNot { it.id == action.id })
        val details = error.payload
        fun detail(name: String): String? =
            (details?.get(name) as? JsonPrimitive)?.contentOrNull
        return when (error.code) {
            "occurrence_closed", "snooze_limit_reached", "occurrence_open",
            "occurrence_not_found", "routine_paused", "validation_failed" -> {
                var next = withoutAction
                if (error.code == "occurrence_closed" || error.code == "occurrence_open") {
                    val winnerState = detail("state")
                    val row = next.occurrence(action.routineId, action.date, action.time)
                    if (winnerState != null && row != null) {
                        next = next.withOccurrence(
                            row.copy(
                                state = winnerState,
                                resolvedBy = detail("resolved_by") ?: row.resolvedBy,
                                resolvedAt = detail("resolved_at") ?: row.resolvedAt,
                            ),
                        )
                    }
                }
                if (error.code == "snooze_limit_reached") {
                    val row = next.occurrence(action.routineId, action.date, action.time)
                    if (row != null) {
                        next = next.withOccurrence(row.copy(my = row.my.copy(snoozeCount = next.snoozeMax)))
                    }
                }
                val conflict = RoutineConflict(
                    routineId = action.routineId,
                    date = action.date,
                    time = action.time,
                    kind = error.code,
                    winnerState = detail("state"),
                    winnerBy = detail("resolved_by"),
                    winnerAt = detail("resolved_at"),
                    atMs = nowMs,
                )
                val remaining = next.conflicts.filterNot {
                    it.routineId == action.routineId && it.date == action.date && it.time == action.time
                }
                next = next.copy(conflicts = remaining + conflict)
                next
            }
            "not_found" -> {
                // The routine was deleted (or we left it): drop its local copy.
                withoutAction.copy(
                    routines = withoutAction.routines.filterNot { it.id == action.routineId },
                    today = withoutAction.today.copy(
                        occurrences = withoutAction.today.occurrences.filterNot { it.routineId == action.routineId },
                    ),
                    queue = withoutAction.queue.filterNot { it.routineId == action.routineId },
                    conflicts = withoutAction.conflicts.filterNot { it.routineId == action.routineId },
                )
            }
            else -> withoutAction
        }
    }
}
