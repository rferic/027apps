package com.rferic.zero27apps.ui.screens

import android.Manifest
import android.app.Activity
import android.net.Uri
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.relocation.BringIntoViewRequester
import androidx.compose.foundation.relocation.bringIntoViewRequester
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.ArrowDropDown
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.MoreVert
import androidx.compose.material3.Button
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Switch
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
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import com.rferic.zero27apps.data.ApiClient
import com.rferic.zero27apps.data.ApiException
import com.rferic.zero27apps.data.DocumentCategoryDto
import com.rferic.zero27apps.data.DocumentDto
import com.rferic.zero27apps.data.DocumentGroupDto
import com.rferic.zero27apps.data.DocumentRenewalCycleDto
import com.rferic.zero27apps.data.DocumentResponse
import com.rferic.zero27apps.data.DocumentUpdateBody
import com.rferic.zero27apps.papers.local.PAPER_MAX_ATTACHMENTS_PER_DOCUMENT
import com.rferic.zero27apps.papers.local.PaperBackupFileKind
import com.rferic.zero27apps.papers.local.PaperAttachment
import com.rferic.zero27apps.papers.local.PaperAttachmentError
import com.rferic.zero27apps.papers.local.PaperAttachmentException
import com.rferic.zero27apps.papers.local.PaperAttachmentInput
import com.rferic.zero27apps.papers.local.PaperAttachmentMimes
import com.rferic.zero27apps.papers.local.PaperAttachmentStore
import com.rferic.zero27apps.papers.local.PaperDocumentAttachmentSummary
import com.rferic.zero27apps.papers.local.PaperExportFilePicker
import com.rferic.zero27apps.papers.local.PaperExportImport
import com.rferic.zero27apps.papers.local.PaperExportImportException
import com.rferic.zero27apps.papers.local.PaperLocalAttachments
import com.rferic.zero27apps.papers.local.PaperOldCycleFilesAction
import com.rferic.zero27apps.papers.local.PaperRenewalCycleRecord
import com.rferic.zero27apps.papers.local.PaperRenewalFilesSource
import com.rferic.zero27apps.papers.local.PaperRenewalPlan
import com.rferic.zero27apps.papers.local.findFragmentActivity
import com.rferic.zero27apps.ui.components.AppAlertDialog
import com.rferic.zero27apps.ui.components.LoadingState
import com.rferic.zero27apps.ui.components.ModuleLogo
import com.rferic.zero27apps.ui.components.SentencesKeyboardOptions
import com.rferic.zero27apps.ui.components.WordsKeyboardOptions
import com.rferic.zero27apps.ui.i18n.LocalStrings
import com.rferic.zero27apps.ui.papers.PaperAlertDaysField
import com.rferic.zero27apps.ui.papers.PaperAttachmentBadge
import com.rferic.zero27apps.ui.papers.PaperAttachmentSection
import com.rferic.zero27apps.ui.papers.PaperCameraCaptureScreen
import com.rferic.zero27apps.ui.papers.PaperCategoryChip
import com.rferic.zero27apps.ui.papers.PaperCategoryPickerSheet
import com.rferic.zero27apps.ui.papers.PaperDateField
import com.rferic.zero27apps.ui.papers.PaperPassphraseDialog
import com.rferic.zero27apps.ui.papers.PaperPendingAttachmentsSection
import com.rferic.zero27apps.ui.papers.PaperQrGlyph
import com.rferic.zero27apps.ui.papers.PaperQrViewerDialog
import com.rferic.zero27apps.ui.papers.PaperRenewalHistorySection
import com.rferic.zero27apps.ui.papers.PaperRenewalSheet
import com.rferic.zero27apps.ui.papers.paperDateFormat
import com.rferic.zero27apps.ui.papers.paperImportSummaryLines
import com.rferic.zero27apps.ui.papers.rememberPaperDocumentScanner
import com.rferic.zero27apps.ui.papers.userMessage
import com.rferic.zero27apps.ui.theme.LocalPalette
import java.time.LocalDate
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch

private enum class PaperPane { LIST, DETAIL, FORM }

/** Where the shared document scanner / camera saves its pages. */
private enum class PaperScanTarget { FORM, DETAIL, RENEWAL }

/**
 * Papers in the Android app: list with category/group filters, category or
 * expiry order, expiry bands and the due-soon block; detail with category,
 * subject, masked number reveal, renewal and history, archive/delete,
 * the opt-in alerts switch and event link; create/edit with mandatory category;
 * and the local encrypted files section from T13. With the events module
 * unavailable the detail renders no switch and no event copy at all, and no
 * file ever travels to the server.
 */
