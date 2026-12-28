package com.rferic.zero27apps.routines

import android.Manifest
import android.app.Notification
import android.app.NotificationManager
import android.content.Context
import com.google.firebase.messaging.RemoteMessage
import com.rferic.zero27apps.PushMessagingService
import com.rferic.zero27apps.data.RoutineDto
import com.rferic.zero27apps.data.RoutineOccurrenceDto
import com.rferic.zero27apps.data.RoutineTodayResponseDto
import com.rferic.zero27apps.prefs.PrefsStringStore
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

/** FCM handling: `routines.take` is ignored on Android; `routines.courtesy` shows and cancels the local alert. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], application = android.app.Application::class)
class RoutinePushTest {
    private lateinit var app: Context
    private lateinit var store: RoutineSnapshotStore

    @Before
    fun setUp() {
        app = RuntimeEnvironment.getApplication()
        shadowOf(app as android.app.Application).grantPermissions(Manifest.permission.POST_NOTIFICATIONS)
        store = RoutineSnapshotStore(app)
    }

    private fun message(data: Map<String, String>): RemoteMessage =
        RemoteMessage.Builder("sender").setData(data).build()

    private fun notifications(): List<Notification> {
        val manager = app.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        return shadowOf(manager).allNotifications
    }

    private fun seedTake() {
        val today = RoutineTimes.localDateIn("UTC", System.currentTimeMillis()).toString()
        val time = RoutineTimes.localTimeIn("UTC", System.currentTimeMillis() + 3_600_000)
        store.write(
            RoutineSnapshot(
                routines = listOf(
                    RoutineDto(
                        id = "r1",
                        title = "Vitamin",
                        category = "medication",
                        times = listOf(time),
                        startDate = today,
                        tz = "UTC",
                    ),
                ),
                today = RoutineTodayResponseDto(
                    date = today,
                    occurrences = listOf(
                        RoutineOccurrenceDto(
                            routineId = "r1",
                            title = "Vitamin",
                            category = "medication",
                            date = today,
                            time = time,
                            scheduledAt = RoutineTimes.scheduledInstant(today, time, "UTC").toString(),
                            state = "pending",
                        ),
                    ),
                ),
                meUserId = "u1",
                meName = "Ana",
            ),
        )
        val manager = app.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        RoutineNotifications.ensureChannels(app)
        RoutineNotifications.showAlarm(
            app,
            RoutineDto(id = "r1", title = "Vitamin", category = "medication", times = listOf(time), startDate = today, tz = "UTC"),
            today,
            time,
            "en",
            masked = false,
            launchMode = RoutineLaunchMode.NOTIFICATION,
        )
        assertTrue(shadowOf(manager).allNotifications.isNotEmpty())
    }

    @Test
    fun `routines take push is ignored on Android because the local alarm is authoritative`() {
        seedTake()
        val before = notifications().size
        val service = Robolectric.buildService(PushMessagingService::class.java).get()
        service.onMessageReceived(
            message(
                mapOf(
                    "key" to "push.routines_take",
                    "module" to "routines",
                    "resource_id" to "r1",
                    "title" to "Vitamin",
                    "time" to "09:00",
                ),
            ),
        )
        assertEquals("routines.take must not add a notification", before, notifications().size)
    }

    @Test
    fun `routines courtesy push shows on the courtesy channel and cancels the local take alarm`() {
        seedTake()
        val today = RoutineTimes.localDateIn("UTC", System.currentTimeMillis()).toString()
        val time = RoutineTimes.localTimeIn("UTC", System.currentTimeMillis() + 3_600_000)
        val service = Robolectric.buildService(PushMessagingService::class.java).get()
        service.onMessageReceived(
            message(
                mapOf(
                    "key" to "push.routines_courtesy",
                    "module" to "routines",
                    "routine_id" to "r1",
                    "title" to "Vitamin",
                    "date" to today,
                    "time" to time,
                    "state" to "done",
                    "actor_name" to "Marta",
                ),
            ),
        )
        val list = notifications()
        val courtesy = list.first { it.channelId == RoutineChannels.COURTESY }
        assertEquals("Routines · $time", courtesy.extras.getCharSequence(Notification.EXTRA_TITLE)?.toString())
        val body = courtesy.extras.getCharSequence(Notification.EXTRA_TEXT)?.toString().orEmpty()
        assertTrue(body.contains("Marta"))
        assertTrue(body.contains("marked it as done"))
        assertTrue(body.contains("Vitamin"))
        // The local alarm notification and the take state were refreshed.
        val snapshot = store.read()
        assertEquals("done", snapshot.occurrence("r1", today, time)?.state)
        assertEquals("Marta", snapshot.occurrence("r1", today, time)?.resolvedByName)
        assertTrue(snapshot.alarmQueue.none { it.routineId == "r1" && it.date == today && it.time == time })
    }

    @Test
    fun `courtesy push with privacy on shows the generic updated sentence`() {
        PrefsStringStore(app).put("privacy.masked", "true")
        val service = Robolectric.buildService(PushMessagingService::class.java).get()
        service.onMessageReceived(
            message(
                mapOf(
                    "key" to "push.routines_courtesy",
                    "module" to "routines",
                    "routine_id" to "r1",
                    "title" to "Secret",
                    "date" to "2026-06-15",
                    "time" to "09:00",
                    "state" to "skipped",
                    "actor_name" to "Marta",
                ),
            ),
        )
        val courtesy = notifications().first { it.channelId == RoutineChannels.COURTESY }
        val body = courtesy.extras.getCharSequence(Notification.EXTRA_TEXT)?.toString().orEmpty()
        assertEquals("A routine has been updated", body)
        assertFalse(body.contains("Marta"))
        assertFalse(body.contains("Secret"))
    }
}
