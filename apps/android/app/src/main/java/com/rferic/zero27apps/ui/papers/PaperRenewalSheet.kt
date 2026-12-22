package com.rferic.zero27apps.ui.papers

import android.app.Activity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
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
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.rferic.zero27apps.data.DocumentDto
import com.rferic.zero27apps.papers.local.PaperAttachment
import com.rferic.zero27apps.papers.local.PaperAttachmentError
import com.rferic.zero27apps.papers.local.PaperAttachmentException
import com.rferic.zero27apps.papers.local.PaperAttachmentInput
import com.rferic.zero27apps.papers.local.PaperFilePicker
import com.rferic.zero27apps.papers.local.PaperOldCycleFilesAction
import com.rferic.zero27apps.papers.local.PaperRenewalFilesSource
import com.rferic.zero27apps.ui.components.AppSheet
import com.rferic.zero27apps.ui.components.LoadingIndicator
import com.rferic.zero27apps.ui.i18n.LocalStrings
import com.rferic.zero27apps.ui.screens.DOCUMENT_NUMBER_MAX_LENGTH
import com.rferic.zero27apps.ui.screens.PaperPendingAttachment
import com.rferic.zero27apps.ui.screens.PaperRenewalDraft
import com.rferic.zero27apps.ui.screens.PaperRenewalNumberMode
import com.rferic.zero27apps.ui.screens.formatPaperSize
import com.rferic.zero27apps.ui.screens.maskedDocumentNumber
import com.rferic.zero27apps.ui.screens.normalizeDocumentNumberInput
import com.rferic.zero27apps.ui.screens.paperAttachmentKindLabel
import com.rferic.zero27apps.ui.screens.paperRenewalExpiryIssue
import com.rferic.zero27apps.ui.screens.paperRenewalFileSlots
import com.rferic.zero27apps.ui.screens.paperRenewalFilesIssue
import com.rferic.zero27apps.ui.screens.paperRenewalIssueLabel
import com.rferic.zero27apps.ui.screens.paperRenewalNumberIssue
import com.rferic.zero27apps.ui.theme.LocalPalette
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch

/**
 * Renewal sheet in two steps: step 1 picks the new expiry date; step 2 asks
 * whether the number changes, where the new cycle's files come from, what
 * happens to the previous cycle's files (keep in history by default or delete
 * them), and shows a summary before confirming. Existing in-progress renewals
 * use the same sheet and only finish.
 */
