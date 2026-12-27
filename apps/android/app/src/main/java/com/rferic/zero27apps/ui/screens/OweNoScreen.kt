package com.rferic.zero27apps.ui.screens

import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.zIndex
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.foundation.gestures.detectDragGesturesAfterLongPress
import kotlin.math.roundToInt
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.key
import androidx.compose.ui.input.pointer.pointerInput
import com.rferic.zero27apps.ui.components.EmojiPicker
import com.rferic.zero27apps.ui.components.LoadingState
import com.rferic.zero27apps.ui.components.ModuleLogo
import androidx.compose.foundation.layout.width
import com.rferic.zero27apps.ui.components.ActionDockRow
import com.rferic.zero27apps.ui.components.AppFormSheet
import com.rferic.zero27apps.ui.components.AppSheet
import com.rferic.zero27apps.ui.components.BottomActionDock
import com.rferic.zero27apps.ui.components.DialogConfirmButton
import com.rferic.zero27apps.ui.components.DialogDismissButton
import com.rferic.zero27apps.ui.components.DockAction
import com.rferic.zero27apps.ui.components.DockActionButton
import com.rferic.zero27apps.ui.components.DockActionStyle
import com.rferic.zero27apps.ui.components.SelectableText
import com.rferic.zero27apps.ui.components.SheetAction
import com.rferic.zero27apps.ui.components.destructiveDockAction
import com.rferic.zero27apps.ui.components.ghostDockAction
import com.rferic.zero27apps.ui.components.primaryDockAction
import com.rferic.zero27apps.ui.components.secondaryDockAction
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.ArrowBack
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.Edit
import androidx.compose.material.icons.filled.ExitToApp
import androidx.compose.material.icons.filled.MoreVert
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Checkbox
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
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
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.rferic.zero27apps.BuildConfig
import com.rferic.zero27apps.data.ApiClient
import com.rferic.zero27apps.data.ApiException
import com.rferic.zero27apps.data.OweBalanceDto
import com.rferic.zero27apps.data.OweCreateMovementBody
import com.rferic.zero27apps.data.OweGroupDetail
import com.rferic.zero27apps.data.OweCategoryDto
import com.rferic.zero27apps.data.OweGroupDto
import com.rferic.zero27apps.data.OweGroupSummaryDto
import com.rferic.zero27apps.data.OweIdentityDto
import com.rferic.zero27apps.data.OweMemberDto
import com.rferic.zero27apps.data.OweMovementDto
import com.rferic.zero27apps.data.OweParticipantBody
import com.rferic.zero27apps.data.OweSettlementDto
import com.rferic.zero27apps.data.OweTransferDto
import com.rferic.zero27apps.ui.i18n.LocalStrings
import io.github.jan.supabase.realtime.channel
import io.github.jan.supabase.realtime.broadcastFlow
import com.rferic.zero27apps.ui.privacy.LocalPrivacyMasked
import com.rferic.zero27apps.ui.privacy.maskedMoney
import com.rferic.zero27apps.ui.components.LoadingIndicator
import com.rferic.zero27apps.ui.theme.LocalPalette
import java.time.LocalDate
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.launch

/** Cents as an editable amount: "20" or "20,50". */
internal fun plainAmount(amountMinor: Long): String =
    if (amountMinor % 100 == 0L) (amountMinor / 100).toString()
    else String.format(java.util.Locale.ROOT, "%.2f", amountMinor / 100.0).replace('.', ',')

/** A settlement pays the whole amount to one receiver, never split across people. */
internal fun settlementParticipants(receiverId: String, amountMinor: Long): List<OweParticipantBody> =
    listOf(OweParticipantBody(memberId = receiverId, amountMinor = amountMinor))

/**
 * Any active member of an open group edits or deletes any of its movements;
 * the movement's author and the group creator have no special privilege.
 */
internal fun canEditMovement(
    group: OweGroupDto,
    members: List<OweMemberDto>,
    userId: String?,
): Boolean {
    if (userId == null || group.archived || group.role != "active") return false
    return members.any { it.userId == userId && it.state == "active" }
}

/**
 * A new expense is paid by whoever adds it; the same holds for a payment the
 * owner registers. Someone who left the group cannot pay, so the first active
 * member stands in.
 */
internal fun defaultPayer(active: List<OweMemberDto>, myMemberId: String?): String? =
    active.firstOrNull { it.id == myMemberId }?.id ?: active.firstOrNull()?.id

/** A payment goes to someone else: the first active member who is not paying. */
internal fun defaultReceiver(active: List<OweMemberDto>, payer: String?): String? =
    active.firstOrNull { it.id != payer }?.id ?: active.firstOrNull()?.id

/**
 * Remaining net balance between a settlement's payer and receiver after
 * applying it, in minor units. Balances are computed like computeBalances over
 * the group's movements up to and including that settlement (the list arrives
 * newest first, so the ones at or before it run from its position to the end of
 * [history]): what is still pending is bounded by what the payer still owes
 * and what the receiver is still owed, and is 0 once either side is settled.
 */
internal fun settlementRemainingMinor(
    history: List<OweMovementDto>,
    settlement: OweMovementDto,
): Long {
    val index = history.indexOfFirst { it.id == settlement.id }
    if (index < 0) return 0L
    val payer = settlement.paidBy
    val receiver = settlement.shares.firstOrNull()?.memberId ?: return 0L
    var payerBalance = 0L
    var receiverBalance = 0L
    for (i in history.lastIndex downTo index) {
        val movement = history[i]
        if (movement.paidBy == payer) payerBalance += movement.amountMinor
        if (movement.paidBy == receiver) receiverBalance += movement.amountMinor
        for (share in movement.shares) {
            if (share.memberId == payer) payerBalance -= share.amountMinor
            if (share.memberId == receiver) receiverBalance -= share.amountMinor
        }
    }
    return minOf(maxOf(0L, -payerBalance), maxOf(0L, receiverBalance))
}

/**
 * What a selector shows under the name: the account email, so two members
 * called the same are not a coin toss. A fictitious member has none.
 */
internal fun memberSubtitle(member: OweMemberDto): String? = emailLine(member.email)

/** The account lists (invite, link) get the same second line. */
internal fun identitySubtitle(identity: OweIdentityDto): String? = emailLine(identity.email)

private fun emailLine(email: String?): String? = email?.trim()?.takeIf { it.isNotEmpty() }

/** A closed field has one line: name and email joined, when there is an email. */
internal fun memberLabel(member: OweMemberDto): String =
    memberSubtitle(member)?.let { "${member.displayName} · $it" } ?: member.displayName

/** Domain details → a sentence the owner can act on. */
internal fun oweErrorText(
    error: Throwable,
    strings: com.rferic.zero27apps.ui.i18n.Strings,
): String {
    val api = error as? ApiException
    return when (api?.detailsCode ?: api?.code) {
        "member_has_balance" -> strings.errorBalance
        "last_member" -> strings.errorLastMember
        "member_blocked" -> strings.errorBlocked
        "duplicates" -> strings.errorDuplicates
        "unmapped_identity" -> strings.errorUnmapped
        "multi_currency" -> strings.multiCurrency
        "network_error" -> strings.failureNetwork
        else -> strings.actionFailed
    }
}

/** Categories offered when picking one: archived ones leave the list, the history keeps them. */
internal fun selectableCategories(categories: List<OweCategoryDto>): List<OweCategoryDto> =
    categories.filter { !it.archived }

/** Name of the chosen category; an archived one still resolves so an old expense reads right. */
internal fun chosenCategoryName(categories: List<OweCategoryDto>, categoryId: String?): String? =
    categories.firstOrNull { it.id == categoryId }?.name

/**
 * Category to keep after archiving [archivedId]: a fresh choice is dropped (the
 * API refuses archived categories for new movements), while the category an
 * edited movement already had may stay.
 */
internal fun categoryAfterArchive(
    categoryId: String?,
    archivedId: String,
    originalId: String?,
): String? = if (categoryId == archivedId && originalId != archivedId) null else categoryId

/** Search text folded so names compare without caring about case or accents. */
private fun foldCategorySearch(text: String): String =
    java.text.Normalizer.normalize(text.trim(), java.text.Normalizer.Form.NFD)
        .replace(Regex("\\p{Mn}+"), "")
        .lowercase(java.util.Locale.ROOT)

/** Categories whose name contains what the owner typed; a blank query keeps them all. */
internal fun categoriesMatching(
    categories: List<OweCategoryDto>,
    query: String,
): List<OweCategoryDto> {
    val wanted = foldCategorySearch(query)
    if (wanted.isEmpty()) return categories
    return categories.filter { foldCategorySearch(it.name).contains(wanted) }
}

/** Equal split: base cents plus one cent for the first `remainder` members. */
internal fun equalShare(total: Long, chosen: Int, index: Int): Long {
    if (chosen <= 0) return 0
    val base = total / chosen
    return base + if (index < (total % chosen).toInt()) 1 else 0
}

/** The month's two figures: what was spent on expenses and what was paid in settlements. */
internal data class OweMonthTotals(val expensesMinor: Long, val settlementsMinor: Long)

/**
 * Sums the expenses and the settlements dated in [month] (`YYYY-MM`). Movements
 * from other months and unknown kinds do not contribute; both figures are zero
 * when the month has no movements.
 */
internal fun monthTotals(movements: List<OweMovementDto>, month: String): OweMonthTotals {
    var expensesMinor = 0L
    var settlementsMinor = 0L
    for (movement in movements) {
        if (movement.occurredOn.take(7) != month) continue
        when (movement.kind) {
            "expense" -> expensesMinor += movement.amountMinor
            "settlement" -> settlementsMinor += movement.amountMinor
        }
    }
    return OweMonthTotals(expensesMinor, settlementsMinor)
}

/** ISO calendar day, rendered with the profile locale; unknown values pass through. */
internal fun formatDay(raw: String, locale: String): String =
    runCatching { java.time.LocalDate.parse(raw) }
        .map {
            it.format(
                java.time.format.DateTimeFormatter.ofLocalizedDate(java.time.format.FormatStyle.MEDIUM)
                    .withLocale(java.util.Locale.forLanguageTag(locale)),
            )
        }
        .getOrDefault(if (raw.length >= 10) raw.take(10) else raw)

/** Money is integer minor units; the app only formats for display, in the profile locale. */
internal fun formatMinor(amountMinor: Long, currency: String, locale: String): String =
    runCatching {
        java.text.NumberFormat.getCurrencyInstance(java.util.Locale.forLanguageTag(locale)).apply {
            this.currency = java.util.Currency.getInstance(currency)
        }.format(amountMinor / 100.0)
    }.getOrDefault("${amountMinor / 100.0} $currency")

/** "12,34" or "12.34" into cents; null when it is not a positive amount. */
internal fun parseMinor(raw: String): Long? {
    val normalized = raw.trim().replace(',', '.')
    if (!Regex("^\\d+(\\.\\d{1,2})?$").matches(normalized)) return null
    val value = Math.round(normalized.toDouble() * 100)
    return if (value > 0) value else null
}

