package com.rferic.zero27apps.ui.components

import org.junit.Assert.assertEquals
import org.junit.Test

class InitialsTest {
    @Test
    fun `keeps the first letter of the first two words`() {
        assertEquals("AC", avatarInitials("Alex Carter"))
        assertEquals("MT", avatarInitials("  Mia   Turner "))
        assertEquals("AB", avatarInitials("Ava Brooks Smith"))
    }

    @Test
    fun `one word keeps one letter`() {
        assertEquals("N", avatarInitials("Noah"))
    }

    @Test
    fun `an empty name falls back to a question mark`() {
        assertEquals("?", avatarInitials("   "))
    }
}
