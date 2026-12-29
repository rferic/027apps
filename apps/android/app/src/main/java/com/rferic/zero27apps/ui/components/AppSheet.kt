package com.rferic.zero27apps.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.SheetValue
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.activity.compose.BackHandler
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import kotlinx.coroutines.launch
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.rferic.zero27apps.ui.i18n.LocalStrings
import com.rferic.zero27apps.ui.theme.LocalPalette

/**
 * The app's modal: a bottom sheet with a drag handle, a short title, a body that
 * scrolls on small screens and the standard action dock pinned at the foot.
 * Material's `AlertDialog` sizes its title like a page heading and floats an
 * oversized box in the middle of the screen, which reads as a stock dialog next
 * to the rest of the product; this keeps the same tokens and rhythm as the
 * screens behind it.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun AppSheet(
    onDismissRequest: () -> Unit,
    title: String,
    subtitle: String? = null,
    primaryLabel: String? = null,
    onPrimary: (() -> Unit)? = null,
    primaryEnabled: Boolean = true,
    destructive: Boolean = false,
    secondaryLabel: String? = null,
    onSecondary: (() -> Unit)? = null,
    secondaryStyle: DockActionStyle = DockActionStyle.Text,
    /** When false the sheet ignores scrim taps, drags and back while a write is in flight. */
    dismissEnabled: Boolean = true,
    footer: (@Composable () -> Unit)? = null,
    content: @Composable ColumnScope.() -> Unit = {},
) {
    val palette = LocalPalette.current
    // The sheet state remembers the first lambda; read the live value so the
    // lock follows the in-flight flag across recompositions.
    val latestDismissEnabled = rememberUpdatedState(dismissEnabled)
    val state = rememberModalBottomSheetState(
        skipPartiallyExpanded = true,
        confirmValueChange = { value -> value != SheetValue.Hidden || latestDismissEnabled.value },
    )
    ModalBottomSheet(
        onDismissRequest = onDismissRequest,
        sheetState = state,
        containerColor = palette.surface,
        contentColor = palette.foreground,
        dragHandle = {
            Box(
                modifier = Modifier
                    .padding(top = 10.dp, bottom = 4.dp)
                    .size(width = 36.dp, height = 4.dp)
                    .background(palette.border, RoundedCornerShape(2.dp)),
            )
        },
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .heightIn(max = 640.dp)
                .imePadding()
                .navigationBarsPadding(),
        ) {
            Column(
                modifier = Modifier
                    .weight(1f, fill = false)
                    .fillMaxWidth()
                    .verticalScroll(rememberScrollState())
                    .padding(start = 20.dp, end = 20.dp, top = 4.dp, bottom = 14.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                SelectableText(title, fontSize = 17.sp, fontWeight = FontWeight.Bold)
                if (subtitle != null) {
                    SelectableText(subtitle, fontSize = 12.sp, color = palette.mutedForeground)
                }
                content()
            }
            val hasDefaultActions = primaryLabel != null && onPrimary != null ||
                secondaryLabel != null && onSecondary != null
            if (footer != null || hasDefaultActions) {
                HorizontalDivider(thickness = 1.dp, color = palette.border)
                Box(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 10.dp)) {
                    if (footer != null) {
                        footer()
                    } else {
                        ActionDockRow(
                            actions = buildList {
                                if (secondaryLabel != null && onSecondary != null) {
                                    add(
                                        DockAction(
                                            label = secondaryLabel,
                                            onClick = onSecondary,
                                            style = secondaryStyle,
                                        ),
                                    )
                                }
                                if (primaryLabel != null && onPrimary != null) {
                                    add(
                                        DockAction(
                                            label = primaryLabel,
                                            onClick = onPrimary,
                                            enabled = primaryEnabled,
                                            style = if (destructive) DockActionStyle.Danger else DockActionStyle.Primary,
                                        ),
                                    )
                                }
                            },
                        )
                    }
                }
            }
        }
    }
}

/** Full-width menu row used inside an [AppSheet] when the sheet is a list of options. */
@Composable
fun SheetAction(
    label: String,
    note: String? = null,
    destructive: Boolean = false,
    onClick: () -> Unit,
) {
    val palette = LocalPalette.current
    Column(Modifier.fillMaxWidth()) {
        TextButton(
            onClick = onClick,
            modifier = Modifier.fillMaxWidth().heightIn(min = 44.dp),
            contentPadding = androidx.compose.foundation.layout.PaddingValues(0.dp),
        ) {
            Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.CenterStart) {
                Text(
                    label,
                    fontSize = 14.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = if (destructive) palette.destructive else palette.foreground,
                )
            }
        }
        if (note != null) {
            Text(note, fontSize = 11.sp, color = palette.mutedForeground, modifier = Modifier.padding(top = 2.dp))
        }
    }
}

