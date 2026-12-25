package com.rferic.zero27apps.ui.papers

import android.graphics.Bitmap
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Edit
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import com.rferic.zero27apps.data.DocumentDto
import com.rferic.zero27apps.papers.local.PaperAttachment
import com.rferic.zero27apps.papers.local.PaperAttachmentError
import com.rferic.zero27apps.papers.local.PaperAttachmentException
import com.rferic.zero27apps.papers.local.PaperAttachmentMimes
import com.rferic.zero27apps.papers.local.PaperAttachmentOpener
import com.rferic.zero27apps.papers.local.PaperAttachmentStore
import com.rferic.zero27apps.papers.local.PaperImageDecoder
import com.rferic.zero27apps.papers.local.PaperQrCrop
import com.rferic.zero27apps.papers.local.PaperQrDecoder
import com.rferic.zero27apps.ui.components.BottomActionDock
import com.rferic.zero27apps.ui.components.primaryDockAction
import com.rferic.zero27apps.ui.i18n.LocalStrings
import com.rferic.zero27apps.ui.screens.DocumentExpiryBadge
import com.rferic.zero27apps.ui.screens.maskedDocumentNumber
import com.rferic.zero27apps.ui.screens.paperAttachmentKindIcon
import com.rferic.zero27apps.ui.screens.paperAttachmentKindLabel
import com.rferic.zero27apps.ui.screens.paperAttachmentsCountLabel
import com.rferic.zero27apps.ui.screens.paperCategoryStyle
import com.rferic.zero27apps.ui.screens.paperDocumentName
import com.rferic.zero27apps.ui.screens.paperExpiryProjection
import com.rferic.zero27apps.ui.screens.paperStateLabel
import com.rferic.zero27apps.ui.theme.LocalPalette
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch

/**
 * Full-height QR viewer shared by the document list and the detail sheet: a
 * compact document header (category, state, expiry, name, subject and masked
 * number), an "Edit" shortcut, a file selector when the document has several
 * attachments and, for the selected file, the decrypted image preview plus the
 * existing QR content actions. Files without a QR are listed too and show
 * "This file has no QR" without asking for the screen lock. The payload is
 * decoded in memory and never stored or logged.
 */
