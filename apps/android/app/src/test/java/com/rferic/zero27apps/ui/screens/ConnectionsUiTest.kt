package com.rferic.zero27apps.ui.screens

import com.rferic.zero27apps.data.ConnectionDto
import com.rferic.zero27apps.data.ConnectionModuleDto
import com.rferic.zero27apps.ui.i18n.AppStrings
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * The state of Ajustes → Conexiones: the first read, the list and the row being
 * revoked. The screen renders from this object, so these assertions pin what a
 * member sees — starting with "still loading" never passing for "you have none".
 */
class ConnectionsUiTest {
    private val claude = ConnectionDto(
        clientId = "claude-desktop",
        clientName = "Claude Desktop",
        createdAt = "2026-12-01T10:00:00.000Z",
        modules = listOf(
            ConnectionModuleDto("todo", "NotNow", "read"),
            ConnectionModuleDto("owe-no", "OweNo", "read_write"),
        ),
    )
    private val chatgpt = ConnectionDto(
        clientId = "openai-connector",
        clientName = "ChatGPT",
        createdAt = "2026-11-20T09:00:00.000Z",
    )

    @Test
    fun startsLoadingWithNoListSoAnEmptyCardIsNeverShownFirst() {
        val ui = ConnectionsUi()

        assertTrue(ui.loading)
        assertTrue(ui.grants.isEmpty())
        assertNull(ui.loadError)
    }

    @Test
    fun loadedKeepsTheServerOrderAndStopsTheSpinner() {
        val ui = ConnectionsUi().loaded(listOf(claude, chatgpt))

        assertFalse(ui.loading)
        assertEquals(listOf("claude-desktop", "openai-connector"), ui.grants.map { it.clientId })
    }

    @Test
    fun aFailedFirstReadSaysWhyInsteadOfLookingEmpty() {
        val ui = ConnectionsUi().failed("We couldn't load your connections")

        assertFalse(ui.loading)
        assertEquals("We couldn't load your connections", ui.loadError)
    }

    @Test
    fun revokingMarksOnlyThatRowUntilItAnswers() {
        val loaded = ConnectionsUi().loaded(listOf(claude, chatgpt))

        val revoking = loaded.beginRevoke("claude-desktop")

        assertEquals(setOf("claude-desktop"), revoking.revoking)
        assertEquals(2, revoking.grants.size)
    }

    @Test
    fun aRevokedGrantLeavesTheListAndClearsItsPendingMark() {
        val ui = ConnectionsUi()
            .loaded(listOf(claude, chatgpt))
            .beginRevoke("claude-desktop")
            .revoked("claude-desktop")

        assertEquals(listOf("openai-connector"), ui.grants.map { it.clientId })
        assertTrue(ui.revoking.isEmpty())
    }

    @Test
    fun aFailedRevokeKeepsTheGrantAndReportsIt() {
        val ui = ConnectionsUi()
            .loaded(listOf(claude, chatgpt))
            .beginRevoke("openai-connector")
            .revokeFailed("openai-connector", "Could not disconnect. Try again.")

        assertEquals(2, ui.grants.size)
        assertTrue(ui.revoking.isEmpty())
        assertEquals("Could not disconnect. Try again.", ui.actionError)
        assertNull(ui.dismissActionError().actionError)
    }

    @Test
    fun accessIsReadOrReadAndWrite() {
        assertEquals("Read", connectionAccessLabel("read", AppStrings.en))
        assertEquals("Read and write", connectionAccessLabel("read_write", AppStrings.en))
        assertEquals("Lectura y escritura", connectionAccessLabel("read_write", AppStrings.es))
    }

    @Test
    fun theApprovalDateIsShownInTheReadersLanguage() {
        val english = connectionDateLabel("2026-12-01T10:00:00.000Z", "en")

        assertTrue("expected a formatted date, got $english", english.contains("2026"))
        assertFalse(english.contains("T10:00"))
    }

    @Test
    fun anUnparseableDateIsShownAsItCameInsteadOfHidingTheConnection() {
        assertEquals("not-a-date", connectionDateLabel("not-a-date", "en"))
    }
}