@Composable
internal fun PaperRenewalSheet(
    document: DocumentDto,
    draft: PaperRenewalDraft,
    currentAttachments: List<PaperAttachment>,
    totalAttachments: Int,
    locale: String,
    storeAvailable: Boolean,
    busy: Boolean,
    error: String?,
    onDraftChange: (PaperRenewalDraft) -> Unit,
    onDismiss: () -> Unit,
    onTakePhoto: (remainingSlots: Int) -> Unit,
    onAddInputs: (List<PaperAttachmentInput>) -> Unit,
    onAttachmentError: (PaperAttachmentError) -> Unit,
    onConfirm: () -> Unit,
) {
    val strings = LocalStrings.current
    val palette = LocalPalette.current
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var localError by remember { mutableStateOf<String?>(null) }

    fun updateDraft(next: PaperRenewalDraft) {
        localError = null
        onDraftChange(next)
    }

    val currentExpiryDate = document.expiresOn
        ?.takeIf { it.isNotBlank() }
        ?.let { paperDateFormat(it, locale) }
        ?: "—"
    val newExpiryDate = draft.expiry
        .takeIf { it.isNotBlank() }
        ?.let { paperDateFormat(it, locale) }
        ?: "—"
    val currentMasked = maskedDocumentNumber(document.numberLast4)
        ?: strings.documentNumberEmpty
    val remainingSlots = (
        paperRenewalFileSlots(
            totalExisting = totalAttachments,
            currentCycleCount = currentAttachments.size,
            oldFilesAction = draft.oldFilesAction,
        ) - draft.pickedFiles.size
        ).coerceAtLeast(0)
    val filesAvailable = storeAvailable && remainingSlots > 0 && !busy

    val picker = rememberLauncherForActivityResult(
        ActivityResultContracts.StartActivityForResult(),
    ) { result ->
        val uri = result.data?.data
        if (result.resultCode != Activity.RESULT_OK || uri == null) return@rememberLauncherForActivityResult
        scope.launch {
            try {
                val picked = PaperFilePicker.readSelection(context, uri)
                onAddInputs(listOf(picked.toInput()))
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (failure: PaperAttachmentException) {
                onAttachmentError(failure.error)
            } catch (_: Exception) {
                onAttachmentError(PaperAttachmentError.READ_FAILED)
            }
        }
    }

    fun validateStep1(): Boolean {
        val issue = paperRenewalExpiryIssue(draft.expiry, document.expiresOn)
        if (issue != null) {
            localError = paperRenewalIssueLabel(issue, strings)
            return false
        }
        return true
    }

    fun validateStep2(): Boolean {
        val expiryIssue = paperRenewalExpiryIssue(draft.expiry, document.expiresOn)
        if (expiryIssue != null) {
            localError = paperRenewalIssueLabel(expiryIssue, strings)
            return false
        }
        val numberIssue = paperRenewalNumberIssue(draft.numberMode, draft.newNumber)
        if (numberIssue != null) {
            localError = paperRenewalIssueLabel(numberIssue, strings)
            return false
        }
        val filesIssue = paperRenewalFilesIssue(
            filesSource = draft.filesSource,
            newFileCount = draft.pickedFiles.size,
            totalExisting = totalAttachments,
            currentCycleCount = currentAttachments.size,
            oldFilesAction = draft.oldFilesAction,
        )
        if (filesIssue != null) {
            localError = paperRenewalIssueLabel(filesIssue, strings)
            return false
        }
        return true
    }

    fun startPhoto() {
        if (!storeAvailable) {
            localError = strings.paperAttachmentScreenLockRequired
            return
        }
        if (remainingSlots <= 0) {
            localError = strings.paperAttachmentTooMany
            return
        }
        updateDraft(draft.copy(filesSource = PaperRenewalFilesSource.NEW_FILES))
        onTakePhoto(remainingSlots)
    }

    fun startFile() {
        if (!storeAvailable) {
            localError = strings.paperAttachmentScreenLockRequired
            return
        }
        if (remainingSlots <= 0) {
            localError = strings.paperAttachmentTooMany
            return
        }
        updateDraft(draft.copy(filesSource = PaperRenewalFilesSource.NEW_FILES))
        try {
            picker.launch(PaperFilePicker.openDocumentIntent())
        } catch (_: Exception) {
            onAttachmentError(PaperAttachmentError.READ_FAILED)
        }
    }

    AppSheet(
        onDismissRequest = { if (!busy) onDismiss() },
        title = strings.paperRenew,
        subtitle = strings.paperRenewalStep.replace("{step}", draft.step.toString()),
        primaryLabel = if (draft.step == 1) {
            strings.paperRenewalContinue
        } else {
            strings.paperRenewalConfirm
        },
        onPrimary = {
            if (draft.step == 1) {
                if (validateStep1()) updateDraft(draft.copy(step = 2))
            } else {
                if (validateStep2()) onConfirm()
            }
        },
        primaryEnabled = !busy,
        secondaryLabel = if (draft.step == 1) strings.cancel else strings.paperRenewalBack,
        onSecondary = {
            if (draft.step == 1) onDismiss() else updateDraft(draft.copy(step = 1))
        },
    ) {
        Column(
            modifier = Modifier.fillMaxWidth().testTag("paper-renewal-sheet"),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            (localError ?: error)?.let { message ->
                Text(
                    message,
                    color = MaterialTheme.colorScheme.error,
                    fontSize = 12.5.sp,
                    fontWeight = FontWeight.SemiBold,
                )
            }
            if (busy) {
                LoadingIndicator()
            }
            if (draft.step == 1) {
                PaperDateField(
                    value = draft.expiry,
                    label = strings.paperNewExpiry,
                    locale = locale,
                    onValueChange = { updateDraft(draft.copy(expiry = it)) },
                    testTag = "paper-renewal-date",
                )
                Text(
                    strings.paperRenewalExpiryHelp
                        .replace("{current}", currentExpiryDate)
                        .replace("{next}", newExpiryDate),
                    fontSize = 12.sp,
                    color = palette.mutedForeground,
                )
            } else {
                RenewalNumberBlock(
                    draft = draft,
                    currentMasked = currentMasked,
                    updateDraft = ::updateDraft,
                )
                RenewalFilesBlock(
                    draft = draft,
                    currentAttachments = currentAttachments,
                    filesAvailable = filesAvailable,
                    storeAvailable = storeAvailable,
                    remainingSlots = remainingSlots,
                    updateDraft = ::updateDraft,
                    onStartPhoto = ::startPhoto,
                    onStartFile = ::startFile,
                    onRemovePicked = { item ->
                        updateDraft(draft.copy(pickedFiles = draft.pickedFiles.filterNot { it.key == item.key }))
                    },
                )
                RenewalOldFilesBlock(
                    draft = draft,
                    hasCurrentFiles = currentAttachments.isNotEmpty(),
                    updateDraft = ::updateDraft,
                )
                RenewalSummary(
                    draft = draft,
                    currentExpiryDate = currentExpiryDate,
                    newExpiryDate = newExpiryDate,
                    currentMasked = currentMasked,
                    currentFileCount = currentAttachments.size,
                )
            }
        }
    }
}

@Composable
private fun RenewalNumberBlock(
    draft: PaperRenewalDraft,
    currentMasked: String,
    updateDraft: (PaperRenewalDraft) -> Unit,
) {
    val strings = LocalStrings.current
    val palette = LocalPalette.current
    val selectedShape = RoundedCornerShape(12.dp)
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Text(
            strings.paperRenewalNumberQuestion,
            fontSize = 13.sp,
            fontWeight = FontWeight.SemiBold,
            color = palette.foreground,
        )
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            val keepSelected = draft.numberMode == PaperRenewalNumberMode.KEEP
            OutlinedButton(
                onClick = { updateDraft(draft.copy(numberMode = PaperRenewalNumberMode.KEEP, newNumber = "")) },
                modifier = Modifier.weight(1f).testTag("paper-renewal-keep-number"),
                shape = selectedShape,
                border = BorderStroke(
                    if (keepSelected) 1.5.dp else 1.dp,
                    if (keepSelected) palette.accent else palette.border,
                ),
                colors = ButtonDefaults.outlinedButtonColors(
                    contentColor = if (keepSelected) palette.accent else palette.foreground,
                ),
            ) {
                Text(strings.paperRenewalKeepNumber, fontSize = 12.sp, maxLines = 2)
            }
            val changeSelected = draft.numberMode == PaperRenewalNumberMode.CHANGE
            OutlinedButton(
                onClick = { updateDraft(draft.copy(numberMode = PaperRenewalNumberMode.CHANGE)) },
                modifier = Modifier.weight(1f).testTag("paper-renewal-change-number"),
                shape = selectedShape,
                border = BorderStroke(
                    if (changeSelected) 1.5.dp else 1.dp,
                    if (changeSelected) palette.accent else palette.border,
                ),
                colors = ButtonDefaults.outlinedButtonColors(
                    contentColor = if (changeSelected) palette.accent else palette.foreground,
                ),
            ) {
                Text(strings.paperRenewalChangeNumber, fontSize = 12.sp, maxLines = 2)
            }
        }
        if (draft.numberMode == PaperRenewalNumberMode.CHANGE) {
            OutlinedTextField(
                value = draft.newNumber,
                onValueChange = { updateDraft(draft.copy(newNumber = it.take(DOCUMENT_NUMBER_MAX_LENGTH))) },
                label = { Text(strings.paperRenewalNewNumber) },
                singleLine = true,
                keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Characters),
                modifier = Modifier.fillMaxWidth().testTag("paper-renewal-number"),
            )
            Text(
                strings.paperRenewalNewNumberHint.replace("{number}", currentMasked),
                fontSize = 11.5.sp,
                color = palette.mutedForeground,
            )
        } else {
            Text(
                strings.paperRenewalKeepNumberHint.replace("{number}", currentMasked),
                fontSize = 11.5.sp,
                color = palette.mutedForeground,
            )
        }
    }
}

