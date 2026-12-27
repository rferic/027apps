package com.rferic.zero27apps.ui.papers

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.rferic.zero27apps.ui.components.SelectableText
import com.rferic.zero27apps.ui.i18n.LocalStrings
import com.rferic.zero27apps.ui.screens.paperLinkStatusLabel
import com.rferic.zero27apps.ui.screens.paperNormalizeAlertDays
import com.rferic.zero27apps.ui.screens.paperReminderDayLabel
import com.rferic.zero27apps.ui.theme.LocalPalette

/**
 * Read-only summary of a document's alerts: whether the expiry notice is on
 * or off, the event link state and, when on, the configured reminder days as
 * read-only chips. Editing the switch or the days lives only in the
 * create/edit form.
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun PaperAlertsSummary(
    alertsEnabled: Boolean,
    alertDays: List<Int>,
    linkStatus: String?,
    notificationsBlocked: Boolean,
    onOpenNotificationSettings: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val strings = LocalStrings.current
    val palette = LocalPalette.current
    val status = paperLinkStatusLabel(linkStatus, strings)
        ?.takeIf { linkStatus != "offered" }
    Column(
        modifier = modifier.testTag("paper-detail-alerts"),
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            SelectableText(
                strings.paperAlerts,
                fontSize = 14.sp,
                fontWeight = FontWeight.SemiBold,
                color = palette.foreground,
            )
            SelectableText(
                if (alertsEnabled) strings.paperAlertsOn else strings.paperAlertsOff,
                fontSize = 12.sp,
                fontWeight = FontWeight.SemiBold,
                color = if (alertsEnabled) palette.accent else palette.mutedForeground,
                modifier = Modifier.testTag("paper-detail-alerts-state"),
            )
        }
        SelectableText(
            strings.paperCreateEventHelp,
            fontSize = 11.sp,
            color = palette.mutedForeground,
            modifier = Modifier.testTag("paper-alerts-help"),
        )
        if (alertsEnabled) {
            SelectableText(
                strings.paperReminders,
                fontSize = 12.sp,
                fontWeight = FontWeight.SemiBold,
                color = palette.foreground,
                modifier = Modifier.testTag("paper-detail-reminders-title"),
            )
            FlowRow(
                horizontalArrangement = Arrangement.spacedBy(6.dp),
                verticalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                paperNormalizeAlertDays(alertDays).forEach { day ->
                    Text(
                        paperReminderDayLabel(day, strings),
                        fontSize = 11.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = palette.foreground,
                        modifier = Modifier
                            .background(
                                palette.accent.copy(alpha = 0.13f),
                                RoundedCornerShape(999.dp),
                            )
                            .padding(horizontal = 10.dp, vertical = 4.dp)
                            .testTag("paper-detail-reminder-$day"),
                    )
                }
            }
        }
        status?.let { label ->
            SelectableText(
                label,
                fontSize = 11.sp,
                color = palette.mutedForeground,
                modifier = Modifier.testTag("paper-detail-link-status"),
            )
        }
        if (linkStatus == "dismissed") {
            SelectableText(
                strings.paperEventDismissedHint,
                fontSize = 11.sp,
                color = palette.mutedForeground,
                modifier = Modifier.testTag("paper-detail-dismissed-hint"),
            )
        }
        if (alertsEnabled && notificationsBlocked) {
            SelectableText(
                strings.notificationsPermissionBlocked,
                fontSize = 11.sp,
                color = palette.warning,
                modifier = Modifier.testTag("paper-alerts-notifications-blocked"),
            )
            TextButton(onClick = onOpenNotificationSettings) {
                Text(strings.notificationsOpenSettings)
            }
        }
    }
}
