package com.rferic.zero27apps.ui.screens

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.rferic.zero27apps.ui.components.SelectableText
import com.rferic.zero27apps.ui.theme.LocalPalette
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch

/** Maximum full number length accepted by the module (spec §4.2). */
internal const val DOCUMENT_NUMBER_MAX_LENGTH = 40

/** What listings show: only the masked last four characters, never the full number. */
internal fun maskedDocumentNumber(numberLast4: String?): String? =
    numberLast4?.takeIf { it.isNotBlank() }?.let { "•••• $it" }

/** Normalizes what the form sends: uppercase, trimmed, inner spaces collapsed. */
internal fun normalizeDocumentNumberInput(raw: String): String? {
    val normalized = raw.trim().replace(Regex("\\s+"), " ").uppercase()
    return normalized.ifEmpty { null }
}

/** Optional full number field of the Android document forms. */
@Composable
fun DocumentNumberField(
    value: String,
    onValueChange: (String) -> Unit,
    label: String,
    hint: String,
    enabled: Boolean = true,
    modifier: Modifier = Modifier,
) {
    val palette = LocalPalette.current
    Column(modifier = modifier, verticalArrangement = Arrangement.spacedBy(4.dp)) {
        OutlinedTextField(
            value = value,
            onValueChange = { onValueChange(it.take(DOCUMENT_NUMBER_MAX_LENGTH)) },
            label = { Text(label) },
            singleLine = true,
            enabled = enabled,
            keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Characters),
            modifier = Modifier.fillMaxWidth(),
        )
        Text(hint, fontSize = 12.sp, color = palette.mutedForeground)
    }
}

/**
 * The detail's masked number with an explicit reveal button. Nothing is fetched
 * until the user taps it; hiding drops the full value from the screen again.
 */
@Composable
fun DocumentNumberReveal(
    documentId: String,
    numberLast4: String?,
    label: String,
    revealLabel: String,
    hideLabel: String,
    failedLabel: String,
    emptyLabel: String,
    reveal: suspend (String) -> String,
    modifier: Modifier = Modifier,
) {
    val palette = LocalPalette.current
    val scope = rememberCoroutineScope()
    var number by remember { mutableStateOf<String?>(null) }
    var failed by remember { mutableStateOf(false) }
    var pending by remember { mutableStateOf(false) }
    val masked = maskedDocumentNumber(numberLast4)

    Column(modifier = modifier, verticalArrangement = Arrangement.spacedBy(6.dp)) {
        SelectableText(
            label,
            fontSize = 12.sp,
            fontWeight = FontWeight.SemiBold,
            color = palette.mutedForeground,
        )
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            SelectableText(
                text = number ?: masked ?: emptyLabel,
                fontSize = 15.sp,
                fontWeight = FontWeight.Medium,
                color = if (number != null) palette.foreground else palette.mutedForeground,
                modifier = Modifier.weight(1f),
            )
            if (masked != null) {
                OutlinedButton(
                    enabled = !pending,
                    onClick = {
                        if (number != null) {
                            number = null
                            failed = false
                        } else {
                            pending = true
                            failed = false
                            scope.launch {
                                try {
                                    number = reveal(documentId)
                                } catch (cancelled: CancellationException) {
                                    throw cancelled
                                } catch (error: Throwable) {
                                    failed = true
                                } finally {
                                    pending = false
                                }
                            }
                        }
                    },
                ) {
                    Text(if (number != null) hideLabel else revealLabel)
                }
            }
        }
        if (failed) {
            Text(failedLabel, fontSize = 12.sp, color = MaterialTheme.colorScheme.error)
        }
    }
}
