package com.rferic.zero27apps.ui.papers

import android.Manifest
import android.content.Context
import android.content.ContextWrapper
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.provider.Settings
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.core.app.ActivityCompat
import androidx.activity.result.contract.ActivityResultContracts
import androidx.camera.core.CameraSelector
import androidx.camera.core.ImageCapture
import androidx.camera.core.ImageCaptureException
import androidx.camera.core.ImageProxy
import androidx.camera.core.Preview
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.view.PreviewView
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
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
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.content.ContextCompat
import androidx.lifecycle.compose.LocalLifecycleOwner
import com.rferic.zero27apps.papers.local.PaperAttachmentError
import com.rferic.zero27apps.papers.local.PaperAttachmentException
import com.rferic.zero27apps.papers.local.PaperImageDecoder
import com.rferic.zero27apps.papers.local.PaperPendingPhoto
import com.rferic.zero27apps.papers.local.PaperPhotoCompressor
import com.rferic.zero27apps.papers.local.PaperPhotoSession
import com.rferic.zero27apps.ui.components.ActionDockRow
import com.rferic.zero27apps.ui.components.ghostDockAction
import com.rferic.zero27apps.ui.components.primaryDockAction
import com.rferic.zero27apps.ui.i18n.LocalStrings
import com.rferic.zero27apps.ui.theme.LocalPalette
import java.util.concurrent.Executors
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import kotlinx.coroutines.suspendCancellableCoroutine

/**
 * "Hacer foto" with CameraX: takes one or more photos in a row, keeps a
 * counter, lets any pending photo be discarded before saving, and compresses
 * each capture to JPEG at most 2048 px / quality 85 in memory. Nothing is
 * written until the caller saves through the encrypted store.
 */
