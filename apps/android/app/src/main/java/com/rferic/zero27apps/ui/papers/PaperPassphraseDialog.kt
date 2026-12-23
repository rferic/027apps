package com.rferic.zero27apps.ui.papers

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.rferic.zero27apps.papers.local.PaperExportImportError
import com.rferic.zero27apps.papers.local.PaperExportRules
import com.rferic.zero27apps.ui.components.ActionDockRow
import com.rferic.zero27apps.ui.components.DockAction
import com.rferic.zero27apps.ui.components.DockActionStyle
import com.rferic.zero27apps.ui.i18n.LocalStrings
import com.rferic.zero27apps.ui.theme.LocalPalette

/**
 * Passphrase prompt for the encrypted file export (minimum 12 characters and
 * matching confirmation) and for the import (single field). Validation errors
 * stay in the dialog until the passphrase is corrected. Drawn as an in-app
 * scrim card so it shares the product surface and radius and never leaves a
 * passphrase in a platform dialog.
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
    var error by remember { mutableStateOf<PaperExportImportError?>(null) }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(Color.Black.copy(alpha = 0.45f))
            .clickable(
                interactionSource = remember { MutableInteractionSource() },
                indication = null,
                onClick = onDismiss,
            ),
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
                modifier = Modifier.padding(20.dp),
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
                    visualTransformation = PasswordVisualTransformation(),
                    modifier = Modifier.fillMaxWidth(),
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
                        visualTransformation = PasswordVisualTransformation(),
                        modifier = Modifier.fillMaxWidth(),
                    )
                }
                error?.let { issue ->
                    Text(
                        issue.userMessage(strings),
                        color = MaterialTheme.colorScheme.error,
                        fontSize = 12.sp,
                    )
                }
                ActionDockRow(
                    actions = listOf(
                        DockAction(
                            label = strings.cancel,
                            onClick = onDismiss,
                            style = DockActionStyle.Text,
                        ),
                        DockAction(
                            label = confirmLabel,
                            onClick = {
                                val issue = PaperExportRules.passphraseIssue(
                                    passphrase,
                                    if (askConfirmation) confirmation else null,
                                )
                                if (issue != null) {
                                    error = issue
                                } else {
                                    onConfirm(passphrase)
                                }
                            },
                            style = DockActionStyle.Primary,
                        ),
                    ),
                )
            }
        }
    }
}
