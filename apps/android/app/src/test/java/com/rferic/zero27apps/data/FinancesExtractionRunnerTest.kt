package com.rferic.zero27apps.data

import com.rferic.zero27apps.ui.i18n.AppStrings
import com.rferic.zero27apps.ui.screens.FinancesPickedFile
import io.ktor.client.engine.mock.MockEngine
import java.util.Collections
import java.util.concurrent.CountDownLatch
import java.util.concurrent.atomic.AtomicInteger
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.collect
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** The application-scoped coordinator owns the long extraction, independent of any UI scope. */
@OptIn(ExperimentalCoroutinesApi::class)
class FinancesExtractionRunnerTest {
    private val strings = AppStrings.es

    private fun review() = FinancesReviewDto(
        accountId = "a1",
        bankAccountId = "b1",
        reviewToken = "token",
    )

    private fun pickedFile() =
        FinancesPickedFile("extracto.pdf", "application/pdf", byteArrayOf(1, 2, 3))

    private fun dummyApi(): ApiClient = ApiClient(
        baseUrl = "https://example.test",
        engine = MockEngine { error("the injected extractor should own the request") },
        token = { "token" },
        refresh = { RefreshResult.Rejected },
    )

    private fun runner(
        scope: CoroutineScope,
        extractor: suspend (ApiClient, String, String, FinancesPickedFile) -> FinancesReviewDto,
    ): FinancesExtractionRunner = FinancesExtractionRunner(
        scope = scope,
        extractor = extractor,
        startForegroundService = {},
    )

    @Test
    fun `job continues when a simulated view model scope is cancelled`() = runTest {
        val dispatcher = StandardTestDispatcher(testScheduler)
        val runnerScope = CoroutineScope(SupervisorJob() + dispatcher)
        val started = CompletableDeferred<Unit>()
        val gate = CompletableDeferred<Unit>()
        val calls = AtomicInteger(0)
        val runner = runner(runnerScope) { _, _, _, _ ->
            calls.incrementAndGet()
            started.complete(Unit)
            gate.await()
            review()
        }
        // A UI/ViewModel-like observer with its own cancellable scope.
        val uiScope = CoroutineScope(SupervisorJob() + dispatcher)
        val seen = mutableListOf<FinancesExtractionStatus>()
        uiScope.launch { runner.status.collect { seen += it } }
        runCurrent()

        assertTrue(runner.start(dummyApi(), "a1", "b1", pickedFile(), strings))
        runCurrent()
        assertTrue(started.isCompleted)
        assertTrue(runner.status.value is FinancesExtractionStatus.Running)

        // The UI goes away (background/lock/Activity destruction): cancelling
        // its scope must not cancel the coordinator's application job.
        uiScope.cancel()
        gate.complete(Unit)
        advanceUntilIdle()

        assertEquals(1, calls.get())
        assertEquals(FinancesExtractionStatus.Success(review()), runner.status.value)
        val delivered = runner.consumeResult()
        assertEquals(FinancesExtractionResult.Success(review()), delivered)
        assertTrue(seen.isNotEmpty())
    }

    @Test
    fun `success is available to a later observer exactly once`() = runTest {
        val dispatcher = StandardTestDispatcher(testScheduler)
        val runnerScope = CoroutineScope(SupervisorJob() + dispatcher)
        val runner = runner(runnerScope) { _, _, _, _ -> review() }

        assertTrue(runner.start(dummyApi(), "a1", "b1", pickedFile(), strings))
        advanceUntilIdle()

        // Nobody was observing while it finished; a later observer gets the result once.
        assertEquals(FinancesExtractionStatus.Success(review()), runner.status.value)
        val first = runner.consumeResult()
        assertEquals(FinancesExtractionResult.Success(review()), first)
        assertNull(runner.consumeResult())
        assertNull(runner.consumeResult())
    }

    @Test
    fun `failure is available to a later observer exactly once with its localized message and code`() =
        runTest {
            val dispatcher = StandardTestDispatcher(testScheduler)
            val runnerScope = CoroutineScope(SupervisorJob() + dispatcher)
            val runner = runner(runnerScope) { _, _, _, _ ->
                throw ApiException("validation_failed", 400, reason = "ai_unavailable")
            }

            assertTrue(runner.start(dummyApi(), "a1", "b1", pickedFile(), strings))
            advanceUntilIdle()

            assertEquals(
                FinancesExtractionStatus.Failed(strings.financesErrorAiUnavailable, "ai_unavailable"),
                runner.status.value,
            )
            val first = runner.consumeResult()
            assertEquals(
                FinancesExtractionResult.Failed(strings.financesErrorAiUnavailable, "ai_unavailable"),
                first,
            )
            assertNull(runner.consumeResult())
        }

