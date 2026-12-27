package com.rferic.zero27apps.ui.admin

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.rferic.zero27apps.data.AdminUserDto
import com.rferic.zero27apps.data.AdminUserPatch
import com.rferic.zero27apps.data.ApiClient
import com.rferic.zero27apps.data.ApiException
import com.rferic.zero27apps.ui.components.AppAlertDialog
import com.rferic.zero27apps.ui.components.DialogConfirmButton
import com.rferic.zero27apps.ui.components.DockActionButton
import com.rferic.zero27apps.ui.components.DialogDismissButton
import com.rferic.zero27apps.ui.components.LoadingState
import com.rferic.zero27apps.ui.components.SelectableText
import com.rferic.zero27apps.ui.components.WordsKeyboardOptions
import com.rferic.zero27apps.ui.components.destructiveDockAction
import com.rferic.zero27apps.ui.components.secondaryDockAction
import com.rferic.zero27apps.ui.i18n.LocalStrings
import com.rferic.zero27apps.ui.i18n.Strings
import com.rferic.zero27apps.ui.theme.LocalPalette
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/**
 * Personas: the people list and one person's file. The list mirrors the panel's
 * filters with the server's own enums; the file offers only what the caller's
 * role may do, and every destructive action asks for the name in writing.
 *
 * The screen never assumes a permission: a `403` shows as itself.
 */
