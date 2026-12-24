package com.rferic.zero27apps.auth

import android.app.Application
import android.content.Context
import androidx.test.core.app.ApplicationProvider
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

/**
 * The one-shot deep link is never persisted in plaintext (F-06): preferences
 * hold only `SHA-256(link)` plus the timestamp, so a bearer invitation,
 * migration or join token cannot be read back after the activity finishes.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], application = Application::class)
class DeepLinkReplayTest {
    private val context: Context = ApplicationProvider.getApplicationContext()
    private val prefs = context.getSharedPreferences("deep-link-replay-test", Context.MODE_PRIVATE)
    private val token = "027_inv_abcdefghijklmnop"
    private val link = "zero27apps://invite/$token?instance=https%3A%2F%2F027apps.ericrf.com"

    @Test
    fun `stores only the digest and never the raw bearer link`() {
        prefs.edit().clear().commit()

        val result = DeepLinkReplay.fresh(link, prefs, now = 1_000L)

        assertEquals(link, result)
        val stored = prefs.getString(DeepLinkReplay.DIGEST_KEY, null)
        assertNull(prefs.getString("handled_deep_link", null))
        assertTrue(stored != null && stored != link)
        assertFalse(stored!!.contains(token))
        assertEquals(64, stored.length) // SHA-256 hex
    }

    @Test
    fun `suppresses a replay within the window and admits it afterwards`() {
        prefs.edit().clear().commit()

        assertTrue(DeepLinkReplay.fresh(link, prefs, now = 1_000L) != null)
        // The same link re-delivered moments later is ignored.
        assertNull(DeepLinkReplay.fresh(link, prefs, now = 2_000L))
        // After the replay window it is handled again as a fresh open.
        assertEquals(link, DeepLinkReplay.fresh(link, prefs, now = 1_000L + DeepLinkReplay.REPLAY_MS + 1))
    }

    @Test
    fun `removes the legacy plaintext key on first use`() {
        prefs.edit().clear().putString("handled_deep_link", link).commit()

        DeepLinkReplay.fresh(link, prefs, now = 1_000L)

        assertNull(prefs.getString("handled_deep_link", null))
    }
}
