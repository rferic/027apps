package com.rferic.zero27apps.ui.papers

import android.app.Activity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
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
import com.rferic.zero27apps.papers.local.PaperAttachment
import com.rferic.zero27apps.papers.local.PaperAttachmentError
import com.rferic.zero27apps.papers.local.PaperAttachmentException
import com.rferic.zero27apps.papers.local.PaperAttachmentSharer
import com.rferic.zero27apps.papers.local.PaperAttachmentStore
import com.rferic.zero27apps.papers.local.PaperFilePicker
import com.rferic.zero27apps.ui.components.LoadingIndicator
import com.rferic.zero27apps.ui.i18n.LocalStrings
import com.rferic.zero27apps.ui.screens.formatPaperSize
import com.rferic.zero27apps.ui.screens.paperAttachmentKindLabel
import com.rferic.zero27apps.ui.theme.LocalPalette
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch

/**
 * Local files of one document: list, open, delete and the two add actions
 * («Hacer foto», «Elegir archivo»). Everything comes from the encrypted T13
 * store after its auth prompt; nothing here talks to the network or sends any
 * file metadata to the server. With no screen lock the actions stay disabled
 * with the warning and no file is added.
 */
@Composable
fun PaperAttachmentSection(
    documentId: String,
    store: PaperAttachmentStore?,
    onTakePhoto: (remainingSlots: Int, qrType: Boolean) -> Unit,
    modifier: Modifier = Modifier,
    pendingAdded: List<PaperAttachment>? = null,
    pendingQrRequested: Boolean = false,
    onPendingAddedConsumed: () -> Unit = {},
    pendingError: PaperAttachmentError? = null,
    onPendingErrorConsumed: () -> Unit = {},
    documentSubject: String? = null,
    documentCategoryLabel: String? = null,
) {
    val strings = LocalStrings.current
    val palette = LocalPalette.current
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var attachments by remember(documentId) { mutableStateOf<List<PaperAttachment>>(emptyList()) }
    var loading by remember(documentId) { mutableStateOf(store != null && store.attachmentsAvailable()) }
    var error by remember(documentId) { mutableStateOf<PaperAttachmentError?>(null) }
    var viewing by remember(documentId) { mutableStateOf<PaperAttachment?>(null) }
    var qrType by remember(documentId) { mutableStateOf(false) }
    var qrToOpen by remember(documentId) { mutableStateOf<PaperAttachment?>(null) }
    var sharing by remember(documentId) { mutableStateOf(false) }
    val available = store?.attachmentsAvailable() == true

    LaunchedEffect(documentId, store, available) {
        val currentStore = store
        if (currentStore == null || !available) {
            attachments = emptyList()
            loading = false
            return@LaunchedEffect
        }
        loading = true
        error = null
        try {
            attachments = currentStore.listAttachments(documentId)
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (failure: PaperAttachmentException) {
            error = failure.error
            attachments = emptyList()
        } catch (_: Exception) {
            error = PaperAttachmentError.READ_FAILED
            attachments = emptyList()
        } finally {
            loading = false
        }
    }

    LaunchedEffect(pendingAdded, pendingQrRequested) {
        val added = pendingAdded ?: return@LaunchedEffect
        if (added.isNotEmpty()) {
            error = null
            attachments = (attachments + added)
                .distinctBy { it.attachmentId }
                .sortedWith(compareBy({ it.createdAt }, { it.attachmentId }))
            if (pendingQrRequested) {
                added.firstOrNull { it.qr }?.let { qrToOpen = it }
            }
        }
        onPendingAddedConsumed()
    }

    LaunchedEffect(pendingError) {
        val failure = pendingError ?: return@LaunchedEffect
        error = failure
        onPendingErrorConsumed()
    }

    val picker = rememberLauncherForActivityResult(
        ActivityResultContracts.StartActivityForResult(),
    ) { result ->
        val currentStore = store
        val uri = result.data?.data
        if (result.resultCode != Activity.RESULT_OK || uri == null || currentStore == null) {
            return@rememberLauncherForActivityResult
        }
        val markedQr = qrType
        scope.launch {
            error = null
            try {
                val picked = PaperFilePicker.readSelection(context, uri)
                val added = currentStore.add(documentId, picked.toInput(markedQr))
                attachments = (attachments + added)
                    .sortedWith(compareBy({ it.createdAt }, { it.attachmentId }))
                if (markedQr && added.qr) qrToOpen = added
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (failure: PaperAttachmentException) {
                error = failure.error
            } catch (_: Exception) {
                error = PaperAttachmentError.READ_FAILED
            }
        }
    }

    fun deleteAttachment(attachment: PaperAttachment) {
        val currentStore = store ?: return
        scope.launch {
            error = null
            try {
                currentStore.deleteAttachment(attachment.attachmentId)
                attachments = attachments.filterNot { it.attachmentId == attachment.attachmentId }
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (failure: PaperAttachmentException) {
                error = failure.error
            } catch (_: Exception) {
                error = PaperAttachmentError.WRITE_FAILED
            }
        }
    }

    fun shareDocument() {
        val currentStore = store ?: return
        if (sharing) return
        if (attachments.isEmpty()) {
            error = PaperAttachmentError.NO_ATTACHMENTS
            return
        }
        scope.launch {
            sharing = true
            error = null
            try {
                PaperAttachmentSharer.share(
                    context = context,
                    store = currentStore,
                    attachments = attachments,
                    subject = documentSubject,
                    categoryLabel = documentCategoryLabel,
                    chooserTitle = strings.paperAttachmentShare,
                )
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (failure: PaperAttachmentException) {
                error = failure.error
            } catch (_: Exception) {
                error = PaperAttachmentError.READ_FAILED
            } finally {
                sharing = false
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
        if (loading) {
            LoadingIndicator()
        } else if (attachments.isEmpty() && available) {
            Text(
                strings.paperAttachmentsEmpty,
                fontSize = 12.sp,
                color = palette.mutedForeground,
            )
        }
        attachments.forEach { attachment ->
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(palette.surface, RoundedCornerShape(12.dp))
                    .border(1.dp, palette.border, RoundedCornerShape(12.dp))
                    .clickable { viewing = attachment }
                    .padding(horizontal = 12.dp, vertical = 8.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                Column(Modifier.weight(1f)) {
                    Text(
                        paperAttachmentKindLabel(attachment.mime, strings),
                        fontSize = 13.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = palette.foreground,
                    )
                    attachment.originalName?.takeIf { it.isNotBlank() }?.let { name ->
                        Text(
                            name,
                            fontSize = 11.sp,
                            color = palette.mutedForeground,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                    Text(
                        formatPaperSize(attachment.size),
                        fontSize = 11.sp,
                        color = palette.mutedForeground,
                    )
                    if (attachment.qr) {
                        Text(
                            strings.paperQrDetected,
                            fontSize = 11.sp,
                            fontWeight = FontWeight.SemiBold,
                            color = palette.accent,
                        )
                        TextButton(
                            onClick = { qrToOpen = attachment },
                            contentPadding = PaddingValues(0.dp),
                        ) {
                            Text(strings.paperQrActions, fontSize = 11.sp)
                        }
                    }
                }
                TextButton(onClick = { viewing = attachment }) {
                    Text(strings.paperAttachmentOpen)
                }
                TextButton(onClick = { deleteAttachment(attachment) }) {
                    Text(strings.paperAttachmentDelete, color = palette.destructive)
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
        OutlinedButton(
            onClick = { shareDocument() },
            enabled = available && attachments.isNotEmpty() && !sharing,
            modifier = Modifier.fillMaxWidth(),
        ) { Text(strings.paperAttachmentShare) }
        if (sharing) {
            LoadingIndicator()
        }
        PaperAttachmentActions(
            attachmentsAvailable = available,
            canAddMore = attachments.size < PAPER_MAX_ATTACHMENTS_PER_DOCUMENT,
            onTakePhoto = {
                if (store != null) {
                    onTakePhoto(PAPER_MAX_ATTACHMENTS_PER_DOCUMENT - attachments.size, qrType)
                }
            },
            onChooseFile = { picker.launch(PaperFilePicker.openDocumentIntent()) },
            qrType = qrType,
            onQrTypeChange = { qrType = it },
        )
    }

    val shown = viewing
    val currentStore = store
    if (shown != null && currentStore != null) {
        PaperAttachmentViewerDialog(
            store = currentStore,
            attachment = shown,
            onDismiss = { viewing = null },
            onError = { error = it },
        )
    }
    val qrShown = qrToOpen
    if (qrShown != null && currentStore != null) {
        PaperQrAttachmentDialog(
            store = currentStore,
            attachment = qrShown,
            onDismiss = { qrToOpen = null },
            onError = { error = it },
        )
    }
}