/** State of the OweNo screens; one instance per visit, kept by Compose. */
private class OweStore(
    private val api: ApiClient,
    val userId: String?,
    private val strings: com.rferic.zero27apps.ui.i18n.Strings,
    private val scope: CoroutineScope,
) {
    var groups by mutableStateOf<List<OweGroupDto>>(emptyList())
    var detail by mutableStateOf<OweGroupDetail?>(null)
    var movements by mutableStateOf<List<OweMovementDto>>(emptyList())
    var balances by mutableStateOf<List<OweBalanceDto>>(emptyList())
    var summary by mutableStateOf<OweGroupSummaryDto?>(null)
    var settlement by mutableStateOf<OweSettlementDto?>(null)
    var loading by mutableStateOf(false)
    var error by mutableStateOf<String?>(null)
    var identities by mutableStateOf<List<OweIdentityDto>>(emptyList())
    var categories by mutableStateOf<List<OweCategoryDto>>(emptyList())
    // The list arrives in slices: the group may hold hundreds of imported rows.
    var movementsHasMore by mutableStateOf(false)
    private var movementsLoadingMore by mutableStateOf(false)

    private fun run(onSuccess: (() -> Unit)? = null, block: suspend () -> Unit) {
        scope.launch {
            loading = true
            error = null
            runCatching { block() }.onFailure { error = oweErrorText(it, strings) }
            loading = false
            if (error == null) onSuccess?.invoke()
        }
    }

    /** A drag moves rows locally; the order is saved once, on release. */
    fun moveGroupLocal(from: Int, to: Int) {
        if (from == to || to !in groups.indices) return
        groups = moved(groups, from, to)
    }

    fun saveGroupOrder() {
        val before = groups
        val order = groups.map { it.id }
        scope.launch {
            runCatching { api.oweReorderGroups(order) }
                .onSuccess { groups = it }
                .onFailure {
                    groups = before
                    error = oweErrorText(it, strings)
                }
        }
    }

    fun loadGroups() = run { groups = api.oweGroups() }

    private suspend fun firstPage(groupId: String): List<OweMovementDto> {
        val page = api.oweMovements(groupId, PAGE_SIZE, 0)
        movementsHasMore = page.size == PAGE_SIZE
        return page
    }

    fun open(groupId: String) = run {
        detail = api.oweGroup(groupId)
        movements = firstPage(groupId)
        summary = api.oweSummary(groupId)
        balances = api.oweBalances(groupId)
        settlement = runCatching { api.oweSettlement(groupId) }.getOrNull()
        categories = runCatching { api.oweCategories(groupId) }.getOrDefault(emptyList())
    }

    /** The creator renames the group: the header and the list change at once. */
    fun renameGroup(name: String) = run {
        val current = detail ?: return@run
        val renamed = api.oweRenameGroup(current.group.id, name.trim())
        detail = current.copy(group = renamed)
        groups = groups.map { if (it.id == renamed.id) renamed else it }
    }

    /** Re-reads the open group without dropping the screen (realtime, resume). */
    fun refresh() {
        val id = detail?.group?.id ?: return
        run {
            detail = api.oweGroup(id)
            movements = firstPage(id)
            summary = api.oweSummary(id)
            balances = api.oweBalances(id)
            settlement = runCatching { api.oweSettlement(id) }.getOrNull()
        }
    }

    /** Next slice, appended: the loader never replaces what is already read. */
    fun loadMoreMovements() {
        val id = detail?.group?.id ?: return
        if (movementsLoadingMore || !movementsHasMore) return
        movementsLoadingMore = true
        scope.launch {
            runCatching { api.oweMovements(id, PAGE_SIZE, movements.size) }
                .onSuccess { next ->
                    movements = movements + next.filter { fresh ->
                        movements.none { it.id == fresh.id }
                    }
                    movementsHasMore = next.size == PAGE_SIZE
                }
            movementsLoadingMore = false
        }
    }

    fun close() {
        detail = null
        movements = emptyList()
        summary = null
        balances = emptyList()
        settlement = null
        movementsHasMore = false
    }

    private companion object {
        const val PAGE_SIZE = 50
    }

    fun createGroup(name: String, currency: String, locale: String) = run {
        api.oweCreateGroup(name, currency, locale)
        groups = api.oweGroups()
    }

    fun addExpense(
        groupId: String,
        description: String,
        amountMinor: Long,
        payer: String,
        participants: List<OweParticipantBody>,
        occurredOn: String,
        categoryId: String?,
        onSuccess: () -> Unit,
    ) = run(onSuccess) {
        api.oweCreateMovement(
            groupId,
            OweCreateMovementBody(
                kind = "expense",
                description = description,
                amountMinor = amountMinor,
                occurredOn = occurredOn,
                paidBy = payer,
                categoryId = categoryId,
                participants = participants,
            ),
        )
        open(groupId)
    }

    fun createCategory(groupId: String, name: String) = run {
        api.oweCreateCategory(groupId, name)
        categories = api.oweCategories(groupId)
    }

    fun updateCategory(groupId: String, categoryId: String, name: String?, archived: Boolean?) = run {
        api.oweUpdateCategory(groupId, categoryId, name, archived)
        categories = api.oweCategories(groupId)
    }

    fun loadIdentities(groupId: String) = run {
        identities = runCatching { api.oweIdentities(groupId) }.getOrDefault(emptyList())
    }

    fun accept(groupId: String) = run {
        api.oweAcceptInvitation(groupId)
        groups = api.oweGroups()
        open(groupId)
    }

    fun decline(groupId: String) = run {
        api.oweDeclineInvitation(groupId)
        groups = api.oweGroups()
    }

    fun invite(groupId: String, name: String, inviteeId: String?) = run {
        api.oweAddMember(groupId, com.rferic.zero27apps.data.OweAddMemberBody(name, inviteeId))
        open(groupId)
    }

    fun removeMember(groupId: String, memberId: String, mode: String? = null) = run {
        api.oweRemoveMember(groupId, memberId, mode)
        open(groupId)
    }

    fun blockMember(groupId: String, memberId: String, mode: String? = null) = run {
        api.oweBlockMember(groupId, memberId, mode)
        open(groupId)
    }

    fun linkMember(groupId: String, memberId: String, userId: String) = run {
        api.oweLinkMember(groupId, memberId, userId)
        open(groupId)
    }

    fun unblockMember(groupId: String, memberId: String) = run {
        api.oweUnblockMember(groupId, memberId)
        open(groupId)
    }

    /** Registers the plan's transfers one by one, then reloads the group. */
    fun updateMovement(
        groupId: String,
        movementId: String,
        description: String,
        amountMinor: Long,
        payer: String,
        participants: List<OweParticipantBody>,
        occurredOn: String,
        categoryId: String?,
        kind: String,
        onSuccess: () -> Unit,
    ) = run(onSuccess) {
        api.oweUpdateMovement(
            groupId,
            movementId,
            OweCreateMovementBody(
                kind = kind,
                description = description,
                amountMinor = amountMinor,
                occurredOn = occurredOn,
                paidBy = payer,
                categoryId = categoryId,
                participants = participants,
            ),
        )
        open(groupId)
    }

    fun deleteMovement(groupId: String, movementId: String, onSuccess: () -> Unit) = run(onSuccess) {
        api.oweDeleteMovement(groupId, movementId)
        open(groupId)
    }

    fun settleAll(
        groupId: String,
        transfers: List<OweTransferDto>,
        description: String,
        occurredOn: String,
        onSuccess: () -> Unit,
    ) = run(onSuccess) {
        for (transfer in transfers) {
            api.oweCreateMovement(
                groupId,
                OweCreateMovementBody(
                    kind = "settlement",
                    description = description,
                    amountMinor = transfer.amountMinor,
                    occurredOn = occurredOn,
                    paidBy = transfer.from,
                    participants = settlementParticipants(transfer.to, transfer.amountMinor),
                ),
            )
        }
        open(groupId)
    }

    fun leaveGroup(groupId: String) = run {
        api.oweLeaveGroup(groupId)
        close()
        groups = api.oweGroups()
    }

    fun settleUp(
        groupId: String,
        from: String,
        to: String,
        amountMinor: Long,
        description: String,
        occurredOn: String,
        onSuccess: () -> Unit,
    ) = run(onSuccess) {
        api.oweCreateMovement(
            groupId,
            OweCreateMovementBody(
                kind = "settlement",
                description = description,
                amountMinor = amountMinor,
                occurredOn = occurredOn,
                paidBy = from,
                participants = settlementParticipants(to, amountMinor),
            ),
        )
        open(groupId)
    }
}

/**
 * OweNo in the app: groups, one group with balances and movements, a new
 * expense, and the settlement plan. The money rules live in the module's
 * service; these screens only call its API.
 */
