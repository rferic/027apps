package com.rferic.zero27apps.data

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

/**
 * Dates module (`dates` key, `/api/v1/dates`). The event resource uses
 * camelCase for the three time shapes (`allDay`/`startsOn`/`endsOn`/`startsAt`/
 * `endsAt`) and snake_case for the authorship metadata.
 */

@Serializable
data class DateReminderDto(
    val value: Int,
    val unit: String,
)

@Serializable
data class DateParticipantDto(
    val id: String,
    val displayName: String = "",
    val userId: String? = null,
    val sortOrder: Int = 0,
)

@Serializable
data class DateSourceDto(
    val moduleKey: String = "",
    val recordId: String = "",
    val field: String = "",
)

@Serializable
data class DateEventDto(
    val id: String,
    val title: String = "",
    val kind: String = "reminder",
    val recurrence: String = "none",
    val allDay: Boolean = false,
    val startsOn: String? = null,
    val endsOn: String? = null,
    val startsAt: String = "",
    val endsAt: String? = null,
    val tz: String = "UTC",
    val notes: String? = null,
    val reminders: List<DateReminderDto> = emptyList(),
    val participants: List<DateParticipantDto> = emptyList(),
    val source: DateSourceDto? = null,
    @SerialName("created_by") val createdBy: String? = null,
    @SerialName("last_edited_by") val lastEditedBy: String? = null,
    @SerialName("last_edited_at") val lastEditedAt: String? = null,
    @SerialName("created_at") val createdAt: String = "",
    @SerialName("updated_at") val updatedAt: String = "",
)

@Serializable
data class DateEventResponse(val event: DateEventDto? = null)

@Serializable
data class DateEventsResponse(val events: List<DateEventDto> = emptyList())

@Serializable
data class DateParticipantCandidateDto(
    val id: String,
    val displayName: String = "",
)

@Serializable
data class DateCandidatesResponse(
    val candidates: List<DateParticipantCandidateDto> = emptyList(),
)
