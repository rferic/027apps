package com.rferic.zero27apps.ui.papers

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.selection.toggleable
import androidx.compose.material3.Checkbox
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.rferic.zero27apps.ui.i18n.LocalStrings

/**
 * The two explicit add actions of a document's local files, plus the warning
 * when the phone has no screen lock: both actions stay disabled and nothing is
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
        verticalArrangement = Arrangement.spacedBy(6.dp),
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
        val qrEnabled = attachmentsAvailable && canAddMore
        Row(
            modifier = Modifier
                .toggleable(
                    value = qrType,
                    enabled = qrEnabled,
                    role = Role.Checkbox,
                    onValueChange = onQrTypeChange,
                )
                .padding(top = 2.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            Checkbox(
                checked = qrType,
                onCheckedChange = null,
                enabled = qrEnabled,
            )
            Text(
                strings.paperAttachmentQrType,
                fontSize = 12.sp,
                color = MaterialTheme.colorScheme.onSurface,
            )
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
