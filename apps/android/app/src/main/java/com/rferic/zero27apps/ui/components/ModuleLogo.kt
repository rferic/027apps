package com.rferic.zero27apps.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.ColorFilter
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.sp
import coil.compose.SubcomposeAsyncImage
import coil.request.ImageRequest
import com.rferic.zero27apps.ui.theme.LocalPalette

/**
 * A module's own icon, in a tinted tile: the header of every module carries it
 * before the title, so the module is recognisable at a glance. It is part of
 * the module's surface, so the tint is [LocalPalette]'s accent (the module's
 * readable tone) and the tile is that accent at 14 %. A missing or failing
 * image falls back to the module's initial, never to an empty square.
 */
@Composable
fun ModuleLogo(
    url: String?,
    headers: Map<String, String>,
    size: Dp,
    fallback: String,
    modifier: Modifier = Modifier,
) {
    val palette = LocalPalette.current
    val context = LocalContext.current
    val shape = RoundedCornerShape(size / 4)
    Box(
        modifier
            .size(size)
            .background(palette.accent.copy(alpha = 0.14f), shape),
        contentAlignment = Alignment.Center,
    ) {
        if (url == null) {
            Text(
                fallback.take(1).uppercase(),
                color = palette.accent,
                fontWeight = FontWeight.Bold,
                fontSize = size.value.times(0.44f).sp,
            )
        } else {
            SubcomposeAsyncImage(
                model = ImageRequest.Builder(context)
                    .data(url)
                    .apply { headers.forEach { (name, value) -> addHeader(name, value) } }
                    .build(),
                contentDescription = null,
                colorFilter = ColorFilter.tint(palette.accent),
                loading = { FallbackLetter(fallback, size) },
                error = { FallbackLetter(fallback, size) },
                modifier = Modifier.size(size * 0.62f),
            )
        }
    }
}

@Composable
private fun FallbackLetter(fallback: String, size: Dp) {
    val palette = LocalPalette.current
    Text(
        fallback.take(1).uppercase(),
        color = palette.accent,
        fontWeight = FontWeight.Bold,
        fontSize = size.value.times(0.44f).sp,
    )
}
