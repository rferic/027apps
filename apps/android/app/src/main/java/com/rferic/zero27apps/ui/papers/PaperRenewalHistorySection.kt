package com.rferic.zero27apps.ui.papers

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
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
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
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.rferic.zero27apps.data.DocumentDto
import com.rferic.zero27apps.papers.local.PaperAttachment
import com.rferic.zero27apps.papers.local.PaperAttachmentError
import com.rferic.zero27apps.papers.local.PaperAttachmentException
import com.rferic.zero27apps.papers.local.PaperAttachmentSharer
import com.rferic.zero27apps.papers.local.PaperAttachmentStore
import com.rferic.zero27apps.papers.local.PaperRenewalCycleRecord
import com.rferic.zero27apps.ui.components.AppSheet
import com.rferic.zero27apps.ui.components.LoadingIndicator
import com.rferic.zero27apps.ui.components.SelectableText
import com.rferic.zero27apps.ui.i18n.LocalStrings
import com.rferic.zero27apps.ui.screens.formatPaperSize
import com.rferic.zero27apps.ui.screens.groupPaperAttachmentsByCycle
import com.rferic.zero27apps.ui.screens.paperAttachmentKindLabel
import com.rferic.zero27apps.ui.screens.paperCycleNumberLabel
import com.rferic.zero27apps.ui.screens.paperCycleStateLabel
import com.rferic.zero27apps.ui.screens.paperCycleTitle
import com.rferic.zero27apps.ui.screens.paperDocumentName
import com.rferic.zero27apps.ui.theme.LocalPalette
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch

/**
 * Renewal history of one document: newest cycle first, each with its dates,
 * state, masked `number_last4` and its own local files. Old-cycle files can be
 * opened, QR-viewed, shared and deleted; listing never asks for the screen
 * lock and nothing leaves the phone except through the system share sheet.
 */
