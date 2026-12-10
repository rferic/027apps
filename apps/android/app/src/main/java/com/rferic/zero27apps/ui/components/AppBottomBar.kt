package com.rferic.zero27apps.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Home
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.rferic.zero27apps.ui.theme.LocalPalette
import com.rferic.zero27apps.ui.theme.Palette

/**
 * The app's three-tab bar.
 *
 * Material's `NavigationBar` paints its indicator behind the icon only, so the
 * selected pill never contained the label. This paints the pill around icon and
 * label together, keeps the palette and the 11 sp label the bar already used,
 * and keeps the accessibility contract: each item is a `Role.Tab` in a
 * `selectableGroup`, so a screen reader still reads the selected one as
 * selected (and the label belongs to it).
 */
@Composable
fun AppBottomBar(
    selected: Int,
    homeLabel: String,
    modulesLabel: String,
    settingsLabel: String,
    onSelect: (Int) -> Unit,
    modifier: Modifier = Modifier,
    palette: Palette = LocalPalette.current,
) {
    Row(
        modifier = modifier
            .fillMaxWidth()
            .background(palette.surface)
            .navigationBarsPadding()
            .selectableGroup()
            .padding(horizontal = 12.dp, vertical = 8.dp),
        horizontalArrangement = Arrangement.spacedBy(6.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        BottomBarItem(
            selected = selected == 0,
            label = homeLabel,
            palette = palette,
            onClick = { onSelect(0) },
        ) { tint ->
            Icon(
                Icons.Filled.Home,
                contentDescription = null,
                tint = tint,
                modifier = Modifier.size(22.dp),
            )
        }
        BottomBarItem(
            selected = selected == 1,
            label = modulesLabel,
            palette = palette,
            onClick = { onSelect(1) },
        ) { tint -> GridIcon(tint = tint, modifier = Modifier.size(20.dp)) }
        BottomBarItem(
            selected = selected == 2,
            label = settingsLabel,
            palette = palette,
            onClick = { onSelect(2) },
        ) { tint ->
            Icon(
                Icons.Filled.Settings,
                contentDescription = null,
                tint = tint,
                modifier = Modifier.size(22.dp),
            )
        }
    }
}

@Composable
private fun RowScope.BottomBarItem(
    selected: Boolean,
    label: String,
    palette: Palette,
    onClick: () -> Unit,
    icon: @Composable (Color) -> Unit,
) {
    Row(
        modifier = Modifier
            .weight(1f)
            .heightIn(min = 48.dp)
            .clip(RoundedCornerShape(50))
            .background(if (selected) palette.muted else Color.Transparent)
            .selectable(selected = selected, role = Role.Tab, onClick = onClick)
            .padding(horizontal = 6.dp, vertical = 6.dp),
        horizontalArrangement = Arrangement.Center,
        verticalAlignment = Alignment.CenterVertically,
    ) {
        icon(if (selected) palette.accent else palette.mutedForeground)
        Spacer(Modifier.size(6.dp))
        Text(
            label,
            fontSize = 11.sp,
            color = if (selected) palette.accent else palette.mutedForeground,
            fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Normal,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
    }
}
