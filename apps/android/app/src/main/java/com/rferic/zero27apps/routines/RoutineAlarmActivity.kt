package com.rferic.zero27apps.routines

import android.os.Build
import android.os.Bundle
import android.view.WindowManager
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.ui.Modifier
import androidx.lifecycle.lifecycleScope
import com.rferic.zero27apps.prefs.PrefsStringStore
import com.rferic.zero27apps.ui.routines.RoutineAlarmContent
import com.rferic.zero27apps.ui.theme.ModuleTheme
import com.rferic.zero27apps.ui.theme.ThemePreference
import com.rferic.zero27apps.ui.theme.Zero27AppsTheme
import java.util.Locale
import kotlinx.coroutines.launch

/**
 * Full-screen alarm over the lock screen (`setShowWhenLocked` +
 * `setTurnScreenOn`). With privacy on it shows only the generic copy; with it
 * off it shows the routine title, category and notes. Every action goes
 * through [RoutineActions] and finishes the screen; closing leaves the take
 * pending.
 */
class RoutineAlarmActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if (Build.VERSION.SDK_INT >= 27) {
            setShowWhenLocked(true)
            setTurnScreenOn(true)
        } else {
            @Suppress("DEPRECATION")
            window.addFlags(
                WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or
                    WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON or
                    WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON,
            )
        }
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        val routineId = intent.getStringExtra(EXTRA_ROUTINE).orEmpty()
        val date = intent.getStringExtra(EXTRA_DATE).orEmpty()
        val time = intent.getStringExtra(EXTRA_TIME).orEmpty()
        val snapshot = RoutineSnapshotStore(applicationContext).read()
        val routine = snapshot.routine(routineId)
        val masked = PrefsStringStore(applicationContext).get("privacy.masked") == "true"
        val locale = Locale.getDefault().language
        val canSnooze = RoutineOfflineQueue.canSnooze(snapshot, routineId, date, time)
        setContent {
            Zero27AppsTheme(preference = ThemePreference.SYSTEM) {
                Surface(color = MaterialTheme.colorScheme.background, modifier = Modifier.fillMaxSize()) {
                    // The alarm is part of Routines: the module's amber accent
                    // drives the brand icon, links and action button.
                    ModuleTheme(colorName = "amber") {
                        RoutineAlarmContent(
                            routine = routine,
                            date = date,
                            time = time,
                            locale = locale,
                            masked = masked,
                            myName = snapshot.meName,
                            categoryLabel = routine?.let { snapshot.categoryLabel(it.category) },
                            canSnooze = canSnooze,
                            onDone = { act(QueuedRoutineAction.RESOLVE, routineId, date, time, "done") },
                            onSkipped = { act(QueuedRoutineAction.RESOLVE, routineId, date, time, "skipped") },
                            onSnooze = { act(QueuedRoutineAction.SNOOZE, routineId, date, time, null) },
                            onDismiss = { finish() },
                        )
                    }
                }
            }
        }
    }

    private fun act(kind: String, routineId: String, date: String, time: String, state: String?) {
        lifecycleScope.launch {
            RoutineActions.perform(
                context = applicationContext,
                kind = kind,
                routineId = routineId,
                date = date,
                time = time,
                state = state,
            )
            finish()
        }
    }

    companion object {
        const val EXTRA_ROUTINE = "routine_id"
        const val EXTRA_DATE = "date"
        const val EXTRA_TIME = "time"
    }
}
