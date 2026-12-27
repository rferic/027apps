package com.rferic.zero27apps.ui.admin

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.Email
import androidx.compose.material.icons.filled.Info
import androidx.compose.material.icons.filled.Person
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material.icons.filled.Warning
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.rferic.zero27apps.R
import com.rferic.zero27apps.data.AdminInvitationsQuery
import com.rferic.zero27apps.data.AdminUsersQuery
import com.rferic.zero27apps.data.ApiClient
import com.rferic.zero27apps.ui.components.LoadingIndicator
import com.rferic.zero27apps.ui.components.PrivacyEye
import com.rferic.zero27apps.ui.components.SelectableText
import com.rferic.zero27apps.ui.i18n.LocalStrings
import com.rferic.zero27apps.ui.i18n.Strings
import com.rferic.zero27apps.ui.theme.LocalPalette
import java.time.Instant
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope

/**
 * Administración — Centro de mando (dirección A aprobada por el propietario).
 *
 * Responde «¿pasa algo?» en un vistazo: un héroe de estado, las tarjetas de lo
 * que requiere atención y tres grupos (Personas y acceso · Plataforma ·
 * Ajustes) con icono, subtítulo con cifras reales e insignias. Todo sale de
 * endpoints existentes; `GET /maintenance/status` sigue sin tipar y no se pinta.
 *
 * It never decides permissions: the role comes from `/api/v1/me` and the server
 * is the barrier, so a `403` from any endpoint resolves to [AdminAccess.Denied].
 */