    @Test
    fun `duplicate starts while running are ignored and only one request runs`() = runTest {
        val dispatcher = StandardTestDispatcher(testScheduler)
        val runnerScope = CoroutineScope(SupervisorJob() + dispatcher)
        val started = CompletableDeferred<Unit>()
        val gate = CompletableDeferred<Unit>()
        val calls = AtomicInteger(0)
        val runner = runner(runnerScope) { _, _, _, _ ->
            calls.incrementAndGet()
            started.complete(Unit)
            gate.await()
            review()
        }

        assertTrue(runner.start(dummyApi(), "a1", "b1", pickedFile(), strings))
        runCurrent()
        assertTrue(started.isCompleted)
        assertFalse(runner.start(dummyApi(), "a2", "b2", pickedFile(), strings))
        assertFalse(runner.start(dummyApi(), "a3", "b3", pickedFile(), strings))
        advanceUntilIdle()
        assertEquals(1, calls.get())

        gate.complete(Unit)
        advanceUntilIdle()
        assertEquals(1, calls.get())
        assertEquals(FinancesExtractionStatus.Success(review()), runner.status.value)
    }

    @Test
    fun `no double delivery even when two consumers race`() = runTest {
        val dispatcher = StandardTestDispatcher(testScheduler)
        val runnerScope = CoroutineScope(SupervisorJob() + dispatcher)
        val runner = runner(runnerScope) { _, _, _, _ -> review() }
        assertTrue(runner.start(dummyApi(), "a1", "b1", pickedFile(), strings))
        advanceUntilIdle()

        val ready = CountDownLatch(1)
        val deliveries = Collections.synchronizedList(mutableListOf<FinancesExtractionResult?>())
        val threads = (1..2).map {
            Thread {
                ready.await()
                deliveries += runner.consumeResult()
            }.apply { start() }
        }
        ready.countDown()
        threads.forEach { it.join() }
        assertEquals(1, deliveries.count { it != null })
        assertEquals(listOf(FinancesExtractionResult.Success(review())), deliveries.filterNotNull())
    }

    @Test
    fun `reset on logout cancels the in-flight job and clears any pending result`() = runTest {
        val dispatcher = StandardTestDispatcher(testScheduler)
        val runnerScope = CoroutineScope(SupervisorJob() + dispatcher)
        val started = CompletableDeferred<Unit>()
        val gate = CompletableDeferred<Unit>()
        val calls = AtomicInteger(0)
        val runner = runner(runnerScope) { _, _, _, _ ->
            calls.incrementAndGet()
            started.complete(Unit)
            gate.await()
            review()
        }

        assertTrue(runner.start(dummyApi(), "a1", "b1", pickedFile(), strings))
        runCurrent()
        assertTrue(started.isCompleted)
        runner.reset()
        assertEquals(FinancesExtractionStatus.Idle, runner.status.value)
        assertNull(runner.consumeResult())

        // Completing the gate afterwards must not revive the cancelled result.
        gate.complete(Unit)
        advanceUntilIdle()
        assertEquals(1, calls.get())
        assertEquals(FinancesExtractionStatus.Idle, runner.status.value)
        assertNull(runner.consumeResult())
    }

    @Test
    fun `reset after success clears the pending result so a later observer gets nothing`() = runTest {
        val dispatcher = StandardTestDispatcher(testScheduler)
        val runnerScope = CoroutineScope(SupervisorJob() + dispatcher)
        val runner = runner(runnerScope) { _, _, _, _ -> review() }
        assertTrue(runner.start(dummyApi(), "a1", "b1", pickedFile(), strings))
        advanceUntilIdle()
        assertTrue(runner.status.value is FinancesExtractionStatus.Success)

        runner.reset()
        assertEquals(FinancesExtractionStatus.Idle, runner.status.value)
        assertNull(runner.consumeResult())
    }
}
