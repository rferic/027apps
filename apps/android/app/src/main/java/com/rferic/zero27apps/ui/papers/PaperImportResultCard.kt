package com.rferic.zero27apps.ui.papers

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.rferic.zero27apps.ui.components.ActionDockRow
import com.rferic.zero27apps.ui.components.DockAction
import com.rferic.zero27apps.ui.components.DockActionStyle
import com.rferic.zero27apps.ui.components.LoadingIndicator
import com.rferic.zero27apps.ui.i18n.LocalStrings
import com.rferic.zero27apps.ui.theme.LocalPalette

/** In-flight backup restore: spinner plus a polite live region so TalkBack announces progress. */
@Composable
internal fun PaperImportProgressCard(modifier: Modifier = Modifier) {
    val strings = LocalStrings.current
    val palette = LocalPalette.current
    val shape = RoundedCornerShape(14.dp)
    Row(
        modifier = modifier
            .fillMaxWidth()
            .testTag("paper-import-progress")
            .semantics { liveRegion = LiveRegionMode.Polite }
            .background(palette.surface, shape)
            .border(1.dp, palette.border, shape)
            .padding(horizontal = 12.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        LoadingIndicator(size = 18.dp)
        Text(
            strings.paperImportInProgress,
            fontSize = 13.sp,
            fontWeight = FontWeight.SemiBold,
            color = palette.foreground,
        )
    }
}

/**
 * Result card of a backup restore: a non-colour status mark plus title, the
 * restored/unmatched/skipped counts for a summary, or the error message on a
 * failure with a Retry action. The card is announced as a polite live region.
 */
@Composable
internal fun PaperImportResultCard(
    result: PaperImportResult,
    onDismiss: () -> Unit,
    onRetry: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val strings = LocalStrings.current
    val palette = LocalPalette.current
    val shape = RoundedCornerShape(14.dp)
    val (title, mark, tint) = when (result.kind) {
        PaperImportResultKind.SUCCESS -> Triple(strings.paperImportResultRestored, "✓", palette.success)
        PaperImportResultKind.PARTIAL -> Triple(strings.paperImportResultPartial, "!", palette.warning)
        PaperImportResultKind.FAILURE -> Triple(strings.paperImportResultFailed, "×", palette.destructive)
    }
    val lines = result.summary?.let { paperImportSummaryLines(it, strings) }.orEmpty()
    val actions = buildList {
        add(
            DockAction(
                label = strings.close,
                onClick = onDismiss,
                style = DockActionStyle.Text,
                testTag = "paper-import-dismiss",
            ),
        )
        if (result.kind == PaperImportResultKind.FAILURE) {
            add(
                DockAction(
                    label = strings.tryAgain,
                    onClick = onRetry,
                    style = DockActionStyle.Secondary,
                    testTag = "paper-import-retry",
                ),
            )
        }
    }

    Column(
        modifier = modifier
            .fillMaxWidth()
            .testTag("paper-import-result-${result.kind.name.lowercase()}")
            .semantics { liveRegion = LiveRegionMode.Polite }
            .background(palette.surface, shape)
            .border(1.dp, tint.copy(alpha = 0.45f), shape)
            .padding(12.dp),
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Box(
                modifier = Modifier
                    .size(28.dp)
                    .background(tint.copy(alpha = 0.14f), CircleShape),
                contentAlignment = Alignment.Center,
            ) {
                Text(
                    mark,
                    fontSize = 15.sp,
                    fontWeight = FontWeight.Bold,
                    color = tint,
                )
            }
            Text(
                title,
                fontSize = 14.sp,
                fontWeight = FontWeight.Bold,
                color = palette.foreground,
            )
        }
        if (result.kind == PaperImportResultKind.FAILURE && result.error != null) {
            Text(
                result.error,
                fontSize = 12.sp,
                fontWeight = FontWeight.Medium,
                color = palette.destructive,
            )
        } else {
            lines.forEach { line ->
                Row(verticalAlignment = Alignment.Top) {
                    Text(
                        "•",
                        fontSize = 12.sp,
                        color = palette.mutedForeground,
                    )
                    Spacer(Modifier.width(6.dp))
                    Text(
                        line,
                        fontSize = 12.sp,
                        color = palette.foreground,
                    )
                }
            }
        }
        ActionDockRow(actions = actions)
    }
}
