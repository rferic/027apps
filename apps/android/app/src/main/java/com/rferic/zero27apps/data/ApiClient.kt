package com.rferic.zero27apps.data

import com.rferic.zero27apps.BuildConfig

import io.ktor.client.HttpClient
import io.ktor.client.call.body
import io.ktor.client.engine.HttpClientEngine
import io.ktor.client.plugins.HttpTimeout
import io.ktor.client.plugins.contentnegotiation.ContentNegotiation
import io.ktor.client.plugins.timeout
import io.ktor.client.request.header
import io.ktor.client.request.request
import io.ktor.client.request.setBody
import io.ktor.client.request.forms.MultiPartFormDataContent
import io.ktor.client.request.forms.formData
import io.ktor.http.Headers
import io.ktor.client.statement.HttpResponse
import io.ktor.client.statement.bodyAsText
import io.ktor.http.ContentType
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpMethod
import io.ktor.http.HttpStatusCode
import io.ktor.http.contentType
import io.ktor.http.encodeURLParameter
import io.ktor.http.isSuccess
import io.ktor.serialization.kotlinx.json.json
import java.io.Closeable
import java.util.UUID
import java.io.IOException
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import kotlinx.serialization.json.putJsonArray

/**
 * The Core API client. It carries the Supabase access token, retries exactly
 * once after a 401 by refreshing the session, and maps the Core's error
 * envelope to [ApiException] so the UI can switch on a code instead of text.
 *
 * An authenticated request with no session in memory is never sent: the Core
 * only reads a bearer, so it would answer 401 without judging the session, and
 * that is not a rejection. The stored session is put back and the request
 * retried once; when it cannot come back the caller gets
 * [session_missing][ApiException] and the app asks for a login.
 *
 * The engine is injected: production passes OkHttp, tests pass a MockEngine.
 */
