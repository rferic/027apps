package com.rferic.zero27apps.ui.screens

import com.rferic.zero27apps.data.TodoTaskDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * What each edge of a compact card offers, decided without Compose. The server
 * still owns the rules; these tests keep the card from sending a tap that can
 * only fail.
 */
class TodoTaskAffordancesTest {
    private val me = "11111111-1111-4111-8111-111111111111"
    private val other = "22222222-2222-4222-8222-222222222222"

    private fun task(
        title: String,
        state: String = "pending",
        assigneeId: String? = null,
    ) = TodoTaskDto(
        id = title,
        groupId = "group",
        title = title,
        assigneeId = assigneeId,
        state = state,
    )

    @Test
    fun `a free pending task is taken and may be deleted, not completed`() {
        val offers = todoAffordances(task("libre"), me)
        assertEquals(TodoPrimaryAction.CLAIM, offers.primary)
        assertFalse(offers.stateEnabled)
        assertFalse(offers.swipeDone)
        assertTrue(offers.swipeDelete)
    }

    @Test
    fun `my pending task completes from the left and by swiping right`() {
        val offers = todoAffordances(task("mía", assigneeId = me), me)
        assertEquals(TodoPrimaryAction.NONE, offers.primary)
        assertTrue(offers.stateEnabled)
        assertTrue(offers.swipeDone)
        assertTrue(offers.swipeDelete)
    }

    @Test
    fun `somebody else's pending task is requested, never completed or deleted`() {
        val offers = todoAffordances(task("suya", assigneeId = other), me)
        assertEquals(TodoPrimaryAction.REQUEST, offers.primary)
        assertFalse(offers.stateEnabled)
        assertFalse(offers.swipeDone)
        assertFalse(offers.swipeDelete)
    }

    @Test
    fun `my done task undoes from the left and can be swiped away`() {
        val offers = todoAffordances(task("hecha", state = "done", assigneeId = me), me)
        assertEquals(TodoPrimaryAction.NONE, offers.primary)
        assertTrue(offers.stateEnabled)
        assertFalse(offers.swipeDone)
        // Done tasks are history, but their holder may still delete them.
        assertTrue(offers.swipeDelete)
    }

    @Test
    fun `a done task of somebody else offers nothing`() {
        val offers = todoAffordances(task("hecha", state = "done", assigneeId = other), me)
        assertEquals(TodoPrimaryAction.NONE, offers.primary)
        assertFalse(offers.stateEnabled)
        assertFalse(offers.swipeDone)
        assertFalse(offers.swipeDelete)
    }

    @Test
    fun `without a known user nothing is mine, but a free task is still takeable`() {
        val free = todoAffordances(task("libre"), null)
        assertEquals(TodoPrimaryAction.CLAIM, free.primary)
        assertTrue(free.swipeDelete)

        val held = todoAffordances(task("suya", assigneeId = me), null)
        assertEquals(TodoPrimaryAction.REQUEST, held.primary)
        assertFalse(held.stateEnabled)
    }
}