@Composable
fun PaperQrViewerDialog(
    document: DocumentDto,
    store: PaperAttachmentStore,
    attachments: List<PaperAttachment>,
    onDismiss: () -> Unit,
    modifier: Modifier = Modifier,
    initialAttachmentId: String? = null,
    categoryColor: String = "",
    categoryIcon: String = "",
    onEdit: (() -> Unit)? = null,
    onOpenDocument: (() -> Unit)? = null,
    onError: (PaperAttachmentError) -> Unit = {},
) {
    val strings = LocalStrings.current
    val palette = LocalPalette.current
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val defaultId = remember(attachments, initialAttachmentId) {
        initialAttachmentId?.takeIf { id -> attachments.any { it.attachmentId == id } }
            ?: attachments.firstOrNull { it.qr }?.attachmentId
            ?: attachments.firstOrNull()?.attachmentId
    }
    var selectedId by remember(attachments, initialAttachmentId) { mutableStateOf(defaultId) }
    val selected = attachments.firstOrNull { it.attachmentId == selectedId }
        ?: attachments.firstOrNull { it.qr }
        ?: attachments.firstOrNull()
    val selectedKey = selected?.attachmentId
    var content by remember(selectedKey) { mutableStateOf<String?>(null) }
    var bitmap by remember(selectedKey) { mutableStateOf<Bitmap?>(null) }
    var qrCrop by remember(selectedKey) { mutableStateOf<PaperQrCrop?>(null) }
    var loading by remember(selectedKey) { mutableStateOf(selected?.qr == true) }
    var error by remember(selectedKey) { mutableStateOf<PaperAttachmentError?>(null) }
    var openingFile by remember(selectedKey) { mutableStateOf(false) }
    var openError by remember(selectedKey) { mutableStateOf<PaperAttachmentError?>(null) }

    fun openAttachmentFile(attachment: PaperAttachment) {
        if (openingFile) return
        scope.launch {
            openingFile = true
            openError = null
            try {
                PaperAttachmentOpener.openAttachment(context, store, attachment.attachmentId)
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (failure: PaperAttachmentException) {
                openError = failure.error
                onError(failure.error)
            } catch (_: Exception) {
                openError = PaperAttachmentError.READ_FAILED
                onError(PaperAttachmentError.READ_FAILED)
            } finally {
                openingFile = false
            }
        }
    }

    DisposableEffect(selectedKey) {
        onDispose { bitmap?.recycle() }
    }

    LaunchedEffect(selectedKey) {
        val attachment = selected
        bitmap = null
        content = null
        qrCrop = null
        error = null
        if (attachment == null || !attachment.qr) {
            loading = false
            return@LaunchedEffect
        }
        loading = true
        try {
            val stored = store.readAttachment(attachment.attachmentId)
            val detection = try {
                if (stored.attachment.mime != PaperAttachmentMimes.PDF) {
                    bitmap = runCatching { PaperImageDecoder.decode(stored.bytes) }.getOrNull()
                }
                PaperQrDecoder.detect(stored.bytes)
            } finally {
                stored.bytes.fill(0)
            }
            content = detection?.text
            val detectedCrop = detection?.crop
            qrCrop = detectedCrop ?: attachment.qrCrop
            if (detectedCrop != null && attachment.qrCrop == null) {
                // Older entries had no crop rect: save it lazily for next time.
                try {
                    store.refreshQrCrop(attachment.attachmentId, detectedCrop)
                } catch (cancelled: CancellationException) {
                    throw cancelled
                } catch (_: Exception) {
                    // Metadata refresh is best effort; the crop still renders.
                }
            }
            loading = false
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (failure: PaperAttachmentException) {
            error = failure.error
            onError(failure.error)
            loading = false
        } catch (_: Exception) {
            error = PaperAttachmentError.READ_FAILED
            onError(PaperAttachmentError.READ_FAILED)
            loading = false
        }
    }

    Dialog(
        onDismissRequest = onDismiss,
        properties = DialogProperties(usePlatformDefaultWidth = false),
    ) {
        Box(
            modifier = modifier
                .fillMaxSize()
                .padding(top = 26.dp),
        ) {
            Surface(
                modifier = Modifier.fillMaxSize(),
                color = palette.background,
                shape = RoundedCornerShape(topStart = 24.dp, topEnd = 24.dp),
            ) {
                Column(modifier = Modifier.fillMaxSize()) {
                    QrViewerHeader(
                        document = document,
                        attachmentsCount = attachments.size,
                        categoryColor = categoryColor,
                        categoryIcon = categoryIcon,
                        onClose = onDismiss,
                        onEdit = onEdit,
                    )
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .weight(1f)
                            .verticalScroll(rememberScrollState())
                            .padding(horizontal = 14.dp)
                            .padding(bottom = 20.dp),
                        verticalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        if (attachments.isEmpty()) {
                            QrMessageCard(
                                title = strings.paperQrNoFilesTitle,
                                body = strings.paperQrNoFilesBody,
                                actionLabel = if (onOpenDocument != null) {
                                    strings.paperQrOpenDocument
                                } else {
                                    null
                                },
                                onAction = onOpenDocument,
                                tag = "paper-qr-no-files",
                            )
                        } else {
                            if (attachments.size > 1) {
                                Text(
                                    strings.paperQrFileOf
                                        .replace("{index}", ((attachments.indexOf(selected) + 1).coerceAtLeast(1)).toString())
                                        .replace("{count}", attachments.size.toString()),
                                    fontSize = 10.sp,
                                    fontWeight = FontWeight.ExtraBold,
                                    letterSpacing = 0.8.sp,
                                    color = palette.mutedForeground,
                                )
                                Row(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .horizontalScroll(rememberScrollState())
                                        .testTag("paper-qr-file-selector"),
                                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                                ) {
                                    attachments.forEach { attachment ->
                                        QrFileOption(
                                            attachment = attachment,
                                            selected = attachment.attachmentId == selected?.attachmentId,
                                            onClick = { selectedId = attachment.attachmentId },
                                        )
                                    }
                                }
                            }
                            val attachment = selected
                            when {
                                attachment == null -> Unit
                                error != null -> Text(
                                    error!!.userMessage(strings),
                                    color = MaterialTheme.colorScheme.error,
                                    fontSize = 13.sp,
                                )
                                !attachment.qr -> QrMessageCard(
                                    title = strings.paperQrFileNoQr,
                                    body = strings.paperQrFileNoQrBody.replace(
                                        "{name}",
                                        attachment.originalName?.takeIf { it.isNotBlank() }
                                            ?: strings.paperAttachmentPhoto,
                                    ),
                                    actionLabel = if (onOpenDocument != null) {
                                        strings.paperQrOpenDocument
                                    } else {
                                        null
                                    },
                                    onAction = onOpenDocument,
                                    tag = "paper-qr-no-qr",
                                    onOpenFile = { openAttachmentFile(attachment) },
                                    openFileEnabled = !openingFile,
                                )
                                loading -> Row(
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                                ) {
                                    CircularProgressIndicator(color = palette.accent)
                                    Text(
                                        strings.paperQrChecking,
                                        color = palette.mutedForeground,
                                        fontSize = 12.sp,
                                    )
                                }
                                content == null -> QrMessageCard(
                                    title = strings.paperQrFileNoQr,
                                    body = strings.paperQrNoQrFound,
                                    actionLabel = null,
                                    onAction = null,
                                    tag = "paper-qr-not-found",
                                    onOpenFile = { openAttachmentFile(attachment) },
                                    openFileEnabled = !openingFile,
                                )
                                else -> {
                                    val shown = bitmap
                                    if (shown != null) {
                                        Image(
                                            bitmap = shown.asImageBitmap(),
                                            contentDescription = attachment.originalName,
                                            contentScale = ContentScale.Fit,
                                            modifier = Modifier
                                                .fillMaxWidth()
                                                .heightIn(max = 190.dp)
                                                .border(1.dp, palette.border, RoundedCornerShape(14.dp)),
                                        )
                                    }
                                    Column(
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .background(palette.surface, RoundedCornerShape(16.dp))
                                            .border(1.dp, palette.border, RoundedCornerShape(16.dp))
                                            .padding(12.dp),
                                        verticalArrangement = Arrangement.spacedBy(8.dp),
                                    ) {
                                        Row(
                                            verticalAlignment = Alignment.CenterVertically,
                                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                                        ) {
                                            Box(
                                                modifier = Modifier
                                                    .background(
                                                        palette.accent.copy(alpha = 0.14f),
                                                        RoundedCornerShape(999.dp),
                                                    )
                                                    .border(
                                                        1.dp,
                                                        palette.accent.copy(alpha = 0.35f),
                                                        RoundedCornerShape(999.dp),
                                                    )
                                                    .padding(horizontal = 8.dp, vertical = 3.dp),
                                            ) {
                                                Text(
                                                    strings.paperQrDetected,
                                                    fontSize = 11.sp,
                                                    fontWeight = FontWeight.Bold,
                                                    color = palette.accent,
                                                )
                                            }
                                        }
                                        Text(
                                            strings.paperQrContentLabel,
                                            fontSize = 9.5.sp,
                                            fontWeight = FontWeight.ExtraBold,
                                            letterSpacing = 0.8.sp,
                                            color = palette.mutedForeground,
                                        )
                                        PaperQrActionsContent(
                                            content = content!!,
                                            originalBitmap = bitmap,
                                            originalCrop = qrCrop,
                                            modifier = Modifier.fillMaxWidth(),
                                            onOpenFile = { openAttachmentFile(attachment) },
                                            openFileEnabled = !openingFile,
                                        )
                                    }
                                }
                            }
                            openError?.let { failure ->
                                Text(
                                    failure.userMessage(strings),
                                    color = MaterialTheme.colorScheme.error,
                                    fontSize = 12.sp,
                                )
                            }
                        }
                    }
                    if (onEdit != null) {
                        BottomActionDock(
                            navigationBarsPadding = true,
                            actions = listOf(
                                primaryDockAction(
                                    label = strings.edit,
                                    onClick = onEdit,
                                    icon = Icons.Filled.Edit,
                                ),
                            ),
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun QrViewerHeader(
    document: DocumentDto,
    attachmentsCount: Int,
    categoryColor: String,
    categoryIcon: String,
    onClose: () -> Unit,
    onEdit: (() -> Unit)?,
) {
    val strings = LocalStrings.current
    val palette = LocalPalette.current
    val style = paperCategoryStyle(
        categoryKey = document.categoryKey,
        color = categoryColor.ifBlank { document.categoryColor }.takeIf { it.isNotBlank() },
        icon = categoryIcon.ifBlank { document.categoryIcon }.takeIf { it.isNotBlank() },
        categories = emptyList(),
    )
    val subtitle = listOfNotNull(
        document.subject?.trim()?.takeIf { it.isNotEmpty() },
        maskedDocumentNumber(document.numberLast4),
        if (attachmentsCount > 0) {
            paperAttachmentsCountLabel(attachmentsCount, strings)
        } else {
            null
        },
    ).joinToString(" · ")
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .padding(start = 6.dp, end = 12.dp, top = 8.dp, bottom = 10.dp),
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        Row(
            verticalAlignment = Alignment.Top,
            horizontalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            IconButton(onClick = onClose, modifier = Modifier.size(44.dp)) {
                Icon(
                    Icons.Filled.Close,
                    contentDescription = strings.paperAttachmentClose,
                    tint = palette.foreground,
                )
            }
            Column(
                modifier = Modifier.weight(1f).padding(top = 2.dp),
                verticalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                Row(
                    horizontalArrangement = Arrangement.spacedBy(5.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    PaperCategoryChip(
                        label = document.categoryLabel,
                        color = style.color,
                        icon = style.icon,
                    )
                    Text(
                        paperStateLabel(document.state, strings),
                        fontSize = 10.5.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = palette.mutedForeground,
                        modifier = Modifier
                            .background(palette.surface, RoundedCornerShape(999.dp))
                            .border(1.dp, palette.border, RoundedCornerShape(999.dp))
                            .padding(horizontal = 8.dp, vertical = 3.dp),
                    )
                }
                Text(
                    paperDocumentName(document),
                    fontSize = 18.sp,
                    fontWeight = FontWeight.Bold,
                    color = palette.foreground,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                )
                DocumentExpiryBadge(paperExpiryProjection(document))
                if (subtitle.isNotEmpty()) {
                    Text(
                        subtitle,
                        fontSize = 11.5.sp,
                        color = palette.mutedForeground,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            }
        }
    }
}

@Composable
private fun QrFileOption(
    attachment: PaperAttachment,
    selected: Boolean,
    onClick: () -> Unit,
) {
    val strings = LocalStrings.current
    val palette = LocalPalette.current
    val shape = RoundedCornerShape(13.dp)
    val name = attachment.originalName?.takeIf { it.isNotBlank() }
        ?: paperAttachmentKindLabel(attachment.mime, strings)
    Row(
        modifier = Modifier
            .heightIn(min = 48.dp)
            .background(
                if (selected) palette.accent.copy(alpha = 0.10f) else palette.surface,
                shape,
            )
            .border(
                1.dp,
                if (selected) palette.accent else palette.border,
                shape,
            )
            .semantics { this.selected = selected }
            .clickable(role = Role.Button, onClick = onClick)
            .testTag("paper-qr-file-${attachment.attachmentId}")
            .padding(horizontal = 9.dp, vertical = 7.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Box(
            modifier = Modifier
                .size(30.dp)
                .background(palette.accent.copy(alpha = 0.14f), RoundedCornerShape(9.dp)),
            contentAlignment = Alignment.Center,
        ) {
            Icon(
                imageVector = paperAttachmentIcon(paperAttachmentKindIcon(attachment.mime)),
                contentDescription = null,
                tint = palette.accent,
                modifier = Modifier.size(16.dp),
            )
        }
        Column(modifier = Modifier.heightIn(min = 30.dp), verticalArrangement = Arrangement.Center) {
            Text(
                name,
                fontSize = 12.sp,
                fontWeight = FontWeight.SemiBold,
                color = palette.foreground,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.width(112.dp),
            )
            Text(
                if (attachment.qr) strings.paperQrDetected else strings.paperQrNoQrShort,
                fontSize = 10.sp,
                color = if (attachment.qr) palette.accent else palette.mutedForeground,
                maxLines = 1,
            )
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun QrMessageCard(
    title: String,
    body: String,
    actionLabel: String?,
    onAction: (() -> Unit)?,
    tag: String,
    onOpenFile: (() -> Unit)? = null,
    openFileEnabled: Boolean = true,
) {
    val strings = LocalStrings.current
    val palette = LocalPalette.current
    val shape = RoundedCornerShape(16.dp)
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .background(palette.surface, shape)
            .border(1.dp, palette.border, shape)
            .testTag(tag)
            .padding(14.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Box(
            modifier = Modifier
                .size(38.dp)
                .background(palette.muted, RoundedCornerShape(11.dp)),
            contentAlignment = Alignment.Center,
        ) {
            PaperQrGlyph(tint = palette.mutedForeground, modifier = Modifier.size(19.dp))
        }
        Text(title, fontSize = 14.sp, fontWeight = FontWeight.Bold, color = palette.foreground)
        Text(body, fontSize = 12.sp, color = palette.mutedForeground)
        if (onOpenFile != null || (actionLabel != null && onAction != null)) {
            FlowRow(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                if (onOpenFile != null) {
                    PaperQrActionButton(
                        label = strings.paperQrOpenFile,
                        icon = paperAttachmentIcon("open-file"),
                        onClick = onOpenFile,
                        enabled = openFileEnabled,
                        tag = "$tag-open-file",
                    )
                }
                if (actionLabel != null && onAction != null) {
                    PaperQrActionButton(
                        label = actionLabel,
                        icon = paperAttachmentIcon("file"),
                        onClick = onAction,
                        tag = "$tag-document",
                    )
                }
            }
        }
    }
}
