package com.rferic.zero27apps.data

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

/**
 * Routines module (`routines` key, `/api/v1/routines`). The routine resource
 * uses camelCase (matching the API views in `packages/routines/src/resources`);
 * occurrences, history and the personal state use snake_case, exactly like the
 * REST contract in `docs/api/openapi.json`.
 */

@Serializable
data class RoutineParticipantDto(
    @SerialName("userId") val userId: String? = null,
    @SerialName("displayName") val displayName: String? = null,
    @SerialName("isCreator") val isCreator: Boolean = false,
    @SerialName("alarmMode") val alarmMode: String = "inherit",
    @SerialName("courtesyPush") val courtesyPush: Boolean = true,
)

@Serializable
data class RoutinePreferenceDto(
    @SerialName("alarmMode") val alarmMode: String = "inherit",
    @SerialName("courtesyPush") val courtesyPush: Boolean = true,
)

@Serializable
data class RoutineNextOccurrenceDto(
    val date: String = "",
    val time: String = "",
    @SerialName("scheduledAt") val scheduledAt: String = "",
)

@Serializable
data class RoutineTodayCountsDto(
    val total: Int = 0,
    val done: Int = 0,
    val skipped: Int = 0,
    val missed: Int = 0,
    val pending: Int = 0,
)

@Serializable
data class RoutineDto(
    val id: String = "",
    val title: String = "",
    val category: String = "other",
    val times: List<String> = emptyList(),
    val weekdays: List<Int> = listOf(1, 2, 3, 4, 5, 6, 7),
    val startDate: String = "",
    val endDate: String? = null,
    val tz: String = "UTC",
    val defaultAlarmMode: String = "full_screen",
    val soundEnabled: Boolean = true,
    val vibrateEnabled: Boolean = true,
    val notes: String? = null,
    val pausedAt: String? = null,
    val state: String = "active",
    val participants: List<RoutineParticipantDto> = emptyList(),
    val myPreference: RoutinePreferenceDto = RoutinePreferenceDto(),
    val createdBy: String? = null,
    val lastEditedBy: String? = null,
    val lastEditedAt: String? = null,
    val createdAt: String = "",
    val updatedAt: String = "",
    val nextOccurrence: RoutineNextOccurrenceDto? = null,
    val today: RoutineTodayCountsDto? = null,
)

@Serializable
data class RoutineResponseDto(val routine: RoutineDto? = null)

@Serializable
data class RoutinesResponseDto(val routines: List<RoutineDto> = emptyList())

@Serializable
data class RoutineMyStateDto(
    @SerialName("snooze_count") val snoozeCount: Int = 0,
    @SerialName("snoozed_until") val snoozedUntil: String? = null,
    @SerialName("dismissed_at") val dismissedAt: String? = null,
)

@Serializable
data class RoutineOccurrenceDto(
    @SerialName("routine_id") val routineId: String = "",
    val title: String = "",
    val category: String = "other",
    val date: String = "",
    val time: String = "",
    @SerialName("scheduled_at") val scheduledAt: String = "",
    val state: String = "pending",
    @SerialName("occurrence_id") val occurrenceId: String? = null,
    @SerialName("resolved_by") val resolvedBy: String? = null,
    @SerialName("resolved_by_name") val resolvedByName: String? = null,
    @SerialName("resolved_at") val resolvedAt: String? = null,
    val my: RoutineMyStateDto = RoutineMyStateDto(),
)

@Serializable
data class RoutineTodayResponseDto(
    val date: String = "",
    val occurrences: List<RoutineOccurrenceDto> = emptyList(),
)

@Serializable
data class RoutineOccurrencesResponseDto(
    val occurrences: List<RoutineOccurrenceDto> = emptyList(),
)

@Serializable
data class RoutineHistoryEntryDto(
    val id: String = "",
    @SerialName("routine_id") val routineId: String = "",
    @SerialName("occurrence_id") val occurrenceId: String? = null,
    @SerialName("occurrence_date") val occurrenceDate: String = "",
    @SerialName("scheduled_time") val scheduledTime: String = "",
    @SerialName("from_state") val fromState: String? = null,
    @SerialName("to_state") val toState: String = "",
    @SerialName("actor_id") val actorId: String? = null,
    @SerialName("actor_name") val actorName: String? = null,
    val source: String = "manual",
    val note: String? = null,
    @SerialName("created_at") val createdAt: String = "",
)

@Serializable
data class RoutineHistoryResponseDto(
    val history: List<RoutineHistoryEntryDto> = emptyList(),
    val nextCursor: String? = null,
)

@Serializable
data class RoutineCategoryDto(
    val key: String = "",
    val label: String = "",
    @SerialName("sort_order") val sortOrder: Int = 0,
    val color: String = "slate",
    val icon: String = "tag",
)

@Serializable
data class RoutineCatalogueResponseDto(
    val locale: String = "en",
    val categories: List<RoutineCategoryDto> = emptyList(),
)

@Serializable
data class RoutineCandidateDto(
    val id: String = "",
    val displayName: String = "",
)

@Serializable
data class RoutineCandidatesResponseDto(
    val candidates: List<RoutineCandidateDto> = emptyList(),
)

@Serializable
data class RoutineSnoozeResponseDto(
    val occurrence: RoutineOccurrenceDto? = null,
    val my: RoutineMyStateDto = RoutineMyStateDto(),
    val remaining: Int = 0,
)

@Serializable
data class RoutineDismissResponseDto(
    val occurrence: RoutineOccurrenceDto? = null,
    val my: RoutineMyStateDto = RoutineMyStateDto(),
)

@Serializable
data class RoutineDeleteResponseDto(val deleted: Boolean = false)

@Serializable
data class RoutineLeaveResponseDto(val left: Boolean = false)

@Serializable
data class RoutineOccurrenceResponseDto(val occurrence: RoutineOccurrenceDto? = null)
