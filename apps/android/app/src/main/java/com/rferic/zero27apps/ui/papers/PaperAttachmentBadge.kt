package com.rferic.zero27apps.ui.papers

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.rferic.zero27apps.ui.i18n.LocalStrings
import com.rferic.zero27apps.ui.screens.paperAttachmentsCountLabel
import com.rferic.zero27apps.ui.theme.LocalPalette

/**
 * Compact paperclip badge in the module accent tone: used on list rows (count
 * only) and on the document detail facts (full "2 files" label). Purely derived
 * from the unencrypted attachment metadata, so it never asks for the lock.
 */
@Composable
internal fun PaperAttachmentBadge(
    count: Int,
    modifier: Modifier = Modifier,
    label: String? = null,
) {
    if (count <= 0) return
    val strings = LocalStrings.current
    val palette = LocalPalette.current
    val shape = RoundedCornerShape(999.dp)
    val description = label ?: paperAttachmentsCountLabel(count, strings)
    Row(
        modifier = modifier
            .semantics { contentDescription = description }
            .background(palette.accent.copy(alpha = 0.12f), shape)
            .border(1.dp, palette.accent.copy(alpha = 0.35f), shape)
            .padding(horizontal = 8.dp, vertical = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        Icon(
            imageVector = paperAttachmentIcon("paperclip"),
            contentDescription = null,
            tint = palette.accent,
            modifier = Modifier.size(14.dp),
        )
        Text(
            text = label ?: count.toString(),
            fontSize = 11.sp,
            fontWeight = FontWeight.SemiBold,
            color = palette.accent,
            maxLines = 1,
        )
    }
}
