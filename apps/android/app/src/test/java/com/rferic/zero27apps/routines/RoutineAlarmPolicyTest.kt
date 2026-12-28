package com.rferic.zero27apps.routines

import com.rferic.zero27apps.data.RoutineDto
import com.rferic.zero27apps.ui.i18n.routineStrings
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class RoutineAlarmPolicyTest {
    @Test
    fun `effective alarm mode is the personal override or the routine default`() {
        assertEquals(RoutineAlarmMode.FULL_SCREEN, RoutineAlarmPolicy.effectiveMode("inherit", "full_screen"))
        assertEquals(RoutineAlarmMode.NOTIFICATION, RoutineAlarmPolicy.effectiveMode("inherit", "notification"))
        assertEquals(RoutineAlarmMode.NONE, RoutineAlarmPolicy.effectiveMode("inherit", "none"))
        assertEquals(RoutineAlarmMode.NONE, RoutineAlarmPolicy.effectiveMode("none", "full_screen"))
        assertEquals(RoutineAlarmMode.NOTIFICATION, RoutineAlarmPolicy.effectiveMode("notification", "full_screen"))
        assertEquals(RoutineAlarmMode.FULL_SCREEN, RoutineAlarmPolicy.effectiveMode("full_screen", "none"))
        assertEquals(RoutineAlarmMode.FULL_SCREEN, RoutineAlarmPolicy.effectiveMode(null, null))
    }

    @Test
    fun `missing permissions degrade without blocking`() {
        val all = RoutineAlarmCapabilities(notificationsAllowed = true, exactAlarmsAllowed = true, fullScreenAllowed = true)
        assertEquals(RoutineLaunchMode.FULL_SCREEN, RoutineAlarmPolicy.launchMode(RoutineAlarmMode.FULL_SCREEN, all))
        assertEquals(RoutineLaunchMode.NOTIFICATION, RoutineAlarmPolicy.launchMode(RoutineAlarmMode.NOTIFICATION, all))
        assertEquals(RoutineLaunchMode.NONE, RoutineAlarmPolicy.launchMode(RoutineAlarmMode.NONE, all))

        // Full-screen denied: the alarm degrades to heads-up.
        val noFull = all.copy(fullScreenAllowed = false)
        assertEquals(RoutineLaunchMode.NOTIFICATION, RoutineAlarmPolicy.launchMode(RoutineAlarmMode.FULL_SCREEN, noFull))

        // Notifications denied: nothing can be shown, even for full-screen.
        val noNotifications = all.copy(notificationsAllowed = false)
        assertEquals(RoutineLaunchMode.NONE, RoutineAlarmPolicy.launchMode(RoutineAlarmMode.FULL_SCREEN, noNotifications))
        assertEquals(RoutineLaunchMode.NONE, RoutineAlarmPolicy.launchMode(RoutineAlarmMode.NOTIFICATION, noNotifications))
    }

    @Test
    fun `exact alarms are used before Android 12 and only with permission after`() {
        assertTrue(RoutineAlarmPolicy.useExactAlarm(26, false))
        assertTrue(RoutineAlarmPolicy.useExactAlarm(30, false))
        assertTrue(RoutineAlarmPolicy.useExactAlarm(31, true))
        assertFalse(RoutineAlarmPolicy.useExactAlarm(31, false))
        assertFalse(RoutineAlarmPolicy.useExactAlarm(35, false))
    }

    @Test
    fun `four fixed alarm channels match sound and vibration`() {
        assertEquals(RoutineChannels.ALARM_HIGH, RoutineAlarmPolicy.channelId(true, true))
        assertEquals(RoutineChannels.ALARM_SOUND, RoutineAlarmPolicy.channelId(true, false))
        assertEquals(RoutineChannels.ALARM_VIBRATE, RoutineAlarmPolicy.channelId(false, true))
        assertEquals(RoutineChannels.ALARM_SILENT, RoutineAlarmPolicy.channelId(false, false))
        assertEquals(4, RoutineChannels.alarmChannels.size)
        assertEquals("routines_courtesy", RoutineChannels.COURTESY)
    }

    @Test
    fun `alarm copy hides title and category with privacy and never includes notes`() {
        val routine = RoutineDto(
            id = "r1",
            title = "Medication",
            category = "medication",
            notes = "Secret dose 3 pills",
            tz = "Europe/Madrid",
        )
        val masked = RoutineNotifications.alarmCopy(routine, "09:00", "es", masked = true)
        assertEquals("Routines", masked.title)
        assertEquals("09:00 · Una rutina toca", masked.text)
        assertFalse(masked.text.contains("Medication"))
        assertFalse(masked.text.contains("Medicación"))
        assertFalse(masked.text.contains("Secret"))

        val visible = RoutineNotifications.alarmCopy(routine, "09:00", "es", masked = false)
        assertEquals("Medication", visible.title)
        assertEquals("09:00 · Medicación / salud", visible.text)
        assertFalse(visible.text.contains("Secret"))
    }

    @Test
    fun `courtesy copy composes actor, state and title in every locale and never notes`() {
        val data = mapOf(
            "actor_name" to "Marta",
            "state" to "skipped",
            "title" to "Vitamin",
            "time" to "09:00",
            "notes" to "must never show",
        )
        val es = RoutineNotifications.courtesyCopy(data, "es", masked = false)
        assertEquals("Routines · 09:00", es.title)
        assertEquals("Marta la marcó como no hecha — Vitamin", es.body)
        val en = RoutineNotifications.courtesyCopy(data, "en", masked = false)
        assertEquals("Marta marked it as not done — Vitamin", en.body)
        assertFalse(en.body.contains("must never"))
        val masked = RoutineNotifications.courtesyCopy(data, "es", masked = true)
        assertEquals("Routines · 09:00", masked.title)
        assertEquals("Una rutina se ha actualizado", masked.body)
        assertFalse(masked.body.contains("Marta"))
        assertFalse(masked.body.contains("Vitamin"))
    }

    @Test
    fun `every locale carries all routine strings and the shared courtesy templates`() {
        val english = routineStrings("en")
        for (locale in listOf("en", "es", "ca", "gl", "eu", "pt", "fr", "it", "de")) {
            val strings = routineStrings(locale)
            assertEquals("missing keys in $locale", english.keys, strings.keys)
            for ((key, value) in strings) {
                assertTrue("$locale.$key is blank", value.isNotBlank())
            }
        }
        assertEquals("Routines", routineStrings("eu")["routinesTitle"])
        assertEquals("Una rutina toca", routineStrings("es")["routinesAlarmGeneric"])
        assertEquals("Erroutina bat duzu orain", routineStrings("eu")["routinesAlarmGeneric"])
        assertEquals("{name} l'a marquée comme faite", routineStrings("fr")["routinesMarkedDone"])
        assertEquals("{name} hat sie als nicht erledigt markiert", routineStrings("de")["routinesMarkedSkipped"])
    }
}
