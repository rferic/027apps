package com.rferic.zero27apps.ui.papers

import android.graphics.Bitmap
import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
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
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import com.rferic.zero27apps.papers.local.PaperAttachment
import com.rferic.zero27apps.papers.local.PaperAttachmentError
import com.rferic.zero27apps.papers.local.PaperAttachmentException
import com.rferic.zero27apps.papers.local.PaperAttachmentMimes
import com.rferic.zero27apps.papers.local.PaperAttachmentOpener
import com.rferic.zero27apps.papers.local.PaperAttachmentPhotos
import com.rferic.zero27apps.papers.local.PaperAttachmentStore
import com.rferic.zero27apps.papers.local.PaperQrCrop
import com.rferic.zero27apps.papers.local.PaperQrDecoder
import com.rferic.zero27apps.ui.components.ActionDockRow
import com.rferic.zero27apps.ui.components.ghostDockAction
import com.rferic.zero27apps.ui.i18n.LocalStrings
import com.rferic.zero27apps.ui.theme.LocalPalette
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch

/**
 * Opens one saved attachment: photos are decrypted in memory and shown here;
 * a PDF is decrypted after the unlock prompt and handed to the system viewer
 * through the app's own provider, never through a clear temp file.
 */
@Composable
fun PaperAttachmentViewerDialog(
    store: PaperAttachmentStore,
    attachment: PaperAttachment,
    onDismiss: () -> Unit,
    onError: (PaperAttachmentError) -> Unit = {},
) {
    val strings = LocalStrings.current
    val palette = LocalPalette.current
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var bitmap by remember(attachment.attachmentId) { mutableStateOf<Bitmap?>(null) }
    var qrContent by remember(attachment.attachmentId) { mutableStateOf<String?>(null) }
    var qrCrop by remember(attachment.attachmentId) { mutableStateOf<PaperQrCrop?>(null) }
    var error by remember(attachment.attachmentId) { mutableStateOf<PaperAttachmentError?>(null) }
    var openingFile by remember(attachment.attachmentId) { mutableStateOf(false) }
    var openError by remember(attachment.attachmentId) { mutableStateOf<PaperAttachmentError?>(null) }
    var loading by remember(attachment.attachmentId) { mutableStateOf(true) }

    DisposableEffect(attachment.attachmentId) {
        onDispose { bitmap?.recycle() }
    }

    LaunchedEffect(attachment.attachmentId) {
        loading = true
        error = null
        qrCrop = null
        try {
            if (attachment.mime == PaperAttachmentMimes.PDF) {
                PaperAttachmentOpener.openPdf(context, store, attachment.attachmentId)
                onDismiss()
            } else {
                val decoded = PaperAttachmentPhotos.load(store, attachment.attachmentId)
                bitmap = decoded
                val detection = PaperQrDecoder.detect(decoded)
                qrContent = detection?.text
                val detectedCrop = detection?.crop
                qrCrop = detectedCrop ?: attachment.qrCrop
                if (detectedCrop != null && attachment.qrCrop == null) {
                    try {
                        store.refreshQrCrop(attachment.attachmentId, detectedCrop)
                    } catch (cancelled: CancellationException) {
                        throw cancelled
                    } catch (_: Exception) {
                        // Metadata refresh is best effort; the crop still renders.
                    }
                }
                loading = false
            }
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (failure: PaperAttachmentException) {
            error = failure.error
            onError(failure.error)
            loading = false
        } catch (failure: Exception) {
            error = PaperAttachmentError.READ_FAILED
            onError(PaperAttachmentError.READ_FAILED)
            loading = false
        }
    }

    Dialog(onDismissRequest = onDismiss) {
        Surface(
            color = palette.surface,
            shape = androidx.compose.foundation.shape.RoundedCornerShape(20.dp),
            modifier = Modifier.fillMaxWidth().padding(8.dp),
        ) {
            Column(
                modifier = Modifier
                    .verticalScroll(rememberScrollState())
                    .padding(16.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                val shown = bitmap
                val failure = error
                val qr = qrContent
                when {
                    loading -> {
                        CircularProgressIndicator(color = palette.accent)
                        Text(
                            strings.paperAttachmentLoading,
                            color = palette.mutedForeground,
                            fontSize = 12.sp,
                        )
                    }
                    failure != null -> {
                        Text(
                            failure.userMessage(strings),
                            color = MaterialTheme.colorScheme.error,
                            fontSize = 13.sp,
                        )
                    }
                    shown != null -> {
                        Image(
                            bitmap = shown.asImageBitmap(),
                            contentDescription = attachment.originalName,
                            contentScale = ContentScale.Fit,
                            modifier = Modifier.fillMaxWidth().heightIn(max = 520.dp),
                        )
                        if (qr != null) {
                            Text(
                                strings.paperQrDetected,
                                color = palette.accent,
                                fontSize = 12.sp,
                                fontWeight = FontWeight.SemiBold,
                            )
                            PaperQrActionsContent(
                                content = qr,
                                originalBitmap = shown,
                                originalCrop = qrCrop,
                                modifier = Modifier.fillMaxWidth(),
                                onOpenFile = {
                                    if (!openingFile) {
                                        scope.launch {
                                            openingFile = true
                                            openError = null
                                            try {
                                                PaperAttachmentOpener.openAttachment(
                                                    context,
                                                    store,
                                                    attachment.attachmentId,
                                                )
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
                                },
                                openFileEnabled = !openingFile,
                            )
                            openError?.let { failure ->
                                Text(
                                    failure.userMessage(strings),
                                    color = MaterialTheme.colorScheme.error,
                                    fontSize = 12.sp,
                                )
                            }
                        }
                    }
                }
                ActionDockRow(
                    actions = listOf(
                        ghostDockAction(strings.paperAttachmentClose, onDismiss),
                    ),
                )
            }
        }
    }
}
