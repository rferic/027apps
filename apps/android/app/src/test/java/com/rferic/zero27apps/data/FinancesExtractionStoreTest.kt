package com.rferic.zero27apps.data

import android.app.Application
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], application = Application::class)
class FinancesExtractionStoreTest {
    private fun plan() = FinancesExtractionPlanDto(
        mode = "chunked",
        extractionId = "e1",
        planToken = "plan-token",
        expiresAt = "2099-01-01T00:00:00.000Z",
        chunkCount = 2,
        chunks = listOf(
            FinancesExtractionPlanChunkDto(0, "chunk-0"),
            FinancesExtractionPlanChunkDto(1, "chunk-1"),
        ),
    )

    private fun part(index: Int) = FinancesExtractionPartResultDto(
        index = index,
        outcome = JsonObject(mapOf("answers" to JsonPrimitive("ok-$index"))),
        partToken = "part-$index",
    )

    @Test
    fun `saves a job with plan and part checkpoints and clears it`() {
        val app = RuntimeEnvironment.getApplication()
        val store = FinancesExtractionStore(app, "user-extraction-store")
        val bytes = "Concepto;Fecha;Importe;Saldo\nA;01/09/2026;-1.00;0.00".toByteArray()

        store.begin("a1", "b1", "extracto.csv", "text/csv", bytes)
        store.savePlan(plan())
        store.saveParts(listOf(part(0)))

        val loaded = store.load()
        assertNotNull(loaded)
        assertEquals("a1", loaded!!.meta.accountId)
        assertEquals("b1", loaded.meta.bankAccountId)
        assertEquals("extracto.csv", loaded.meta.fileName)
        assertArrayEquals(bytes, loaded.fileBytes)
        assertEquals(2, loaded.plan?.chunkCount)
        assertEquals(listOf(0), loaded.parts.map { it.index })
        assertEquals("part-0", loaded.parts.single().partToken)

        store.saveParts(listOf(part(0), part(1)))
        assertEquals(listOf(0, 1), store.load()?.parts?.map { it.index })

        // Another user has an isolated job slot.
        assertNull(FinancesExtractionStore(app, "other-user").load())

        store.clear()
        assertNull(store.load())
    }

    @Test
    fun `resetProgress keeps the statement and job but drops plan and parts`() {
        val app = RuntimeEnvironment.getApplication()
        val store = FinancesExtractionStore(app, "user-reset-progress")
        store.begin("a1", "b1", "extracto.csv", "text/csv", byteArrayOf(1, 2, 3))
        store.savePlan(plan())
        store.saveParts(listOf(part(0)))

        store.resetProgress()
        val loaded = store.load()
        assertNotNull(loaded)
        assertNull(loaded!!.plan)
        assertEquals(emptyList<FinancesExtractionPartResultDto>(), loaded.parts)
        assertArrayEquals(byteArrayOf(1, 2, 3), loaded.fileBytes)
    }

    @Test
    fun `a new begin overwrites the previous job and corrupt metadata is dropped`() {
        val app = RuntimeEnvironment.getApplication()
        val store = FinancesExtractionStore(app, "user-overwrite")
        store.begin("a1", "b1", "first.csv", "text/csv", byteArrayOf(9, 9))
        store.savePlan(plan())
        store.saveParts(listOf(part(0)))
        store.begin("a2", "b2", "second.csv", "text/csv", byteArrayOf(7))

        val loaded = store.load()
        assertEquals("a2", loaded?.meta?.accountId)
        assertNull(loaded?.plan)
        assertEquals(emptyList<FinancesExtractionPartResultDto>(), loaded?.parts)
        assertArrayEquals(byteArrayOf(7), loaded?.fileBytes)

        // Corrupting the job file makes load return null and clear the slot.
        val dir = java.io.File(app.filesDir, "finances_extraction_user-overwrite")
        java.io.File(dir, "job.json").writeText("{broken")
        assertNull(store.load())
        assertNull(store.load())
    }
}