@Composable
fun OweNoScreen(
    api: ApiClient,
    userId: String?,
    locale: String,
    moduleName: String = "OweNo",
    moduleIconUrl: String? = null,
    moduleIconHeaders: Map<String, String> = emptyMap(),
    onBack: () -> Unit,
    startAction: String? = null,
    onStartConsumed: () -> Unit = {},
    realtime: io.github.jan.supabase.SupabaseClient? = null,
    initialGroupId: String? = null,
    onInitialGroupConsumed: () -> Unit = {},
) {
    val palette = LocalPalette.current
    val strings = LocalStrings.current
    val scope = rememberCoroutineScope()
    val store = remember(api, userId) { OweStore(api, userId, strings, scope) }
    // The group list's «Ordenar» mode: arrows instead of opening a group.
    var oweOrdering by remember { mutableStateOf(false) }
    var showNewGroup by remember { mutableStateOf(false) }
    var showRename by remember { mutableStateOf(false) }
    var showExpense by remember { mutableStateOf(false) }
    var showSettlement by remember { mutableStateOf(false) }
    var showInvite by remember { mutableStateOf(false) }
    var showImport by remember { mutableStateOf(false) }
    var showPayment by remember { mutableStateOf(false) }
    var showSettings by remember { mutableStateOf(false) }
    var showMenu by remember { mutableStateOf(false) }
    var showInvitations by remember { mutableStateOf(false) }
    var pendingAction by remember { mutableStateOf<Pair<String, () -> Unit>?>(null) }
    var tab by remember { mutableStateOf(0) }
    var showAddPerson by remember { mutableStateOf(false) }
    var settleWithMember by remember { mutableStateOf<OweMemberDto?>(null) }
    var showSettleAll by remember { mutableStateOf(false) }
    var editingMovement by remember { mutableStateOf<OweMovementDto?>(null) }
    var pendingDeleteMovement by remember { mutableStateOf<OweMovementDto?>(null) }
    var pickGroupForExpense by remember { mutableStateOf(startAction == "expense") }
    var inviteMode by remember { mutableStateOf("account") }
    var confirmLeaveGroup by remember { mutableStateOf(false) }

    LaunchedEffect(api) { store.loadGroups() }
    LaunchedEffect(initialGroupId) {
        val id = initialGroupId ?: return@LaunchedEffect
        store.open(id)
        onInitialGroupConsumed()
    }

    val groupId = store.detail?.group?.id
    LaunchedEffect(realtime, groupId) {
        val client = realtime ?: return@LaunchedEffect
        if (groupId == null) return@LaunchedEffect
        val channel = client.channel("owe-no-group-$groupId") { isPrivate = true }
        try {
            channel.subscribe()
            channel
                .broadcastFlow<kotlinx.serialization.json.JsonObject>("*")
                .collect {
                    if (BuildConfig.DEBUG) android.util.Log.d("027rt", "event on group $groupId")
                    store.refresh()
                }
        } catch (_: Exception) {
            // Offline or a rejected channel: the screen keeps working on demand.
        } finally {
            runCatching { channel.unsubscribe() }
        }
    }

    // Coming back from the background resyncs even if a broadcast was missed.
    androidx.lifecycle.compose.LifecycleEventEffect(androidx.lifecycle.Lifecycle.Event.ON_RESUME) {
        if (store.detail != null) store.refresh()
    }
    LaunchedEffect(startAction) {
        if (startAction == "expense") pickGroupForExpense = true
    }

    androidx.activity.compose.BackHandler {
        when {
            showImport -> showImport = false
            showSettings -> showSettings = false
            showInvitations -> showInvitations = false
            store.detail != null -> store.close()
            else -> onBack()
        }
    }

    val importing = store.detail
    if (showImport && importing != null) {
        OweImportScreen(
            api = api,
            groupId = importing.group.id,
            onClose = {
                showImport = false
                store.open(importing.group.id)
            },
        )
        return
    }

    Column(Modifier.fillMaxSize()) {
    Column(
        modifier = Modifier.weight(1f).fillMaxWidth().verticalScroll(rememberScrollState()).padding(20.dp).padding(bottom = 12.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            IconButton(
                onClick = { if (store.detail == null) onBack() else store.close() },
            ) {
                Icon(Icons.Filled.ArrowBack, contentDescription = strings.back, tint = palette.foreground)
            }
            ModuleLogo(moduleIconUrl, moduleIconHeaders, 28.dp, moduleName)
            Spacer(Modifier.width(8.dp))
            Column(Modifier.weight(1f)) {
                SelectableText(
                    store.detail?.group?.name ?: moduleName,
                    fontSize = 20.sp,
                    fontWeight = FontWeight.Bold,
                )
                store.detail?.let { open ->
                    val people = open.members.count { it.state == "active" }
                    val pending = open.members.count { it.state == "invited" && !it.blocked }
                    val base = (if (people == 1) strings.peopleCountOne else strings.peopleCount)
                        .replace("{count}", people.toString())
                        .replace("{currency}", open.group.currency)
                    val extra = when {
                        pending == 0 -> ""
                        pending == 1 -> " · ${strings.pendingInvite}"
                        else -> " · ${strings.pendingCount.replace("{count}", pending.toString())}"
                    }
                    SelectableText(base + extra, fontSize = 12.sp, color = palette.mutedForeground)
                }
            }
            if (store.detail?.group?.createdBy != null && store.detail?.group?.createdBy == store.userId) {
                IconButton(onClick = { showRename = true }) {
                    Icon(Icons.Filled.Edit, contentDescription = strings.edit, tint = palette.foreground)
                }
            }
            com.rferic.zero27apps.ui.components.PrivacyEye()
            androidx.compose.foundation.layout.Box {
                IconButton(onClick = { showMenu = true }) {
                    Icon(Icons.Filled.MoreVert, contentDescription = strings.menu, tint = palette.foreground)
                }
                DropdownMenu(expanded = showMenu, onDismissRequest = { showMenu = false }) {
                DropdownMenuItem(
                    text = { Text(strings.groups) },
                    onClick = {
                        showMenu = false
                        showInvitations = false
                        store.close()
                    },
                )
                DropdownMenuItem(
                    text = { Text(strings.invitations) },
                    onClick = {
                        showMenu = false
                        showInvitations = true
                        store.close()
                    },
                )
                if (store.detail?.group?.createdBy == store.userId) {
                    DropdownMenuItem(
                        text = { Text(strings.importTitle) },
                        onClick = {
                            showMenu = false
                            showImport = true
                        },
                    )
                }
                }
            }
        }

        store.error?.let {
            SelectableText(
                if (it.contains("network", ignoreCase = true)) strings.failureNetwork else strings.actionFailed,
                color = palette.destructive,
                fontSize = 12.sp,
            )
        }

        if (store.detail == null) {
            if (showInvitations) {
                Invitations(store, strings, onAccept = { store.accept(it) })
            } else {
                Groups(
                    store,
                    locale,
                    onAccept = { store.accept(it) },
                )
            }
        } else {
            val detail = store.detail!!
            val myMemberId = detail.members.firstOrNull { it.userId == store.userId }?.id
            val myBalance = store.balances.firstOrNull { it.memberId == myMemberId }?.amountMinor ?: 0L
            BalanceStrip(myBalance, detail.group.currency, locale) { tab = 1 }
            GroupTabs(tab) { tab = it }
            when (tab) {
                0 -> ActivityTab(
                    store = store,
                    detail = detail,
                    locale = locale,
                    onEdit = { editingMovement = it },
                )
                1 -> BalancesTab(
                    store = store,
                    detail = detail,
                    locale = locale,
                    onSettleWith = { settleWithMember = it },
                )
                2 -> MembersTab(
                    store = store,
                    detail = detail,
                    locale = locale,
                    onSettle = { showSettlement = true },
                    onSettleWith = { settleWithMember = it },
                )
                else -> OweSummaryScreen(
                    summary = store.summary,
                    balances = store.balances,
                    settlementCount = store.settlement?.transfers?.size ?: 0,
                    currency = detail.group.currency,
                    locale = locale,
                    embedded = true,
                )
            }
        }
    }
        val opened = store.detail
        val isCreator = opened?.group?.createdBy != null && opened.group.createdBy == store.userId
        val hasMine = opened != null && opened.members.any { it.userId != null && it.userId == store.userId }
        val activeCount = opened?.members?.count { it.state == "active" } ?: 0
        when {
            opened == null && !showInvitations -> BottomActionDock(
                navigationBarsPadding = false,
                actions = listOf(
                    primaryDockAction(
                        label = strings.newGroup,
                        onClick = { showNewGroup = true },
                        icon = Icons.Filled.Add,
                    ),
                ),
            )
            opened != null && tab == 0 -> BottomActionDock(
                navigationBarsPadding = false,
                actions = buildList {
                    if (activeCount <= 1) {
                        add(
                            secondaryDockAction(
                                label = strings.addPerson,
                                onClick = {
                                    store.loadIdentities(opened.group.id)
                                    showAddPerson = true
                                },
                            ),
                        )
                    }
                    add(
                        primaryDockAction(
                            label = strings.addExpense,
                            onClick = {
                                editingMovement = null
                                showExpense = true
                            },
                            icon = Icons.Filled.Add,
                        ),
                    )
                },
            )
            opened != null && tab == 1 -> BottomActionDock(
                navigationBarsPadding = false,
                actions = buildList {
                    add(
                        secondaryDockAction(
                            label = strings.registerPayment,
                            onClick = { showPayment = true },
                        ),
                    )
                    if (isCreator && store.settlement?.transfers?.isNotEmpty() == true) {
                        add(
                            secondaryDockAction(
                                label = strings.settleAll,
                                onClick = { showSettleAll = true },
                            ),
                        )
                    }
                    add(
                        primaryDockAction(
                            label = strings.viewPlan,
                            onClick = { showSettlement = true },
                        ),
                    )
                },
            )
            opened != null && tab == 2 && (isCreator || hasMine) -> BottomActionDock(
                navigationBarsPadding = false,
                leading = if (hasMine) {
                    listOf(
                        destructiveDockAction(
                            label = strings.leaveGroup,
                            onClick = { confirmLeaveGroup = true },
                            icon = Icons.Filled.ExitToApp,
                        ),
                    )
                } else {
                    emptyList()
                },
                actions = if (isCreator) {
                    listOf(
                        primaryDockAction(
                            label = strings.addPerson,
                            onClick = {
                                store.loadIdentities(opened.group.id)
                                showAddPerson = true
                            },
                            icon = Icons.Filled.Add,
                        ),
                    )
                } else {
                    emptyList()
                },
            )
        }
    }

    if (confirmLeaveGroup) {
        val leaveId = store.detail?.group?.id
        AppSheet(
            onDismissRequest = { confirmLeaveGroup = false },
            title = strings.leaveGroup,
            subtitle = strings.confirmQuestion,
            primaryLabel = strings.leaveGroup,
            destructive = true,
            onPrimary = {
                confirmLeaveGroup = false
                leaveId?.let { store.leaveGroup(it) }
            },
            secondaryLabel = strings.cancel,
            onSecondary = { confirmLeaveGroup = false },
        )
    }

    if (pickGroupForExpense) {
        AppSheet(
            onDismissRequest = {
                pickGroupForExpense = false
                onStartConsumed()
            },
            title = strings.addExpense,
            subtitle = strings.groups,
            secondaryLabel = strings.cancel,
            onSecondary = {
                pickGroupForExpense = false
                onStartConsumed()
            },
            content = {
                if (store.groups.isEmpty()) {
                    SelectableText(strings.noGroups, fontSize = 12.sp, color = palette.mutedForeground)
                }
                store.groups.filter { it.role == "active" }.forEach { group ->
                    SheetAction(label = group.name) {
                        pickGroupForExpense = false
                        onStartConsumed()
                        store.open(group.id)
                        showExpense = true
                    }
                }
            },
        )
    }

    if (showRename) {
        store.detail?.let { open ->
            RenameGroupDialog(
                initial = open.group.name,
                onDismiss = { showRename = false },
                onSave = { name ->
                    showRename = false
                    store.renameGroup(name)
                },
            )
        }
    }

    if (showNewGroup) {
        NewGroupDialog(
            onDismiss = { showNewGroup = false },
            onCreate = { name, currency ->
                showNewGroup = false
                store.createGroup(name, currency, locale)
            },
        )
    }

    val current = store.detail
    // A settlement has its own form: the expense one would be rejected.
    if (editingMovement != null && editingMovement?.kind != "settlement") showExpense = true
    if (showExpense && current != null) {
        ExpenseDialog(
            members = current.members,
            myMemberId = current.members.firstOrNull { it.userId == store.userId }?.id,
            categories = store.categories,
            currency = current.group.currency,
            locale = locale,
            saving = store.loading,
            error = store.error,
            editing = editingMovement,
            canDelete = editingMovement != null &&
                canEditMovement(current.group, current.members, store.userId),
            onDelete = {
                pendingDeleteMovement = editingMovement
                showExpense = false
                editingMovement = null
            },
            onDismiss = {
                showExpense = false
                editingMovement = null
            },
            onCreateCategory = { name -> store.createCategory(current.group.id, name) },
            onUpdateCategory = { id, name, archived ->
                store.updateCategory(current.group.id, id, name, archived)
            },
            onSave = { description, amountMinor, payer, participants, occurredOn, categoryId ->
                val edit = editingMovement
                if (edit != null) {
                    store.updateMovement(
                        current.group.id,
                        edit.id,
                        description,
                        amountMinor,
                        payer,
                        participants,
                        occurredOn,
                        categoryId,
                        edit.kind,
                    ) {
                        showExpense = false
                        editingMovement = null
                    }
                } else {
                    store.addExpense(
                        current.group.id,
                        description,
                        amountMinor,
                        payer,
                        participants,
                        occurredOn,
                        categoryId,
                        onSuccess = { showExpense = false },
                    )
                }
            },
        )
    }

    val settlementEdit = editingMovement?.takeIf { it.kind == "settlement" }
    if ((showPayment || settlementEdit != null) && current != null) {
        ManualPaymentDialog(
            members = current.members,
            myMemberId = current.members.firstOrNull { it.userId == store.userId }?.id,
            currency = current.group.currency,
            saving = store.loading,
            error = store.error,
            editing = settlementEdit,
            canDelete = settlementEdit != null &&
                canEditMovement(current.group, current.members, store.userId),
            onDelete = {
                pendingDeleteMovement = settlementEdit
                editingMovement = null
            },
            onDismiss = {
                showPayment = false
                editingMovement = null
            },
            onSave = { from, to, amount, day ->
                if (settlementEdit != null) {
                    store.updateMovement(
                        current.group.id,
                        settlementEdit.id,
                        settlementEdit.description,
                        amount,
                        from,
                        settlementParticipants(to, amount),
                        day,
                        null,
                        "settlement",
                    ) { editingMovement = null }
                } else {
                    store.settleUp(
                        current.group.id,
                        from,
                        to,
                        amount,
                        strings.settle,
                        day,
                        onSuccess = { showPayment = false },
                    )
                }
            },
        )
    }

    if (showAddPerson) {
        AddPersonDialog(
            onDismiss = { showAddPerson = false },
            onPick = { mode ->
                showAddPerson = false
                inviteMode = mode
                showInvite = true
            },
        )
    }

    if (showInvite && current != null) {
        InviteDialog(
            mode = inviteMode,
            identities = store.identities,
            onDismiss = { showInvite = false },
            onInvite = { name, inviteeId ->
                showInvite = false
                store.invite(current.group.id, name, inviteeId)
            },
        )
    }

    pendingAction?.let { (label, action) ->
        AppFormSheet(
            onDismissRequest = { pendingAction = null },
            title = { SelectableText(label) },
            text = { SelectableText(strings.confirmQuestion) },
            confirmButton = {
                DialogConfirmButton(
                    label = label,
                    onClick = {
                        pendingAction = null
                        action()
                    },
                )
            },
            dismissButton = {
                DialogDismissButton(strings.cancel, onClick = { pendingAction = null })
            },
        )
    }

    pendingDeleteMovement?.let { movement ->
        AppSheet(
            onDismissRequest = { pendingDeleteMovement = null },
            title = strings.deleteMovement,
            subtitle = movement.description,
            primaryLabel = strings.deleteMovement,
            destructive = true,
            onPrimary = {
                pendingDeleteMovement = null
                current?.let { store.deleteMovement(it.group.id, movement.id) {} }
            },
            secondaryLabel = strings.cancel,
            onSecondary = { pendingDeleteMovement = null },
        )
    }

    val settleTarget = settleWithMember
    if (settleTarget != null && current != null) {
        val mine = current.members.firstOrNull { it.userId == store.userId }
        val myBalance = store.balances.firstOrNull { it.memberId == mine?.id }?.amountMinor ?: 0L
        val theirBalance = store.balances.firstOrNull { it.memberId == settleTarget.id }?.amountMinor ?: 0L
        val amount = kotlin.math.min(kotlin.math.abs(myBalance), kotlin.math.abs(theirBalance))
        val masked = LocalPrivacyMasked.current
        val iOwe = myBalance < 0 && theirBalance > 0
        AppSheet(
            onDismissRequest = { settleWithMember = null },
            title = strings.settleWith.replace("{name}", settleTarget.displayName),
            subtitle = if (amount == 0L) {
                strings.noMovements
            } else {
                strings.settleConfirm
                    .replace("{amount}", maskedMoney(masked, amount, current.group.currency, locale))
                    .replace("{from}", if (iOwe) (mine?.displayName ?: "") else settleTarget.displayName)
                    .replace("{to}", if (iOwe) settleTarget.displayName else (mine?.displayName ?: ""))
            },
            primaryLabel = if (amount > 0L) strings.confirm else null,
            onPrimary = if (amount > 0L) {
                {
                    val from = if (iOwe) mine?.id else settleTarget.id
                    val to = if (iOwe) settleTarget.id else mine?.id
                    if (from != null && to != null) {
                        store.settleUp(
                            current.group.id,
                            from,
                            to,
                            amount,
                            strings.settle,
                            LocalDate.now().toString(),
                        ) { settleWithMember = null }
                    }
                }
            } else {
                null
            },
            secondaryLabel = strings.cancel,
            onSecondary = { settleWithMember = null },
        )
    }

    if (showSettleAll && current != null) {
        val transfers = store.settlement?.transfers.orEmpty()
        val total = transfers.sumOf { it.amountMinor }
        val masked = LocalPrivacyMasked.current
        AppSheet(
            onDismissRequest = { showSettleAll = false },
            title = strings.settleAll,
            subtitle = strings.settleAllBody
                .replace("{count}", transfers.size.toString())
                .replace("{amount}", maskedMoney(masked, total, current.group.currency, locale)),
            primaryLabel = strings.settle,
            primaryEnabled = transfers.isNotEmpty(),
            onPrimary = {
                store.settleAll(
                    current.group.id,
                    transfers,
                    strings.settle,
                    LocalDate.now().toString(),
                ) { showSettleAll = false }
            },
            secondaryLabel = strings.cancel,
            onSecondary = { showSettleAll = false },
        )
    }

    if (showSettlement && current != null && store.settlement != null) {
        SettlementDialog(
            members = current.members,
            myMemberId = current.members.firstOrNull { it.userId == store.userId }?.id,
            settlement = store.settlement!!,
            currency = current.group.currency,
            locale = locale,
            saving = store.loading,
            onDismiss = { showSettlement = false },
            onPay = { from, to, amount ->
                store.settleUp(
                    current.group.id,
                    from,
                    to,
                    amount,
                    strings.settle,
                    LocalDate.now().toString(),
                    onSuccess = { showSettlement = false },
                )
            },
        )
    }
}