@Composable
fun PapersScreen(
    api: ApiClient,
    locale: String,
    eventsAvailable: Boolean,
    moduleName: String = "Papers",
    moduleIconUrl: String? = null,
    moduleIconHeaders: Map<String, String> = emptyMap(),
    onBack: () -> Unit,
    startAction: String? = null,
    onStartConsumed: () -> Unit = {},
    initialDocumentId: String? = null,
    onInitialDocumentConsumed: () -> Unit = {},
    attachmentStore: PaperAttachmentStore? = null,
    initialViewPreference: PaperViewPreference = PaperViewPreference(),
    onViewPreferenceChange: (PaperViewPreference) -> Unit = {},
) {
    val strings = LocalStrings.current
    val palette = LocalPalette.current
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var notificationsGranted by remember { mutableStateOf(notificationsAllowed(context)) }
    val notificationPermission = rememberLauncherForActivityResult(
        ActivityResultContracts.RequestPermission(),
    ) { granted -> notificationsGranted = granted }
    val lifecycleOwner = LocalLifecycleOwner.current
    DisposableEffect(lifecycleOwner) {
        val observer = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_RESUME) {
                notificationsGranted = notificationsAllowed(context)
            }
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        onDispose { lifecycleOwner.lifecycle.removeObserver(observer) }
    }
    fun requestNotificationPermissionIfNeeded() {
        if (!notificationsAllowed(context)) {
            notificationPermission.launch(Manifest.permission.POST_NOTIFICATIONS)
        }
    }

    val createdStore = remember(context, strings) {
        context.findFragmentActivity()?.let { activity ->
            PaperLocalAttachments.createStore(
                activity = activity,
                title = { strings.paperAttachmentAuthTitle },
                subtitle = { strings.paperAttachmentAuthSubtitle },
            )
        }
    }
    val store = attachmentStore ?: createdStore

    var pane by remember { mutableStateOf(PaperPane.LIST) }
    var categories by remember { mutableStateOf<List<DocumentCategoryDto>>(emptyList()) }
    var groups by remember { mutableStateOf<List<DocumentGroupDto>>(emptyList()) }
    var documents by remember { mutableStateOf<List<DocumentDto>>(emptyList()) }
    var loading by remember { mutableStateOf(true) }
    var listError by remember { mutableStateOf<String?>(null) }
    var groupFilter by remember { mutableStateOf<String?>(null) }
    var categoryFilter by remember { mutableStateOf<String?>(null) }
    var search by remember { mutableStateOf("") }
    var sort by remember { mutableStateOf(DocumentSort.EXPIRY) }
    var viewMode by remember { mutableStateOf(initialViewPreference.view) }
    var folderGroupKey by remember { mutableStateOf(initialViewPreference.groupKey) }
    var folderCategoryKey by remember { mutableStateOf(initialViewPreference.categoryKey) }
    var preferenceChecked by remember { mutableStateOf(false) }
    var detail by remember { mutableStateOf<DocumentResponse?>(null) }
    var detailLoading by remember { mutableStateOf(false) }
    var detailError by remember { mutableStateOf<String?>(null) }
    var cycles by remember { mutableStateOf<List<PaperRenewalCycleRecord>>(emptyList()) }
    var historyRefresh by remember { mutableStateOf(0) }
    var renewalDraft by remember { mutableStateOf<PaperRenewalDraft?>(null) }
    var renewalError by remember { mutableStateOf<String?>(null) }
    var renewalCurrentAttachments by remember { mutableStateOf<List<PaperAttachment>>(emptyList()) }
    var renewalTotalAttachments by remember { mutableStateOf(0) }
    var editing by remember { mutableStateOf<DocumentDto?>(null) }
    var form by remember { mutableStateOf(PaperFormState()) }
    var detailAlertDaysDraft by remember { mutableStateOf<List<Int>?>(null) }
    var formError by remember { mutableStateOf<String?>(null) }
    var formAttempted by remember { mutableStateOf(false) }
    var busy by remember { mutableStateOf(false) }
    var showDeleteConfirm by remember { mutableStateOf(false) }
    var groupMenu by remember { mutableStateOf(false) }
    var categoryMenu by remember { mutableStateOf(false) }
    var listMenu by remember { mutableStateOf(false) }
    var showRestoreInfo by remember { mutableStateOf(false) }
    var showCategoryPicker by remember { mutableStateOf(false) }
    var formAttachments by remember { mutableStateOf<List<PaperPendingAttachment>>(emptyList()) }
    var formAttachmentError by remember { mutableStateOf<PaperAttachmentError?>(null) }
    var pendingKey by remember { mutableStateOf(0) }
    var scanTarget by remember { mutableStateOf(PaperScanTarget.FORM) }
    var cameraTarget by remember { mutableStateOf(PaperScanTarget.FORM) }
    var cameraSlots by remember { mutableStateOf<Int?>(null) }
    var pendingAdded by remember { mutableStateOf<List<PaperAttachment>?>(null) }
    var pendingAttachmentError by remember { mutableStateOf<PaperAttachmentError?>(null) }
    var importUri by remember { mutableStateOf<Uri?>(null) }
    var importBusy by remember { mutableStateOf(false) }
    var importError by remember { mutableStateOf<String?>(null) }
    var importLines by remember { mutableStateOf<List<String>>(emptyList()) }
    var attachmentSummaries by remember {
        mutableStateOf<Map<String, PaperDocumentAttachmentSummary>>(emptyMap())
    }
    var qrViewerDocument by remember { mutableStateOf<DocumentDto?>(null) }
    var qrViewerAttachments by remember { mutableStateOf<List<PaperAttachment>>(emptyList()) }
    var qrViewerInitialId by remember { mutableStateOf<String?>(null) }

    fun refreshAttachmentCounts() {
        val targetStore = store
        attachmentSummaries = if (targetStore == null) {
            emptyMap()
        } else {
            try {
                targetStore.attachmentSummaries()
            } catch (_: Exception) {
                emptyMap()
            }
        }
    }

    fun openQrViewer(document: DocumentDto, initialAttachmentId: String? = null) {
        val targetStore = store ?: return
        scope.launch {
            val listed = try {
                targetStore.listAttachments(document.id)
            } catch (_: Exception) {
                emptyList()
            }
            qrViewerAttachments = listed
            qrViewerInitialId = initialAttachmentId
                ?: listed.firstOrNull { it.qr }?.attachmentId
                ?: listed.firstOrNull()?.attachmentId
            qrViewerDocument = document
        }
    }

    fun closeQrViewer() {
        qrViewerDocument = null
        qrViewerAttachments = emptyList()
        qrViewerInitialId = null
    }

    fun appendPending(inputs: List<PaperAttachmentInput>) {
        if (inputs.isEmpty()) return
        try {
            formAttachments = paperAddPending(formAttachments, inputs, pendingKey)
            pendingKey += inputs.size
            formAttachmentError = null
        } catch (failure: PaperAttachmentException) {
            formAttachmentError = failure.error
        }
    }

    fun appendRenewalInputs(inputs: List<PaperAttachmentInput>) {
        if (inputs.isEmpty()) return
        val target = renewalDraft ?: return
        try {
            val added = paperAddPending(target.pickedFiles, inputs, target.nextKey)
            val issue = paperRenewalFilesIssue(
                filesSource = PaperRenewalFilesSource.NEW_FILES,
                newFileCount = added.size,
                totalExisting = renewalTotalAttachments,
                currentCycleCount = renewalCurrentAttachments.size,
                oldFilesAction = target.oldFilesAction,
            )
            if (issue != null) {
                renewalError = paperRenewalIssueLabel(issue, strings)
                return
            }
            renewalDraft = target.copy(
                pickedFiles = added,
                nextKey = target.nextKey + inputs.size,
                filesSource = PaperRenewalFilesSource.NEW_FILES,
            )
            renewalError = null
        } catch (failure: PaperAttachmentException) {
            renewalError = failure.error.userMessage(strings)
        }
    }

    val launchDocumentScanner = rememberPaperDocumentScanner(
        onScanned = { inputs ->
            when (scanTarget) {
                PaperScanTarget.FORM -> appendPending(inputs)
                PaperScanTarget.RENEWAL -> appendRenewalInputs(inputs)
                PaperScanTarget.DETAIL -> {
                    val targetStore = store
                    val currentDocument = detail?.document
                    if (targetStore != null && currentDocument != null) {
                        scope.launch {
                            try {
                                val added = targetStore.addAll(currentDocument.id, inputs)
                                pendingAdded = added
                                refreshAttachmentCounts()
                            } catch (cancelled: CancellationException) {
                                throw cancelled
                            } catch (failure: PaperAttachmentException) {
                                pendingAttachmentError = failure.error
                            } catch (_: Exception) {
                                pendingAttachmentError = PaperAttachmentError.WRITE_FAILED
                            }
                        }
                    }
                }
            }
        },
        onFallbackCamera = { slotsAvailable ->
            cameraTarget = scanTarget
            cameraSlots = slotsAvailable.coerceIn(1, PAPER_MAX_ATTACHMENTS_PER_DOCUMENT)
        },
        onError = { error ->
            when (scanTarget) {
                PaperScanTarget.FORM -> formAttachmentError = error
                PaperScanTarget.RENEWAL -> renewalError = error.userMessage(strings)
                PaperScanTarget.DETAIL -> pendingAttachmentError = error
            }
        },
    )

    fun selectPreference(
        view: PaperViewMode,
        groupKey: String? = null,
        categoryKey: String? = null,
    ) {
        val next = PaperViewPreference(
            view = view,
            groupKey = if (view == PaperViewMode.FOLDERS) groupKey else null,
            categoryKey = if (view == PaperViewMode.FOLDERS) categoryKey else null,
        )
        viewMode = next.view
        folderGroupKey = next.groupKey
        folderCategoryKey = next.categoryKey
        onViewPreferenceChange(next)
    }

    val importPicker = rememberLauncherForActivityResult(
        ActivityResultContracts.StartActivityForResult(),
    ) { result ->
        val uri = result.data?.data
        if (result.resultCode == Activity.RESULT_OK && uri != null) {
            scope.launch {
                importError = null
                importLines = emptyList()
                when (PaperExportFilePicker.classifyBackup(context, uri)) {
                    PaperBackupFileKind.BACKUP -> importUri = uri
                    PaperBackupFileKind.NOT_BACKUP -> importError = strings.paperExportErrorFormat
                    PaperBackupFileKind.UNREADABLE -> importError = strings.paperExportErrorIo
                }
            }
        }
    }

    fun importErrorMessage(cause: Throwable): String = when (cause) {
        is PaperAttachmentException -> cause.error.userMessage(strings)
        is PaperExportImportException -> cause.error.userMessage(strings)
        else -> strings.paperExportErrorIo
    }

    fun startImport(uri: Uri, passphrase: String) {
        val targetStore = store
        if (targetStore == null) {
            importUri = null
            importError = strings.paperAttachmentSaveFailed
            return
        }
        importUri = null
        scope.launch {
            importBusy = true
            importError = null
            importLines = emptyList()
            try {
                // Match against the list the server shows right now; a stale
                // list would wrongly skip a document created on another client.
                val visible = try {
                    val fresh = loadAllPaperDocuments(api, locale)
                    documents = fresh
                    fresh.map { it.id }.toSet()
                } catch (cancelled: CancellationException) {
                    throw cancelled
                } catch (_: Throwable) {
                    documents.map { it.id }.toSet()
                }
                val summary = PaperExportImport(targetStore).import(
                    passphrase = passphrase,
                    openInput = { context.contentResolver.openInputStream(uri) },
                    visibleDocumentIds = visible,
                )
                importLines = paperImportSummaryLines(summary, strings)
                refreshAttachmentCounts()
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (cause: Throwable) {
                importError = importErrorMessage(cause)
            } finally {
                importBusy = false
            }
        }
    }

    fun upsertDocument(document: DocumentDto) {
        documents = if (documents.any { it.id == document.id }) {
            documents.map { if (it.id == document.id) document else it }
        } else {
            documents + document
        }
    }

    suspend fun loadEverything(pruneOrphans: Boolean) {
        loading = documents.isEmpty()
        try {
            val catalogue = api.paperCategories(locale)
            val docs = loadAllPaperDocuments(api, locale)
            categories = catalogue.categories
            groups = catalogue.groups
            documents = docs
            listError = null
            refreshAttachmentCounts()
            val targetStore = store
            if (pruneOrphans && targetStore != null && targetStore.attachmentsAvailable()) {
                val visible = docs.map { it.id }.toSet()
                try {
                    targetStore.pruneOrphans(visible)
                } catch (_: Exception) {
                    // A cancelled unlock leaves the local files for the next sync.
                }
            }
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (cause: Throwable) {
            listError = paperErrorLabel(cause, strings)
        } finally {
            loading = false
        }
    }

    suspend fun reloadDocuments() {
        try {
            documents = loadAllPaperDocuments(api, locale)
            refreshAttachmentCounts()
        } catch (_: Exception) {
            // Keep the last list on a transient failure.
        }
    }

    suspend fun refreshDetail(documentId: String) {
        try {
            val response = api.paper(documentId)
            detail = response
            upsertDocument(response.document)
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (cause: Throwable) {
            detailError = paperErrorLabel(cause, strings)
        }
    }

    fun openDetail(id: String) {
        pane = PaperPane.DETAIL
        refreshAttachmentCounts()
        detail = null
        detailAlertDaysDraft = null
        cycles = emptyList()
        detailError = null
        renewalDraft = null
        renewalError = null
        historyRefresh++
        detailLoading = true
        val targetStore = store
        if (targetStore != null) {
            cycles = runCatching { targetStore.listCycles(id) }.getOrDefault(emptyList())
        }
        scope.launch {
            try {
                val response = api.paper(id)
                detail = response
                upsertDocument(response.document)
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (cause: Throwable) {
                if (cause is ApiException && cause.code == "not_found") {
                    if (targetStore != null) {
                        try {
                            targetStore.deleteForMissingDocument(id)
                        } catch (_: Exception) {
                            // Best-effort local cleanup after the server 404.
                        }
                    }
                }
                detailError = paperErrorLabel(cause, strings)
            } finally {
                detailLoading = false
            }
        }
    }

    fun openCreate() {
        editing = null
        form = PaperFormState()
        formError = null
        formAttempted = false
        formAttachments = emptyList()
        formAttachmentError = null
        pendingKey = 0
        showCategoryPicker = false
        renewalDraft = null
        renewalError = null
        pane = PaperPane.FORM
    }

    LaunchedEffect(startAction) {
        if (startAction == "new_document") {
            openCreate()
            onStartConsumed()
        }
    }

    LaunchedEffect(initialDocumentId) {
        val id = initialDocumentId ?: return@LaunchedEffect
        try {
            openDetail(id)
        } finally {
            onInitialDocumentConsumed()
        }
    }

    fun openEdit(document: DocumentDto) {
        editing = document
        form = paperFormFromDocument(document)
        formError = null
        formAttempted = false
        formAttachments = emptyList()
        formAttachmentError = null
        pendingKey = 0
        showCategoryPicker = false
        renewalDraft = null
        renewalError = null
        pane = PaperPane.FORM
    }

    fun loadLocalCycles(documentId: String) {
        val targetStore = store ?: return
        cycles = runCatching { targetStore.listCycles(documentId) }.getOrDefault(cycles)
    }

    fun submitForm() {
        formAttempted = true
        if (paperFormIssue(form) != null) return
        val original = editing
        val pending = formAttachments
        scope.launch {
            busy = true
            formError = null
            try {
                val response = if (original == null) {
                    api.paperCreate(paperCreateBody(form, eventsAvailable))
                } else {
                    api.paperUpdate(
                        original.id,
                        paperUpdateBody(original, form, eventsAvailable),
                    )
                }
                // A successful create or edit always lands on the saved
                // document's detail with fresh state: clear stale errors and
                // pending flags from any previous document, load its local
                // renewal history, and reload the list below.
                detail = response
                upsertDocument(response.document)
                detailError = null
                detailLoading = false
                renewalDraft = null
                renewalError = null
                pendingAdded = null
                pendingAttachmentError = null
                if (original == null) {
                    cycles = emptyList()
                } else {
                    loadLocalCycles(response.document.id)
                }
                historyRefresh++
                editing = null
                formAttachments = emptyList()
                formAttachmentError = null
                formError = null
                pendingKey = 0
                pane = PaperPane.DETAIL
                if (pending.isNotEmpty()) {
                    val targetStore = store
                    if (targetStore == null) {
                        pendingAttachmentError = PaperAttachmentError.SCREEN_LOCK_REQUIRED
                    } else {
                        try {
                            val added = targetStore.addAll(
                                response.document.id,
                                pending.map { it.input },
                            )
                            pendingAdded = added
                        } catch (cancelled: CancellationException) {
                            throw cancelled
                        } catch (failure: PaperAttachmentException) {
                            pendingAttachmentError = failure.error
                        } catch (_: Exception) {
                            pendingAttachmentError = PaperAttachmentError.WRITE_FAILED
                        }
                    }
                }
                refreshAttachmentCounts()
                reloadDocuments()
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (cause: Throwable) {
                // The save failed: stay on the form with the entered values
                // and files so the user can fix and retry.
                formError = paperErrorLabel(cause, strings)
            } finally {
                busy = false
            }
        }
    }

    fun openRenewal() {
        val current = detail?.document ?: return
        val targetStore = store
        scope.launch {
            val listed = if (targetStore != null) {
                runCatching { targetStore.listAttachments(current.id) }.getOrDefault(emptyList())
            } else {
                emptyList()
            }
            val currentFiles = listed.filter { it.cycleId == null }
            renewalCurrentAttachments = currentFiles
            renewalTotalAttachments = listed.size
            renewalError = null
            renewalDraft = PaperRenewalDraft(
                step = 1,
                expiry = paperRenewalDefaultExpiry(current.expiresOn, LocalDate.now().toString()),
                numberMode = PaperRenewalNumberMode.KEEP,
                newNumber = "",
                filesSource = PaperRenewalFilesSource.USE_CURRENT,
            )
        }
    }

    fun closeRenewal() {
        renewalDraft = null
        renewalError = null
    }

    fun cancelRenewal() {
        val current = detail?.document ?: return
        scope.launch {
            busy = true
            detailError = null
            try {
                val result = api.paperRenewal(current.id, "cancel")
                if (result.cycle.id.isNotBlank()) {
                    val record = paperRenewalCycleRecord(result.cycle)
                    cycles = paperUpsertCycle(cycles, record)
                    val targetStore = store
                    if (targetStore != null) {
                        runCatching { targetStore.saveRenewalCycle(current.id, record) }
                    }
                }
                refreshDetail(current.id)
                reloadDocuments()
                historyRefresh++
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (cause: Throwable) {
                detailError = paperErrorLabel(cause, strings)
            } finally {
                busy = false
            }
        }
    }

    fun confirmRenewal() {
        val draft = renewalDraft ?: return
        val current = detail?.document ?: return
        val expiryIssue = paperRenewalExpiryIssue(draft.expiry, current.expiresOn)
        if (expiryIssue != null) {
            renewalError = paperRenewalIssueLabel(expiryIssue, strings)
            return
        }
        val numberIssue = paperRenewalNumberIssue(draft.numberMode, draft.newNumber)
        if (numberIssue != null) {
            renewalError = paperRenewalIssueLabel(numberIssue, strings)
            return
        }
        val filesIssue = paperRenewalFilesIssue(
            filesSource = draft.filesSource,
            newFileCount = draft.pickedFiles.size,
            totalExisting = renewalTotalAttachments,
            currentCycleCount = renewalCurrentAttachments.size,
            oldFilesAction = draft.oldFilesAction,
        )
        if (filesIssue != null) {
            renewalError = paperRenewalIssueLabel(filesIssue, strings)
            return
        }
        val targetStore = store
        val touchesLocalFiles = renewalCurrentAttachments.isNotEmpty() || draft.pickedFiles.isNotEmpty()
        if (targetStore != null && touchesLocalFiles && !targetStore.attachmentsAvailable()) {
            renewalError = strings.paperAttachmentScreenLockRequired
            return
        }
        val finishNumber = paperRenewalFinishNumber(draft.numberMode, draft.newNumber)
        scope.launch {
            busy = true
            renewalError = null
            detailError = null
            var openCycle: DocumentRenewalCycleDto? = null
            try {
                if (current.state != "in_progress") {
                    val started = api.paperRenewal(current.id, "start")
                    openCycle = started.cycle
                }
                val finished = try {
                    api.paperRenewal(
                        documentId = current.id,
                        action = "finish",
                        expiresOn = draft.expiry.trim(),
                        number = finishNumber,
                    )
                } catch (failure: Throwable) {
                    val pending = openCycle
                    if (pending != null && pending.id.isNotBlank()) {
                        val record = paperRenewalCycleRecord(pending)
                        cycles = paperUpsertCycle(cycles, record)
                        targetStore?.let { runCatching { it.saveRenewalCycle(current.id, record) } }
                    }
                    refreshDetail(current.id)
                    throw failure
                }
                val cycleRecord = paperRenewalCycleRecord(finished.cycle)
                val applyLocal = targetStore != null &&
                    (touchesLocalFiles || targetStore.attachmentsAvailable())
                if (targetStore != null && applyLocal) {
                    val inputs = if (draft.filesSource == PaperRenewalFilesSource.NEW_FILES) {
                        draft.pickedFiles.map { it.input }
                    } else {
                        emptyList()
                    }
                    val plan = PaperRenewalPlan(
                        documentId = current.id,
                        cycle = cycleRecord,
                        closedCycleId = finished.cycle.id,
                        filesSource = draft.filesSource,
                        oldFilesAction = draft.oldFilesAction,
                        newInputs = inputs,
                    )
                    val storeError = try {
                        targetStore.applyRenewal(plan)
                        null
                    } catch (failure: PaperAttachmentException) {
                        failure.error
                    } catch (_: Exception) {
                        PaperAttachmentError.WRITE_FAILED
                    }
                    if (storeError != null) {
                        // The renewal is already saved on the server: keep the
                        // cycle so the history is still consistent, close the
                        // sheet and surface the local failure instead of
                        // retrying a finish the server would reject.
                        cycles = paperUpsertCycle(cycles, cycleRecord)
                        runCatching { targetStore.saveRenewalCycle(current.id, cycleRecord) }
                        closeRenewal()
                        refreshAttachmentCounts()
                        refreshDetail(current.id)
                        historyRefresh++
                        detailError = storeError.userMessage(strings)
                        reloadDocuments()
                        return@launch
                    }
                }
                cycles = paperUpsertCycle(cycles, cycleRecord)
                if (targetStore != null && applyLocal) loadLocalCycles(current.id)
                closeRenewal()
                refreshAttachmentCounts()
                refreshDetail(current.id)
                historyRefresh++
                reloadDocuments()
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (cause: Throwable) {
                renewalError = paperErrorLabel(cause, strings)
            } finally {
                busy = false
            }
        }
    }

    fun setAlerts(enabled: Boolean) {
        val current = detail?.document ?: return
        if (enabled) requestNotificationPermissionIfNeeded()
        scope.launch {
            busy = true
            detailError = null
            try {
                val response = if (enabled) {
                    api.paperEnableAlerts(current.id)
                } else {
                    api.paperDisableAlerts(current.id)
                }
                detail = response
                upsertDocument(response.document)
                if (!enabled) detailAlertDaysDraft = null
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (cause: Throwable) {
                detailError = paperErrorLabel(cause, strings)
            } finally {
                busy = false
            }
        }
    }

    fun saveAlertDays(days: List<Int>) {
        val current = detail?.document ?: return
        val normalized = paperNormalizeAlertDays(days)
        if (normalized == paperNormalizeAlertDays(current.alertDays)) {
            detailAlertDaysDraft = null
            return
        }
        scope.launch {
            busy = true
            detailError = null
            try {
                val response = api.paperUpdate(
                    current.id,
                    DocumentUpdateBody(alertDays = normalized),
                )
                detail = response
                upsertDocument(response.document)
                detailAlertDaysDraft = null
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (cause: Throwable) {
                detailError = paperErrorLabel(cause, strings)
            } finally {
                busy = false
            }
        }
    }

    fun archiveDocument() {
        val current = detail?.document ?: return
        scope.launch {
            busy = true
            detailError = null
            try {
                api.paperArchive(current.id, !current.archived)
                refreshDetail(current.id)
                reloadDocuments()
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (cause: Throwable) {
                detailError = paperErrorLabel(cause, strings)
            } finally {
                busy = false
            }
        }
    }

    fun deleteDocument() {
        val current = detail?.document ?: return
        scope.launch {
            busy = true
            detailError = null
            try {
                api.paperDelete(current.id)
                val targetStore = store
                if (targetStore != null) {
                    try {
                        targetStore.deleteDocument(current.id)
                    } catch (_: Exception) {
                        // The next sync prunes local files that could not be removed now.
                    }
                    refreshAttachmentCounts()
                }
                detail = null
                cycles = emptyList()
                renewalDraft = null
                renewalError = null
                pane = PaperPane.LIST
                reloadDocuments()
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (cause: Throwable) {
                detailError = paperErrorLabel(cause, strings)
            } finally {
                busy = false
            }
        }
    }

    LaunchedEffect(api, locale) { loadEverything(pruneOrphans = true) }

    LaunchedEffect(categories, groups) {
        if (preferenceChecked || categories.isEmpty() || groups.isEmpty()) return@LaunchedEffect
        preferenceChecked = true
        val current = PaperViewPreference(viewMode, folderGroupKey, folderCategoryKey)
        val sanitized = sanitizePaperViewPreference(
            current,
            toCategoryOptions(categories),
            toGroupOptions(groups),
        )
        if (sanitized != current) {
            viewMode = sanitized.view
            folderGroupKey = sanitized.groupKey
            folderCategoryKey = sanitized.categoryKey
            onViewPreferenceChange(sanitized)
        }
    }

    BackHandler(enabled = cameraSlots != null) { cameraSlots = null }
    BackHandler(
        enabled = cameraSlots == null &&
            pane == PaperPane.LIST &&
            viewMode == PaperViewMode.FOLDERS &&
            (folderGroupKey != null || folderCategoryKey != null),
    ) {
        if (folderCategoryKey != null) {
            selectPreference(PaperViewMode.FOLDERS, folderGroupKey, null)
        } else {
            selectPreference(PaperViewMode.FOLDERS)
        }
    }
    BackHandler(enabled = cameraSlots == null && pane != PaperPane.LIST) {
        when (pane) {
            PaperPane.DETAIL -> {
                pane = PaperPane.LIST
                scope.launch { reloadDocuments() }
            }
            PaperPane.FORM -> {
                pane = if (editing != null && detail != null) PaperPane.DETAIL else PaperPane.LIST
                if (pane == PaperPane.LIST) scope.launch { reloadDocuments() }
            }
            else -> Unit
        }
    }

    val categoryOptions = remember(categories) { toCategoryOptions(categories) }
    val groupOptions = remember(groups) { toGroupOptions(groups) }

    Box(Modifier.fillMaxSize()) {
    when (pane) {
        PaperPane.LIST -> {
            val today = remember { LocalDate.now().toString() }
            val filtered = remember(
                documents,
                groupFilter,
                categoryFilter,
                search,
                sort,
                categoryOptions,
                groupOptions,
                today,
            ) {
                filterPapers(
                    documents,
                    DocumentListQuery(
                        q = search.trim().ifEmpty { null },
                        categoryKey = categoryFilter,
                        groupKey = groupFilter,
                        sort = sort,
                    ),
                    categoryOptions,
                    groupOptions,
                    today,
                )
            }
            val dueSoon = remember(documents, categoryOptions) {
                dueSoonPapers(documents, categories = categoryOptions)
            }
            val folders = remember(documents, categoryOptions, groupOptions, sort, today) {
                paperFolders(
                    documents,
                    categoryOptions,
                    groupOptions,
                    DocumentListQuery(sort = sort),
                    today,
                )
            }
            val folderGroup = folders.firstOrNull { it.key == folderGroupKey }
            val folderCategory = folderGroup?.categories?.firstOrNull { it.key == folderCategoryKey }
            val folderRows = remember(
                documents,
                folderCategoryKey,
                sort,
                categoryOptions,
                groupOptions,
                today,
            ) {
                if (folderCategoryKey == null) {
                    emptyList()
                } else {
                    filterPapers(
                        documents,
                        DocumentListQuery(categoryKey = folderCategoryKey, sort = sort),
                        categoryOptions,
                        groupOptions,
                        today,
                    )
                }
            }
            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .testTag("papers-list")
                    .verticalScroll(rememberScrollState())
                    .padding(20.dp)
                    .padding(bottom = 24.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    IconButton(onClick = onBack) {
                        Icon(
                            Icons.AutoMirrored.Filled.ArrowBack,
                            contentDescription = strings.back,
                            tint = palette.foreground,
                        )
                    }
                    ModuleLogo(moduleIconUrl, moduleIconHeaders, 28.dp, moduleName)
                    Spacer(Modifier.width(8.dp))
                    Column(Modifier.weight(1f)) {
                        Text(
                            moduleName,
                            fontSize = 20.sp,
                            fontWeight = FontWeight.Bold,
                            color = palette.foreground,
                        )
                        Text(
                            strings.paperFilesNotice,
                            fontSize = 11.sp,
                            color = palette.mutedForeground,
                        )
                    }
                    Box {
                        IconButton(
                            onClick = { listMenu = true },
                            enabled = !importBusy,
                        ) {
                            Icon(
                                Icons.Filled.MoreVert,
                                contentDescription = strings.paperMoreActions,
                                tint = palette.foreground,
                            )
                        }
                        DropdownMenu(
                            expanded = listMenu,
                            onDismissRequest = { listMenu = false },
                        ) {
                            DropdownMenuItem(
                                text = { Text(strings.paperImportFiles) },
                                enabled = !importBusy,
                                onClick = {
                                    listMenu = false
                                    showRestoreInfo = true
                                },
                            )
                        }
                    }
                }
                Button(
                    onClick = { openCreate() },
                    shape = RoundedCornerShape(14.dp),
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(min = 52.dp),
                ) {
                    Icon(
                        Icons.Filled.Add,
                        contentDescription = null,
                        modifier = Modifier.size(20.dp),
                    )
                    Spacer(Modifier.width(8.dp))
                    Text(strings.paperNewDocument, fontWeight = FontWeight.SemiBold)
                }
                listError?.let { message ->
                    Text(
                        message,
                        color = MaterialTheme.colorScheme.error,
                        fontSize = 12.sp,
                    )
                }
                if (importBusy) {
                    Text(
                        strings.paperImportInProgress,
                        fontSize = 12.sp,
                        color = palette.mutedForeground,
                    )
                }
                importError?.let { message ->
                    Text(
                        message,
                        color = MaterialTheme.colorScheme.error,
                        fontSize = 12.sp,
                    )
                }
                if (importLines.isNotEmpty()) {
                    Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                        importLines.forEach { line ->
                            Text(
                                line,
                                fontSize = 12.sp,
                                color = palette.foreground,
                            )
                        }
                    }
                }
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .selectableGroup()
                        .background(palette.surface, RoundedCornerShape(14.dp))
                        .border(1.dp, palette.border, RoundedCornerShape(14.dp))
                        .padding(4.dp),
                    horizontalArrangement = Arrangement.spacedBy(4.dp),
                ) {
                    PaperViewTab(
                        label = strings.paperViewAll,
                        selected = viewMode == PaperViewMode.ALL,
                        onClick = { selectPreference(PaperViewMode.ALL) },
                    )
                    PaperViewTab(
                        label = strings.paperViewByCategory,
                        selected = viewMode == PaperViewMode.FOLDERS,
                        onClick = { selectPreference(PaperViewMode.FOLDERS) },
                    )
                }
                if (viewMode == PaperViewMode.FOLDERS) {
                    Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                        if (folderGroup == null) {
                            Text(
                                strings.paperViewByCategory,
                                fontSize = 15.sp,
                                fontWeight = FontWeight.Bold,
                                color = palette.foreground,
                            )
                        } else {
                            PaperBreadcrumbButton(
                                label = strings.paperViewByCategory,
                                onClick = { selectPreference(PaperViewMode.FOLDERS) },
                            )
                            if (folderCategory != null) {
                                PaperBreadcrumbButton(
                                    label = folderGroup.label,
                                    onClick = {
                                        selectPreference(PaperViewMode.FOLDERS, folderGroup.key)
                                    },
                                )
                                Text(
                                    folderCategory.label,
                                    fontSize = 15.sp,
                                    fontWeight = FontWeight.Bold,
                                    color = palette.foreground,
                                )
                            } else {
                                Text(
                                    folderGroup.label,
                                    fontSize = 15.sp,
                                    fontWeight = FontWeight.Bold,
                                    color = palette.foreground,
                                )
                            }
                        }
                    }
                    if (loading && documents.isEmpty()) {
                        LoadingState(loading = true, empty = "")
                    } else if (folderGroup == null) {
                        if (folders.isEmpty()) {
                            Text(
                                strings.paperFolderEmpty,
                                fontSize = 13.sp,
                                color = palette.mutedForeground,
                            )
                        } else {
                            folders.forEach { group ->
                                PaperFolderCard(
                                    label = group.label,
                                    color = group.color,
                                    icon = group.icon,
                                    count = group.count,
                                    group = true,
                                    onClick = {
                                        selectPreference(PaperViewMode.FOLDERS, group.key)
                                    },
                                )
                            }
                        }
                    } else if (folderCategory == null) {
                        folderGroup.categories.forEach { category ->
                            PaperFolderCard(
                                label = category.label,
                                color = category.color,
                                icon = category.icon,
                                count = category.count,
                                group = false,
                                onClick = {
                                    selectPreference(
                                        PaperViewMode.FOLDERS,
                                        folderGroup.key,
                                        category.key,
                                    )
                                },
                            )
                        }
                    } else if (folderRows.isEmpty()) {
                        Text(
                            strings.paperFolderEmpty,
                            fontSize = 13.sp,
                            color = palette.mutedForeground,
                        )
                    } else {
                        folderRows.forEach { document ->
                            PaperDocumentRow(
                                document = document,
                                categoryOptions = categoryOptions,
                                groupOptions = groupOptions,
                                eventsAvailable = eventsAvailable,
                                attachmentSummary = attachmentSummaries[document.id],
                                onClick = { openDetail(document.id) },
                                onOpenQr = { openQrViewer(document) },
                            )
                        }
                    }
                } else {
                    OutlinedTextField(
                        value = search,
                        onValueChange = { search = it },
                        label = { Text(strings.documentSearch) },
                        singleLine = true,
                        trailingIcon = {
                            if (search.isNotEmpty()) {
                                IconButton(
                                    onClick = { search = "" },
                                    modifier = Modifier.testTag("papers-search-clear"),
                                ) {
                                    Icon(
                                        Icons.Filled.Close,
                                        contentDescription = strings.close,
                                        tint = palette.mutedForeground,
                                    )
                                }
                            }
                        },
                        keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
                        modifier = Modifier
                            .fillMaxWidth()
                            .testTag("papers-search"),
                    )
                    DocumentDueSoonBlock(
                        items = dueSoon,
                        onOpen = { id -> openDetail(id) },
                        modifier = Modifier
                            .fillMaxWidth()
                            .background(palette.surface, RoundedCornerShape(16.dp))
                            .border(1.dp, palette.border, RoundedCornerShape(16.dp))
                            .padding(14.dp),
                    )
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Text(
                            strings.documentSortBy,
                            fontSize = 11.sp,
                            fontWeight = FontWeight.SemiBold,
                            color = palette.mutedForeground,
                        )
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            TodoPill(
                                label = strings.documentSortExpiry,
                                selected = sort == DocumentSort.EXPIRY,
                                onClick = { sort = DocumentSort.EXPIRY },
                            )
                            TodoPill(
                                label = strings.documentSortCategory,
                                selected = sort == DocumentSort.CATEGORY,
                                onClick = { sort = DocumentSort.CATEGORY },
                            )
                        }
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            Box {
                                OutlinedButton(
                                    onClick = { groupMenu = true },
                                    shape = RoundedCornerShape(12.dp),
                                ) {
                                    val selectedGroup = groups.firstOrNull { it.key == groupFilter }
                                    if (selectedGroup == null) {
                                        Text(strings.documentAllGroups)
                                    } else {
                                        PaperCategoryChip(
                                            label = selectedGroup.label,
                                            color = selectedGroup.color,
                                            icon = selectedGroup.icon,
                                            group = true,
                                        )
                                    }
                                }
                                DropdownMenu(
                                    expanded = groupMenu,
                                    onDismissRequest = { groupMenu = false },
                                ) {
                                    DropdownMenuItem(
                                        text = { Text(strings.documentAllGroups) },
                                        onClick = {
                                            groupFilter = null
                                            categoryFilter = null
                                            groupMenu = false
                                        },
                                    )
                                    groups.sortedBy { it.sortOrder }.forEach { group ->
                                        DropdownMenuItem(
                                            text = {
                                                PaperCategoryChip(
                                                    label = group.label,
                                                    color = group.color,
                                                    icon = group.icon,
                                                    group = true,
                                                )
                                            },
                                            onClick = {
                                                groupFilter = group.key
                                                categoryFilter = null
                                                groupMenu = false
                                            },
                                        )
                                    }
                                }
                            }
                            Box {
                                OutlinedButton(
                                    onClick = { categoryMenu = true },
                                    shape = RoundedCornerShape(12.dp),
                                ) {
                                    val selectedCategory =
                                        categories.firstOrNull { it.key == categoryFilter }
                                    if (selectedCategory == null) {
                                        Text(strings.documentAllCategories)
                                    } else {
                                        PaperCategoryChip(
                                            label = selectedCategory.label,
                                            color = selectedCategory.color,
                                            icon = selectedCategory.icon,
                                        )
                                    }
                                }
                                DropdownMenu(
                                    expanded = categoryMenu,
                                    onDismissRequest = { categoryMenu = false },
                                ) {
                                    DropdownMenuItem(
                                        text = { Text(strings.documentAllCategories) },
                                        onClick = {
                                            categoryFilter = null
                                            categoryMenu = false
                                        },
                                    )
                                    categories
                                        .filter { groupFilter == null || it.groupKey == groupFilter }
                                        .sortedBy { it.sortOrder }
                                        .forEach { category ->
                                            DropdownMenuItem(
                                                text = {
                                                    PaperCategoryChip(
                                                        label = category.label,
                                                        color = category.color,
                                                        icon = category.icon,
                                                    )
                                                },
                                                onClick = {
                                                    categoryFilter = category.key
                                                    categoryMenu = false
                                                },
                                            )
                                        }
                                }
                            }
                        }
                    }
                    if (loading && documents.isEmpty()) {
                        LoadingState(loading = true, empty = "")
                    } else if (filtered.isEmpty()) {
                        Text(
                            strings.paperListEmpty,
                            fontSize = 13.sp,
                            color = palette.mutedForeground,
                        )
                    } else {
                        filtered.forEach { document ->
                            PaperDocumentRow(
                                document = document,
                                categoryOptions = categoryOptions,
                                groupOptions = groupOptions,
                                eventsAvailable = eventsAvailable,
                                attachmentSummary = attachmentSummaries[document.id],
                                onClick = { openDetail(document.id) },
                                onOpenQr = { openQrViewer(document) },
                            )
                        }
                    }
                }
            }
        }

        PaperPane.DETAIL -> {
            val current = detail?.document
            val detailScroll = rememberScrollState()
            val attachmentBringIntoView = remember { BringIntoViewRequester() }
            LaunchedEffect(pendingAdded) {
                if (pendingAdded != null) attachmentBringIntoView.bringIntoView()
            }
            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .testTag("papers-detail")
                    .verticalScroll(detailScroll)
                    .padding(20.dp)
                    .padding(bottom = 24.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    IconButton(
                        onClick = {
                            pane = PaperPane.LIST
                            scope.launch { reloadDocuments() }
                        },
                    ) {
                        Icon(
                            Icons.AutoMirrored.Filled.ArrowBack,
                            contentDescription = strings.back,
                            tint = palette.foreground,
                        )
                    }
                    ModuleLogo(moduleIconUrl, moduleIconHeaders, 28.dp, moduleName)
                    Spacer(Modifier.width(8.dp))
                    Column(Modifier.weight(1f)) {
                        Text(
                            current?.categoryLabel ?: moduleName,
                            fontSize = 19.sp,
                            fontWeight = FontWeight.Bold,
                            color = palette.foreground,
                            maxLines = 2,
                            overflow = TextOverflow.Ellipsis,
                        )
                        current?.let {
                            Text(
                                it.groupLabel,
                                fontSize = 12.sp,
                                color = palette.mutedForeground,
                            )
                        }
                    }
                    current?.let { document ->
                        TextButton(
                            onClick = { openEdit(document) },
                            enabled = !busy,
                        ) { Text(strings.edit) }
                    }
                }
                detailError?.let { message ->
                    Text(
                        message,
                        color = MaterialTheme.colorScheme.error,
                        fontSize = 13.sp,
                    )
                }
                if (detailLoading && detail == null) {
                    LoadingState(loading = true, empty = "")
                } else if (current != null) {
                    val response = detail!!
                    val projection = paperExpiryProjection(current)
                    val categoryStyle = paperCategoryStyle(
                        current.categoryKey,
                        current.categoryColor,
                        current.categoryIcon,
                        categoryOptions,
                    )
                    val groupStyle = paperGroupStyle(
                        current.groupKey,
                        current.groupColor,
                        current.groupIcon,
                        groupOptions,
                    )
                    val summary = attachmentSummaries[current.id]
                    DocumentDetailFacts(
                        categoryLabel = current.categoryLabel,
                        groupLabel = current.groupLabel,
                        projection = projection,
                        title = current.title,
                        subject = current.subject,
                        eventLinkAvailable = eventsAvailable && response.eventLink != null,
                        archived = current.archived,
                        categoryColor = categoryStyle.color,
                        categoryIcon = categoryStyle.icon,
                        groupColor = groupStyle.color,
                        groupIcon = groupStyle.icon,
                        attachmentsCount = summary?.count ?: 0,
                        alertsSwitch = {
                            val linkStatus = response.eventLink?.status
                            Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                Row(
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                                ) {
                                    Text(
                                        strings.paperAlerts,
                                        fontSize = 14.sp,
                                        fontWeight = FontWeight.SemiBold,
                                        color = palette.foreground,
                                        modifier = Modifier.weight(1f),
                                    )
                                    Switch(
                                        checked = current.alertsEnabled,
                                        onCheckedChange = { setAlerts(it) },
                                        enabled = !busy,
                                    )
                                }
                                paperLinkStatusLabel(linkStatus, strings)?.let { status ->
                                    Text(
                                        status,
                                        fontSize = 11.sp,
                                        color = palette.mutedForeground,
                                    )
                                }
                                Text(
                                    strings.paperCreateEventHelp,
                                    fontSize = 11.sp,
                                    color = palette.mutedForeground,
                                    modifier = Modifier.testTag("paper-alerts-help"),
                                )
                                if (current.alertsEnabled) {
                                    val effectiveDays = detailAlertDaysDraft
                                        ?: paperNormalizeAlertDays(current.alertDays)
                                    PaperAlertDaysField(
                                        days = effectiveDays,
                                        onChange = { next ->
                                            detailAlertDaysDraft = next
                                        },
                                        testTag = "paper-detail-alert-days",
                                    )
                                    if (
                                        detailAlertDaysDraft != null &&
                                        effectiveDays != paperNormalizeAlertDays(current.alertDays)
                                    ) {
                                        Button(
                                            onClick = { saveAlertDays(effectiveDays) },
                                            enabled = !busy,
                                            shape = RoundedCornerShape(14.dp),
                                            modifier = Modifier.testTag("paper-detail-alert-days-save"),
                                        ) {
                                            Text(strings.save)
                                        }
                                    }
                                }
                                if (current.alertsEnabled && !notificationsGranted) {
                                    Text(
                                        strings.notificationsPermissionBlocked,
                                        fontSize = 11.sp,
                                        color = palette.warning,
                                        modifier = Modifier.testTag("paper-alerts-notifications-blocked"),
                                    )
                                    TextButton(
                                        onClick = { openNotificationSettings(context) },
                                    ) { Text(strings.notificationsOpenSettings) }
                                }
                                if (linkStatus == "dismissed") {
                                    TextButton(
                                        onClick = { setAlerts(true) },
                                        enabled = !busy,
                                    ) { Text(strings.paperRegenerate) }
                                }
                            }
                        },
                    )
                    PaperFactRow(strings.paperState, paperStateLabel(current.state, strings))
                    current.issuer?.takeIf { it.isNotBlank() }?.let { issuer ->
                        PaperFactRow(strings.paperIssuer, issuer)
                    }
                    current.issuedOn?.let { issued ->
                        PaperFactRow(strings.paperIssuedOn, paperDateFormat(issued, locale))
                    }
                    current.expiresOn?.let { expires ->
                        PaperFactRow(strings.paperExpiresOn, paperDateFormat(expires, locale))
                    }
                    if (current.archived) {
                        Text(
                            strings.paperArchived,
                            fontSize = 12.sp,
                            fontWeight = FontWeight.SemiBold,
                            color = palette.mutedForeground,
                        )
                    }
                    PaperAttachmentSection(
                        documentId = current.id,
                        store = store,
                        document = current,
                        locale = locale,
                        categoryColor = categoryStyle.color,
                        categoryIcon = categoryStyle.icon,
                        onTakePhoto = { slotsAvailable ->
                            if (store != null) {
                                scanTarget = PaperScanTarget.DETAIL
                                launchDocumentScanner(slotsAvailable)
                            }
                        },
                        modifier = Modifier.bringIntoViewRequester(attachmentBringIntoView),
                        pendingAdded = pendingAdded,
                        onPendingAddedConsumed = { pendingAdded = null },
                        pendingError = pendingAttachmentError,
                        onPendingErrorConsumed = { pendingAttachmentError = null },
                        onEditDocument = { openEdit(current) },
                        refreshKey = historyRefresh,
                        onAttachmentsChanged = {
                            refreshAttachmentCounts()
                            historyRefresh++
                        },
                    )
                    DocumentNumberReveal(
                        documentId = current.id,
                        numberLast4 = current.numberLast4,
                        label = strings.documentNumber,
                        revealLabel = strings.revealNumber,
                        hideLabel = strings.hideNumber,
                        failedLabel = strings.documentNumberRevealFailed,
                        emptyLabel = strings.documentNumberEmpty,
                        reveal = { id -> api.documentNumber(id) },
                    )
                    if (!current.archived && current.expiresOn != null) {
                        Row(
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Button(
                                onClick = { openRenewal() },
                                enabled = !busy,
                                shape = RoundedCornerShape(14.dp),
                                modifier = Modifier.testTag("paper-renew-button"),
                            ) {
                                Text(strings.paperRenew, fontWeight = FontWeight.SemiBold)
                            }
                            if (current.state == "in_progress") {
                                TextButton(
                                    onClick = { cancelRenewal() },
                                    enabled = !busy,
                                ) { Text(strings.paperCancelRenewal) }
                            }
                        }
                    }
                    PaperRenewalHistorySection(
                        document = current,
                        cycles = cycles,
                        store = store,
                        locale = locale,
                        refreshKey = historyRefresh,
                        onAttachmentsChanged = {
                            refreshAttachmentCounts()
                            historyRefresh++
                        },
                    )
                    Row(
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        OutlinedButton(
                            onClick = { archiveDocument() },
                            enabled = !busy,
                            shape = RoundedCornerShape(14.dp),
                        ) {
                            Text(
                                if (current.archived) strings.paperUnarchive else strings.paperArchive,
                            )
                        }
                        TextButton(
                            onClick = { showDeleteConfirm = true },
                            enabled = !busy,
                        ) {
                            Text(strings.paperDelete, color = MaterialTheme.colorScheme.error)
                        }
                    }
                }
            }
        }

        PaperPane.FORM -> {
            val issue = paperFormIssue(form)
            val original = editing
            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .testTag("papers-form")
                    .verticalScroll(rememberScrollState())
                    .padding(20.dp)
                    .padding(bottom = 24.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    IconButton(
                        onClick = {
                            pane = if (original != null && detail != null) {
                                PaperPane.DETAIL
                            } else {
                                PaperPane.LIST
                            }
                        },
                    ) {
                        Icon(
                            Icons.AutoMirrored.Filled.ArrowBack,
                            contentDescription = strings.back,
                            tint = palette.foreground,
                        )
                    }
                    Text(
                        if (original == null) strings.paperNewDocument else strings.paperEditDocument,
                        fontSize = 20.sp,
                        fontWeight = FontWeight.Bold,
                        color = palette.foreground,
                    )
                }
                formError?.let { message ->
                    Text(
                        message,
                        color = MaterialTheme.colorScheme.error,
                        fontSize = 13.sp,
                    )
                }
                Text(
                    strings.paperCategory,
                    fontSize = 12.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = palette.mutedForeground,
                )
                OutlinedButton(
                    onClick = { showCategoryPicker = true },
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(12.dp),
                ) {
                    val selectedCategory =
                        categories.firstOrNull { it.key == form.categoryKey }
                    if (selectedCategory == null) {
                        Text(
                            strings.paperSelectCategory,
                            modifier = Modifier.weight(1f),
                        )
                    } else {
                        PaperCategoryChip(
                            label = selectedCategory.label,
                            color = selectedCategory.color,
                            icon = selectedCategory.icon,
                            modifier = Modifier.weight(1f),
                        )
                    }
                    Icon(
                        Icons.Filled.ArrowDropDown,
                        contentDescription = null,
                        tint = palette.mutedForeground,
                    )
                }
                OutlinedTextField(
                    value = form.title,
                    onValueChange = { form = form.copy(title = it.take(PAPER_TITLE_MAX_LENGTH)) },
                    label = { Text(strings.paperTitle) },
                    supportingText = {
                        Text(strings.paperTitleHelp, fontSize = 11.sp, color = palette.mutedForeground)
                    },
                    singleLine = true,
                    keyboardOptions = SentencesKeyboardOptions,
                    modifier = Modifier.fillMaxWidth().testTag("paper-title"),
                )
                OutlinedTextField(
                    value = form.subject,
                    onValueChange = { form = form.copy(subject = it.take(PAPER_SUBJECT_MAX_LENGTH)) },
                    label = { Text(strings.paperSubject) },
                    supportingText = {
                        Text(strings.paperSubjectHelp, fontSize = 11.sp, color = palette.mutedForeground)
                    },
                    singleLine = true,
                    keyboardOptions = SentencesKeyboardOptions,
                    modifier = Modifier.fillMaxWidth().testTag("paper-subject"),
                )
                OutlinedTextField(
                    value = form.issuer,
                    onValueChange = { form = form.copy(issuer = it.take(PAPER_ISSUER_MAX_LENGTH)) },
                    label = { Text(strings.paperIssuer) },
                    supportingText = {
                        Text(strings.paperIssuerHelp, fontSize = 11.sp, color = palette.mutedForeground)
                    },
                    singleLine = true,
                    keyboardOptions = WordsKeyboardOptions,
                    modifier = Modifier.fillMaxWidth().testTag("paper-issuer"),
                )
                DocumentNumberField(
                    value = form.number,
                    onValueChange = { form = form.copy(number = it) },
                    label = strings.documentNumber,
                    hint = strings.documentNumberHint,
                )
                PaperDateField(
                    value = form.issuedOn,
                    label = strings.paperIssuedOn,
                    locale = locale,
                    onValueChange = { form = form.copy(issuedOn = it) },
                    testTag = "paper-issued-on",
                )
                PaperDateField(
                    value = form.expiresOn,
                    label = strings.paperExpiresOn,
                    locale = locale,
                    onValueChange = { value ->
                        form = form.copy(
                            expiresOn = value,
                            alertsEnabled = if (canOfferAlertsOnForm(value, eventsAvailable)) {
                                form.alertsEnabled
                            } else {
                                false
                            },
                        )
                    },
                    testTag = "paper-expires-on",
                )
                if (canOfferAlertsOnForm(form.expiresOn, eventsAvailable)) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        Column(Modifier.weight(1f)) {
                            Text(
                                strings.paperAlerts,
                                fontSize = 14.sp,
                                fontWeight = FontWeight.SemiBold,
                                color = palette.foreground,
                            )
                            Text(
                                strings.paperCreateEventHelp,
                                fontSize = 11.sp,
                                color = palette.mutedForeground,
                            )
                        }
                        Switch(
                            checked = form.alertsEnabled,
                            onCheckedChange = { checked ->
                                form = form.copy(alertsEnabled = checked)
                                if (checked) requestNotificationPermissionIfNeeded()
                            },
                        )
                    }
                    if (form.alertsEnabled) {
                        PaperAlertDaysField(
                            days = paperNormalizeAlertDays(form.alertDays),
                            onChange = { next -> form = form.copy(alertDays = next) },
                            testTag = "paper-form-alert-days",
                        )
                    }
                }
                PaperPendingAttachmentsSection(
                    pending = formAttachments,
                    store = store,
                    onAdd = { inputs -> appendPending(inputs) },
                    onRemove = { item ->
                        formAttachments = paperRemovePending(formAttachments, item.key)
                        formAttachmentError = null
                    },
                    onTakePhoto = { slotsAvailable ->
                        if (store != null) {
                            scanTarget = PaperScanTarget.FORM
                            launchDocumentScanner(slotsAvailable)
                        }
                    },
                    error = formAttachmentError,
                    onError = { formAttachmentError = it },
                )
                if (formAttempted || issue == PaperFormIssue.CATEGORY_REQUIRED) {
                    issue?.let { pending ->
                        Text(
                            paperFormIssueLabel(pending, strings),
                            color = MaterialTheme.colorScheme.error,
                            fontSize = 12.sp,
                        )
                    }
                }
                Row(
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Button(
                        onClick = { submitForm() },
                        enabled = issue == null && !busy,
                        shape = RoundedCornerShape(14.dp),
                    ) {
                        Text(
                            if (original == null) strings.paperCreateDocument else strings.paperSaveChanges,
                        )
                    }
                    TextButton(
                        onClick = {
                            pane = if (original != null && detail != null) {
                                PaperPane.DETAIL
                            } else {
                                PaperPane.LIST
                            }
                        },
                    ) { Text(strings.cancel) }
                }
            }
        }
    }

    val slots = cameraSlots
    val currentDetail = detail
    if (slots != null && (cameraTarget != PaperScanTarget.DETAIL || currentDetail != null)) {
        Box(
            Modifier
                .fillMaxSize()
                .clickable(
                    interactionSource = remember {
                        androidx.compose.foundation.interaction.MutableInteractionSource()
                    },
                    indication = null,
                    onClick = {},
                ),
        ) {
            PaperCameraCaptureScreen(
                remainingSlots = slots,
                onSavePhotos = { photos ->
                    val inputs = photos.map { photo ->
                        PaperAttachmentInput(
                            PaperAttachmentMimes.JPEG,
                            photo.jpeg,
                        )
                    }
                    when (cameraTarget) {
                        PaperScanTarget.FORM -> appendPending(inputs)
                        PaperScanTarget.RENEWAL -> appendRenewalInputs(inputs)
                        PaperScanTarget.DETAIL -> {
                            val targetStore = store
                                ?: throw com.rferic.zero27apps.papers.local.PaperAttachmentException(
                                    com.rferic.zero27apps.papers.local.PaperAttachmentError.SCREEN_LOCK_REQUIRED,
                                )
                            val document = currentDetail
                                ?: throw com.rferic.zero27apps.papers.local.PaperAttachmentException(
                                    com.rferic.zero27apps.papers.local.PaperAttachmentError.WRITE_FAILED,
                                )
                            val added = targetStore.addAll(document.document.id, inputs)
                            pendingAdded = added
                            refreshAttachmentCounts()
                        }
                    }
                },
                onClose = { cameraSlots = null },
            )
        }
    }

    importUri?.let { uri ->
        PaperPassphraseDialog(
            title = strings.paperImportPassphraseTitle,
            lead = strings.paperImportPassphraseLead,
            confirmLabel = strings.paperRestoreBackupConfirm,
            askConfirmation = false,
            onDismiss = { importUri = null },
            onConfirm = { passphrase -> startImport(uri, passphrase) },
        )
    }
    }

    if (showCategoryPicker) {
        PaperCategoryPickerSheet(
            categories = categoryOptions,
            groups = groupOptions,
            selectedKey = form.categoryKey,
            onSelect = { key ->
                form = form.copy(categoryKey = key)
                formError = null
                showCategoryPicker = false
            },
            onDismiss = { showCategoryPicker = false },
        )
    }

    if (showRestoreInfo) {
        AppAlertDialog(
            onDismissRequest = { showRestoreInfo = false },
            title = { Text(strings.paperImportFiles) },
            text = { Text(strings.paperRestoreBackupBody) },
            confirmButton = {
                TextButton(
                    onClick = {
                        showRestoreInfo = false
                        val targetStore = store
                        if (targetStore == null) {
                            importError = strings.paperAttachmentSaveFailed
                        } else if (!targetStore.attachmentsAvailable()) {
                            importError = strings.paperAttachmentScreenLockRequired
                        } else {
                            importError = null
                            importLines = emptyList()
                            try {
                                importPicker.launch(PaperExportFilePicker.openDocumentIntent())
                            } catch (_: Exception) {
                                importError = strings.paperExportErrorIo
                            }
                        }
                    },
                ) { Text(strings.paperRestoreBackupChoose) }
            },
            dismissButton = {
                TextButton(onClick = { showRestoreInfo = false }) { Text(strings.cancel) }
            },
        )
    }

    if (showDeleteConfirm && detail?.document != null) {
        AppAlertDialog(
            onDismissRequest = { showDeleteConfirm = false },
            title = { Text(strings.paperDeleteTitle) },
            text = { Text(strings.paperDeleteBody) },
            confirmButton = {
                TextButton(
                    enabled = !busy,
                    onClick = {
                        showDeleteConfirm = false
                        deleteDocument()
                    },
                ) { Text(strings.paperDelete, color = MaterialTheme.colorScheme.error) }
            },
            dismissButton = {
                TextButton(onClick = { showDeleteConfirm = false }) { Text(strings.cancel) }
            },
        )
    }

    qrViewerDocument?.let { viewerDoc ->
        val viewerStore = store
        if (viewerStore != null) {
            val viewerCategoryStyle = paperCategoryStyle(
                viewerDoc.categoryKey,
                viewerDoc.categoryColor,
                viewerDoc.categoryIcon,
                categoryOptions,
            )
            PaperQrViewerDialog(
                document = viewerDoc,
                store = viewerStore,
                attachments = qrViewerAttachments,
                initialAttachmentId = qrViewerInitialId,
                categoryColor = viewerCategoryStyle.color,
                categoryIcon = viewerCategoryStyle.icon,
                onDismiss = { closeQrViewer() },
                onEdit = {
                    closeQrViewer()
                    detail = null
                    cycles = emptyList()
                    renewalDraft = null
                    openEdit(viewerDoc)
                },
                onOpenDocument = {
                    closeQrViewer()
                    openDetail(viewerDoc.id)
                },
            )
        }
    }

    val activeRenewal = renewalDraft
    val renewalDocument = detail?.document
    if (activeRenewal != null && renewalDocument != null) {
        PaperRenewalSheet(
            document = renewalDocument,
            draft = activeRenewal,
            currentAttachments = renewalCurrentAttachments,
            totalAttachments = renewalTotalAttachments,
            locale = locale,
            storeAvailable = store?.attachmentsAvailable() == true,
            busy = busy,
            error = renewalError,
            onDraftChange = {
                renewalDraft = it
                renewalError = null
            },
            onDismiss = { if (!busy) closeRenewal() },
            onTakePhoto = { slots ->
                if (store != null) {
                    scanTarget = PaperScanTarget.RENEWAL
                    launchDocumentScanner(slots)
                }
            },
            onAddInputs = { inputs -> appendRenewalInputs(inputs) },
            onAttachmentError = { failure -> renewalError = failure.userMessage(strings) },
            onConfirm = { confirmRenewal() },
        )
    }
}

