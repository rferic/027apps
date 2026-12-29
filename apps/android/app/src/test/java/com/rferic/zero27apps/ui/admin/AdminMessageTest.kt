package com.rferic.zero27apps.ui.admin

import com.rferic.zero27apps.data.ApiException
import com.rferic.zero27apps.ui.i18n.AppStrings
import java.io.IOException
import org.junit.Assert.assertEquals
import org.junit.Test

/**
 * What an administrator reads when a call fails. A `403` is not always a
 * permission problem: the backups credential check answers `403 not_available`
 * when the provider is missing, and saying "no access" hid the real cause.
 */
class AdminMessageTest {
    private val strings = AppStrings.es

    @Test
    fun `only insufficient_scope reads as no access`() {
        assertEquals(
            strings.adminNoAccess,
            adminMessage(ApiException("insufficient_scope", 403), strings),
        )
    }

    @Test
    fun `not_available explains the missing configuration`() {
        assertEquals(
            strings.adminNotAvailable,
            adminMessage(ApiException("not_available", 403), strings),
        )
    }

    @Test
    fun `a network failure reads as the localized connection message`() {
        assertEquals(
            strings.failureNetwork,
            adminMessage(ApiException.networkFailure(IOException("offline")), strings),
        )
    }

    @Test
    fun `any other code keeps its own name`() {
        assertEquals("conflict", adminMessage(ApiException("conflict", 409), strings))
        assertEquals("not_found", adminMessage(ApiException("not_found", 404), strings))
    }

    @Test
    fun `a non-api failure never leaks a stack message`() {
        assertEquals(
            "boom",
            adminMessage(RuntimeException("boom"), strings),
        )
        assertEquals(
            strings.adminNoAccess,
            adminMessage(RuntimeException(), strings),
        )
    }
}
