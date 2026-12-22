package com.rferic.zero27apps.ui.papers

import android.app.Activity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.rferic.zero27apps.papers.local.PAPER_MAX_ATTACHMENTS_PER_DOCUMENT
import com.rferic.zero27apps.papers.local.PaperAttachmentError
import com.rferic.zero27apps.papers.local.PaperAttachmentException
import com.rferic.zero27apps.papers.local.PaperAttachmentInput
import com.rferic.zero27apps.papers.local.PaperAttachmentStore
import com.rferic.zero27apps.papers.local.PaperFilePicker
import com.rferic.zero27apps.ui.i18n.LocalStrings
import com.rferic.zero27apps.ui.screens.PaperPendingAttachment
import com.rferic.zero27apps.ui.screens.formatPaperSize
import com.rferic.zero27apps.ui.screens.paperAttachmentKindLabel
import com.rferic.zero27apps.ui.theme.LocalPalette
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch

/**
 * Files picked for a document before it is saved: the same photo/file actions
 * and QR-type toggle as the detail section, buffered in memory and listed as
 * removable rows. The caller writes them to the encrypted store once the
 * document exists on the server.
 */
@Composable
internal fun PaperPendingAttachmentsSection(
    pending: List<PaperPendingAttachment>,
    store: PaperAttachmentStore?,
    onAdd: (List<PaperAttachmentInput>) -> Unit,
    onRemove: (PaperPendingAttachment) -> Unit,
    onTakePhoto: (remainingSlots: Int, qrType: Boolean) -> Unit,
    modifier: Modifier = Modifier,
    error: PaperAttachmentError? = null,
    onError: (PaperAttachmentError) -> Unit = {},
) {
    val strings = LocalStrings.current
    val palette = LocalPalette.current
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val available = store?.attachmentsAvailable() == true
    var qrType by remember { mutableStateOf(false) }

    val picker = rememberLauncherForActivityResult(
        ActivityResultContracts.StartActivityForResult(),
    ) { result ->
        val uri = result.data?.data
        if (result.resultCode != Activity.RESULT_OK || uri == null) {
            return@rememberLauncherForActivityResult
        }
        val markedQr = qrType
        scope.launch {
            try {
                val picked = PaperFilePicker.readSelection(context, uri)
                onAdd(listOf(picked.toInput(markedQr)))
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (failure: PaperAttachmentException) {
                onError(failure.error)
            } catch (_: Exception) {
                onError(PaperAttachmentError.READ_FAILED)
            }
        }
    }

    Column(modifier = modifier, verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text(
            strings.paperFiles,
            fontSize = 14.sp,
            fontWeight = FontWeight.Bold,
            color = palette.foreground,
        )
        Text(
            strings.paperFilesNotice,
            fontSize = 12.sp,
            color = palette.mutedForeground,
        )
        pending.forEach { item ->
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(palette.surface, RoundedCornerShape(12.dp))
                    .border(1.dp, palette.border, RoundedCornerShape(12.dp))
                    .padding(horizontal = 12.dp, vertical = 8.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                Column(Modifier.weight(1f)) {
                    Text(
                        paperAttachmentKindLabel(item.input.mime, strings),
                        fontSize = 13.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = palette.foreground,
                    )
                    item.input.originalName?.takeIf { it.isNotBlank() }?.let { name ->
                        Text(
                            name,
                            fontSize = 11.sp,
                            color = palette.mutedForeground,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                    Text(
                        formatPaperSize(item.input.bytes.size.toLong()),
                        fontSize = 11.sp,
                        color = palette.mutedForeground,
                    )
                    if (item.input.qrType) {
                        Text(
                            strings.paperQrDetected,
                            fontSize = 11.sp,
                            fontWeight = FontWeight.SemiBold,
                            color = palette.accent,
                        )
                    }
                }
                TextButton(onClick = { onRemove(item) }) {
                    Text(strings.remove, color = palette.destructive)
                }
            }
        }
        error?.let { failure ->
            Text(
                failure.userMessage(strings),
                color = MaterialTheme.colorScheme.error,
                fontSize = 12.sp,
            )
        }
        PaperAttachmentActions(
            attachmentsAvailable = available,
            canAddMore = pending.size < PAPER_MAX_ATTACHMENTS_PER_DOCUMENT,
            onTakePhoto = {
                if (store != null) {
                    onTakePhoto(PAPER_MAX_ATTACHMENTS_PER_DOCUMENT - pending.size, qrType)
                }
            },
            onChooseFile = { picker.launch(PaperFilePicker.openDocumentIntent()) },
            qrType = qrType,
            onQrTypeChange = { qrType = it },
        )
    }
}
