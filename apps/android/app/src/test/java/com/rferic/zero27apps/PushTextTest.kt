package com.rferic.zero27apps

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class PushTextTest {
    private val data = mapOf(
        "description" to "Cena",
        "group" to "Casa",
        "actor" to "Ana",
        "amount" to "2000",
        "currency" to "EUR",
    )

    @Test
    fun `shows the amount when amounts are visible`() {
        val text = PushText.body(data, masked = false, locale = "es", fallback = "Novedad")
        assertEquals(true, text.contains("Cena"))
        assertEquals(true, text.contains("Casa"))
        assertEquals(true, text.contains("20"))
    }

    @Test
    fun `hides the amount when the privacy switch is on`() {
        val text = PushText.body(data, masked = true, locale = "es", fallback = "Novedad")
        assertEquals(false, text.contains("20,00"))
        assertEquals(true, text.contains("Cena"))
    }

    @Test
    fun `falls back to the localized sentence without context`() {
        assertEquals("Novedad", PushText.body(emptyMap(), masked = false, locale = "es", fallback = "Novedad"))
    }

    // The notification has to say what is being asked for: a bare "New
    // invitation request" left the administrator guessing which row it meant.
    @Test
    fun `invitation request names the seat count and never the asker`() {
        val data = mapOf("key" to "push.invitation_requested", "module" to "027apps", "seats" to "2")
        assertEquals(
            "Solicitud de 2 invitaciones",
            PushText.body(data, masked = false, locale = "es", fallback = "Novedad"),
        )
        assertEquals(
            "Request for 2 invitations",
            PushText.body(data, masked = false, locale = "en", fallback = "Novedad"),
        )
        assertEquals(
            "Solicitud de 1 invitación",
            PushText.body(data + ("seats" to "1"), masked = false, locale = "es", fallback = "Novedad"),
        )
        assertEquals(
            false,
            PushText.body(data + ("actor" to "Eric"), masked = false, locale = "es", fallback = "Novedad").contains("Eric"),
        )
    }

    @Test
    fun `an invitation push without a seat count keeps the generic sentence`() {
        val data = mapOf("key" to "push.invitation_requested", "module" to "027apps")
        assertEquals(
            "Nueva solicitud de invitación",
            PushText.body(data, masked = false, locale = "es", fallback = "Novedad"),
        )
    }

    @Test
    fun `resolved push distinguishes approved from rejected and names granted seats`() {
        val approved = mapOf(
            "key" to "push.invitation_request_resolved",
            "module" to "027apps",
            "state" to "approved",
            "seats" to "3",
        )
        val rejected = mapOf(
            "key" to "push.invitation_request_resolved",
            "module" to "027apps",
            "state" to "rejected",
            "seats" to "3",
        )
        assertEquals(
            "Solicitud aprobada · 3 plazas",
            PushText.body(approved, masked = false, locale = "es", fallback = "Novedad"),
        )
        assertEquals("Solicitud rechazada", PushText.body(rejected, masked = false, locale = "es", fallback = "Novedad"))
    }

    @Test
    fun `an expense push still renders amount and description`() {
        val text = PushText.body(data, masked = false, locale = "es", fallback = "Novedad")
        assertEquals(true, text.contains("Cena"))
        assertEquals(true, text.contains("20"))
    }

    @Test
    fun `the module is called NotNow on the lock screen`() {
        assertEquals("NotNow", PushText.title("todo"))
    }

    @Test
    fun `a NotNow push names the task, the group and who acted`() {
        val created = mapOf(
            "key" to "push.todo_task_created",
            "module" to "todo",
            "description" to "Sacar la basura",
            "group" to "Casa",
            "actor" to "Luis",
        )
        assertEquals(
            "Luis añadió «Sacar la basura» · Casa",
            PushText.body(created, masked = false, locale = "es", fallback = "Novedad"),
        )
        assertEquals(
            "Luis added «Sacar la basura» · Casa",
            PushText.body(created, masked = false, locale = "en", fallback = "Novedad"),
        )
    }

    @Test
    fun `a request push asks for the task and a resolved one answers`() {
        val request = mapOf(
            "key" to "push.todo_request_created",
            "module" to "todo",
            "description" to "Comprar para la semana",
            "group" to "Demo family",
            "actor" to "Eric RF",
        )
        assertEquals(
            "Eric RF pide «Comprar para la semana»",
            PushText.body(request, masked = false, locale = "es", fallback = "Novedad"),
        )
        assertEquals(
            "«Comprar para la semana» sigue con quien la tenía",
            PushText.body(
                request + mapOf("key" to "push.todo_request_resolved", "state" to "denied"),
                masked = false,
                locale = "es",
                fallback = "Novedad",
            ),
        )
    }

    @Test
    fun `a push without an actor drops that part instead of a dangling separator`() {
        val overdue = mapOf(
            "key" to "push.todo_task_overdue",
            "module" to "todo",
            "description" to "Pagar la luz",
            "group" to "Casa",
        )
        assertEquals(
            "«Pagar la luz» está vencida · Casa",
            PushText.body(overdue, masked = false, locale = "es", fallback = "Novedad"),
        )
    }

    // Spec 2026-11-29 §3: the planned day has its own sentence, in nine languages.
    @Test
    fun `a Finances missing-statement push names bank, group and month in nine languages`() {
        val data = mapOf(
            "key" to "push.finances_statement_missing",
            "module" to "finances",
            "description" to "Nómina",
            "group" to "Familia",
            "month" to "2026-11",
        )
        assertEquals(
            "Falta el extracto de noviembre 2026: Nómina · Familia",
            PushText.body(data, masked = false, locale = "es", fallback = "Novedad"),
        )
        assertEquals(
            "Missing November 2026 statement: Nómina · Familia",
            PushText.body(data, masked = false, locale = "en", fallback = "News"),
        )
        for (locale in listOf("es", "en", "ca", "gl", "eu", "pt", "fr", "it", "de")) {
            val text = PushText.body(data, masked = false, locale = locale, fallback = "News")
            assertTrue(locale, text.contains("Nómina"))
            assertTrue(locale, text.contains("Familia"))
            assertTrue(locale, text.contains("2026"))
            assertTrue(locale, !text.contains("{month}") && !text.contains("{bank}"))
        }
        // No amounts take part, so the privacy eye leaves the sentence intact.
        assertEquals(
            "Missing November 2026 statement: Nómina · Familia",
            PushText.body(data, masked = true, locale = "en", fallback = "News"),
        )
    }

    @Test
    fun `a planned push names the task and the group in each language`() {
        val planned = mapOf(
            "key" to "push.todo_task_planned",
            "module" to "todo",
            "description" to "Llamar al seguro",
            "group" to "Casa",
        )
        assertEquals(
            "«Llamar al seguro» toca hoy · Casa",
            PushText.body(planned, masked = false, locale = "es", fallback = "Novedad"),
        )
        // The holder's variant is the same sentence: the recipient differs, not the copy.
        assertEquals(
            "«Llamar al seguro» is planned for today · Casa",
            PushText.body(
                planned + mapOf("key" to "push.todo_task_planned_assigned"),
                masked = false,
                locale = "en",
                fallback = "News",
            ),
        )
        assertEquals(
            "«Llamar al seguro» ist heute dran · Casa",
            PushText.body(planned, masked = false, locale = "de", fallback = "Neu"),
        )
    }
}
