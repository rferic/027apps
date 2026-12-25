package com.rferic.zero27apps.ui.migration

import android.app.Activity
import android.content.Context
import android.content.ContextWrapper
import android.view.WindowManager
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.camera.core.CameraSelector
import androidx.camera.core.ImageAnalysis
import androidx.camera.core.ImageProxy
import androidx.camera.core.Preview
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.view.PreviewView
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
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
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.content.ContextCompat
import androidx.lifecycle.compose.LocalLifecycleOwner
import com.rferic.zero27apps.auth.MigrationLink
import com.rferic.zero27apps.papers.local.PaperAttachmentException
import com.rferic.zero27apps.papers.local.PaperAttachmentStore
import com.rferic.zero27apps.papers.local.PaperExportFilePicker
import com.rferic.zero27apps.papers.local.PaperExportImport
import com.rferic.zero27apps.papers.local.PaperExportImportException
import com.rferic.zero27apps.papers.local.PaperLocalAttachments
import com.rferic.zero27apps.papers.local.findFragmentActivity
import com.rferic.zero27apps.ui.MigrationError
import com.rferic.zero27apps.ui.MigrationState
import com.rferic.zero27apps.ui.components.ActionDockRow
import com.rferic.zero27apps.ui.components.BottomActionDock
import com.rferic.zero27apps.ui.components.BrandTile
import com.rferic.zero27apps.ui.components.BrandWordmark
import com.rferic.zero27apps.ui.components.ghostDockAction
import com.rferic.zero27apps.ui.components.primaryDockAction
import com.rferic.zero27apps.ui.components.secondaryDockAction
import com.rferic.zero27apps.ui.components.textDockAction
import com.rferic.zero27apps.ui.i18n.LocalStrings
import com.rferic.zero27apps.ui.i18n.Strings
import com.rferic.zero27apps.ui.papers.PaperPassphraseDialog
import com.rferic.zero27apps.ui.papers.paperExportSuccessLine
import com.rferic.zero27apps.ui.papers.userMessage
import com.rferic.zero27apps.ui.theme.LocalPalette
import com.rferic.zero27apps.ui.theme.appGradient
import java.time.Instant
import java.util.concurrent.Executors
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException

private tailrec fun Context.findActivity(): Activity? = when (this) {
    is Activity -> this
    is ContextWrapper -> baseContext.findActivity()
    else -> null
}

private fun migrationErrorText(
    error: MigrationError,
    strings: Strings,
    fallback: String,
): String = when (error) {
    MigrationError.NETWORK -> strings.failureNetwork
    MigrationError.AUTH -> strings.migrationInvalid
    MigrationError.SIGNED_IN -> strings.migrationSignedIn
    MigrationError.GENERIC -> fallback
}

/**
 * Old phone: shows the 60-second QR in a white card, keeps the window out of
 * screenshots (`FLAG_SECURE`) and renews it near expiry while the previous code
 * remains valid until its own TTL.
 */
