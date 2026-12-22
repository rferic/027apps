package com.rferic.zero27apps.ui.papers

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.LocalIndication
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsFocusedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.rferic.zero27apps.ui.i18n.LocalStrings
import com.rferic.zero27apps.ui.theme.LocalPalette

/**
 * The two explicit add actions of a document's local files, the QR-type pill
 * toggle for the next added image, and the warning when the phone has no
 * screen lock: both actions and the toggle stay disabled and nothing is
 * stored in that case (§2.1.1, §2.1.2).
 */
@Composable
fun PaperAttachmentActions(
    attachmentsAvailable: Boolean,
    canAddMore: Boolean,
    onTakePhoto: () -> Unit,
    onChooseFile: () -> Unit,
    modifier: Modifier = Modifier,
    qrType: Boolean = false,
    onQrTypeChange: (Boolean) -> Unit = {},
) {
    val strings = LocalStrings.current
    Column(
        modifier = modifier,
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        if (!attachmentsAvailable) {
            Text(
                strings.paperAttachmentScreenLockRequired,
                color = MaterialTheme.colorScheme.error,
                fontSize = 12.sp,
            )
        }
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            OutlinedButton(
                onClick = onTakePhoto,
                enabled = attachmentsAvailable && canAddMore,
            ) { Text(strings.paperAttachmentTakePhoto) }
            OutlinedButton(
                onClick = onChooseFile,
                enabled = attachmentsAvailable && canAddMore,
            ) { Text(strings.paperAttachmentChooseFile) }
        }
        PaperQrTypeToggle(
            checked = qrType,
            enabled = attachmentsAvailable && canAddMore,
            onCheckedChange = onQrTypeChange,
        )
        if (attachmentsAvailable && !canAddMore) {
            Text(
                strings.paperAttachmentTooMany,
                color = MaterialTheme.colorScheme.error,
                fontSize = 12.sp,
                modifier = Modifier.padding(top = 2.dp),
            )
        }
    }
}

/**
 * Pill toggle that marks the next added image as a QR code. Off is an outlined
 * surface pill, on is a filled accent pill with a semibold label, so the state
 * never relies on colour alone; it exposes switch semantics, keeps a 44 dp
 * touch target and shows a stronger outline while focused.
 */
@Composable
internal fun PaperQrTypeToggle(
    checked: Boolean,
    enabled: Boolean,
    onCheckedChange: (Boolean) -> Unit,
    modifier: Modifier = Modifier,
) {
    val strings = LocalStrings.current
    val palette = LocalPalette.current
    val shape = RoundedCornerShape(999.dp)
    val interactionSource = remember { MutableInteractionSource() }
    val focused by interactionSource.collectIsFocusedAsState()
    val background = when {
        !enabled -> palette.muted
        checked -> palette.accent
        else -> palette.surface
    }
    val content = when {
        !enabled -> palette.mutedForeground.copy(alpha = 0.55f)
        checked -> palette.accentForeground
        else -> palette.mutedForeground
    }
    val borderColor = when {
        !enabled -> palette.border.copy(alpha = 0.6f)
        focused -> palette.accent
        checked -> palette.accent
        else -> palette.border
    }
    val borderWidth = if (focused && enabled) 2.dp else 1.dp
    Row(
        modifier = modifier
            .heightIn(min = 44.dp)
            .clip(shape)
            .background(background, shape)
            .border(borderWidth, borderColor, shape)
            .toggleable(
                value = checked,
                interactionSource = interactionSource,
                indication = LocalIndication.current,
                enabled = enabled,
                role = Role.Switch,
                onValueChange = onCheckedChange,
            )
            .padding(horizontal = 14.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        PaperQrGlyph(tint = content, modifier = Modifier.size(18.dp))
        Text(
            text = strings.paperAttachmentQrType,
            fontSize = 13.sp,
            fontWeight = if (checked) FontWeight.SemiBold else FontWeight.Medium,
            color = content,
        )
    }
}

/** Small decorative QR glyph: three finder squares and a few data modules. */
@Composable
internal fun PaperQrGlyph(tint: Color, modifier: Modifier = Modifier) {
    Canvas(modifier = modifier) {
        val cell = size.minDimension / 7f
        val stroke = (cell * 0.42f).coerceAtLeast(1f)
        fun finder(startCol: Int, startRow: Int) {
            val originX = startCol * cell
            val originY = startRow * cell
            val side = cell * 3f
            drawRect(
                color = tint,
                topLeft = Offset(originX + stroke / 2f, originY + stroke / 2f),
                size = Size(side - stroke, side - stroke),
                style = Stroke(width = stroke),
            )
            drawRect(
                color = tint,
                topLeft = Offset(originX + cell, originY + cell),
                size = Size(cell, cell),
            )
        }
        finder(0, 0)
        finder(4, 0)
        finder(0, 4)
        val modules = listOf(
            4 to 4,
            6 to 4,
            4 to 5,
            5 to 5,
            6 to 5,
            3 to 3,
            5 to 3,
            3 to 5,
            4 to 6,
            5 to 6,
            6 to 6,
        )
        val dot = cell * 0.72f
        for ((col, row) in modules) {
            drawRect(
                color = tint,
                topLeft = Offset(
                    col * cell + (cell - dot) / 2f,
                    row * cell + (cell - dot) / 2f,
                ),
                size = Size(dot, dot),
            )
        }
    }
}
