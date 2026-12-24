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
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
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
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.rferic.zero27apps.data.DocumentDto
import com.rferic.zero27apps.papers.local.PAPER_MAX_ATTACHMENTS_PER_DOCUMENT
import com.rferic.zero27apps.papers.local.PaperAttachment
import com.rferic.zero27apps.papers.local.PaperAttachmentError
import com.rferic.zero27apps.papers.local.PaperAttachmentException
import com.rferic.zero27apps.papers.local.PaperAttachmentSharer
import com.rferic.zero27apps.papers.local.PaperAttachmentStore
import com.rferic.zero27apps.papers.local.PaperFilePicker
import com.rferic.zero27apps.ui.components.ActionDockRow
import com.rferic.zero27apps.ui.components.AppSheet
import com.rferic.zero27apps.ui.components.LoadingIndicator
import com.rferic.zero27apps.ui.components.ghostDockAction
import com.rferic.zero27apps.ui.i18n.LocalStrings
import com.rferic.zero27apps.ui.screens.formatPaperSize
import com.rferic.zero27apps.ui.screens.paperAttachmentKindIcon
import com.rferic.zero27apps.ui.screens.paperAttachmentKindLabel
import com.rferic.zero27apps.ui.screens.paperDocumentName
import com.rferic.zero27apps.ui.theme.LocalPalette
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch

/**
 * Local files of one document, in the compact detail layout: a header with the
 * file count and a "only on this phone" chip, compact rows (kind icon, name,
 * size/date, QR chip only when a code was detected, trailing delete with a
 * confirmation sheet), the two add actions in a two-column grid and a subtle
 * "send document" secondary action. Listing comes from the unencrypted metadata
 * index, so showing the section never asks for the screen lock; opening, adding,
 * deleting, sharing or decoding a QR authenticates once through the store. With
 * no screen lock the metadata still renders and unlock actions stay disabled
 * with the warning. Nothing here talks to the network or sends file metadata
 * anywhere.
 */