@Composable
private fun Groups(
    store: OweStore,
    locale: String,
    onAccept: (String) -> Unit,
) {
    val palette = LocalPalette.current
    val strings = LocalStrings.current
    // Holding a row and pulling it reorders the caller's own list. The card
    // follows the finger (translated, lifted, above the rest); the list swaps
    // under it and the offset is corrected so it never jumps. Saved on release.
    var dragging by remember { mutableStateOf<String?>(null) }
    var dragOffset by remember { mutableFloatStateOf(0f) }
    val heights = remember { mutableStateMapOf<String, Float>() }
    val rowHeightPx = with(LocalDensity.current) { 84.dp.toPx() }
    val haptics = LocalHapticFeedback.current
    if (store.groups.isEmpty()) {
        if (store.error == null) {
            LoadingState(loading = store.loading, empty = strings.noGroups)
        } else {
            TextButton(onClick = { store.loadGroups() }) { Text(strings.tryAgain) }
        }
    }
    store.groups.forEach { group ->
        val invited = group.role == "invited"
        key(group.id) {
            val lifted = dragging == group.id
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .zIndex(if (lifted) 1f else 0f)
                    .graphicsLayer {
                        translationY = if (lifted) dragOffset else 0f
                        scaleX = if (lifted) 1.03f else 1f
                        scaleY = if (lifted) 1.03f else 1f
                        shadowElevation = if (lifted) 16.dp.toPx() else 0f
                        shape = RoundedCornerShape(16.dp)
                    }
                    .onGloballyPositioned { heights[group.id] = it.size.height.toFloat() }
                    .background(palette.surface, RoundedCornerShape(16.dp))
                    .border(1.dp, palette.border, RoundedCornerShape(16.dp))
                    .clickable(enabled = !invited) { store.open(group.id) }
                    .heightIn(min = 84.dp)
                    .pointerInput(group.id) {
                        detectDragGesturesAfterLongPress(
                            onDragStart = {
                                dragging = group.id
                                dragOffset = 0f
                                haptics.performHapticFeedback(HapticFeedbackType.LongPress)
                            },
                            onDrag = { change, amount ->
                                change.consume()
                                dragOffset += amount.y
                                val from = store.groups.indexOfFirst { it.id == group.id }
                                if (from < 0) return@detectDragGesturesAfterLongPress
                                val own = heights[group.id] ?: rowHeightPx
                                val steps = (dragOffset / own).toInt()
                                if (steps != 0) {
                                    val to = (from + steps).coerceIn(0, store.groups.lastIndex)
                                    if (to != from) {
                                        // How many pixels the card actually travelled over
                                        // the rows it crossed, to keep it under the finger.
                                        var travelled = 0f
                                        if (to > from) {
                                            for (index in from + 1..to) {
                                                travelled += heights[store.groups[index].id] ?: rowHeightPx
                                            }
                                        } else {
                                            for (index in to until from) {
                                                travelled -= heights[store.groups[index].id] ?: rowHeightPx
                                            }
                                        }
                                        store.moveGroupLocal(from, to)
                                        dragOffset -= travelled
                                    }
                                }
                            },
                            onDragEnd = {
                                dragging = null
                                dragOffset = 0f
                                store.saveGroupOrder()
                            },
                            onDragCancel = {
                                dragging = null
                                dragOffset = 0f
                            },
                        )
                    }
                    .padding(16.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Box(
                    modifier = Modifier.size(36.dp).background(palette.successSubtle, RoundedCornerShape(10.dp)),
                    contentAlignment = Alignment.Center,
                ) {
                    Text(group.name.take(1).uppercase(), color = palette.accent, fontWeight = FontWeight.Bold)
                }
                Spacer(Modifier.size(12.dp))
                Column(Modifier.weight(1f)) {
                    Text(group.name, fontWeight = FontWeight.SemiBold)
                    Text(
                        if (invited) {
                            strings.invitations
                        } else {
                            (if (group.members == 1) strings.peopleCountOne else strings.peopleCount)
                                .replace("{count}", group.members.toString())
                                .replace("{currency}", group.currency)
                        },
                        fontSize = 12.sp,
                        color = if (invited) palette.accent else palette.mutedForeground,
                    )
                    if (!invited) {
                        // The same sentence the group's strip uses: owed to me,
                        // owed by me, or nobody owes anything.
                        val money = formatMinor(kotlin.math.abs(group.balanceMinor), group.currency, locale)
                        Text(
                            when {
                                group.balanceMinor > 0 -> strings.owedToYou.replace("{amount}", money)
                                group.balanceMinor < 0 -> strings.youOwe.replace("{amount}", money)
                                else -> strings.youSettled
                            },
                            fontSize = 11.sp,
                            fontWeight = if (group.balanceMinor != 0L) FontWeight.SemiBold else FontWeight.Normal,
                            color = when {
                                group.balanceMinor < 0 -> palette.destructive
                                group.balanceMinor > 0 -> palette.accent
                                else -> palette.mutedForeground
                            },
                        )
                    }
                }
                if (invited) {
                    TextButton(onClick = { onAccept(group.id) }) { Text(strings.accept) }
                    TextButton(onClick = { store.decline(group.id) }) {
                        Text(strings.decline, fontSize = 11.sp)
                    }
                }
            }
        }
    }
}

/** Members of a group; the creator invites, removes and blocks (D3.6). */
@Composable
private fun Invitations(
    store: OweStore,
    strings: com.rferic.zero27apps.ui.i18n.Strings,
    onAccept: (String) -> Unit,
) {
    val palette = LocalPalette.current
    val invited = store.groups.filter { it.role == "invited" }
    SelectableText(strings.invitations, fontSize = 22.sp, fontWeight = FontWeight.Bold)
    if (invited.isEmpty()) {
        if (store.error == null) {
            SelectableText(strings.noInvitations, fontSize = 13.sp, color = palette.mutedForeground)
        } else {
            TextButton(onClick = { store.loadGroups() }) { Text(strings.tryAgain) }
        }
    }
    for (group in invited) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .background(palette.surface, RoundedCornerShape(16.dp))
                .border(1.dp, palette.border, RoundedCornerShape(16.dp))
                .padding(16.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            SelectableText(group.name, modifier = Modifier.weight(1f), fontWeight = FontWeight.SemiBold)
            TextButton(onClick = { onAccept(group.id) }) { Text(strings.accept) }
            TextButton(onClick = { store.decline(group.id) }) {
                Text(strings.decline, fontSize = 11.sp)
            }
        }
    }
}

@Composable
private fun BalanceStrip(amountMinor: Long, currency: String, locale: String, onOpen: () -> Unit) {
    val palette = LocalPalette.current
    val strings = LocalStrings.current
    val masked = LocalPrivacyMasked.current
    fun money(value: Long) = maskedMoney(masked, value, currency, locale)
    val text = when {
        amountMinor < 0 -> strings.youOwe.replace("{amount}", money(-amountMinor))
        amountMinor > 0 -> strings.owedToYou.replace("{amount}", money(amountMinor))
        else -> strings.youSettled
    }
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .background(palette.surface, RoundedCornerShape(16.dp))
            .border(1.dp, palette.border, RoundedCornerShape(16.dp))
            .clickable(onClick = onOpen)
            .padding(horizontal = 16.dp, vertical = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(
            text,
            fontSize = 13.sp,
            fontWeight = FontWeight.SemiBold,
            color = if (amountMinor < 0) palette.destructive else palette.accent,
            modifier = Modifier.weight(1f),
        )
        Text("›", fontSize = 18.sp, color = palette.mutedForeground)
    }
}

/** The three faces of a group: what happened, who owes what, and who is in. */
@Composable
private fun GroupTabs(selected: Int, onSelect: (Int) -> Unit) {
    val palette = LocalPalette.current
    val strings = LocalStrings.current
    val labels = listOf(strings.tabActivity, strings.tabBalances, strings.tabMembers, strings.summary)
    // Intrinsic widths inside a scrollable row: at 200 % text size the labels
    // never break mid-word, the row simply scrolls.
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .background(palette.surface, RoundedCornerShape(14.dp))
            .border(1.dp, palette.border, RoundedCornerShape(14.dp))
            .horizontalScroll(rememberScrollState())
            .padding(4.dp),
        horizontalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        labels.forEachIndexed { index, label ->
            val on = index == selected
            Box(
                modifier = Modifier
                    .background(
                        if (on) palette.accent.copy(alpha = 0.14f) else androidx.compose.ui.graphics.Color.Transparent,
                        RoundedCornerShape(10.dp),
                    )
                    .selectable(selected = on, role = androidx.compose.ui.semantics.Role.Tab) { onSelect(index) }
                    .then(
                        if (on) {
                            Modifier.border(1.dp, palette.accent, RoundedCornerShape(10.dp))
                        } else {
                            Modifier
                        },
                    )
                    .heightIn(min = 44.dp)
                    .padding(horizontal = 14.dp, vertical = 10.dp),
                contentAlignment = Alignment.Center,
            ) {
                Text(
                    label,
                    fontSize = 12.sp,
                    fontWeight = if (on) FontWeight.SemiBold else FontWeight.Normal,
                    color = if (on) palette.accent else palette.mutedForeground,
                    maxLines = 1,
                    softWrap = false,
                )
            }
        }
    }
}

