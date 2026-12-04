package com.rferic.zero27apps.ui.screens

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * The owner's member search only leaves the phone when the fragment can match
 * something: the server refuses anything under two trimmed characters, so the
 * screen waits for the second one instead of sending a request that must fail.
 */
class TodoMemberSearchTest {
    @Test
    fun `a fragment under two trimmed characters is not searched`() {
        assertFalse(shouldSearchCandidates(""))
        assertFalse(shouldSearchCandidates(" "))
        assertFalse(shouldSearchCandidates("   "))
        assertFalse(shouldSearchCandidates(" a "))
    }

    @Test
    fun `two trimmed characters are enough`() {
        assertTrue(shouldSearchCandidates("an"))
        assertTrue(shouldSearchCandidates("Ana"))
        assertTrue(shouldSearchCandidates("  Luis  "))
    }
}
