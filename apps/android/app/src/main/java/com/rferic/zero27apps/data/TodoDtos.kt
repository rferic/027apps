package com.rferic.zero27apps.data

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonPrimitive

/**
 * NotNow (the `todo` module). A group holds post-its; each user also has a
 * personal group with one member. A task is pending or done and has one holder
 * or none: free tasks are taken, held ones are completed by their holder only.
 */

@Serializable
data class TodoGroupDto(
    val id: String,
    val name: String,
    val kind: String = "group",
    @SerialName("ownerId") val ownerId: String? = null,
    val timezone: String = "Europe/Madrid",
    val powerEnabled: Boolean = false,
    val powerPeriod: String = "infinite",
    val seasonNumber: Int = 1,
    val seasonStartedOn: String = "",
    val memberCount: Int = 0,
    val pendingCount: Int = 0,
    val taskCount: Int = 0,
    val doneCount: Int = 0,
) {
    val personal: Boolean get() = kind == "personal"
}

@Serializable
data class TodoReorderGroupsBody(
    @SerialName("group_ids") val groupIds: List<String>,
)

@Serializable
data class TodoGroupsResponse(val groups: List<TodoGroupDto> = emptyList())

@Serializable
data class TodoGroupResponse(val group: TodoGroupDto? = null)

@Serializable
data class TodoMemberDto(
    val userId: String,
    val displayName: String = "",
    val role: String = "member",
)

@Serializable
data class TodoMembersResponse(val members: List<TodoMemberDto> = emptyList())

@Serializable
data class TodoTaskDto(
    val id: String,
    val groupId: String,
    val title: String,
    val notes: String? = null,
    val power: Int? = null,
    val assigneeId: String? = null,
    val assigneeName: String = "",
    val state: String = "pending",
    val recurrence: String = "none",
    val keepAssignee: Boolean = false,
    val plannedOn: String? = null,
    val plannedTime: String? = null,
    val dueOn: String? = null,
    val dueTime: String? = null,
    val periodStart: String? = null,
    val periodEnd: String? = null,
    val repeatUntil: String? = null,
    val completedAt: String? = null,
    /**
     * Only «My tasks» fills this: the group's name travels with the task so the
     * list can name it without a second read. A group's own list leaves it blank.
     */
    val groupName: String = "",
) {
    val done: Boolean get() = state == "done"
    val free: Boolean get() = assigneeId == null
    val periodic: Boolean get() = recurrence != "none"
    val planned: Boolean get() = plannedOn != null
}

@Serializable
data class TodoTasksResponse(
    val tasks: List<TodoTaskDto> = emptyList(),
    val nextCursor: String? = null,
)

/** «My tasks»: the same task rows, each naming its group. */
@Serializable
data class TodoMyTasksResponse(val tasks: List<TodoTaskDto> = emptyList())

@Serializable
data class TodoTaskResponse(val task: TodoTaskDto? = null)

/** One period of a recurring task, or the day a one-off was done. */
@Serializable
data class TodoOccurrenceDto(
    val id: String,
    val periodStart: String = "",
    val periodEnd: String = "",
    val outcome: String = "missed",
    val completedAt: String? = null,
    val completedByName: String = "",
)

@Serializable
data class TodoTaskDetailResponse(
    val task: TodoTaskDto? = null,
    val occurrences: List<TodoOccurrenceDto> = emptyList(),
)

@Serializable
data class TodoRequestDto(
    val id: String,
    val groupId: String,
    val taskId: String,
    val requesterId: String? = null,
    val state: String = "pending",
    val createdAt: String = "",
    val expiresAt: String = "",
    val resolvedAt: String? = null,
    val taskTitle: String = "",
    val groupName: String = "",
    val requesterName: String = "",
)

@Serializable
data class TodoRequestsResponse(val requests: List<TodoRequestDto> = emptyList())

@Serializable
data class TodoRequestResponse(val request: TodoRequestDto? = null)

@Serializable
data class TodoPowerRow(
    val userId: String? = null,
    val displayName: String = "",
    val points: Int = 0,
    val tasksDone: Int = 0,
    val position: Int = 0,
)

@Serializable
data class TodoBoardDto(
    val seasonNumber: Int = 1,
    val period: String = "infinite",
    val startedOn: String = "",
    val rows: List<TodoPowerRow> = emptyList(),
)

@Serializable
data class TodoBoardResponse(val board: TodoBoardDto? = null)

@Serializable
data class TodoSeasonDto(
    val number: Int,
    val period: String = "infinite",
    val startedOn: String = "",
    val closedOn: String? = null,
    val rows: List<TodoPowerRow> = emptyList(),
)

@Serializable
data class TodoSeasonsResponse(val seasons: List<TodoSeasonDto> = emptyList())

@Serializable
data class TodoSeasonResponse(val season: TodoSeasonDto? = null)

/** Bodies the app sends; the server validates them again with zod. */
@Serializable
data class TodoCreateTaskBody(
    val title: String,
    val notes: String? = null,
    val power: Int? = null,
    @SerialName("assignee_id") val assigneeId: String? = null,
    @SerialName("planned_on") val plannedOn: String? = null,
    @SerialName("planned_time") val plannedTime: String? = null,
    @SerialName("due_on") val dueOn: String? = null,
    @SerialName("due_time") val dueTime: String? = null,
    val recurrence: String = "none",
    @SerialName("repeat_until") val repeatUntil: String? = null,
    @SerialName("keep_assignee") val keepAssignee: Boolean = false,
)

/**
 * An edit. Absent means "leave it"; the four dates carry a `JsonElement`
 * because with `explicitNulls = false` a Kotlin null is dropped from the body,
 * and emptying a date has to reach the server as an explicit null. Build them
 * with [todoDateField].
 */
@Serializable
data class TodoUpdateTaskBody(
    val title: String? = null,
    val notes: String? = null,
    val power: Int? = null,
    @SerialName("planned_on") val plannedOn: JsonElement? = null,
    @SerialName("planned_time") val plannedTime: JsonElement? = null,
    @SerialName("due_on") val dueOn: JsonElement? = null,
    @SerialName("due_time") val dueTime: JsonElement? = null,
    @SerialName("repeat_until") val repeatUntil: JsonElement? = null,
)

/** The text, or an explicit null that clears the field. */
fun todoDateField(value: String?): JsonElement =
    value?.trim()?.ifBlank { null }?.let { JsonPrimitive(it) } ?: JsonNull

@Serializable
data class TodoCreateGroupBody(
    val name: String,
    val timezone: String? = null,
    @SerialName("power_enabled") val powerEnabled: Boolean? = null,
    @SerialName("power_period") val powerPeriod: String? = null,
)

@Serializable
data class TodoUpdateGroupBody(
    val name: String? = null,
    val timezone: String? = null,
    @SerialName("power_enabled") val powerEnabled: Boolean? = null,
    @SerialName("power_period") val powerPeriod: String? = null,
)

@Serializable
data class TodoAddMemberBody(@SerialName("user_id") val userId: String)

/** One person the owner can add: the id the write needs and the name to show. */
@Serializable
data class TodoCandidateDto(
    val id: String,
    val displayName: String = "",
)

@Serializable
data class TodoCandidatesResponse(val candidates: List<TodoCandidateDto> = emptyList())
