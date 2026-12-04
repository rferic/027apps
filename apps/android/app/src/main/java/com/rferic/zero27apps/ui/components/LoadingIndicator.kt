package com.rferic.zero27apps.ui.components

import androidx.compose.foundation.layout.size
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.rferic.zero27apps.ui.theme.LocalPalette

/**
 * The app's one spinner. Every screen that waits uses it, so the colour,
 * thickness and rhythm are the same everywhere: the accent by default, a
 * foreground colour inside a filled button, and a larger size for a full page.
 */
@Composable
fun LoadingIndicator(
    modifier: Modifier = Modifier,
    size: Dp = 28.dp,
    color: Color = LocalPalette.current.accent,
    strokeWidth: Dp = 2.dp,
) {
    CircularProgressIndicator(
        modifier = modifier.size(size),
        color = color,
        strokeWidth = strokeWidth,
    )
}
