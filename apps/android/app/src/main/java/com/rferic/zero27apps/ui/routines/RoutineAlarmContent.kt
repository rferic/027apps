package com.rferic.zero27apps.ui.routines

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.rferic.zero27apps.data.RoutineDto
import com.rferic.zero27apps.ui.icons.AppIcon
import com.rferic.zero27apps.ui.i18n.routineStrings
import com.rferic.zero27apps.ui.theme.LocalPalette

/**
 * The full-screen alarm screen (mockup: time, title or generic with privacy,
 * category chip, notes, actions). Closes back to pending; Done/Not done mark
 * the take for everyone; Snooze is personal and disabled at the limit.
 */
@Composable
fun RoutineAlarmContent(
    routine: RoutineDto?,
    date: String,
    time: String,
    locale: String,
    masked: Boolean,
    myName: String?,
    categoryLabel: String?,
    canSnooze: Boolean,
    onDone: () -> Unit,
    onSkipped: () -> Unit,
    onSnooze: () -> Unit,
    onDismiss: () -> Unit,
) {
    val palette = LocalPalette.current
    val strings = routineStrings(locale)
    val title = if (masked || routine == null) "Routines" else routine.title
    val category = routine?.category ?: "other"
    val notes = routine?.notes?.takeIf { it.isNotBlank() }
    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(palette.background)
            .verticalScroll(rememberScrollState())
            .padding(24.dp)
            .testTag("routine-alarm-screen"),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        Spacer(Modifier.height(18.dp))
        Box(
            modifier = Modifier
                .size(44.dp)
                .background(palette.accent.copy(alpha = 0.14f), RoundedCornerShape(12.dp)),
            contentAlignment = Alignment.Center,
        ) {
            AppIcon(name = "routines-cycle", tint = palette.accent, size = 26.dp)
        }
        Text(
            "Routines",
            fontSize = 13.sp,
            fontWeight = FontWeight.SemiBold,
            letterSpacing = 1.sp,
            color = palette.mutedForeground,
        )
        Text(
            time,
            fontSize = 64.sp,
            fontWeight = FontWeight.Bold,
            color = palette.foreground,
            modifier = Modifier.testTag("routine-alarm-time"),
        )
        if (masked) {
            Text(
                strings.getValue("routinesAlarmGeneric"),
                fontSize = 22.sp,
                fontWeight = FontWeight.SemiBold,
                textAlign = TextAlign.Center,
                color = palette.foreground,
                modifier = Modifier.testTag("routine-alarm-title"),
            )
        } else {
            Text(
                title,
                fontSize = 24.sp,
                fontWeight = FontWeight.Bold,
                textAlign = TextAlign.Center,
                color = palette.foreground,
                modifier = Modifier.testTag("routine-alarm-title"),
            )
            val label = categoryLabel ?: routineCategoryLabel(category, locale)
            RoutineCategoryChip(category = category, label = label)
            if (notes != null) {
                Text(
                    notes,
                    fontSize = 14.sp,
                    textAlign = TextAlign.Center,
                    color = palette.mutedForeground,
                    modifier = Modifier
                        .fillMaxWidth()
                        .background(palette.surface, RoundedCornerShape(12.dp))
                        .border(1.dp, palette.border, RoundedCornerShape(12.dp))
                        .padding(12.dp)
                        .testTag("routine-alarm-notes"),
                )
            }
        }
        if (!myName.isNullOrBlank() && !masked) {
            Text(
                strings.getValue("routinesAlarmActorNote").replace("{name}", myName),
                fontSize = 12.sp,
                textAlign = TextAlign.Center,
                color = palette.mutedForeground,
            )
        }
        Spacer(Modifier.height(12.dp))
        Button(
            onClick = onDone,
            modifier = Modifier
                .fillMaxWidth()
                .heightIn(min = 52.dp)
                .testTag("routine-alarm-done"),
        ) {
            Text(strings.getValue("routinesMarkDone"), fontSize = 16.sp, fontWeight = FontWeight.SemiBold)
        }
        OutlinedButton(
            onClick = onSkipped,
            modifier = Modifier
                .fillMaxWidth()
                .heightIn(min = 52.dp)
                .testTag("routine-alarm-skipped"),
        ) {
            Text(strings.getValue("routinesMarkSkipped"), fontSize = 15.sp)
        }
        OutlinedButton(
            onClick = onSnooze,
            enabled = canSnooze,
            modifier = Modifier
                .fillMaxWidth()
                .heightIn(min = 52.dp)
                .testTag("routine-alarm-snooze"),
        ) {
            Text(
                strings.getValue("routinesSnooze").replace("{minutes}", "10"),
                fontSize = 15.sp,
            )
        }
        TextButton(
            onClick = onDismiss,
            modifier = Modifier
                .heightIn(min = 48.dp)
                .testTag("routine-alarm-close"),
        ) {
            Text(strings.getValue("routinesClose"), color = palette.mutedForeground)
        }
        Spacer(Modifier.height(12.dp))
    }
}
