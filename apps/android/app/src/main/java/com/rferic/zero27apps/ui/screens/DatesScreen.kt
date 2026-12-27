package com.rferic.zero27apps.ui.screens

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.Edit
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.rferic.zero27apps.data.ApiClient
import com.rferic.zero27apps.data.ApiException
import com.rferic.zero27apps.data.DateEventDto
import com.rferic.zero27apps.data.DateParticipantCandidateDto
import com.rferic.zero27apps.ui.components.AppAlertDialog
import com.rferic.zero27apps.ui.components.AppFormSheet
import com.rferic.zero27apps.ui.components.LoadingIndicator
import com.rferic.zero27apps.ui.components.ModuleLogo
import com.rferic.zero27apps.ui.components.SelectableText
import com.rferic.zero27apps.ui.components.SentencesKeyboardOptions
import com.rferic.zero27apps.ui.dates.DateCategoryChip
import com.rferic.zero27apps.ui.dates.DateCategoryGlyph
import com.rferic.zero27apps.ui.dates.DatesCategoryPickerSheet
import com.rferic.zero27apps.ui.dates.DatesDateField
import com.rferic.zero27apps.ui.dates.DatesParticipantPicker
import com.rferic.zero27apps.ui.dates.DatesShapeOption
import com.rferic.zero27apps.ui.dates.DatesTimeField
import com.rferic.zero27apps.ui.dates.DatesTypeField
import com.rferic.zero27apps.ui.dates.dateCategoryTone
import com.rferic.zero27apps.ui.i18n.LocalStrings
import com.rferic.zero27apps.ui.i18n.Strings
import com.rferic.zero27apps.ui.theme.LocalIsDark
import com.rferic.zero27apps.ui.components.BottomActionDock
import com.rferic.zero27apps.ui.components.DialogConfirmButton
import com.rferic.zero27apps.ui.components.DialogDismissButton
import com.rferic.zero27apps.ui.components.destructiveDockAction
import com.rferic.zero27apps.ui.components.ghostDockAction
import com.rferic.zero27apps.ui.components.primaryDockAction
import com.rferic.zero27apps.ui.theme.LocalPalette
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch
import java.time.LocalDate
import java.time.YearMonth
import java.time.ZoneId
import java.time.ZoneOffset
import java.time.format.DateTimeFormatter
import java.time.format.TextStyle
import java.util.Locale

private enum class DatesTab { UPCOMING, CALENDAR }

/**
 * The Dates module in the app: Upcoming is the main screen (the owner's
 * requirement) with the month calendar as the second tab. Detail, create/edit
 * with the three time shapes, reminders, participants, source projections and
 * push deep links all live in this one module screen, matching the panel's
 * rules and the API's validation.
 */