@Composable
private fun PaperFactRow(label: String, value: String) {
    val palette = LocalPalette.current
    Row(
        modifier = Modifier.fillMaxWidth(),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Text(label, fontSize = 12.sp, color = palette.mutedForeground, modifier = Modifier.weight(1f))
        Text(value, fontSize = 13.sp, fontWeight = FontWeight.Medium, color = palette.foreground)
    }
}

@Composable
private fun RowScope.PaperViewTab(
    label: String,
    selected: Boolean,
    onClick: () -> Unit,
) {
    val palette = LocalPalette.current
    val shape = RoundedCornerShape(10.dp)
    Box(
        modifier = Modifier
            .weight(1f)
            .background(
                if (selected) palette.accent.copy(alpha = 0.12f) else Color.Transparent,
                shape,
            )
            .border(1.dp, if (selected) palette.accent else Color.Transparent, shape)
            .selectable(selected = selected, role = Role.Tab, onClick = onClick)
            .heightIn(min = 44.dp)
            .padding(horizontal = 8.dp, vertical = 10.dp),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            text = label,
            fontSize = 12.sp,
            fontWeight = if (selected) FontWeight.Bold else FontWeight.Medium,
            color = if (selected) palette.accent else palette.mutedForeground,
            textAlign = TextAlign.Center,
            maxLines = 2,
            overflow = TextOverflow.Ellipsis,
        )
    }
}

