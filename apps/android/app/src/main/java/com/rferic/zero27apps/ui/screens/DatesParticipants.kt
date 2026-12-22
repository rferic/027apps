package com.rferic.zero27apps.ui.screens

import com.rferic.zero27apps.data.DateParticipantCandidateDto
import java.text.Normalizer
import java.util.Locale

/**
 * Pure rules of the Dates participant picker: accent- and case-insensitive
 * people search, multi-select add/remove/toggle and guest names without an
 * account. Kept free of Compose so every rule is unit-tested without a device.
 */

/** Accent- and case-insensitive text used by the people search. */
internal fun normalizeParticipantSearch(text: String): String {
    val decomposed = Normalizer.normalize(text, Normalizer.Form.NFD)
    return decomposed.replace(Regex("\\p{M}+"), "").lowercase(Locale.ROOT).trim()
}

/**
 * Candidates matching [query] by display name (or email when present), keeping
 * candidate order and excluding the people already selected. A blank query
 * lists every remaining person.
 */
internal fun filterParticipantCandidates(
    candidates: List<DateParticipantCandidateDto>,
    query: String,
    selectedUserIds: Set<String>,
): List<DateParticipantCandidateDto> {
    val needle = normalizeParticipantSearch(query)
    return candidates.filter { candidate ->
        if (candidate.id in selectedUserIds) return@filter false
        if (needle.isEmpty()) return@filter true
        normalizeParticipantSearch(candidate.displayName).contains(needle) ||
            (candidate.email != null && normalizeParticipantSearch(candidate.email).contains(needle))
    }
}

internal fun selectedParticipantIds(participants: List<DateParticipantInput>): Set<String> =
    participants.mapNotNull { it.userId }.toSet()

/** Adds a person with an account once; selecting them again keeps the list as is. */
internal fun addParticipant(
    participants: List<DateParticipantInput>,
    candidate: DateParticipantCandidateDto,
): List<DateParticipantInput> {
    if (participants.any { it.userId == candidate.id }) return participants
    return participants + DateParticipantInput(candidate.id, candidate.displayName)
}

internal fun removeParticipantByUserId(
    participants: List<DateParticipantInput>,
    userId: String,
): List<DateParticipantInput> = participants.filterNot { it.userId == userId }

/** Adds a trimmed guest name, ignoring blanks and case-insensitive duplicates. */
internal fun addGuestParticipant(
    participants: List<DateParticipantInput>,
    rawName: String,
): List<DateParticipantInput> {
    val name = rawName.trim()
    if (name.isEmpty()) return participants
    val key = normalizeParticipantSearch(name)
    if (participants.any { it.userId == null && normalizeParticipantSearch(it.displayName) == key }) {
        return participants
    }
    return participants + DateParticipantInput(null, name)
}

internal fun removeGuestParticipant(
    participants: List<DateParticipantInput>,
    name: String,
): List<DateParticipantInput> {
    val key = normalizeParticipantSearch(name)
    return participants.filterNot {
        it.userId == null && normalizeParticipantSearch(it.displayName) == key
    }
}

internal fun toggleParticipant(
    participants: List<DateParticipantInput>,
    candidate: DateParticipantCandidateDto,
): List<DateParticipantInput> =
    if (participants.any { it.userId == candidate.id }) {
        removeParticipantByUserId(participants, candidate.id)
    } else {
        addParticipant(participants, candidate)
    }
