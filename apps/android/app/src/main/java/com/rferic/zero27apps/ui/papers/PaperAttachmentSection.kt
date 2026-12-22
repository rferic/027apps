package com.rferic.zero27apps.ui.papers

import android.app.Activity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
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
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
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
import com.rferic.zero27apps.ui.screens.paperAttachmentKindIcon
import com.rferic.zero27apps.ui.screens.paperAttachmentKindLabel
import com.rferic.zero27apps.ui.theme.LocalPalette
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch

/**
 * Local files of one document: a card with the file count, nicer attachment
 * rows (open, send, delete, QR actions) and the two add actions. Listing comes
 * from the unencrypted metadata index, so showing the section never asks for
 * the screen lock; opening, adding, deleting, sharing, decoding a QR or
 * updating a legacy list authenticates once through the store. With no screen
 * lock the metadata still renders and unlock actions stay disabled with the
 * warning. Nothing here talks to the network or sends file metadata anywhere.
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
    locale: String = "",
    onAttachmentsChanged: () -> Unit = {},
) {
    val strings = LocalStrings.current
    val palette = LocalPalette.current
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val effectiveLocale = locale.ifBlank {
        LocalConfiguration.current.locales[0].toLanguageTag()
    }
    var attachments by remember(documentId) { mutableStateOf<List<PaperAttachment>>(emptyList()) }
    var loading by remember(documentId) { mutableStateOf(store != null) }
    var needsMigration by remember(documentId) { mutableStateOf(store?.needsMetadataMigration() == true) }
    var migrating by remember(documentId) { mutableStateOf(false) }
    var error by remember(documentId) { mutableStateOf<PaperAttachmentError?>(null) }
    var viewing by remember(documentId) { mutableStateOf<PaperAttachment?>(null) }
    var qrType by remember(documentId) { mutableStateOf(false) }
    var qrToOpen by remember(documentId) { mutableStateOf<PaperAttachment?>(null) }
    var sharing by remember(documentId) { mutableStateOf(false) }
    val available = store?.attachmentsAvailable() == true

    LaunchedEffect(documentId, store) {
        val currentStore = store
        needsMigration = currentStore?.needsMetadataMigration() == true
        if (currentStore == null) {
            attachments = emptyList()
            loading = false
            error = null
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
            val currentStore = store
            val listed = currentStore?.let {
                runCatching { it.listAttachments(documentId) }.getOrNull()
            }
            attachments = listed ?: (attachments + added)
                .distinctBy { it.attachmentId }
                .sortedWith(compareBy({ it.createdAt }, { it.attachmentId }))
            needsMigration = currentStore?.needsMetadataMigration() == true
            onAttachmentsChanged()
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
                val listed = runCatching { currentStore.listAttachments(documentId) }.getOrNull()
                attachments = listed ?: (attachments + added)
                    .distinctBy { it.attachmentId }
                    .sortedWith(compareBy({ it.createdAt }, { it.attachmentId }))
                needsMigration = currentStore.needsMetadataMigration()
                onAttachmentsChanged()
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
                onAttachmentsChanged()
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (failure: PaperAttachmentException) {
                error = failure.error
            } catch (_: Exception) {
                error = PaperAttachmentError.WRITE_FAILED
            }
        }
    }

    fun updateListFromLegacy() {
        val currentStore = store ?: return
        if (migrating) return
        scope.launch {
            migrating = true
            error = null
            try {
                currentStore.migrateMetadata()
                needsMigration = currentStore.needsMetadataMigration()
                attachments = currentStore.listAttachments(documentId)
                onAttachmentsChanged()
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (failure: PaperAttachmentException) {
                error = failure.error
            } catch (_: Exception) {
                error = PaperAttachmentError.READ_FAILED
            } finally {
                migrating = false
            }
        }
    }

    fun shareFiles(files: List<PaperAttachment>) {
        val currentStore = store ?: return
        if (sharing) return
        if (files.isEmpty()) {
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
                    attachments = files,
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

    val cardShape = RoundedCornerShape(18.dp)
    Column(
        modifier = modifier
            .fillMaxWidth()
            .background(palette.surface, cardShape)
            .border(1.dp, palette.border, cardShape)
            .padding(14.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Box(
                modifier = Modifier
                    .size(38.dp)
                    .background(palette.accent.copy(alpha = 0.12f), RoundedCornerShape(12.dp)),
                contentAlignment = Alignment.Center,
            ) {
                Icon(
                    imageVector = paperAttachmentIcon("paperclip"),
                    contentDescription = null,
                    tint = palette.accent,
                    modifier = Modifier.size(19.dp),
                )
            }
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(1.dp)) {
                Text(
                    if (attachments.isNotEmpty()) {
                        strings.paperFilesCount.replace("{count}", attachments.size.toString())
                    } else {
                        strings.paperFiles
                    },
                    fontSize = 15.sp,
                    fontWeight = FontWeight.Bold,
                    color = palette.foreground,
                )
                Text(
                    strings.paperFilesNotice,
                    fontSize = 11.sp,
                    color = palette.mutedForeground,
                )
            }
        }
        if (needsMigration) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(palette.muted, RoundedCornerShape(14.dp))
                    .padding(12.dp),
                verticalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                Text(
                    strings.paperAttachmentsLegacyTitle,
                    fontSize = 13.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = palette.foreground,
                )
                Text(
                    strings.paperAttachmentsLegacyHint,
                    fontSize = 12.sp,
                    color = palette.mutedForeground,
                )
                if (migrating) {
                    LoadingIndicator()
                } else {
                    OutlinedButton(
                        onClick = { updateListFromLegacy() },
                        enabled = available,
                        shape = RoundedCornerShape(12.dp),
                        contentPadding = PaddingValues(horizontal = 14.dp, vertical = 8.dp),
                    ) { Text(strings.paperAttachmentsUpdateList, fontSize = 13.sp) }
                }
            }
        }
        if (loading) {
            LoadingIndicator()
        } else if (attachments.isEmpty() && !needsMigration) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(palette.background, RoundedCornerShape(14.dp))
                    .padding(vertical = 16.dp, horizontal = 12.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                Box(
                    modifier = Modifier
                        .size(44.dp)
                        .background(palette.accent.copy(alpha = 0.10f), RoundedCornerShape(14.dp)),
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(
                        imageVector = paperAttachmentIcon("paperclip"),
                        contentDescription = null,
                        tint = palette.accent,
                        modifier = Modifier.size(22.dp),
                    )
                }
                Text(
                    strings.paperAttachmentsEmpty,
                    fontSize = 13.sp,
                    fontWeight = FontWeight.Medium,
                    color = palette.foreground,
                )
                Text(
                    strings.paperAttachmentsEmptyHint,
                    fontSize = 12.sp,
                    color = palette.mutedForeground,
                )
            }
        }
        attachments.forEach { attachment ->
            val kindLabel = paperAttachmentKindLabel(attachment.mime, strings)
            val name = attachment.originalName?.takeIf { it.isNotBlank() }
            val date = paperAttachmentDate(attachment.createdAt, effectiveLocale)
            val details = listOfNotNull(
                name?.let { kindLabel },
                formatPaperSize(attachment.size),
                date.takeIf { it.isNotBlank() },
            ).joinToString(" · ")
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(palette.background, RoundedCornerShape(14.dp))
                    .border(1.dp, palette.border, RoundedCornerShape(14.dp))
                    .clickable { viewing = attachment }
                    .testTag("paper-attachment-${attachment.attachmentId}")
                    .padding(12.dp),
                verticalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    Box(
                        modifier = Modifier
                            .size(40.dp)
                            .background(palette.accent.copy(alpha = 0.12f), RoundedCornerShape(12.dp)),
                        contentAlignment = Alignment.Center,
                    ) {
                        Icon(
                            imageVector = paperAttachmentIcon(
                                paperAttachmentKindIcon(attachment.mime),
                            ),
                            contentDescription = null,
                            tint = palette.accent,
                            modifier = Modifier.size(20.dp),
                        )
                    }
                    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                        ) {
                            Text(
                                name ?: kindLabel,
                                fontSize = 13.sp,
                                fontWeight = FontWeight.SemiBold,
                                color = palette.foreground,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                                modifier = Modifier.weight(1f, fill = false),
                            )
                            if (attachment.qr) PaperQrBadge()
                        }
                        if (details.isNotEmpty()) {
                            Text(
                                details,
                                fontSize = 11.sp,
                                color = palette.mutedForeground,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                        }
                        if (attachment.qr) {
                            TextButton(
                                onClick = { qrToOpen = attachment },
                                contentPadding = PaddingValues(0.dp),
                            ) {
                                Text(strings.paperQrActions, fontSize = 11.sp)
                            }
                        }
                    }
                }
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.End,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    TextButton(
                        onClick = { shareFiles(listOf(attachment)) },
                        enabled = !sharing,
                        contentPadding = PaddingValues(horizontal = 8.dp, vertical = 4.dp),
                    ) {
                        Text(
                            strings.paperAttachmentSend,
                            fontSize = 12.sp,
                            color = if (sharing) palette.mutedForeground else palette.accent,
                        )
                    }
                    TextButton(
                        onClick = { viewing = attachment },
                        contentPadding = PaddingValues(horizontal = 8.dp, vertical = 4.dp),
                    ) { Text(strings.paperAttachmentOpen, fontSize = 12.sp) }
                    TextButton(
                        onClick = { deleteAttachment(attachment) },
                        contentPadding = PaddingValues(horizontal = 8.dp, vertical = 4.dp),
                    ) {
                        Text(
                            strings.paperAttachmentDelete,
                            fontSize = 12.sp,
                            color = palette.destructive,
                        )
                    }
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
            onClick = { shareFiles(attachments) },
            enabled = available && attachments.isNotEmpty() && !sharing,
            modifier = Modifier.fillMaxWidth(),
            shape = RoundedCornerShape(12.dp),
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

@Composable
private fun PaperQrBadge() {
    val strings = LocalStrings.current
    val palette = LocalPalette.current
    val shape = RoundedCornerShape(999.dp)
    Row(
        modifier = Modifier
            .background(palette.accent.copy(alpha = 0.14f), shape)
            .border(1.dp, palette.accent.copy(alpha = 0.35f), shape)
            .padding(horizontal = 6.dp, vertical = 2.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(3.dp),
    ) {
        PaperQrGlyph(tint = palette.accent, modifier = Modifier.size(11.dp))
        Text(
            strings.paperQrBadge,
            fontSize = 10.sp,
            fontWeight = FontWeight.Bold,
            color = palette.accent,
        )
    }
}