@Composable
fun PeopleScreen(
    api: ApiClient,
    callerId: String?,
    callerRole: String?,
    onBack: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val palette = LocalPalette.current
    val strings = LocalStrings.current
    val scope = rememberCoroutineScope()

    var query by rememberSaveable(stateSaver = People.QuerySaver) { mutableStateOf(People.Query()) }
    var users by remember { mutableStateOf<List<AdminUserDto>>(emptyList()) }
    var total by remember { mutableStateOf(0) }
    var loading by remember { mutableStateOf(true) }
    var error by remember { mutableStateOf<String?>(null) }
    var selected by remember { mutableStateOf<AdminUserDto?>(null) }

    suspend fun reload() {
        loading = true
        error = null
        runCatching {
            api.adminUsers(query.toData())
        }.onSuccess {
            users = it.users
            total = it.total
        }.onFailure { error = adminMessage(it, strings) }
        loading = false
    }

    LaunchedEffect(query.q, query.role, query.state, query.offset) {
        // Typing must not fire a request per keystroke.
        if (query.q.isNotEmpty()) delay(300)
        reload()
    }

    val current = selected
    AdminFrame(modifier = modifier) {
        Row(
            modifier = Modifier.fillMaxWidth().padding(start = 4.dp, end = 16.dp, top = 4.dp, bottom = 4.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            IconButton(onClick = { if (current != null) selected = null else onBack() }) {
                Icon(
                    Icons.AutoMirrored.Filled.ArrowBack,
                    contentDescription = strings.back,
                    tint = palette.foreground,
                )
            }
            SelectableText(
                if (current == null) strings.adminPeople else current.displayName,
                fontSize = 18.sp,
                fontWeight = FontWeight.SemiBold,
                modifier = Modifier.weight(1f),
            )
        }

        if (current == null) {
            PeopleList(
                query = query,
                users = users,
                total = total,
                loading = loading,
                error = error,
                onQuery = { query = query.withQuery(it) },
                onRole = { query = query.withRole(it) },
                onState = { query = query.withState(it) },
                onNext = { query.nextPage(total)?.let { next -> query = next } },
                onOpen = { selected = it },
            )
        } else {
            PersonDetail(
                user = current,
                callerId = callerId,
                callerRole = callerRole,
                onChanged = { updated ->
                    users = users.map { if (it.id == updated.id) updated else it }
                    selected = updated
                },
                onDeactivated = { updated ->
                    users = users.map { if (it.id == updated.id) updated else it }
                    selected = updated
                    // The active filter no longer matches this person.
                    scope.launch { reload() }
                },
                onPurged = {
                    users = users.filterNot { it.id == current.id }
                    selected = null
                    scope.launch { reload() }
                },
                api = api,
            )
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun PeopleList(
    query: People.Query,
    users: List<AdminUserDto>,
    total: Int,
    loading: Boolean,
    error: String?,
    onQuery: (String) -> Unit,
    onRole: (String?) -> Unit,
    onState: (String) -> Unit,
    onNext: () -> Unit,
    onOpen: (AdminUserDto) -> Unit,
) {
    val palette = LocalPalette.current
    val strings = LocalStrings.current
    Column(Modifier.fillMaxSize().padding(horizontal = 16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        OutlinedTextField(
            value = query.q,
            onValueChange = onQuery,
            singleLine = true,
            placeholder = { Text(strings.adminSearchPeople) },
            keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
            modifier = Modifier.fillMaxWidth(),
        )
        FlowRow(
            horizontalArrangement = Arrangement.spacedBy(6.dp),
            verticalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            AdminChip(strings.adminAll, query.role == null) { onRole(null) }
            AdminChip(strings.adminRoleAdmin, query.role == "admin") { onRole("admin") }
            AdminChip(strings.adminRoleUser, query.role == "user") { onRole("user") }
            AdminChip(strings.adminInactive, query.state == "deactivated") { onState("deactivated") }
        }

        if (error != null) {
            SelectableText(error, color = palette.destructive, fontSize = 12.sp)
        } else if (loading || users.isEmpty()) {
            LoadingState(loading = loading, empty = strings.adminPeopleEmpty)
        }

        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            verticalArrangement = Arrangement.spacedBy(8.dp),
            contentPadding = androidx.compose.foundation.layout.PaddingValues(bottom = 24.dp),
        ) {
            items(users, key = { it.id }) { user ->
                PersonRow(user = user, onClick = { onOpen(user) })
            }
            if (users.isNotEmpty() && users.size < total) {
                item {
                    TextButton(onClick = onNext, modifier = Modifier.fillMaxWidth()) {
                        Text(strings.loadMore)
                    }
                }
            }
        }
    }
}

@Composable
private fun PersonRow(user: AdminUserDto, onClick: () -> Unit) {
    val palette = LocalPalette.current
    val strings = LocalStrings.current
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clickable(onClick = onClick)
            .background(palette.surface, RoundedCornerShape(16.dp))
            .border(1.dp, palette.border, RoundedCornerShape(16.dp))
            .padding(14.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Text(
            People.initials(user.displayName),
            fontWeight = FontWeight.Bold,
            fontSize = 12.sp,
            color = palette.mutedForeground,
            modifier = Modifier
                .background(palette.muted, RoundedCornerShape(999.dp))
                .padding(horizontal = 10.dp, vertical = 8.dp),
        )
        Column(Modifier.weight(1f)) {
            Text(user.displayName, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
            Text(
                user.email ?: adminRoleLabel(user.role, strings),
                fontSize = 11.sp,
                color = palette.mutedForeground,
            )
        }
        val inactive = user.deactivatedAt != null
        Text(
            if (inactive) strings.adminInactive else adminRoleLabel(user.role, strings),
            modifier = Modifier
                .background(
                    if (inactive) palette.destructive.copy(alpha = 0.10f) else palette.muted,
                    RoundedCornerShape(999.dp),
                )
                .padding(horizontal = 8.dp, vertical = 3.dp),
            fontSize = 11.sp,
            fontWeight = FontWeight.SemiBold,
            color = if (inactive) palette.destructive else palette.mutedForeground,
        )
        Icon(
            Icons.AutoMirrored.Filled.KeyboardArrowRight,
            contentDescription = null,
            tint = palette.mutedForeground,
            modifier = Modifier.size(18.dp),
        )
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun PersonDetail(
    api: ApiClient,
    user: AdminUserDto,
    callerId: String?,
    callerRole: String?,
    onChanged: (AdminUserDto) -> Unit,
    onDeactivated: (AdminUserDto) -> Unit,
    onPurged: () -> Unit,
) {
    val palette = LocalPalette.current
    val strings = LocalStrings.current
    val scope = rememberCoroutineScope()
    var busy by remember { mutableStateOf(false) }
    var failure by remember { mutableStateOf<String?>(null) }
    var confirming by remember { mutableStateOf(false) }
    var typed by remember { mutableStateOf("") }
    var purgeMode by remember { mutableStateOf(false) }
    var grants by remember { mutableStateOf<List<com.rferic.zero27apps.data.AdminModuleRefDto>>(emptyList()) }
    var allModules by remember { mutableStateOf<List<com.rferic.zero27apps.data.AdminModuleDto>>(emptyList()) }

    LaunchedEffect(user.id) {
        runCatching { api.adminUserModules(user.id) }.onSuccess { grants = it }
        runCatching { api.adminModules() }.onSuccess { allModules = it.modules }
    }

    suspend fun run(action: suspend () -> Unit) {
        busy = true
        failure = null
        runCatching { action() }.onFailure { failure = adminMessage(it, strings) }
        busy = false
    }

    Column(
        Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(horizontal = 16.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        DetailCard(
            rows = listOfNotNull(
                strings.inviteRole to adminRoleLabel(user.role, strings),
                strings.adminActive to if (user.deactivatedAt == null) strings.done else strings.adminInactive,
                user.email?.let { strings.email to it },
            ),
        )

        failure?.let { SelectableText(it, color = palette.destructive, fontSize = 12.sp) }

        val assignable = People.assignableRoles(callerRole)
            .filter { People.canChangeRole(callerId, callerRole, user.id, user.role) }
        val isSelf = callerId != null && callerId == user.id
        if (assignable.isNotEmpty()) {
            SelectableText(strings.inviteRole, fontSize = 11.sp, fontWeight = FontWeight.SemiBold)
            FlowRow(
                horizontalArrangement = Arrangement.spacedBy(6.dp),
                verticalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                for (role in assignable) {
                    AdminChip(adminRoleLabel(role, strings), user.role == role) {
                        if (!busy && role != user.role) {
                            scope.launch { run { onChanged(api.adminUpdateUser(user.id, AdminUserPatch(role = role))) } }
                        }
                    }
                }
            }
        }
        if (!isSelf && callerRole == AdminAccess.ADMIN && user.role == AdminAccess.SUPER_ADMIN) {
            SelectableText(strings.adminRoleLockedNote, fontSize = 11.sp, color = palette.mutedForeground)
        }

        SelectableText(strings.adminModulesAccess, fontSize = 11.sp, fontWeight = FontWeight.SemiBold)
        if (grants.isEmpty()) {
            SelectableText("—", fontSize = 12.sp, color = palette.mutedForeground)
        } else {
            for (grant in grants) {
                Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                    SelectableText(grant.name, fontSize = 13.sp, modifier = Modifier.weight(1f))
                    androidx.compose.material3.Switch(
                        checked = true,
                        enabled = !busy,
                        onCheckedChange = {
                            scope.launch {
                                run {
                                    api.adminRevokeUserModule(user.id, grant.key)
                                    grants = grants.filterNot { it.key == grant.key }
                                }
                            }
                        },
                    )
                }
            }
        }
        val offered = Categories.offers(allModules, grants)
        if (offered.isNotEmpty()) {
            SelectableText(strings.adminGrant, fontSize = 11.sp, color = palette.mutedForeground)
            for (offer in offered) {
                val module = offer.module
                Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        SelectableText(module.name, fontSize = 13.sp)
                        if (!offer.allowed) {
                            SelectableText(
                                strings.adminNotDelegable,
                                fontSize = 10.sp,
                                color = palette.mutedForeground,
                            )
                        }
                    }
                    androidx.compose.material3.Switch(
                        checked = false,
                        enabled = !busy && offer.allowed,
                        onCheckedChange = {
                            if (!busy && offer.allowed) {
                                scope.launch {
                                    run {
                                        api.adminGrantUserModule(user.id, module.key)
                                        grants = grants + com.rferic.zero27apps.data.AdminModuleRefDto(module.key, module.name)
                                    }
                                }
                            }
                        },
                    )
                }
            }
        }

        if (!isSelf) {
            SelectableText(strings.adminDangerZone, fontSize = 11.sp, fontWeight = FontWeight.SemiBold, color = palette.destructive)
            val active = People.isActive(AdminUserRow(user.id, user.displayName, user.email, user.role, user.deactivatedAt))
            val canManage = AdminAccess.canDeactivateUsers(callerRole)
            val zoneShape = RoundedCornerShape(16.dp)
            Column(
                Modifier
                    .fillMaxWidth()
                    .background(palette.destructive.copy(alpha = 0.08f), zoneShape)
                    .border(1.dp, palette.destructive.copy(alpha = 0.38f), zoneShape)
                    .padding(12.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                if (canManage) {
                    // Account lifecycle is `users:deactivate`, super_admin only:
                    // never offer what the server would answer with 403.
                    FlowRow(
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        if (active) {
                            DockActionButton(
                                destructiveDockAction(
                                    label = strings.adminDeactivate,
                                    onClick = { confirming = true; purgeMode = false; typed = "" },
                                    enabled = !busy,
                                ),
                            )
                        } else {
                            DockActionButton(
                                secondaryDockAction(
                                    label = strings.adminReactivate,
                                    onClick = {
                                        scope.launch {
                                            run { onDeactivated(api.adminSetUserActive(user.id, true)) }
                                        }
                                    },
                                    enabled = !busy,
                                ),
                            )
                            DockActionButton(
                                destructiveDockAction(
                                    label = strings.adminPurge,
                                    onClick = { confirming = true; purgeMode = true; typed = "" },
                                    enabled = !busy,
                                ),
                            )
                        }
                    }
                } else {
                    if (active) {
                        LockedAccountRow(strings.adminDeactivate)
                    } else {
                        LockedAccountRow(strings.adminReactivate)
                        LockedAccountRow(strings.adminPurge)
                    }
                    SelectableText(strings.adminLockedAccountsNote, fontSize = 11.sp, color = palette.mutedForeground)
                }
            }
        }
    }

    if (confirming) {
        val action = if (purgeMode) strings.adminPurge else strings.adminDeactivate
        AppAlertDialog(
            onDismissRequest = { confirming = false },
            title = { SelectableText(action) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    SelectableText(strings.adminConfirmName.replace("{name}", user.displayName))
                    OutlinedTextField(value = typed, onValueChange = { typed = it }, singleLine = true, keyboardOptions = WordsKeyboardOptions)
                }
            },
            confirmButton = {
                DialogConfirmButton(
                    label = action,
                    enabled = People.confirmsName(typed, user.displayName) && !busy,
                    destructive = true,
                    onClick = {
                        confirming = false
                        scope.launch {
                            run {
                                if (purgeMode) {
                                    api.adminPurgeUser(user.id)
                                    onPurged()
                                } else {
                                    onDeactivated(api.adminSetUserActive(user.id, false))
                                }
                            }
                        }
                    },
                )
            },
            dismissButton = { DialogDismissButton(strings.cancel, onClick = { confirming = false }) },
        )
    }
}

@Composable
private fun DetailCard(rows: List<Pair<String, String>>) {
    val palette = LocalPalette.current
    Column(
        Modifier
            .fillMaxWidth()
            .background(palette.surface, RoundedCornerShape(16.dp))
            .border(1.dp, palette.border, RoundedCornerShape(16.dp))
            .padding(14.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        for ((label, value) in rows) {
            Row(Modifier.fillMaxWidth()) {
                SelectableText(label, fontSize = 12.sp, color = palette.mutedForeground, modifier = Modifier.weight(1f))
                SelectableText(value, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
            }
        }
    }
}

/** One account action the caller's role may not perform: shown, locked, never tappable. */
@Composable
private fun LockedAccountRow(label: String) {
    val palette = LocalPalette.current
    Row(
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Icon(
            Icons.Filled.Lock,
            contentDescription = null,
            tint = palette.mutedForeground,
            modifier = Modifier.size(16.dp),
        )
        SelectableText(label, fontSize = 13.sp, fontWeight = FontWeight.SemiBold, color = palette.mutedForeground)
    }
}