/**
 * Sheet with the classic `title / text / confirm / dismiss` shape, so a form can
 * keep its body and still sit in a bottom sheet instead of a centred dialog. The
 * action row is sticky at the foot and right-aligned in the same order as every
 * other dialog: dismiss text left of a filled confirm (red when destructive).
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun AppFormSheet(
    onDismissRequest: () -> Unit,
    title: @Composable () -> Unit,
    text: @Composable () -> Unit,
    confirmButton: @Composable RowScope.() -> Unit,
    dismissButton: (@Composable RowScope.() -> Unit)? = null,
    leadingButton: (@Composable RowScope.() -> Unit)? = null,
    footer: (@Composable () -> Unit)? = null,
    tall: Boolean = false,
    busy: Boolean = false,
    dirty: Boolean = false,
    cancelLabel: String? = null,
    cancelEnabled: Boolean = true,
    errorBanner: (@Composable () -> Unit)? = null,
) {
    val palette = LocalPalette.current
    val strings = LocalStrings.current
    val scope = rememberCoroutineScope()
    // The sheet content lambda is memoized across recompositions, so callbacks
    // read the latest busy/dirty values through these states.
    val latestBusy = rememberUpdatedState(busy)
    val latestDirty = rememberUpdatedState(dirty)
    val latestOnDismiss = rememberUpdatedState(onDismissRequest)
    var showDiscardConfirm by remember { mutableStateOf(false) }
    var allowHide by remember { mutableStateOf(false) }
    val state = rememberModalBottomSheetState(
        skipPartiallyExpanded = true,
        confirmValueChange = { value ->
            when {
                value != SheetValue.Hidden -> true
                latestBusy.value -> false
                latestDirty.value && !allowHide -> {
                    showDiscardConfirm = true
                    false
                }
                else -> true
            }
        },
    )
    fun requestDismiss() {
        if (latestBusy.value) return
        if (latestDirty.value && !allowHide) {
            showDiscardConfirm = true
        } else {
            allowHide = true
            latestOnDismiss.value()
        }
    }
    ModalBottomSheet(
        onDismissRequest = {
            if (!latestBusy.value) {
                if (latestDirty.value && !allowHide) {
                    showDiscardConfirm = true
                    scope.launch { state.show() }
                } else {
                    allowHide = true
                    latestOnDismiss.value()
                }
            }
        },
        sheetState = state,
        containerColor = palette.surface,
        contentColor = palette.foreground,
        dragHandle = {
            Box(
                modifier = Modifier
                    .padding(top = 10.dp, bottom = 4.dp)
                    .size(width = 36.dp, height = 4.dp)
                    .background(palette.border, RoundedCornerShape(2.dp)),
            )
        },
    ) {
        // Read the updated states in composition so the sheet content tracks them.
        val contentBusy = latestBusy.value
        val contentDirty = latestDirty.value
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .heightIn(max = 640.dp)
                .imePadding()
                .navigationBarsPadding(),
        ) {
            Column(
                modifier = Modifier
                    .weight(1f, fill = false)
                    .fillMaxWidth()
                    .padding(start = 20.dp, end = 20.dp, top = 4.dp, bottom = 12.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                androidx.compose.runtime.CompositionLocalProvider(
                    androidx.compose.material3.LocalTextStyle provides
                        androidx.compose.ui.text.TextStyle(
                            fontSize = 17.sp,
                            fontWeight = FontWeight.Bold,
                            color = palette.foreground,
                        ),
                ) { title() }
                androidx.compose.runtime.CompositionLocalProvider(
                    androidx.compose.material3.LocalTextStyle provides
                        androidx.compose.ui.text.TextStyle(fontSize = 13.sp, color = palette.mutedForeground),
                ) {
                    // A bounded box: the body may scroll on its own, and a scrollable
                    // measured with infinite height crashes.
                    Box(
                        Modifier
                            .fillMaxWidth()
                            .heightIn(max = if (tall) 480.dp else 360.dp),
                    ) { text() }
                }
            }
            // Inside the sheet's window so it takes precedence over the sheet's
            // back handling: back asks before discarding and is inert while saving.
            BackHandler(enabled = (contentBusy || contentDirty) && !showDiscardConfirm) {
                if (!contentBusy) showDiscardConfirm = true
            }
            if (errorBanner != null) {
                Box(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 6.dp)) {
                    errorBanner()
                }
            }
            HorizontalDivider(thickness = 1.dp, color = palette.border)
            Box(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 10.dp)) {
                if (footer != null) {
                    footer()
                } else {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp, Alignment.End),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        if (leadingButton != null) {
                            leadingButton()
                            Spacer(Modifier.weight(1f))
                        }
                        if (dismissButton != null) {
                            dismissButton()
                        } else if (cancelLabel != null) {
                            DialogDismissButton(
                                label = cancelLabel,
                                onClick = ::requestDismiss,
                                enabled = cancelEnabled && !contentBusy,
                                testTag = "sheet-cancel",
                            )
                        }
                        confirmButton(this)
                    }
                }
            }
        }
    }
    if (showDiscardConfirm) {
        AppAlertDialog(
            onDismissRequest = { showDiscardConfirm = false },
            title = { Text(strings.discardChangesTitle) },
            text = { Text(strings.discardChangesBody) },
            confirmButton = {
                DialogConfirmButton(
                    label = strings.paperAttachmentDiscard,
                    onClick = {
                        showDiscardConfirm = false
                        allowHide = true
                        onDismissRequest()
                    },
                    destructive = true,
                    testTag = "sheet-discard-confirm",
                )
            },
            dismissButton = {
                DialogDismissButton(
                    label = strings.keepEditing,
                    onClick = { showDiscardConfirm = false },
                    testTag = "sheet-discard-keep",
                )
            },
        )
    }
}