@Composable
internal fun PaperRenewalHistorySection(
    document: DocumentDto,
    cycles: List<PaperRenewalCycleRecord>,
    store: PaperAttachmentStore?,
    locale: String,
    refreshKey: Int,
    modifier: Modifier = Modifier,
    onAttachmentsChanged: () -> Unit = {},
) {
    val strings = LocalStrings.current
    val palette = LocalPalette.current
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var allAttachments by remember(document.id) { mutableStateOf<List<PaperAttachment>>(emptyList()) }
    var loading by remember(document.id) { mutableStateOf(store != null) }
    var error by remember(document.id) { mutableStateOf<PaperAttachmentError?>(null) }
    var viewing by remember(document.id) { mutableStateOf<PaperAttachment?>(null) }
    var qrAttachments by remember(document.id) { mutableStateOf<List<PaperAttachment>?>(null) }
    var qrInitialId by remember(document.id) { mutableStateOf<String?>(null) }
    var deleteTarget by remember(document.id) { mutableStateOf<PaperAttachment?>(null) }
    var sharing by remember(document.id) { mutableStateOf(false) }

    LaunchedEffect(document.id, store, refreshKey) {
        val currentStore = store
        if (currentStore == null) {
            allAttachments = emptyList()
            loading = false
            return@LaunchedEffect
        }
        loading = true
        try {
            allAttachments = currentStore.listAttachments(document.id)
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (failure: PaperAttachmentException) {
            error = failure.error
            allAttachments = emptyList()
        } catch (_: Exception) {
            error = PaperAttachmentError.READ_FAILED
            allAttachments = emptyList()
        } finally {
            loading = false
        }
    }

    val groups = remember(allAttachments) { groupPaperAttachmentsByCycle(allAttachments) }
    val syntheticCycles = groups.byCycle.keys
        .filter { id -> cycles.none { it.id == id } }
        .map { id -> PaperRenewalCycleRecord(id = id, documentId = document.id) }
    val shownCycles = cycles + syntheticCycles

    fun deleteHistoryAttachment(attachment: PaperAttachment) {
        val currentStore = store ?: return
        scope.launch {
            error = null
            try {
                currentStore.deleteAttachment(attachment.attachmentId)
                allAttachments = allAttachments.filterNot { it.attachmentId == attachment.attachmentId }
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

    fun shareCycle(cycleId: String, files: List<PaperAttachment>) {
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
            SelectableText(
                strings.paperRenewalHistory,
                fontSize = 15.sp,
                fontWeight = FontWeight.Bold,
                color = palette.foreground,
                modifier = Modifier.weight(1f),
            )
            if (shownCycles.isNotEmpty()) {
                Text(
                    "${shownCycles.size}",
                    fontSize = 11.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = palette.mutedForeground,
                    modifier = Modifier
                        .background(palette.muted, RoundedCornerShape(999.dp))
                        .padding(horizontal = 8.dp, vertical = 3.dp),
                )
            }
        }
        error?.let { failure ->
            Text(
                failure.userMessage(strings),
                color = MaterialTheme.colorScheme.error,
                fontSize = 12.sp,
            )
        }
        if (loading) {
            LoadingIndicator()
        } else if (shownCycles.isEmpty()) {
            SelectableText(
                strings.paperNoRenewals,
                fontSize = 12.sp,
                color = palette.mutedForeground,
            )
        } else {
            shownCycles.forEach { cycle ->
                val files = groups.byCycle[cycle.id].orEmpty()
                val cycleShape = RoundedCornerShape(15.dp)
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .background(palette.background, cycleShape)
                        .border(1.dp, palette.border, cycleShape)
                        .padding(11.dp)
                        .testTag("paper-history-cycle-${cycle.id}"),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.Top,
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            SelectableText(
                                paperCycleTitle(cycle, strings),
                                fontSize = 13.5.sp,
                                fontWeight = FontWeight.Bold,
                                color = palette.foreground,
                            )
                            cycle.expiresBefore?.takeIf { it.isNotBlank() }?.let { before ->
                                SelectableText(
                                    strings.paperHistoryUntil.replace(
                                        "{date}",
                                        paperDateFormat(before, locale),
                                    ),
                                    fontSize = 11.sp,
                                    color = palette.mutedForeground,
                                )
                            }
                        }
                        SelectableText(
                            paperCycleStateLabel(cycle, strings),
                            fontSize = 10.5.sp,
                            fontWeight = FontWeight.SemiBold,
                            color = palette.accent,
                            modifier = Modifier
                                .background(palette.accent.copy(alpha = 0.12f), RoundedCornerShape(999.dp))
                                .border(
                                    1.dp,
                                    palette.accent.copy(alpha = 0.35f),
                                    RoundedCornerShape(999.dp),
                                )
                                .padding(horizontal = 8.dp, vertical = 3.dp),
                        )
                    }
                    cycle.expiresAfter?.takeIf { it.isNotBlank() }?.let { after ->
                        SelectableText(
                            strings.paperHistoryNewExpiry.replace(
                                "{date}",
                                paperDateFormat(after, locale),
                            ),
                            fontSize = 11.5.sp,
                            color = palette.mutedForeground,
                        )
                    }
                    cycle.finishedOn?.takeIf { it.isNotBlank() }?.let { finished ->
                        SelectableText(
                            strings.paperHistoryRenewedOn.replace(
                                "{date}",
                                paperDateFormat(finished, locale),
                            ),
                            fontSize = 11.5.sp,
                            color = palette.mutedForeground,
                        )
                    }
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        SelectableText(
                            strings.paperHistoryNumber,
                            fontSize = 10.5.sp,
                            fontWeight = FontWeight.SemiBold,
                            color = palette.mutedForeground,
                        )
                        SelectableText(
                            paperCycleNumberLabel(cycle.numberLast4, strings),
                            fontSize = 12.5.sp,
                            fontWeight = FontWeight.SemiBold,
                            color = palette.foreground,
                            modifier = Modifier.testTag("paper-history-number-${cycle.id}"),
                        )
                    }
                    if (files.isEmpty()) {
                        SelectableText(
                            strings.paperHistoryNoFiles,
                            fontSize = 11.5.sp,
                            color = palette.mutedForeground,
                        )
                    } else {
                        files.forEach { attachment ->
                            val name = attachment.originalName?.takeIf { it.isNotBlank() }
                                ?: paperAttachmentKindLabel(attachment.mime, strings)
                            val date = paperAttachmentDate(attachment.createdAt, locale)
                            val meta = listOfNotNull(
                                formatPaperSize(attachment.size),
                                date.takeIf { it.isNotBlank() },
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
                                        .heightIn(min = 52.dp)
                                        .background(palette.surface, rowShape)
                                        .border(1.dp, palette.border, rowShape)
                                        .clickable { viewing = attachment }
                                        .testTag("paper-history-file-${attachment.attachmentId}")
                                        .padding(start = 6.dp, end = 8.dp, top = 6.dp, bottom = 6.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(9.dp),
                                ) {
                                    Box(
                                        modifier = Modifier
                                            .size(36.dp)
                                            .background(
                                                palette.accent.copy(alpha = 0.12f),
                                                RoundedCornerShape(10.dp),
                                            ),
                                        contentAlignment = Alignment.Center,
                                    ) {
                                        Icon(
                                            imageVector = paperAttachmentIcon(
                                                if (attachment.mime == "application/pdf") "file" else "image",
                                            ),
                                            contentDescription = null,
                                            tint = palette.accent,
                                            modifier = Modifier.size(17.dp),
                                        )
                                    }
                                    Column(
                                        modifier = Modifier.weight(1f),
                                        verticalArrangement = Arrangement.spacedBy(1.dp),
                                    ) {
                                        Text(
                                            name,
                                            fontSize = 12.5.sp,
                                            fontWeight = FontWeight.SemiBold,
                                            color = palette.foreground,
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis,
                                        )
                                        Text(
                                            meta,
                                            fontSize = 11.sp,
                                            color = palette.mutedForeground,
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis,
                                        )
                                    }
                                }
                                if (attachment.qr) {
                                    Box(
                                        modifier = Modifier
                                            .size(42.dp)
                                            .clickable(
                                                role = Role.Button,
                                                onClick = {
                                                    qrAttachments = files
                                                    qrInitialId = attachment.attachmentId
                                                },
                                            )
                                            .semantics { contentDescription = strings.paperQrActions }
                                            .testTag("paper-history-qr-${attachment.attachmentId}"),
                                        contentAlignment = Alignment.Center,
                                    ) {
                                        Box(
                                            modifier = Modifier
                                                .size(30.dp)
                                                .background(
                                                    palette.accent.copy(alpha = 0.14f),
                                                    RoundedCornerShape(9.dp),
                                                )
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
                                        .size(42.dp)
                                        .testTag("paper-history-delete-${attachment.attachmentId}"),
                                ) {
                                    Icon(
                                        imageVector = paperAttachmentIcon("trash"),
                                        contentDescription = strings.paperAttachmentDelete,
                                        tint = palette.destructive.copy(alpha = 0.85f),
                                        modifier = Modifier.size(18.dp),
                                    )
                                }
                            }
                        }
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.End,
                        ) {
                            TextButton(
                                onClick = { shareCycle(cycle.id, files) },
                                enabled = !sharing,
                                modifier = Modifier.testTag("paper-history-share-${cycle.id}"),
                                contentPadding = PaddingValues(horizontal = 8.dp, vertical = 4.dp),
                            ) {
                                Icon(
                                    imageVector = paperAttachmentIcon("send"),
                                    contentDescription = null,
                                    tint = palette.accent,
                                    modifier = Modifier.size(14.dp),
                                )
                                Spacer(Modifier.width(5.dp))
                                Text(
                                    strings.paperAttachmentSend,
                                    fontSize = 12.sp,
                                    fontWeight = FontWeight.SemiBold,
                                )
                            }
                        }
                    }
                }
            }
        }
    }

    val currentStore = store
    val shown = viewing
    if (shown != null && currentStore != null) {
        PaperAttachmentViewerDialog(
            store = currentStore,
            attachment = shown,
            onDismiss = { viewing = null },
            onError = { error = it },
        )
    }
    val qrFiles = qrAttachments
    if (qrFiles != null && currentStore != null) {
        PaperQrViewerDialog(
            document = document,
            store = currentStore,
            attachments = qrFiles,
            initialAttachmentId = qrInitialId,
            categoryColor = document.categoryColor,
            categoryIcon = document.categoryIcon,
            onDismiss = {
                qrAttachments = null
                qrInitialId = null
            },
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
                deleteHistoryAttachment(target)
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
