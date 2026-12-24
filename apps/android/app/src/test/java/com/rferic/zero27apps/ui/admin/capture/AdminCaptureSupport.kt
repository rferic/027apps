package com.rferic.zero27apps.ui.admin.capture

import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.junit4.ComposeContentTestRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onRoot
import com.github.takahirom.roborazzi.captureRoboImage
import com.rferic.zero27apps.data.ApiClient
import com.rferic.zero27apps.data.RefreshResult
import com.rferic.zero27apps.ui.i18n.AppStrings
import com.rferic.zero27apps.ui.i18n.LocalStrings
import com.rferic.zero27apps.ui.theme.ThemePreference
import com.rferic.zero27apps.ui.theme.Zero27AppsTheme
import io.ktor.client.engine.mock.MockEngine
import io.ktor.client.engine.mock.respond
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpStatusCode
import io.ktor.http.headersOf
import java.io.File
import org.junit.Assume

/**
 * Renders the Administración screens without a device or a server.
 *
 * The screens load in `LaunchedEffect`, so a plain composition would capture the
 * spinner: [ApiClient] gets a Ktor [MockEngine] that answers every endpoint the
 * section reads with the canonical Spanish [Fixture], and each capture waits for
 * a text that only exists once that answer has been drawn.
 */
internal object Captures {
    /** Absolute destination; Gradle passes it, and the test refuses to guess. */
    fun directory(): File {
        val configured = System.getProperty("captureAdminScreens.outDir")
            ?: error("Run ./gradlew :app:captureAdminScreens, not the test task directly")
        return File(configured).apply { mkdirs() }
    }

    /** The capture class only runs on request: it writes files and boots Robolectric. */
    fun enabled() {
        Assume.assumeTrue(
            "Screen captures are opt-in: ./gradlew :app:captureAdminScreens",
            System.getProperty("captureAdminScreens") == "true",
        )
        // Roborazzi writes only in record mode; Gradle sets it too, but the test
        // must not depend on how it was launched.
        System.setProperty("roborazzi.test.record", "true")
    }

    fun api(): ApiClient = ApiClient(
        baseUrl = "https://027apps.casa.test",
        engine = MockEngine.create {
            // Unconfined answers on the caller's dispatcher: Robolectric Compose
            // tests then see the loaded state on the next frame instead of
            // racing a worker thread.
            dispatcher = kotlinx.coroutines.Dispatchers.Unconfined
            addHandler { request ->
                respond(
                    content = Fixture.body(request.url.encodedPath),
                    status = HttpStatusCode.OK,
                    headers = headersOf(HttpHeaders.ContentType, "application/json"),
                )
            }
        },
        token = { "capture-token" },
        refresh = { RefreshResult.Rejected },
    )
}

/**
 * One screen, both themes: the same composition, one theme switch between the
 * two files, so light and dark can be compared pixel by pixel except for colour.
 *
 * [open] runs after the screen has settled and before the first capture: the
 * detail views are reached by tapping a row, exactly as a person would.
 */
internal fun ComposeContentTestRule.capturePair(
    name: String,
    readyText: String,
    open: (ComposeContentTestRule.() -> Unit)? = null,
    openReady: String? = null,
    content: @Composable () -> Unit,
) {
    var preference by mutableStateOf(ThemePreference.LIGHT)
    setContent {
        Zero27AppsTheme(preference = preference) {
            // The same shell `AppRoot` builds: the Surface is what gives every
            // Text its content colour, so without it dark mode draws black on
            // black.
            Surface(color = MaterialTheme.colorScheme.background, modifier = Modifier.fillMaxSize()) {
                CompositionLocalProvider(LocalStrings provides AppStrings.es) { content() }
            }
        }
    }
    awaitText(readyText)
    if (open != null) {
        open()
        awaitText(openReady ?: readyText)
    }
    save(name, "light")

    preference = ThemePreference.DARK
    waitForIdle()
    awaitText(openReady ?: readyText)
    save(name, "dark")
}

/** Waits until the fixture answer has reached the tree, never past 30s. */
internal fun ComposeContentTestRule.awaitText(text: String) {
    waitUntil(timeoutMillis = 30_000) {
        onAllNodesWithText(text, substring = true).fetchSemanticsNodes().isNotEmpty()
    }
    waitForIdle()
}

private fun ComposeContentTestRule.save(name: String, theme: String) {
    val file = File(Captures.directory(), "$name-$theme.png")
    onRoot().captureRoboImage(file.absolutePath)
}