class ApiClient(
    private val baseUrl: String,
    engine: HttpClientEngine,
    private val token: () -> String?,
    private val refresh: suspend () -> RefreshResult,
    /**
     * Runs once when the session is definitively gone: the refresh token was
     * rejected, or the Core still answers 401 after refreshing. The app clears
     * what it stored and explains it on the login screen. A callback failure
     * never hides the [ApiException] the caller still gets.
     */
    private val onSessionEnded: suspend () -> Unit = {},
    /**
     * Vercel "Protection Bypass for Automation". Staging sits behind Vercel
     * Authentication, which answers HTTP callers with a login page; the develop
     * build sends this header so it can talk to it. Only a debug build, only
     * when configured, and only to a `*.vercel.app` host — never to production
     * or to an arbitrary instance.
     */
    private val protectionBypass: String = "",
    /**
     * Puts the stored session back into the SDK when it lost it without a
     * rejected refresh (the blob is fine, the in-memory session is not). True
     * when there is a token again and the failed request is worth retrying.
     */
    private val restoreSession: suspend () -> Boolean = { false },
    /**
     * Runs when a request found no credential to send and the stored session
     * could not be put back: the app shows the plain login, with no notice and
     * without clearing anything, because the server never rejected a session.
     * A callback failure never hides the [ApiException] the caller still gets.
     */
    private val onNeedsLogin: suspend () -> Unit = {},
) : Closeable {
    /** A screen can have several requests in flight; the app hears it once. */
    private val sessionEnded = java.util.concurrent.atomic.AtomicBoolean(false)
    private val json = Json {
        ignoreUnknownKeys = true
        explicitNulls = false
        encodeDefaults = false
    }

    /**
     * The engine's socket timeout fired while AI extraction was still
     * interpreting a statement: large CSV/XLSX statements are read in parallel
     * chunks and the extraction route allows up to 300 s (`maxDuration`). The
     * client must wait for that response or the server's 504 instead of
     * reporting the instance as unreachable while the AI is still working.
     * Ordinary requests keep the short 30 s timeout, and production engines
     * send HTTP/2 keepalive pings so NAT and proxies do not drop the idle
     * connection during the long wait.
     */
    private companion object {
        const val CONNECT_TIMEOUT_MILLIS = 15_000L
        const val REQUEST_TIMEOUT_MILLIS = 30_000L
        const val EXTRACT_TIMEOUT_MILLIS = 320_000L
    }

    private val http = HttpClient(engine) {
        expectSuccess = false
        install(ContentNegotiation) { json(json) }
        install(HttpTimeout) {
            connectTimeoutMillis = CONNECT_TIMEOUT_MILLIS
            requestTimeoutMillis = REQUEST_TIMEOUT_MILLIS
            socketTimeoutMillis = REQUEST_TIMEOUT_MILLIS
        }
    }

    /** Absolute URL of a module icon; the request still carries the session. */
    fun moduleIconUrl(key: String): String = "$baseUrl/api/v1/modules/$key/icon"

    /**
     * What an image request needs to reach a protected instance: the session's
     * bearer and, on a deployment behind Vercel Authentication, the automation
     * bypass. Coil does not go through [request], so without this the module
     * icon answered with the SSO page instead of the SVG on staging.
     */
    fun imageHeaders(): Map<String, String> = buildMap {
        token()?.let { put("Authorization", "Bearer $it") }
        bypassToken()?.let { put("x-vercel-protection-bypass", it) }
    }

    // --- Notification preferences (sprint 17) --------------------------------
    suspend fun notificationPreferences(deviceId: String): NotificationPreferencesDto =
        read(request(HttpMethod.Get, "/api/v1/devices/$deviceId/notification-preferences"))

    suspend fun updateNotificationPreferences(
        deviceId: String,
        body: NotificationPreferencesBody,
    ): NotificationPreferencesDto =
        read(
            request(
                HttpMethod.Put,
                "/api/v1/devices/$deviceId/notification-preferences",
                body,
            ),
        )

    /**
     * Re-arms the revoked-session signal. The client outlives a logout, so a
     * new sign-in must be able to report a second revocation.
     */
    fun resetSessionState() {
        sessionEnded.set(false)
    }

    /**
     * The public instance door: the login screen reads the Supabase coordinates
     * before there is any session, so it never carries the bearer.
     */
    suspend fun instance(): InstanceResponse =
        read(request(HttpMethod.Get, "/api/v1/instance", authenticated = false))

    suspend fun me(): UserDto = read<MeResponse>(request(HttpMethod.Get, "/api/v1/me")).user

    suspend fun myModules(limit: Int = 50): MyModulesResponse =
        read(request(HttpMethod.Get, "/api/v1/me/modules?limit=$limit"))

    /** Native widgets the modules contribute to one surface of the app. */
    suspend fun dashboard(surface: String): DashboardResponse =
        read(request(HttpMethod.Get, "/api/v1/me/dashboard?surface=$surface"))

    // --- NotNow module (todo) ----------------------------------------------

    suspend fun todoGroups(): List<TodoGroupDto> =
        read<TodoGroupsResponse>(request(HttpMethod.Get, "/api/v1/todo/groups")).groups

    suspend fun todoReorderGroups(groupIds: List<String>): List<TodoGroupDto> =
        read<TodoGroupsResponse>(
            request(HttpMethod.Patch, "/api/v1/todo/groups/order", TodoReorderGroupsBody(groupIds)),
        ).groups

    suspend fun todoCreateGroup(name: String, powerEnabled: Boolean? = null, powerPeriod: String? = null): TodoGroupDto =
        read<TodoGroupResponse>(
            request(
                HttpMethod.Post,
                "/api/v1/todo/groups",
                TodoCreateGroupBody(name = name, powerEnabled = powerEnabled, powerPeriod = powerPeriod),
            ),
        ).group ?: throw ApiException("internal", 0, "missing group", null)

    /**
     * One group by id. The list arrives asynchronously, so a push tap or a
     * widget shortcut on a cold start asks here instead of waiting for it.
     */
    suspend fun todoGroup(groupId: String): TodoGroupDto =
        read<TodoGroupResponse>(request(HttpMethod.Get, "/api/v1/todo/groups/$groupId")).group
            ?: throw ApiException("not_found", 404, "missing group", null)

    suspend fun todoUpdateGroup(groupId: String, body: TodoUpdateGroupBody): TodoGroupDto =
        read<TodoGroupResponse>(request(HttpMethod.Patch, "/api/v1/todo/groups/$groupId", body)).group
            ?: throw ApiException("internal", 0, "missing group", null)

    suspend fun todoDeleteGroup(groupId: String) {
        val response = request(HttpMethod.Delete, "/api/v1/todo/groups/$groupId")
        if (!response.status.isSuccess()) throw errorOf(response)
    }

    suspend fun todoMembers(groupId: String): List<TodoMemberDto> =
        read<TodoMembersResponse>(request(HttpMethod.Get, "/api/v1/todo/groups/$groupId/members")).members

    suspend fun todoAddMember(groupId: String, userId: String): List<TodoMemberDto> =
        read<TodoMembersResponse>(
            request(HttpMethod.Post, "/api/v1/todo/groups/$groupId/members", TodoAddMemberBody(userId)),
        ).members

    suspend fun todoRemoveMember(groupId: String, userId: String): List<TodoMemberDto> =
        read<TodoMembersResponse>(
            request(HttpMethod.Delete, "/api/v1/todo/groups/$groupId/members/$userId"),
        ).members

    /**
     * Leaving a group on your own: a plain member's way out, without waiting for
     * the owner. The owner cannot leave (a group needs one) and the personal
     * folder is not left either; the module answers 403 for both.
     */
    suspend fun todoLeaveGroup(groupId: String) {
        val response = request(HttpMethod.Post, "/api/v1/todo/groups/$groupId/leave")
        if (!response.status.isSuccess()) throw errorOf(response)
    }

    /**
     * The people the owner can still add, by name (sprint 19). The module
     * answers only to the group's owner: a plain member gets 403, the same as
     * when adding.
     */
    suspend fun todoCandidates(groupId: String, query: String): List<TodoCandidateDto> =
        read<TodoCandidatesResponse>(
            request(
                HttpMethod.Get,
                "/api/v1/todo/groups/$groupId/member-candidates?q=${query.encodeURLParameter()}",
            ),
        ).candidates

    suspend fun todoTasks(
        groupId: String,
        state: String? = null,
        mine: Boolean = false,
        planned: Boolean = false,
    ): List<TodoTaskDto> {
        val query = buildList {
            if (state != null) add("state=$state")
            if (mine) add("assignee=me")
            if (planned) add("planned=1")
            add("limit=100")
        }.joinToString("&")
        return read<TodoTasksResponse>(
            request(HttpMethod.Get, "/api/v1/todo/groups/$groupId/tasks?$query"),
        ).tasks
    }

    /** Every task assigned to me, in every group I belong to, done included. */
    suspend fun todoMyTasks(): List<TodoTaskDto> =
        read<TodoMyTasksResponse>(request(HttpMethod.Get, "/api/v1/todo/my-tasks")).tasks

    suspend fun todoCreateTask(groupId: String, body: TodoCreateTaskBody): TodoTaskDto =
        read<TodoTaskResponse>(
            request(
                HttpMethod.Post,
                "/api/v1/todo/groups/$groupId/tasks",
                body,
                headers = idempotency(),
            ),
        ).task ?: throw ApiException("internal", 0, "missing task", null)

    suspend fun todoTask(id: String): TodoTaskDetailResponse =
        read(request(HttpMethod.Get, "/api/v1/todo/tasks/$id"))

    suspend fun todoUpdateTask(id: String, body: TodoUpdateTaskBody): TodoTaskDto =
        read<TodoTaskResponse>(request(HttpMethod.Patch, "/api/v1/todo/tasks/$id", body)).task
            ?: throw ApiException("internal", 0, "missing task", null)

    suspend fun todoDeleteTask(id: String) {
        val response = request(HttpMethod.Delete, "/api/v1/todo/tasks/$id")
        if (!response.status.isSuccess()) throw errorOf(response)
    }

    suspend fun todoClaim(id: String): TodoTaskDto =
        read<TodoTaskResponse>(request(HttpMethod.Post, "/api/v1/todo/tasks/$id/claim", emptyBody())).task
            ?: throw ApiException("internal", 0, "missing task", null)

    suspend fun todoRelease(id: String): TodoTaskDto =
        read<TodoTaskResponse>(request(HttpMethod.Post, "/api/v1/todo/tasks/$id/release", emptyBody())).task
            ?: throw ApiException("internal", 0, "missing task", null)

    suspend fun todoComplete(id: String): TodoTaskDto =
        read<TodoTaskResponse>(
            request(HttpMethod.Post, "/api/v1/todo/tasks/$id/complete", emptyBody(), headers = idempotency()),
        ).task ?: throw ApiException("internal", 0, "missing task", null)

    suspend fun todoReopen(id: String): TodoTaskDto =
        read<TodoTaskResponse>(request(HttpMethod.Post, "/api/v1/todo/tasks/$id/reopen", emptyBody())).task
            ?: throw ApiException("internal", 0, "missing task", null)

    suspend fun todoRequest(id: String): TodoRequestDto =
        read<TodoRequestResponse>(
            request(HttpMethod.Post, "/api/v1/todo/tasks/$id/requests", emptyBody(), headers = idempotency()),
        ).request ?: throw ApiException("internal", 0, "missing request", null)

    suspend fun todoRequests(direction: String): List<TodoRequestDto> =
        read<TodoRequestsResponse>(request(HttpMethod.Get, "/api/v1/todo/requests?direction=$direction")).requests

    suspend fun todoAcceptRequest(id: String): TodoRequestDto =
        read<TodoRequestResponse>(request(HttpMethod.Post, "/api/v1/todo/requests/$id/accept", emptyBody())).request
            ?: throw ApiException("internal", 0, "missing request", null)

    suspend fun todoDenyRequest(id: String): TodoRequestDto =
        read<TodoRequestResponse>(request(HttpMethod.Post, "/api/v1/todo/requests/$id/deny", emptyBody())).request
            ?: throw ApiException("internal", 0, "missing request", null)

    suspend fun todoBoard(groupId: String): TodoBoardDto =
        read<TodoBoardResponse>(request(HttpMethod.Get, "/api/v1/todo/groups/$groupId/power")).board
            ?: TodoBoardDto()

    suspend fun todoCloseSeason(groupId: String): TodoBoardDto =
        read<TodoBoardResponse>(request(HttpMethod.Post, "/api/v1/todo/groups/$groupId/season/close", emptyBody())).board
            ?: TodoBoardDto()

    suspend fun todoSeasons(groupId: String): List<TodoSeasonDto> =
        read<TodoSeasonsResponse>(request(HttpMethod.Get, "/api/v1/todo/groups/$groupId/seasons")).seasons

    suspend fun todoSeason(groupId: String, number: Int): TodoSeasonDto =
        read<TodoSeasonResponse>(request(HttpMethod.Get, "/api/v1/todo/groups/$groupId/seasons/$number")).season
            ?: throw ApiException("not_found", 404, "missing season", null)

    /**
     * The three writes that create something carry an `Idempotency-Key` (spec §6):
     * a tap repeated on a flaky network must not create a second task or count a
     * completion twice. The retry after a 401 reuses it, so the server sees one key.
     */
    private fun idempotency(): Map<String, String> =
        mapOf("Idempotency-Key" to UUID.randomUUID().toString())

    private fun emptyBody(): kotlinx.serialization.json.JsonObject = buildJsonObject { }

    // --- Dates module -------------------------------------------------------

    /**
     * The caller's upcoming events ordered by start. Without [days] the server
     * returns every future event (up to 50), so events months away are listed;
     * [days] keeps the bounded 1..365-day window when a caller wants it.
     */
    suspend fun datesUpcoming(days: Int? = null): List<DateEventDto> {
        val query = days?.let { "?days=$it" }.orEmpty()
        return read<DateEventsResponse>(request(HttpMethod.Get, "/api/v1/dates/upcoming$query")).events
    }

    /** The caller's events occupying the inclusive calendar-day range [from, to]. */
    suspend fun datesRange(from: String, to: String, kind: String? = null): List<DateEventDto> {
        val query = buildString {
            append("from=${from.encodeURLParameter()}&to=${to.encodeURLParameter()}")
            if (kind != null) append("&kind=${kind.encodeURLParameter()}")
        }
        return read<DateEventsResponse>(request(HttpMethod.Get, "/api/v1/dates?$query")).events
    }

    suspend fun dateDetail(id: String): DateEventDto =
        read<DateEventResponse>(request(HttpMethod.Get, "/api/v1/dates/$id")).event
            ?: throw ApiException("not_found", 404, "missing event", null)

    /** Closed category catalogue with labels translated to [locale]. */
    suspend fun dateCategories(locale: String): DateCatalogueResponse =
        read(
            request(
                HttpMethod.Get,
                "/api/v1/dates/categories?locale=${locale.encodeURLParameter()}",
            ),
        )

    /** People with access to the module, for the participant selector. */
    suspend fun dateParticipantCandidates(query: String = ""): List<DateParticipantCandidateDto> {
        val suffix = if (query.isBlank()) "" else "?q=${query.encodeURLParameter()}"
        return read<DateCandidatesResponse>(
            request(HttpMethod.Get, "/api/v1/dates/participant-candidates$suffix"),
        ).candidates
    }

    suspend fun datesCreate(body: kotlinx.serialization.json.JsonObject): DateEventDto =
        read<DateEventResponse>(
            request(HttpMethod.Post, "/api/v1/dates", body, headers = idempotency()),
        ).event ?: throw ApiException("internal", 0, "missing event", null)

    suspend fun datesUpdate(id: String, body: kotlinx.serialization.json.JsonObject): DateEventDto =
        read<DateEventResponse>(
            request(HttpMethod.Patch, "/api/v1/dates/$id", body, headers = idempotency()),
        ).event ?: throw ApiException("internal", 0, "missing event", null)

    suspend fun datesDelete(id: String) {
        val response = request(HttpMethod.Delete, "/api/v1/dates/$id", headers = idempotency())
        if (!response.status.isSuccess()) throw errorOf(response)
    }

    suspend fun datesLeave(id: String) {
        val response = request(
            HttpMethod.Post,
            "/api/v1/dates/$id/leave",
            emptyBody(),
            headers = idempotency(),
        )
        if (!response.status.isSuccess()) throw errorOf(response)
    }

    /** The caller's Google Calendar connection state (no credentials) and whether OAuth is configured. */
    suspend fun datesGoogleStatus(): DateGoogleStatusResponse =
        read(request(HttpMethod.Get, "/api/v1/dates/google/status"))

    /** Starts OAuth: returns the Google authorization URL to open in the browser. */
    suspend fun datesGoogleConnect(): DateGoogleConnectResponse =
        read(request(HttpMethod.Post, "/api/v1/dates/google/connect", emptyBody()))

    /** The caller's writable Google calendars (primary first). */
    suspend fun datesGoogleCalendars(): List<DateGoogleCalendarDto> =
        read<DateGoogleCalendarsResponse>(request(HttpMethod.Get, "/api/v1/dates/google/calendars")).calendars

    /** Selects the caller's default calendar (changing it archives imported Google events). */
    suspend fun datesGoogleSelectCalendar(calendarId: String): DateGoogleConnectionDto? =
        read<DateGoogleCalendarSelectResponse>(
            request(
                HttpMethod.Post,
                "/api/v1/dates/google/calendar",
                DateGoogleCalendarSelectBody(calendarId),
            ),
        ).connection

    /** Runs the caller's Google sync now (busy when a tick holds the claim). */
    suspend fun datesGoogleSyncNow(): DateGoogleSyncResponse =
        read(request(HttpMethod.Post, "/api/v1/dates/google/sync", emptyBody()))

    /** Revokes at Google when possible and deletes the local connection. */
    suspend fun datesGoogleDisconnect(): Boolean =
        read<DateGoogleDisconnectResponse>(
            request(HttpMethod.Post, "/api/v1/dates/google/disconnect", emptyBody()),
        ).disconnected

    /** The caller's own Google Calendar sync state for one visible event. */
    suspend fun dateGoogle(eventId: String): DateGoogleEventResponse =
        read(request(HttpMethod.Get, "/api/v1/dates/$eventId/google"))

    /** Selects (or moves) the caller's Google sync for one event; null calendar uses the default. */
    suspend fun dateGoogleSelect(eventId: String, calendarId: String? = null): DateGoogleEventResponse =
        read(
            request(
                HttpMethod.Post,
                "/api/v1/dates/$eventId/google",
                DateGoogleEventSelectBody(calendarId),
            ),
        )

    /** Removes only the caller's selection and Google copy for one event. */
    suspend fun dateGoogleUnselect(eventId: String): DateGoogleEventResponse =
        read(request(HttpMethod.Delete, "/api/v1/dates/$eventId/google"))

    // --- OweNo module -------------------------------------------------------

    suspend fun oweGroups(): List<OweGroupDto> = read<OweGroupList>(request(HttpMethod.Get, "/api/v1/owe-no/groups")).groups

    suspend fun oweRenameGroup(id: String, name: String): OweGroupDto =
        read<OweGroupResponse>(
            request(HttpMethod.Patch, "/api/v1/owe-no/groups/$id", OweRenameGroupBody(name)),
        ).group

    suspend fun oweReorderGroups(groupIds: List<String>): List<OweGroupDto> =
        read<OweGroupList>(
            request(HttpMethod.Patch, "/api/v1/owe-no/groups/order", OweReorderGroupsBody(groupIds)),
        ).groups

    suspend fun oweGroup(id: String): OweGroupDetail =
        read(request(HttpMethod.Get, "/api/v1/owe-no/groups/$id"))

    suspend fun oweCreateGroup(name: String, currency: String, locale: String? = null): OweGroupDto =
        read<OweGroupResponse>(
            request(HttpMethod.Post, "/api/v1/owe-no/groups", OweCreateGroupBody(name, currency, locale)),
        ).group

    /** One slice of movements, newest first: the app asks for the next page on demand. */
    suspend fun oweMovements(
        groupId: String,
        limit: Int = 50,
        offset: Int = 0,
    ): List<OweMovementDto> =
        read<OweMovementList>(
            request(
                HttpMethod.Get,
                "/api/v1/owe-no/groups/$groupId/movements?limit=$limit&offset=$offset",
            ),
        ).movements

    suspend fun oweBalances(groupId: String): List<OweBalanceDto> =
        read<OweBalanceList>(request(HttpMethod.Get, "/api/v1/owe-no/groups/$groupId/balances")).balances

    suspend fun oweSettlement(groupId: String): OweSettlementDto =
        read(request(HttpMethod.Get, "/api/v1/owe-no/groups/$groupId/settlement"))

    suspend fun oweCreateMovement(groupId: String, body: OweCreateMovementBody): OweMovementDto =
        read<OweMovementResponse>(
            request(HttpMethod.Post, "/api/v1/owe-no/groups/$groupId/movements", body),
        ).movement

    suspend fun oweAcceptInvitation(groupId: String) {
        expectSuccess(request(HttpMethod.Post, "/api/v1/owe-no/groups/$groupId/members/accept"))
    }

    suspend fun oweDeclineInvitation(groupId: String) {
        expectSuccess(request(HttpMethod.Post, "/api/v1/owe-no/groups/$groupId/members/decline"))
    }

    suspend fun oweAddMember(groupId: String, body: OweAddMemberBody): OweMemberDto =
        read<OweMemberResponse>(
            request(HttpMethod.Post, "/api/v1/owe-no/groups/$groupId/members", body),
        ).member

    suspend fun oweRemoveMember(groupId: String, memberId: String, mode: String? = null) {
        expectSuccess(
            request(
                HttpMethod.Delete,
                "/api/v1/owe-no/groups/$groupId/members/$memberId" + (mode?.let { "?mode=$it" } ?: ""),
            ),
        )
    }

    suspend fun oweCreateCategory(groupId: String, name: String): OweCategoryDto =
        read<OweCategoryResponse>(
            request(
                HttpMethod.Post,
                "/api/v1/owe-no/groups/$groupId/categories",
                OweCategoryBody(name = name),
            ),
        ).category

    suspend fun oweUpdateCategory(
        groupId: String,
        categoryId: String,
        name: String? = null,
        archived: Boolean? = null,
    ): OweCategoryDto =
        read<OweCategoryResponse>(
            request(
                HttpMethod.Patch,
                "/api/v1/owe-no/groups/$groupId/categories/$categoryId",
                OweCategoryBody(name = name, archived = archived),
            ),
        ).category

    suspend fun oweUpdateMovement(groupId: String, movementId: String, body: OweCreateMovementBody) {
        expectSuccess(
            request(
                HttpMethod.Patch,
                "/api/v1/owe-no/groups/$groupId/movements/$movementId",
                body,
            ),
        )
    }

    suspend fun oweDeleteMovement(groupId: String, movementId: String) {
        expectSuccess(
            request(HttpMethod.Delete, "/api/v1/owe-no/groups/$groupId/movements/$movementId"),
        )
    }

    suspend fun oweLinkMember(groupId: String, memberId: String, userId: String) {
        expectSuccess(
            request(
                HttpMethod.Post,
                "/api/v1/owe-no/groups/$groupId/members/$memberId/link",
                OweLinkBody(userId),
            ),
        )
    }

    suspend fun oweBlockMember(groupId: String, memberId: String, mode: String? = null) {
        expectSuccess(
            request(
                HttpMethod.Post,
                "/api/v1/owe-no/groups/$groupId/members/$memberId/block" + (mode?.let { "?mode=$it" } ?: ""),
            ),
        )
    }

    suspend fun oweUnblockMember(groupId: String, memberId: String) {
        expectSuccess(
            request(HttpMethod.Delete, "/api/v1/owe-no/groups/$groupId/members/$memberId/block"),
        )
    }

    suspend fun oweLeaveGroup(groupId: String) {
        expectSuccess(request(HttpMethod.Post, "/api/v1/owe-no/groups/$groupId/leave"))
    }

    suspend fun oweCategories(groupId: String): List<OweCategoryDto> =
        read<OweCategoryList>(
            request(HttpMethod.Get, "/api/v1/owe-no/groups/$groupId/categories"),
        ).categories

    suspend fun oweIdentities(groupId: String): List<OweIdentityDto> =
        read<OweIdentityList>(
            request(HttpMethod.Get, "/api/v1/owe-no/groups/$groupId/imports/identities"),
        ).identities

    suspend fun oweSummary(groupId: String): OweGroupSummaryDto =
        read<OweGroupSummaryResponse>(
            request(HttpMethod.Get, "/api/v1/owe-no/groups/$groupId/summary"),
        ).summary

    suspend fun oweMappingOptions(groupId: String): List<OweMappingOptionDto> =
        read<OweMappingOptionList>(
            request(HttpMethod.Get, "/api/v1/owe-no/groups/$groupId/imports/mapping"),
        ).options

    suspend fun oweImportPreview(groupId: String, csv: String): OweImportPreviewDto =
        read(request(HttpMethod.Post, "/api/v1/owe-no/groups/$groupId/imports/preview", OweImportPreviewBody(csv)))

    suspend fun oweImportCommit(
        groupId: String,
        csv: String,
        mapping: Map<String, String>?,
        newMembers: List<OweImportNewMember>?,
        confirmDuplicates: Boolean,
        idempotencyKey: String? = null,
    ): OweImportResultDto =
        read(
            request(
                HttpMethod.Post,
                "/api/v1/owe-no/groups/$groupId/imports",
                OweImportCommitBody(
                    csv,
                    mapping,
                    newMembers,
                    if (confirmDuplicates) true else null,
                ),
                headers = idempotencyKey?.let { mapOf("Idempotency-Key" to it) } ?: emptyMap(),
            ),
        )

    // --- Finances module (slug `finances`) ----------------------------------

    /** Accounts, bank accounts and envelopes the caller can still use. */
    suspend fun financesAccounts(): FinancesAccountsResponse {
        val accounts = read<FinancesAccountsResponse>(
            request(HttpMethod.Get, "/api/v1/finances/accounts"),
        ).accounts
        val envelopes = read<FinancesEnvelopesResponse>(
            request(HttpMethod.Get, "/api/v1/finances/envelopes"),
        ).envelopes
        return FinancesAccountsResponse(accounts, envelopes)
    }

    /** Enabled currencies and the instance default, for the account form. */
    suspend fun currencies(): CurrenciesResponse =
        read(request(HttpMethod.Get, "/api/v1/currencies"))

    /** Creates a shared account; the caller becomes its owner. */
    suspend fun financesCreateAccount(name: String, baseCurrency: String): FinancesAccountDto =
        read<FinancesAccountResponse>(
            request(
                HttpMethod.Post,
                "/api/v1/finances/accounts",
                FinancesCreateAccountBody(
                    name = name.trim(),
                    baseCurrency = baseCurrency.trim().uppercase(),
                ),
                headers = idempotency(),
            ),
        ).account

    /** Adds a bank account to a shared account (owner or member). */
    suspend fun financesAddBankAccount(
        accountId: String,
        name: String,
        institution: String? = null,
        kind: String = "checking",
        currency: String? = null,
        ibanLast4: String? = null,
    ): FinancesBankAccountDto =
        read<FinancesBankAccountResponse>(
            request(
                HttpMethod.Post,
                "/api/v1/finances/accounts/$accountId/bank-accounts",
                FinancesAddBankAccountBody(
                    name = name.trim(),
                    institution = institution?.trim()?.ifBlank { null },
                    kind = kind,
                    currency = currency?.trim()?.ifBlank { null }?.uppercase(),
                    ibanLast4 = ibanLast4?.trim()?.ifBlank { null }?.uppercase(),
                ),
                headers = idempotency(),
            ),
        ).bankAccount

    /** Turns the missing-statement push reminder of one bank account on or off. */
    suspend fun financesSetBankAccountReminder(
        accountId: String,
        bankAccountId: String,
        enabled: Boolean,
    ): FinancesBankAccountDto =
        read<FinancesBankAccountResponse>(
            request(
                HttpMethod.Patch,
                "/api/v1/finances/accounts/$accountId/bank-accounts/$bankAccountId",
                FinancesBankReminderBody(statementReminderEnabled = enabled),
            ),
        ).bankAccount

    /** Clears every movement and import of a group after confirming its exact name (owner only). */
    suspend fun financesResetAccount(accountId: String, confirmName: String): FinancesResetAccountResponse =
        read(
            request(
                HttpMethod.Post,
                "/api/v1/finances/accounts/$accountId/reset",
                FinancesResetAccountBody(confirmName = confirmName.trim()),
                headers = idempotency(),
            ),
        )

    suspend fun financesMembers(accountId: String): List<FinancesMemberDto> =
        read<FinancesMembersResponse>(
            request(HttpMethod.Get, "/api/v1/finances/accounts/$accountId/members"),
        ).members

    suspend fun financesInviteMember(
        accountId: String,
        email: String,
        role: String? = null,
    ): FinancesInviteResponse =
        read(
            request(
                HttpMethod.Post,
                "/api/v1/finances/accounts/$accountId/members",
                FinancesInviteBody(email, role),
                headers = idempotency(),
            ),
        )

    suspend fun financesChangeRole(
        accountId: String,
        memberId: String,
        role: String,
    ): FinancesMemberDto =
        read<FinancesMemberResponse>(
            request(
                HttpMethod.Patch,
                "/api/v1/finances/accounts/$accountId/members/$memberId",
                FinancesRoleBody(role),
                headers = idempotency(),
            ),
        ).member

    suspend fun financesRemoveMember(accountId: String, memberId: String) {
        expectSuccess(
            request(
                HttpMethod.Delete,
                "/api/v1/finances/accounts/$accountId/members/$memberId",
                headers = idempotency(),
            ),
        )
    }

    suspend fun financesLeaveAccount(accountId: String) {
        expectSuccess(
            request(
                HttpMethod.Post,
                "/api/v1/finances/accounts/$accountId/leave",
                emptyBody(),
                headers = idempotency(),
            ),
        )
    }

    suspend fun financesCatalogue(locale: String): FinancesCatalogueDto =
        read(
            request(
                HttpMethod.Get,
                "/api/v1/finances/categories?locale=${locale.encodeURLParameter()}",
            ),
        )

    suspend fun financesImports(accountId: String? = null): List<FinancesImportDto> {
        val query = if (accountId.isNullOrEmpty()) "" else "?account_id=${accountId.encodeURLParameter()}"
        return read<FinancesImportsResponse>(
            request(HttpMethod.Get, "/api/v1/finances/imports$query"),
        ).imports
    }

    private fun statementMultipart(
        accountId: String,
        bankAccountId: String,
        fileName: String,
        mime: String,
        bytes: ByteArray,
    ): MultiPartFormDataContent {
        val safeName = fileName.replace("\"", "").ifBlank { "extracto" }
        return MultiPartFormDataContent(
            formData {
                append("account_id", accountId)
                append("bank_account_id", bankAccountId)
                append(
                    "file",
                    bytes,
                    Headers.build {
                        append(HttpHeaders.ContentType, mime.ifBlank { "application/octet-stream" })
                        append(HttpHeaders.ContentDisposition, "filename=\"$safeName\"")
                    },
                )
            },
        )
    }

    /**
     * Legacy single-call extraction, used for PDFs, old servers/plans that
     * answer `single` and as the deterministic fallback (`deterministic=true`
     * maps to `?deterministic=1`).
     */
    suspend fun financesExtract(
        accountId: String,
        bankAccountId: String,
        fileName: String,
        mime: String,
        bytes: ByteArray,
        deterministic: Boolean = false,
    ): FinancesReviewDto {
        val path = if (deterministic) {
            "/api/v1/finances/extract?deterministic=1"
        } else {
            "/api/v1/finances/extract"
        }
        return read(
            request(
                HttpMethod.Post,
                path,
                statementMultipart(accountId, bankAccountId, fileName, mime, bytes),
                multipart = true,
                timeoutMillis = EXTRACT_TIMEOUT_MILLIS,
            ),
        )
    }

    /** Stateless extraction phase 1: upload once and receive the chunk plan. */
    suspend fun financesExtractionPlan(
        accountId: String,
        bankAccountId: String,
        fileName: String,
        mime: String,
        bytes: ByteArray,
    ): FinancesExtractionPlanDto =
        read(
            request(
                HttpMethod.Post,
                "/api/v1/finances/extractions",
                statementMultipart(accountId, bankAccountId, fileName, mime, bytes),
                multipart = true,
            ),
        )

    /** Stateless extraction phase 2: interpret one chunk (up to 300 s server-side). */
    suspend fun financesExtractionPart(
        planToken: String,
        index: Int,
        text: String,
    ): FinancesExtractionPartResponse =
        read(
            request(
                HttpMethod.Post,
                "/api/v1/finances/extractions/part",
                FinancesExtractionPartBody(planToken, index, text),
                timeoutMillis = EXTRACT_TIMEOUT_MILLIS,
            ),
        )

    /** Stateless extraction phase 3: merge and finalize the offers into the review. */
    suspend fun financesExtractionComplete(
        planToken: String,
        parts: List<FinancesExtractionPartResultDto>,
        baseline: JsonElement? = null,
    ): FinancesReviewDto =
        read(
            request(
                HttpMethod.Post,
                "/api/v1/finances/extractions/complete",
                FinancesExtractionCompleteBody(planToken, parts, baseline),
            ),
        )

    suspend fun financesConfirm(
        body: FinancesConfirmBody,
        idempotencyKey: String,
    ): FinancesConfirmResponse =
        read(
            request(
                HttpMethod.Post,
                "/api/v1/finances/imports",
                body,
                headers = mapOf("Idempotency-Key" to idempotencyKey),
            ),
        )

    suspend fun financesMovements(
        accountId: String?,
        from: String? = null,
        to: String? = null,
        concept: String? = null,
        categories: List<String> = emptyList(),
        nature: String? = null,
        recurring: String? = null,
        costType: String? = null,
        beneficiary: String? = null,
        reimbursable: String? = null,
        envelopeId: String? = null,
        noEnvelope: Boolean = false,
        limit: Int = 100,
        offset: Int = 0,
        bankAccountId: String? = null,
    ): FinancesMovementsResponse =
        read(
            request(
                HttpMethod.Get,
                "/api/v1/finances/movements?" + financesQuery(
                    accountId = accountId,
                    bankAccountId = bankAccountId,
                    from = from,
                    to = to,
                    concept = concept,
                    categories = categories,
                    nature = nature,
                    recurring = recurring,
                    costType = costType,
                    beneficiary = beneficiary,
                    reimbursable = reimbursable,
                    envelopeId = envelopeId,
                    noEnvelope = noEnvelope,
                    limit = limit,
                    offset = offset,
                ),
            ),
        )

    /** PATCH /movements/{id}: classification only, audited, requires Idempotency-Key. */
    suspend fun financesCorrectMovement(
        movementId: String,
        categoryKey: String,
        nature: String,
        recurring: String,
        costType: String,
        beneficiary: String,
        reimbursable: String,
        envelopeId: String?,
        idempotencyKey: String,
    ): FinancesMovementDto {
        val body = buildJsonObject {
            put("category_key", categoryKey)
            put("nature", nature)
            put("recurring", recurring)
            put("cost_type", costType)
            put("beneficiary", beneficiary)
            put("reimbursable", reimbursable)
            put(
                "envelope_id",
                if (envelopeId == null) JsonNull else JsonPrimitive(envelopeId),
            )
        }
        return read<FinancesMovementResponse>(
            request(
                HttpMethod.Patch,
                "/api/v1/finances/movements/$movementId",
                json.encodeToString(kotlinx.serialization.json.JsonObject.serializer(), body),
                headers = mapOf("Idempotency-Key" to idempotencyKey),
            ),
        ).movement
    }

    /** POST /movements/bulk: preview (dry_run) or apply a filtered reclassification. */
    suspend fun financesBulkMovements(
        accountId: String,
        from: String? = null,
        to: String? = null,
        concept: String? = null,
        categories: List<String> = emptyList(),
        nature: String? = null,
        recurring: String? = null,
        costType: String? = null,
        beneficiary: String? = null,
        reimbursable: String? = null,
        envelopeId: String? = null,
        noEnvelope: Boolean = false,
        changes: FinancesBulkChanges,
        learnRule: Boolean = false,
        dryRun: Boolean = false,
        bankAccountId: String? = null,
    ): FinancesMovementBulkResultDto {
        val filters = buildJsonObject {
            if (!from.isNullOrBlank()) put("from", from)
            if (!to.isNullOrBlank()) put("to", to)
            if (!concept.isNullOrBlank()) put("concept", concept)
            if (!bankAccountId.isNullOrBlank()) put("bank_account_id", bankAccountId)
            if (categories.isNotEmpty()) {
                putJsonArray("categories") { categories.forEach { add(JsonPrimitive(it)) } }
            }
            if (!nature.isNullOrBlank()) put("nature", nature)
            if (!recurring.isNullOrBlank()) put("recurring", recurring)
            if (!costType.isNullOrBlank()) put("cost_type", costType)
            if (!beneficiary.isNullOrBlank()) put("beneficiary", beneficiary)
            if (!reimbursable.isNullOrBlank()) put("reimbursable", reimbursable)
            if (noEnvelope) put("no_envelope", true)
            else if (!envelopeId.isNullOrBlank()) put("envelope_id", envelopeId)
        }
        val changesJson = buildJsonObject {
            if (!changes.categoryKey.isNullOrBlank()) put("category_key", changes.categoryKey)
            if (!changes.nature.isNullOrBlank()) put("nature", changes.nature)
            if (!changes.recurring.isNullOrBlank()) put("recurring", changes.recurring)
            if (!changes.costType.isNullOrBlank()) put("cost_type", changes.costType)
            if (!changes.beneficiary.isNullOrBlank()) put("beneficiary", changes.beneficiary)
            if (!changes.reimbursable.isNullOrBlank()) put("reimbursable", changes.reimbursable)
            if (changes.clearEnvelope) {
                put("envelope_id", JsonNull)
            } else if (!changes.envelopeId.isNullOrBlank()) {
                put("envelope_id", changes.envelopeId)
            }
        }
        val body = buildJsonObject {
            put("account_id", accountId)
            put("filters", filters)
            put("changes", changesJson)
            if (learnRule) put("learn_rule", true)
            if (dryRun) put("dry_run", true)
        }
        return read(
            request(
                HttpMethod.Post,
                "/api/v1/finances/movements/bulk",
                json.encodeToString(kotlinx.serialization.json.JsonObject.serializer(), body),
            ),
        )
    }

    suspend fun financesBudgets(
        accountId: String,
        month: String? = null,
        bankAccountId: String? = null,
    ): FinancesBudgetsResponse {
        val query = buildString {
            append("?account_id=").append(accountId.encodeURLParameter())
            if (!month.isNullOrBlank()) append("&month=").append(month.encodeURLParameter())
            if (!bankAccountId.isNullOrBlank()) {
                append("&bank_account_id=").append(bankAccountId.encodeURLParameter())
            }
        }
        return read(request(HttpMethod.Get, "/api/v1/finances/budgets$query"))
    }

    suspend fun financesUpsertBudget(
        accountId: String,
        groupKey: String,
        amountMinor: Long,
    ): FinancesBudgetDto =
        read<FinancesBudgetResponse>(
            request(
                HttpMethod.Put,
                "/api/v1/finances/budgets/${groupKey.encodeURLParameter()}?account_id=${accountId.encodeURLParameter()}",
                FinancesBudgetUpsertBody(amountMinor = amountMinor),
            ),
        ).budget

    suspend fun financesDeleteBudget(accountId: String, groupKey: String) {
        expectSuccess(
            request(
                HttpMethod.Delete,
                "/api/v1/finances/budgets/${groupKey.encodeURLParameter()}?account_id=${accountId.encodeURLParameter()}",
            ),
        )
    }

    suspend fun financesRecurring(
        accountId: String,
        includeMuted: Boolean = false,
        bankAccountId: String? = null,
    ): FinancesRecurringResponse {
        val query = buildString {
            append("?account_id=").append(accountId.encodeURLParameter())
            if (includeMuted) append("&include_muted=true")
            if (!bankAccountId.isNullOrBlank()) {
                append("&bank_account_id=").append(bankAccountId.encodeURLParameter())
            }
        }
        return read(request(HttpMethod.Get, "/api/v1/finances/recurring$query"))
    }

    suspend fun financesSetRecurringStatus(
        accountId: String,
        seriesKey: String,
        status: String,
    ): FinancesRecurringOverrideDto =
        read<FinancesRecurringOverrideResponse>(
            request(
                HttpMethod.Put,
                "/api/v1/finances/recurring/${seriesKey.encodeURLParameter()}?account_id=${accountId.encodeURLParameter()}",
                FinancesRecurringStatusBody(status = status),
            ),
        ).overrideData

    suspend fun financesClearRecurringStatus(accountId: String, seriesKey: String) {
        expectSuccess(
            request(
                HttpMethod.Delete,
                "/api/v1/finances/recurring/${seriesKey.encodeURLParameter()}?account_id=${accountId.encodeURLParameter()}",
            ),
        )
    }

    suspend fun financesReport(
        from: String,
        to: String,
        concept: String? = null,
        categories: List<String> = emptyList(),
        nature: String? = null,
        recurring: String? = null,
        costType: String? = null,
        beneficiary: String? = null,
        reimbursable: String? = null,
        envelopeId: String? = null,
        year: Int? = null,
        groupBy: String? = null,
        locale: String? = null,
        accountId: String? = null,
        bankAccountId: String? = null,
    ): FinancesReportDto =
        read(
            request(
                HttpMethod.Get,
                "/api/v1/finances/report?" + financesReportQuery(
                    from = from,
                    to = to,
                    concept = concept,
                    categories = categories,
                    nature = nature,
                    recurring = recurring,
                    costType = costType,
                    beneficiary = beneficiary,
                    reimbursable = reimbursable,
                    envelopeId = envelopeId,
                    year = year,
                    groupBy = groupBy,
                    locale = locale,
                    accountId = accountId,
                    bankAccountId = bankAccountId,
                ),
            ),
        )

    private fun financesReportQuery(
        from: String,
        to: String,
        concept: String?,
        categories: List<String>,
        nature: String?,
        recurring: String?,
        costType: String?,
        beneficiary: String?,
        reimbursable: String?,
        envelopeId: String?,
        year: Int?,
        groupBy: String?,
        locale: String?,
        accountId: String? = null,
        bankAccountId: String? = null,
    ): String {
        val parts = buildList {
            fun add(name: String, value: String?) {
                if (!value.isNullOrEmpty()) add("$name=${value.encodeURLParameter()}")
            }
            add("from", from)
            add("to", to)
            add("concept", concept)
            add("group_by", groupBy ?: "category")
            add("account_id", accountId)
            add("bank_account_id", bankAccountId)
            if (categories.isNotEmpty()) add("categories", categories.joinToString(","))
            add("nature", nature)
            add("recurring", recurring)
            add("cost_type", costType)
            add("beneficiary", beneficiary)
            add("reimbursable", reimbursable)
            add("envelope", envelopeId)
            if (year != null) add("year", year.toString())
            add("locale", locale)
        }
        return parts.joinToString("&")
    }

    private fun financesQuery(
        accountId: String? = null,
        bankAccountId: String? = null,
        from: String? = null,
        to: String? = null,
        concept: String? = null,
        categories: List<String> = emptyList(),
        nature: String? = null,
        recurring: String? = null,
        costType: String? = null,
        beneficiary: String? = null,
        reimbursable: String? = null,
        envelopeId: String? = null,
        noEnvelope: Boolean = false,
        limit: Int? = null,
        offset: Int? = null,
        year: Int? = null,
        groupBy: String? = null,
        locale: String? = null,
    ): String {
        val parts = buildList {
            fun add(name: String, value: String?) {
                if (!value.isNullOrEmpty()) add("$name=${value.encodeURLParameter()}")
            }
            add("account_id", accountId)
            add("bank_account_id", bankAccountId)
            add("from", from)
            add("to", to)
            add("concept", concept)
            if (categories.isNotEmpty()) add("category", categories.joinToString(","))
            add("nature", nature)
            add("recurring", recurring)
            add("cost_type", costType)
            add("beneficiary", beneficiary)
            add("reimbursable", reimbursable)
            if (noEnvelope) add("no_envelope", "true")
            else add("envelope_id", envelopeId)
            if (limit != null) add("limit", limit.toString())
            if (offset != null) add("offset", offset.toString())
            if (year != null) add("year", year.toString())
            add("group_by", groupBy)
            add("locale", locale)
        }
        return parts.joinToString("&")
    }

    /** Latest Android build published by this instance (public, no session). */
    suspend fun androidApp(): AndroidReleaseDto =
        read(request(HttpMethod.Get, "/api/v1/app/android", authenticated = false))

    /** Public invitation redemption; the token travels in the path, never logged. */
    /**
     * Public invitation preview; the token travels in the path only. The request
     * never carries the session bearer, so it is safe against any host the link
     * names.
     */
    suspend fun invitationPreview(token: String): InvitationPreviewDto =
        read<InvitationPreviewResponse>(
            request(HttpMethod.Get, "/api/v1/invitations/$token/preview", authenticated = false),
        ).invitation

    /** Re-issues the link of one of the caller's own pending invitations. */
    suspend fun rotateMemberInvitationLink(id: String): CreatedInvitationResponse =
        read(request(HttpMethod.Post, "/api/v1/me/invitations/$id/link"))

    /**
     * Redeems the link's invitation. Public: the invitee has no session yet, and
     * an anonymous redemption must not borrow the bearer of another account.
     */
    suspend fun redeemInvitation(token: String, request: RedeemRequest): RedeemResponse =
        read(
            request(
                HttpMethod.Post,
                "/api/v1/invitations/$token/redeem",
                request,
                authenticated = false,
            ),
        )

    /** Old phone: mint a 60-second migration code; the token is returned once. */
    suspend fun createDeviceTransfer(): DeviceTransferCreatedDto =
        read(request(HttpMethod.Post, "/api/v1/me/device-transfers"))

    /** Old phone: state of the code while the QR is on screen. */
    suspend fun deviceTransferStatus(id: String): DeviceTransferStatusDto =
        read<DeviceTransferStatusResponse>(
            request(HttpMethod.Get, "/api/v1/me/device-transfers/$id"),
        ).transfer

    /** New phone: exchange the code for a Supabase magic-link hash (public). */
    suspend fun exchangeDeviceTransfer(token: String): DeviceTransferExchangeDto =
        read(
            request(
                HttpMethod.Post,
                "/api/v1/device-transfers/$token/exchange",
                authenticated = false,
            ),
        )

    /** New phone: revoke every other push device, keeping this one. */
    /**
     * `keepDeviceId` null revokes every device: the new phone has no push
     * device to keep. Built as a JSON object because the serializer drops null
     * fields and the endpoint requires the key.
     */
    /**
     * Revokes this install's push device. It goes through this client (not the
     * registrar's raw call) so a stale access token is refreshed and the call
     * retried: a 401 there left the server pushing a signed-out account.
     */
    suspend fun revokeOwnDevice(deviceId: String) {
        expectSuccess(request(HttpMethod.Delete, "/api/v1/devices/$deviceId?sessions=local"))
    }

    suspend fun revokeOtherDevices(keepDeviceId: String?): RevokeOthersResponse =
        read(
            request(
                HttpMethod.Post,
                "/api/v1/me/devices/revoke-others",
                buildJsonObject { put("keep_device_id", keepDeviceId) },
            ),
        )

    /**
     * Ends every other session of this account, keeping the one whose id is
     * sent. Used after phone migration: the old phone must stop refreshing.
     */
    suspend fun revokeOtherSessions(keepSessionId: String): RevokeOthersResponse =
        read(
            request(
                HttpMethod.Post,
                "/api/v1/me/sessions/revoke-others",
                RevokeOtherSessionsRequest(keepSessionId),
            ),
        )

    suspend fun patchMe(patch: PatchMeRequest): UserDto =
        read<MeResponse>(request(HttpMethod.Patch, "/api/v1/me", patch)).user

    // --- Conexiones: los asistentes que este miembro aprobó ------------------
    /**
     * The assistants this member approved, named in `locale`. The list is the
     * instance's own grants: what each client may do, and since when.
     */
    suspend fun myConnections(locale: String): List<ConnectionDto> =
        read<ConnectionsResponse>(
            request(
                HttpMethod.Get,
                "/api/v1/me/oauth-grants?locale=${locale.encodeURLParameter()}",
            ),
        ).grants

    /** Disconnects one assistant; a second call is a no-op and still succeeds. */
    suspend fun revokeConnection(clientId: String) {
        expectSuccess(
            request(
                HttpMethod.Delete,
                "/api/v1/me/oauth-grants/${clientId.encodeURLParameter()}",
            ),
        )
    }

    // --- Invitations (sprint 18) --------------------------------------------

    /** The caller's quota, their invitations, direct invitees and recent requests. */
    suspend fun myInvitations(): MeInvitationsResponse =
        read(request(HttpMethod.Get, "/api/v1/me/invitations"))

    /** Mints a 48-hour anonymous link; the token is returned once, in the path. */
    suspend fun createMemberInvitation(): CreatedInvitationResponse =
        read(request(HttpMethod.Post, "/api/v1/me/invitations", buildJsonObject {}))

    /** Revokes one of the caller's own pending invitations. */
    suspend fun revokeMemberInvitation(id: String) {
        expectSuccess(request(HttpMethod.Delete, "/api/v1/me/invitations/$id"))
    }

    /** Mints a 90-second rotating join code for the QR. */
    suspend fun createJoinCode(): JoinCodeDto =
        read(request(HttpMethod.Post, "/api/v1/me/join-codes"))

    /**
     * Exchanges a scanned join code for a 15-minute invitation token. Public: the
     * request never carries the session bearer, so it is safe to call against any
     * host the link names. The code travels in the path, never logged, and the
     * token is returned once.
     */
    suspend fun exchangeJoinCode(code: String): JoinCodeExchangeDto =
        read(request(HttpMethod.Post, "/api/v1/join-codes/$code/exchange", authenticated = false))

    /** Asks an administrator for more seats (only when none are left). */
    suspend fun requestInvitationQuota(amount: Int, reason: String?): InvitationRequestDto =
        read<InvitationRequestResponse>(
            request(
                HttpMethod.Post,
                "/api/v1/me/invitation-requests",
                RequestInvitationQuotaBody(amount, reason),
            ),
        ).request

    /** Withdraws one of the caller's own pending requests. */
    suspend fun cancelInvitationRequest(id: String) {
        expectSuccess(request(HttpMethod.Post, "/api/v1/me/invitation-requests/$id/cancel"))
    }

    /** Read-only list of quota requests for an administrator. */
    suspend fun adminInvitationRequests(state: String = "pending"): List<AdminInvitationRequestDto> =
        read<AdminInvitationRequestsResponse>(
            request(HttpMethod.Get, "/api/v1/invitation-requests?state=$state"),
        ).requests

    // --- Administración: personas (sprint 21) --------------------------------
    /** `GET /api/v1/users` with the people-list filters. The server pages. */
    suspend fun adminUsers(query: AdminUsersQuery): AdminUserListDto =
        read(request(HttpMethod.Get, query.path()))

    suspend fun adminUser(id: String): AdminUserDto =
        read<AdminUserResponse>(request(HttpMethod.Get, "/api/v1/users/$id")).user

    /** Profile fields and role. The server answers `403`/`conflict` on its own rules. */
    suspend fun adminUpdateUser(id: String, patch: AdminUserPatch): AdminUserDto =
        read<AdminUserResponse>(request(HttpMethod.Patch, "/api/v1/users/$id", patch)).user

    /** Soft deactivation (`DELETE`) and its way back (`POST …/restore`). */
    suspend fun adminSetUserActive(id: String, active: Boolean): AdminUserDto =
        if (active) {
            read<AdminUserResponse>(request(HttpMethod.Post, "/api/v1/users/$id/restore")).user
        } else {
            expectSuccess(request(HttpMethod.Delete, "/api/v1/users/$id"))
            adminUser(id)
        }

    // --- Administración: invitaciones (sprint 21) ----------------------------
    suspend fun adminInvitations(query: AdminInvitationsQuery): AdminInvitationListDto =
        read(request(HttpMethod.Get, query.path()))

    /** `delivery = "link"`: no email is sent, the administrator shares the link. */
    suspend fun adminCreateInvitation(body: AdminInvitationCreateBody): AdminInvitationCreatedDto =
        read(request(HttpMethod.Post, "/api/v1/invitations", body))

    suspend fun adminRevokeInvitation(id: String) {
        expectSuccess(request(HttpMethod.Delete, "/api/v1/invitations/$id"))
    }

    suspend fun adminResendInvitation(id: String) {
        expectSuccess(request(HttpMethod.Post, "/api/v1/invitations/$id/resend-email"))
    }

    suspend fun adminRenewInvitation(id: String) {
        expectSuccess(request(HttpMethod.Post, "/api/v1/invitations/$id/renew"))
    }

    /** Mints (or returns) the shareable token of an invitation. */
    suspend fun adminInvitationLink(id: String): AdminInvitationLinkDto =
        read(request(HttpMethod.Post, "/api/v1/invitations/$id/link"))

    /**
     * Irreversible purge. The server allows it only to a `super_admin` and only
     * for a deactivated profile; the screen asks for the name in writing first.
     */
    suspend fun adminPurgeUser(id: String) {
        expectSuccess(request(HttpMethod.Delete, "/api/v1/users/$id/purge"))
    }

    // --- Administración: módulos (sprint 21) ---------------------------------
    suspend fun adminModules(): AdminModuleListDto =
        read(request(HttpMethod.Get, "/api/v1/modules"))

    suspend fun adminModule(key: String): AdminModuleDetailDto =
        read(request(HttpMethod.Get, "/api/v1/modules/$key"))

    suspend fun adminModuleSettings(key: String): List<AdminModuleSettingDto> =
        read<AdminModuleSettingsDto>(request(HttpMethod.Get, "/api/v1/modules/$key/settings")).settings

    suspend fun adminWriteModuleSetting(
        key: String,
        settingKey: String,
        value: kotlinx.serialization.json.JsonElement,
    ): AdminModuleSettingDto =
        read<com.rferic.zero27apps.data.ModuleSettingResponseDto>(
            request(
                HttpMethod.Patch,
                "/api/v1/modules/$key/settings",
                AdminModuleSettingWrite(settingKey, value),
            ),
        ).setting

    suspend fun adminActivateModule(key: String): AdminModuleDto =
        read<AdminModuleResponse>(request(HttpMethod.Post, "/api/v1/modules/$key/activate")).module

    suspend fun adminDeactivateModule(key: String): AdminModuleDto =
        read<AdminModuleResponse>(request(HttpMethod.Post, "/api/v1/modules/$key/deactivate")).module

    /** The packages present on the server, installable or not, for the picker. */
    suspend fun adminModulePackages(): List<AdminModulePackageDto> =
        read<AdminModulePackageListDto>(request(HttpMethod.Get, "/api/v1/modules/packages")).packages

    /** Applies the trusted packaged manifest; the server owns the catalogue. */
    suspend fun adminInstallModule(key: String): AdminModuleDto =
        read<AdminModuleResponse>(request(HttpMethod.Post, "/api/v1/modules/$key/install")).module

    /** Pulls the newer packaged manifest/digest already on the server. */
    suspend fun adminUpgradeModule(key: String): AdminModuleDto =
        read<AdminModuleResponse>(request(HttpMethod.Post, "/api/v1/modules/$key/upgrade")).module

    suspend fun adminReorderModules(keys: List<String>): List<AdminModuleDto> =
        read<AdminModuleReorderResponseDto>(request(HttpMethod.Patch, "/api/v1/modules/order", AdminModuleReorder(keys))).modules

    suspend fun adminModuleJobs(key: String): List<AdminModuleJobRunDto> =
        read<AdminModuleJobsDto>(request(HttpMethod.Get, "/api/v1/modules/$key/jobs")).runs

    suspend fun adminRunModuleJob(key: String, job: String) {
        expectSuccess(request(HttpMethod.Post, "/api/v1/modules/$key/jobs/$job/run"))
    }

    suspend fun adminUpdateModule(key: String, patch: AdminModuleUpdate): AdminModuleDto =
        read<AdminModuleResponse>(request(HttpMethod.Patch, "/api/v1/modules/$key", patch)).module

    // --- Administración: accesos y categorías (sprint 21) --------------------
    suspend fun adminUserModules(userId: String): List<AdminModuleRefDto> =
        read<AdminUserModulesDto>(request(HttpMethod.Get, "/api/v1/users/$userId/modules")).modules

    suspend fun adminGrantUserModule(userId: String, key: String) {
        expectSuccess(request(HttpMethod.Post, "/api/v1/users/$userId/modules/$key"))
    }

    suspend fun adminRevokeUserModule(userId: String, key: String) {
        expectSuccess(request(HttpMethod.Delete, "/api/v1/users/$userId/modules/$key"))
    }

    suspend fun adminCategories(): List<AdminCategoryDto> =
        read<AdminCategoryListDto>(request(HttpMethod.Get, "/api/v1/user-categories")).categories

    suspend fun adminCreateCategory(name: String, slug: String): AdminCategoryDto =
        read<AdminCategoryDto>(
            request(HttpMethod.Post, "/api/v1/user-categories", AdminCategoryCreate(name, slug)),
        )

    suspend fun adminRenameCategory(id: String, name: String): AdminCategoryDto =
        read<AdminCategoryDto>(
            request(HttpMethod.Patch, "/api/v1/user-categories/$id", AdminCategoryRename(name)),
        )

    suspend fun adminDeleteCategory(id: String) {
        expectSuccess(request(HttpMethod.Delete, "/api/v1/user-categories/$id"))
    }

    /** The detail carries the members; the list does not. */
    suspend fun adminCategory(id: String): AdminCategoryDto =
        read<com.rferic.zero27apps.data.AdminCategoryResponseDto>(
            request(HttpMethod.Get, "/api/v1/user-categories/$id"),
        ).category

    suspend fun adminAddCategoryMember(categoryId: String, userId: String) {
        expectSuccess(request(HttpMethod.Post, "/api/v1/user-categories/$categoryId/members/$userId"))
    }

    suspend fun adminRemoveCategoryMember(categoryId: String, userId: String) {
        expectSuccess(request(HttpMethod.Delete, "/api/v1/user-categories/$categoryId/members/$userId"))
    }

    suspend fun adminCategoryModule(categoryId: String, key: String, granted: Boolean) {
        val method = if (granted) HttpMethod.Post else HttpMethod.Delete
        expectSuccess(request(method, "/api/v1/user-categories/$categoryId/modules/$key"))
    }

    // --- Administración: claves API (sprint 21) ------------------------------
    suspend fun adminApiKeys(): List<AdminApiKeyDto> =
        read<AdminApiKeyListDto>(request(HttpMethod.Get, "/api/v1/api-keys")).apiKeys

    suspend fun adminApiKeyScopes(): AdminApiKeyScopesDto =
        read(request(HttpMethod.Get, "/api/v1/api-keys/scopes"))

    /** The secret comes back once and never again: the screen shows it once. */
    suspend fun adminCreateApiKey(body: AdminApiKeyCreateBody): AdminApiKeyCreatedDto =
        read(request(HttpMethod.Post, "/api/v1/api-keys", body))

    suspend fun adminRevokeApiKey(id: String) {
        expectSuccess(request(HttpMethod.Delete, "/api/v1/api-keys/$id"))
    }

    suspend fun adminUpdateApiKey(id: String, body: AdminApiKeyUpdateBody): AdminApiKeyDto =
        read<AdminApiKeyResponseDto>(request(HttpMethod.Patch, "/api/v1/api-keys/$id", body)).apiKey

    // --- Administración: ajustes de la instancia (sprint 21) -----------------
    suspend fun adminSettingCategories(): List<AdminSettingCategoryDto> =
        read<AdminSettingsCategoriesDto>(request(HttpMethod.Get, "/api/v1/settings-categories")).categories

    suspend fun adminWriteSetting(
        category: String,
        key: String,
        value: kotlinx.serialization.json.JsonElement,
    ): AdminSettingDto =
        read<AdminSettingResponseDto>(
            request(HttpMethod.Patch, "/api/v1/settings/$category/$key", AdminSettingPatch(value)),
        ).setting

    // --- Administración: IA (conectores, modelos y uso) ----------------------
    /** Masked connector list: never a key, only the last four and its status. */
    suspend fun adminAiConnectors(): List<AiConnectorDto> =
        read<AiConnectorListDto>(request(HttpMethod.Get, "/api/v1/settings/ai/connectors")).connectors

    /** Creates a connector; the key travels once and the server returns only last4. */
    suspend fun adminCreateAiConnector(body: AiConnectorCreateBody): AiConnectorDto =
        read<AiConnectorResponseDto>(
            request(HttpMethod.Post, "/api/v1/settings/ai/connectors", body),
        ).connector

    suspend fun adminUpdateAiConnector(id: String, body: AiConnectorUpdateBody): AiConnectorDto =
        read<AiConnectorResponseDto>(
            request(HttpMethod.Patch, "/api/v1/settings/ai/connectors/$id", body),
        ).connector

    /** Archives (never deletes) and reports whether a module still references it. */
    suspend fun adminArchiveAiConnector(id: String): AiConnectorArchiveDto =
        read(request(HttpMethod.Delete, "/api/v1/settings/ai/connectors/$id"))

    suspend fun adminTestAiConnector(id: String): AiConnectorTestResponseDto =
        read(request(HttpMethod.Post, "/api/v1/settings/ai/connectors/$id/test"))

    /** Provider catalogue through the connector, with the curated fallback. */
    suspend fun adminAiConnectorModels(id: String): AiConnectorModelsDto =
        read(request(HttpMethod.Get, "/api/v1/settings/ai/connectors/$id/models"))

    /** Read-only usage ledger metadata; filters and offset are clamped server-side. */
    suspend fun adminAiUsage(query: AiUsageQuery = AiUsageQuery()): AiUsageReportDto =
        read(request(HttpMethod.Get, query.path()))

    // --- Administración: copias (sprint 20, llevadas a la app en el 21) ------
    /** The engine's state, the history and the maintenance flag. */
    suspend fun adminBackupOverview(): AdminBackupOverviewDto =
        read(request(HttpMethod.Get, "/api/v1/backups"))

    /** Claims a manual run and dispatches the workflow; a `409` means one is running. */
    suspend fun adminRunBackup(): String =
        read<AdminBackupRunResponseDto>(request(HttpMethod.Post, "/api/v1/backups/run")).runId

    /** Read-only restic check: no history row. */
    suspend fun adminVerifyBackupCredentials() {
        expectSuccess(request(HttpMethod.Post, "/api/v1/backups/verify"))
    }

    /** Claims a restore drill against a snapshot (or `latest`) and dispatches it. */
    suspend fun adminRunBackupDrill(snapshot: String = "latest"): String =
        read<AdminBackupRunResponseDto>(
            request(HttpMethod.Post, "/api/v1/backups/drill", AdminBackupDrillBody(snapshot)),
        ).runId

    /**
     * Prepares a restore into a separate, non-productive target. The app never
     * restores production: the server rejects a target that resolves to it.
     */
    suspend fun adminPrepareRestore(snapshot: String, targetUrl: String): String =
        read<AdminBackupRunResponseDto>(
            request(
                HttpMethod.Post,
                "/api/v1/backups/restore",
                AdminBackupRestoreBody(snapshot, targetUrl),
            ),
        ).runId

    // --- Administración: inicio y peticiones (sprint 21) ---------------------
    /** Approves a quota request for the requested amount or a smaller one. */
    suspend fun adminApproveInvitationRequest(id: String, amount: Int): AdminInvitationRequestDto =
        read<AdminInvitationRequestResult>(
            request(HttpMethod.Post, "/api/v1/invitation-requests/$id/approve", mapOf("amount" to amount)),
        ).request

    suspend fun adminRejectInvitationRequest(id: String, reason: String): AdminInvitationRequestDto =
        read<AdminInvitationRequestResult>(
            request(HttpMethod.Post, "/api/v1/invitation-requests/$id/reject", mapOf("reason" to reason)),
        ).request

    /**
     * Runs a request; a 401 refreshes the session and retries once. A public
     * request (`authenticated = false`) never carries the session token and never
     * runs the refresh/retry, so a public endpoint can be called against a host
     * that is not the signed-in instance without leaking the bearer token.
     *
     * An authenticated request with no session in memory is not sent at all:
     * see [retryWithoutCredential].
     */
    private suspend fun request(
        method: HttpMethod,
        path: String,
        body: Any? = null,
        authenticated: Boolean = true,
        headers: Map<String, String> = emptyMap(),
        multipart: Boolean = false,
        timeoutMillis: Long? = null,
    ): HttpResponse {
        val first = send(method, path, body, authenticated, headers, multipart, timeoutMillis)
            ?: return retryWithoutCredential(method, path, body, authenticated, headers, multipart, timeoutMillis)
        if (first.status != HttpStatusCode.Unauthorized || !authenticated) return first
        return when (refresh()) {
            RefreshResult.Refreshed -> {
                // A refresh and retry keep the same headers, including the
                // Idempotency-Key: the server must see the same request.
                val second = send(method, path, body, authenticated, headers, multipart, timeoutMillis)
                    ?: return retryWithoutCredential(method, path, body, authenticated, headers, multipart, timeoutMillis)
                if (second.status == HttpStatusCode.Unauthorized) sessionRevoked()
                second
            }
            RefreshResult.Rejected -> {
                // The auth server refused a refresh token it was shown: a
                // verdict. Put the blob back once in case the SDK's copy was
                // stale, and retry before signing out.
                if (restoreSession()) {
                    val retried = send(method, path, body, authenticated, headers, multipart, timeoutMillis)
                        ?: return missingCredential()
                    if (retried.status == HttpStatusCode.Unauthorized) sessionRevoked()
                    retried
                } else {
                    sessionRevoked()
                }
            }
            // No session locally: the SDK lost it. Nothing was judged, so the
            // blob may still be fine: restore it and retry, and ask for a plain
            // login only when it cannot come back.
            RefreshResult.Kept ->
                retryWithoutCredential(method, path, body, authenticated, headers, multipart, timeoutMillis)
            RefreshResult.Network ->
                throw ApiException.networkFailure(IOException("network while refreshing the session"))
        }
    }

    /**
     * There was no bearer to send, so the request was not issued. The Core never
     * judged the session, and an unauthenticated 401 must never be read as a
     * rejection: put the stored session back once and retry with it, and only
     * when it cannot come back ask for a login, leaving the store untouched.
     */
    private suspend fun retryWithoutCredential(
        method: HttpMethod,
        path: String,
        body: Any?,
        authenticated: Boolean,
        headers: Map<String, String>,
        multipart: Boolean = false,
        timeoutMillis: Long? = null,
    ): HttpResponse {
        if (restoreSession()) {
            val retried = send(method, path, body, authenticated, headers, multipart, timeoutMillis)
                ?: return missingCredential()
            // The restored token did reach the server: a 401 now is a verdict.
            if (retried.status == HttpStatusCode.Unauthorized) sessionRevoked()
            return retried
        }
        return missingCredential()
    }

    /**
     * No credential, and none could be restored: the caller gets a code that
     * means "there is no session to send", and the app shows the plain login.
     * Nothing is cleared and no revocation is claimed, because no server ever
     * rejected anything.
     */
    private suspend fun missingCredential(): Nothing {
        try {
            onNeedsLogin()
        } catch (error: kotlinx.coroutines.CancellationException) {
            throw error
        } catch (_: Exception) {
            // Showing the login must not depend on the callback's health.
        }
        throw ApiException("session_missing", 401, "No session to send")
    }

    /**
     * Ends the session in the app, then fails the request. The two are
     * separate: the app must learn the session is gone even if the screen that
     * made the call only knows how to show an error.
     */
    private suspend fun sessionRevoked(): Nothing {
        if (sessionEnded.compareAndSet(false, true)) {
            try {
                onSessionEnded()
            } catch (error: kotlinx.coroutines.CancellationException) {
                throw error
            } catch (_: Exception) {
                // Clearing the session must not depend on the callback's health.
            }
        }
        throw ApiException("unauthorized", 401, "Session revoked")
    }

    /**
     * One attempt. Null means there is no credential to send: an authenticated
     * request with no token in memory is not issued at all, because the Core
     * would answer 401 without ever judging the session.
     */
    private suspend fun send(
        method: HttpMethod,
        path: String,
        body: Any?,
        authenticated: Boolean,
        headers: Map<String, String> = emptyMap(),
        multipart: Boolean = false,
        timeoutMillis: Long? = null,
    ): HttpResponse? {
        // One read: the header must carry exactly the token that was checked.
        val bearer = if (authenticated) token() else null
        if (authenticated && bearer == null) return null
        return try {
            http.request("${baseUrl.trimEnd('/')}$path") {
                this.method = method
                bearer?.let { header(HttpHeaders.Authorization, "Bearer $it") }
                bypassToken()?.let { header("x-vercel-protection-bypass", it) }
                headers.forEach { (name, value) -> header(name, value) }
                timeoutMillis?.let { millis ->
                    timeout {
                        requestTimeoutMillis = millis
                        socketTimeoutMillis = millis
                    }
                }
                if (body != null) {
                    if (body is kotlinx.serialization.json.JsonElement) {
                        // Raw JSON trees (dates payloads with explicit nulls and
                        // nullable fields) travel as already-encoded JSON: the
                        // serialization converter does not resolve JsonElement
                        // serializers at runtime and threw on JsonLiteral.
                        if (!multipart) contentType(ContentType.Application.Json)
                        setBody(
                            io.ktor.http.content.TextContent(
                                json.encodeToString(kotlinx.serialization.json.JsonElement.serializer(), body),
                                ContentType.Application.Json,
                            ),
                        )
                    } else {
                        if (!multipart) contentType(ContentType.Application.Json)
                        setBody(body)
                    }
                }
            }
        } catch (error: IOException) {
            throw ApiException.networkFailure(error)
        }
    }

    /** The bypass token to send, or null when this request must not carry it. */
    private fun bypassToken(): String? = vercelProtectionBypass(baseUrl, protectionBypass)

    /**
     * The path as it may be logged: UUIDs and bearer tokens (invitations
     * `027_inv_`, migrations `027_mig_`, anything long and opaque) become
     * placeholders, so a debug log never carries a credential.
     */
    internal fun redactPath(encodedPath: String): String =
        encodedPath
            .replace(
                Regex("/[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}"),
                "/:id",
            )
            // 24+ characters is the server's own rule; the token prefixes are
            // listed so a shorter code still never reaches the log.
            .replace(Regex("/027_(?:inv|mig|join)_[A-Za-z0-9_-]+"), "/:token")
            .replace(Regex("/[A-Za-z0-9_-]{24,}"), "/:token")

    private suspend fun expectSuccess(response: HttpResponse) {
        if (!response.status.isSuccess()) throw errorOf(response)
    }

    private suspend inline fun <reified T> read(response: HttpResponse): T {
        if (!response.status.isSuccess()) throw errorOf(response)
        return response.body()
    }

    private suspend fun errorOf(response: HttpResponse): ApiException {
        val status = response.status.value
        if (BuildConfig.DEBUG) {
            // Status and a path with ids redacted; never the body (it can carry a token).
            runCatching {
                android.util.Log.w("027api", "HTTP $status ${redactPath(response.call.request.url.encodedPath)}")
            }
        }
        // One read: the body is a stream. Two error shapes exist in the API —
        // the Core envelope (`{"error":{"code":…}}`, ADR 0007) and a bare code
        // some endpoints answer (`{"error":"not_available"}`, the backups
        // credential check). The bare one used to arrive as `http_403`, hiding
        // the real cause from the screen.
        val text = runCatching { response.bodyAsText() }.getOrNull()
        val error = text
            ?.let { runCatching { Json.parseToJsonElement(it) }.getOrNull() }
            ?.let { it as? kotlinx.serialization.json.JsonObject }
            ?.get("error")
        return when (error) {
            is kotlinx.serialization.json.JsonObject -> {
                val code = error["code"]?.let { (it as? kotlinx.serialization.json.JsonPrimitive)?.content }
                val message = error["message"]?.let { (it as? kotlinx.serialization.json.JsonPrimitive)?.content }
                val details = error["details"] as? kotlinx.serialization.json.JsonObject
                val detail = details
                    ?.get("code")
                    ?.let { (it as? kotlinx.serialization.json.JsonPrimitive)?.content }
                val reason = details
                    ?.get("reason")
                    ?.let { (it as? kotlinx.serialization.json.JsonPrimitive)?.content }
                if (code != null) ApiException(code, status, message ?: code, detail, reason = reason, payload = details)
                else ApiException("http_$status", status, "HTTP $status")
            }
            is kotlinx.serialization.json.JsonPrimitive ->
                ApiException(error.content, status, error.content)
            else -> ApiException("http_$status", status, "HTTP $status")
        }
    }

    // --- Papers module ------------------------------------------------------

    /**
     * Visible documents filtered and ordered by the server. Only the fields the
     * list shows travel here; the full number never appears.
     */
    suspend fun paperList(
        categoryKey: String? = null,
        groupKey: String? = null,
        sort: String? = null,
        includeArchived: Boolean = false,
        locale: String? = null,
        q: String? = null,
        limit: Int? = null,
        cursor: String? = null,
    ): DocumentListResponse {
        val query = buildList {
            categoryKey?.let { add("category_key=${it.encodeURLParameter()}") }
            groupKey?.let { add("group_key=${it.encodeURLParameter()}") }
            if (includeArchived) add("include_archived=true")
            q?.takeIf { value -> value.isNotBlank() }?.let { add("q=${it.encodeURLParameter()}") }
            sort?.let { add("sort=${it.encodeURLParameter()}") }
            locale?.let { add("locale=${it.encodeURLParameter()}") }
            limit?.let { add("limit=$it") }
            cursor?.let { add("cursor=${it.encodeURLParameter()}") }
        }.joinToString("&")
        val suffix = if (query.isEmpty()) "" else "?$query"
        return read(request(HttpMethod.Get, "/api/v1/papers$suffix"))
    }

    /** Closed category catalogue with labels translated to [locale]. */
    suspend fun paperCategories(locale: String): DocumentCatalogueResponse =
        read(
            request(
                HttpMethod.Get,
                "/api/v1/papers/categories?locale=${locale.encodeURLParameter()}",
            ),
        )

    /** One document's detail with its expiry projection and event link (null without events). */
    suspend fun paper(documentId: String): DocumentResponse =
        read(request(HttpMethod.Get, "/api/v1/papers/$documentId"))

    suspend fun paperCreate(body: DocumentCreateBody): DocumentResponse =
        read(
            request(
                HttpMethod.Post,
                "/api/v1/papers",
                body,
                headers = idempotency(),
            ),
        )

    suspend fun paperUpdate(documentId: String, body: DocumentUpdateBody): DocumentResponse =
        read(
            request(
                HttpMethod.Patch,
                "/api/v1/papers/$documentId",
                body,
                headers = idempotency(),
            ),
        )

    suspend fun paperDelete(documentId: String) {
        expectSuccess(
            request(
                HttpMethod.Delete,
                "/api/v1/papers/$documentId",
                headers = idempotency(),
            ),
        )
    }

    suspend fun paperRenewal(
        documentId: String,
        action: String,
        expiresOn: String? = null,
        number: String? = null,
    ): DocumentRenewalResponse =
        read(
            request(
                HttpMethod.Post,
                "/api/v1/papers/$documentId/renewal",
                DocumentRenewalBody(action, expiresOn, number),
                headers = idempotency(),
            ),
        )

    suspend fun paperArchive(documentId: String, archived: Boolean): DocumentArchiveResponse =
        read(
            request(
                HttpMethod.Post,
                "/api/v1/papers/$documentId/archive",
                DocumentArchiveBody(archived),
                headers = idempotency(),
            ),
        )

    /** Turns alerts on and links (or regenerates a dismissed) event; requires expiry and events. */
    suspend fun paperEnableAlerts(documentId: String): DocumentResponse =
        read(
            request(
                HttpMethod.Post,
                "/api/v1/papers/$documentId/event",
                emptyBody(),
                headers = idempotency(),
            ),
        )

    /** Turns alerts off and unlinks the event; a failure keeps the link and the switch. */
    suspend fun paperDisableAlerts(documentId: String): DocumentResponse =
        read(
            request(
                HttpMethod.Delete,
                "/api/v1/papers/$documentId/event",
                headers = idempotency(),
            ),
        )

    /** Reveals the full number through its no-store, 60-per-hour route. */
    suspend fun documentNumber(documentId: String): String =
        read<DocumentNumberDto>(
            request(HttpMethod.Get, "/api/v1/papers/$documentId/number"),
        ).number


    // --- Routines module ----------------------------------------------------

    /** The caller's routines (created or shared), including paused unless filtered. */
    suspend fun routines(includePaused: Boolean = true): List<RoutineDto> {
        val suffix = if (includePaused) "" else "?include_paused=false"
        return read<RoutinesResponseDto>(request(HttpMethod.Get, "/api/v1/routines$suffix")).routines
    }

    /** Projected takes of the day (today when [date] is null) with their state. */
    suspend fun routineToday(date: String? = null): RoutineTodayResponseDto {
        val suffix = date?.takeIf { it.isNotBlank() }?.let { "?date=${it.encodeURLParameter()}" }.orEmpty()
        return read(request(HttpMethod.Get, "/api/v1/routines/today$suffix"))
    }

    /** Closed category catalogue with labels translated to [locale]. */
    suspend fun routineCategories(locale: String): RoutineCatalogueResponseDto =
        read(
            request(
                HttpMethod.Get,
                "/api/v1/routines/categories?locale=${locale.encodeURLParameter()}",
            ),
        )

    /** People with access to the module, for the participant selector. */
    suspend fun routineCandidates(query: String = ""): List<RoutineCandidateDto> {
        val suffix = if (query.isBlank()) "" else "?q=${query.encodeURLParameter()}"
        return read<RoutineCandidatesResponseDto>(
            request(HttpMethod.Get, "/api/v1/routines/participant-candidates$suffix"),
        ).candidates
    }

    suspend fun routineDetail(id: String): RoutineDto =
        read<RoutineResponseDto>(request(HttpMethod.Get, "/api/v1/routines/$id")).routine
            ?: throw ApiException("not_found", 404, "missing routine", null)

    suspend fun routineHistory(
        id: String,
        cursor: String? = null,
        limit: Int = 20,
    ): RoutineHistoryResponseDto {
        val query = buildList {
            cursor?.takeIf { it.isNotBlank() }?.let { add("cursor=${it.encodeURLParameter()}") }
            add("limit=$limit")
        }.joinToString("&")
        return read(request(HttpMethod.Get, "/api/v1/routines/$id/history?$query"))
    }

    suspend fun routineOccurrences(id: String, from: String, to: String): List<RoutineOccurrenceDto> =
        read<RoutineOccurrencesResponseDto>(
            request(
                HttpMethod.Get,
                "/api/v1/routines/$id/occurrences?from=${from.encodeURLParameter()}&to=${to.encodeURLParameter()}",
            ),
        ).occurrences

    suspend fun routineCreate(body: kotlinx.serialization.json.JsonObject, idempotencyKey: String? = null): RoutineDto =
        read<RoutineResponseDto>(
            request(
                HttpMethod.Post,
                "/api/v1/routines",
                body,
                headers = idempotency(idempotencyKey),
            ),
        ).routine ?: throw ApiException("internal", 0, "missing routine", null)

    suspend fun routineUpdate(
        id: String,
        body: kotlinx.serialization.json.JsonObject,
        idempotencyKey: String? = null,
    ): RoutineDto =
        read<RoutineResponseDto>(
            request(
                HttpMethod.Patch,
                "/api/v1/routines/$id",
                body,
                headers = idempotency(idempotencyKey),
            ),
        ).routine ?: throw ApiException("internal", 0, "missing routine", null)

    suspend fun routineDelete(id: String, idempotencyKey: String? = null) {
        expectSuccess(
            request(
                HttpMethod.Delete,
                "/api/v1/routines/$id",
                headers = idempotency(idempotencyKey),
            ),
        )
    }

    suspend fun routinePause(id: String, idempotencyKey: String? = null): RoutineDto =
        read<RoutineResponseDto>(
            request(
                HttpMethod.Post,
                "/api/v1/routines/$id/pause",
                emptyBody(),
                headers = idempotency(idempotencyKey),
            ),
        ).routine ?: throw ApiException("internal", 0, "missing routine", null)

    suspend fun routineResume(id: String, idempotencyKey: String? = null): RoutineDto =
        read<RoutineResponseDto>(
            request(
                HttpMethod.Post,
                "/api/v1/routines/$id/resume",
                emptyBody(),
                headers = idempotency(idempotencyKey),
            ),
        ).routine ?: throw ApiException("internal", 0, "missing routine", null)

    suspend fun routineAddParticipant(
        id: String,
        userId: String,
        idempotencyKey: String? = null,
    ): RoutineDto =
        read<RoutineResponseDto>(
            request(
                HttpMethod.Post,
                "/api/v1/routines/$id/participants",
                buildJsonObject { put("user_id", userId) },
                headers = idempotency(idempotencyKey),
            ),
        ).routine ?: throw ApiException("internal", 0, "missing routine", null)

    suspend fun routineRemoveParticipant(
        id: String,
        userId: String,
        idempotencyKey: String? = null,
    ): RoutineDto =
        read<RoutineResponseDto>(
            request(
                HttpMethod.Delete,
                "/api/v1/routines/$id/participants/$userId",
                headers = idempotency(idempotencyKey),
            ),
        ).routine ?: throw ApiException("internal", 0, "missing routine", null)

    suspend fun routineLeave(id: String, idempotencyKey: String? = null) {
        expectSuccess(
            request(
                HttpMethod.Post,
                "/api/v1/routines/$id/leave",
                emptyBody(),
                headers = idempotency(idempotencyKey),
            ),
        )
    }

    suspend fun routinePreferences(
        id: String,
        body: kotlinx.serialization.json.JsonObject,
        idempotencyKey: String? = null,
    ): RoutineDto =
        read<RoutineResponseDto>(
            request(
                HttpMethod.Put,
                "/api/v1/routines/$id/preferences",
                body,
                headers = idempotency(idempotencyKey),
            ),
        ).routine ?: throw ApiException("internal", 0, "missing routine", null)

    suspend fun routineResolve(
        id: String,
        date: String,
        time: String,
        state: String,
        markedAt: String? = null,
        idempotencyKey: String? = null,
    ): RoutineOccurrenceDto {
        val body = buildJsonObject {
            put("date", date)
            put("time", time)
            put("state", state)
            if (markedAt != null) put("marked_at", markedAt)
        }
        return read<RoutineOccurrenceResponseDto>(
            request(
                HttpMethod.Post,
                "/api/v1/routines/$id/occurrences/resolve",
                body,
                headers = idempotency(idempotencyKey),
            ),
        ).occurrence ?: throw ApiException("internal", 0, "missing occurrence", null)
    }

    suspend fun routineCorrect(
        id: String,
        date: String,
        time: String,
        state: String,
        note: String? = null,
        idempotencyKey: String? = null,
    ): RoutineOccurrenceDto {
        val body = buildJsonObject {
            put("date", date)
            put("time", time)
            put("state", state)
            if (note != null) put("note", note)
        }
        return read<RoutineOccurrenceResponseDto>(
            request(
                HttpMethod.Post,
                "/api/v1/routines/$id/occurrences/correct",
                body,
                headers = idempotency(idempotencyKey),
            ),
        ).occurrence ?: throw ApiException("internal", 0, "missing occurrence", null)
    }

    suspend fun routineSnooze(
        id: String,
        date: String,
        time: String,
        idempotencyKey: String? = null,
    ): RoutineSnoozeResponseDto =
        read(
            request(
                HttpMethod.Post,
                "/api/v1/routines/$id/occurrences/snooze",
                occurrenceActionBody(date, time),
                headers = idempotency(idempotencyKey),
            ),
        )

    suspend fun routineDismiss(
        id: String,
        date: String,
        time: String,
        idempotencyKey: String? = null,
    ): RoutineDismissResponseDto =
        read(
            request(
                HttpMethod.Post,
                "/api/v1/routines/$id/occurrences/dismiss",
                occurrenceActionBody(date, time),
                headers = idempotency(idempotencyKey),
            ),
        )

    private fun occurrenceActionBody(date: String, time: String): kotlinx.serialization.json.JsonObject =
        buildJsonObject {
            put("date", date)
            put("time", time)
        }

    private fun idempotency(key: String?): Map<String, String> =
        mapOf("Idempotency-Key" to (key ?: UUID.randomUUID().toString()))

    override fun close() = http.close()
}

/**
 * The Vercel protection bypass for a debug build talking to a protected
 * `*.vercel.app` preview, or null everywhere else: release builds never carry
 * it and a self-hosted instance must not receive it.
 *
 * Shared with [com.rferic.zero27apps.FcmRegistrar], whose raw HTTP call would
 * otherwise be the only one the deployment protection blocks, leaving the app
 * able to log in but never registering a push token.
 */
internal fun vercelProtectionBypass(
    baseUrl: String,
    token: String = BuildConfig.VERCEL_PROTECTION_BYPASS,
): String? {
    if (!BuildConfig.DEBUG || token.isBlank()) return null
    val host = runCatching { java.net.URI(baseUrl).host }.getOrNull().orEmpty()
    return if (host.endsWith(".vercel.app")) token else null
}
