package com.rferic.zero27apps.ui.screens

import com.rferic.zero27apps.data.DateParticipantCandidateDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Pure rules of the Dates participant picker: accent-insensitive people search,
 * multi-select add/remove/toggle and guests without an account.
 */
class DatesParticipantsTest {
    private val candidates = listOf(
        DateParticipantCandidateDto("u-1", "José Pérez"),
        DateParticipantCandidateDto("u-2", "Ana López", email = "ana@example.com"),
        DateParticipantCandidateDto("u-3", "Luis"),
    )

    @Test
    fun `normalizes accents and case for the people search`() {
        assertEquals("jose", normalizeParticipantSearch("  José  "))
        assertEquals("ana", normalizeParticipantSearch("ANA"))
    }

    @Test
    fun `filters by display name and email and excludes selected people`() {
        assertEquals(
            listOf("u-1"),
            filterParticipantCandidates(candidates, "jose", emptySet()).map { it.id },
        )
        assertEquals(
            listOf("u-2"),
            filterParticipantCandidates(candidates, "ana@example", emptySet()).map { it.id },
        )
        assertEquals(
            listOf("u-1", "u-3"),
            filterParticipantCandidates(candidates, "", setOf("u-2")).map { it.id },
        )
        assertTrue(filterParticipantCandidates(candidates, "nadie", emptySet()).isEmpty())
    }

    @Test
    fun `adds removes and toggles people without duplicates`() {
        val ana = candidates[1]
        val luis = candidates[2]
        var selected = addParticipant(emptyList(), ana)
        assertEquals(listOf(DateParticipantInput("u-2", "Ana López")), selected)
        assertEquals(selected, addParticipant(selected, ana))
        selected = toggleParticipant(selected, luis)
        assertEquals(
            listOf(DateParticipantInput("u-2", "Ana López"), DateParticipantInput("u-3", "Luis")),
            selected,
        )
        selected = toggleParticipant(selected, ana)
        assertEquals(listOf(DateParticipantInput("u-3", "Luis")), selected)
        assertTrue(removeParticipantByUserId(selected, "u-3").isEmpty())
    }

    @Test
    fun `adds trimmed unique guest names and removes them case-insensitively`() {
        var selected = addGuestParticipant(emptyList(), "  Abuela ")
        assertEquals(listOf(DateParticipantInput(null, "Abuela")), selected)
        assertEquals(selected, addGuestParticipant(selected, "abuela"))
        assertEquals(selected, addGuestParticipant(selected, "   "))
        selected = addGuestParticipant(selected, "Tía Ana")
        assertEquals(2, selected.size)
        assertFalse(selected.any { it.userId != null })
        assertEquals(
            listOf(DateParticipantInput(null, "Abuela")),
            removeGuestParticipant(selected, "tía ana"),
        )
    }

    @Test
    fun `selected ids ignore guests`() {
        val selected = listOf(
            DateParticipantInput("u-2", "Ana López"),
            DateParticipantInput(null, "Abuela"),
        )
        assertEquals(setOf("u-2"), selectedParticipantIds(selected))
    }
}
