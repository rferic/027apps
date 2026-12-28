package com.rferic.zero27apps.routines

/** What a routine alarm may do on this device, from permissions and settings. */
data class RoutineAlarmCapabilities(
    val notificationsAllowed: Boolean,
    val exactAlarmsAllowed: Boolean,
    val fullScreenAllowed: Boolean,
)

enum class RoutineAlarmMode { FULL_SCREEN, NOTIFICATION, NONE }

/** The launch actually used after permissions degrade the preferred mode. */
enum class RoutineLaunchMode { FULL_SCREEN, NOTIFICATION, NONE }

object RoutineAlarmPolicy {
    /** The effective alarm type: the person's override, else the routine default. */
    fun effectiveMode(myPreference: String?, routineDefault: String?): RoutineAlarmMode {
        val chosen = when (myPreference?.lowercase()) {
            "full_screen", "notification", "none" -> myPreference
            else -> routineDefault
        }
        return when (chosen?.lowercase()) {
            "full_screen" -> RoutineAlarmMode.FULL_SCREEN
            "notification" -> RoutineAlarmMode.NOTIFICATION
            "none" -> RoutineAlarmMode.NONE
            else -> RoutineAlarmMode.FULL_SCREEN
        }
    }

    /**
     * Degrades without blocking: no notification permission means nothing can
     * be shown; full screen without the permission falls back to heads-up.
     */
    fun launchMode(mode: RoutineAlarmMode, caps: RoutineAlarmCapabilities): RoutineLaunchMode = when {
        !caps.notificationsAllowed -> RoutineLaunchMode.NONE
        mode == RoutineAlarmMode.NONE -> RoutineLaunchMode.NONE
        mode == RoutineAlarmMode.FULL_SCREEN && caps.fullScreenAllowed -> RoutineLaunchMode.FULL_SCREEN
        else -> RoutineLaunchMode.NOTIFICATION
    }

    /**
     * Exact alarms need the permission on Android 12+; before it exact alarms
     * are always available. The scheduler falls back to inexact when denied.
     */
    fun useExactAlarm(sdkInt: Int, canScheduleExactAlarms: Boolean): Boolean =
        sdkInt < 31 || canScheduleExactAlarms

    /** Which of the four fixed alarm channels matches sound and vibration. */
    fun channelId(soundEnabled: Boolean, vibrateEnabled: Boolean): String = when {
        soundEnabled && vibrateEnabled -> RoutineChannels.ALARM_HIGH
        soundEnabled -> RoutineChannels.ALARM_SOUND
        vibrateEnabled -> RoutineChannels.ALARM_VIBRATE
        else -> RoutineChannels.ALARM_SILENT
    }
}

/** The five fixed notification channels (DT11). */
object RoutineChannels {
    const val ALARM_HIGH = "routines_alarm_high"
    const val ALARM_SOUND = "routines_alarm_sound"
    const val ALARM_VIBRATE = "routines_alarm_vibrate"
    const val ALARM_SILENT = "routines_alarm_silent"
    const val COURTESY = "routines_courtesy"

    val alarmChannels: List<String> = listOf(ALARM_HIGH, ALARM_SOUND, ALARM_VIBRATE, ALARM_SILENT)
}