@Composable
private fun RenewalFilesBlock(
    draft: PaperRenewalDraft,
    currentAttachments: List<PaperAttachment>,
    filesAvailable: Boolean,
    storeAvailable: Boolean,
    remainingSlots: Int,
    updateDraft: (PaperRenewalDraft) -> Unit,
    onStartPhoto: () -> Unit,
    onStartFile: () -> Unit,
    onRemovePicked: (PaperPendingAttachment) -> Unit,
) {
    val strings = LocalStrings.current
    val palette = LocalPalette.current
    val selectedShape = RoundedCornerShape(12.dp)
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Text(
            strings.paperRenewalFilesTitle,
            fontSize = 13.sp,
            fontWeight = FontWeight.SemiBold,
            color = palette.foreground,
        )
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            val currentSelected = draft.filesSource == PaperRenewalFilesSource.USE_CURRENT
            OutlinedButton(
                onClick = {
                    if (currentAttachments.isNotEmpty() || draft.pickedFiles.isNotEmpty()) {
                        updateDraft(
                            draft.copy(
                                filesSource = PaperRenewalFilesSource.USE_CURRENT,
                                pickedFiles = emptyList(),
                            ),
                        )
                    }
                },
                enabled = !draft.pickedFiles.isEmpty() || currentAttachments.isNotEmpty(),
                modifier = Modifier.weight(1f).testTag("paper-renewal-use-current"),
                shape = selectedShape,
                border = BorderStroke(
                    if (currentSelected) 1.5.dp else 1.dp,
                    if (currentSelected) palette.accent else palette.border,
                ),
                colors = ButtonDefaults.outlinedButtonColors(
                    contentColor = if (currentSelected) palette.accent else palette.foreground,
                ),
                contentPadding = androidx.compose.foundation.layout.PaddingValues(horizontal = 4.dp, vertical = 6.dp),
            ) {
                Text(
                    strings.paperRenewalUseCurrentFiles,
                    fontSize = 11.sp,
                    maxLines = 2,
                )
            }
            OutlinedButton(
                onClick = onStartPhoto,
                enabled = filesAvailable,
                modifier = Modifier.weight(1f).testTag("paper-renewal-photo"),
                shape = selectedShape,
                contentPadding = androidx.compose.foundation.layout.PaddingValues(horizontal = 4.dp, vertical = 6.dp),
            ) {
                Text(strings.paperAttachmentTakePhoto, fontSize = 11.sp, maxLines = 2)
            }
            OutlinedButton(
                onClick = onStartFile,
                enabled = filesAvailable,
                modifier = Modifier.weight(1f).testTag("paper-renewal-file"),
                shape = selectedShape,
                contentPadding = androidx.compose.foundation.layout.PaddingValues(horizontal = 4.dp, vertical = 6.dp),
            ) {
                Text(strings.paperAttachmentChooseFile, fontSize = 11.sp, maxLines = 2)
            }
        }
        if (!storeAvailable) {
            Text(
                strings.paperAttachmentScreenLockRequired,
                fontSize = 11.5.sp,
                color = MaterialTheme.colorScheme.error,
            )
        } else if (remainingSlots <= 0) {
            Text(
                strings.paperAttachmentTooMany,
                fontSize = 11.5.sp,
                color = MaterialTheme.colorScheme.error,
            )
        }
        Text(
            if (draft.filesSource == PaperRenewalFilesSource.USE_CURRENT) {
                strings.paperRenewalUseCurrentHelp
            } else {
                strings.paperRenewalAddFilesHelp
            },
            fontSize = 11.5.sp,
            color = palette.mutedForeground,
        )
        if (draft.filesSource == PaperRenewalFilesSource.NEW_FILES && draft.pickedFiles.isNotEmpty()) {
            draft.pickedFiles.forEach { item ->
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .background(palette.background, RoundedCornerShape(12.dp))
                        .border(1.dp, palette.border, RoundedCornerShape(12.dp))
                        .padding(horizontal = 10.dp, vertical = 6.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    Column(Modifier.weight(1f)) {
                        Text(
                            item.input.originalName?.takeIf { it.isNotBlank() }
                                ?: paperAttachmentKindLabel(item.input.mime, strings),
                            fontSize = 12.5.sp,
                            fontWeight = FontWeight.SemiBold,
                            color = palette.foreground,
                            maxLines = 1,
                        )
                        Text(
                            "${paperAttachmentKindLabel(item.input.mime, strings)} · " +
                                formatPaperSize(item.input.bytes.size.toLong()),
                            fontSize = 11.sp,
                            color = palette.mutedForeground,
                            maxLines = 1,
                        )
                    }
                    TextButton(
                        onClick = { onRemovePicked(item) },
                        modifier = Modifier.testTag("paper-renewal-remove-${item.key}"),
                    ) { Text(strings.remove, color = MaterialTheme.colorScheme.error, fontSize = 12.sp) }
                }
            }
        }
    }
}