@Composable
fun AdminScreen(
    role: String?,
    api: ApiClient,
    onBack: () -> Unit,
    onOpenSection: (AdminSection) -> Unit = {},
    modifier: Modifier = Modifier,
) {
    val palette = LocalPalette.current
    val strings = LocalStrings.current
    var snapshot by remember { mutableStateOf(AdminHome.Snapshot()) }

    LaunchedEffect(role, api) {
        if (!AdminAccess.canOpen(role)) return@LaunchedEffect
        snapshot = AdminHome.Snapshot(loading = true)
        snapshot = coroutineScope {
            val instance = async { runCatching { api.instance() }.getOrNull() }
            val users = async { runCatching { api.adminUsers(AdminUsersQuery(state = "all", limit = 1)) }.getOrNull() }
            val requests = async { runCatching { api.adminInvitationRequests("pending") }.getOrNull() }
            val invitations = async {
                runCatching { api.adminInvitations(AdminInvitationsQuery(status = "pending", limit = 1)) }.getOrNull()
            }
            val modules = async { runCatching { api.adminModules() }.getOrNull() }
            val categories = async { runCatching { api.adminCategories() }.getOrNull() }
            val keys = async { runCatching { api.adminApiKeys() }.getOrNull() }
            val backups = async { runCatching { api.adminBackupOverview() }.getOrNull() }
            val connectors = async { runCatching { api.adminAiConnectors() }.getOrNull() }
            val settings = async { runCatching { api.adminSettingCategories() }.getOrNull() }

            val instanceValue = instance.await()
            val usersValue = users.await()
            val requestsValue = requests.await()
            val invitationsValue = invitations.await()
            val modulesValue = modules.await()
            val categoriesValue = categories.await()
            val keysValue = keys.await()
            val backupsValue = backups.await()
            val connectorsValue = connectors.await()
            val settingsValue = settings.await()

            AdminHome.Snapshot(
                loading = false,
                version = instanceValue?.version,
                members = usersValue?.total,
                activeMembers = usersValue?.activeTotal,
                pendingInvitations = invitationsValue?.total,
                pendingRequests = requestsValue.orEmpty(),
                requestsLoaded = requestsValue != null,
                categories = categoriesValue?.size,
                modulesActive = modulesValue?.modules?.count { it.state == "active" },
                modulesTotal = modulesValue?.modules?.size,
                keys = keysValue,
                backups = backupsValue,
                backupsLoaded = backupsValue != null,
                connectors = connectorsValue.orEmpty(),
                connectorsLoaded = connectorsValue != null,
                settingCategories = settingsValue,
            )
        }
    }

    AdminFrame(modifier = modifier) {
        Row(
            modifier = Modifier.fillMaxWidth().padding(start = 4.dp, end = 8.dp, top = 4.dp, bottom = 4.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            IconButton(onClick = onBack) {
                Icon(
                    Icons.AutoMirrored.Filled.ArrowBack,
                    contentDescription = strings.back,
                    tint = palette.foreground,
                )
            }
            Column(Modifier.weight(1f)) {
                SelectableText(strings.admin, fontSize = 18.sp, fontWeight = FontWeight.SemiBold)
                SelectableText(
                    strings.adminSubtitle,
                    fontSize = 11.sp,
                    color = palette.mutedForeground,
                )
            }
            if (AdminAccess.canOpen(role)) AdminRolePill(role)
            PrivacyEye()
        }

        when (val access = AdminAccess.state(role)) {
            AdminAccess.State.Loading -> SelectableText(
                strings.adminLoading,
                color = palette.mutedForeground,
                modifier = Modifier.padding(20.dp),
            )

            AdminAccess.State.Denied -> Column(
                modifier = Modifier.fillMaxSize().padding(24.dp),
                verticalArrangement = Arrangement.Center,
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                Box(
                    Modifier.size(52.dp).clip(RoundedCornerShape(16.dp)).background(palette.muted),
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(
                        Icons.Filled.Warning,
                        contentDescription = null,
                        tint = palette.mutedForeground,
                        modifier = Modifier.size(26.dp),
                    )
                }
                SelectableText(
                    strings.adminNoAccess,
                    fontSize = 16.sp,
                    fontWeight = FontWeight.SemiBold,
                    modifier = Modifier.padding(top = 12.dp),
                )
                SelectableText(
                    strings.adminNoAccessNote,
                    fontSize = 12.sp,
                    color = palette.mutedForeground,
                    modifier = Modifier.padding(top = 6.dp),
                )
            }

            is AdminAccess.State.Ready -> ControlCenter(
                role = role,
                snapshot = snapshot,
                strings = strings,
                onOpenSection = onOpenSection,
            )
        }
    }
}

@Composable
private fun AdminRolePill(role: String?) {
    val palette = LocalPalette.current
    val strings = LocalStrings.current
    val label = adminRoleLabel(role.orEmpty(), strings)
    val shape = RoundedCornerShape(999.dp)
    Box(
        Modifier
            .padding(start = 6.dp)
            .background(palette.accent.copy(alpha = 0.13f), shape)
            .border(1.dp, palette.accent.copy(alpha = 0.38f), shape)
            .padding(horizontal = 10.dp, vertical = 4.dp),
    ) {
        SelectableText(label, fontSize = 11.sp, fontWeight = FontWeight.SemiBold, color = palette.foreground)
    }
}

@Composable
private fun ControlCenter(
    role: String?,
    snapshot: AdminHome.Snapshot,
    strings: Strings,
    onOpenSection: (AdminSection) -> Unit,
) {
    val palette = LocalPalette.current
    val now = remember(snapshot) { Instant.now() }
    val alerts = AdminHome.alerts(snapshot, strings, now)
    val tone = AdminHome.heroTone(snapshot, alerts)
    val placeholder = if (snapshot.loading) "…" else "—"

    Column(
        Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 16.dp)
            .padding(top = 12.dp, bottom = 24.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        HeroCard(tone = tone, snapshot = snapshot, alerts = alerts, strings = strings)

        if (alerts.isNotEmpty()) {
            SectionCaption(strings.adminNeedsAttention)
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                alerts.forEach { alert ->
                    AlertCard(alert = alert, onClick = { onOpenSection(alert.section) })
                }
            }
        }

        HomeGroup(title = strings.adminGroupPeople) {
            HomeRow(
                icon = { Icon(Icons.Filled.Person, contentDescription = null, tint = palette.accent, modifier = Modifier.size(20.dp)) },
                title = strings.adminPeople,
                subtitle = AdminHome.peopleLine(snapshot, strings) ?: placeholder,
                onClick = { onOpenSection(AdminSection.PEOPLE) },
            )
            RowDivider()
            HomeRow(
                icon = { Icon(Icons.Filled.Email, contentDescription = null, tint = palette.accent, modifier = Modifier.size(20.dp)) },
                title = strings.adminInvitations,
                subtitle = AdminHome.invitationsLine(snapshot, strings) ?: placeholder,
                badge = snapshot.pendingInvitations?.takeIf { it > 0 }?.toString(),
                onClick = { onOpenSection(AdminSection.INVITATIONS) },
            )
            RowDivider()
            val pendingRequests = snapshot.pendingRequests.size
            HomeRow(
                icon = {
                    Icon(
                        painterResource(R.drawable.ic_admin_inbox),
                        contentDescription = null,
                        tint = palette.accent,
                        modifier = Modifier.size(20.dp),
                    )
                },
                title = strings.adminRequests,
                subtitle = AdminHome.requestsLine(snapshot, strings) ?: placeholder,
                badge = if (snapshot.requestsLoaded && pendingRequests > 0) pendingRequests.toString() else null,
                badgeWarning = true,
                onClick = { onOpenSection(AdminSection.REQUESTS) },
            )
            RowDivider()
            HomeRow(
                icon = {
                    Icon(
                        painterResource(R.drawable.ic_admin_tag),
                        contentDescription = null,
                        tint = palette.accent,
                        modifier = Modifier.size(20.dp),
                    )
                },
                title = strings.adminAccess,
                subtitle = AdminHome.accessLine(snapshot, strings) ?: placeholder,
                onClick = { onOpenSection(AdminSection.ACCESS) },
            )
        }

        HomeGroup(title = strings.adminGroupPlatform) {
            HomeRow(
                icon = {
                    Icon(
                        painterResource(R.drawable.ic_admin_box),
                        contentDescription = null,
                        tint = palette.accent,
                        modifier = Modifier.size(20.dp),
                    )
                },
                title = strings.adminModules,
                subtitle = AdminHome.modulesLine(snapshot, strings) ?: placeholder,
                onClick = { onOpenSection(AdminSection.MODULES) },
            )
            RowDivider()
            HomeRow(
                icon = {
                    Icon(
                        painterResource(R.drawable.ic_admin_db),
                        contentDescription = null,
                        tint = palette.accent,
                        modifier = Modifier.size(20.dp),
                    )
                },
                title = strings.adminBackups,
                subtitle = AdminHome.backupsLine(snapshot, strings, now) ?: placeholder,
                badge = AdminHome.backupBadge(snapshot, strings, now),
                badgeWarning = true,
                onClick = { onOpenSection(AdminSection.BACKUPS) },
            )
            RowDivider()
            val issueCount = if (snapshot.connectorsLoaded) AdminHome.aiIssues(snapshot.connectors).size else 0
            HomeRow(
                icon = {
                    Icon(
                        painterResource(R.drawable.ic_admin_spark),
                        contentDescription = null,
                        tint = palette.accent,
                        modifier = Modifier.size(20.dp),
                    )
                },
                title = strings.adminAi,
                subtitle = AdminHome.aiLine(snapshot, strings) ?: placeholder,
                badge = if (issueCount > 0) issueCount.toString() else null,
                badgeWarning = true,
                onClick = { onOpenSection(AdminSection.AI) },
            )
            RowDivider()
            HomeRow(
                icon = {
                    Icon(
                        painterResource(R.drawable.ic_admin_key),
                        contentDescription = null,
                        tint = palette.accent,
                        modifier = Modifier.size(20.dp),
                    )
                },
                title = strings.adminKeys,
                subtitle = AdminHome.keysLine(snapshot, strings, now) ?: placeholder,
                onClick = { onOpenSection(AdminSection.KEYS) },
            )
        }

        HomeGroup(title = strings.settings) {
            HomeRow(
                icon = { Icon(Icons.Filled.Settings, contentDescription = null, tint = palette.accent, modifier = Modifier.size(20.dp)) },
                title = strings.adminSettings,
                subtitle = AdminHome.settingsLine(snapshot, strings, role) ?: placeholder,
                onClick = { onOpenSection(AdminSection.SETTINGS) },
            )
        }
    }
}

