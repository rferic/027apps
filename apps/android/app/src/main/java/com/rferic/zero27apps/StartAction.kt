package com.rferic.zero27apps

/**
 * The `start` extra a launch or push intent may carry, and where each one
 * navigates. Kept pure (no Activity) so the mapping is unit-tested: [accepted]
 * is the filter MainActivity forwards, and [targetOf] is the decision the two
 * navigation effects switch on.
 */
enum class StartTarget { INVITE, OWE_EXPENSE, OWE_GROUP, TODO_GROUP, TODO_NEW_TASK, FINANCES_GROUP, DATE_EVENT, ROUTINES }

object StartAction {
    /** The `start` values MainActivity forwards (all values, `modules`/`settings` included). */
    val accepted: Set<String> =
        setOf(
            "invite",
            "owe_expense",
            "owe_group",
            "todo_group",
            "todo_new_task",
            "finances_group",
            "date_event",
            "routines",
            "modules",
            "settings",
        )

    /** The navigation a recognized action triggers; null for the rest. */
    fun targetOf(action: String?): StartTarget? = when (action) {
        "invite" -> StartTarget.INVITE
        "owe_expense" -> StartTarget.OWE_EXPENSE
        "owe_group" -> StartTarget.OWE_GROUP
        "todo_group" -> StartTarget.TODO_GROUP
        "todo_new_task" -> StartTarget.TODO_NEW_TASK
        "finances_group" -> StartTarget.FINANCES_GROUP
        "date_event" -> StartTarget.DATE_EVENT
        "routines" -> StartTarget.ROUTINES
        else -> null
    }

    /**
     * The launch a push notification opens: the `start` action, the group it
     * names and, for a dates reminder, the event id (`resource_id`) so the tap
     * lands on the right event instead of just the module.
     */
    fun pushLaunch(data: Map<String, String>): PushLaunch {
        val isInvitation = data["key"] == "push.invitation_requested" ||
            data["key"] == "push.invitation_request_resolved"
        val isTodo = data["key"]?.startsWith("push.todo_") == true
        val isFinances = data["key"]?.startsWith("push.finances_") == true
        val isDates = data["key"] == "push.dates_reminder"
        val start = when {
            isInvitation -> "invite"
            isDates -> "date_event"
            isTodo -> "todo_group"
            isFinances -> "finances_group"
            else -> "owe_group"
        }
        val group = data["target"]?.takeIf { it.isNotBlank() }
        val event = if (isDates) data["resource_id"]?.takeIf { it.isNotBlank() } else null
        return PushLaunch(start, group, event)
    }
}

data class PushLaunch(val start: String, val group: String?, val event: String?)
