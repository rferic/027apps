package com.rferic.zero27apps.routines

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.media.AudioAttributes
import android.os.Build
import androidx.core.app.NotificationCompat
import com.rferic.zero27apps.MainActivity
import com.rferic.zero27apps.R
import com.rferic.zero27apps.data.RoutineDto
import com.rferic.zero27apps.ui.i18n.routineStrings

/**
 * The five fixed Routines channels (four alarm combinations + courtesy) and
 * the notification builders. Notification text never carries routines notes,
 * and with the privacy switch on it is generic: no routine title, category or
 * notes, only the module name, the time and «A routine is due».
 */
object RoutineNotifications {
    private const val DONE = "done"
    private const val SKIPPED = "skipped"
    private const val SNOOZE = "snooze"
    private const val DISMISS = "dismiss"

    fun ensureChannels(context: Context) {
        val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        val strings = routineStrings(java.util.Locale.getDefault().language)
        fun channel(id: String, name: String, sound: Boolean, vibrate: Boolean) {
            val channel = NotificationChannel(id, name, NotificationManager.IMPORTANCE_HIGH).apply {
                description = name
                if (sound) {
                    setSound(
                        android.provider.Settings.System.DEFAULT_NOTIFICATION_URI,
                        AudioAttributes.Builder()
                            .setUsage(AudioAttributes.USAGE_ALARM)
                            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                            .build(),
                    )
                } else {
                    setSound(null, null)
                }
                enableVibration(vibrate)
                if (vibrate) vibrationPattern = longArrayOf(0, 500, 300, 500)
                enableLights(true)
                lockscreenVisibility = Notification.VISIBILITY_PUBLIC
            }
            manager.createNotificationChannel(channel)
        }
        channel(
            RoutineChannels.ALARM_HIGH,
            strings.getValue("routinesChannelHigh"),
            sound = true,
            vibrate = true,
        )
        channel(
            RoutineChannels.ALARM_SOUND,
            strings.getValue("routinesChannelSound"),
            sound = true,
            vibrate = false,
        )
        channel(
            RoutineChannels.ALARM_VIBRATE,
            strings.getValue("routinesChannelVibrate"),
            sound = false,
            vibrate = true,
        )
        channel(
            RoutineChannels.ALARM_SILENT,
            strings.getValue("routinesChannelSilent"),
            sound = false,
            vibrate = false,
        )
        val courtesy = NotificationChannel(
            RoutineChannels.COURTESY,
            strings.getValue("routinesChannelCourtesy"),
            NotificationManager.IMPORTANCE_DEFAULT,
        ).apply {
            setSound(null, null)
            enableVibration(false)
        }
        manager.createNotificationChannel(courtesy)
    }

    /** Stable id for one take, so a resolve or dismiss cancels the right alert. */
    fun notificationId(routineId: String, date: String, time: String): Int =
        ("$routineId|$date|$time".hashCode() and 0x7fffffff).coerceAtLeast(1)

    /** The copy of the alarm, privacy-aware; never includes notes. */
    data class AlarmCopy(val title: String, val text: String, val categoryLabel: String)

    fun alarmCopy(
        routine: RoutineDto,
        time: String,
        locale: String,
        masked: Boolean,
        categoryLabel: String? = null,
    ): AlarmCopy {
        val strings = routineStrings(locale)
        val category = categoryLabel
            ?: categoryFor(routine.category, strings)
        return if (masked) {
            AlarmCopy(
                title = "Routines",
                text = "$time · ${strings.getValue("routinesAlarmGeneric")}",
                categoryLabel = category,
            )
        } else {
            AlarmCopy(
                title = routine.title.ifBlank { "Routines" },
                text = "$time · $category",
                categoryLabel = category,
            )
        }
    }

    fun categoryFor(category: String, strings: Map<String, String>): String {
        val suffix = when (category) {
            "medication" -> "Medication"
            "baby" -> "Baby"
            "hygiene" -> "Hygiene"
            "home" -> "Home"
            "food" -> "Food"
            "exercise" -> "Exercise"
            "pets" -> "Pets"
            else -> "Other"
        }
        return strings["routinesCategory$suffix"] ?: category
    }

