package com.rferic.zero27apps.ui.admin

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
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
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.rferic.zero27apps.data.ApiClient
import com.rferic.zero27apps.ui.i18n.LocalStrings
import com.rferic.zero27apps.ui.theme.LocalPalette

/**
 * Inicio de Administración: «¿pasa algo?» en un vistazo — versión, personas,
 * módulos y peticiones pendientes — y cuatro atajos a los bloques.
 *
 * Deliberadamente **no** enseña `GET /maintenance/status`: su respuesta no está
 * tipada en el contrato (arrays polimórficos), y adivinar su forma para pintar
 * una tarjeta sería inventar. Se añadirá cuando el contrato declare el shape.
 */
@Composable
fun AdminHomeScreen(
    api: ApiClient,
    onOpenSection: (AdminSection) -> Unit,
    onBack: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val palette = LocalPalette.current
    val strings = LocalStrings.current

    var version by remember { mutableStateOf("") }
    var people by remember { mutableStateOf<Int?>(null) }
    var modules by remember { mutableStateOf<Int?>(null) }
    var pending by remember { mutableStateOf<Int?>(null) }

    LaunchedEffect(Unit) {
        runCatching { api.instance() }.onSuccess { version = it.version }
        runCatching { api.adminUsers(com.rferic.zero27apps.data.AdminUsersQuery(state = "active", limit = 1)) }.onSuccess { people = it.total }
        runCatching { api.adminModules() }.onSuccess { modules = it.modules.size }
        runCatching { api.adminInvitationRequests("pending") }.onSuccess { pending = it.size }
    }

    AdminFrame(modifier = modifier) {
        Row(
            modifier = Modifier.fillMaxWidth().padding(start = 4.dp, end = 16.dp, top = 4.dp, bottom = 4.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            IconButton(onClick = onBack) {
                Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = strings.back, tint = palette.foreground)
            }
            Column(Modifier.weight(1f)) {
                Text(strings.admin, fontSize = 18.sp, fontWeight = FontWeight.SemiBold)
                Text(strings.adminSubtitle, fontSize = 11.sp, color = palette.mutedForeground)
            }
        }

        Column(
            Modifier
                .fillMaxSize()
                .verticalScroll(rememberScrollState())
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                Stat(strings.adminOverviewPeople, people?.toString() ?: "…", Modifier.weight(1f))
                Stat(strings.adminOverviewModules, modules?.toString() ?: "…", Modifier.weight(1f))
            }
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                Stat(strings.adminOverviewRequests, pending?.toString() ?: "…", Modifier.weight(1f))
                Stat(strings.adminOverviewVersion, version.ifBlank { "…" }, Modifier.weight(1f))
            }

            Text(strings.adminInviteNew, fontSize = 11.sp, fontWeight = FontWeight.SemiBold)
            Shortcut(strings.adminInvitations) { onOpenSection(AdminSection.INVITATIONS) }
            Shortcut(strings.adminPeople) { onOpenSection(AdminSection.PEOPLE) }
            Shortcut(strings.adminModules) { onOpenSection(AdminSection.MODULES) }
            Shortcut(strings.adminAi) { onOpenSection(AdminSection.AI) }
            Shortcut(strings.adminRequests) { onOpenSection(AdminSection.REQUESTS) }
        }
    }
}

@Composable
private fun Stat(label: String, value: String, modifier: Modifier = Modifier) {
    val palette = LocalPalette.current
    Column(
        modifier
            .background(palette.surface, RoundedCornerShape(14.dp))
            .border(1.dp, palette.border, RoundedCornerShape(14.dp))
            .padding(12.dp),
    ) {
        Text(value, fontSize = 20.sp, fontWeight = FontWeight.Bold)
        Text(label, fontSize = 10.sp, color = palette.mutedForeground)
    }
}

@Composable
private fun Shortcut(label: String, onClick: () -> Unit) {
    val palette = LocalPalette.current
    Row(
        Modifier
            .fillMaxWidth()
            .clickable(onClick = onClick)
            .background(palette.surface, RoundedCornerShape(14.dp))
            .border(1.dp, palette.border, RoundedCornerShape(14.dp))
            .padding(14.dp),
    ) {
        Text(label, fontSize = 13.sp, fontWeight = FontWeight.Medium)
    }
}