@Composable
fun PaperAttachmentSection(
    documentId: String,
    store: PaperAttachmentStore?,
    document: DocumentDto,
    onTakePhoto: (remainingSlots: Int) -> Unit,
    modifier: Modifier = Modifier,
    pendingAdded: List<PaperAttachment>? = null,
    onPendingAddedConsumed: () -> Unit = {},
    pendingError: PaperAttachmentError? = null,
    onPendingErrorConsumed: () -> Unit = {},
    locale: String = "",
    categoryColor: String = "",
    categoryIcon: String = "",
    onEditDocument: (() -> Unit)? = null,
    refreshKey: Int = 0,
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
    var totalCount by remember(documentId) { mutableStateOf(0) }
    var loading by remember(documentId) { mutableStateOf(store != null) }
    var needsMigration by remember(documentId) { mutableStateOf(store?.needsMetadataMigration() == true) }
    var migrating by remember(documentId) { mutableStateOf(false) }
    var error by remember(documentId) { mutableStateOf<PaperAttachmentError?>(null) }
    var viewing by remember(documentId) { mutableStateOf<PaperAttachment?>(null) }
    var qrViewerId by remember(documentId) { mutableStateOf<String?>(null) }
    var deleteTarget by remember(documentId) { mutableStateOf<PaperAttachment?>(null) }
    var sharing by remember(documentId) { mutableStateOf(false) }
    var localReload by remember(documentId) { mutableStateOf(0) }
    val available = store?.attachmentsAvailable() == true

    LaunchedEffect(documentId, store, refreshKey, localReload) {
        val currentStore = store
        needsMigration = currentStore?.needsMetadataMigration() == true
        if (currentStore == null) {
            attachments = emptyList()
            totalCount = 0
            loading = false
            error = null
            return@LaunchedEffect
        }
        loading = true
        error = null
        try {
            val all = currentStore.listAttachments(documentId)
            totalCount = all.size
            attachments = all.filter { it.cycleId == null }
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (failure: PaperAttachmentException) {
            error = failure.error
            attachments = emptyList()
            totalCount = 0
        } catch (_: Exception) {
            error = PaperAttachmentError.READ_FAILED
            attachments = emptyList()
            totalCount = 0
        } finally {
            loading = false
        }
    }

    LaunchedEffect(pendingAdded) {
        val added = pendingAdded ?: return@LaunchedEffect
        if (added.isNotEmpty()) {
            error = null
            val currentStore = store
            val listed = currentStore?.let {
                runCatching { it.listAttachments(documentId) }.getOrNull()
            }
            if (listed != null) {
                totalCount = listed.size
                attachments = listed.filter { it.cycleId == null }
            } else {
                val currentAdded = added.filter { it.cycleId == null }
                attachments = (attachments + currentAdded)
                    .distinctBy { it.attachmentId }
                    .sortedWith(compareBy({ it.createdAt }, { it.attachmentId }))
                totalCount = maxOf(totalCount, currentAdded.size)
            }
            needsMigration = currentStore?.needsMetadataMigration() == true
            onAttachmentsChanged()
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
        scope.launch {
            error = null
            try {
                val picked = PaperFilePicker.readSelection(context, uri)
                val added = currentStore.add(documentId, picked.toInput())
                val listed = runCatching { currentStore.listAttachments(documentId) }.getOrNull()
                if (listed != null) {
                    totalCount = listed.size
                    attachments = listed.filter { it.cycleId == null }
                } else {
                    attachments = (attachments + added)
                        .filter { it.cycleId == null }
                        .distinctBy { it.attachmentId }
                        .sortedWith(compareBy({ it.createdAt }, { it.attachmentId }))
                    totalCount = maxOf(totalCount, attachments.size)
                }
                needsMigration = currentStore.needsMetadataMigration()
                onAttachmentsChanged()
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
                totalCount = (totalCount - 1).coerceAtLeast(0)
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
                val all = currentStore.listAttachments(documentId)
                totalCount = all.size
                attachments = all.filter { it.cycleId == null }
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
                    subject = document.title?.takeIf { it.isNotBlank() } ?: document.subject,
                    categoryLabel = document.categoryLabel,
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
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Text(
                if (attachments.isNotEmpty()) {
                    strings.paperFilesCount.replace("{count}", attachments.size.toString())
                } else {
                    strings.paperFiles
                },
                fontSize = 15.sp,
                fontWeight = FontWeight.Bold,
                color = palette.foreground,
                modifier = Modifier.weight(1f),
            )
            val chipShape = RoundedCornerShape(999.dp)
            Text(
                strings.paperFilesLocalOnly,
                fontSize = 10.sp,
                fontWeight = FontWeight.SemiBold,
                color = palette.accent,
                modifier = Modifier
                    .background(palette.accent.copy(alpha = 0.10f), chipShape)
                    .border(1.dp, palette.accent.copy(alpha = 0.30f), chipShape)
                    .padding(horizontal = 7.dp, vertical = 3.dp),
            )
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
        } else if (attachments.isEmpty() && !needsMigration && error == null) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(palette.background, RoundedCornerShape(14.dp))
                    .border(1.dp, palette.border, RoundedCornerShape(14.dp))
                    .padding(vertical = 14.dp, horizontal = 12.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                Icon(
                    imageVector = paperAttachmentIcon("paperclip"),
                    contentDescription = null,
                    tint = palette.accent,
                    modifier = Modifier.size(22.dp),
                )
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
                formatPaperSize(attachment.size),
                date.takeIf { it.isNotBlank() },
                if (attachment.qr) strings.paperQrDetected else null,
            ).joinToString(" · ")
            val rowShape = RoundedCornerShape(14.dp)
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(2.dp),
            ) {
                Row(
                    modifier = Modifier
                        .weight(1f)
                        .heightIn(min = 54.dp)
                        .background(palette.background, rowShape)
                        .border(1.dp, palette.border, rowShape)
                        .clickable { viewing = attachment }
                        .testTag("paper-attachment-${attachment.attachmentId}")
                        .padding(start = 6.dp, end = 8.dp, top = 6.dp, bottom = 6.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(9.dp),
                ) {
                    Box(
                        modifier = Modifier
                            .size(38.dp)
                            .background(palette.accent.copy(alpha = 0.12f), RoundedCornerShape(10.dp)),
                        contentAlignment = Alignment.Center,
                    ) {
                        Icon(
                            imageVector = paperAttachmentIcon(
                                paperAttachmentKindIcon(attachment.mime),
                            ),
                            contentDescription = null,
                            tint = palette.accent,
                            modifier = Modifier.size(18.dp),
                        )
                    }
                    Column(
                        modifier = Modifier.weight(1f),
                        verticalArrangement = Arrangement.spacedBy(1.dp),
                    ) {
                        Text(
                            name ?: kindLabel,
                            fontSize = 13.sp,
                            fontWeight = FontWeight.SemiBold,
                            color = palette.foreground,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                        Text(
                            details,
                            fontSize = 11.sp,
                            color = if (attachment.qr) palette.accent else palette.mutedForeground,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                }
                if (attachment.qr) {
                    Box(
                        modifier = Modifier
                            .size(44.dp)
                            .clip(RoundedCornerShape(12.dp))
                            .clickable(
                                role = Role.Button,
                                onClick = { qrViewerId = attachment.attachmentId },
                            )
                            .semantics { contentDescription = strings.paperQrActions }
                            .testTag("paper-attachment-qr-${attachment.attachmentId}"),
                        contentAlignment = Alignment.Center,
                    ) {
                        Box(
                            modifier = Modifier
                                .size(30.dp)
                                .background(palette.accent.copy(alpha = 0.14f), RoundedCornerShape(9.dp))
                                .border(
                                    1.dp,
                                    palette.accent.copy(alpha = 0.38f),
                                    RoundedCornerShape(9.dp),
                                ),
                            contentAlignment = Alignment.Center,
                        ) {
                            PaperQrGlyph(tint = palette.accent, modifier = Modifier.size(15.dp))
                        }
                    }
                }
                IconButton(
                    onClick = { deleteTarget = attachment },
                    modifier = Modifier
                        .size(44.dp)
                        .testTag("paper-attachment-delete-${attachment.attachmentId}"),
                ) {
                    Icon(
                        imageVector = paperAttachmentIcon("trash"),
                        contentDescription = strings.paperAttachmentDelete,
                        tint = palette.destructive.copy(alpha = 0.85f),
                        modifier = Modifier.size(19.dp),
                    )
                }
            }
        }
        error?.let { failure ->
            Row(
                Modifier.fillMaxWidth().testTag("paper-attachments-error"),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Text(
                    failure.userMessage(strings),
                    modifier = Modifier.weight(1f),
                    color = MaterialTheme.colorScheme.error,
                    fontSize = 12.sp,
                )
                TextButton(
                    onClick = { localReload++ },
                    modifier = Modifier.testTag("paper-attachments-retry"),
                ) {
                    Text(strings.tryAgain, fontSize = 12.sp)
                }
            }
        }
        if (attachments.isNotEmpty() || needsMigration) {
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(1.dp)
                    .background(palette.border),
            )
        }
        PaperAttachmentActions(
            attachmentsAvailable = available,
            canAddMore = totalCount < PAPER_MAX_ATTACHMENTS_PER_DOCUMENT,
            onTakePhoto = {
                if (store != null) {
                    onTakePhoto(PAPER_MAX_ATTACHMENTS_PER_DOCUMENT - totalCount)
                }
            },
            onChooseFile = { picker.launch(PaperFilePicker.openDocumentIntent()) },
        )
        ActionDockRow(
            actions = listOf(
                ghostDockAction(
                    label = strings.paperAttachmentShare,
                    onClick = { shareFiles(attachments) },
                    enabled = available && attachments.isNotEmpty() && !sharing,
                    icon = paperAttachmentIcon("send"),
                    testTag = "paper-attachment-share",
                ),
            ),
        )
        if (sharing) {
            LoadingIndicator()
        }
        Text(
            strings.paperFilesNotice,
            fontSize = 11.sp,
            color = palette.mutedForeground,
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
    val qrShownId = qrViewerId
    if (qrShownId != null && currentStore != null) {
        PaperQrViewerDialog(
            document = document,
            store = currentStore,
            attachments = attachments,
            initialAttachmentId = qrShownId,
            categoryColor = categoryColor,
            categoryIcon = categoryIcon,
            onDismiss = { qrViewerId = null },
            onEdit = onEditDocument,
            onError = { error = it },
        )
    }
    val target = deleteTarget
    if (target != null) {
        val targetName = target.originalName?.takeIf { it.isNotBlank() }
            ?: paperAttachmentKindLabel(target.mime, strings)
        AppSheet(
            onDismissRequest = { deleteTarget = null },
            title = strings.paperAttachmentRemoveTitle,
            primaryLabel = strings.paperAttachmentRemoveAction,
            onPrimary = {
                deleteTarget = null
                deleteAttachment(target)
            },
            destructive = true,
            secondaryLabel = strings.cancel,
            onSecondary = { deleteTarget = null },
        ) {
            Text(
                strings.paperAttachmentRemoveBody
                    .replace("{name}", targetName)
                    .replace("{document}", paperDocumentName(document)),
                fontSize = 13.5.sp,
                color = palette.foreground,
            )
            Text(
                strings.paperAttachmentRemoveNote,
                fontSize = 12.sp,
                color = palette.mutedForeground,
            )
        }
    }
}
