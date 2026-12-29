package com.rferic.zero27apps.routines

import android.app.NotificationManager
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch

/**
 * The notification and alarm-screen actions (Hecha / No hecha / Posponer /
 * Cerrar aviso) answered without opening the app: the snapshot is updated
 * synchronously, the notification cancelled and the alarms rearmed, then the
 * queued action is flushed to the API best-effort in the background.
 */
class RoutineActionReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action != ACTION) return
        val app = context.applicationContext
        val routineId = intent.getStringExtra(EXTRA_ROUTINE) ?: return
        val date = intent.getStringExtra(EXTRA_DATE) ?: return
        val time = intent.getStringExtra(EXTRA_TIME) ?: return
        val action = intent.getStringExtra(EXTRA_ACTION) ?: return
        val notificationId = intent.getIntExtra(EXTRA_NOTIFICATION, 0)
        val kind: String
        val state: String?
        when (action) {
            "done" -> {
                kind = QueuedRoutineAction.RESOLVE
                state = "done"
            }
            "skipped" -> {
                kind = QueuedRoutineAction.RESOLVE
                state = "skipped"
            }
            "snooze" -> {
                kind = QueuedRoutineAction.SNOOZE
                state = null
            }
            "dismiss" -> {
                kind = QueuedRoutineAction.DISMISS
                state = null
            }
            else -> return
        }
        val now = System.currentTimeMillis()
        val result = RoutineActions.applyLocal(app, kind, routineId, date, time, state, nowMs = now)
        if (notificationId != 0) {
            val manager = app.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            manager.cancel(notificationId)
        }
        if (result.queued) {
            val pending = goAsync()
            CoroutineScope(Dispatchers.IO).launch {
                try {
                    RoutineSync.bestEffortFlush(app, now)
                } finally {
                    pending.finish()
                }
            }
        }
    }

    companion object {
        const val ACTION = "com.rferic.zero27apps.action.ROUTINE_ACTION"
        const val EXTRA_ROUTINE = "routine_id"
        const val EXTRA_DATE = "date"
        const val EXTRA_TIME = "time"
        const val EXTRA_ACTION = "action"
        const val EXTRA_NOTIFICATION = "notification_id"
    }
}