@Composable
private fun ActivityTab(
    store: OweStore,
    detail: OweGroupDetail,
    locale: String,
    onEdit: (OweMovementDto) -> Unit = {},
) {
    val strings = LocalStrings.current
    val palette = LocalPalette.current
    val privacyMasked = LocalPrivacyMasked.current
    var query by remember { mutableStateOf("") }
    val myMemberId = detail.members.firstOrNull { it.userId == store.userId }?.id
    val month = LocalDate.now().toString().take(7)
    val totals = monthTotals(store.movements, month)
    if (store.movements.isNotEmpty()) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            val expenses = strings.monthExpenses.replace(
                "{amount}",
                maskedMoney(privacyMasked, totals.expensesMinor, detail.group.currency, locale),
            )
            val payments = strings.monthPayments.replace(
                "{amount}",
                maskedMoney(privacyMasked, totals.settlementsMinor, detail.group.currency, locale),
            )
            SelectableText(
                strings.monthTotal
                    .replace("{expenses}", expenses)
                    .replace("{payments}", payments),
                fontSize = 12.sp,
                color = palette.mutedForeground,
                modifier = Modifier.weight(1f),
            )
        }
        OutlinedTextField(
            value = query,
            onValueChange = { query = it },
            label = { Text(strings.search) },
            singleLine = true,
            shape = RoundedCornerShape(14.dp),
            modifier = Modifier.fillMaxWidth(),
        )
    }
    val shown = if (query.isBlank()) {
        store.movements
    } else {
        val wanted = query.trim().lowercase()
        store.movements.filter { it.description.lowercase().contains(wanted) }
    }
    val canEdit = canEditMovement(detail.group, detail.members, store.userId)
    Movements(
        movements = shown,
        members = detail.members,
        currency = detail.group.currency,
        locale = locale,
        myMemberId = myMemberId,
        emptyText = strings.activityEmpty,
        loading = store.loading,
        canEdit = { canEdit },
        onEdit = onEdit,
        history = store.movements,
        historyComplete = !store.movementsHasMore,
    )
    // A big imported group arrives in slices: ask for the next one on demand.
    if (query.isBlank() && store.movementsHasMore) {
        ActionDockRow(
            actions = listOf(
                ghostDockAction(
                    label = strings.loadMore,
                    onClick = { store.loadMoreMovements() },
                ),
            ),
        )
    }
    if (detail.members.count { it.state == "active" } <= 1) {
        SelectableText(strings.aloneInGroup, fontSize = 12.sp, color = palette.mutedForeground)
    }
}

@Composable
private fun BalancesTab(
    store: OweStore,
    detail: OweGroupDetail,
    locale: String,
    onSettleWith: (OweMemberDto) -> Unit,
) {
    val strings = LocalStrings.current
    val palette = LocalPalette.current
    val myMemberId = detail.members.firstOrNull { it.userId == store.userId }?.id
    Balances(
        balances = store.balances,
        currency = detail.group.currency,
        locale = locale,
        myMemberId = myMemberId,
        onSettleWith = { balance ->
            detail.members.firstOrNull { it.id == balance.memberId }?.let(onSettleWith)
        },
    )
}

@Composable
private fun MembersTab(
    store: OweStore,
    detail: OweGroupDetail,
    locale: String,
    onSettle: () -> Unit,
    onSettleWith: (OweMemberDto) -> Unit = {},
) {
    val palette = LocalPalette.current
    val strings = LocalStrings.current
    val creator = detail.group.createdBy != null && detail.group.createdBy == store.userId
    var sheet by remember { mutableStateOf<OweMemberDto?>(null) }
    var confirmRemove by remember { mutableStateOf<OweMemberDto?>(null) }
    var balanceRemove by remember { mutableStateOf<OweMemberDto?>(null) }
    var confirmBlock by remember { mutableStateOf<OweMemberDto?>(null) }
    var linkTarget by remember { mutableStateOf<OweMemberDto?>(null) }
    fun balanceOf(id: String): Long =
        store.balances.firstOrNull { it.memberId == id }?.amountMinor ?: 0L

    fun statusOf(member: OweMemberDto): String = when {
        member.blocked -> strings.blockedPeople
        member.state == "invited" -> strings.pendingInvite
        member.userId == null -> strings.memberNoAccount
        else -> strings.stateActive
    }

    val privacyMasked = LocalPrivacyMasked.current
    fun money(value: Long) = maskedMoney(privacyMasked, value, detail.group.currency, locale)
    fun directionText(member: OweMemberDto): String? {
        val owed = balanceOf(member.id)
        val self = member.userId != null && member.userId == store.userId
        return when {
            owed > 0 && self -> strings.owedToYou.replace("{amount}", money(owed))
            owed < 0 && self -> strings.youOwe.replace("{amount}", money(-owed))
            owed > 0 ->
                strings.theyAreOwed.replace("{name}", member.displayName).replace("{amount}", money(owed))
            owed < 0 ->
                strings.theyOweYou.replace("{name}", member.displayName).replace("{amount}", money(-owed))
            else -> null
        }
    }

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .background(palette.surface, RoundedCornerShape(16.dp))
            .border(1.dp, palette.border, RoundedCornerShape(16.dp))
            .padding(vertical = 4.dp),
    ) {
        for (member in detail.members.filter { it.state != "removed" || it.blocked }) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clickable { sheet = member }
                    .padding(horizontal = 14.dp, vertical = 8.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Box(
                    modifier = Modifier
                        .size(32.dp)
                        .background(palette.border, androidx.compose.foundation.shape.CircleShape),
                    contentAlignment = Alignment.Center,
                ) {
                    Text(
                        com.rferic.zero27apps.ui.components.avatarInitials(member.displayName),
                        fontSize = 13.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = palette.foreground,
                    )
                }
                Spacer(Modifier.size(10.dp))
                Column(Modifier.weight(1f)) {
                    Text(
                        member.displayName + if (member.userId == store.userId) " · ${strings.you}" else "",
                        fontSize = 13.sp,
                        fontWeight = FontWeight.SemiBold,
                    )
                    Text(statusOf(member), fontSize = 11.sp, color = palette.mutedForeground)
                }
                directionText(member)?.let {
                    Text(
                        it,
                        fontSize = 11.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = if (balanceOf(member.id) > 0) palette.accent else palette.destructive,
                    )
                }
                if (creator) {
                    Text("  ›", fontSize = 16.sp, color = palette.mutedForeground)
                }
            }
        }
    }

    sheet?.let { member ->
        val owed = balanceOf(member.id)
        AppSheet(
            onDismissRequest = { sheet = null },
            title = member.displayName,
            subtitle = listOfNotNull(statusOf(member), directionText(member)).joinToString(" · "),
            secondaryLabel = strings.close,
            onSecondary = { sheet = null },
            content = {
                if (creator && member.userId != store.userId) {
                    if (owed != 0L && member.state == "active") {
                        SheetAction(label = strings.settleFirst) {
                            sheet = null
                            onSettle()
                        }
                    }
                    if (member.userId == null && !member.blocked) {
                        SheetAction(label = strings.linkAccount) {
                            sheet = null
                            store.loadIdentities(detail.group.id)
                            linkTarget = member
                        }
                    }
                    when {
                        member.blocked -> SheetAction(label = strings.unblockAccount) {
                            sheet = null
                            store.unblockMember(detail.group.id, member.id)
                        }
                        member.state == "invited" -> SheetAction(
                            label = strings.cancelInvitation,
                            note = strings.confirmQuestion,
                            destructive = true,
                        ) {
                            sheet = null
                            confirmRemove = member
                        }
                        else -> {
                            SheetAction(
                                label = strings.removeFromGroup,
                                note = null,
                                destructive = true,
                            ) {
                                sheet = null
                                if (owed != 0L) balanceRemove = member else confirmRemove = member
                            }
                            if (member.userId != null && owed == 0L) {
                                SheetAction(
                                    label = strings.blockAccount,
                                    note = strings.confirmQuestion,
                                    destructive = true,
                                ) {
                                    sheet = null
                                    confirmBlock = member
                                }
                            }
                        }
                    }
                }
            },
        )
    }

    confirmRemove?.let { member ->
        AppSheet(
            onDismissRequest = { confirmRemove = null },
            title = if (member.state == "invited") strings.cancelInvitation else strings.removeFromGroup,
            subtitle = strings.confirmQuestion,
            primaryLabel = if (member.state == "invited") strings.cancelInvitation else strings.removeFromGroup,
            destructive = true,
            onPrimary = {
                confirmRemove = null
                store.removeMember(detail.group.id, member.id)
            },
            secondaryLabel = strings.cancel,
            onSecondary = { confirmRemove = null },
        )
    }

    balanceRemove?.let { member ->
        val owed = balanceOf(member.id)
        AppSheet(
            onDismissRequest = { balanceRemove = null },
            title = member.displayName,
            subtitle = maskedMoney(
                LocalPrivacyMasked.current,
                if (owed < 0) -owed else owed,
                detail.group.currency,
                locale,
            ) + " · " + strings.removeBalanceBody,
            primaryLabel = strings.settleFirst,
            onPrimary = {
                balanceRemove = null
                onSettle()
            },
            secondaryLabel = strings.cancel,
            onSecondary = { balanceRemove = null },
            content = {
                if (member.userId != null) {
                    SheetAction(
                        label = strings.removeKeepBalance,
                        destructive = true,
                    ) {
                        balanceRemove = null
                        store.removeMember(detail.group.id, member.id, "ghost")
                    }
                }
            },
        )
    }

    confirmBlock?.let { member ->
        AppSheet(
            onDismissRequest = { confirmBlock = null },
            title = strings.blockAccount,
            subtitle = strings.confirmQuestion,
            primaryLabel = strings.blockAccount,
            destructive = true,
            onPrimary = {
                confirmBlock = null
                store.blockMember(detail.group.id, member.id)
            },
            secondaryLabel = strings.cancel,
            onSecondary = { confirmBlock = null },
        )
    }

    linkTarget?.let { member ->
        LinkDialog(
            identities = store.identities,
            onDismiss = { linkTarget = null },
            onPick = { identity ->
                linkTarget = null
                store.linkMember(detail.group.id, member.id, identity.id)
            },
        )
    }
}

/** Attach a name without an account to a real account, keeping its history. */
@Composable
private fun LinkDialog(
    identities: List<OweIdentityDto>,
    onDismiss: () -> Unit,
    onPick: (OweIdentityDto) -> Unit,
) {
    val strings = LocalStrings.current
    var query by remember { mutableStateOf("") }
    val focus = remember { androidx.compose.ui.focus.FocusRequester() }
    LaunchedEffect(Unit) { focus.requestFocus() }
    val wanted = query.trim().lowercase()
    val matches = identities.filter { wanted.isNotEmpty() && it.displayName.lowercase().contains(wanted) }.take(6)
    AppSheet(
        onDismissRequest = onDismiss,
        title = strings.linkAccount,
        subtitle = strings.linkAccountNote,
        secondaryLabel = strings.cancel,
        onSecondary = onDismiss,
        content = {
            OutlinedTextField(
                value = query,
                onValueChange = { query = it },
                label = { Text(strings.nameLabel) },
                singleLine = true,
                keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Words),
                modifier = Modifier.focusRequester(focus),
            )
            matches.forEach { identity ->
                SheetAction(label = identity.displayName, note = identitySubtitle(identity)) {
                    onPick(identity)
                }
            }
        },
    )
}

/** Two ways to grow a group; only one of them is an invitation. */
@Composable
private fun AddPersonDialog(onDismiss: () -> Unit, onPick: (String) -> Unit) {
    val strings = LocalStrings.current
    AppFormSheet(
        onDismissRequest = onDismiss,
        title = { Text(strings.addPerson) },
        text = {
            val palette = LocalPalette.current
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Column {
                    TextButton(onClick = { onPick("account") }, modifier = Modifier.fillMaxWidth()) {
                        Text(strings.inviteWithAccount, modifier = Modifier.fillMaxWidth())
                    }
                    Text(
                        strings.inviteWithAccountNote,
                        fontSize = 11.sp,
                        color = palette.mutedForeground,
                    )
                }
                Column {
                    TextButton(onClick = { onPick("fictitious") }, modifier = Modifier.fillMaxWidth()) {
                        Text(strings.addWithoutAccount, modifier = Modifier.fillMaxWidth())
                    }
                    Text(
                        strings.addWithoutAccountNote,
                        fontSize = 11.sp,
                        color = palette.mutedForeground,
                    )
                }
            }
        },
        confirmButton = { DialogDismissButton(strings.cancel, onClick = onDismiss) },
    )
}