@Composable
fun MigrationQrScreen(
    instance: String,
    email: String,
    userId: String?,
    state: MigrationState,
    onStart: () -> Unit,
    onStop: () -> Unit,
    onClose: () -> Unit,
    attachmentStore: PaperAttachmentStore? = null,
) {
    val strings = LocalStrings.current
    val palette = LocalPalette.current
    val context = LocalContext.current
    val activity = remember(context) { context.findActivity() }
    val scope = rememberCoroutineScope()
    val store = attachmentStore ?: remember(context, strings, instance, userId) {
        context.findFragmentActivity()?.let { fragmentActivity ->
            PaperLocalAttachments.createStore(
                activity = fragmentActivity,
                title = { strings.paperAttachmentAuthTitle },
                subtitle = { strings.paperAttachmentAuthSubtitle },
                instance = instance,
                userId = userId,
            )
        }
    }
    val hasLocalFiles = remember(store, context) {
        store?.hasLocalAttachments()
            ?: PaperLocalAttachments.hasStoredAttachments(context.filesDir)
    }
    var gatePassed by remember { mutableStateOf(!hasLocalFiles) }
    var showExportDialog by remember { mutableStateOf(false) }
    var exportPassphrase by remember { mutableStateOf<String?>(null) }
    var exporting by remember { mutableStateOf(false) }
    var exportMessage by remember { mutableStateOf<String?>(null) }
    var exportError by remember { mutableStateOf<String?>(null) }

    val exportPicker = rememberLauncherForActivityResult(
        ActivityResultContracts.StartActivityForResult(),
    ) { result ->
        val uri = result.data?.data
        val passphrase = exportPassphrase
        exportPassphrase = null
        if (result.resultCode == Activity.RESULT_OK && uri != null && passphrase != null) {
            val currentStore = store
            if (currentStore == null) {
                exportError = strings.paperAttachmentSaveFailed
            } else {
                scope.launch {
                    exporting = true
                    exportError = null
                    exportMessage = null
                    try {
                        val count = PaperExportImport(currentStore).export(passphrase) {
                            context.contentResolver.openOutputStream(uri, "wt")
                        }
                        exportMessage = paperExportSuccessLine(count, strings)
                    } catch (cancelled: CancellationException) {
                        throw cancelled
                    } catch (cause: Throwable) {
                        exportError = when (cause) {
                            is PaperAttachmentException -> cause.error.userMessage(strings)
                            is PaperExportImportException -> cause.error.userMessage(strings)
                            else -> strings.paperExportErrorIo
                        }
                    } finally {
                        exporting = false
                    }
                }
            }
        }
    }

    DisposableEffect(Unit) {
        activity?.window?.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
        onDispose {
            activity?.window?.clearFlags(WindowManager.LayoutParams.FLAG_SECURE)
            onStop()
        }
    }

    // The QR token only starts its 60-second life once the user has seen the
    // local-files notice (or immediately when there are no local files).
    LaunchedEffect(gatePassed) {
        if (gatePassed) onStart()
    }

    var remaining by remember { mutableStateOf(0L) }
    LaunchedEffect(state.expiresAt) {
        val end = runCatching { Instant.parse(state.expiresAt.orEmpty()) }.getOrNull()
        while (end != null) {
            remaining = ((end.toEpochMilli() - System.currentTimeMillis()) / 1000).coerceAtLeast(0)
            if (remaining <= 0) break
            delay(1_000)
        }
    }

    // Renew once when the code is about to expire; the old one stays valid until
    // its own TTL, so a slow scan never gets a dead code mid-flow.
    var renewedFor by remember { mutableStateOf<String?>(null) }
    LaunchedEffect(state.token, remaining) {
        val token = state.token
        if (token != null && remaining in 1..15 && renewedFor != token) {
            renewedFor = token
            onStart()
        }
    }

    val bitmap = remember(state.token) {
        state.token?.let { token ->
            runCatching { qrBitmap(migrationQrContent(instance, token)) }.getOrNull()
        }
    }

    Box(
        modifier = Modifier.fillMaxSize().background(appGradient(palette)),
    ) {
        Column(Modifier.fillMaxSize()) {
        Column(
            modifier = Modifier
                .weight(1f)
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(24.dp),
            verticalArrangement = Arrangement.Center,
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            BrandTile(size = 56.dp)
            Spacer(Modifier.height(12.dp))
            BrandWordmark(height = 26.dp)
            Spacer(Modifier.height(16.dp))
            Text(strings.migrationTitle, style = MaterialTheme.typography.headlineSmall)
            Spacer(Modifier.height(6.dp))
            if (gatePassed) {
                Text(
                    strings.migrationQrCaption,
                    fontSize = 13.sp,
                    color = palette.mutedForeground,
                    textAlign = TextAlign.Center,
                )
            }

            if (!gatePassed) {
                Spacer(Modifier.height(20.dp))
                Text(
                    strings.migrationFilesWarning,
                    fontSize = 14.sp,
                    color = palette.foreground,
                    textAlign = TextAlign.Center,
                )
                if (exporting) {
                    Spacer(Modifier.height(14.dp))
                    CircularProgressIndicator(color = palette.accent, modifier = Modifier.size(22.dp))
                    Spacer(Modifier.height(6.dp))
                    Text(
                        strings.paperExportInProgress,
                        fontSize = 12.sp,
                        color = palette.mutedForeground,
                    )
                }
                exportMessage?.let { message ->
                    Spacer(Modifier.height(12.dp))
                    Text(
                        message,
                        fontSize = 13.sp,
                        color = palette.accent,
                        textAlign = TextAlign.Center,
                    )
                }
                exportError?.let { message ->
                    Spacer(Modifier.height(12.dp))
                    Text(
                        message,
                        fontSize = 13.sp,
                        color = MaterialTheme.colorScheme.error,
                        textAlign = TextAlign.Center,
                    )
                }
            } else when {
                // Renewing with a code still on screen: keep it and show a
                // quiet progress line, so nobody loses the code mid-scan.
                state.loading && bitmap != null -> {
                    Spacer(Modifier.height(12.dp))
                    CircularProgressIndicator(color = palette.accent, modifier = Modifier.size(20.dp))
                }

                state.loading -> {
                    Spacer(Modifier.height(24.dp))
                    CircularProgressIndicator(color = palette.accent)
                    Spacer(Modifier.height(8.dp))
                    Text(strings.migrationGenerating, fontSize = 12.sp, color = palette.mutedForeground)
                }

                state.state == "used" -> {
                    Spacer(Modifier.height(24.dp))
                    Text(
                        strings.migrationUsed,
                        color = palette.accent,
                        textAlign = TextAlign.Center,
                        fontSize = 14.sp,
                    )
                }

                // A dead code must not look scannable: the server already says
                // `expired`, so the screen hides it and offers a new one.
                state.state == "expired" -> {
                    Spacer(Modifier.height(24.dp))
                    Text(
                        strings.migrationExpired,
                        color = MaterialTheme.colorScheme.error,
                        textAlign = TextAlign.Center,
                        fontSize = 13.sp,
                    )
                }

                state.error != null -> {
                    Spacer(Modifier.height(24.dp))
                    Text(
                        migrationErrorText(state.error, strings, strings.migrationCreateFailed),
                        color = MaterialTheme.colorScheme.error,
                        textAlign = TextAlign.Center,
                        fontSize = 13.sp,
                    )
                }

                bitmap != null -> {
                    Spacer(Modifier.height(20.dp))
                    Box(
                        modifier = Modifier
                            .background(androidx.compose.ui.graphics.Color.White, RoundedCornerShape(12.dp))
                            .border(1.dp, palette.border, RoundedCornerShape(12.dp))
                            .padding(10.dp),
                    ) {
                        Image(
                            bitmap = bitmap.asImageBitmap(),
                            // A screen reader announces what the code is for, not
                            // the screen title it is already reading.
                            contentDescription = strings.migrationQrDescription,
                            modifier = Modifier.size(260.dp),
                        )
                    }
                    Spacer(Modifier.height(12.dp))
                    Text(
                        "${strings.migrationExpiresIn} $remaining s",
                        fontSize = 13.sp,
                        color = if (remaining <= 15) MaterialTheme.colorScheme.error else palette.mutedForeground,
                    )
                    Spacer(Modifier.height(4.dp))
                    Text(email, fontSize = 12.sp, color = palette.mutedForeground)
                    Text(
                        instance.removePrefix("https://").removePrefix("http://"),
                        fontSize = 11.sp,
                        color = palette.mutedForeground,
                    )
                    Spacer(Modifier.height(6.dp))
                    Text(
                        strings.migrationScreenSecure,
                        fontSize = 11.sp,
                        color = palette.mutedForeground,
                        textAlign = TextAlign.Center,
                    )
                }
            }
        }
        val canGenerate = gatePassed &&
            (state.state == "expired" || state.error != null || bitmap != null)
        BottomActionDock(
            navigationBarsPadding = true,
            leading = listOf(textDockAction(strings.migrationClose, onClose)),
            actions = when {
                !gatePassed -> listOf(
                    secondaryDockAction(
                        label = strings.paperExportFiles,
                        onClick = {
                            val currentStore = store
                            if (currentStore == null) {
                                exportError = strings.paperAttachmentSaveFailed
                            } else if (!currentStore.attachmentsAvailable()) {
                                exportError = strings.paperAttachmentScreenLockRequired
                            } else {
                                exportError = null
                                exportMessage = null
                                showExportDialog = true
                            }
                        },
                        enabled = !exporting,
                    ),
                    primaryDockAction(
                        label = strings.migrationFilesContinue,
                        onClick = { gatePassed = true },
                        enabled = !exporting,
                    ),
                )
                canGenerate -> listOf(
                    primaryDockAction(strings.migrationGenerate, onStart),
                )
                else -> emptyList()
            },
        )
        }

        if (showExportDialog) {
            PaperPassphraseDialog(
                title = strings.paperExportPassphraseTitle,
                lead = strings.paperExportPassphraseLead,
                confirmLabel = strings.paperExportConfirm,
                askConfirmation = true,
                onDismiss = { showExportDialog = false },
                onConfirm = { passphrase ->
                    showExportDialog = false
                    exportPassphrase = passphrase
                    try {
                        exportPicker.launch(PaperExportFilePicker.createDocumentIntent())
                    } catch (_: Exception) {
                        exportPassphrase = null
                        exportError = strings.paperExportErrorIo
                    }
                },
            )
        }
    }
}