@Composable
fun DatesScreen(
    api: ApiClient,
    userId: String?,
    timezone: String,
    locale: String,
    moduleName: String = "Dates",
    moduleIconUrl: String? = null,
    moduleIconHeaders: Map<String, String> = emptyMap(),
    onBack: () -> Unit,
    startAction: String? = null,
    onStartConsumed: () -> Unit = {},
    initialEventId: String? = null,
    onInitialEventConsumed: () -> Unit = {},
    onOpenOrigin: (String) -> Unit = {},
    /** Optional fixed "today" for deterministic tests; production uses the profile zone. */
    today: LocalDate? = null,
) {
    val palette = LocalPalette.current
    val strings = LocalStrings.current
    val scope = rememberCoroutineScope()
    val zone = remember(timezone) { runCatching { ZoneId.of(timezone) }.getOrElse { ZoneOffset.UTC } }
    val todayDate = remember(zone, today) { today ?: LocalDate.now(zone) }
    val todayKey = todayDate.toString()
    val todayMonth = remember(todayDate) { monthKeyOf(todayDate) }

    var tab by remember { mutableStateOf(DatesTab.UPCOMING) }
    var detail by remember { mutableStateOf<DateEventDto?>(null) }
    var formOpen by remember { mutableStateOf(false) }
    var editing by remember { mutableStateOf<DateEventDto?>(null) }
    var upcoming by remember { mutableStateOf<List<DateEventDto>>(emptyList()) }
    var upcomingLoaded by remember { mutableStateOf(false) }
    var upcomingLoading by remember { mutableStateOf(false) }
    var upcomingError by remember { mutableStateOf<String?>(null) }
    var month by remember { mutableStateOf(todayMonth) }
    var monthEvents by remember { mutableStateOf<List<DateEventDto>>(emptyList()) }
    var monthLoaded by remember { mutableStateOf(false) }
    var monthLoading by remember { mutableStateOf(false) }
    var monthError by remember { mutableStateOf<String?>(null) }
    val monthJob = remember { arrayOfNulls<Job>(1) }
    val monthRequest = remember { intArrayOf(0) }
    var formBusy by remember { mutableStateOf(false) }
    var selectedDay by remember { mutableStateOf<String?>(null) }
    var candidates by remember { mutableStateOf<List<DateParticipantCandidateDto>>(emptyList()) }
    var peopleNames by remember { mutableStateOf<Map<String, String>>(emptyMap()) }
    var catalogue by remember { mutableStateOf(DateCatalogueOptions()) }
    var errorText by remember { mutableStateOf<String?>(null) }
    var notice by remember { mutableStateOf<String?>(null) }
    var confirmDelete by remember { mutableStateOf<DateEventDto?>(null) }
    var confirmLeave by remember { mutableStateOf<DateEventDto?>(null) }
    var googleSettingsOpen by remember { mutableStateOf(false) }

    fun failureMessage(cause: Throwable): String = when (cause) {
        is ApiException -> dateApiErrorText(cause.code, strings)
        else -> strings.datesErrorGeneric
    }

    fun fail(cause: Throwable) {
        if (cause is CancellationException) throw cause
        errorText = failureMessage(cause)
    }

    fun loadUpcoming() {
        upcomingLoading = true
        scope.launch {
            try {
                upcoming = api.datesUpcoming()
                upcomingError = null
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (cause: Throwable) {
                val message = failureMessage(cause)
                upcomingError = message
                if (upcoming.isNotEmpty()) errorText = message
            } finally {
                upcomingLoading = false
                upcomingLoaded = true
            }
        }
    }

    fun loadMonth(target: String = month) {
        val range = monthRange(target) ?: return
        val requestId = monthRequest[0] + 1
        monthRequest[0] = requestId
        monthJob[0]?.cancel()
        monthLoading = true
        monthJob[0] = scope.launch {
            try {
                val loaded = api.datesRange(range.first, range.second)
                if (monthRequest[0] != requestId) return@launch
                monthEvents = loaded
                monthError = null
                monthLoaded = true
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (cause: Throwable) {
                if (monthRequest[0] != requestId) return@launch
                val message = failureMessage(cause)
                monthError = message
                monthLoaded = true
                if (monthEvents.isNotEmpty()) errorText = message
            } finally {
                if (monthRequest[0] == requestId) monthLoading = false
            }
        }
    }

    /** Month arrows and Today update the label at once and cancel any older month load. */
    fun showMonth(target: String, selected: String? = null) {
        if (target == month) {
            if (selected != null) selectedDay = selected
            return
        }
        month = target
        selectedDay = selected
        monthEvents = emptyList()
        monthLoaded = false
        monthError = null
        loadMonth(target)
    }

    fun refreshLists() {
        loadUpcoming()
        loadMonth()
    }

    LaunchedEffect(api) {
        loadUpcoming()
        loadMonth()
        runCatching { api.dateParticipantCandidates() }
            .onSuccess { list ->
                candidates = list
                peopleNames = list.associate { it.id to it.displayName }
            }
    }

    LaunchedEffect(api, locale) {
        runCatching { api.dateCategories(locale) }
            .onSuccess { response -> catalogue = toDateCatalogueOptions(response) }
    }

    LaunchedEffect(initialEventId) {
        val id = initialEventId ?: return@LaunchedEffect
        try {
            detail = api.dateDetail(id)
            formOpen = false
        } catch (cause: Throwable) {
            fail(cause)
        } finally {
            onInitialEventConsumed()
        }
    }

    fun openForm(event: DateEventDto?) {
        errorText = null
        notice = null
        editing = event
        formOpen = true
    }

    LaunchedEffect(startAction) {
        if (startAction == "new_event") {
            openForm(null)
            onStartConsumed()
        }
    }

    fun performDelete(target: DateEventDto) {
        scope.launch {
            try {
                api.datesDelete(target.id)
                detail = null
                notice = strings.datesEventDeleted
                refreshLists()
            } catch (cause: Throwable) {
                fail(cause)
            }
        }
    }

    fun performLeave(target: DateEventDto) {
        scope.launch {
            try {
                api.datesLeave(target.id)
                detail = null
                notice = strings.datesEventLeft
                refreshLists()
            } catch (cause: Throwable) {
                fail(cause)
            }
        }
    }

    fun saveDraft(draft: DateEventDraft) {
        if (formBusy) return
        val current = editing
        formBusy = true
        scope.launch {
            try {
                val saved = if (current == null) {
                    api.datesCreate(dateCreatePayload(draft, zone.id))
                } else {
                    val includeParticipants = current.createdBy == userId
                    api.datesUpdate(
                        current.id,
                        dateUpdatePayload(draft, current, zone.id, includeParticipants),
                    )
                }
                formOpen = false
                editing = null
                detail = saved
                errorText = null
                notice = strings.datesEventSaved
                refreshLists()
            } catch (cause: Throwable) {
                fail(cause)
            } finally {
                formBusy = false
            }
        }
    }

    BackHandler(enabled = !formOpen && (detail != null || googleSettingsOpen)) {
        when {
            googleSettingsOpen -> googleSettingsOpen = false
            detail != null -> detail = null
        }
    }
    // At the module root the system back returns to Modules instead of leaving the app.
    BackHandler(enabled = !formOpen && detail == null && !googleSettingsOpen) {
        onBack()
    }

    Box(Modifier.fillMaxSize()) {
        if (googleSettingsOpen) {
            DatesGoogleSettingsPane(
                api = api,
                timezone = zone.id,
                locale = locale,
                onBack = { googleSettingsOpen = false },
            )
        } else {
            val current = detail
            if (current != null) {
                Column(Modifier.fillMaxSize()) {
                    DatesHeader(
                        title = current.title,
                        onBack = { detail = null },
                        logoUrl = moduleIconUrl,
                        logoHeaders = moduleIconHeaders,
                        strings = strings,
                    )
                    DatesBanner(errorText, { errorText = null }, palette, strings, destructive = true)
                    DatesBanner(notice, { notice = null }, palette, strings, destructive = false)
                    val isCreator = userId != null && current.createdBy == userId
                    val isParticipant = userId != null && current.participants.any { it.userId == userId }
                    DatesDetailPane(
                        event = current,
                        userId = userId,
                        timezone = zone.id,
                        locale = locale,
                        strings = strings,
                        people = peopleNames,
                        catalogue = catalogue,
                        api = api,
                        onOpenOrigin = onOpenOrigin,
                        onOpenGoogleSettings = { googleSettingsOpen = true },
                        modifier = Modifier.weight(1f),
                    )
                    BottomActionDock(
                        navigationBarsPadding = false,
                        leading = listOf(
                            destructiveDockAction(
                                strings.datesDeleteEvent,
                                { confirmDelete = current },
                                icon = Icons.Filled.Delete,
                                iconOnly = true,
                            ),
                        ),
                        actions = buildList {
                            if (isParticipant && !isCreator) {
                                add(
                                    ghostDockAction(
                                        strings.datesLeaveEvent,
                                        { confirmLeave = current },
                                    ),
                                )
                            }
                            add(
                                primaryDockAction(
                                    strings.edit,
                                    { openForm(current) },
                                    icon = Icons.Filled.Edit,
                                ),
                            )
                        },
                    )
                }
            } else {
                Column(Modifier.fillMaxSize()) {
                    DatesHeader(
                        title = moduleName,
                        onBack = onBack,
                        logoUrl = moduleIconUrl,
                        logoHeaders = moduleIconHeaders,
                        strings = strings,
                        trailing = {
                            IconButton(onClick = { googleSettingsOpen = true }) {
                                Icon(
                                    Icons.Filled.Settings,
                                    contentDescription = strings.datesGoogleTitle,
                                    tint = palette.foreground,
                                )
                            }
                            IconButton(onClick = { openForm(null) }) {
                                Icon(
                                    Icons.Filled.Add,
                                    contentDescription = strings.datesNewEvent,
                                    tint = palette.foreground,
                                )
                            }
                        },
                    )
                    DatesBanner(errorText, { errorText = null }, palette, strings, destructive = true)
                    DatesBanner(notice, { notice = null }, palette, strings, destructive = false)
                    Row(
                        Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 20.dp, vertical = 4.dp),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        DatesPill(strings.datesUpcoming, tab == DatesTab.UPCOMING) { tab = DatesTab.UPCOMING }
                        DatesPill(strings.datesCalendar, tab == DatesTab.CALENDAR) { tab = DatesTab.CALENDAR }
                    }
                    if (tab == DatesTab.UPCOMING) {
                        DatesUpcomingList(
                            events = upcoming,
                            loaded = upcomingLoaded,
                            loading = upcomingLoading,
                            error = upcomingError,
                            locale = locale,
                            strings = strings,
                            catalogue = catalogue,
                            onRetry = { loadUpcoming() },
                            onOpen = { detail = it },
                        )
                    } else {
                        DatesMonthPane(
                            month = month,
                            todayKey = todayKey,
                            events = monthEvents,
                            loaded = monthLoaded,
                            loading = monthLoading,
                            error = monthError,
                            selectedDay = selectedDay,
                            locale = locale,
                            strings = strings,
                            catalogue = catalogue,
                            onSelectDay = { selectedDay = it },
                            onPrevious = {
                                val previous = YearMonth.parse(month).minusMonths(1)
                                showMonth(previous.toString())
                            },
                            onNext = {
                                val next = YearMonth.parse(month).plusMonths(1)
                                showMonth(next.toString())
                            },
                            onToday = { showMonth(todayMonth, todayKey) },
                            onRetry = { loadMonth(month) },
                            onOpen = { detail = it },
                        )
                    }
                }
            }
        }

        if (formOpen) {
            DatesFormSheet(
                editing = editing,
                userId = userId,
                timezone = zone.id,
                locale = locale,
                strings = strings,
                candidates = candidates,
                catalogue = catalogue,
                serverError = errorText,
                busy = formBusy,
                onDismissError = { errorText = null },
                onDismiss = {
                    formOpen = false
                    editing = null
                    errorText = null
                },
                onOpenOrigin = onOpenOrigin,
                onSave = ::saveDraft,
            )
        }

        confirmDelete?.let { target ->
            AppAlertDialog(
                onDismissRequest = { confirmDelete = null },
                title = { Text(strings.datesDeleteEvent) },
                text = { Text(strings.datesDeleteConfirm) },
                confirmButton = {
                    DialogConfirmButton(
                        label = strings.datesDeleteEvent,
                        onClick = {
                            confirmDelete = null
                            performDelete(target)
                        },
                        destructive = true,
                    )
                },
                dismissButton = {
                    DialogDismissButton(strings.cancel, onClick = { confirmDelete = null })
                },
            )
        }
        confirmLeave?.let { target ->
            AppAlertDialog(
                onDismissRequest = { confirmLeave = null },
                title = { Text(strings.datesLeaveEvent) },
                text = { Text(strings.datesLeaveConfirm) },
                confirmButton = {
                    DialogConfirmButton(
                        label = strings.datesLeaveEvent,
                        onClick = {
                            confirmLeave = null
                            performLeave(target)
                        },
                        destructive = true,
                    )
                },
                dismissButton = {
                    DialogDismissButton(strings.cancel, onClick = { confirmLeave = null })
                },
            )
        }
    }
}

@Composable
internal fun DatesHeader(
    title: String,
    onBack: () -> Unit,
    logoUrl: String?,
    logoHeaders: Map<String, String>,
    strings: Strings,
    trailing: @Composable () -> Unit = {},
    logo: (@Composable () -> Unit)? = null,
) {
    val palette = LocalPalette.current
    Row(
        Modifier
            .fillMaxWidth()
            .padding(start = 20.dp, end = 20.dp, top = 20.dp, bottom = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        IconButton(onClick = onBack) {
            Icon(
                Icons.AutoMirrored.Filled.ArrowBack,
                contentDescription = strings.back,
                tint = palette.foreground,
            )
        }
        if (logo != null) logo() else ModuleLogo(logoUrl, logoHeaders, 28.dp, title)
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
        trailing()
    }
}

@Composable
internal fun DatesBanner(
    message: String?,
    onDismiss: () -> Unit,
    palette: com.rferic.zero27apps.ui.theme.Palette,
    strings: Strings,
    destructive: Boolean,
) {
    if (message == null) return
    Row(
        Modifier
            .fillMaxWidth()
            .padding(horizontal = 20.dp, vertical = 4.dp)
            .background(
                if (destructive) palette.destructive.copy(alpha = 0.12f) else palette.successSubtle,
                RoundedCornerShape(12.dp),
            )
            .padding(horizontal = 12.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        SelectableText(
            message,
            modifier = Modifier.weight(1f),
            fontSize = 12.sp,
            fontWeight = FontWeight.SemiBold,
            color = if (destructive) palette.destructive else palette.accent,
        )
        TextButton(onClick = onDismiss) { Text(strings.close, fontSize = 12.sp) }
    }
}

@Composable
private fun DatesPill(
    label: String,
    selected: Boolean,
    role: Role = Role.Tab,
    testTag: String? = null,
    onClick: () -> Unit,
) {
    val palette = LocalPalette.current
    Box(
        Modifier
            .then(if (testTag != null) Modifier.testTag(testTag) else Modifier)
            .selectable(selected = selected, role = role, onClick = onClick)
            .background(
                if (selected) palette.accent.copy(alpha = 0.12f) else palette.muted,
                RoundedCornerShape(10.dp),
            )
            .border(
                1.dp,
                if (selected) palette.accent else palette.border,
                RoundedCornerShape(10.dp),
            )
            .heightIn(min = 44.dp)
            .padding(horizontal = 12.dp, vertical = 8.dp),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            label,
            color = if (selected) palette.accent else palette.mutedForeground,
            fontSize = 13.sp,
            fontWeight = FontWeight.Medium,
        )
    }
}

@Composable
private fun DatesRetryButton(label: String, onClick: () -> Unit, testTag: String) {
    TextButton(onClick = onClick, modifier = Modifier.heightIn(min = 44.dp).testTag(testTag)) {
        Text(label, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
    }
}

@Composable
private fun DatesUpcomingList(
    events: List<DateEventDto>,
    loaded: Boolean,
    loading: Boolean,
    error: String?,
    locale: String,
    strings: Strings,
    catalogue: DateCatalogueOptions,
    onRetry: () -> Unit,
    onOpen: (DateEventDto) -> Unit,
) {
    val palette = LocalPalette.current
    Column(
        Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(20.dp)
            .testTag("dates-upcoming-list"),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        when {
            loading && events.isEmpty() -> Box(
                Modifier.fillMaxWidth().padding(24.dp),
                contentAlignment = Alignment.Center,
            ) {
                LoadingIndicator(size = 28.dp)
            }
            error != null && events.isEmpty() -> Column(
                Modifier.fillMaxWidth().padding(vertical = 12.dp),
                verticalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                Text(
                    error,
                    color = palette.destructive,
                    fontSize = 13.sp,
                    fontWeight = FontWeight.SemiBold,
                    modifier = Modifier.testTag("dates-upcoming-error"),
                )
                DatesRetryButton(strings.tryAgain, onRetry, "dates-upcoming-retry")
            }
            else -> {
                if (error != null) {
                    Row(
                        Modifier
                            .fillMaxWidth()
                            .background(palette.destructive.copy(alpha = 0.12f), RoundedCornerShape(12.dp))
                            .padding(horizontal = 12.dp, vertical = 4.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(
                            error,
                            modifier = Modifier.weight(1f),
                            fontSize = 12.sp,
                            color = palette.destructive,
                            fontWeight = FontWeight.SemiBold,
                        )
                        TextButton(onClick = onRetry) { Text(strings.tryAgain, fontSize = 12.sp) }
                    }
                }
                if (loading) {
                    Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) {
                        LoadingIndicator(size = 22.dp)
                    }
                }
                if (events.isEmpty()) {
                    if (loaded && !loading && error == null) {
                        Text(strings.datesNoUpcoming, color = palette.mutedForeground, fontSize = 13.sp)
                    }
                } else {
                    for (event in events) {
                        DatesEventCard(event, locale, strings, catalogue) { onOpen(event) }
                    }
                }
            }
        }
    }
}

@Composable
private fun DatesEventCard(
    event: DateEventDto,
    locale: String,
    strings: Strings,
    catalogue: DateCatalogueOptions,
    onClick: () -> Unit,
) {
    val palette = LocalPalette.current
    val style = dateCategoryStyle(event.kind, event.category, catalogue)
    val startText = if (event.allDay) {
        strings.datesAllDay
    } else {
        formatClockTime(event.startsAt, event.tz)
    }
    val dateText = if (event.allDay) {
        val start = formatCalendarDate(event.startsOn ?: event.startsAt, locale)
        val end = event.endsOn?.takeIf { it.isNotBlank() }
        if (end != null) "$start – ${formatCalendarDate(end, locale)}" else start
    } else {
        formatInstantLabel(event.startsAt, event.tz, locale, withTime = false)
    }
    Column(
        Modifier
            .fillMaxWidth()
            .clickable(onClick = onClick)
            .background(palette.surface, RoundedCornerShape(14.dp))
            .border(1.dp, palette.border, RoundedCornerShape(14.dp))
            .padding(14.dp),
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Text(
                startText,
                fontSize = 12.sp,
                fontWeight = FontWeight.Bold,
                color = palette.accent,
                modifier = Modifier
                    .background(palette.accent.copy(alpha = 0.12f), RoundedCornerShape(999.dp))
                    .padding(horizontal = 8.dp, vertical = 3.dp),
            )
            Text(dateText, fontSize = 12.sp, color = palette.mutedForeground, modifier = Modifier.weight(1f))
            DateCategoryChip(
                label = dateCategoryLabel(event.kind, strings, catalogue),
                color = style.color,
                icon = style.icon,
            )
        }
        Text(event.title, fontWeight = FontWeight.SemiBold, fontSize = 15.sp, color = palette.foreground)
        if (event.participants.isNotEmpty()) {
            Text(
                event.participants.joinToString(", ") { it.displayName },
                fontSize = 12.sp,
                color = palette.mutedForeground,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }
        if (event.reminders.isNotEmpty()) {
            Text(
                event.reminders.joinToString(" · ") { reminderLabel(it, strings) },
                fontSize = 11.sp,
                color = palette.mutedForeground,
            )
        }
    }
}

@Composable
private fun DatesMonthPane(
    month: String,
    todayKey: String,
    events: List<DateEventDto>,
    loaded: Boolean,
    loading: Boolean,
    error: String?,
    selectedDay: String?,
    locale: String,
    strings: Strings,
    catalogue: DateCatalogueOptions,
    onSelectDay: (String) -> Unit,
    onPrevious: () -> Unit,
    onNext: () -> Unit,
    onToday: () -> Unit,
    onRetry: () -> Unit,
    onOpen: (DateEventDto) -> Unit,
) {
    val palette = LocalPalette.current
    val dark = LocalIsDark.current
    val localeTag = Locale.forLanguageTag(locale)
    val compact = LocalConfiguration.current.screenWidthDp < 600
    val yearMonth = remember(month) { runCatching { YearMonth.parse(month) }.getOrNull() }
    val grouped = remember(events, month) { eventsByDay(events, month) }
    val legendKinds = remember(events, month, catalogue) { presentDateKinds(events, catalogue) }
    val effectiveDay = selectedDay?.takeIf { it.startsWith("$month-") }
        ?: defaultMonthDay(month, grouped, todayKey)
    val monthLabel = remember(month, locale) {
        yearMonth?.let {
            runCatching { DateTimeFormatter.ofPattern("LLLL yyyy", localeTag).format(it) }.getOrDefault(month)
        } ?: month
    }
    val weekdays = remember(locale) {
        listOf(
            java.time.DayOfWeek.MONDAY,
            java.time.DayOfWeek.TUESDAY,
            java.time.DayOfWeek.WEDNESDAY,
            java.time.DayOfWeek.THURSDAY,
            java.time.DayOfWeek.FRIDAY,
            java.time.DayOfWeek.SATURDAY,
            java.time.DayOfWeek.SUNDAY,
        ).map { it.getDisplayName(TextStyle.SHORT, localeTag) }
    }

    Column(
        Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 20.dp, vertical = 12.dp)
            .testTag("dates-month-pane"),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            IconButton(
                onClick = onPrevious,
                modifier = Modifier
                    .size(44.dp)
                    .semantics { contentDescription = strings.datesPreviousMonth }
                    .testTag("dates-month-previous"),
            ) {
                Text("‹", fontSize = 24.sp, color = palette.foreground)
            }
            Text(
                monthLabel.replaceFirstChar { it.uppercase() },
                modifier = Modifier
                    .weight(1f)
                    .testTag("dates-month-label"),
                fontSize = 15.sp,
                lineHeight = 18.sp,
                fontWeight = FontWeight.SemiBold,
                color = palette.foreground,
                textAlign = TextAlign.Center,
                maxLines = 2,
            )
            IconButton(
                onClick = onNext,
                modifier = Modifier
                    .size(44.dp)
                    .semantics { contentDescription = strings.datesNextMonth }
                    .testTag("dates-month-next"),
            ) {
                Text("›", fontSize = 24.sp, color = palette.foreground)
            }
            TextButton(
                onClick = onToday,
                contentPadding = PaddingValues(horizontal = 8.dp, vertical = 0.dp),
                modifier = Modifier
                    .heightIn(min = 44.dp)
                    .testTag("dates-month-today"),
            ) {
                Text(
                    strings.datesToday,
                    fontSize = 13.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = palette.accent,
                )
            }
        }
        Row(Modifier.fillMaxWidth()) {
            for (weekday in weekdays) {
                Text(
                    weekday.take(2),
                    modifier = Modifier.weight(1f),
                    fontSize = 11.sp,
                    color = palette.mutedForeground,
                    textAlign = TextAlign.Center,
                )
            }
        }
        if (loading) {
            Box(
                Modifier.fillMaxWidth().padding(8.dp).testTag("dates-month-loading"),
                contentAlignment = Alignment.Center,
            ) {
                LoadingIndicator(size = 24.dp)
            }
        }
        when {
            error != null && events.isEmpty() && !loading -> Column(
                Modifier.fillMaxWidth().padding(vertical = 12.dp),
                verticalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                Text(
                    error,
                    color = palette.destructive,
                    fontSize = 13.sp,
                    fontWeight = FontWeight.SemiBold,
                    modifier = Modifier.testTag("dates-month-error"),
                )
                DatesRetryButton(strings.tryAgain, onRetry, "dates-month-retry")
            }
            else -> {
                if (error != null && events.isNotEmpty()) {
                    Row(
                        Modifier
                            .fillMaxWidth()
                            .background(palette.destructive.copy(alpha = 0.12f), RoundedCornerShape(12.dp))
                            .padding(horizontal = 12.dp, vertical = 4.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(
                            error,
                            modifier = Modifier.weight(1f),
                            fontSize = 12.sp,
                            color = palette.destructive,
                            fontWeight = FontWeight.SemiBold,
                        )
                        TextButton(onClick = onRetry) { Text(strings.tryAgain, fontSize = 12.sp) }
                    }
                }
                DatesMonthGrid(
                    month = month,
                    grouped = grouped,
                    effectiveDay = effectiveDay,
                    todayKey = todayKey,
                    compact = compact,
                    locale = locale,
                    strings = strings,
                    catalogue = catalogue,
                    dark = dark,
                    palette = palette,
                    onSelectDay = onSelectDay,
                )
                Spacer(Modifier.size(4.dp))
                if (!loading && error == null && legendKinds.isNotEmpty()) {
                    Row(
                        Modifier
                            .fillMaxWidth()
                            .horizontalScroll(rememberScrollState()),
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        for (kind in legendKinds) {
                            val first = events.firstOrNull { it.kind == kind }
                            val style = dateCategoryStyle(kind, first?.category, catalogue)
                            DateCategoryChip(
                                label = dateCategoryLabel(kind, strings, catalogue),
                                color = style.color,
                                icon = style.icon,
                            )
                        }
                    }
                }
                val monthEmpty = loaded && !loading && error == null && events.isEmpty()
                when {
                    monthEmpty -> Text(
                        strings.datesNoMonthEvents,
                        color = palette.mutedForeground,
                        fontSize = 13.sp,
                    )
                    effectiveDay != null && (events.isNotEmpty() || (!loading && error == null)) -> {
                        val selectedEvents = grouped[effectiveDay].orEmpty()
                        Text(
                            formatCalendarDateFull(effectiveDay, locale).replaceFirstChar { it.uppercase() },
                            fontSize = 15.sp,
                            fontWeight = FontWeight.SemiBold,
                            color = palette.foreground,
                            modifier = Modifier
                                .padding(top = 4.dp)
                                .testTag("dates-agenda-day"),
                        )
                        if (selectedEvents.isEmpty()) {
                            if (!loading) {
                                Text(
                                    strings.datesNoDayEvents,
                                    color = palette.mutedForeground,
                                    fontSize = 13.sp,
                                    modifier = Modifier.testTag("dates-day-empty"),
                                )
                            }
                        } else {
                            for (event in selectedEvents) {
                                DatesEventCard(event, locale, strings, catalogue) { onOpen(event) }
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun DatesMonthGrid(
    month: String,
    grouped: Map<String, List<DateEventDto>>,
    effectiveDay: String?,
    todayKey: String,
    compact: Boolean,
    locale: String,
    strings: Strings,
    catalogue: DateCatalogueOptions,
    dark: Boolean,
    palette: com.rferic.zero27apps.ui.theme.Palette,
    onSelectDay: (String) -> Unit,
) {
    val cells = remember(month) { monthGrid(month) }
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .testTag(if (compact) "dates-month-grid-compact" else "dates-month-grid-wide"),
        verticalArrangement = Arrangement.spacedBy(2.dp),
    ) {
        cells.chunked(7).forEach { week ->
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(2.dp)) {
                for (day in week) {
                    if (day == null) {
                        Spacer(
                            Modifier
                                .weight(1f)
                                .heightIn(min = if (compact) 48.dp else 64.dp),
                        )
                    } else {
                        DatesDayCell(
                            day = day,
                            dayEvents = grouped[day].orEmpty(),
                            selected = day == effectiveDay,
                            isToday = day == todayKey,
                            compact = compact,
                            locale = locale,
                            strings = strings,
                            catalogue = catalogue,
                            dark = dark,
                            palette = palette,
                            onSelect = { onSelectDay(day) },
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun RowScope.DatesDayCell(
    day: String,
    dayEvents: List<DateEventDto>,
    selected: Boolean,
    isToday: Boolean,
    compact: Boolean,
    locale: String,
    strings: Strings,
    catalogue: DateCatalogueOptions,
    dark: Boolean,
    palette: com.rferic.zero27apps.ui.theme.Palette,
    onSelect: () -> Unit,
) {
    val dayNumber = day.substring(8, 10).trimStart('0')
    val description = dateDayDescription(day, dayEvents.size, locale, strings)
    val shape = RoundedCornerShape(10.dp)
    val background = when {
        selected -> palette.accent.copy(alpha = 0.16f)
        isToday -> palette.accent.copy(alpha = 0.08f)
        else -> palette.surface
    }
    val borderColor = when {
        selected -> palette.accent
        isToday -> palette.accent.copy(alpha = 0.5f)
        else -> palette.border
    }
    Column(
        modifier = Modifier
            .weight(1f)
            .heightIn(min = if (compact) 48.dp else 64.dp)
            .defaultMinSize(minWidth = 44.dp)
            .background(background, shape)
            .border(1.dp, borderColor, shape)
            .selectable(selected = selected, role = Role.Button, onClick = onSelect)
            .semantics(mergeDescendants = true) { contentDescription = description }
            .testTag("dates-day-$day")
            .padding(horizontal = if (compact) 2.dp else 4.dp, vertical = 4.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(2.dp, Alignment.CenterVertically),
    ) {
        Text(
            dayNumber,
            fontSize = if (compact) 13.sp else 12.sp,
            fontWeight = if (selected || isToday) FontWeight.Bold else FontWeight.Medium,
            color = if (selected) palette.accent else palette.foreground,
        )
        if (compact) {
            if (dayEvents.isNotEmpty()) {
                Row(
                    horizontalArrangement = Arrangement.spacedBy(2.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    for (event in dayEvents.take(3)) {
                        val style = dateCategoryStyle(event.kind, event.category, catalogue)
                        Box(
                            Modifier
                                .size(5.dp)
                                .background(dateCategoryTone(style.color, dark), CircleShape),
                        )
                    }
                }
            }
        } else {
            for (event in dayEvents.take(2)) {
                val style = dateCategoryStyle(event.kind, event.category, catalogue)
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(2.dp),
                ) {
                    DateCategoryGlyph(
                        icon = style.icon,
                        tint = dateCategoryTone(style.color, dark),
                        modifier = Modifier.size(10.dp),
                    )
                    Text(
                        event.title,
                        fontSize = 12.sp,
                        lineHeight = 14.sp,
                        color = palette.foreground,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            }
            if (dayEvents.size > 2) {
                Text(
                    "+${dayEvents.size - 2}",
                    fontSize = 11.sp,
                    color = palette.mutedForeground,
                )
            }
        }
    }
}

@Composable
private fun DatesDetailPane(
    event: DateEventDto,
    userId: String?,
    timezone: String,
    locale: String,
    strings: Strings,
    people: Map<String, String>,
    catalogue: DateCatalogueOptions,
    api: ApiClient,
    onOpenOrigin: (String) -> Unit,
    onOpenGoogleSettings: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val palette = LocalPalette.current
    val isCreator = userId != null && event.createdBy == userId
    val source = event.source
    val style = dateCategoryStyle(event.kind, event.category, catalogue)
    Column(
        modifier
            .fillMaxWidth()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 20.dp, vertical = 8.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            DateCategoryChip(
                label = dateCategoryLabel(event.kind, strings, catalogue),
                color = style.color,
                icon = style.icon,
            )
        }
        DatesSectionTitle(strings.datesTime, palette)
        SelectableText(eventTimeSummary(event, locale, strings), fontSize = 14.sp, color = palette.foreground)

        if (source != null) {
            Column(
                Modifier
                    .fillMaxWidth()
                    .background(palette.surface, RoundedCornerShape(12.dp))
                    .border(1.dp, palette.border, RoundedCornerShape(12.dp))
                    .padding(12.dp),
                verticalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                SelectableText(
                    strings.datesManagedBy.replace("{module}", sourceModuleLabel(source.moduleKey)),
                    fontSize = 13.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = palette.foreground,
                )
                SelectableText(strings.datesSourceLocked, fontSize = 12.sp, color = palette.mutedForeground)
                SelectableText(
                    strings.datesSourceReference.replace("{reference}", sourceReference(source)),
                    fontSize = 11.sp,
                    color = palette.mutedForeground,
                )
                TextButton(
                    onClick = { onOpenOrigin(source.moduleKey) },
                    contentPadding = androidx.compose.foundation.layout.PaddingValues(horizontal = 0.dp, vertical = 4.dp),
                ) {
                    Text(
                        strings.datesOpenModule.replace("{module}", sourceModuleLabel(source.moduleKey)),
                        fontSize = 13.sp,
                        fontWeight = FontWeight.SemiBold,
                    )
                }
            }
        }

        DatesSectionTitle(strings.datesParticipants, palette)
        if (event.participants.isEmpty()) {
            SelectableText(strings.datesNoParticipants, fontSize = 13.sp, color = palette.mutedForeground)
        } else {
            SelectableText(
                event.participants.joinToString(", ") { it.displayName },
                fontSize = 13.sp,
                color = palette.foreground,
            )
        }

        DatesSectionTitle(strings.datesReminders, palette)
        if (event.reminders.isEmpty()) {
            SelectableText(strings.datesNoReminders, fontSize = 13.sp, color = palette.mutedForeground)
        } else {
            Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                for (reminder in event.reminders) {
                    SelectableText("• ${reminderLabel(reminder, strings)}", fontSize = 13.sp, color = palette.foreground)
                }
            }
        }

        val notes = event.notes?.takeIf { it.isNotBlank() }
        if (notes != null) {
            DatesSectionTitle(strings.notesTitle, palette)
            SelectableText(notes, fontSize = 13.sp, color = palette.foreground)
        }

        DatesGoogleEventSection(
            api = api,
            event = event,
            timezone = timezone,
            locale = locale,
            onOpenGoogleSettings = onOpenGoogleSettings,
        )

        val edited = lastEditedText(event, userId, people, locale, strings)
        if (edited != null) {
            SelectableText(edited, fontSize = 11.sp, color = palette.mutedForeground)
        }

        if (isCreator) {
            SelectableText(
                strings.datesOwnerCannotLeave,
                fontSize = 12.sp,
                fontWeight = FontWeight.SemiBold,
                color = palette.destructive,
            )
        }
        Spacer(Modifier.size(12.dp))
    }
}

@Composable
internal fun DatesSectionTitle(text: String, palette: com.rferic.zero27apps.ui.theme.Palette) {
    Text(
        text.uppercase(),
        fontSize = 11.sp,
        letterSpacing = 0.6.sp,
        fontWeight = FontWeight.SemiBold,
        color = palette.mutedForeground,
        modifier = Modifier.padding(top = 6.dp),
    )
}

/**
 * Create/edit form as a bottom sheet over the list or detail, matching the
 * app-wide form pattern (TodoTaskSheet, OweNo, Finanzas): fixed title and
 * action row, scrollable fields inside, dismiss/back closes without saving.
 */
@Composable
internal fun DatesFormSheet(
    editing: DateEventDto?,
    userId: String?,
    timezone: String,
    locale: String,
    strings: Strings,
    candidates: List<DateParticipantCandidateDto>,
    catalogue: DateCatalogueOptions,
    serverError: String?,
    busy: Boolean = false,
    onDismissError: () -> Unit,
    onDismiss: () -> Unit,
    onOpenOrigin: (String) -> Unit,
    onSave: (DateEventDraft) -> Unit,
) {
    val palette = LocalPalette.current
    val sourceEvent = editing?.takeIf { it.kind == "source" }
    val source = sourceEvent != null
    val isCreator = editing == null || editing.createdBy == userId
    var initialDraft by remember(editing?.id, editing?.updatedAt) {
        mutableStateOf(editing?.let(::draftFromEvent) ?: newDateDraft(timezone))
    }
    var draft by remember(editing?.id, editing?.updatedAt) {
        mutableStateOf(initialDraft)
    }
    var localError by remember { mutableStateOf<String?>(null) }
    var typePickerOpen by remember { mutableStateOf(false) }
    val dirty = draft != initialDraft
    val fixedError = localError ?: serverError

    fun save() {
        if (busy) return
        val error = validateDateDraft(draft, timezone, source = source)
        if (error != null) {
            localError = dateDraftErrorText(error, strings)
            return
        }
        localError = null
        onSave(draft)
    }

    AppFormSheet(
        onDismissRequest = onDismiss,
        title = {
            Text(if (editing == null) strings.datesNewEvent else strings.datesEditEvent)
        },
        tall = true,
        busy = busy,
        dirty = dirty,
        cancelLabel = strings.cancel,
        errorBanner = if (fixedError != null) {
            {
                Row(
                    Modifier
                        .fillMaxWidth()
                        .background(palette.destructive.copy(alpha = 0.12f), RoundedCornerShape(12.dp))
                        .padding(horizontal = 12.dp, vertical = 6.dp)
                        .testTag("dates-form-error"),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        fixedError,
                        modifier = Modifier.weight(1f),
                        fontSize = 12.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = palette.destructive,
                    )
                    if (serverError != null && localError == null) {
                        TextButton(onClick = onDismissError) { Text(strings.close, fontSize = 12.sp) }
                    }
                }
            }
        } else {
            null
        },
        text = {
            Column(
                Modifier
                    .fillMaxWidth()
                    .verticalScroll(rememberScrollState())
                    .testTag("dates-form"),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                DatesSectionTitle(strings.datesType, palette)
            if (sourceEvent != null) {
                val sourceStyle = dateCategoryStyle("source", sourceEvent.category, catalogue)
                DateCategoryChip(
                    label = dateCategoryLabel("source", strings, catalogue),
                    color = sourceStyle.color,
                    icon = sourceStyle.icon,
                )
            } else if (!catalogue.loaded) {
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    listOf(
                        "birthday" to strings.datesKindBirthday,
                        "anniversary" to strings.datesKindAnniversary,
                        "reminder" to strings.datesKindReminder,
                    ).forEach { (kind, label) ->
                        DatesShapeOption(
                            label = label,
                            selected = draft.kind == kind,
                            onClick = {
                                val annual = isDateAnnualKind(kind)
                                draft = draft.copy(kind = kind, shape = if (annual) DateTimeShape.ALL_DAY else draft.shape)
                            },
                            modifier = Modifier.weight(1f),
                            testTag = "dates-kind-$kind",
                        )
                    }
                }
            } else {
                val selectedStyle = dateCategoryStyle(draft.kind, null, catalogue)
                DatesTypeField(
                    label = strings.datesType,
                    selectedLabel = dateCategoryLabel(draft.kind, strings, catalogue),
                    color = selectedStyle.color,
                    icon = selectedStyle.icon,
                    onClick = { typePickerOpen = true },
                    testTag = "dates-type-field",
                )
            }

            OutlinedTextField(
                value = draft.title,
                onValueChange = { draft = draft.copy(title = it) },
                label = { Text(strings.datesTitle) },
                singleLine = true,
                keyboardOptions = SentencesKeyboardOptions,
                modifier = Modifier.fillMaxWidth().testTag("dates-title"),
            )

            if (sourceEvent != null) {
                Column(
                    Modifier
                        .fillMaxWidth()
                        .background(palette.surface, RoundedCornerShape(12.dp))
                        .border(1.dp, palette.border, RoundedCornerShape(12.dp))
                        .padding(12.dp),
                    verticalArrangement = Arrangement.spacedBy(4.dp),
                ) {
                    Text(
                        eventTimeSummary(sourceEvent, locale, strings),
                        fontSize = 13.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = palette.foreground,
                    )
                    val origin = sourceEvent.source
                    if (origin != null) {
                        Text(
                            strings.datesManagedBy.replace("{module}", sourceModuleLabel(origin.moduleKey)),
                            fontSize = 13.sp,
                            fontWeight = FontWeight.SemiBold,
                            color = palette.foreground,
                        )
                        Text(strings.datesSourceLocked, fontSize = 12.sp, color = palette.mutedForeground)
                        Text(
                            strings.datesSourceReference.replace("{reference}", sourceReference(origin)),
                            fontSize = 11.sp,
                            color = palette.mutedForeground,
                        )
                        TextButton(
                            onClick = { onOpenOrigin(origin.moduleKey) },
                            contentPadding = androidx.compose.foundation.layout.PaddingValues(horizontal = 0.dp, vertical = 4.dp),
                        ) {
                            Text(
                                strings.datesOpenModule.replace("{module}", sourceModuleLabel(origin.moduleKey)),
                                fontSize = 13.sp,
                                fontWeight = FontWeight.SemiBold,
                            )
                        }
                    }
                }
            } else {
                DatesSectionTitle(strings.datesTime, palette)
                Row(
                    Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    val annual = isDateAnnualKind(draft.kind)
                    DatesShapeOption(
                        label = strings.datesShapeAllDay,
                        selected = draft.shape == DateTimeShape.ALL_DAY,
                        onClick = { draft = draft.copy(shape = DateTimeShape.ALL_DAY) },
                        modifier = Modifier.weight(1f),
                        testTag = "dates-shape-all-day",
                    )
                    if (!annual) {
                        DatesShapeOption(
                            label = strings.datesShapeTimed,
                            selected = draft.shape == DateTimeShape.TIMED,
                            onClick = { draft = draft.copy(shape = DateTimeShape.TIMED) },
                            modifier = Modifier.weight(1f),
                            testTag = "dates-shape-timed",
                        )
                        DatesShapeOption(
                            label = strings.datesShapeRange,
                            selected = draft.shape == DateTimeShape.RANGE,
                            onClick = { draft = draft.copy(shape = DateTimeShape.RANGE) },
                            modifier = Modifier.weight(1f),
                            testTag = "dates-shape-range",
                        )
                    }
                }
                when (draft.shape) {
                    DateTimeShape.ALL_DAY -> {
                        DatesDateField(
                            value = draft.startsOn,
                            label = strings.datesStartsOn,
                            locale = locale,
                            onValueChange = { draft = draft.copy(startsOn = it) },
                            testTag = "dates-starts-on",
                        )
                        DatesDateField(
                            value = draft.endsOn,
                            label = strings.datesEndsOnOptional,
                            locale = locale,
                            onValueChange = { draft = draft.copy(endsOn = it) },
                            optional = true,
                            testTag = "dates-ends-on",
                        )
                    }
                    DateTimeShape.TIMED, DateTimeShape.RANGE -> {
                        DatesDateField(
                            value = draft.startsDate,
                            label = strings.datesStartDate,
                            locale = locale,
                            onValueChange = { draft = draft.copy(startsDate = it) },
                            testTag = "dates-start-date",
                        )
                        DatesTimeField(
                            value = draft.startsTime,
                            label = strings.datesStartTime,
                            onValueChange = { draft = draft.copy(startsTime = it) },
                            testTag = "dates-start-time",
                        )
                        if (draft.shape == DateTimeShape.RANGE) {
                            DatesDateField(
                                value = draft.endsDate,
                                label = strings.datesEndDate,
                                locale = locale,
                                onValueChange = { draft = draft.copy(endsDate = it) },
                                optional = true,
                                testTag = "dates-end-date",
                            )
                            DatesTimeField(
                                value = draft.endsTime,
                                label = strings.datesEndTime,
                                onValueChange = { draft = draft.copy(endsTime = it) },
                                optional = true,
                                testTag = "dates-end-time",
                            )
                        }
                    }
                }
            }

            OutlinedTextField(
                value = draft.notes,
                onValueChange = { draft = draft.copy(notes = it) },
                label = { Text(strings.notesTitle) },
                keyboardOptions = SentencesKeyboardOptions,
                modifier = Modifier.fillMaxWidth(),
            )

            DatesSectionTitle(strings.datesReminders, palette)
            draft.reminders.forEachIndexed { index, reminder ->
                Column(
                    modifier = Modifier.fillMaxWidth().testTag("dates-reminder-${index + 1}"),
                    verticalArrangement = Arrangement.spacedBy(4.dp),
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        OutlinedTextField(
                            value = reminder.value,
                            onValueChange = { value ->
                                draft = draft.copy(
                                    reminders = draft.reminders.toMutableList().also { list ->
                                        list[index] = reminder.copy(value = value)
                                    },
                                )
                            },
                            label = { Text(strings.datesReminderN.replace("{n}", "${index + 1}")) },
                            singleLine = true,
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                            modifier = Modifier
                                .weight(1f)
                                .testTag("dates-reminder-value-${index + 1}"),
                        )
                        Row(
                            modifier = Modifier.selectableGroup(),
                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            DatesPill(
                                strings.datesUnitDays,
                                reminder.unit == "days",
                                role = Role.RadioButton,
                                testTag = "dates-reminder-unit-days-${index + 1}",
                            ) {
                                draft = draft.copy(
                                    reminders = draft.reminders.toMutableList().also { list ->
                                        list[index] = reminder.copy(unit = "days")
                                    },
                                )
                            }
                            DatesPill(
                                strings.datesUnitHours,
                                reminder.unit == "hours",
                                role = Role.RadioButton,
                                testTag = "dates-reminder-unit-hours-${index + 1}",
                            ) {
                                draft = draft.copy(
                                    reminders = draft.reminders.toMutableList().also { list ->
                                        list[index] = reminder.copy(unit = "hours")
                                    },
                                )
                            }
                        }
                    }
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.End,
                    ) {
                        TextButton(
                            onClick = {
                                draft = draft.copy(
                                    reminders = draft.reminders.toMutableList().also { it.removeAt(index) },
                                )
                            },
                            modifier = Modifier
                                .defaultMinSize(minWidth = 48.dp, minHeight = 48.dp)
                                .testTag("dates-reminder-remove-${index + 1}"),
                        ) {
                            Text(strings.remove, fontSize = 12.sp)
                        }
                    }
                }
            }
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                if (draft.reminders.size < DATES_MAX_REMINDERS) {
                    TextButton(onClick = {
                        draft = draft.copy(reminders = draft.reminders + DateReminderInput())
                    }) {
                        Text(strings.datesAddReminder, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                    }
                }
                Text(
                    strings.datesMaxReminders.replace("{max}", DATES_MAX_REMINDERS.toString()),
                    fontSize = 11.sp,
                    color = palette.mutedForeground,
                )
            }

            DatesSectionTitle(strings.datesParticipants, palette)
            if (!isCreator) {
                val names = draft.participants.joinToString(", ") { it.displayName }
                Text(
                    names.ifBlank { strings.datesNoParticipants },
                    fontSize = 13.sp,
                    color = palette.foreground,
                )
                Text(strings.datesOnlyCreatorParticipants, fontSize = 11.sp, color = palette.mutedForeground)
            } else {
                DatesParticipantPicker(
                    candidates = candidates,
                    selected = draft.participants,
                    onAddCandidate = { candidate ->
                        draft = draft.copy(
                            participants = addParticipant(draft.participants, candidate),
                        )
                    },
                    onRemoveUser = { userId ->
                        draft = draft.copy(
                            participants = removeParticipantByUserId(draft.participants, userId),
                        )
                    },
                    onAddGuest = { name ->
                        draft = draft.copy(
                            participants = addGuestParticipant(draft.participants, name),
                        )
                    },
                    onRemoveGuest = { name ->
                        draft = draft.copy(
                            participants = removeGuestParticipant(draft.participants, name),
                        )
                    },
                )
            }

        }
        },
        confirmButton = {
            DialogConfirmButton(
                label = if (busy) {
                    strings.paperAttachmentSaving
                } else if (editing == null) {
                    strings.datesCreateEvent
                } else {
                    strings.datesSaveEvent
                },
                onClick = ::save,
                enabled = !busy,
                testTag = "dates-save",
            )
        },
    )
    if (typePickerOpen) {
        DatesCategoryPickerSheet(
            catalogue = catalogue,
            selectedKind = draft.kind,
            onSelect = { kind ->
                val annual = isDateAnnualKind(kind)
                draft = draft.copy(kind = kind, shape = if (annual) DateTimeShape.ALL_DAY else draft.shape)
                typePickerOpen = false
            },
            onDismiss = { typePickerOpen = false },
        )
    }
}