/** Invite a registered account (outside the group) or add a fictitious name. */
@Composable
private fun InviteDialog(
    mode: String,
    identities: List<OweIdentityDto>,
    onDismiss: () -> Unit,
    onInvite: (String, String?) -> Unit,
) {
    val strings = LocalStrings.current
    val palette = LocalPalette.current
    val account = mode == "account"
    var query by remember { mutableStateOf("") }
    val focus = remember { androidx.compose.ui.focus.FocusRequester() }
    LaunchedEffect(Unit) { focus.requestFocus() }
    val wanted = query.trim().lowercase()
    val matches = if (wanted.isEmpty()) {
        emptyList()
    } else {
        identities.filter { it.displayName.lowercase().contains(wanted) }.take(6)
    }
    AppFormSheet(
        onDismissRequest = onDismiss,
        title = { Text(if (account) strings.inviteWithAccount else strings.addWithoutAccount) },
        text = {
            Column(
                modifier = Modifier.verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                OutlinedTextField(
                    value = query,
                    onValueChange = { query = it },
                    label = { Text(strings.nameLabel) },
                    singleLine = true,
                    keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Words),
                    modifier = Modifier.focusRequester(focus),
                )
                matches.forEach { identity ->
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Column(Modifier.weight(1f)) {
                            Text(identity.displayName, fontSize = 13.sp)
                            identitySubtitle(identity)?.let {
                                Text(it, fontSize = 11.sp, color = palette.mutedForeground)
                            }
                        }
                        TextButton(onClick = { onInvite(identity.displayName, identity.id) }) {
                            Text(strings.invite)
                        }
                    }
                }
                if (!account && wanted.isNotEmpty() && matches.isEmpty()) {
                    Text(
                        "${strings.memberNoAccount}: ${query.trim()}",
                        fontSize = 11.sp,
                        color = palette.mutedForeground,
                    )
                }
                if (account && wanted.isEmpty()) {
                    Text(
                        strings.accountOptional,
                        fontSize = 11.sp,
                        color = palette.mutedForeground,
                    )
                }
            }
        },
        confirmButton = {
            if (account) {
                DialogDismissButton(strings.cancel, onClick = onDismiss)
            } else {
                DialogConfirmButton(
                    label = strings.add,
                    onClick = { onInvite(query.trim(), null) },
                    enabled = query.isNotBlank(),
                )
            }
        },
        dismissButton = if (account) null else {
            { DialogDismissButton(strings.cancel, onClick = onDismiss) }
        },
    )
}

@Composable
private fun Balances(
    balances: List<OweBalanceDto>,
    currency: String,
    locale: String,
    myMemberId: String?,
    onSettleWith: (OweBalanceDto) -> Unit = {},
) {
    val palette = LocalPalette.current
    val strings = LocalStrings.current
    val privacyMasked = LocalPrivacyMasked.current
    fun money(value: Long) = maskedMoney(privacyMasked, value, currency, locale)
    // A row of zeroes is noise: the card lists only who owes or is owed.
    val pending = balances.filter { it.amountMinor != 0L }
    if (pending.isEmpty()) {
        SelectableText(strings.settleEmpty, fontSize = 13.sp, color = palette.mutedForeground)
        return
    }
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .background(palette.surface, RoundedCornerShape(16.dp))
            .border(1.dp, palette.border, RoundedCornerShape(16.dp))
            .padding(14.dp),
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        val mine = balances.firstOrNull { it.memberId == myMemberId }?.amountMinor ?: 0L
        for (balance in pending) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                SelectableText(balance.displayName, modifier = Modifier.weight(1f), fontSize = 13.sp)
                SelectableText(
                    when {
                        balance.memberId == myMemberId && balance.amountMinor >= 0 ->
                            strings.owedToYou.replace("{amount}", money(balance.amountMinor))
                        balance.memberId == myMemberId ->
                            strings.youOwe.replace("{amount}", money(-balance.amountMinor))
                        balance.amountMinor >= 0 ->
                            strings.theyAreOwed
                                .replace("{name}", balance.displayName)
                                .replace("{amount}", money(balance.amountMinor))
                        else ->
                            strings.theyOweYou
                                .replace("{name}", balance.displayName)
                                .replace("{amount}", money(-balance.amountMinor))
                    },
                    fontSize = 12.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = if (balance.amountMinor >= 0) palette.accent else palette.destructive,
                )
                // A real button: only when this person and I have opposite signs.
                if (balance.memberId != myMemberId && mine != 0L && balance.amountMinor != 0L &&
                    (mine > 0) != (balance.amountMinor > 0)
                ) {
                    Button(
                        onClick = { onSettleWith(balance) },
                        shape = RoundedCornerShape(12.dp),
                        colors = androidx.compose.material3.ButtonDefaults.buttonColors(
                            containerColor = palette.accent,
                            contentColor = palette.background,
                        ),
                        contentPadding = androidx.compose.foundation.layout.PaddingValues(horizontal = 14.dp, vertical = 4.dp),
                        modifier = Modifier.padding(start = 10.dp).heightIn(min = 40.dp),
                    ) { Text(strings.settle, fontSize = 12.sp, fontWeight = FontWeight.SemiBold) }
                }
            }
        }
    }
}

@Composable
internal fun Movements(
    movements: List<OweMovementDto>,
    members: List<OweMemberDto>,
    currency: String,
    locale: String,
    myMemberId: String?,
    emptyText: String,
    loading: Boolean = false,
    canEdit: (OweMovementDto) -> Boolean = { false },
    onEdit: (OweMovementDto) -> Unit = {},
    history: List<OweMovementDto> = movements,
    historyComplete: Boolean = true,
) {
    val palette = LocalPalette.current
    val strings = LocalStrings.current
    val privacyMasked = LocalPrivacyMasked.current
    if (movements.isEmpty()) {
        LoadingState(loading = loading, empty = emptyText)
    }
    val byId = members.associateBy { it.id }
    for (movement in movements) {
        val isSettlement = movement.kind == "settlement"
        val share = movement.shares.firstOrNull { it.memberId == myMemberId }?.amountMinor
        // Expenses keep what they did to my pocket (positive means it is owed to
        // me). A settlement always reads as a favourable positive transfer, no
        // matter who paid it, so it never turns red or negative.
        val impact = when {
            isSettlement -> movement.amountMinor
            movement.kind == "expense" && movement.paidBy == myMemberId ->
                movement.amountMinor - (share ?: 0)
            movement.kind == "expense" && share != null -> -share
            else -> 0L
        }
        val favourable = isSettlement || impact > 0
        val neutral = !isSettlement && impact == 0L
        val tone = when {
            neutral -> palette.mutedForeground
            favourable -> palette.accent
            else -> palette.destructive
        }
        val background = if (neutral) palette.muted else tone.copy(alpha = 0.12f)

        Row(
            modifier = Modifier
                .fillMaxWidth()
                .background(palette.surface, RoundedCornerShape(12.dp))
                .border(1.dp, palette.border, RoundedCornerShape(12.dp))
                .clickable(enabled = canEdit(movement)) { onEdit(movement) }
                .padding(12.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Box(
                modifier = Modifier
                    .size(30.dp)
                    .background(background, RoundedCornerShape(10.dp)),
                contentAlignment = Alignment.Center,
            ) {
                Text(
                    if (neutral) "·" else if (favourable) "↑" else "↓",
                    color = tone,
                    fontWeight = FontWeight.Bold,
                    fontSize = 16.sp,
                )
            }
            Spacer(Modifier.size(10.dp))
            Column(Modifier.weight(1f)) {
                Text(
                    if (isSettlement) movement.description.ifBlank { strings.settle } else movement.description,
                    fontWeight = FontWeight.SemiBold,
                    fontSize = 13.sp,
                )
                val payer = byId[movement.paidBy]?.displayName ?: ""
                val receiver = movement.shares.firstOrNull()?.memberId?.let { byId[it]?.displayName }
                val who = when {
                    movement.kind == "settlement" && receiver != null ->
                        strings.paidToPerson.replace("{name}", payer).replace("{to}", receiver)
                    movement.paidBy == myMemberId -> strings.youPaid
                    else -> strings.paidByPerson.replace("{name}", payer)
                }
                Text(
                    "$who · ${formatDay(movement.occurredOn, locale)}",
                    fontSize = 11.sp,
                    color = palette.mutedForeground,
                )
            }
            Column(horizontalAlignment = Alignment.End) {
                if (!neutral) {
                    Text(
                        if (privacyMasked) {
                            maskedMoney(true, 0, currency, locale)
                        } else {
                            (if (favourable) "+" else "−") +
                                formatMinor(if (favourable) impact else -impact, currency, locale)
                        },
                        fontSize = 13.sp,
                        fontWeight = FontWeight.Bold,
                        color = tone,
                    )
                }
                if (!isSettlement) {
                    Text(
                        maskedMoney(privacyMasked, movement.amountMinor, currency, locale),
                        fontSize = 11.sp,
                        color = palette.mutedForeground,
                    )
                } else if (historyComplete) {
                    Text(
                        strings.settlementRemaining.replace(
                            "{amount}",
                            maskedMoney(
                                privacyMasked,
                                settlementRemainingMinor(history, movement),
                                currency,
                                locale,
                            ),
                        ),
                        fontSize = 11.sp,
                        color = palette.mutedForeground,
                    )
                }
            }
        }
    }
}

@Composable
private fun NewGroupDialog(onDismiss: () -> Unit, onCreate: (String, String) -> Unit) {
    val strings = LocalStrings.current
    var name by remember { mutableStateOf("") }
    var currency by remember { mutableStateOf("EUR") }
    var emojiOpen by remember { mutableStateOf(false) }
    val focus = remember { androidx.compose.ui.focus.FocusRequester() }
    LaunchedEffect(Unit) { focus.requestFocus() }
    AppFormSheet(
        onDismissRequest = onDismiss,
        title = { Text(strings.newGroup) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Box(Modifier.fillMaxWidth()) {
                    OutlinedTextField(
                        value = name,
                        onValueChange = { name = it },
                        label = { Text(strings.groupName) },
                        singleLine = true,
                        keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Words),
                        modifier = Modifier.fillMaxWidth().focusRequester(focus),
                        trailingIcon = {
                            IconButton(onClick = { emojiOpen = true }) {
                                Text("🙂", fontSize = 20.sp)
                            }
                        },
                    )
                    DropdownMenu(
                        expanded = emojiOpen,
                        onDismissRequest = { emojiOpen = false },
                        modifier = Modifier.width(300.dp),
                    ) {
                        EmojiPicker { emoji -> name += emoji }
                    }
                }
                OutlinedTextField(
                    value = currency,
                    onValueChange = { currency = it.uppercase().take(3) },
                    label = { Text(strings.currency) },
                    singleLine = true,
                )
            }
        },
        confirmButton = {
            DialogConfirmButton(
                label = strings.create,
                onClick = { onCreate(name.trim(), currency) },
                enabled = name.isNotBlank() && Regex("^[A-Z]{3}$").matches(currency),
            )
        },
        dismissButton = { DialogDismissButton(strings.cancel, onClick = onDismiss) },
    )
}

/** The creator renames the group; the palette is the same emoji picker as the tasks. */
@Composable
private fun RenameGroupDialog(initial: String, onDismiss: () -> Unit, onSave: (String) -> Unit) {
    val strings = LocalStrings.current
    var name by remember { mutableStateOf(initial) }
    var emojiOpen by remember { mutableStateOf(false) }

    AppFormSheet(
        onDismissRequest = onDismiss,
        title = { Text(strings.groupName) },
        text = {
            Box(Modifier.fillMaxWidth()) {
                OutlinedTextField(
                    value = name,
                    onValueChange = { name = it },
                    label = { Text(strings.groupName) },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                    keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Words),
                    trailingIcon = {
                        IconButton(onClick = { emojiOpen = true }) {
                            Text("🙂", fontSize = 20.sp)
                        }
                    },
                )
                DropdownMenu(
                    expanded = emojiOpen,
                    onDismissRequest = { emojiOpen = false },
                    modifier = Modifier.width(300.dp),
                ) {
                    EmojiPicker { emoji -> name += emoji }
                }
            }
        },
        confirmButton = {
            DialogConfirmButton(
                label = strings.save,
                onClick = { onSave(name) },
                enabled = name.isNotBlank(),
            )
        },
        dismissButton = { DialogDismissButton(strings.cancel, onClick = onDismiss) },
    )
}

/** A member in a selector: the name, and the account email in small print. */
@Composable
private fun MemberName(
    member: OweMemberDto,
    modifier: Modifier = Modifier,
    fontSize: androidx.compose.ui.unit.TextUnit = 14.sp,
) {
    Column(modifier) {
        Text(member.displayName, fontSize = fontSize)
        memberSubtitle(member)?.let {
            Text(it, fontSize = 11.sp, color = LocalPalette.current.mutedForeground)
        }
    }
}

