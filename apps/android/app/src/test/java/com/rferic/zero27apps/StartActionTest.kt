package com.rferic.zero27apps

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class StartActionTest {
    @Test
    fun `invite opens the invitation screen`() {
        assertEquals(StartTarget.INVITE, StartAction.targetOf("invite"))
    }

    @Test
    fun `owe actions open the owe-no module`() {
        assertEquals(StartTarget.OWE_EXPENSE, StartAction.targetOf("owe_expense"))
        assertEquals(StartTarget.OWE_GROUP, StartAction.targetOf("owe_group"))
    }

    @Test
    fun `a Finances reminder opens the Finances module on its group`() {
        assertEquals(StartTarget.FINANCES_GROUP, StartAction.targetOf("finances_group"))
        assertTrue("a push tap must reach the Finances group", "finances_group" in StartAction.accepted)
    }

    @Test
    fun `a date reminder opens the dates module on the named event`() {
        assertEquals(StartTarget.DATE_EVENT, StartAction.targetOf("date_event"))
        assertTrue("the date event action must reach the dates screen", "date_event" in StartAction.accepted)
    }

    @Test
    fun `a dates reminder push launches the dates event it names`() {
        val launch = StartAction.pushLaunch(
            mapOf(
                "key" to "push.dates_reminder",
                "module" to "dates",
                "resource_id" to "ev-1",
                "title" to "Dentist",
            ),
        )
        assertEquals("date_event", launch.start)
        assertEquals("ev-1", launch.event)
        assertNull(launch.group)
    }

    @Test
    fun `other pushes keep their existing launch targets`() {
        assertEquals("invite", StartAction.pushLaunch(mapOf("key" to "push.invitation_requested")).start)
        val todo = StartAction.pushLaunch(mapOf("key" to "push.todo_task_created", "target" to "g-1"))
        assertEquals("todo_group", todo.start)
        assertEquals("g-1", todo.group)
        assertNull(todo.event)
        val owe = StartAction.pushLaunch(mapOf("key" to "push.expense_created", "target" to "g-2"))
        assertEquals("owe_group", owe.start)
        assertEquals("g-2", owe.group)
        val finances = StartAction.pushLaunch(mapOf("key" to "push.finances_statement_missing", "target" to "g-3"))
        assertEquals("finances_group", finances.start)
        assertEquals("g-3", finances.group)
        assertNull(finances.event)
    }

    @Test
    fun `unknown and missing actions are not recognized`() {
        assertNull(StartAction.targetOf("modules"))
        assertNull(StartAction.targetOf("settings"))
        assertNull(StartAction.targetOf(null))
        assertNull(StartAction.targetOf("not-an-action"))
    }

    @Test
    fun `the invitation action is accepted and forwarded by the activity`() {
        assertTrue("a push tap must reach the invitation screen", "invite" in StartAction.accepted)
    }
}