    /** Builds the alarm notification for [routine]; caller posts it. */
    fun buildAlarm(
        context: Context,
        routine: RoutineDto,
        date: String,
        time: String,
        locale: String,
        masked: Boolean,
        launchMode: RoutineLaunchMode,
        categoryLabel: String? = null,
    ): Notification {
        val strings = routineStrings(locale)
        val copy = alarmCopy(routine, time, locale, masked, categoryLabel)
        val id = notificationId(routine.id, date, time)
        val open = Intent(context, MainActivity::class.java).apply {
            putExtra("start", "routines")
            addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP)
        }
        val content = PendingIntent.getActivity(
            context,
            id,
            open,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        val builder = NotificationCompat.Builder(
            context,
            RoutineAlarmPolicy.channelId(routine.soundEnabled, routine.vibrateEnabled),
        )
            .setSmallIcon(R.drawable.ic_routine_alarm)
            .setContentTitle(copy.title)
            .setContentText(copy.text)
            .setStyle(NotificationCompat.BigTextStyle().bigText(copy.text))
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setCategory(NotificationCompat.CATEGORY_ALARM)
            .setAutoCancel(false)
            .setContentIntent(content)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setDefaults(NotificationCompat.DEFAULT_LIGHTS)
        if (launchMode == RoutineLaunchMode.FULL_SCREEN) {
            val full = Intent(context, RoutineAlarmActivity::class.java).apply {
                putExtra(RoutineAlarmActivity.EXTRA_ROUTINE, routine.id)
                putExtra(RoutineAlarmActivity.EXTRA_DATE, date)
                putExtra(RoutineAlarmActivity.EXTRA_TIME, time)
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_NO_USER_ACTION)
            }
            val fullIntent = PendingIntent.getActivity(
                context,
                id,
                full,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
            )
            builder.setFullScreenIntent(fullIntent, true)
        }
        builder.addAction(0, strings.getValue("routinesMarkDone"), action(context, id, routine.id, date, time, DONE))
        builder.addAction(0, strings.getValue("routinesMarkSkipped"), action(context, id, routine.id, date, time, SKIPPED))
        builder.addAction(
            0,
            strings.getValue("routinesSnooze").replace("{minutes}", "10"),
            action(context, id, routine.id, date, time, SNOOZE),
        )
        builder.addAction(0, strings.getValue("routinesDismiss"), action(context, id, routine.id, date, time, DISMISS))
        val swipe = Intent(context, RoutineActionReceiver::class.java).apply {
            this.action = RoutineActionReceiver.ACTION
            putExtra(RoutineActionReceiver.EXTRA_ROUTINE, routine.id)
            putExtra(RoutineActionReceiver.EXTRA_DATE, date)
            putExtra(RoutineActionReceiver.EXTRA_TIME, time)
            putExtra(RoutineActionReceiver.EXTRA_ACTION, DISMISS)
            putExtra(RoutineActionReceiver.EXTRA_NOTIFICATION, id)
        }
        builder.setDeleteIntent(
            PendingIntent.getBroadcast(
                context,
                id * 31 + 9,
                swipe,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
            ),
        )
        return builder.build()
    }

    fun showAlarm(
        context: Context,
        routine: RoutineDto,
        date: String,
        time: String,
        locale: String,
        masked: Boolean,
        launchMode: RoutineLaunchMode,
        categoryLabel: String? = null,
    ): Int {
        ensureChannels(context)
        val id = notificationId(routine.id, date, time)
        val notification = buildAlarm(context, routine, date, time, locale, masked, launchMode, categoryLabel)
        val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        runCatching { manager.notify(id, notification) }
        return id
    }

    fun cancel(context: Context, routineId: String, date: String, time: String) {
        val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        manager.cancel(notificationId(routineId, date, time))
    }

    private fun action(
        context: Context,
        notificationId: Int,
        routineId: String,
        date: String,
        time: String,
        action: String,
    ): PendingIntent {
        val intent = Intent(context, RoutineActionReceiver::class.java).apply {
            this.action = RoutineActionReceiver.ACTION
            putExtra(RoutineActionReceiver.EXTRA_ROUTINE, routineId)
            putExtra(RoutineActionReceiver.EXTRA_DATE, date)
            putExtra(RoutineActionReceiver.EXTRA_TIME, time)
            putExtra(RoutineActionReceiver.EXTRA_ACTION, action)
            putExtra(RoutineActionReceiver.EXTRA_NOTIFICATION, notificationId)
        }
        val requestCode = ("$routineId|$date|$time|$action".hashCode() and 0x7fffffff)
        return PendingIntent.getBroadcast(
            context,
            requestCode,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
    }

    /** The courtesy push copy: actor + done/not done + title, never notes. */
    data class CourtesyCopy(val title: String, val body: String)

    fun courtesyCopy(
        data: Map<String, String>,
        locale: String,
        masked: Boolean,
    ): CourtesyCopy {
        val strings = routineStrings(locale)
        val time = data["time"]?.takeIf { it.isNotBlank() }
        val title = if (time != null) "Routines · $time" else "Routines"
        if (masked) return CourtesyCopy(title, strings.getValue("routinesCourtesyGeneric"))
        val actor = data["actor_name"] ?: data["actor"] ?: ""
        val template = if (data["state"] == "skipped") {
            strings.getValue("routinesMarkedSkipped")
        } else {
            strings.getValue("routinesMarkedDone")
        }
        val sentence = template.replace("{name}", actor).trim()
        val routineTitle = data["title"]?.takeIf { it.isNotBlank() }
        val body = if (routineTitle != null) "$sentence — $routineTitle" else sentence
        return CourtesyCopy(title, body)
    }

    fun showCourtesy(
        context: Context,
        data: Map<String, String>,
        locale: String,
        masked: Boolean,
    ): Int {
        ensureChannels(context)
        val copy = courtesyCopy(data, locale, masked)
        val key = listOf(data["routine_id"], data["date"], data["time"], data["state"]).joinToString("|")
        val id = ("courtesy|$key".hashCode() and 0x7fffffff).coerceAtLeast(1)
        val open = Intent(context, MainActivity::class.java).apply { putExtra("start", "routines") }
        val content = PendingIntent.getActivity(
            context,
            id,
            open,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        val notification = NotificationCompat.Builder(context, RoutineChannels.COURTESY)
            .setSmallIcon(R.drawable.ic_routine_alarm)
            .setContentTitle(copy.title)
            .setContentText(copy.body)
            .setStyle(NotificationCompat.BigTextStyle().bigText(copy.body))
            .setContentIntent(content)
            .setAutoCancel(true)
            .build()
        val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        runCatching { manager.notify(id, notification) }
        return id
    }
}
