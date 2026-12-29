package com.rferic.zero27apps.routines

import android.content.Context
import com.rferic.zero27apps.data.ApiClient

/**
 * The single path every Routines action takes, from the notification, the
 * alarm screen or the list: update the local snapshot optimistically, cancel
 * the take's notification, rebuild and rearm the alarm queue, and — when a
 * live API client is available — flush the queue right away. Without network
 * the action stays queued and WorkManager sends it later.
 */
object RoutineActions {
    data class Performed(
        val snapshot: RoutineSnapshot,
        val queued: Boolean,
        val action: QueuedRoutineAction?,
    )

    /** Applies the action locally and rearms alarms; no network and no suspension. */
    fun applyLocal(
        context: Context,
        kind: String,
        routineId: String,
        date: String,
        time: String,
        state: String? = null,
        note: String? = null,
        nowMs: Long = System.currentTimeMillis(),
    ): Performed {
        val store = RoutineSnapshotStore(context)
        val current = store.read()
        if (kind == QueuedRoutineAction.SNOOZE &&
            !RoutineOfflineQueue.canSnooze(current, routineId, date, time)
        ) {
            return Performed(current, queued = false, action = null)
        }
        val action = RoutineOfflineQueue.newAction(
            kind = kind,
            routineId = routineId,
            date = date,
            time = time,
            nowMs = nowMs,
            state = state,
            note = note,
        )
        val updated = RoutineOfflineQueue.request(current, action, nowMs)
        if (updated === current) return Performed(current, queued = false, action = null)
        store.write(updated)
        RoutineNotifications.cancel(context, routineId, date, time)
        RoutineAlarmScheduler.scheduleNext(context, nowMs)
        return Performed(updated, queued = true, action = action)
    }

    suspend fun perform(
        context: Context,
        kind: String,
        routineId: String,
        date: String,
        time: String,
        state: String? = null,
        note: String? = null,
        nowMs: Long = System.currentTimeMillis(),
        api: ApiClient? = null,
    ): Performed {
        val local = applyLocal(context, kind, routineId, date, time, state, note, nowMs)
        if (api == null || !local.queued) return local
        val store = RoutineSnapshotStore(context)
        val snapshot = RoutineSync.flushOnly(api, store, context, nowMs)
        val stillQueued = local.action != null && snapshot.queue.any { it.id == local.action.id }
        return local.copy(snapshot = snapshot, queued = stillQueued)
    }
}