@Composable
private fun PaperBreadcrumbButton(label: String, onClick: () -> Unit) {
    val palette = LocalPalette.current
    TextButton(
        onClick = onClick,
        modifier = Modifier.heightIn(min = 44.dp),
    ) {
        Icon(
            Icons.AutoMirrored.Filled.ArrowBack,
            contentDescription = null,
            tint = palette.accent,
            modifier = Modifier.size(16.dp),
        )
        Spacer(Modifier.width(4.dp))
        Text(
            label,
            color = palette.accent,
            fontSize = 13.sp,
            fontWeight = FontWeight.SemiBold,
            maxLines = 2,
            overflow = TextOverflow.Ellipsis,
        )
    }
}

@Composable
private fun PaperFolderCard(
    label: String,
    color: String,
    icon: String,
    count: Int,
    group: Boolean,
    onClick: () -> Unit,
) {
    val palette = LocalPalette.current
    val strings = LocalStrings.current
    val shape = RoundedCornerShape(16.dp)
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .heightIn(min = 56.dp)
            .background(palette.surface, shape)
            .border(1.dp, palette.border, shape)
            .clickable(onClick = onClick)
            .padding(horizontal = 14.dp, vertical = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Box(Modifier.weight(1f)) {
            PaperCategoryChip(
                label = label,
                color = color,
                icon = icon,
                group = group,
            )
        }
        Text(
            text = strings.paperDocumentsCount.replace("{count}", count.toString()),
            fontSize = 12.sp,
            fontWeight = FontWeight.SemiBold,
            color = palette.mutedForeground,
            maxLines = 1,
        )
        Text(
            text = "›",
            fontSize = 18.sp,
            color = palette.mutedForeground,
        )
    }
}