@Composable
private fun ExpenseDialog(
    members: List<OweMemberDto>,
    myMemberId: String?,
    categories: List<OweCategoryDto>,
    currency: String,
    locale: String,
    saving: Boolean,
    error: String?,
    editing: OweMovementDto? = null,
    canDelete: Boolean = false,
    onDelete: () -> Unit = {},
    onDismiss: () -> Unit,
    onCreateCategory: (String) -> Unit,
    onUpdateCategory: (String, String?, Boolean?) -> Unit,
    onSave: (String, Long, String, List<OweParticipantBody>, String, String?) -> Unit,
) {
    val strings = LocalStrings.current
    val palette = LocalPalette.current
    val active = members.filter { it.state == "active" }
    val initialSelected = editing?.shares?.map { it.memberId }?.toSet() ?: active.map { it.id }.toSet()
    val initialPayer = editing?.paidBy ?: defaultPayer(active, myMemberId)
    val initialExact = editing != null && editing.shares.isNotEmpty() && run {
        val ordered = active.filter { initialSelected.contains(it.id) }
        ordered.any { member ->
            equalShare(editing.amountMinor, ordered.size, ordered.indexOf(member)) !=
                (editing.shares.firstOrNull { it.memberId == member.id }?.amountMinor ?: -1L)
        }
    }
    var description by remember { mutableStateOf(editing?.description ?: "") }
    var amount by remember { mutableStateOf(editing?.let { plainAmount(it.amountMinor) } ?: "") }
    var occurredOn by remember { mutableStateOf(editing?.occurredOn ?: LocalDate.now().toString()) }
    var categoryId by remember { mutableStateOf(editing?.categoryId) }
    var payer by remember { mutableStateOf(initialPayer) }
    var selected by remember { mutableStateOf(initialSelected) }
    var exact by remember { mutableStateOf(initialExact) }
    var exactAmounts by remember {
        mutableStateOf(
            if (initialExact) {
                editing!!.shares.associate { it.memberId to plainAmount(it.amountMinor) }
            } else {
                emptyMap()
            },
        )
    }
    var payerOpen by remember { mutableStateOf(false) }
    var showSplit by remember { mutableStateOf(false) }
    var showNewCategory by remember { mutableStateOf(false) }
    var showCategoryPicker by remember { mutableStateOf(false) }
    var categorySearch by remember { mutableStateOf("") }
    var newCategoryName by remember { mutableStateOf("") }
    var editingCategory by remember { mutableStateOf<OweCategoryDto?>(null) }
    var editingName by remember { mutableStateOf("") }
    val newCategoryFocus = remember { androidx.compose.ui.focus.FocusRequester() }
    val categorySearchFocus = remember { androidx.compose.ui.focus.FocusRequester() }
    val editingFocus = remember { androidx.compose.ui.focus.FocusRequester() }
    LaunchedEffect(showNewCategory) {
        if (showNewCategory) newCategoryFocus.requestFocus()
    }
    LaunchedEffect(editingCategory) {
        if (editingCategory != null) editingFocus.requestFocus()
    }
    val focus = remember { androidx.compose.ui.focus.FocusRequester() }
    val minor = parseMinor(amount)
    val total = minor ?: 0
    val exactSum = selected.sumOf { parseMinor(exactAmounts[it] ?: "") ?: 0L }
    val dateValid = runCatching { LocalDate.parse(occurredOn) }.isSuccess
    val exactReady = !exact || (selected.isNotEmpty() && exactSum == total)
    val participants = if (exact) {
        selected.map { OweParticipantBody(it, parseMinor(exactAmounts[it] ?: "") ?: 0L) }
    } else {
        selected.map { OweParticipantBody(it) }
    }
    val ready = description.isNotBlank() && minor != null && payer != null &&
        selected.isNotEmpty() && exactReady && dateValid && !saving

    // Editing opens without the keyboard: the owner may just be checking.
    LaunchedEffect(Unit) {
        if (editing == null) focus.requestFocus()
    }

    AppFormSheet(
        onDismissRequest = onDismiss,
        title = { Text(if (editing != null) strings.editExpense else strings.addExpense) },
        text = {
            Column(
                modifier = Modifier.verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(14.dp),
            ) {
                Text(
                    strings.withPeople.replace("{names}", active.joinToString(", ") { it.displayName }),
                    fontSize = 12.sp,
                    color = palette.mutedForeground,
                )
                // Description: a single quiet line, the first thing to fill.
                Column {
                    var emojiOpen by remember { mutableStateOf(false) }
                    Row(verticalAlignment = Alignment.CenterVertically) {
                    androidx.compose.foundation.text.BasicTextField(
                        value = description,
                        onValueChange = { description = it },
                        singleLine = true,
                        textStyle = androidx.compose.ui.text.TextStyle(
                            fontSize = 16.sp,
                            color = palette.foreground,
                        ),
                        cursorBrush = androidx.compose.ui.graphics.SolidColor(palette.accent),
                        keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences),
                        modifier = Modifier
                            .weight(1f)
                            .focusRequester(focus)
                            .padding(vertical = 6.dp),
                        decorationBox = { inner ->
                            androidx.compose.foundation.layout.Box {
                                if (description.isEmpty()) {
                                    Text(
                                        strings.description,
                                        fontSize = 16.sp,
                                        color = palette.mutedForeground,
                                    )
                                }
                                inner()
                            }
                        },
                    )
                    androidx.compose.foundation.layout.Box {
                        IconButton(onClick = { emojiOpen = true }) {
                            Text("🙂", fontSize = 20.sp)
                        }
                        DropdownMenu(
                            expanded = emojiOpen,
                            onDismissRequest = { emojiOpen = false },
                            modifier = Modifier.width(300.dp),
                        ) {
                            EmojiPicker { emoji -> description += emoji }
                        }
                    }
                    }
                    androidx.compose.material3.HorizontalDivider(color = palette.border)
                }
                // Amount: the number is the hero of this screen.
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(currencySymbol(currency), fontSize = 22.sp, color = palette.mutedForeground)
                    androidx.compose.foundation.text.BasicTextField(
                        value = amount,
                        onValueChange = { amount = it.filter { ch -> ch.isDigit() || ch == ',' || ch == '.' } },
                        singleLine = true,
                        textStyle = androidx.compose.ui.text.TextStyle(
                            fontSize = 26.sp,
                            fontWeight = FontWeight.SemiBold,
                            color = palette.foreground,
                        ),
                        cursorBrush = androidx.compose.ui.graphics.SolidColor(palette.accent),
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                        modifier = Modifier
                            .weight(1f)
                            .padding(start = 8.dp, top = 4.dp, bottom = 4.dp),
                        decorationBox = { inner ->
                            androidx.compose.foundation.layout.Box {
                                if (amount.isEmpty()) {
                                    Text(
                                        runCatching {
                                            java.text.NumberFormat.getNumberInstance(
                                                java.util.Locale.forLanguageTag(locale),
                                            ).apply { minimumFractionDigits = 2 }.format(0.0)
                                        }.getOrDefault("0.00"),
                                        fontSize = 26.sp,
                                        fontWeight = FontWeight.SemiBold,
                                        color = palette.mutedForeground,
                                    )
                                }
                                inner()
                            }
                        },
                    )
                }
                androidx.compose.material3.HorizontalDivider(color = palette.border)
                if (error != null) {
                    Text(error, fontSize = 12.sp, color = palette.destructive)
                }

                // Payer and split: chips that read as a sentence.
                val payerMember = active.firstOrNull { it.id == payer }
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text("${strings.paidBy} ", fontSize = 13.sp, color = palette.mutedForeground)
                    androidx.compose.foundation.layout.Box {
                        Chip(
                            label = payerMember?.let { memberLabel(it) } ?: "—",
                            open = true,
                            onClick = { payerOpen = true },
                        )
                        DropdownMenu(expanded = payerOpen, onDismissRequest = { payerOpen = false }) {
                            for (member in active) {
                                DropdownMenuItem(
                                    text = { MemberName(member) },
                                    onClick = {
                                        // A new payer joins the split unless they were excluded.
                                        if (payer != null && selected.contains(payer)) {
                                            selected = selected + member.id
                                        }
                                        payer = member.id
                                        payerOpen = false
                                    },
                                )
                            }
                        }
                    }
                }
                // Explicit case: someone pays but does not take part (a loan).
                if (payerMember != null) {
                    val inSplit = selected.contains(payerMember.id)
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        modifier = Modifier
                            .fillMaxWidth()
                            .toggleable(
                                value = inSplit,
                                role = androidx.compose.ui.semantics.Role.Checkbox,
                            ) {
                                selected = if (inSplit) {
                                    selected - payerMember.id
                                } else {
                                    selected + payerMember.id
                                }
                            }
                            .heightIn(min = 44.dp),
                    ) {
                        Box(
                            modifier = Modifier
                                .size(20.dp)
                                .background(
                                    if (inSplit) palette.accent else androidx.compose.ui.graphics.Color.Transparent,
                                    RoundedCornerShape(6.dp),
                                )
                                .border(
                                    1.dp,
                                    if (inSplit) palette.accent else palette.border,
                                    RoundedCornerShape(6.dp),
                                ),
                            contentAlignment = Alignment.Center,
                        ) {
                            if (inSplit) Text("✓", fontSize = 12.sp, color = palette.background)
                        }
                        Text(
                            strings.includePayer.replace("{name}", payerMember.displayName),
                            modifier = Modifier.padding(start = 10.dp),
                            fontSize = 13.sp,
                        )
                    }
                }
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text("${strings.splitWith} ", fontSize = 13.sp, color = palette.mutedForeground)
                    Chip(
                        label = if (exact) strings.splitExact else strings.splitEqually,
                        open = true,
                        onClick = { showSplit = true },
                    )
                }
                val chosen = active.filter { selected.contains(it.id) }
                Text(
                    chosen.joinToString(", ") { it.displayName },
                    fontSize = 12.sp,
                    color = palette.mutedForeground,
                )
                if (payerMember != null && !selected.contains(payerMember.id)) {
                    Text(
                        strings.payerNotParticipant.replace("{name}", payerMember.displayName),
                        fontSize = 11.sp,
                        color = palette.mutedForeground,
                    )
                }

                // Category: a single value, picked from a vertical list. The old
                // chip row scrolled sideways and hid most of the categories.
                Text(strings.category, fontSize = 11.sp, color = palette.mutedForeground)
                val chosenCategory = chosenCategoryName(categories, categoryId)
                SelectField(
                    text = chosenCategory ?: strings.noCategory,
                    empty = chosenCategory == null,
                    onClick = {
                        categorySearch = ""
                        showCategoryPicker = true
                    },
                )
                if (showNewCategory) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        OutlinedTextField(
                            value = newCategoryName,
                            onValueChange = { newCategoryName = it },
                            label = { Text(strings.category) },
                            singleLine = true,
                            keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Words),
                            modifier = Modifier.weight(1f).focusRequester(newCategoryFocus),
                        )
                        TextButton(
                            enabled = newCategoryName.isNotBlank(),
                            onClick = {
                                onCreateCategory(newCategoryName.trim())
                                showNewCategory = false
                            },
                        ) { Text(strings.create) }
                    }
                }
                editingCategory?.let { category ->
                    Column {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            OutlinedTextField(
                                value = editingName,
                                onValueChange = { editingName = it },
                                label = { Text(strings.category) },
                                singleLine = true,
                                keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Words),
                                modifier = Modifier.weight(1f).focusRequester(editingFocus),
                            )
                            TextButton(
                                enabled = editingName.isNotBlank(),
                                onClick = {
                                    onUpdateCategory(category.id, editingName.trim(), null)
                                    editingCategory = null
                                },
                            ) { Text(strings.save) }
                        }
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            TextButton(onClick = {
                                onUpdateCategory(category.id, null, true)
                                categoryId = categoryAfterArchive(categoryId, category.id, editing?.categoryId)
                                editingCategory = null
                            }) { Text(strings.archive, color = palette.destructive, fontSize = 12.sp) }
                            Text(
                                strings.archiveNote,
                                fontSize = 11.sp,
                                color = palette.mutedForeground,
                                modifier = Modifier.weight(1f),
                            )
                        }
                    }
                }

                // Exact amounts, only for the people who take part.
                if (exact) {
                    for (member in active.filter { selected.contains(it.id) }) {
                        OutlinedTextField(
                            value = exactAmounts[member.id] ?: "",
                            onValueChange = { value -> exactAmounts = exactAmounts + (member.id to value) },
                            label = { Text(member.displayName) },
                            singleLine = true,
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                            modifier = Modifier.fillMaxWidth(),
                        )
                    }
                }
                if (exact) {
                    Text(
                        "${formatMinor(exactSum, currency, locale)} / ${formatMinor(total, currency, locale)}",
                        fontSize = 11.sp,
                        color = if (exactReady) palette.mutedForeground else palette.destructive,
                    )
                }

                // Date last: it is usually today.
                OutlinedTextField(
                    value = occurredOn,
                    onValueChange = { occurredOn = it },
                    label = { Text(strings.date) },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                )
            }
        },
        leadingButton = if (editing != null && canDelete) {
            {
                DockActionButton(
                    destructiveDockAction(
                        label = strings.deleteMovement,
                        onClick = onDelete,
                        icon = Icons.Filled.Delete,
                    ),
                )
            }
        } else null,
        confirmButton = {
            DockActionButton(
                primaryDockAction(
                    label = strings.save,
                    onClick = {
                        onSave(description.trim(), minor!!, payer!!, participants, occurredOn, categoryId)
                    },
                    enabled = ready && !saving,
                ),
            )
        },
        dismissButton = { DialogDismissButton(strings.cancel, onClick = onDismiss) },
    )

    if (showCategoryPicker) {
        AppSheet(
            onDismissRequest = { showCategoryPicker = false },
            title = strings.category,
            secondaryLabel = strings.cancel,
            onSecondary = { showCategoryPicker = false },
            content = {
                LaunchedEffect(Unit) { categorySearchFocus.requestFocus() }
                OutlinedTextField(
                    value = categorySearch,
                    onValueChange = { categorySearch = it },
                    label = { Text(strings.search) },
                    singleLine = true,
                    shape = RoundedCornerShape(14.dp),
                    modifier = Modifier.fillMaxWidth().focusRequester(categorySearchFocus),
                )
                CategoryChoice(
                    label = strings.noCategory,
                    selected = categoryId == null,
                    onSelect = {
                        categoryId = null
                        showCategoryPicker = false
                    },
                )
                val matches = categoriesMatching(selectableCategories(categories), categorySearch)
                for (category in matches) {
                    CategoryChoice(
                        label = category.name,
                        selected = categoryId == category.id,
                        onSelect = {
                            categoryId = category.id
                            showCategoryPicker = false
                        },
                        onEdit = {
                            showCategoryPicker = false
                            showNewCategory = false
                            editingCategory = category
                            editingName = category.name
                        },
                    )
                }
                if (matches.isEmpty() && categorySearch.isNotBlank()) {
                    Text(strings.noResults, fontSize = 12.sp, color = palette.mutedForeground)
                }
                SheetAction(label = "+ ${strings.newCategory}") {
                    showCategoryPicker = false
                    editingCategory = null
                    showNewCategory = true
                    newCategoryName = categorySearch.trim()
                }
            },
        )
    }

    if (showSplit) {
        AppSheet(
            onDismissRequest = { showSplit = false },
            title = strings.participantsTitle,
            secondaryLabel = strings.done,
            onSecondary = { showSplit = false },
            content = {
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Chip(
                        label = strings.splitEqually,
                        selected = !exact,
                        onClick = { exact = false },
                    )
                    Chip(
                        label = strings.splitExact,
                        selected = exact,
                        onClick = { exact = true },
                    )
                }
                for (member in active) {
                    val checked = selected.contains(member.id)
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        modifier = Modifier
                            .fillMaxWidth()
                            .toggleable(
                                value = checked,
                                role = androidx.compose.ui.semantics.Role.Checkbox,
                            ) {
                                selected = if (checked) selected - member.id else selected + member.id
                            }
                            .heightIn(min = 44.dp),
                    ) {
                        Box(
                            modifier = Modifier
                                .size(20.dp)
                                .background(
                                    if (checked) palette.accent else androidx.compose.ui.graphics.Color.Transparent,
                                    RoundedCornerShape(6.dp),
                                )
                                .border(
                                    1.dp,
                                    if (checked) palette.accent else palette.border,
                                    RoundedCornerShape(6.dp),
                                ),
                            contentAlignment = Alignment.Center,
                        ) {
                            if (checked) Text("✓", fontSize = 12.sp, color = palette.background)
                        }
                        MemberName(
                            member,
                            modifier = Modifier.weight(1f).padding(start = 10.dp),
                            fontSize = 14.sp,
                        )
                        if (checked && !exact && total > 0 && selected.isNotEmpty()) {
                            val chosenList = active.filter { selected.contains(it.id) }
                            Text(
                                formatMinor(
                                    equalShare(total, chosenList.size, chosenList.indexOf(member)),
                                    currency,
                                    locale,
                                ),
                                fontSize = 12.sp,
                                color = palette.mutedForeground,
                            )
                        }
                    }
                }
            },
        )
    }
}