/**
 * New phone: the exchange is in flight. A spinner with the product mark says
 * "working", where the login form made a slow network look like a failure.
 */
@Composable
fun MigrationProgressScreen() {
    val palette = LocalPalette.current
    val strings = LocalStrings.current
    Box(
        modifier = Modifier.fillMaxSize().background(appGradient(palette)),
        contentAlignment = Alignment.Center,
    ) {
        Column(
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(12.dp),
            modifier = Modifier.padding(32.dp),
        ) {
            BrandTile(size = 56.dp)
            BrandWordmark(height = 26.dp)
            CircularProgressIndicator(color = palette.accent)
            Text(
                strings.migrationMoving,
                fontSize = 14.sp,
                color = palette.mutedForeground,
                textAlign = TextAlign.Center,
            )
        }
    }
}

/**
 * New phone: scans the old phone's QR with CameraX + ZXing (no Play Services).
 * The link's instance is taken from the QR, never from the current app.
 */
@Composable
fun MigrationScanScreen(
    state: MigrationState,
    onScanned: (MigrationLink) -> Unit,
    onCancel: () -> Unit,
) {
    val strings = LocalStrings.current
    val palette = LocalPalette.current
    val context = LocalContext.current
    val lifecycleOwner = LocalLifecycleOwner.current

    var granted by remember { mutableStateOf(false) }
    var previewView by remember { mutableStateOf<PreviewView?>(null) }
    var handled by remember { mutableStateOf(false) }
    val executor = remember { Executors.newSingleThreadExecutor() }
    val analyzer = remember {
        QrAnalyzer { text ->
            if (!handled) {
                MigrationLink.parse(text)?.let { link ->
                    handled = true
                    onScanned(link)
                }
            }
        }
    }

    val permissionLauncher = androidx.activity.compose.rememberLauncherForActivityResult(
        androidx.activity.result.contract.ActivityResultContracts.RequestPermission(),
    ) { granted = it }
    LaunchedEffect(Unit) {
        granted = ContextCompat.checkSelfPermission(
            context,
            android.Manifest.permission.CAMERA,
        ) == android.content.pm.PackageManager.PERMISSION_GRANTED
        if (!granted) permissionLauncher.launch(android.Manifest.permission.CAMERA)
    }

    DisposableEffect(Unit) {
        onDispose {
            runCatching { ProcessCameraProvider.getInstance(context).get().unbindAll() }
            executor.shutdown()
        }
    }

    LaunchedEffect(granted, previewView) {
        val view = previewView
        if (!granted || view == null) return@LaunchedEffect
        val provider = context.cameraProvider()
        val preview = Preview.Builder().build().also { it.surfaceProvider = view.surfaceProvider }
        val analysis = ImageAnalysis.Builder()
            .setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST)
            .build()
        analysis.setAnalyzer(executor, analyzer)
        runCatching {
            provider.unbindAll()
            provider.bindToLifecycle(
                lifecycleOwner,
                CameraSelector.DEFAULT_BACK_CAMERA,
                preview,
                analysis,
            )
        }
    }

    Box(modifier = Modifier.fillMaxSize().background(palette.background)) {
        AndroidView(
            factory = { ctx ->
                PreviewView(ctx).also {
                    it.scaleType = PreviewView.ScaleType.FILL_CENTER
                    previewView = it
                }
            },
            modifier = Modifier.fillMaxSize(),
        )

        Column(
            modifier = Modifier
                .align(Alignment.BottomCenter)
                .fillMaxWidth()
                .background(palette.surface.copy(alpha = 0.94f))
                .padding(20.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Text(strings.migrationScanTitle, style = MaterialTheme.typography.titleMedium)
            Text(
                when (state.error) {
                    null -> if (granted) strings.migrationScanLead else strings.migrationCameraDenied
                    else -> migrationErrorText(state.error, strings, strings.migrationMoveFailed)
                },
                fontSize = 13.sp,
                color = if (state.error == null) palette.mutedForeground else MaterialTheme.colorScheme.error,
                textAlign = TextAlign.Center,
            )
            if (state.loading) CircularProgressIndicator(color = palette.accent)
            // A denied permission is not a dead end: Android stops showing the
            // dialog after "don't ask again", so offer the app's settings too.
            ActionDockRow(
                actions = buildList {
                    add(ghostDockAction(strings.migrationClose, onCancel))
                    if (!granted && state.error == null) {
                        add(
                            ghostDockAction(
                                label = strings.migrationOpenSettings,
                                onClick = { context.openAppSettings() },
                            ),
                        )
                        add(
                            primaryDockAction(
                                label = strings.tryAgain,
                                onClick = {
                                    permissionLauncher.launch(android.Manifest.permission.CAMERA)
                                },
                            ),
                        )
                    }
                },
            )
        }
    }
}