@Composable
fun PaperCameraCaptureScreen(
    remainingSlots: Int,
    onSavePhotos: suspend (List<PaperPendingPhoto>) -> Unit,
    onClose: () -> Unit,
    onError: (PaperAttachmentError) -> Unit = {},
) {
    val strings = LocalStrings.current
    val palette = LocalPalette.current
    val context = LocalContext.current
    val lifecycleOwner = LocalLifecycleOwner.current
    val scope = rememberCoroutineScope()
    val session = remember(remainingSlots) { PaperPhotoSession(remainingSlots.coerceAtLeast(0)) }
    var photos by remember { mutableStateOf<List<PaperPendingPhoto>>(emptyList()) }
    var granted by remember {
        mutableStateOf(
            ContextCompat.checkSelfPermission(context, Manifest.permission.CAMERA) ==
                PackageManager.PERMISSION_GRANTED,
        )
    }
    var saving by remember { mutableStateOf(false) }
    var permanentlyDenied by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<PaperAttachmentError?>(null) }
    var previewView by remember { mutableStateOf<PreviewView?>(null) }
    val executor = remember { Executors.newSingleThreadExecutor() }
    val imageCapture = remember {
        ImageCapture.Builder()
            .setCaptureMode(ImageCapture.CAPTURE_MODE_MINIMIZE_LATENCY)
            .setJpegQuality(95)
            .build()
    }
    val permissionLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.RequestPermission(),
    ) { allowed ->
        granted = allowed
        val activity = context.findActivityOrNull()
        permanentlyDenied = !allowed &&
            activity != null &&
            !ActivityCompat.shouldShowRequestPermissionRationale(activity, Manifest.permission.CAMERA)
    }

    fun report(errorCode: PaperAttachmentError) {
        scope.launch {
            error = errorCode
            onError(errorCode)
        }
    }

    LaunchedEffect(Unit) {
        if (!granted) permissionLauncher.launch(Manifest.permission.CAMERA)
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
        runCatching {
            val provider = context.cameraProvider()
            val preview = Preview.Builder().build().also { it.surfaceProvider = view.surfaceProvider }
            provider.unbindAll()
            provider.bindToLifecycle(
                lifecycleOwner,
                CameraSelector.DEFAULT_BACK_CAMERA,
                preview,
                imageCapture,
            )
        }.onFailure { report(PaperAttachmentError.READ_FAILED) }
    }

    fun takePhoto() {
        if (!granted || saving) return
        if (session.count >= remainingSlots) {
            report(PaperAttachmentError.TOO_MANY_ATTACHMENTS)
            return
        }
        try {
            imageCapture.takePicture(
                executor,
                object : ImageCapture.OnImageCapturedCallback() {
                    override fun onCaptureSuccess(image: ImageProxy) {
                        val compressed = try {
                            PaperPhotoCompressor.compressJpeg(image.jpegBytes())
                        } catch (cancelled: CancellationException) {
                            throw cancelled
                        } catch (failure: Exception) {
                            null
                        } finally {
                            image.close()
                        }
                        scope.launch {
                            if (compressed == null) {
                                error = PaperAttachmentError.READ_FAILED
                                onError(PaperAttachmentError.READ_FAILED)
                            } else {
                                try {
                                    session.add(compressed)
                                    photos = session.photos
                                    error = null
                                } catch (failure: PaperAttachmentException) {
                                    error = failure.error
                                    onError(failure.error)
                                } catch (failure: Exception) {
                                    error = PaperAttachmentError.READ_FAILED
                                    onError(PaperAttachmentError.READ_FAILED)
                                }
                            }
                        }
                    }

                    override fun onError(exception: ImageCaptureException) {
                        report(PaperAttachmentError.READ_FAILED)
                    }
                },
            )
        } catch (failure: Exception) {
            report(PaperAttachmentError.READ_FAILED)
        }
    }

    Box(modifier = Modifier.fillMaxSize().background(Color.Black)) {
        if (granted) {
            AndroidView(
                factory = { ctx ->
                    PreviewView(ctx).also {
                        it.scaleType = PreviewView.ScaleType.FILL_CENTER
                        previewView = it
                    }
                },
                modifier = Modifier.fillMaxSize(),
            )
        } else {
            Column(
                modifier = Modifier.align(Alignment.Center).padding(24.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Text(
                    strings.paperAttachmentCameraDenied,
                    color = Color.White,
                    textAlign = TextAlign.Center,
                )
                if (permanentlyDenied) {
                    Button(onClick = {
                        val intent = Intent(
                            Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                            Uri.fromParts("package", context.packageName, null),
                        ).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                        runCatching { context.startActivity(intent) }
                    }) {
                        Text(strings.paperAttachmentOpenSettings)
                    }
                } else {
                    Button(onClick = { permissionLauncher.launch(Manifest.permission.CAMERA) }) {
                        Text(strings.tryAgain)
                    }
                }
            }
        }

        Row(
            modifier = Modifier
                .align(Alignment.TopCenter)
                .fillMaxWidth()
                .background(
                    Brush.verticalGradient(
                        listOf(Color.Black.copy(alpha = 0.68f), Color.Black.copy(alpha = 0.0f)),
                    ),
                )
                .padding(16.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            TextButton(onClick = onClose) { Text(strings.paperAttachmentClose, color = Color.White) }
            Spacer(Modifier.weight(1f))
            Text(
                strings.paperAttachmentPhotoCount.replace("{count}", session.count.toString()),
                color = Color.White,
                fontWeight = FontWeight.SemiBold,
                fontSize = 14.sp,
            )
        }

        Column(
            modifier = Modifier
                .align(Alignment.BottomCenter)
                .fillMaxWidth()
                .background(palette.surface.copy(alpha = 0.94f))
                .navigationBarsPadding()
                .padding(16.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            error?.let {
                Text(
                    it.userMessage(strings),
                    color = MaterialTheme.colorScheme.error,
                    fontSize = 12.sp,
                    textAlign = TextAlign.Center,
                )
            }
            if (photos.isNotEmpty()) {
                Row(
                    modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    photos.forEach { photo ->
                        Column(horizontalAlignment = Alignment.CenterHorizontally) {
                            val bitmap = remember(photo.id) {
                                runCatching {
                                    PaperImageDecoder.decode(photo.jpeg, maxDimension = 96)
                                        .asImageBitmap()
                                }.getOrNull()
                            }
                            if (bitmap != null) {
                                Image(
                                    bitmap = bitmap,
                                    contentDescription = null,
                                    modifier = Modifier.size(56.dp).clip(RoundedCornerShape(8.dp)),
                                )
                            }
                            TextButton(
                                onClick = {
                                    session.discard(photo.id)
                                    photos = session.photos
                                    error = null
                                },
                                enabled = !saving,
                            ) {
                                Text(strings.paperAttachmentDiscard)
                            }
                        }
                    }
                }
            }
            ActionDockRow(
                actions = listOf(
                    ghostDockAction(
                        label = strings.paperAttachmentCapture,
                        onClick = { takePhoto() },
                        enabled = granted && !saving && session.count < remainingSlots,
                    ),
                    primaryDockAction(
                        label = if (saving) strings.paperAttachmentSaving else strings.paperAttachmentSavePhotos,
                        onClick = {
                            if (!saving) {
                                saving = true
                                error = null
                                scope.launch {
                                    try {
                                        onSavePhotos(session.snapshot())
                                        session.clear()
                                        photos = emptyList()
                                        onClose()
                                    } catch (cancelled: CancellationException) {
                                        throw cancelled
                                    } catch (failure: PaperAttachmentException) {
                                        error = failure.error
                                        onError(failure.error)
                                    } catch (failure: Exception) {
                                        error = PaperAttachmentError.WRITE_FAILED
                                        onError(PaperAttachmentError.WRITE_FAILED)
                                    } finally {
                                        saving = false
                                    }
                                }
                            }
                        },
                        enabled = photos.isNotEmpty() && !saving,
                    ),
                ),
            )
        }
    }
}

private fun ImageProxy.jpegBytes(): ByteArray {
    val buffer = planes[0].buffer
    buffer.rewind()
    val bytes = ByteArray(buffer.remaining())
    buffer.get(bytes)
    return bytes
}

private tailrec fun Context.findActivityOrNull(): android.app.Activity? = when (this) {
    is android.app.Activity -> this
    is ContextWrapper -> baseContext.findActivityOrNull()
    else -> null
}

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