@Composable
private fun RenewalOldFilesBlock(
    draft: PaperRenewalDraft,
    hasCurrentFiles: Boolean,
    updateDraft: (PaperRenewalDraft) -> Unit,
) {
    if (!hasCurrentFiles) return
    val strings = LocalStrings.current
    val palette = LocalPalette.current
    val shape = RoundedCornerShape(12.dp)
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Text(
            strings.paperRenewalOldFilesTitle,
            fontSize = 13.sp,
            fontWeight = FontWeight.SemiBold,
            color = palette.foreground,
        )
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            val keepSelected = draft.oldFilesAction == PaperOldCycleFilesAction.KEEP
            OutlinedButton(
                onClick = { updateDraft(draft.copy(oldFilesAction = PaperOldCycleFilesAction.KEEP)) },
                modifier = Modifier.weight(1f).testTag("paper-renewal-old-keep"),
                shape = shape,
                border = BorderStroke(
                    if (keepSelected) 1.5.dp else 1.dp,
                    if (keepSelected) palette.accent else palette.border,
                ),
                colors = ButtonDefaults.outlinedButtonColors(
                    contentColor = if (keepSelected) palette.accent else palette.foreground,
                ),
                contentPadding = androidx.compose.foundation.layout.PaddingValues(horizontal = 6.dp, vertical = 6.dp),
            ) {
                Text(strings.paperRenewalOldFilesKeep, fontSize = 11.5.sp, maxLines = 2)
            }
            val deleteSelected = draft.oldFilesAction == PaperOldCycleFilesAction.DELETE
            OutlinedButton(
                onClick = { updateDraft(draft.copy(oldFilesAction = PaperOldCycleFilesAction.DELETE)) },
                modifier = Modifier.weight(1f).testTag("paper-renewal-old-delete"),
                shape = shape,
                border = BorderStroke(
                    if (deleteSelected) 1.5.dp else 1.dp,
                    if (deleteSelected) palette.accent else palette.border,
                ),
                colors = ButtonDefaults.outlinedButtonColors(
                    contentColor = if (deleteSelected) palette.accent else palette.foreground,
                ),
                contentPadding = androidx.compose.foundation.layout.PaddingValues(horizontal = 6.dp, vertical = 6.dp),
            ) {
                Text(strings.paperRenewalOldFilesDelete, fontSize = 11.5.sp, maxLines = 2)
            }
        }
        Text(
            if (draft.oldFilesAction == PaperOldCycleFilesAction.KEEP) {
                strings.paperRenewalOldFilesKeepHelp
            } else {
                strings.paperRenewalOldFilesDeleteHelp
            },
            fontSize = 11.5.sp,
            color = palette.mutedForeground,
        )
    }
}

