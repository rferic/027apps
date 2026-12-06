package com.rferic.zero27apps.ui.admin

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Scaffold
import androidx.compose.material3.ScaffoldDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.rferic.zero27apps.data.ApiException
import com.rferic.zero27apps.ui.i18n.Strings
import com.rferic.zero27apps.ui.theme.LocalPalette

/**
 * The few pieces every Administration screen shares, so a chip, a role label or
 * a `403` never looks different from one block to the next.
 */

/** Semantics tag of the frame's content, the hook the inset regression test reads. */
internal const val AdminFrameTag = "admin-frame"

/**
 * The frame of every Administration screen. The section mounts outside the shell
 * (it replaces it while open), so it gets Material3's [Scaffold] —the same one
 * the shell uses— instead of a hand-computed padding: its own header then sits
 * below the status bar and its actions stay tappable on edge-to-edge devices.
 */
@Composable
internal fun AdminFrame(
    modifier: Modifier = Modifier,
    contentWindowInsets: WindowInsets = ScaffoldDefaults.contentWindowInsets,
    content: @Composable ColumnScope.() -> Unit,
) {
    Scaffold(containerColor = Color.Transparent, contentWindowInsets = contentWindowInsets) { padding ->
        Column(
            modifier = modifier
                .fillMaxSize()
                .padding(padding)
                .testTag(AdminFrameTag),
            content = content,
        )
    }
}

/**
 * One setting: label and value on the first line, help underneath at full width.
 * The value used to sit beside a multi-line help, so a long description wrapped
 * around it and the two met; neither the instance nor the module settings can
 * regress to that shape.
 */
@Composable
internal fun AdminSettingRow(
    label: String,
    help: String?,
    value: String,
    enabled: Boolean,
    onClick: () -> Unit,
) {
    val palette = LocalPalette.current
    Column(
        Modifier
            .fillMaxWidth()
            .clickable(enabled = enabled, onClick = onClick)
            .background(palette.surface, RoundedCornerShape(14.dp))
            .border(1.dp, palette.border, RoundedCornerShape(14.dp))
            .padding(12.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(
                label,
                modifier = Modifier.weight(1f),
                fontSize = 13.sp,
                fontWeight = FontWeight.Medium,
            )
            Text(
                value,
                modifier = Modifier.padding(start = 12.dp),
                fontSize = 11.sp,
                color = palette.mutedForeground,
            )
        }
        if (!help.isNullOrBlank()) {
            Text(
                help,
                modifier = Modifier.padding(top = 2.dp),
                fontSize = 10.sp,
                color = palette.mutedForeground,
            )
        }
    }
}

/** A filter chip: selected is a different surface and weight, not only colour. */
@Composable
internal fun AdminChip(label: String, selected: Boolean, onClick: () -> Unit) {
    val palette = LocalPalette.current
    Text(
        label,
        fontSize = 11.sp,
        fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Normal,
        color = if (selected) palette.accent else palette.mutedForeground,
        modifier = Modifier
            .clickable(onClick = onClick)
            .background(if (selected) palette.successSubtle else palette.surface, RoundedCornerShape(999.dp))
            .border(1.dp, if (selected) palette.accent else palette.border, RoundedCornerShape(999.dp))
            .padding(horizontal = 10.dp, vertical = 6.dp),
    )
}

/** A row of chips that can wrap is a Row with scrolling in this app; see screens. */
@Composable
internal fun AdminRow(content: @Composable () -> Unit) {
    Row(Modifier.fillMaxWidth()) { content() }
}

internal fun adminRoleLabel(role: String, strings: Strings): String = when (People.roleLabelKey(role)) {
    "adminRoleSuper" -> strings.adminRoleSuper
    "adminRoleAdmin" -> strings.adminRoleAdmin
    else -> strings.adminRoleUser
}

internal fun adminInvitationStatusLabel(status: String, strings: Strings): String =
    when (Invitations.statusKey(status)) {
        "adminStatusUsed" -> strings.adminStatusUsed
        "adminStatusExpired" -> strings.adminStatusExpired
        "adminStatusRevoked" -> strings.adminStatusRevoked
        else -> strings.adminStatusPending
    }

/**
 * What the screen shows for a failed call.
 *
 * `403 insufficient_scope` is the only 403 that means "no access": the API also
 * answers `403 not_available` when a feature has no provider configured (the
 * backups credential check), and telling the administrator they lack permission
 * hid the real cause. Domain codes are mapped; anything else keeps its code,
 * never a raw stack message.
 */
internal fun adminMessage(error: Throwable, strings: Strings): String = when (error) {
    is ApiException -> when {
        error.status == 403 && error.code == "insufficient_scope" -> strings.adminNoAccess
        error.code == "not_available" -> strings.adminNotAvailable
        else -> error.code
    }
    else -> error.message ?: strings.adminNoAccess
}
