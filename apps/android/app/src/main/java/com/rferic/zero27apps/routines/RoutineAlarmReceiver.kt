package com.rferic.zero27apps.routines

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import com.rferic.zero27apps.prefs.PrefsStringStore
import java.util.Locale

/**
 * Fires at a take's hour: decides by the effective preference and permissions
 * whether to show a full-screen alarm or a heads-up notification (or nothing),
 * posts it under the channel matching the routine's sound/vibration, and arms
 * the next take. No network is needed: everything comes from the snapshot.
 */
class RoutineAlarmReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action != RoutineAlarmScheduler.ACTION_ALARM) return
        val app = context.applicationContext
        val routineId = intent.getStringExtra(RoutineAlarmScheduler.EXTRA_ROUTINE) ?: return
        val date = intent.getStringExtra(RoutineAlarmScheduler.EXTRA_DATE) ?: return
        val time = intent.getStringExtra(RoutineAlarmScheduler.EXTRA_TIME) ?: return
        val snapshot = RoutineSnapshotStore(app).read()
        val routine = snapshot.routine(routineId)
        if (routine != null) {
            val mode = RoutineAlarmPolicy.effectiveMode(
                routine.myPreference.alarmMode,
                routine.defaultAlarmMode,
            )
            val caps = RoutineAlarmScheduler.capabilities(app)
            val launch = RoutineAlarmPolicy.launchMode(mode, caps)
            if (launch != RoutineLaunchMode.NONE) {
                val masked = PrefsStringStore(app).get("privacy.masked") == "true"
                RoutineNotifications.showAlarm(
                    context = app,
                    routine = routine,
                    date = date,
                    time = time,
                    locale = Locale.getDefault().language,
                    masked = masked,
                    launchMode = launch,
                    categoryLabel = snapshot.categoryLabel(routine.category),
                )
            }
        }
        RoutineAlarmScheduler.scheduleNext(app, System.currentTimeMillis())
    }
}
