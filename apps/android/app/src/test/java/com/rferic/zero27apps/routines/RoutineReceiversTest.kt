package com.rferic.zero27apps.routines

import android.Manifest
import android.app.AlarmManager
import android.app.Notification
import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import com.rferic.zero27apps.data.RoutineDto
import com.rferic.zero27apps.data.RoutineOccurrenceDto
import com.rferic.zero27apps.data.RoutineTodayResponseDto
import com.rferic.zero27apps.prefs.PrefsStringStore
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

/**
 * Robolectric tests for the local alarm engine: scheduling and rescheduling,
 * the alarm receiver's notification and privacy, and the action receiver
 * resolving / snoozing / dismissing without opening the app.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], application = android.app.Application::class)
class RoutineReceiversTest {
    private lateinit var app: Context
    private lateinit var store: RoutineSnapshotStore

    @Before
    fun setUp() {
        app = RuntimeEnvironment.getApplication()
        shadowOf(app as android.app.Application).grantPermissions(Manifest.permission.POST_NOTIFICATIONS)
        store = RoutineSnapshotStore(app)
    }

    private fun todayIn(tz: String = "UTC"): String = RoutineTimes.localDateIn(tz, System.currentTimeMillis()).toString()

    private fun futureTime(hoursAhead: Long, tz: String = "UTC"): String =
        RoutineTimes.localTimeIn(tz, System.currentTimeMillis() + hoursAhead * 3_600_000L)

    private fun routine(
        id: String = "r1",
        title: String = "Vitamin",
        times: List<String> = listOf(futureTime(2)),
        tz: String = "UTC",
        myMode: String = "inherit",
        defaultAlarmMode: String = "full_screen",
        sound: Boolean = true,
        vibrate: Boolean = true,
        notes: String? = "secret note",
        category: String = "medication",
    ) = RoutineDto(
        id = id,
        title = title,
        category = category,
        times = times,
        weekdays = (1..7).toList(),
        startDate = todayIn(tz),
        tz = tz,
        defaultAlarmMode = defaultAlarmMode,
        soundEnabled = sound,
        vibrateEnabled = vibrate,
        notes = notes,
        state = "active",
        myPreference = com.rferic.zero27apps.data.RoutinePreferenceDto(alarmMode = myMode),
    )

    private fun occurrence(
        date: String = todayIn(),
        time: String = futureTime(2),
        state: String = "pending",
    ) = RoutineOccurrenceDto(
        routineId = "r1",
        title = "Vitamin",
        category = "medication",
        date = date,
        time = time,
        scheduledAt = RoutineTimes.scheduledInstant(date, time, "UTC").toString(),
        state = state,
    )

    private fun save(routine: RoutineDto = routine(), occurrences: List<RoutineOccurrenceDto> = listOf(occurrence(time = routine.times.first()))) {
        store.write(
            RoutineSnapshot(
                routines = listOf(routine),
                today = RoutineTodayResponseDto(date = todayIn(), occurrences = occurrences),
                meUserId = "u1",
                meName = "Ana",
            ),
        )
    }

    @Test
    fun `boot reschedule receiver arms the next future take with RTC_WAKEUP`() {
        val soon = futureTime(2)
        save(routine(times = listOf(soon)))
        val alarmManager = app.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        val receiver = RoutineRescheduleReceiver()
        receiver.onReceive(app, Intent(Intent.ACTION_BOOT_COMPLETED))
        val shadow = shadowOf(alarmManager)
        val alarms = shadow.scheduledAlarms
        assertTrue("an alarm must be armed after boot", alarms.isNotEmpty())
        val next = alarms.minByOrNull { it.triggerAtTime }!!
        assertEquals(AlarmManager.RTC_WAKEUP, next.type)
        assertTrue(next.triggerAtTime > System.currentTimeMillis())
        val saved = store.read()
        assertTrue(saved.alarmQueue.isNotEmpty())
        assertEquals("r1", saved.alarmQueue.first().routineId)
    }

    @Test
    fun `time and timezone changes rebuild the queue from the snapshot`() {
        save(routine(times = listOf(futureTime(2))))
        val receiver = RoutineRescheduleReceiver()
        for (action in listOf(Intent.ACTION_TIME_CHANGED, Intent.ACTION_TIMEZONE_CHANGED, Intent.ACTION_DATE_CHANGED, Intent.ACTION_MY_PACKAGE_REPLACED, RoutineRescheduleReceiver.EXACT_ALARM_PERMISSION_CHANGED)) {
            receiver.onReceive(app, Intent(action))
        }
        val saved = store.read()
        assertTrue(saved.alarmQueue.isNotEmpty())
        assertTrue(saved.alarmQueue.first().triggerAtMs > System.currentTimeMillis())
    }

    @Test
    fun `alarm receiver posts the alarm with four actions on the sound and vibration channel`() {
        val time = futureTime(2)
        val routine = routine(times = listOf(time), sound = true, vibrate = true)
        save(routine)
        val intent = Intent(app, RoutineAlarmReceiver::class.java).apply {
            action = RoutineAlarmScheduler.ACTION_ALARM
            putExtra(RoutineAlarmScheduler.EXTRA_ROUTINE, "r1")
            putExtra(RoutineAlarmScheduler.EXTRA_DATE, todayIn())
            putExtra(RoutineAlarmScheduler.EXTRA_TIME, time)
        }
        RoutineAlarmReceiver().onReceive(app, intent)
        val manager = app.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        val notifications = shadowOf(manager).allNotifications
        assertEquals(1, notifications.size)
        val posted = notifications.single()
        assertEquals(RoutineChannels.ALARM_HIGH, posted.channelId)
        assertEquals("Vitamin", posted.extras.getCharSequence(Notification.EXTRA_TITLE)?.toString())
        val text = posted.extras.getCharSequence(Notification.EXTRA_TEXT)?.toString().orEmpty()
        assertTrue(text.contains("Medication & health"))
        assertFalse(text.contains("secret note"))
        assertEquals(4, posted.actions?.size ?: 0)
        val labels = posted.actions?.map { it.title.toString() }.orEmpty()
        assertTrue(labels.any { it.contains("Done") })
        assertTrue(labels.any { it.contains("Not done") })
        assertTrue(labels.any { it.contains("Snooze") })
        assertTrue(labels.any { it.contains("Dismiss") })
    }

    @Test
    fun `without exact alarm permission the next alarm falls back to inexact instead of failing`() {
        org.robolectric.shadows.ShadowAlarmManager.setCanScheduleExactAlarms(false)
        try {
            val soon = futureTime(2)
            save(routine(times = listOf(soon)))
            assertFalse(RoutineAlarmScheduler.capabilities(app).exactAlarmsAllowed)
            RoutineAlarmScheduler.scheduleNext(app, System.currentTimeMillis())
            val alarmManager = app.getSystemService(Context.ALARM_SERVICE) as AlarmManager
            val alarms = shadowOf(alarmManager).scheduledAlarms
            assertTrue("the inexact fallback must still arm an alarm", alarms.isNotEmpty())
            assertTrue(alarms.minByOrNull { it.triggerAtTime }!!.triggerAtTime > System.currentTimeMillis())
        } finally {
            org.robolectric.shadows.ShadowAlarmManager.setCanScheduleExactAlarms(true)
        }
    }

    @Test
    fun `full screen alarm carries a full screen intent only for the full screen launch mode`() {
        val routine = routine(times = listOf("09:00"))
        val full = RoutineNotifications.buildAlarm(
            context = app,
            routine = routine,
            date = todayIn(),
            time = "09:00",
            locale = "en",
            masked = false,
            launchMode = RoutineLaunchMode.FULL_SCREEN,
        )
        assertNotNull(full.fullScreenIntent)
        val headsUp = RoutineNotifications.buildAlarm(
            context = app,
            routine = routine,
            date = todayIn(),
            time = "09:00",
            locale = "en",
            masked = false,
            launchMode = RoutineLaunchMode.NOTIFICATION,
        )
        assertNull(headsUp.fullScreenIntent)
    }

    @Test
    fun `alarm receiver degrades channel by sound and vibration`() {
        val time = futureTime(2)
        save(routine(times = listOf(time), sound = false, vibrate = true))
        RoutineAlarmReceiver().onReceive(
            app,
            Intent(app, RoutineAlarmReceiver::class.java).apply {
                action = RoutineAlarmScheduler.ACTION_ALARM
                putExtra(RoutineAlarmScheduler.EXTRA_ROUTINE, "r1")
                putExtra(RoutineAlarmScheduler.EXTRA_DATE, todayIn())
                putExtra(RoutineAlarmScheduler.EXTRA_TIME, time)
            },
        )
        val manager = app.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        val posted = shadowOf(manager).allNotifications.single()
        assertEquals(RoutineChannels.ALARM_VIBRATE, posted.channelId)
    }

    @Test
    fun `alarm receiver with privacy on shows only the generic text`() {
        PrefsStringStore(app).put("privacy.masked", "true")
        val time = futureTime(2)
        save(routine(times = listOf(time), title = "Secret medication", category = "baby"))
        RoutineAlarmReceiver().onReceive(
            app,
            Intent(app, RoutineAlarmReceiver::class.java).apply {
                action = RoutineAlarmScheduler.ACTION_ALARM
                putExtra(RoutineAlarmScheduler.EXTRA_ROUTINE, "r1")
                putExtra(RoutineAlarmScheduler.EXTRA_DATE, todayIn())
                putExtra(RoutineAlarmScheduler.EXTRA_TIME, time)
            },
        )
        val manager = app.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        val posted = shadowOf(manager).allNotifications.single()
        assertEquals("Routines", posted.extras.getCharSequence(Notification.EXTRA_TITLE)?.toString())
        val text = posted.extras.getCharSequence(Notification.EXTRA_TEXT)?.toString().orEmpty()
        assertTrue(text.contains("A routine is due"))
        assertFalse(text.contains("Secret medication"))
        assertFalse(text.contains("secret note"))
        assertFalse(text.contains("Baby"))
    }

    @Test
    fun `alarm receiver does nothing when the personal preference is none`() {
        val time = futureTime(2)
        save(routine(times = listOf(time), myMode = "none", defaultAlarmMode = "full_screen"))
        RoutineAlarmReceiver().onReceive(
            app,
            Intent(app, RoutineAlarmReceiver::class.java).apply {
                action = RoutineAlarmScheduler.ACTION_ALARM
                putExtra(RoutineAlarmScheduler.EXTRA_ROUTINE, "r1")
                putExtra(RoutineAlarmScheduler.EXTRA_DATE, todayIn())
                putExtra(RoutineAlarmScheduler.EXTRA_TIME, time)
            },
        )
        val manager = app.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        assertTrue(shadowOf(manager).allNotifications.isEmpty())
    }

    @Test
    fun `action receiver marks done locally with actor and marked_at and queues the action`() {
        val time = futureTime(2)
        save(routine(times = listOf(time)))
        val intent = Intent(app, RoutineActionReceiver::class.java).apply {
            action = RoutineActionReceiver.ACTION
            putExtra(RoutineActionReceiver.EXTRA_ROUTINE, "r1")
            putExtra(RoutineActionReceiver.EXTRA_DATE, todayIn())
            putExtra(RoutineActionReceiver.EXTRA_TIME, time)
            putExtra(RoutineActionReceiver.EXTRA_ACTION, "done")
        }
        RoutineActionReceiver().onReceive(app, intent)
        val snapshot = store.read()
        val row = snapshot.occurrence("r1", todayIn(), time)
        assertEquals("done", row?.state)
        assertEquals("u1", row?.resolvedBy)
        assertEquals("Ana", row?.resolvedByName)
        assertNotNull(row?.resolvedAt)
        val queued = snapshot.queue.single()
        assertEquals(QueuedRoutineAction.RESOLVE, queued.kind)
        assertEquals("done", queued.state)
        assertNotNull(queued.markedAt)
        assertNotNull(queued.id)
        // The next alarm queue no longer contains the resolved take.
        assertTrue(snapshot.alarmQueue.none { it.time == time && it.date == todayIn() })
    }

    @Test
    fun `action receiver snoozes up to the limit and then ignores the fourth tap`() {
        val time = futureTime(2)
        save(routine(times = listOf(time)))
        repeat(4) {
            RoutineActionReceiver().onReceive(
                app,
                Intent(app, RoutineActionReceiver::class.java).apply {
                    action = RoutineActionReceiver.ACTION
                    putExtra(RoutineActionReceiver.EXTRA_ROUTINE, "r1")
                    putExtra(RoutineActionReceiver.EXTRA_DATE, todayIn())
                    putExtra(RoutineActionReceiver.EXTRA_TIME, time)
                    putExtra(RoutineActionReceiver.EXTRA_ACTION, "snooze")
                },
            )
        }
        val snapshot = store.read()
        val row = snapshot.occurrence("r1", todayIn(), time)
        assertEquals(3, row?.my?.snoozeCount)
        assertEquals("pending", row?.state)
        assertEquals(3, snapshot.queue.count { it.kind == QueuedRoutineAction.SNOOZE })
        assertNotNull(row?.my?.snoozedUntil)
        assertTrue(snapshot.alarmQueue.any { it.snoozed && it.time == time })
    }

    @Test
    fun `action receiver dismiss closes the alert for me and keeps the take pending`() {
        val time = futureTime(2)
        save(routine(times = listOf(time)))
        RoutineActionReceiver().onReceive(
            app,
            Intent(app, RoutineActionReceiver::class.java).apply {
                action = RoutineActionReceiver.ACTION
                putExtra(RoutineActionReceiver.EXTRA_ROUTINE, "r1")
                putExtra(RoutineActionReceiver.EXTRA_DATE, todayIn())
                putExtra(RoutineActionReceiver.EXTRA_TIME, time)
                putExtra(RoutineActionReceiver.EXTRA_ACTION, "dismiss")
            },
        )
        val snapshot = store.read()
        val row = snapshot.occurrence("r1", todayIn(), time)
        assertEquals("pending", row?.state)
        assertNotNull(row?.my?.dismissedAt)
        assertEquals(QueuedRoutineAction.DISMISS, snapshot.queue.single().kind)
        assertTrue(snapshot.alarmQueue.none { it.time == time && it.date == todayIn() })
    }

    @Test
    fun `action receiver cancels the notification it was opened from`() {
        val time = futureTime(2)
        save(routine(times = listOf(time)))
        val manager = app.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        val id = RoutineNotifications.notificationId("r1", todayIn(), time)
        RoutineNotifications.showAlarm(
            app,
            routine(times = listOf(time)),
            todayIn(),
            time,
            "en",
            masked = false,
            launchMode = RoutineLaunchMode.NOTIFICATION,
        )
        assertEquals(1, shadowOf(manager).allNotifications.size)
        RoutineActionReceiver().onReceive(
            app,
            Intent(app, RoutineActionReceiver::class.java).apply {
                action = RoutineActionReceiver.ACTION
                putExtra(RoutineActionReceiver.EXTRA_ROUTINE, "r1")
                putExtra(RoutineActionReceiver.EXTRA_DATE, todayIn())
                putExtra(RoutineActionReceiver.EXTRA_TIME, time)
                putExtra(RoutineActionReceiver.EXTRA_ACTION, "done")
                putExtra(RoutineActionReceiver.EXTRA_NOTIFICATION, id)
            },
        )
        assertNull(shadowOf(manager).getNotification(id))
    }
}
