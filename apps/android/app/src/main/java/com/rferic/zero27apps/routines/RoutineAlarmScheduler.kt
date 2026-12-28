package com.rferic.zero27apps.routines

import android.Manifest
import android.app.AlarmManager
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat

/**
 * Schedules the next local take with AlarmManager and keeps the 48 h queue in
 * the snapshot. Exact alarms are used while `canScheduleExactAlarms()` allows
 * it; otherwise the next alarm falls back to `setAndAllowWhileIdle` and the UI
 * warns that it may be late. One alarm is pending at a time: when it fires the
 * receiver shows the take and asks for the next one.
 */
object RoutineAlarmScheduler {
    const val ACTION_ALARM = "com.rferic.zero27apps.action.ROUTINE_ALARM"
    const val EXTRA_ROUTINE = "routine_id"
    const val EXTRA_DATE = "date"
    const val EXTRA_TIME = "time"
    const val EXTRA_SCHEDULED_AT = "scheduled_at"
    const val EXTRA_SNOOZED = "snoozed"

    fun capabilities(context: Context): RoutineAlarmCapabilities {
        val notifications = if (Build.VERSION.SDK_INT >= 33) {
            ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) ==
                PackageManager.PERMISSION_GRANTED
        } else {
            true
        } && NotificationManagerCompat.from(context).areNotificationsEnabled()
        val alarmManager = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        val exact = if (Build.VERSION.SDK_INT >= 31) alarmManager.canScheduleExactAlarms() else true
        val fullScreen = if (Build.VERSION.SDK_INT >= 34) {
            val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            manager.canUseFullScreenIntent()
        } else {
            true
        }
        return RoutineAlarmCapabilities(
            notificationsAllowed = notifications,
            exactAlarmsAllowed = exact,
            fullScreenAllowed = fullScreen,
        )
    }

    /** Rebuilds the queue from the snapshot and arms the earliest future take. */
    fun scheduleNext(context: Context, nowMs: Long = System.currentTimeMillis()) {
        val store = RoutineSnapshotStore(context)
        val snapshot = store.read()
        val plan = RoutinePlanner.plan(
            routines = snapshot.routines,
            today = snapshot.today,
            nowMs = nowMs,
            snoozeMax = snapshot.snoozeMax,
        )
        store.write(snapshot.copy(alarmQueue = plan))
        arm(context, plan.firstOrNull())
    }

    /** Cancels the pending alarm and arms [alarm] when there is one. */
    fun arm(context: Context, alarm: RoutinePlannedAlarm?) {
        val manager = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        val pending = alarmPendingIntent(context, alarm)
        manager.cancel(pending)
        if (alarm == null) return
        val caps = capabilities(context)
        val exact = RoutineAlarmPolicy.useExactAlarm(Build.VERSION.SDK_INT, caps.exactAlarmsAllowed)
        runCatching {
            if (exact) {
                manager.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, alarm.triggerAtMs, pending)
            } else {
                manager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, alarm.triggerAtMs, pending)
            }
        }.onFailure {
            // A vendor alarm limit can reject even an exact alarm: keep the
            // inexact fallback so the take still rings when the system allows.
            runCatching { manager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, alarm.triggerAtMs, pending) }
        }
    }

    fun alarmPendingIntent(context: Context, alarm: RoutinePlannedAlarm?): PendingIntent {
        val intent = Intent(context, RoutineAlarmReceiver::class.java).setAction(ACTION_ALARM)
        if (alarm != null) {
            intent.putExtra(EXTRA_ROUTINE, alarm.routineId)
            intent.putExtra(EXTRA_DATE, alarm.date)
            intent.putExtra(EXTRA_TIME, alarm.time)
            intent.putExtra(EXTRA_SCHEDULED_AT, alarm.scheduledAtMs)
            intent.putExtra(EXTRA_SNOOZED, alarm.snoozed)
        }
        return PendingIntent.getBroadcast(
            context,
            0,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
    }
}
