package com.rferic.zero27apps.ui.screens

import com.rferic.zero27apps.data.TodoGroupDto
import com.rferic.zero27apps.data.TodoTaskDto
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.IOException

/**
 * The two pushes of sprint 19's QA closure: a launch that names a group before
 * the list has loaded, and the "mine"/planned filters of the group screen.
 * Both decisions are pure (or a suspend function over two lambdas), so they are
 * tested without Compose: the UI only draws what these return.
 */
class TodoLaunchTest {
    private val casa = TodoGroupDto(id = "g1", name = "Casa")

    @Test
    fun `a cold start asks the api for the group the push names`() = runTest {
        var fetched: String? = null
        val group = resolveLaunchGroup(
            id = "g1",
            // The first frame: loadGroups() has not answered yet, so the list is empty.
            known = { null },
            fetch = { fetched = it; casa },
        )

        assertEquals("g1", fetched)
        assertEquals(casa, group)
    }

    @Test
    fun `the loaded list answers without a request`() = runTest {
        var fetched = false
        val group = resolveLaunchGroup(
            id = "g1",
            known = { casa },
            fetch = { fetched = true; null },
        )

        assertEquals(casa, group)
        assertEquals(false, fetched)
    }

    @Test
    fun `an id the api does not know opens nothing`() = runTest {
        assertNull(resolveLaunchGroup(id = "gone", known = { null }, fetch = { null }))
    }

    @Test
    fun `a lost network does not crash the launch, it just opens no group`() = runTest {
        assertNull(
            resolveLaunchGroup(id = "g1", known = { null }, fetch = { throw IOException("offline") }),
        )
    }
}

class TodoFilterTest {
    private fun task(id: String, done: Boolean, mine: Boolean = false) = TodoTaskDto(
        id = id,
        groupId = "g1",
        title = id,
        assigneeId = if (mine) "u1" else null,
        state = if (done) "done" else "pending",
    )

    @Test
    fun `each tab shows only its own tasks`() {
        val tasks = listOf(task("a", done = false), task("b", done = true), task("c", done = false))
        assertEquals(listOf("a", "c"), visibleTasks(tasks, onlyDone = false).map { it.id })
        assertEquals(listOf("b"), visibleTasks(tasks, onlyDone = true).map { it.id })
        assertTrue(visibleTasks(emptyList(), onlyDone = false).isEmpty())
    }

    @Test
    fun `the api filters and the tab compose`() {
        // What the server returns for assignee=me: the tab still splits it.
        val filtered = listOf(task("a", done = false, mine = true), task("b", done = true, mine = true))
        assertEquals(listOf("a"), visibleTasks(filtered, onlyDone = false).map { it.id })
        assertEquals(listOf("b"), visibleTasks(filtered, onlyDone = true).map { it.id })
    }
}