@Composable
private fun PaperDocumentRow(
    document: DocumentDto,
    categoryOptions: List<DocumentCategoryOption>,
    groupOptions: List<DocumentGroupOption>,
    eventsAvailable: Boolean,
    onClick: () -> Unit,
    onOpenQr: (() -> Unit)? = null,
    attachmentSummary: PaperDocumentAttachmentSummary? = null,
) {
    val categoryStyle = paperCategoryStyle(
        document.categoryKey,
        document.categoryColor,
        document.categoryIcon,
        categoryOptions,
    )
    val groupStyle = paperGroupStyle(
        document.groupKey,
        document.groupColor,
        document.groupIcon,
        groupOptions,
    )
    PaperListRowCard(
        document = document,
        categoryStyle = categoryStyle,
        groupStyle = groupStyle,
        eventsAvailable = eventsAvailable,
        attachmentSummary = attachmentSummary,
        onClick = onClick,
        onOpenQr = onOpenQr,
    )
}

@Composable
private fun PaperListRowCard(
    document: DocumentDto,
    categoryStyle: PaperStyle = PaperStyle(),
    groupStyle: PaperStyle = PaperStyle(),
    eventsAvailable: Boolean,
    onClick: () -> Unit,
    attachmentSummary: PaperDocumentAttachmentSummary? = null,
    onOpenQr: (() -> Unit)? = null,
) {
    val palette = LocalPalette.current
    val strings = LocalStrings.current
    val name = paperDocumentName(document)
    val subject = document.subject?.trim()?.takeIf { it.isNotEmpty() && it != name }
    val hasQr = attachmentSummary?.hasQr == true
    val count = attachmentSummary?.count ?: 0
    val shape = RoundedCornerShape(16.dp)
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .heightIn(min = 64.dp)
            .background(palette.surface, shape)
            .border(1.dp, palette.border, shape)
            .padding(start = 10.dp, end = 8.dp, top = 8.dp, bottom = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Column(
            modifier = Modifier
                .weight(1f)
                .clip(RoundedCornerShape(12.dp))
                .clickable(onClick = onClick)
                .padding(vertical = 4.dp),
            verticalArrangement = Arrangement.spacedBy(3.dp),
        ) {
            Text(
                name,
                fontSize = 15.sp,
                fontWeight = FontWeight.Bold,
                color = palette.foreground,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
            subject?.let {
                Text(
                    it,
                    fontSize = 12.5.sp,
                    color = palette.mutedForeground,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(5.dp),
            ) {
                if (name != document.categoryLabel) {
                    PaperCategoryChip(
                        label = document.categoryLabel,
                        color = categoryStyle.color,
                        icon = categoryStyle.icon,
                    )
                } else {
                    PaperCategoryChip(
                        label = document.groupLabel,
                        color = groupStyle.color,
                        icon = groupStyle.icon,
                        group = true,
                    )
                }
                Text(
                    paperStateLabel(document.state, strings),
                    fontSize = 11.sp,
                    color = palette.mutedForeground,
                )
                if (eventsAvailable && document.alertsEnabled) {
                    Text(
                        strings.paperAlertsOn,
                        fontSize = 11.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = palette.accent,
                    )
                }
            }
        }
        Column(
            horizontalAlignment = Alignment.End,
            verticalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            DocumentExpiryBadge(paperExpiryProjection(document))
            if (hasQr && onOpenQr != null) {
                PaperListQrButton(
                    documentId = document.id,
                    documentName = name,
                    onClick = onOpenQr,
                )
            }
            if (count > 0) {
                PaperAttachmentBadge(
                    count = count,
                    modifier = Modifier.testTag("paper-attachment-badge-${document.id}"),
                )
            }
        }
    }
}

@Composable
private fun PaperListQrButton(
    documentId: String,
    documentName: String,
    onClick: () -> Unit,
) {
    val palette = LocalPalette.current
    val strings = LocalStrings.current
    val shape = RoundedCornerShape(13.dp)
    val description = strings.paperQrViewFor.replace("{document}", documentName)
    Column(
        modifier = Modifier
            .size(width = 46.dp, height = 46.dp)
            .background(palette.accent.copy(alpha = 0.13f), shape)
            .border(1.dp, palette.accent.copy(alpha = 0.42f), shape)
            .clickable(role = Role.Button, onClick = onClick)
            .semantics { contentDescription = description }
            .testTag("paper-qr-button-$documentId"),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center,
    ) {
        PaperQrGlyph(tint = palette.accent, modifier = Modifier.size(20.dp))
        Text(
            strings.paperQrBadge,
            fontSize = 8.5.sp,
            fontWeight = FontWeight.ExtraBold,
            letterSpacing = 0.6.sp,
            color = palette.accent,
        )
    }
}
