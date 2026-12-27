package com.rferic.zero27apps.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.rferic.zero27apps.ui.theme.LocalPalette

/**
 * The app's canonical select field, shared by screens that choose a value from
 * a list: a small label above a rounded field showing the current value and a
 * downward marker, matching [com.rferic.zero27apps.ui.screens.FinancesSelectField].
 * Tapping opens whatever choice surface the caller wires through [onClick];
 * the touch target stays at least 44 dp and follows the light/dark palette.
 */
@Composable
fun AppSelectField(
    label: String,
    value: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    valueColor: Color? = null,
    testTag: String? = null,
    leading: (@Composable () -> Unit)? = null,
) {
    val palette = LocalPalette.current
    val tone = if (enabled) palette.foreground else palette.mutedForeground
    Column(modifier = modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Text(
            label,
            fontSize = 11.sp,
            fontWeight = FontWeight.SemiBold,
            color = palette.mutedForeground,
        )
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .heightIn(min = 44.dp)
                .background(palette.muted, RoundedCornerShape(10.dp))
                .border(1.dp, palette.border, RoundedCornerShape(10.dp))
                .clickable(enabled = enabled, role = Role.DropdownList, onClick = onClick)
                .then(if (testTag != null) Modifier.testTag(testTag) else Modifier)
                .padding(horizontal = 12.dp, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            if (leading != null) leading()
            Text(
                value,
                fontSize = 13.sp,
                fontWeight = FontWeight.Normal,
                color = valueColor ?: tone,
                modifier = Modifier.weight(1f),
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
            if (enabled) {
                Text("▾", fontSize = 13.sp, color = palette.mutedForeground)
            } else {
                Text("✓", fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = palette.mutedForeground)
            }
        }
    }
}
