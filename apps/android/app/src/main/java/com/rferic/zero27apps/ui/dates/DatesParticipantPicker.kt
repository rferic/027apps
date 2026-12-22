package com.rferic.zero27apps.ui.dates

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Search
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.rferic.zero27apps.data.DateParticipantCandidateDto
import com.rferic.zero27apps.ui.components.WordsKeyboardOptions
import com.rferic.zero27apps.ui.i18n.LocalStrings
import com.rferic.zero27apps.ui.screens.DateParticipantInput
import com.rferic.zero27apps.ui.screens.filterParticipantCandidates
import com.rferic.zero27apps.ui.screens.selectedParticipantIds
import com.rferic.zero27apps.ui.theme.LocalPalette

/**
 * Searchable multi-select participant picker for the Dates event form. The
 * search field filters the people with access (accents and case ignored) and
 * opens a suggestion list of the matches not yet selected; tapping one adds a
 * chip and clears the query so several people can be added quickly. The IME
 * search action adds the top suggestion or an unmatched guest, and a clearly
 * labelled guest field keeps free-text participants without an account.
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun DatesParticipantPicker(
    candidates: List<DateParticipantCandidateDto>,
    selected: List<DateParticipantInput>,
    onAddCandidate: (DateParticipantCandidateDto) -> Unit,
    onRemoveUser: (String) -> Unit,
    onAddGuest: (String) -> Unit,
    onRemoveGuest: (String) -> Unit,
    modifier: Modifier = Modifier,
) {
    val palette = LocalPalette.current
    val strings = LocalStrings.current
    var query by remember { mutableStateOf("") }
    var focused by remember { mutableStateOf(false) }
    var picked by remember { mutableStateOf(false) }
    var guestName by remember { mutableStateOf("") }

    val selectedIds = selectedParticipantIds(selected)
    val remaining = filterParticipantCandidates(candidates, "", selectedIds)
    val matches = filterParticipantCandidates(candidates, query, selectedIds)

    fun submitSearch() {
        val top = matches.firstOrNull()
        if (top != null) {
            onAddCandidate(top)
            query = ""
            picked = true
            return
        }
        val name = query.trim()
        if (name.isNotEmpty()) {
            onAddGuest(name)
            query = ""
        }
    }

    fun submitGuest() {
        val name = guestName.trim()
        if (name.isEmpty()) return
        onAddGuest(name)
        guestName = ""
    }

    Column(
        modifier = modifier.fillMaxWidth(),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        if (selected.isNotEmpty()) {
            Text(
                strings.datesParticipantSelectedCount.replace("{count}", selected.size.toString()),
                fontSize = 11.sp,
                fontWeight = FontWeight.SemiBold,
                color = palette.mutedForeground,
            )
            FlowRow(
                horizontalArrangement = Arrangement.spacedBy(6.dp),
                verticalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                selected.forEach { participant ->
                    val userId = participant.userId
                    val isGuest = userId == null
                    val tag = if (isGuest) {
                        "dates-participant-chip-guest-${participant.displayName}"
                    } else {
                        "dates-participant-chip-$userId"
                    }
                    DatesParticipantChip(
                        label = participant.displayName,
                        guest = isGuest,
                        testTag = tag,
                        onRemove = {
                            if (userId == null) {
                                onRemoveGuest(participant.displayName)
                            } else {
                                onRemoveUser(userId)
                            }
                        },
                    )
                }
            }
        }

        Text(
            strings.datesPeopleWithAccess,
            fontSize = 11.sp,
            fontWeight = FontWeight.SemiBold,
            color = palette.mutedForeground,
        )

        if (candidates.isEmpty()) {
            Text(
                strings.datesNoPeopleWithAccess,
                fontSize = 12.sp,
                color = palette.mutedForeground,
            )
        } else {
            OutlinedTextField(
                value = query,
                onValueChange = { query = it },
                placeholder = { Text(strings.datesParticipantSearchHint) },
                leadingIcon = {
                    Icon(
                        Icons.Filled.Search,
                        contentDescription = null,
                        tint = palette.mutedForeground,
                    )
                },
                trailingIcon = if (query.isNotEmpty()) {
                    {
                        IconButton(onClick = { query = "" }) {
                            Icon(
                                Icons.Filled.Close,
                                contentDescription = strings.datesClear,
                                tint = palette.mutedForeground,
                            )
                        }
                    }
                } else {
                    null
                },
                singleLine = true,
                keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
                keyboardActions = KeyboardActions(onSearch = { submitSearch() }),
                modifier = Modifier
                    .fillMaxWidth()
                    .testTag("dates-participant-search")
                    .onFocusChanged { focused = it.isFocused },
            )

            if (remaining.isEmpty()) {
                Text(
                    strings.datesParticipantAllSelected,
                    fontSize = 12.sp,
                    color = palette.mutedForeground,
                )
            } else if (focused || query.isNotBlank() || picked) {
                if (matches.isEmpty()) {
                    Text(
                        strings.datesParticipantNoResults,
                        fontSize = 12.sp,
                        color = palette.mutedForeground,
                        modifier = Modifier.testTag("dates-participant-no-results"),
                    )
                } else {
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .background(palette.surface, RoundedCornerShape(12.dp))
                            .border(1.dp, palette.border, RoundedCornerShape(12.dp))
                            .padding(4.dp)
                            .testTag("dates-participant-suggestions"),
                        verticalArrangement = Arrangement.spacedBy(2.dp),
                    ) {
                        matches.forEach { candidate ->
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .heightIn(min = 48.dp)
                                    .clickable(role = Role.Button) {
                                        onAddCandidate(candidate)
                                        query = ""
                                        picked = true
                                    }
                                    .testTag("dates-participant-suggestion-${candidate.id}")
                                    .padding(horizontal = 10.dp, vertical = 8.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                Text(
                                    candidate.displayName,
                                    fontSize = 14.sp,
                                    color = palette.foreground,
                                    modifier = Modifier.weight(1f),
                                )
                                if (!candidate.email.isNullOrBlank()) {
                                    Text(
                                        candidate.email,
                                        fontSize = 11.sp,
                                        color = palette.mutedForeground,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }

        Text(
            strings.datesParticipantGuestLabel,
            fontSize = 11.sp,
            fontWeight = FontWeight.SemiBold,
            color = palette.mutedForeground,
        )
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            OutlinedTextField(
                value = guestName,
                onValueChange = { guestName = it },
                placeholder = { Text(strings.datesParticipantGuestName) },
                singleLine = true,
                keyboardOptions = WordsKeyboardOptions,
                modifier = Modifier
                    .weight(1f)
                    .testTag("dates-participant-guest-input"),
            )
            TextButton(
                onClick = { submitGuest() },
                modifier = Modifier
                    .heightIn(min = 48.dp)
                    .testTag("dates-participant-guest-add"),
            ) {
                Text(
                    strings.datesParticipantAddGuest,
                    fontSize = 13.sp,
                    fontWeight = FontWeight.SemiBold,
                )
            }
        }
        Text(
            strings.datesParticipantGuestHint,
            fontSize = 11.sp,
            color = palette.mutedForeground,
        )
    }
}

@Composable
private fun DatesParticipantChip(
    label: String,
    guest: Boolean,
    onRemove: () -> Unit,
    testTag: String,
) {
    val palette = LocalPalette.current
    val strings = LocalStrings.current
    Row(
        modifier = Modifier
            .testTag(testTag)
            .widthIn(max = 320.dp)
            .heightIn(min = 44.dp)
            .background(palette.muted, RoundedCornerShape(22.dp))
            .border(1.dp, palette.border, RoundedCornerShape(22.dp))
            .padding(start = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        Text(
            label,
            fontSize = 13.sp,
            fontWeight = FontWeight.Medium,
            color = palette.foreground,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.weight(1f, fill = false),
        )
        if (guest) {
            Text(
                strings.datesParticipantGuestTag,
                fontSize = 10.sp,
                fontWeight = FontWeight.SemiBold,
                color = palette.mutedForeground,
            )
        }
        IconButton(
            onClick = onRemove,
            modifier = Modifier
                .size(44.dp)
                .testTag("$testTag-remove"),
        ) {
            Icon(
                Icons.Filled.Close,
                contentDescription = strings.datesParticipantRemove.replace("{name}", label),
                tint = palette.mutedForeground,
            )
        }
    }
}
