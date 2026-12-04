package com.rferic.zero27apps.ui.screens

import com.rferic.zero27apps.ui.components.ModuleLogo
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.Spacer
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.MailOutline
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Badge
import androidx.compose.material3.BadgedBox
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.rferic.zero27apps.data.ApiClient
import com.rferic.zero27apps.data.ApiException
import com.rferic.zero27apps.data.TodoBoardDto
import com.rferic.zero27apps.data.TodoCandidateDto
import com.rferic.zero27apps.data.TodoCreateTaskBody
import com.rferic.zero27apps.data.TodoGroupDto
import com.rferic.zero27apps.data.TodoMemberDto
import com.rferic.zero27apps.data.TodoRequestDto
import com.rferic.zero27apps.data.TodoSeasonDto
import com.rferic.zero27apps.data.TodoTaskDetailResponse
import com.rferic.zero27apps.data.TodoTaskDto
import com.rferic.zero27apps.data.TodoUpdateGroupBody
import com.rferic.zero27apps.data.TodoUpdateTaskBody
import com.rferic.zero27apps.ui.components.AppSheet
import com.rferic.zero27apps.ui.i18n.LocalStrings
import com.rferic.zero27apps.ui.theme.LocalPalette
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/** Which part of the module is on screen; back walks up this stack. */
private enum class TodoPane { GROUPS, MY_TASKS, GROUP, REQUESTS, POWER, SEASON }

/** The new-task dialog: `group` is fixed inside a group, chosen from the "+" otherwise. */
data class TodoTaskFormTarget(val group: TodoGroupDto?)

/**
 * NotNow in the app: groups of post-its, the personal group, requests to take a
 * task and the power season.
 *
 * The rules live in the module's API: this screen only asks for the next action
 * and shows what comes back. A task is pending or done, free or held, and only
 * its holder completes it.
 */
