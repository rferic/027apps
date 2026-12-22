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
data class DateCategoryViewDto(
    val key: String = "",
    @SerialName("group_key") val groupKey: String? = null,
    val color: String = "",
    val icon: String = "",
    @SerialName("group_color") val groupColor: String? = null,
    @SerialName("group_icon") val groupIcon: String? = null,
)

@Serializable
data class DateEventDto(
    val id: String,
    val title: String = "",
    val kind: String = "reminder",
    val category: DateCategoryViewDto? = null,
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
    val email: String? = null,
)

@Serializable
data class DateCandidatesResponse(
    val candidates: List<DateParticipantCandidateDto> = emptyList(),
)

@Serializable
data class DateCategoryDto(
    val key: String = "",
    @SerialName("group_key") val groupKey: String = "",
    val label: String = "",
    @SerialName("sort_order") val sortOrder: Int = 0,
    val color: String = "",
    val icon: String = "",
)

@Serializable
data class DateGroupDto(
    val key: String = "",
    val label: String = "",
    @SerialName("sort_order") val sortOrder: Int = 0,
    val color: String = "",
    val icon: String = "",
)

@Serializable
data class DateCatalogueSourceDto(
    val key: String = "source",
    val label: String = "Linked event",
    val color: String = "slate",
    val icon: String = "link",
)

@Serializable
data class DateCatalogueResponse(
    val locale: String = "en",
    val groups: List<DateGroupDto> = emptyList(),
    val categories: List<DateCategoryDto> = emptyList(),
    val source: DateCatalogueSourceDto? = null,
)
