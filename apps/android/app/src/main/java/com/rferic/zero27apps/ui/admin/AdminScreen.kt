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
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.rferic.zero27apps.ui.components.PrivacyEye
import com.rferic.zero27apps.ui.i18n.LocalStrings
import com.rferic.zero27apps.ui.theme.LocalPalette

/**
 * The Administración section: the single place where an administrator manages
 * the instance from the phone. This screen is the foundation — it renders the
 * approved section list and the honest states; each block fills in its task
 * (04 to 11 of sprint 21).
 *
 * It never decides permissions: the role comes from `/api/v1/me` and the server
 * is the barrier, so a `403` from any endpoint resolves to [State.Denied].
 */
@Composable
fun AdminScreen(
    role: String?,
    onBack: () -> Unit,
    onOpenSection: (AdminSection) -> Unit = {},
    modifier: Modifier = Modifier,
) {
    val palette = LocalPalette.current
    val strings = LocalStrings.current
    // Los bloques llegan con sus tareas (04–11); hasta entonces la sección
    // responde con la verdad en vez de abrir una pantalla vacía.
    var notice by rememberSaveable { mutableStateOf(false) }

    Column(modifier = modifier.fillMaxSize()) {
        Row(
            modifier = Modifier.fillMaxWidth().padding(start = 4.dp, end = 16.dp, top = 4.dp, bottom = 4.dp),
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
                Text(strings.admin, fontSize = 18.sp, fontWeight = FontWeight.SemiBold)
                Text(
                    strings.adminSubtitle,
                    fontSize = 11.sp,
                    color = palette.mutedForeground,
                )
            }
            PrivacyEye()
        }

        when (val state = AdminAccess.state(role)) {
            AdminAccess.State.Loading -> Text(
                strings.adminLoading,
                color = palette.mutedForeground,
                modifier = Modifier.padding(20.dp),
            )

            AdminAccess.State.Denied -> Column(
                modifier = Modifier.fillMaxSize().padding(24.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                Text(strings.adminNoAccess, fontSize = 16.sp, fontWeight = FontWeight.SemiBold)
                Text(
                    strings.adminNoAccessNote,
                    fontSize = 12.sp,
                    color = palette.mutedForeground,
                )
            }

            is AdminAccess.State.Ready -> Column(
                modifier = Modifier
                    .fillMaxSize()
                    .verticalScroll(rememberScrollState())
                    .padding(start = 16.dp, end = 16.dp, bottom = 24.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                for (section in state.sections) {
                    SectionRow(
                        title = sectionTitle(section, strings),
                        // The lock is a badge, never a dead row: a plain admin opens
                        // Settings and finds only the sections their role may edit.
                        locked = section == AdminSection.SETTINGS && !AdminAccess.canEditSecurity(role),
                        onClick = {
                            when (section) {
                                AdminSection.PEOPLE,
                                AdminSection.INVITATIONS,
                                AdminSection.MODULES,
                                AdminSection.ACCESS,
                                AdminSection.KEYS,
                                AdminSection.SETTINGS,
                                AdminSection.HOME,
                                AdminSection.REQUESTS,
                                -> onOpenSection(section)
                                else -> notice = true
                            }
                        },
                    )
                }
                if (notice) {
                    Text(
                        strings.actionSoon,
                        fontSize = 12.sp,
                        color = palette.mutedForeground,
                        modifier = Modifier.padding(8.dp),
                    )
                }
            }
        }
    }
}

/**
 * The label of a block. Settings carries a second line when the role cannot
 * edit its `security` section, which is the only per-role difference inside the
 * list.
 */
@Composable
private fun sectionTitle(section: AdminSection, strings: com.rferic.zero27apps.ui.i18n.Strings): String =
    when (section) {
        AdminSection.HOME -> strings.adminHome
        AdminSection.PEOPLE -> strings.adminPeople
        AdminSection.INVITATIONS -> strings.adminInvitations
        AdminSection.MODULES -> strings.adminModules
        AdminSection.ACCESS -> strings.adminAccess
        AdminSection.KEYS -> strings.adminKeys
        AdminSection.BACKUPS -> strings.adminBackups
        AdminSection.SETTINGS -> strings.adminSettings
        AdminSection.REQUESTS -> strings.adminRequests
    }

@Composable
private fun SectionRow(
    title: String,
    locked: Boolean,
    onClick: () -> Unit,
) {
    val palette = LocalPalette.current
    val strings = LocalStrings.current
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clickable(onClick = onClick)
            .background(palette.surface, RoundedCornerShape(16.dp))
            .border(1.dp, palette.border, RoundedCornerShape(16.dp))
            .padding(16.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(
            title,
            fontSize = 14.sp,
            fontWeight = FontWeight.SemiBold,
            color = palette.foreground,
            modifier = Modifier.weight(1f),
        )
        if (locked) {
            Text(strings.adminSecurityLocked, fontSize = 10.sp, color = palette.mutedForeground)
        }
        Icon(
            Icons.AutoMirrored.Filled.KeyboardArrowRight,
            contentDescription = null,
            tint = palette.mutedForeground,
        )
    }
}
