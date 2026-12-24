package com.rferic.zero27apps.ui.papers

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import com.rferic.zero27apps.papers.local.PaperExportImportError
import com.rferic.zero27apps.papers.local.PaperExportRules
import com.rferic.zero27apps.ui.components.ActionDockRow
import com.rferic.zero27apps.ui.components.DockAction
import com.rferic.zero27apps.ui.components.DockActionStyle
import com.rferic.zero27apps.ui.components.EyeIcon
import com.rferic.zero27apps.ui.i18n.LocalStrings
import com.rferic.zero27apps.ui.theme.LocalPalette

/**
 * Passphrase prompt for the encrypted file export (minimum 12 characters and
 * matching confirmation) and for the import (single field). It is a real modal
 * `Dialog`: focus enters the first field, Back and the scrim dismiss it and
 * focus returns to the screen behind. Both fields can reveal or hide the
 * passphrase, validation errors stay in the dialog announced by a live region
 * until the passphrase is corrected, and no passphrase leaves the app surface.
 */
@Composable
fun PaperPassphraseDialog(
    title: String,
    lead: String,
    confirmLabel: String,
    askConfirmation: Boolean,
    onDismiss: () -> Unit,
    onConfirm: (String) -> Unit,
) {
    val strings = LocalStrings.current
    val palette = LocalPalette.current
    var passphrase by remember { mutableStateOf("") }
    var confirmation by remember { mutableStateOf("") }
    var passphraseVisible by remember { mutableStateOf(false) }
    var confirmationVisible by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<PaperExportImportError?>(null) }
    val initialFocus = remember { FocusRequester() }

    fun submit() {
        val issue = PaperExportRules.passphraseIssue(
            passphrase,
            if (askConfirmation) confirmation else null,
        )
        if (issue != null) {
            error = issue
        } else {
            onConfirm(passphrase)
        }
    }

    LaunchedEffect(Unit) {
        // The dialog window takes focus once composed; the first field gets it.
        runCatching { initialFocus.requestFocus() }
    }

    Dialog(
        onDismissRequest = onDismiss,
        properties = DialogProperties(usePlatformDefaultWidth = false),
    ) {
        Box(
            modifier = Modifier
                .fillMaxSize()
                .background(Color.Black.copy(alpha = 0.45f))
                .clickable(
                    interactionSource = remember { MutableInteractionSource() },
                    indication = null,
                    onClick = onDismiss,
                )
                .imePadding(),
            contentAlignment = Alignment.Center,
        ) {
            Surface(
                color = palette.surface,
                shape = RoundedCornerShape(20.dp),
                tonalElevation = 0.dp,
                modifier = Modifier
                    .padding(24.dp)
                    .fillMaxWidth()
                    .clickable(
                        interactionSource = remember { MutableInteractionSource() },
                        indication = null,
                        onClick = {},
                    ),
            ) {
                Column(
                    modifier = Modifier
                        .padding(20.dp)
                        .testTag("paper-passphrase-dialog"),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    Text(
                        title,
                        style = MaterialTheme.typography.titleLarge,
                        color = palette.foreground,
                    )
                    Text(
                        lead,
                        fontSize = 12.sp,
                        color = palette.mutedForeground,
                    )
                    OutlinedTextField(
                        value = passphrase,
                        onValueChange = {
                            passphrase = it
                            error = null
                        },
                        label = { Text(strings.paperExportPassphrase) },
                        singleLine = true,
                        isError = error != null,
                        visualTransformation = if (passphraseVisible) {
                            VisualTransformation.None
                        } else {
                            PasswordVisualTransformation()
                        },
                        keyboardOptions = KeyboardOptions(
                            keyboardType = KeyboardType.Password,
                            imeAction = if (askConfirmation) ImeAction.Next else ImeAction.Done,
                        ),
                        keyboardActions = if (askConfirmation) {
                            KeyboardActions()
                        } else {
                            KeyboardActions(onDone = { submit() })
                        },
                        trailingIcon = {
                            IconButton(
                                onClick = { passphraseVisible = !passphraseVisible },
                                modifier = Modifier
                                    .size(44.dp)
                                    .testTag("paper-passphrase-reveal")
                                    .semantics {
                                        contentDescription = if (passphraseVisible) {
                                            strings.hidePassword
                                        } else {
                                            strings.showPassword
                                        }
                                    },
                            ) {
                                EyeIcon(
                                    visible = passphraseVisible,
                                    tint = palette.mutedForeground,
                                    modifier = Modifier.size(20.dp),
                                )
                            }
                        },
                        modifier = Modifier
                            .fillMaxWidth()
                            .focusRequester(initialFocus)
                            .testTag("paper-passphrase-input"),
                    )
                    if (askConfirmation) {
                        OutlinedTextField(
                            value = confirmation,
                            onValueChange = {
                                confirmation = it
                                error = null
                            },
                            label = { Text(strings.paperExportPassphraseConfirm) },
                            singleLine = true,
                            isError = error != null,
                            visualTransformation = if (confirmationVisible) {
                                VisualTransformation.None
                            } else {
                                PasswordVisualTransformation()
                            },
                            keyboardOptions = KeyboardOptions(
                                keyboardType = KeyboardType.Password,
                                imeAction = ImeAction.Done,
                            ),
                            keyboardActions = KeyboardActions(onDone = { submit() }),
                            trailingIcon = {
                                IconButton(
                                    onClick = { confirmationVisible = !confirmationVisible },
                                    modifier = Modifier
                                        .size(44.dp)
                                        .testTag("paper-passphrase-confirm-reveal")
                                        .semantics {
                                            contentDescription = if (confirmationVisible) {
                                                strings.hidePassword
                                            } else {
                                                strings.showPassword
                                            }
                                        },
                                ) {
                                    EyeIcon(
                                        visible = confirmationVisible,
                                        tint = palette.mutedForeground,
                                        modifier = Modifier.size(20.dp),
                                    )
                                }
                            },
                            modifier = Modifier
                                .fillMaxWidth()
                                .testTag("paper-passphrase-confirm-input"),
                        )
                    }
                    error?.let { issue ->
                        Text(
                            issue.userMessage(strings),
                            color = MaterialTheme.colorScheme.error,
                            fontSize = 12.sp,
                            modifier = Modifier
                                .semantics { liveRegion = LiveRegionMode.Assertive }
                                .testTag("paper-passphrase-error"),
                        )
                    }
                    ActionDockRow(
                        actions = listOf(
                            DockAction(
                                label = strings.cancel,
                                onClick = onDismiss,
                                style = DockActionStyle.Text,
                                testTag = "paper-passphrase-cancel",
                            ),
                            DockAction(
                                label = confirmLabel,
                                onClick = ::submit,
                                style = DockActionStyle.Primary,
                                testTag = "paper-passphrase-confirm",
                            ),
                        ),
                    )
                }
            }
        }
    }
}
