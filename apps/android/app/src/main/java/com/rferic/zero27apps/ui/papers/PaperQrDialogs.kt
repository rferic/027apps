package com.rferic.zero27apps.ui.papers

import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.ContextWrapper
import android.content.Intent
import android.graphics.Bitmap
import android.view.WindowManager
import android.widget.Toast
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.compose.ui.window.DialogWindowProvider
import androidx.core.net.toUri
import com.rferic.zero27apps.papers.local.PaperQrClassifier
import com.rferic.zero27apps.papers.local.PaperQrContent
import com.rferic.zero27apps.papers.local.PaperQrGenerator
import com.rferic.zero27apps.papers.local.PaperQrKind
import com.rferic.zero27apps.ui.components.AppAlertDialog
import com.rferic.zero27apps.ui.i18n.LocalStrings
import com.rferic.zero27apps.ui.i18n.Strings
import com.rferic.zero27apps.ui.theme.LocalPalette

private enum class PaperQrConfirmAction { OPEN_LINK, ADD_WALLET }

/**
 * QR content type, bounded preview and the explicit actions. Web links always
 * ask for confirmation with the host first; Wallet save links offer "Add to
 * Google Wallet"; dangerous schemes can only be copied or shown.
 */
@Composable
fun PaperQrActionsContent(
    content: String,
    originalBitmap: Bitmap?,
    modifier: Modifier = Modifier,
) {
    val strings = LocalStrings.current
    val palette = LocalPalette.current
    val context = LocalContext.current
    val classified = remember(content) { PaperQrClassifier.classify(content) }
    var showFullscreen by remember(content) { mutableStateOf(false) }
    var confirmAction by remember(content) { mutableStateOf<PaperQrConfirmAction?>(null) }

    Column(modifier = modifier, verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text(
            paperQrTypeLabel(classified, strings),
            fontSize = 13.sp,
            fontWeight = FontWeight.SemiBold,
            color = palette.foreground,
        )
        Text(
            if (classified.isOpenable) classified.host.orEmpty() else classified.preview(),
            fontSize = 12.sp,
            color = palette.mutedForeground,
        )
        when (classified.kind) {
            PaperQrKind.WALLET_SAVE -> Text(
                strings.paperQrWalletNote,
                fontSize = 12.sp,
                color = palette.mutedForeground,
            )
            PaperQrKind.WEB_URL -> Text(
                strings.paperQrNotWalletNote,
                fontSize = 12.sp,
                color = palette.mutedForeground,
            )
            PaperQrKind.UNSUPPORTED -> Text(
                strings.paperQrUnsupportedNote,
                fontSize = 12.sp,
                color = palette.mutedForeground,
            )
            PaperQrKind.TEXT -> Text(
                strings.paperQrNotWalletNote,
                fontSize = 12.sp,
                color = palette.mutedForeground,
            )
        }
        when (classified.kind) {
            PaperQrKind.WALLET_SAVE -> Button(
                onClick = { confirmAction = PaperQrConfirmAction.ADD_WALLET },
            ) {
                Text(strings.paperQrAddToWallet)
            }
            PaperQrKind.WEB_URL -> OutlinedButton(
                onClick = { confirmAction = PaperQrConfirmAction.OPEN_LINK },
            ) {
                Text(strings.paperQrOpenLink)
            }
            else -> Unit
        }
        OutlinedButton(onClick = { showFullscreen = true }) {
            Text(strings.paperQrViewFull)
        }
        OutlinedButton(onClick = { copyQrContent(context, content, strings) }) {
            Text(strings.paperQrCopy)
        }
    }

    if (showFullscreen) {
        PaperQrFullscreenDialog(
            content = content,
            originalBitmap = originalBitmap,
            onDismiss = { showFullscreen = false },
        )
    }

    val pending = confirmAction
    if (pending != null && classified.isOpenable) {
        val host = classified.host.orEmpty()
        val wallet = pending == PaperQrConfirmAction.ADD_WALLET
        AppAlertDialog(
            onDismissRequest = { confirmAction = null },
            title = {
                Text(
                    if (wallet) strings.paperQrWalletConfirmTitle
                    else strings.paperQrOpenConfirmTitle,
                )
            },
            text = {
                Text(
                    (if (wallet) strings.paperQrWalletConfirmBody else strings.paperQrOpenConfirmBody)
                        .replace("{host}", host),
                )
            },
            confirmButton = {
                TextButton(
                    onClick = {
                        confirmAction = null
                        openQrUrl(context, classified, strings)
                    },
                ) {
                    Text(if (wallet) strings.paperQrAdd else strings.paperQrOpen)
                }
            },
            dismissButton = {
                TextButton(onClick = { confirmAction = null }) { Text(strings.cancel) }
            },
        )
    }
}