@Composable
fun TodoScreen(
    api: ApiClient,
    userId: String?,
    locale: String,
    moduleName: String = "NotNow",
    moduleIconUrl: String? = null,
    moduleIconHeaders: Map<String, String> = emptyMap(),
    onBack: () -> Unit,
    startAction: String? = null,
    onStartConsumed: () -> Unit = {},
    initialGroupId: String? = null,
    onInitialGroupConsumed: () -> Unit = {},
) {
    val palette = LocalPalette.current
    val strings = LocalStrings.current
    val scope = rememberCoroutineScope()

    var pane by remember { mutableStateOf(TodoPane.GROUPS) }
    // The last list this module showed: painted at once, refreshed behind.
    var groups by remember { mutableStateOf(TodoSnapshot.groups) }
    var open by remember { mutableStateOf<TodoGroupDto?>(null) }
    var tasks by remember { mutableStateOf<List<TodoTaskDto>>(emptyList()) }
    var members by remember { mutableStateOf<List<TodoMemberDto>>(emptyList()) }
    var candidates by remember { mutableStateOf<List<TodoCandidateDto>>(emptyList()) }
    var candidateQuery by remember { mutableStateOf("") }
    var candidatesLoading by remember { mutableStateOf(false) }
    var candidatesDenied by remember { mutableStateOf(false) }
    var candidatesError by remember { mutableStateOf(false) }
    var board by remember { mutableStateOf<TodoBoardDto?>(null) }
    var seasons by remember { mutableStateOf<List<TodoSeasonDto>>(emptyList()) }
    var archived by remember { mutableStateOf<TodoSeasonDto?>(null) }
    var requests by remember { mutableStateOf<List<TodoRequestDto>>(emptyList()) }
    var requestTab by remember { mutableStateOf("incoming") }
    var detail by remember { mutableStateOf<TodoTaskDetailResponse?>(null) }
    var taskForm by remember { mutableStateOf<TodoTaskFormTarget?>(null) }
    var groupForm by remember { mutableStateOf(false) }
    var editingGroup by remember { mutableStateOf<TodoGroupDto?>(null) }
    var settingsOpen by remember { mutableStateOf(false) }
    // The one filter of both lists: off hides done, on shows it at the bottom.
    var showDone by remember { mutableStateOf(false) }
    var myShowDone by remember { mutableStateOf(false) }
    // Null until «Mis tareas» has answered: the card then paints its count.
    var myTasks by remember { mutableStateOf<List<TodoTaskDto>?>(null) }
    // Pending incoming requests, for the front door's requests card.
    var incomingPending by remember { mutableStateOf<Int?>(null) }
    // Tasks completed a moment ago: the card stays to show its green, then goes.
    var justDone by remember { mutableStateOf<Set<String>>(emptySet()) }
    // The front door's «Ordenar» mode: arrows instead of opening a group.
    var ordering by remember { mutableStateOf(false) }
    // True while a group's first read flies: the previous group's list is gone,
    // so a spinner takes its place instead of showing somebody else's tasks.
    var tasksLoading by remember { mutableStateOf(false) }
    // Whether the front door's list has answered: a first task needs a list.
    var groupsLoaded by remember { mutableStateOf(false) }
    // Tasks this session asked for: the card says «Pedida» until it is answered.
    var requested by remember { mutableStateOf<Set<String>>(emptySet()) }
    var error by remember { mutableStateOf<String?>(null) }
    var busy by remember { mutableStateOf(false) }

    fun fail(cause: Throwable) {
        error = when (cause) {
            is ApiException -> cause.message ?: cause.code
            else -> strings.tryAgain
        }
    }

    fun loadGroups() {
        scope.launch {
            busy = true
            try {
                groups = api.todoGroups()
            } catch (cause: Throwable) {
                fail(cause)
            } finally {
                busy = false
                groupsLoaded = true
            }
        }
    }

    /** The pending count of the front door and the list «Mis tareas» share one read. */
    fun loadMyTasks() {
        scope.launch {
            try {
                myTasks = api.todoMyTasks()
            } catch (cause: Throwable) {
                fail(cause)
            }
        }
    }

    /** The front door's requests count; a failure leaves the card quiet, not an error. */
    fun loadIncoming() {
        scope.launch {
            runCatching { api.todoRequests("incoming").count { it.state == "pending" } }
                .onSuccess { incomingPending = it }
        }
    }

    fun refreshGroup(group: TodoGroupDto? = open) {
        val current = group ?: return
        scope.launch {
            try {
                tasks = api.todoTasks(current.id)
                members = runCatching { api.todoMembers(current.id) }.getOrDefault(members)
                board = if (current.powerEnabled) runCatching { api.todoBoard(current.id) }.getOrNull() else null
                val refreshed = runCatching { api.todoGroups() }.getOrNull()
                if (refreshed != null) {
                    groups = refreshed
                    open = refreshed.firstOrNull { it.id == current.id } ?: current
                }
            } catch (cause: Throwable) {
                fail(cause)
            }
        }
    }

    /**
     * The front door's reorder mode. The arrow moves the row at once and the
     * order is saved behind; a failure puts the list back as it was.
     */
    fun moveGroup(from: Int, to: Int) {
        if (from == to || to !in groups.indices) return
        val before = groups
        val next = moved(groups, from, to)
        groups = next
        scope.launch {
            try {
                groups = api.todoReorderGroups(next.map { it.id })
            } catch (cause: Throwable) {
                groups = before
                fail(cause)
            }
        }
    }

    /**
     * Taking a task and letting it go: the card answers the tap, then the
     * server is told. A failure restores the list as it was.
     */
    fun setAssignee(task: TodoTaskDto, mine: Boolean, inMyTasks: Boolean) {
        val beforeMine = myTasks
        val beforeTasks = tasks
        fun flip(list: List<TodoTaskDto>): List<TodoTaskDto> = list.map {
            if (it.id != task.id) {
                it
            } else {
                it.copy(
                    assigneeId = if (mine) userId else null,
                    assigneeName = if (mine) it.assigneeName else "",
                )
            }
        }
        if (inMyTasks) myTasks = myTasks?.let(::flip) else tasks = flip(tasks)
        scope.launch {
            try {
                if (mine) api.todoClaim(task.id) else api.todoRelease(task.id)
                if (inMyTasks) loadMyTasks() else refreshGroup()
            } catch (cause: Throwable) {
                if (inMyTasks) myTasks = beforeMine else tasks = beforeTasks
                fail(cause)
            }
        }
    }

    /** Asking for somebody else's task: the card says «Pedida» straight away. */
    fun requestTask(task: TodoTaskDto) {
        requested = requested + task.id
        scope.launch {
            try {
                api.todoRequest(task.id)
            } catch (cause: Throwable) {
                requested = requested - task.id
                fail(cause)
            }
        }
    }

    /**
     * Mark done / undo: the card flips at once and the server catches up. A
     * completion keeps its card on screen for a beat — green, checked, struck
     * through — before it leaves with the list's own animation; a failure puts
     * the card back and shows why.
     */
    fun setDone(task: TodoTaskDto, done: Boolean, inMyTasks: Boolean) {
        if (inMyTasks) myTasks = myTasks?.let { withDone(it, task.id, done) }
        else tasks = withDone(tasks, task.id, done)
        justDone = if (done) justDone + task.id else justDone - task.id
        scope.launch {
            try {
                if (done) api.todoComplete(task.id) else api.todoReopen(task.id)
                if (inMyTasks) loadMyTasks() else refreshGroup()
                if (done) {
                    delay(520)
                    justDone = justDone - task.id
                }
            } catch (cause: Throwable) {
                if (inMyTasks) myTasks = myTasks?.let { withDone(it, task.id, !done) }
                else tasks = withDone(tasks, task.id, !done)
                justDone = justDone - task.id
                fail(cause)
            }
        }
    }

    /** Opens a group; the list itself is read by the effect below. */
    fun openGroup(group: TodoGroupDto) {
        // A different group starts with nothing of the previous one on screen.
        if (group.id != open?.id) {
            tasks = emptyList()
            members = emptyList()
            board = null
            seasons = emptyList()
            justDone = emptySet()
            tasksLoading = true
        }
        open = group
        pane = TodoPane.GROUP
        // The toggle belongs to the list just left, not to the one opening.
        showDone = false
    }

    /** «Mis tareas»: the list, refreshed behind whatever it already had. */
    fun openMyTasks() {
        pane = TodoPane.MY_TASKS
        loadMyTasks()
    }

    fun openTask(id: String) {
        scope.launch {
            try {
                detail = api.todoTask(id)
            } catch (cause: Throwable) {
                fail(cause)
            }
        }
    }

    /**
     * A row of «Mis tareas» opens its group with that task: the group may not be
     * in the cached list yet (a cold start, a new group), so the API answers.
     */
    fun openMyTask(task: TodoTaskDto) {
        scope.launch {
            val group = groups.firstOrNull { it.id == task.groupId }
                ?: runCatching { api.todoGroup(task.groupId) }.getOrNull()
            if (group != null) {
                openGroup(group)
                openTask(task.id)
            }
        }
    }

    /** One list, two readers: the pane and the front door's badge. */
    fun syncRequests(loaded: List<TodoRequestDto>) {
        requests = loaded
        if (requestTab == "incoming") {
            incomingPending = loaded.count { it.state == "pending" }
        }
    }

    fun openRequests(direction: String) {
        requestTab = direction
        pane = TodoPane.REQUESTS
        scope.launch {
            try {
                syncRequests(api.todoRequests(direction))
            } catch (cause: Throwable) {
                fail(cause)
            }
        }
    }


    fun openPower() {
        val group = open ?: return
        pane = TodoPane.POWER
        scope.launch {
            try {
                board = api.todoBoard(group.id)
                seasons = runCatching { api.todoSeasons(group.id) }.getOrDefault(emptyList())
            } catch (cause: Throwable) {
                fail(cause)
            }
        }
    }

    /**
     * The owner's picker asks for a name fragment, never for the instance's
     * people. Short fragments stay on the phone, and changing the query cancels
     * the previous request so an older answer cannot replace a newer one.
     */
    LaunchedEffect(settingsOpen, open?.id, candidateQuery) {
        if (!settingsOpen) return@LaunchedEffect
        val group = open ?: return@LaunchedEffect
        if (!shouldSearchCandidates(candidateQuery)) {
            candidates = emptyList()
            candidatesError = false
            return@LaunchedEffect
        }
        // A short pause: the field is typed, not tapped, and one request per
        // word beats one per keystroke.
        delay(300)
        candidatesLoading = true
        try {
            candidates = api.todoCandidates(group.id, candidateQuery.trim())
            candidatesDenied = false
            candidatesError = false
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (cause: Throwable) {
            if (cause is ApiException && cause.status == 403) {
                candidatesDenied = true
            } else {
                candidatesError = true
            }
        } finally {
            candidatesLoading = false
        }
    }

    LaunchedEffect(groups) { TodoSnapshot.groups = groups }
    LaunchedEffect(api) { loadGroups() }
    // The front door's count and the «Mis tareas» list are the same read; a new
    // pane or a return to the groups refreshes it behind what is on screen.
    LaunchedEffect(pane) {
        if (pane == TodoPane.GROUPS || pane == TodoPane.MY_TASKS) {
            loadMyTasks()
            loadIncoming()
        }
    }
    LaunchedEffect(initialGroupId) {
        val id = initialGroupId ?: return@LaunchedEffect
        // The first frame has no groups yet: resolve the id through the API
        // instead of dropping it on an empty list (OweNoScreen does the same).
        busy = true
        try {
            resolveLaunchGroup(
                id = id,
                known = { groups.firstOrNull { it.id == id } },
                fetch = { api.todoGroup(it) },
            )?.let(::openGroup)
        } finally {
            busy = false
            // Consumed once the id has been asked for, never before.
            onInitialGroupConsumed()
        }
    }
    // One query for the open group: a new group replaces the list instead of
    // merging into the previous one.
    LaunchedEffect(pane, open?.id) {
        if (pane != TodoPane.GROUP) return@LaunchedEffect
        val group = open ?: return@LaunchedEffect
        busy = true
        tasksLoading = true
        try {
            tasks = api.todoTasks(group.id)
            members = runCatching { api.todoMembers(group.id) }.getOrDefault(emptyList())
            board = if (group.powerEnabled) runCatching { api.todoBoard(group.id) }.getOrNull() else null
        } catch (cause: Throwable) {
            fail(cause)
        } finally {
            busy = false
            tasksLoading = false
        }
    }
    // A quick action to add a task needs somewhere to put it: with no lists the
    // module opens the list form instead of a task form with no destination.
    LaunchedEffect(startAction, groupsLoaded, groups) {
        if (startAction != "new_task" || !groupsLoaded) return@LaunchedEffect
        if (groups.isEmpty()) groupForm = true else taskForm = TodoTaskFormTarget(open)
        onStartConsumed()
    }

    val inDetail = detail != null
    val inAnyDialog = taskForm != null || groupForm || editingGroup != null || settingsOpen
    BackHandler(enabled = pane != TodoPane.GROUPS || inDetail || inAnyDialog) {
        when {
            taskForm != null -> taskForm = null
            groupForm -> groupForm = false
            editingGroup != null -> editingGroup = null
            settingsOpen -> settingsOpen = false
            inDetail -> detail = null
            pane == TodoPane.SEASON -> pane = TodoPane.POWER
            pane != TodoPane.GROUPS -> pane = TodoPane.GROUPS
        }
    }

    // The shell paints the app gradient; a flat background here made NotNow a
    // different app from the rest. The module adds only its own content.
    Box(Modifier.fillMaxSize()) {
        Column(Modifier.fillMaxSize()) {
            TodoHeader(
                logoUrl = moduleIconUrl,
                logoIconHeaders = moduleIconHeaders,
                title = when (pane) {
                    TodoPane.GROUPS -> moduleName
                    TodoPane.MY_TASKS -> strings.todoMyTasks
                    TodoPane.GROUP -> open?.name ?: moduleName
                    TodoPane.REQUESTS -> strings.todoRequests
                    TodoPane.POWER -> "${strings.todoPower} · ${open?.name ?: ""}"
                    TodoPane.SEASON -> "${strings.todoResults} · ${archived?.number ?: ""}"
                },
                onBack = {
                    when {
                        pane == TodoPane.SEASON -> pane = TodoPane.POWER
                        pane != TodoPane.GROUPS -> pane = TodoPane.GROUPS
                        else -> onBack()
                    }
                },
                trailing = when (pane) {
                    TodoPane.GROUP, TodoPane.GROUPS -> strings.todoRequests to { openRequests("incoming") }
                    else -> null
                },
                trailingBadge = incomingPending,
                onSettings = if (pane == TodoPane.GROUP) {
                    {
                        settingsOpen = true
                        // A new dialog starts empty: neither yesterday's search
                        // nor its answer belongs to this group.
                        candidateQuery = ""
                        candidates = emptyList()
                        candidatesDenied = false
                        candidatesError = false
                    }
                } else null,
            )

            when (pane) {
                TodoPane.GROUPS -> TodoModulePane(
                    groups = groups,
                    myPending = myTasks?.count { !it.done },
                    busy = busy,
                    onOpen = ::openGroup,
                    onMyTasks = ::openMyTasks,
                    onNewGroup = { groupForm = true },
                    ordering = ordering,
                    onToggleOrder = { ordering = !ordering },
                    onMoveGroup = ::moveGroup,
                )

                TodoPane.MY_TASKS -> TodoMyTasksPane(
                    tasks = myTasks.orEmpty(),
                    loading = myTasks == null,
                    showDone = myShowDone,
                    keepDone = justDone,
                    requested = requested,
                    locale = locale,
                    userId = userId,
                    onToggleShowDone = { myShowDone = !myShowDone },
                    onOpenTask = ::openMyTask,
                    onClaim = { setAssignee(it, mine = true, inMyTasks = true) },
                    onComplete = { setDone(it, done = true, inMyTasks = true) },
                    onReopen = { setDone(it, done = false, inMyTasks = true) },
                    onRequest = { requestTask(it) },
                    onDelete = { task ->
                        scope.launch {
                            try { api.todoDeleteTask(task.id); loadMyTasks() } catch (cause: Throwable) { fail(cause) }
                        }
                    },
                )

                TodoPane.GROUP -> TodoGroupPane(
                    group = open,
                    tasks = tasks,
                    board = board,
                    showDone = showDone,
                    keepDone = justDone,
                    requested = requested,
                    loading = tasksLoading,
                    locale = locale,
                    userId = userId,
                    onToggleShowDone = { showDone = !showDone },
                    onNewTask = { taskForm = TodoTaskFormTarget(open) },
                    onPower = ::openPower,
                    onOpenTask = ::openTask,
                    onClaim = { setAssignee(it, mine = true, inMyTasks = false) },
                    onComplete = { setDone(it, done = true, inMyTasks = false) },
                    onReopen = { setDone(it, done = false, inMyTasks = false) },
                    onRequest = { requestTask(it) },
                    onDelete = { task ->
                        scope.launch {
                            try { api.todoDeleteTask(task.id); refreshGroup() } catch (cause: Throwable) { fail(cause) }
                        }
                    },
                )

                TodoPane.REQUESTS -> TodoRequestsPane(
                    requests = requests,
                    tab = requestTab,
                    onTab = ::openRequests,
                    onAccept = { request ->
                        scope.launch {
                            try {
                                api.todoAcceptRequest(request.id)
                                syncRequests(api.todoRequests(requestTab))
                                refreshGroup()
                            } catch (cause: Throwable) {
                                fail(cause)
                            }
                        }
                    },
                    onDeny = { request ->
                        scope.launch {
                            try {
                                api.todoDenyRequest(request.id)
                                syncRequests(api.todoRequests(requestTab))
                            } catch (cause: Throwable) {
                                fail(cause)
                            }
                        }
                    },
                )

                TodoPane.POWER -> TodoPowerPane(
                    group = open,
                    board = board,
                    seasons = seasons,
                    isOwner = open?.ownerId != null && open?.ownerId == userId,
                    userId = userId,
                    onCloseSeason = {
                        val group = open ?: return@TodoPowerPane
                        scope.launch {
                            try {
                                api.todoCloseSeason(group.id)
                                board = api.todoBoard(group.id)
                                seasons = api.todoSeasons(group.id)
                                groups = api.todoGroups()
                            } catch (cause: Throwable) {
                                fail(cause)
                            }
                        }
                    },
                    onOpenSeason = { number ->
                        val group = open ?: return@TodoPowerPane
                        scope.launch {
                            try {
                                archived = api.todoSeason(group.id, number)
                                pane = TodoPane.SEASON
                            } catch (cause: Throwable) {
                                fail(cause)
                            }
                        }
                    },
                )

                TodoPane.SEASON -> TodoSeasonPane(season = archived, userId = userId)
            }
        }

        taskForm?.let { target ->
            TodoTaskFormDialog(
                groups = groups,
                target = target,
                members = if (target.group?.id == open?.id) members else emptyList(),
                userId = userId,
                locale = locale,
                onDismiss = { taskForm = null },
                onCreate = { groupId, body ->
                    scope.launch {
                        try {
                            api.todoCreateTask(groupId, body)
                            taskForm = null
                            val group = groups.firstOrNull { it.id == groupId }
                            if (group != null) {
                                if (open?.id == group.id) refreshGroup() else openGroup(group)
                            }
                        } catch (cause: Throwable) {
                            fail(cause)
                        }
                    }
                },
            )
        }

        if (groupForm) {
            TodoGroupFormDialog(
                onDismiss = { groupForm = false },
                onSave = { name, power, period ->
                    scope.launch {
                        try {
                            val group = api.todoCreateGroup(name, power, period)
                            groupForm = false
                            groups = api.todoGroups()
                            openGroup(group)
                        } catch (cause: Throwable) {
                            fail(cause)
                        }
                    }
                },
            )
        }

        editingGroup?.let { group ->
            TodoGroupFormDialog(
                existing = group,
                onDismiss = { editingGroup = null },
                onSave = { name, power, period ->
                    scope.launch {
                        try {
                            val updated = api.todoUpdateGroup(
                                group.id,
                                TodoUpdateGroupBody(name = name, powerEnabled = power, powerPeriod = period),
                            )
                            editingGroup = null
                            open = updated
                            groups = api.todoGroups()
                        } catch (cause: Throwable) {
                            fail(cause)
                        }
                    }
                },
            )
        }

        if (settingsOpen && open != null) {
            TodoGroupSettingsDialog(
                group = open!!,
                members = members,
                candidates = candidates,
                candidateQuery = candidateQuery,
                candidatesLoading = candidatesLoading,
                candidatesDenied = candidatesDenied,
                candidatesError = candidatesError,
                isOwner = open?.ownerId != null && open?.ownerId == userId,
                onDismiss = { settingsOpen = false },
                onQueryChange = { candidateQuery = it },
                onAddMember = { candidate ->
                    scope.launch {
                        try {
                            members = api.todoAddMember(open!!.id, candidate.id)
                        } catch (cause: Throwable) {
                            fail(cause)
                        }
                    }
                },
                onRemoveMember = { memberId ->
                    scope.launch {
                        try {
                            members = api.todoRemoveMember(open!!.id, memberId)
                            refreshGroup()
                        } catch (cause: Throwable) {
                            fail(cause)
                        }
                    }
                },
                onEdit = { editingGroup = open },
                onLeave = {
                    val groupId = open!!.id
                    scope.launch {
                        try {
                            api.todoLeaveGroup(groupId)
                            // Out of the group: nothing in it is ours to show, so
                            // the whole stack closes onto the groups pane. The list
                            // drops it even when the refresh itself fails.
                            settingsOpen = false
                            open = null
                            tasks = emptyList()
                            members = emptyList()
                            detail = null
                            pane = TodoPane.GROUPS
                            groups = runCatching { api.todoGroups() }
                                .getOrDefault(groups.filterNot { it.id == groupId })
                        } catch (cause: Throwable) {
                            fail(cause)
                        }
                    }
                },
                onDelete = {
                    scope.launch {
                        try {
                            api.todoDeleteGroup(open!!.id)
                            settingsOpen = false
                            open = null
                            detail = null
                            pane = TodoPane.GROUPS
                            groups = api.todoGroups()
                        } catch (cause: Throwable) {
                            fail(cause)
                        }
                    }
                },
            )
        }

        detail?.let { current ->
            TodoTaskDetailSheet(
                detail = current,
                userId = userId,
                canEdit = current.task?.let { it.assigneeId == null || it.assigneeId == userId } == true,
                powerEnabled = open?.powerEnabled == true,
                timezone = open?.timezone ?: "Europe/Madrid",
                locale = locale,
                onDismiss = {
                    detail = null
                    refreshGroup()
                },
                onSave = { body ->
                    scope.launch {
                        try {
                            api.todoUpdateTask(current.task!!.id, body)
                            openTask(current.task!!.id)
                            refreshGroup()
                        } catch (cause: Throwable) {
                            fail(cause)
                        }
                    }
                },
                onClaim = {
                    scope.launch {
                        try {
                            api.todoClaim(current.task!!.id)
                            openTask(current.task!!.id)
                            refreshGroup()
                        } catch (cause: Throwable) {
                            fail(cause)
                        }
                    }
                },
                onRelease = {
                    current.task?.let { task ->
                        detail = current.copy(task = task.copy(assigneeId = null, assigneeName = ""))
                        setAssignee(task, mine = false, inMyTasks = false)
                    }
                },
                // The sheet flips at once too, and one call does the work: the
                // same optimistic toggle the cards use, never a second request.
                onComplete = {
                    current.task?.let { task ->
                        detail = current.copy(task = task.copy(state = "done"))
                        setDone(task, done = true, inMyTasks = false)
                    }
                },
                onReopen = {
                    current.task?.let { task ->
                        detail = current.copy(task = task.copy(state = "pending"))
                        setDone(task, done = false, inMyTasks = false)
                    }
                },
                onRequest = {
                    scope.launch {
                        try {
                            api.todoRequest(current.task!!.id)
                            refreshGroup()
                        } catch (cause: Throwable) {
                            fail(cause)
                        }
                    }
                },
                onDelete = {
                    scope.launch {
                        try {
                            api.todoDeleteTask(current.task!!.id)
                            detail = null
                            refreshGroup()
                        } catch (cause: Throwable) {
                            fail(cause)
                        }
                    }
                },
            )
        }

        error?.let { message ->
            // The same modal as the rest of the app instead of a stock
            // `AlertDialog`, whose 24 sp title and floating box read as another
            // product next to OweNo's sheets.
            AppSheet(
                onDismissRequest = { error = null },
                title = message,
                primaryLabel = strings.close,
                onPrimary = { error = null },
            )
        }
    }
}

/**
 * The module's top bar, measured like OweNo's: a 48 dp `IconButton` with the
 * Material back arrow tinted `foreground`, a 20 sp bold title, and the trailing
 * actions as `IconButton`s. The old glyph `"‹"` at 26 sp with a text button
 * next to it was the only screen in the app with its own header.
 */
@Composable
private fun TodoHeader(
    title: String,
    onBack: () -> Unit,
    trailing: Pair<String, () -> Unit>?,
    trailingBadge: Int? = null,
    onSettings: (() -> Unit)?,
    logoUrl: String? = null,
    logoIconHeaders: Map<String, String> = emptyMap(),
) {
    val palette = LocalPalette.current
    val strings = LocalStrings.current
    Row(
        Modifier
            .fillMaxWidth()
            .padding(start = 20.dp, end = 20.dp, top = 20.dp, bottom = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        IconButton(onClick = onBack) {
            Icon(
                Icons.AutoMirrored.Filled.ArrowBack,
                contentDescription = strings.back,
                tint = palette.foreground,
            )
        }
        // The module travels with its logo: same corner of every pane.
        ModuleLogo(logoUrl, logoIconHeaders, 28.dp, title)
        Spacer(Modifier.width(8.dp))
        Text(
            title,
            fontSize = 20.sp,
            fontWeight = FontWeight.Bold,
            color = palette.foreground,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.weight(1f),
        )
        trailing?.let { (label, action) ->
            IconButton(onClick = action) {
                val count = trailingBadge ?: 0
                if (count > 0) {
                    BadgedBox(
                        badge = {
                            Badge(
                                containerColor = palette.accent,
                                contentColor = palette.accentForeground,
                            ) { Text("$count", fontSize = 10.sp, fontWeight = FontWeight.Bold) }
                        },
                    ) {
                        Icon(Icons.Filled.MailOutline, contentDescription = label, tint = palette.foreground)
                    }
                } else {
                    Icon(Icons.Filled.MailOutline, contentDescription = label, tint = palette.foreground)
                }
            }
        }
        onSettings?.let { action ->
            IconButton(onClick = action) {
                Icon(Icons.Filled.Settings, contentDescription = strings.settings, tint = palette.foreground)
            }
        }
    }
}