@Composable
private fun RenewalSummary(
    draft: PaperRenewalDraft,
    currentExpiryDate: String,
    newExpiryDate: String,
    currentMasked: String,
    currentFileCount: Int,
) {
    val strings = LocalStrings.current
    val palette = LocalPalette.current
    val shape = RoundedCornerShape(14.dp)
    val normalizedNew = normalizeDocumentNumberInput(draft.newNumber)
    val newMasked = maskedDocumentNumber(normalizedNew?.takeLast(4)) ?: "—"
    val numberText = when (draft.numberMode) {
        PaperRenewalNumberMode.KEEP -> strings.paperRenewalSummaryKeepNumber
            .replace("{number}", currentMasked)
        PaperRenewalNumberMode.CHANGE -> strings.paperRenewalSummaryChangeNumber
            .replace("{old}", currentMasked)
            .replace("{new}", newMasked)
    }
    val filesText = when (draft.filesSource) {
        PaperRenewalFilesSource.USE_CURRENT -> strings.paperRenewalSummaryUseCurrent
            .replace("{count}", currentFileCount.toString())
        PaperRenewalFilesSource.NEW_FILES -> strings.paperRenewalSummaryNewFiles
            .replace("{count}", draft.pickedFiles.size.toString())
    }
    val note = if (
        draft.oldFilesAction == PaperOldCycleFilesAction.DELETE && currentFileCount > 0
    ) {
        strings.paperRenewalConfirmNoteDelete.replace("{number}", currentMasked)
    } else {
        strings.paperRenewalConfirmNoteKeep.replace("{number}", currentMasked)
    }
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .background(palette.background, shape)
            .border(1.dp, palette.border, shape)
            .padding(12.dp)
            .testTag("paper-renewal-summary"),
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        SummaryRow(
            label = strings.paperNewExpiry,
            value = "$currentExpiryDate → $newExpiryDate",
        )
        SummaryRow(
            label = strings.paperRenewalSummaryNumber,
            value = numberText,
        )
        SummaryRow(
            label = strings.paperRenewalFilesTitle,
            value = filesText,
        )
        Text(
            note,
            fontSize = 11.5.sp,
            color = palette.mutedForeground,
        )
    }
}

@Composable
private fun SummaryRow(label: String, value: String) {
    val palette = LocalPalette.current
    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
        verticalAlignment = Alignment.Top,
    ) {
        Text(
            label,
            fontSize = 11.5.sp,
            fontWeight = FontWeight.SemiBold,
            color = palette.mutedForeground,
            modifier = Modifier.weight(0.42f),
        )
        Text(
            value,
            fontSize = 12.5.sp,
            fontWeight = FontWeight.SemiBold,
            color = palette.foreground,
            modifier = Modifier.weight(0.58f),
        )
    }
}