/**
 * Full-screen QR on white with maximum brightness so another reader can scan
 * it. A crisp QR is re-generated from the content; the original image is only
 * a fallback if generation fails.
 */
@Composable
fun PaperQrFullscreenDialog(
    content: String,
    originalBitmap: Bitmap?,
    onDismiss: () -> Unit,
) {
    val strings = LocalStrings.current
    val qrBitmap = remember(content) {
        PaperQrGenerator.render(content, PaperQrGenerator.DEFAULT_SIZE)
    }
    Dialog(
        onDismissRequest = onDismiss,
        properties = DialogProperties(usePlatformDefaultWidth = false),
    ) {
        QrBrightnessEffect()
        Box(
            modifier = Modifier.fillMaxSize().background(Color.White),
            contentAlignment = Alignment.Center,
        ) {
            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .verticalScroll(rememberScrollState())
                    .padding(24.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(16.dp, Alignment.CenterVertically),
            ) {
                val shown = qrBitmap ?: originalBitmap
                if (shown != null) {
                    Image(
                        bitmap = shown.asImageBitmap(),
                        contentDescription = strings.paperQrTitle,
                        contentScale = ContentScale.Fit,
                        modifier = Modifier.fillMaxWidth().heightIn(max = 520.dp),
                    )
                }
                Text(
                    strings.paperQrFullscreenHint,
                    color = Color.Black,
                    fontSize = 13.sp,
                    textAlign = TextAlign.Center,
                )
                TextButton(onClick = onDismiss) {
                    Text(strings.paperAttachmentClose, color = Color.Black)
                }
            }
        }
    }
}

/** Keeps the screen at maximum brightness while the full-screen QR is shown. */
@Composable
private fun QrBrightnessEffect() {
    val view = LocalView.current
    DisposableEffect(view) {
        val dialogWindow = (view.parent as? DialogWindowProvider)?.window
        val activityWindow = view.context.findActivity()?.window
        val windows = listOfNotNull(dialogWindow, activityWindow).distinct()
        val previous = windows.map { it to it.attributes.screenBrightness }
        for (window in windows) {
            val attributes = window.attributes
            attributes.screenBrightness = WindowManager.LayoutParams.BRIGHTNESS_OVERRIDE_FULL
            window.attributes = attributes
        }
        onDispose {
            for ((window, value) in previous) {
                val attributes = window.attributes
                attributes.screenBrightness = value
                window.attributes = attributes
            }
        }
    }
}

private fun copyQrContent(context: Context, content: String, strings: Strings) {
    val clipboard = context.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager
    clipboard?.setPrimaryClip(ClipData.newPlainText(strings.paperQrTitle, content))
    Toast.makeText(context, strings.paperQrCopied, Toast.LENGTH_SHORT).show()
}

private fun openQrUrl(context: Context, content: PaperQrContent, strings: Strings) {
    if (!content.isOpenable) return
    val url = content.url ?: return
    val intent = Intent(Intent.ACTION_VIEW, url.toUri()).apply {
        addCategory(Intent.CATEGORY_BROWSABLE)
    }
    try {
        context.startActivity(intent)
    } catch (_: ActivityNotFoundException) {
        Toast.makeText(context, strings.paperQrNoApp, Toast.LENGTH_SHORT).show()
    } catch (_: Exception) {
        Toast.makeText(context, strings.paperQrNoApp, Toast.LENGTH_SHORT).show()
    }
}

private tailrec fun Context.findActivity(): Activity? = when (this) {
    is Activity -> this
    is ContextWrapper -> baseContext.findActivity()
    else -> null
}
