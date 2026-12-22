package com.rferic.zero27apps.ui.papers

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.rferic.zero27apps.ui.i18n.LocalStrings
import com.rferic.zero27apps.ui.theme.LocalPalette

/**
 * The two explicit add actions of a document's local files, in a two-column
 * grid with their camera and clip icons, and the warning when the phone has no
 * screen lock or the document already holds 20 files: both actions stay disabled
 * and nothing is stored in that case. There is no manual QR switch: every image
 * is detected automatically when it is saved.
 */
@Composable
fun PaperAttachmentActions(
    attachmentsAvailable: Boolean,
    canAddMore: Boolean,
    onTakePhoto: () -> Unit,
    onChooseFile: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val strings = LocalStrings.current
    val palette = LocalPalette.current
    val enabled = attachmentsAvailable && canAddMore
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
        Row(
            modifier = Modifier.heightIn(min = 44.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            OutlinedButton(
                onClick = onTakePhoto,
                enabled = enabled,
                modifier = Modifier.weight(1f).heightIn(min = 44.dp),
                shape = RoundedCornerShape(13.dp),
                contentPadding = PaddingValues(horizontal = 8.dp, vertical = 8.dp),
            ) {
                Icon(
                    imageVector = paperAttachmentIcon("camera"),
                    contentDescription = null,
                    tint = palette.accent,
                    modifier = Modifier.size(18.dp),
                )
                Spacer(Modifier.width(6.dp))
                Text(
                    strings.paperAttachmentTakePhoto,
                    fontSize = 13.sp,
                    fontWeight = FontWeight.SemiBold,
                    maxLines = 1,
                )
            }
            OutlinedButton(
                onClick = onChooseFile,
                enabled = enabled,
                modifier = Modifier.weight(1f).heightIn(min = 44.dp),
                shape = RoundedCornerShape(13.dp),
                contentPadding = PaddingValues(horizontal = 8.dp, vertical = 8.dp),
            ) {
                Icon(
                    imageVector = paperAttachmentIcon("paperclip"),
                    contentDescription = null,
                    tint = palette.accent,
                    modifier = Modifier.size(18.dp),
                )
                Spacer(Modifier.width(6.dp))
                Text(
                    strings.paperAttachmentChooseFile,
                    fontSize = 13.sp,
                    fontWeight = FontWeight.SemiBold,
                    maxLines = 1,
                )
            }
        }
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
