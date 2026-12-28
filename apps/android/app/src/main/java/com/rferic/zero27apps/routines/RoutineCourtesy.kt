package com.rferic.zero27apps.routines

import android.content.Context
import java.time.Instant

/**
 * A `routines.courtesy` push: shows the notification on the courtesy channel
 * and cancels the local alarm and notification of that take when it is still
 * pending in the snapshot (best-effort refresh of the other person's alert).
 */
object RoutineCourtesy {
    fun handle(
        context: Context,
        data: Map<String, String>,
        locale: String,
        masked: Boolean,
        nowMs: Long = System.currentTimeMillis(),
    ): Int {
        val id = RoutineNotifications.showCourtesy(context, data, locale, masked)
        val routineId = data["routine_id"] ?: data["resource_id"]
        val date = data["date"]
        val time = data["time"]
        if (!routineId.isNullOrBlank() && !date.isNullOrBlank() && !time.isNullOrBlank()) {
            val store = RoutineSnapshotStore(context)
            val snapshot = store.read()
            val row = snapshot.occurrence(routineId, date, time)
            val winner = data["state"]
            if (row != null && row.state == "pending" && (winner == "done" || winner == "skipped")) {
                val updated = snapshot.withOccurrence(
                    row.copy(
                        state = winner,
                        resolvedByName = data["actor_name"] ?: data["actor"],
                        resolvedAt = Instant.ofEpochMilli(nowMs).toString(),
                    ),
                )
                store.write(updated)
            }
            RoutineNotifications.cancel(context, routineId, date, time)
            RoutineAlarmScheduler.scheduleNext(context, nowMs)
        }
        return id
    }
}