@Composable
private fun SectionCaption(text: String) {
    SelectableText(
        text,
        modifier = Modifier.padding(start = 4.dp, top = 2.dp),
        fontSize = 11.sp,
        fontWeight = FontWeight.Bold,
        letterSpacing = 0.6.sp,
        color = LocalPalette.current.mutedForeground,
    )
}

@Composable
private fun HeroCard(
    tone: AdminHome.HeroTone,
    snapshot: AdminHome.Snapshot,
    alerts: List<AdminHome.Alert>,
    strings: Strings,
) {
    val palette = LocalPalette.current
    val accent = when (tone) {
        AdminHome.HeroTone.CHECKING -> palette.accent
        AdminHome.HeroTone.OK -> palette.success
        AdminHome.HeroTone.WARNING -> palette.warning
        AdminHome.HeroTone.UNKNOWN -> palette.mutedForeground
    }
    val shape = RoundedCornerShape(18.dp)
    val title = AdminHome.heroTitle(snapshot, alerts, strings)
    val note = AdminHome.heroNote(tone, strings)
    Column(
        Modifier
            .fillMaxWidth()
            .clip(shape)
            .background(Brush.linearGradient(listOf(accent.copy(alpha = 0.14f), palette.surface)))
            .border(1.dp, accent.copy(alpha = 0.36f), shape)
            .padding(14.dp),
    ) {
        Row(verticalAlignment = Alignment.Top, horizontalArrangement = Arrangement.spacedBy(11.dp)) {
            Box(
                Modifier.size(42.dp).clip(RoundedCornerShape(13.dp)).background(accent.copy(alpha = 0.14f)),
                contentAlignment = Alignment.Center,
            ) {
                when (tone) {
                    AdminHome.HeroTone.CHECKING -> LoadingIndicator(size = 22.dp, color = accent, strokeWidth = 2.dp)
                    AdminHome.HeroTone.OK -> Icon(
                        Icons.Filled.CheckCircle,
                        contentDescription = null,
                        tint = accent,
                        modifier = Modifier.size(24.dp),
                    )
                    AdminHome.HeroTone.WARNING -> Icon(
                        Icons.Filled.Warning,
                        contentDescription = null,
                        tint = accent,
                        modifier = Modifier.size(24.dp),
                    )
                    AdminHome.HeroTone.UNKNOWN -> Icon(
                        Icons.Filled.Info,
                        contentDescription = null,
                        tint = accent,
                        modifier = Modifier.size(24.dp),
                    )
                }
            }
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                SelectableText(title, fontSize = 16.sp, fontWeight = FontWeight.Bold)
                if (note.isNotBlank()) {
                    SelectableText(note, fontSize = 12.sp, color = palette.mutedForeground)
                }
                HeroChips(snapshot = snapshot, strings = strings)
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun HeroChips(snapshot: AdminHome.Snapshot, strings: Strings) {
    val version = snapshot.version?.takeIf { it.isNotBlank() }
    val overview = snapshot.backups?.takeIf { snapshot.backupsLoaded }
    if (version == null && overview == null) return
    FlowRow(
        modifier = Modifier.padding(top = 5.dp),
        horizontalArrangement = Arrangement.spacedBy(6.dp),
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        if (version != null) HeroChip("v$version")
        if (overview != null) {
            val state = if (overview.maintenance) strings.adminBackupOn else strings.adminBackupOff
            HeroChip("${strings.adminBackupMaintenance}: $state")
        }
    }
}

@Composable
private fun HeroChip(text: String) {
    val palette = LocalPalette.current
    val shape = RoundedCornerShape(999.dp)
    Box(
        Modifier
            .background(palette.surface.copy(alpha = 0.72f), shape)
            .border(1.dp, palette.border, shape)
            .padding(horizontal = 8.dp, vertical = 2.dp),
    ) {
        SelectableText(text, fontSize = 11.sp, fontWeight = FontWeight.Medium, color = palette.mutedForeground)
    }
}

@Composable
private fun AlertCard(alert: AdminHome.Alert, onClick: () -> Unit) {
    val palette = LocalPalette.current
    val shape = RoundedCornerShape(16.dp)
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .defaultMinSize(minHeight = 64.dp)
            .clip(shape)
            .clickable(role = Role.Button, onClick = onClick)
            .background(palette.warning.copy(alpha = 0.10f), shape)
            .border(1.dp, palette.warning.copy(alpha = 0.38f), shape)
            .padding(12.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(11.dp),
    ) {
        Box(
            Modifier.size(38.dp).clip(RoundedCornerShape(12.dp)).background(palette.warning.copy(alpha = 0.14f)),
            contentAlignment = Alignment.Center,
        ) {
            Icon(
                Icons.Filled.Warning,
                contentDescription = null,
                tint = palette.warning,
                modifier = Modifier.size(20.dp),
            )
        }
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(1.dp)) {
            Text(alert.title, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
            Text(alert.note, fontSize = 12.sp, color = palette.mutedForeground)
        }
        Icon(
            Icons.AutoMirrored.Filled.KeyboardArrowRight,
            contentDescription = null,
            tint = palette.mutedForeground,
            modifier = Modifier.size(20.dp),
        )
    }
}

@Composable
private fun HomeGroup(title: String, content: @Composable ColumnScope.() -> Unit) {
    val palette = LocalPalette.current
    val shape = RoundedCornerShape(16.dp)
    SectionCaption(title)
    Column(
        Modifier
            .padding(top = 2.dp)
            .fillMaxWidth()
            .background(palette.surface, shape)
            .border(1.dp, palette.border, shape),
        content = content,
    )
}

@Composable
private fun RowDivider() {
    HorizontalDivider(thickness = 1.dp, color = LocalPalette.current.border)
}

@Composable
private fun HomeRow(
    icon: @Composable () -> Unit,
    title: String,
    subtitle: String,
    onClick: () -> Unit,
    badge: String? = null,
    badgeWarning: Boolean = false,
) {
    val palette = LocalPalette.current
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .defaultMinSize(minHeight = 60.dp)
            .clickable(role = Role.Button, onClick = onClick)
            .padding(horizontal = 12.dp, vertical = 9.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(11.dp),
    ) {
        Box(
            Modifier.size(38.dp).clip(RoundedCornerShape(12.dp)).background(palette.accent.copy(alpha = 0.13f)),
            contentAlignment = Alignment.Center,
        ) {
            icon()
        }
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(1.dp)) {
            Text(title, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
            Text(subtitle, fontSize = 12.sp, color = palette.mutedForeground)
        }
        if (badge != null) {
            val tone = if (badgeWarning) palette.warning else palette.accent
            Box(
                Modifier
                    .clip(RoundedCornerShape(999.dp))
                    .background(tone.copy(alpha = 0.14f), RoundedCornerShape(999.dp))
                    .padding(horizontal = 8.dp, vertical = 2.dp),
            ) {
                Text(badge, fontSize = 11.sp, fontWeight = FontWeight.Bold, color = tone)
            }
        }
        Icon(
            Icons.AutoMirrored.Filled.KeyboardArrowRight,
            contentDescription = null,
            tint = palette.mutedForeground,
            modifier = Modifier.size(20.dp),
        )
    }
}
