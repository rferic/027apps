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
 * the list has loaded, and the «Mostrar finalizadas» rule the group and «Mis
 * tareas» lists share. Both decisions are pure (or a suspend function over two
 * lambdas), so they are tested without Compose: the UI only draws what these
 * return.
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

class TodoMoveTest {
    @Test
    fun `an item moves to the arrow's row and the rest keep their order`() {
        assertEquals(listOf("b", "a", "c"), moved(listOf("a", "b", "c"), 0, 1))
        assertEquals(listOf("a", "c", "b"), moved(listOf("a", "b", "c"), 2, 1))
    }

    @Test
    fun `moving nowhere or out of range changes nothing`() {
        assertEquals(listOf("a", "b", "c"), moved(listOf("a", "b", "c"), 1, 1))
        assertEquals(listOf("a", "b", "c"), moved(listOf("a", "b", "c"), 0, 3))
        assertEquals(listOf("a", "b", "c"), moved(listOf("a", "b", "c"), -1, 1))
    }
}

class TodoFilterTest {
    private fun task(id: String, done: Boolean) = TodoTaskDto(
        id = id,
        groupId = "g1",
        title = id,
        state = if (done) "done" else "pending",
    )

    @Test
    fun `done is hidden by default`() {
        val tasks = listOf(task("a", done = false), task("b", done = true), task("c", done = false))
        assertEquals(listOf("a", "c"), visibleTasks(tasks, showDone = false).map { it.id })
        assertTrue(visibleTasks(emptyList(), showDone = false).isEmpty())
    }

    @Test
    fun `a task just completed stays on screen where it was, until it is let go`() {
        val tasks = listOf(task("a", done = false), task("b", done = false), task("c", done = false))
        val flipped = withDone(tasks, "b", done = true)

        // The card keeps its place while its green is seen; the next one is hidden.
        assertEquals(listOf("a", "b", "c"), visibleTasks(flipped, showDone = false, keepDone = setOf("b")).map { it.id })
        // Once the caller drops its id, the row leaves like any other done one.
        assertEquals(listOf("a", "c"), visibleTasks(flipped, showDone = false).map { it.id })
    }

    @Test
    fun `undoing flips only that task back`() {
        val tasks = listOf(task("a", done = false), task("b", done = true))
        assertEquals("pending", withDone(tasks, "b", done = false).first { it.id == "b" }.state)
        assertEquals("done", withDone(tasks, "b", done = true).first { it.id == "b" }.state)
    }

    @Test
    fun `showing done keeps every task in the list's own order, never resorting`() {
        val tasks = listOf(
            task("a", done = false),
            task("b", done = true),
            task("c", done = false),
            task("d", done = true),
        )
        // A card that changes state stays where it is: no jump under the finger.
        assertEquals(listOf("a", "b", "c", "d"), visibleTasks(tasks, showDone = true).map { it.id })
    }
}
