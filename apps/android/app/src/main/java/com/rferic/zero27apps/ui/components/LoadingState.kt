package com.rferic.zero27apps.ui.components

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.rferic.zero27apps.ui.theme.LocalPalette

/**
 * The one shape a list shows when it has nothing yet: a centred spinner while
 * the first read flies, and the empty (or error) line once it has answered.
 * Every module screen uses it, so "empty" never looks like "loading".
 */
@Composable
fun LoadingState(
    loading: Boolean,
    empty: String,
    modifier: Modifier = Modifier,
    error: String? = null,
    padding: Dp = 32.dp,
) {
    val palette = LocalPalette.current
    if (loading) {
        Box(
            modifier.fillMaxWidth().padding(vertical = padding),
            contentAlignment = Alignment.Center,
        ) { LoadingIndicator() }
    } else {
        Text(
            error ?: empty,
            color = if (error != null) palette.destructive else palette.mutedForeground,
            fontSize = 13.sp,
        )
    }
}