/** A read-only field that opens a vertical list: the app's single-choice input. */
@Composable
private fun SelectField(text: String, empty: Boolean, onClick: () -> Unit) {
    val palette = LocalPalette.current
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .background(palette.surface, RoundedCornerShape(12.dp))
            .border(1.dp, palette.border, RoundedCornerShape(12.dp))
            .clickable(role = androidx.compose.ui.semantics.Role.DropdownList, onClick = onClick)
            .heightIn(min = 48.dp)
            .padding(horizontal = 14.dp, vertical = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(
            text,
            modifier = Modifier.weight(1f),
            fontSize = 14.sp,
            color = if (empty) palette.mutedForeground else palette.foreground,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
        Text("▾", fontSize = 11.sp, color = palette.mutedForeground)
    }
}

/** One row of the category picker: tap to choose it, pencil to rename or archive it. */
@Composable
private fun CategoryChoice(
    label: String,
    selected: Boolean,
    onSelect: () -> Unit,
    onEdit: (() -> Unit)? = null,
) {
    val palette = LocalPalette.current
    val strings = LocalStrings.current
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .background(
                if (selected) palette.accent.copy(alpha = 0.12f) else androidx.compose.ui.graphics.Color.Transparent,
                RoundedCornerShape(10.dp),
            )
            .selectable(
                selected = selected,
                role = androidx.compose.ui.semantics.Role.RadioButton,
                onClick = onSelect,
            )
            .heightIn(min = 44.dp)
            .padding(start = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(
            label,
            modifier = Modifier.weight(1f),
            fontSize = 14.sp,
            fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Normal,
            color = if (selected) palette.accent else palette.foreground,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
        if (selected) {
            Text("✓", fontSize = 13.sp, color = palette.accent, modifier = Modifier.padding(end = 8.dp))
        }
        if (onEdit != null) {
            IconButton(onClick = onEdit) {
                Icon(Icons.Filled.Edit, contentDescription = "${strings.edit} $label", tint = palette.mutedForeground)
            }
        } else {
            Spacer(Modifier.size(12.dp))
        }
    }
}

/** A quiet inline selector: text plus a chevron, no boxed field. */
@Composable
private fun Chip(
    label: String,
    onClick: () -> Unit,
    selected: Boolean = false,
    open: Boolean = false,
) {
    val palette = LocalPalette.current
    Row(
        modifier = Modifier
            .clickable(onClick = onClick)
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
            .padding(horizontal = 12.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(
            label,
            fontSize = 13.sp,
            fontWeight = FontWeight.Medium,
            color = if (selected) palette.accent else palette.foreground,
        )
        if (open) {
            Text("  ▾", fontSize = 11.sp, color = palette.mutedForeground)
        }
    }
}

/** "EUR" -> "€": the amount reads better with the symbol next to it. */
private fun currencySymbol(currency: String): String = when (currency.uppercase()) {
    "EUR" -> "€"
    "USD" -> "$"
    "GBP" -> "£"
    else -> currency.uppercase()
}

@Composable
private fun ManualPaymentDialog(
    members: List<OweMemberDto>,
    myMemberId: String?,
    currency: String,
    saving: Boolean,
    error: String? = null,
    editing: OweMovementDto? = null,
    canDelete: Boolean = false,
    onDelete: () -> Unit = {},
    onDismiss: () -> Unit,
    onSave: (String, String, Long, String) -> Unit,
) {
    val strings = LocalStrings.current
    val palette = LocalPalette.current
    val active = members.filter { it.state == "active" }
    // Editing prefills every field from the settlement itself; creating starts
    // with the owner paying whoever comes first in the split.
    val initialFrom = editing?.paidBy ?: defaultPayer(active, myMemberId)
    var from by remember(editing?.id) { mutableStateOf(initialFrom) }
    var to by remember(editing?.id) {
        mutableStateOf(
            editing?.shares?.firstOrNull()?.memberId ?: defaultReceiver(active, initialFrom),
        )
    }
    var amount by remember(editing?.id) {
        mutableStateOf(editing?.let { plainAmount(it.amountMinor) } ?: "")
    }
    var day by remember(editing?.id) {
        mutableStateOf(editing?.occurredOn ?: LocalDate.now().toString())
    }
    val minor = parseMinor(amount)
    val dayValid = runCatching { LocalDate.parse(day) }.isSuccess

    AppFormSheet(
        onDismissRequest = onDismiss,
        title = { Text(if (editing != null) strings.editPayment else strings.registerPayment) },
        text = {
            Column(
                modifier = Modifier.verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Text("${strings.whoPays}:", fontSize = 12.sp)
                fun pickPayer(id: String) {
                    // Changing who pays cannot leave the receiver paying themselves.
                    if (to == id) to = defaultReceiver(active, id)
                    from = id
                }
                for (member in active) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        modifier = Modifier.fillMaxWidth().clickable { pickPayer(member.id) },
                    ) {
                        Checkbox(checked = from == member.id, onCheckedChange = { pickPayer(member.id) })
                        MemberName(member, fontSize = 13.sp)
                    }
                }
                Text("${strings.whoReceives}:", fontSize = 12.sp)
                for (member in active) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        modifier = Modifier.fillMaxWidth().clickable { to = member.id },
                    ) {
                        Checkbox(checked = to == member.id, onCheckedChange = { to = member.id })
                        MemberName(member, fontSize = 13.sp)
                    }
                }
                OutlinedTextField(
                    value = amount,
                    onValueChange = { amount = it },
                    label = { Text("${strings.amount} (${currency})") },
                    singleLine = true,
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                )
                OutlinedTextField(
                    value = day,
                    onValueChange = { day = it },
                    label = { Text(strings.date) },
                    isError = !dayValid,
                    singleLine = true,
                )
                error?.let {
                    Text(it, color = palette.destructive, fontSize = 11.sp)
                }
            }
        },
        leadingButton = if (editing != null && canDelete) {
            {
                DockActionButton(
                    destructiveDockAction(
                        label = strings.deleteMovement,
                        onClick = onDelete,
                        icon = Icons.Filled.Delete,
                    ),
                )
            }
        } else null,
        confirmButton = {
            DialogConfirmButton(
                label = strings.save,
                onClick = { onSave(from!!, to!!, minor!!, day) },
                enabled = minor != null && from != null && to != null && from != to && dayValid && !saving,
            )
        },
        dismissButton = { DialogDismissButton(strings.cancel, onClick = onDismiss) },
    )
}

@Composable
private fun SettlementDialog(
    members: List<OweMemberDto>,
    myMemberId: String?,
    settlement: OweSettlementDto,
    currency: String,
    locale: String,
    saving: Boolean,
    onDismiss: () -> Unit,
    onPay: (String, String, Long) -> Unit,
) {
    val strings = LocalStrings.current
    val byId = members.associateBy { it.id }
    AppFormSheet(
        onDismissRequest = onDismiss,
        title = { Text(strings.whoPays) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                if (!settlement.exact) {
                    Text(strings.simplified, fontSize = 11.sp)
                }
                if (settlement.transfers.isEmpty()) {
                    Text(strings.allSettled, fontSize = 13.sp)
                }
                for (transfer in settlement.transfers) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text(
                            "${byId[transfer.from]?.displayName ?: ""} → ${byId[transfer.to]?.displayName ?: ""}",
                            fontSize = 13.sp,
                            modifier = Modifier.weight(1f),
                        )
                        Text(
                            maskedMoney(LocalPrivacyMasked.current, transfer.amountMinor, currency, locale),
                            fontSize = 13.sp,
                            fontWeight = FontWeight.SemiBold,
                        )
                        if (transfer.from == myMemberId) {
                            TextButton(
                                enabled = !saving,
                                onClick = { onPay(transfer.from, transfer.to, transfer.amountMinor) },
                            ) {
                                Text(strings.settle, fontSize = 11.sp)
                            }
                        }
                    }
                }
            }
        },
        confirmButton = { DialogDismissButton(strings.cancel, onClick = onDismiss) },
    )
}