/** Opens this app's system settings page, where a blocked permission is undone. */
private fun Context.openAppSettings() {
    val intent = android.content.Intent(
        android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
        android.net.Uri.fromParts("package", packageName, null),
    ).addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK)
    runCatching { startActivity(intent) }
}

/** CameraX provider as a suspend value (the future only completes on the main thread). */
private suspend fun Context.cameraProvider(): ProcessCameraProvider =
    suspendCancellableCoroutine { continuation ->
        val future = ProcessCameraProvider.getInstance(this)
        future.addListener(
            {
                try {
                    continuation.resume(future.get())
                } catch (error: Exception) {
                    continuation.resumeWithException(error)
                }
            },
            ContextCompat.getMainExecutor(this),
        )
    }

/** ZXing decoder for the Y plane of a CameraX frame. */
private class QrAnalyzer(private val onText: (String) -> Unit) : ImageAnalysis.Analyzer {
    override fun analyze(image: ImageProxy) {
        try {
            val plane = image.planes[0]
            val buffer = plane.buffer
            val bytes = ByteArray(buffer.remaining())
            buffer.get(bytes)
            decodeQrFromLuminance(
                frame = bytes,
                width = image.width,
                height = image.height,
                rowStride = plane.rowStride,
            )?.let(onText)
        } finally {
            image.close()
        }
    }
}
