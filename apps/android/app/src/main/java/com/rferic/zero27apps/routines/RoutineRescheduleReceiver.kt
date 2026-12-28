package com.rferic.zero27apps.routines

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/**
 * Rebuilds the local alarm queue from the snapshot whenever the system moves
 * the clock or zone, the app is updated, the phone boots or the exact-alarm
 * permission changes. Only future takes are armed, so a boot never fires a
 * burst of past alarms.
 */
class RoutineRescheduleReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action !in HANDLED) return
        RoutineAlarmScheduler.scheduleNext(context.applicationContext, System.currentTimeMillis())
    }

    companion object {
        const val EXACT_ALARM_PERMISSION_CHANGED =
            "android.app.action.SCHEDULE_EXACT_ALARM_PERMISSION_STATE_CHANGED"

        val HANDLED: Set<String> = setOf(
            Intent.ACTION_BOOT_COMPLETED,
            Intent.ACTION_MY_PACKAGE_REPLACED,
            Intent.ACTION_TIME_CHANGED,
            Intent.ACTION_TIMEZONE_CHANGED,
            Intent.ACTION_DATE_CHANGED,
            EXACT_ALARM_PERMISSION_CHANGED,
        )
    }
}
