package com.rferic.zero27apps

import android.app.Application
import android.app.Notification
import android.content.Intent
import android.os.Looper
import com.rferic.zero27apps.data.ApiClient
import com.rferic.zero27apps.data.FinancesExtractionRunner
import com.rferic.zero27apps.data.RefreshResult
import com.rferic.zero27apps.ui.i18n.AppStrings
import com.rferic.zero27apps.ui.screens.FinancesPickedFile
import io.ktor.client.engine.mock.MockEngine
import io.ktor.client.engine.mock.respond
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpStatusCode
import io.ktor.http.headersOf
import java.io.File
import java.util.concurrent.atomic.AtomicBoolean
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows
import org.robolectric.annotation.Config

/** The foreground service keeps the process alive while the coordinator runs and stops itself. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], application = Application::class)
class FinancesExtractionServiceTest {
    @After
    fun tearDown() {
        FinancesExtractionRunner.shared.reset()
    }

    private fun reviewJson() =
        """
        {"format":"pdf","account_id":"a1","bank_account_id":"b1",
         "period_start":"2026-11-01","period_end":"2026-11-30","currency":"EUR",
         "rows":[],"row_count":0,"checksum":{"status":"ok","ok":true,"ack_required":false},
         "checksum_ok":true,"checksum_ack_required":false,"profile_detected":false,
         "warnings":[],"dropped_rows":0,"review_token":"token",
         "token_expires_at":"2026-12-15T12:00:00Z"}
        """.trimIndent()

    private fun waitForMain(timeoutMillis: Long = 5_000, condition: () -> Boolean) {
        val deadline = System.currentTimeMillis() + timeoutMillis
        while (!condition() && System.currentTimeMillis() < deadline) {
            Shadows.shadowOf(Looper.getMainLooper()).idle()
            Thread.sleep(10)
        }
        Shadows.shadowOf(Looper.getMainLooper()).idle()
        assertTrue("condition not met within ${timeoutMillis}ms", condition())
    }

    @Test
    fun `service starts foreground and stops itself when the extraction completes`() {
        val requested = CompletableDeferred<Unit>()
        val gate = CompletableDeferred<Unit>()
        val engine = MockEngine {
            requested.complete(Unit)
            gate.await()
            respond(
                content = reviewJson(),
                status = HttpStatusCode.OK,
                headers = headersOf(HttpHeaders.ContentType, "application/json"),
            )
        }
        val api = ApiClient("https://example.test", engine, { "token" }, { RefreshResult.Rejected })
        assertTrue(
            FinancesExtractionRunner.shared.start(
                api = api,
                accountId = "a1",
                bankAccountId = "b1",
                file = FinancesPickedFile("extracto.pdf", "application/pdf", byteArrayOf(1, 2, 3)),
                strings = AppStrings.es,
            ),
        )
        runBlocking { withTimeout(5_000) { requested.await() } }

        val controller = Robolectric.buildService(FinancesExtractionService::class.java).create()
        val service = controller.get()
        service.onStartCommand(Intent(), 0, 1)
        val shadow = Shadows.shadowOf(service)
        val notification: Notification? = shadow.lastForegroundNotification
        assertNotNull("service must enter the foreground promptly", notification)
        assertEquals(FinancesExtractionService.NOTIFICATION_ID, shadow.lastForegroundNotificationId)
        val expectedStrings = AppStrings.forLanguage(java.util.Locale.getDefault().language)
        assertEquals(
            expectedStrings.financesExtracting,
            notification!!.extras.getString(Notification.EXTRA_TITLE),
        )
        assertEquals(
            expectedStrings.financesExtractingHint,
            notification.extras.getString(Notification.EXTRA_TEXT),
        )
        assertFalse(shadow.isStoppedBySelf)

        gate.complete(Unit)
        waitForMain { shadow.isStoppedBySelf }
        assertTrue(shadow.isStoppedBySelf)
        controller.destroy()
    }

    @Test
    fun `service stops itself immediately when no extraction is running`() {
        FinancesExtractionRunner.shared.reset()
        val controller = Robolectric.buildService(FinancesExtractionService::class.java).create()
        val service = controller.get()
        service.onStartCommand(Intent(), 0, 1)
        val shadow = Shadows.shadowOf(service)
        waitForMain { shadow.isStoppedBySelf }
        assertTrue(shadow.isStoppedBySelf)
        controller.destroy()
    }

    @Test
    fun `start helpers launch the foreground service`() {
        val app = RuntimeEnvironment.getApplication()
        FinancesExtractionService.start(app)
        val started = Shadows.shadowOf(app).nextStartedService
        assertEquals(FinancesExtractionService::class.java.name, started.component?.className)
    }

    @Test
    fun `manifest declares the foreground service and Android 14 permissions`() {
        val manifest = findFile(
            "src/main/AndroidManifest.xml",
            "app/src/main/AndroidManifest.xml",
            "apps/android/app/src/main/AndroidManifest.xml",
        ).readText()
        assertTrue(manifest.contains("android.permission.FOREGROUND_SERVICE\""))
        assertTrue(manifest.contains("android.permission.FOREGROUND_SERVICE_DATA_SYNC\""))
        val serviceEntry = Regex("<service\\b[^>]*FinancesExtractionService[^>]*/>", RegexOption.DOT_MATCHES_ALL)
            .find(manifest)?.value
        assertNotNull("FinancesExtractionService must be declared in the manifest", serviceEntry)
        assertTrue(serviceEntry!!.contains("android:exported=\"false\""))
        assertTrue(serviceEntry.contains("android:foregroundServiceType=\"dataSync\""))
    }

    @Test
    fun `service source calls startForeground and uses START_NOT_STICKY`() {
        val source = findFile(
            "src/main/java/com/rferic/zero27apps/FinancesExtractionService.kt",
            "app/src/main/java/com/rferic/zero27apps/FinancesExtractionService.kt",
            "apps/android/app/src/main/java/com/rferic/zero27apps/FinancesExtractionService.kt",
        ).readText()
        assertTrue(source.contains("startForeground("))
        assertTrue(source.contains("FOREGROUND_SERVICE_TYPE_DATA_SYNC"))
        assertTrue(source.contains("START_NOT_STICKY"))
        assertTrue(source.contains("stopForeground("))
        assertTrue(source.contains("stopSelf()"))
        assertFalse(source.contains("Log."))
    }

    private fun findFile(vararg candidates: String): File =
        candidates.map { File(it) }.firstOrNull { it.isFile }
            ?: error("${candidates.first()} not found from ${File(".").absolutePath}")
}
