package com.rferic.zero27apps.ui.papers

import android.app.Activity
import android.content.Context
import android.content.ContextWrapper
import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.IntentSenderRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalContext
import com.google.android.gms.common.ConnectionResult
import com.google.android.gms.common.GoogleApiAvailability
import com.google.mlkit.vision.documentscanner.GmsDocumentScannerOptions
import com.google.mlkit.vision.documentscanner.GmsDocumentScanning
import com.google.mlkit.vision.documentscanner.GmsDocumentScanningResult
import com.rferic.zero27apps.papers.local.PAPER_MAX_ATTACHMENTS_PER_DOCUMENT
import com.rferic.zero27apps.papers.local.PaperAttachmentError
import com.rferic.zero27apps.papers.local.PaperAttachmentException
import com.rferic.zero27apps.papers.local.PaperAttachmentInput
import com.rferic.zero27apps.papers.local.PaperDocumentScan
import com.rferic.zero27apps.papers.local.PaperDocumentScannerPolicy
import com.rferic.zero27apps.papers.local.PaperFilePicker
import com.rferic.zero27apps.papers.local.PaperScanOutcome
import java.io.IOException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/**
 * Starts Google's ML Kit Document Scanner for "Hacer foto": viewfinder edge
 * detection, auto-capture, perspective correction, crop, rotate, multi-page,
 * gallery import and enhancement/filters, returning one JPEG per page. The
 * pages read in memory go to the same encrypted store as CameraX photos.
 *
 * When Google Play services is missing, `getStartScanIntent` fails or the
 * scanner activity cannot be resolved, [onFallbackCamera] opens the existing
 * CameraX screen so the feature keeps working. A clean cancellation does
 * nothing and reports no error.
 */
@Composable
fun rememberPaperDocumentScanner(
    onScanned: (List<PaperAttachmentInput>) -> Unit,
    onFallbackCamera: (remainingSlots: Int, qrType: Boolean) -> Unit,
    onError: (PaperAttachmentError) -> Unit,
): (remainingSlots: Int, qrType: Boolean) -> Unit {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val currentOnScanned by rememberUpdatedState(onScanned)
    val currentOnFallback by rememberUpdatedState(onFallbackCamera)
    val currentOnError by rememberUpdatedState(onError)
    var pendingSlots by remember { mutableStateOf(0) }
    var pendingQrType by remember { mutableStateOf(false) }

    val scannerLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.StartIntentSenderForResult(),
    ) { result ->
        val slots = pendingSlots
        val qrType = pendingQrType
        pendingSlots = 0
        if (result.resultCode != Activity.RESULT_OK) {
            return@rememberLauncherForActivityResult
        }
        val scanResult = result.data?.let { GmsDocumentScanningResult.fromActivityResultIntent(it) }
        if (scanResult == null) {
            currentOnError(PaperAttachmentError.READ_FAILED)
            return@rememberLauncherForActivityResult
        }
        val uris = scanResult.pages.orEmpty().mapNotNull { it.imageUri }
        if (uris.isEmpty()) return@rememberLauncherForActivityResult
        scope.launch {
            try {
                val pages = withContext(Dispatchers.IO) {
                    uris.map { uri -> readPage(context, uri) }
                }
                when (val outcome = PaperDocumentScan.fromScanResult(true, pages, slots, qrType)) {
                    is PaperScanOutcome.Pages -> currentOnScanned(outcome.inputs)
                    PaperScanOutcome.Cancelled -> Unit
                    is PaperScanOutcome.Failed -> currentOnError(outcome.error)
                }
            } catch (error: PaperAttachmentException) {
                currentOnError(error.error)
            } catch (_: Exception) {
                currentOnError(PaperAttachmentError.READ_FAILED)
            }
        }
    }

    return { remainingSlots, qrType ->
        val slots = remainingSlots.coerceIn(1, PAPER_MAX_ATTACHMENTS_PER_DOCUMENT)
        val activity = context.findActivityOrNull()
        val playServicesAvailable = isPlayServicesAvailable(context)
        val fallback = PaperDocumentScannerPolicy.fallbackReason(
            playServicesAvailable = playServicesAvailable,
            startIntentSucceeded = true,
            activityResolved = activity != null,
        )
        if (fallback != null || activity == null) {
            currentOnFallback(slots, qrType)
        } else {
            val options = GmsDocumentScannerOptions.Builder()
                .setGalleryImportAllowed(true)
                .setPageLimit(slots)
                .setResultFormats(GmsDocumentScannerOptions.RESULT_FORMAT_JPEG)
                .setScannerMode(GmsDocumentScannerOptions.SCANNER_MODE_FULL)
                .build()
            pendingSlots = slots
            pendingQrType = qrType
            var launched = false
            fun fallbackToCamera() {
                if (launched) return
                pendingSlots = 0
                currentOnFallback(slots, qrType)
            }
            try {
                val scanner = GmsDocumentScanning.getClient(options)
                scanner.getStartScanIntent(activity)
                    .addOnSuccessListener { intentSender ->
                        if (launched) return@addOnSuccessListener
                        try {
                            scannerLauncher.launch(IntentSenderRequest.Builder(intentSender).build())
                            launched = true
                        } catch (_: Exception) {
                            fallbackToCamera()
                        }
                    }
                    .addOnFailureListener { fallbackToCamera() }
            } catch (_: Exception) {
                fallbackToCamera()
            }
        }
    }
}

private fun isPlayServicesAvailable(context: Context): Boolean =
    runCatching {
        GoogleApiAvailability.getInstance().isGooglePlayServicesAvailable(context) ==
            ConnectionResult.SUCCESS
    }.getOrDefault(false)

private fun readPage(context: Context, uri: Uri): ByteArray {
    return try {
        context.contentResolver.openInputStream(uri)?.use { stream ->
            PaperFilePicker.readWithLimit(stream)
        } ?: throw PaperAttachmentException(PaperAttachmentError.READ_FAILED)
    } catch (error: PaperAttachmentException) {
        throw error
    } catch (error: IOException) {
        throw PaperAttachmentException(PaperAttachmentError.READ_FAILED, error)
    } catch (error: SecurityException) {
        throw PaperAttachmentException(PaperAttachmentError.READ_FAILED, error)
    }
}

private tailrec fun Context.findActivityOrNull(): Activity? = when (this) {
    is Activity -> this
    is ContextWrapper -> baseContext.findActivityOrNull()
    else -> null
}
