package com.rferic.zero27apps.ui.screens

import android.app.Activity
import android.app.Application
import android.content.Intent
import android.net.Uri
import androidx.activity.ComponentActivity
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.test.assertHeightIsAtLeast
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.assertIsOff
import androidx.compose.ui.test.assertIsOn
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.isToggleable
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onAllNodesWithContentDescription
import androidx.compose.ui.test.onAllNodesWithTag
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onFirst
import androidx.compose.ui.test.onLast
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextClearance
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.unit.dp
import androidx.test.espresso.Espresso
import com.rferic.zero27apps.data.ApiClient
import com.rferic.zero27apps.data.DocumentArchiveDocumentDto
import com.rferic.zero27apps.data.DocumentArchiveResponse
import com.rferic.zero27apps.data.DocumentCatalogueResponse
import com.rferic.zero27apps.data.DocumentCategoryDto
import com.rferic.zero27apps.data.DocumentDto
import com.rferic.zero27apps.data.DocumentEventLinkDto
import com.rferic.zero27apps.data.DocumentGroupDto
import com.rferic.zero27apps.data.DocumentListResponse
import com.rferic.zero27apps.data.DocumentRenewalResponse
import com.rferic.zero27apps.data.DocumentResponse
import com.rferic.zero27apps.data.RefreshResult
import com.rferic.zero27apps.papers.local.FakeAuthenticator
import com.rferic.zero27apps.papers.local.FakeUnlockableCrypto
import com.rferic.zero27apps.papers.local.PaperAttachment
import com.rferic.zero27apps.papers.local.PaperAttachmentIndex
import com.rferic.zero27apps.papers.local.PaperAttachmentInput
import com.rferic.zero27apps.papers.local.PaperAttachmentKind
import com.rferic.zero27apps.papers.local.PaperAttachmentMimes
import com.rferic.zero27apps.papers.local.PaperAttachmentStore
import com.rferic.zero27apps.papers.local.PaperEncryptedBlob
import com.rferic.zero27apps.papers.local.PaperExportImport
import com.rferic.zero27apps.papers.local.PaperQrGenerator
import com.rferic.zero27apps.papers.local.PaperRenewalCycleRecord
import com.rferic.zero27apps.papers.local.paperTestsUseSunJce
import com.rferic.zero27apps.papers.local.writeFileAtomically
import com.rferic.zero27apps.ui.i18n.AppStrings
import com.rferic.zero27apps.ui.i18n.LocalStrings
import com.rferic.zero27apps.ui.theme.ThemePreference
import com.rferic.zero27apps.ui.theme.Zero27AppsTheme
import io.ktor.client.engine.mock.MockEngine
import io.ktor.client.engine.mock.MockRequestHandleScope
import io.ktor.client.engine.mock.respond
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpMethod
import io.ktor.http.HttpStatusCode
import io.ktor.http.content.TextContent
import io.ktor.http.headersOf
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.FileOutputStream
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.Json
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = "es-rES-w390dp-h844dp-xxhdpi", sdk = [35], application = Application::class)
class PapersScreenTest {
    @get:Rule
    val compose = createAndroidComposeRule<ComponentActivity>()

    @get:Rule
    val temp = TemporaryFolder()

    private val json = Json {
        encodeDefaults = true
        explicitNulls = true
        ignoreUnknownKeys = true
    }
    private val docId = "11111111-1111-4111-8111-111111111111"
    private val dni = DocumentCategoryDto(
        key = "personal.dni",
        groupKey = "personal",
        sortOrder = 1,
        label = "DNI",
        color = "sky",
        icon = "id-card",
    )
    private val insurance = DocumentCategoryDto(
        key = "vehicle.insurance",
        groupKey = "vehicle",
        sortOrder = 7,
        label = "Seguro de vehículo",
        color = "rose",
        icon = "shield",
    )
    private val groups = listOf(
        DocumentGroupDto("personal", "Personal", 1, color = "sky", icon = "user"),
        DocumentGroupDto("vehicle", "Vehículo", 2, color = "indigo", icon = "car"),
    )

    @Before
    fun setUp() {
        paperTestsUseSunJce()
    }

    private fun doc(
        id: String = docId,
        category: DocumentCategoryDto = insurance,
        title: String? = null,
        subject: String? = "Coche de Ana",
        expiresOn: String? = "2027-01-15",
        daysLeft: Int? = 100,
        expiryStatus: String = "ok",
        bandDays: Int? = null,
        state: String = "in_progress",
        alerts: Boolean = false,
        numberLast4: String? = "678Z",
        alertDays: List<Int> = listOf(60, 30, 7),
    ) = DocumentDto(
        id = id,
        categoryKey = category.key,
        categoryLabel = category.label,
        categoryColor = category.color,
        categoryIcon = category.icon,
        groupKey = category.groupKey,
        groupLabel = if (category.groupKey == "personal") "Personal" else "Vehículo",
        groupColor = groups.firstOrNull { it.key == category.groupKey }?.color.orEmpty(),
        groupIcon = groups.firstOrNull { it.key == category.groupKey }?.icon.orEmpty(),
        title = title,
        subject = subject,
        numberLast4 = numberLast4,
        expiresOn = expiresOn,
        state = state,
        alertsEnabled = alerts,
        alertDays = alertDays,
        daysLeft = daysLeft,
        expiryStatus = expiryStatus,
        bandDays = bandDays,
    )

    private inner class FakePapersApi(
        initialDocuments: List<DocumentDto> = emptyList(),
        initialLinks: Map<String, DocumentEventLinkDto?> = emptyMap(),
    ) {
        val documents = initialDocuments.toMutableList()
        val links = initialLinks.toMutableMap()
        var failCreate = false
        var failUpdate = false
        val requests = mutableListOf<Pair<HttpMethod, String>>()
        val bodies = mutableListOf<Pair<String, String>>()
        var listResponseIds: List<String>? = null
        val hiddenDetailIds = mutableSetOf<String>()
        var number = "12345678Z"
        var openCycleId: String? = null
        var openCycleExpiresBefore: String? = null
        var cycleSeq = 0

        private fun MockRequestHandleScope.respondJson(
            body: String,
            status: HttpStatusCode = HttpStatusCode.OK,
        ) =
            respond(
                content = body,
                status = status,
                headers = headersOf(HttpHeaders.ContentType, "application/json"),
            )

        private fun MockRequestHandleScope.error(status: HttpStatusCode, code: String) =
            respond(
                content = """{"error":{"code":"$code","message":"$code"}}""",
                status = status,
                headers = headersOf(HttpHeaders.ContentType, "application/json"),
            )

        private fun stringField(body: String, name: String): String? =
            Regex("\"$name\":\"((?:[^\"\\\\]|\\\\.)*)\"").find(body)?.groupValues?.get(1)

        private fun hasNullField(body: String, name: String): Boolean =
            body.contains("\"$name\":null")

        private fun categoryFor(key: String?): DocumentCategoryDto? = when (key) {
            dni.key -> dni
            insurance.key -> insurance
            else -> null
        }

        private fun createdDocument(body: String): DocumentDto {
            val base = documents.firstOrNull() ?: doc(state = "pending")
            val category = categoryFor(stringField(body, "category_key"))
            val title = stringField(body, "title")
            val subject = stringField(body, "subject")
            val issuer = stringField(body, "issuer")
            return base.copy(
                categoryKey = category?.key ?: base.categoryKey,
                categoryLabel = category?.label ?: base.categoryLabel,
                categoryColor = category?.color ?: base.categoryColor,
                categoryIcon = category?.icon ?: base.categoryIcon,
                groupKey = category?.groupKey ?: base.groupKey,
                groupLabel = category?.let {
                    if (it.groupKey == "personal") "Personal" else "Vehículo"
                } ?: base.groupLabel,
                title = if (hasNullField(body, "title")) null else title ?: base.title,
                subject = if (hasNullField(body, "subject")) null else subject ?: base.subject,
                issuer = if (hasNullField(body, "issuer")) null else issuer ?: base.issuer,
                alertsEnabled = if (body.contains("\"alerts_enabled\":true")) true else base.alertsEnabled,
                alertDays = intListField(body, "alert_days") ?: base.alertDays,
            )
        }

        private fun intListField(body: String, name: String): List<Int>? {
            val match = Regex("\"$name\"\\s*:\\s*\\[([0-9,]*)\\]").find(body) ?: return null
            return match.groupValues[1]
                .split(',')
                .mapNotNull { it.trim().toIntOrNull() }
        }

        private fun updatedDocument(found: DocumentDto, body: String): DocumentDto {
            val category = categoryFor(stringField(body, "category_key"))
            val title = stringField(body, "title")
            val subject = stringField(body, "subject")
            val issuer = stringField(body, "issuer")
            return found.copy(
                categoryKey = category?.key ?: found.categoryKey,
                categoryLabel = category?.label ?: found.categoryLabel,
                categoryColor = category?.color ?: found.categoryColor,
                categoryIcon = category?.icon ?: found.categoryIcon,
                groupKey = category?.groupKey ?: found.groupKey,
                groupLabel = category?.let {
                    if (it.groupKey == "personal") "Personal" else "Vehículo"
                } ?: found.groupLabel,
                title = when {
                    hasNullField(body, "title") -> null
                    title != null -> title
                    else -> found.title
                },
                subject = when {
                    hasNullField(body, "subject") -> null
                    subject != null -> subject
                    else -> found.subject
                },
                issuer = when {
                    hasNullField(body, "issuer") -> null
                    issuer != null -> issuer
                    else -> found.issuer
                },
                alertsEnabled = when {
                    body.contains("\"alerts_enabled\":true") -> true
                    body.contains("\"alerts_enabled\":false") -> false
                    else -> found.alertsEnabled
                },
                alertDays = intListField(body, "alert_days") ?: found.alertDays,
            )
        }

        fun engine(): MockEngine = MockEngine { req ->
            val path = req.url.encodedPath
            requests += req.method to path
            val body = (req.body as? TextContent)?.text.orEmpty()
            if (body.isNotEmpty()) bodies += req.method.value to body
            val segments = path.trim('/').split('/')
            val isPapers = segments.size >= 3 &&
                segments[0] == "api" && segments[1] == "v1" && segments[2] == "papers"
            val node = segments.getOrNull(3)
            val tail = segments.getOrNull(4)
            when {
                !isPapers -> error(HttpStatusCode.NotFound, "not_found")
                req.method == HttpMethod.Get && node == "categories" -> respondJson(
                    json.encodeToString(
                        DocumentCatalogueResponse.serializer(),
                        DocumentCatalogueResponse(listOf(dni, insurance), groups, "es"),
                    ),
                )
                req.method == HttpMethod.Get && node == null -> {
                    val visible = listResponseIds?.let { ids ->
                        documents.filter { it.id in ids }
                    } ?: documents
                    respondJson(
                        json.encodeToString(
                            DocumentListResponse.serializer(),
                            DocumentListResponse(visible),
                        ),
                    )
                }
                req.method == HttpMethod.Post && node == null -> {
                    if (failCreate) {
                        error(HttpStatusCode.InternalServerError, "unavailable")
                    } else {
                        val created = createdDocument(body)
                        respondJson(
                            json.encodeToString(
                                DocumentResponse.serializer(),
                                DocumentResponse(created, links[created.id]),
                            ),
                            HttpStatusCode.Created,
                        )
                    }
                }
                req.method == HttpMethod.Patch && node != null && tail == null -> {
                    val found = documents.firstOrNull { it.id == node }
                    if (failUpdate) {
                        error(HttpStatusCode.InternalServerError, "unavailable")
                    } else if (found == null) {
                        error(HttpStatusCode.NotFound, "not_found")
                    } else {
                        val updated = updatedDocument(found, body)
                        documents.replaceAll { if (it.id == found.id) updated else it }
                        val link = when {
                            body.contains("\"alerts_enabled\":true") ->
                                DocumentEventLinkDto(status = "linked", syncedExpiresOn = updated.expiresOn)
                            body.contains("\"alerts_enabled\":false") ->
                                DocumentEventLinkDto(status = "offered")
                            else -> links[node]
                        }
                        links[node] = link
                        respondJson(
                            json.encodeToString(
                                DocumentResponse.serializer(),
                                DocumentResponse(updated, link),
                            ),
                        )
                    }
                }
                req.method == HttpMethod.Get && node != null && tail == null -> {
                    val found = documents.firstOrNull { it.id == node }
                    if (found == null || node in hiddenDetailIds) {
                        error(HttpStatusCode.NotFound, "not_found")
                    } else {
                        respondJson(
                            json.encodeToString(
                                DocumentResponse.serializer(),
                                DocumentResponse(found, links[node]),
                            ),
                        )
                    }
                }
                node != null && tail == "number" -> respondJson("""{"number":"$number"}""")
                node != null && tail == "event" && req.method == HttpMethod.Post -> {
                    val found = documents.firstOrNull { it.id == node }!!
                    val updated = found.copy(alertsEnabled = true)
                    documents.replaceAll { if (it.id == found.id) updated else it }
                    val link = DocumentEventLinkDto(status = "linked", syncedExpiresOn = updated.expiresOn)
                    links[node] = link
                    respondJson(
                        json.encodeToString(
                            DocumentResponse.serializer(),
                            DocumentResponse(updated, link),
                        ),
                    )
                }
                node != null && tail == "event" && req.method == HttpMethod.Delete -> {
                    val found = documents.firstOrNull { it.id == node }!!
                    val updated = found.copy(alertsEnabled = false)
                    documents.replaceAll { if (it.id == found.id) updated else it }
                    val link = DocumentEventLinkDto(status = "offered")
                    links[node] = link
                    respondJson(
                        json.encodeToString(
                            DocumentResponse.serializer(),
                            DocumentResponse(updated, link),
                        ),
                    )
                }
                node != null && tail == "archive" && req.method == HttpMethod.Post -> {
                    val found = documents.firstOrNull { it.id == node }!!
                    val archived = body.contains("\"archived\":true")
                    val updated = found.copy(
                        archivedAt = if (archived) "2026-12-21T00:00:00Z" else null,
                    )
                    documents.replaceAll { if (it.id == found.id) updated else it }
                    respondJson(
                        json.encodeToString(
                            DocumentArchiveResponse.serializer(),
                            DocumentArchiveResponse(
                                DocumentArchiveDocumentDto(
                                    id = updated.id,
                                    archived = archived,
                                    archivedAt = updated.archivedAt,
                                    expiresOn = updated.expiresOn,
                                    renewedAt = updated.renewedAt,
                                    state = updated.state,
                                ),
                            ),
                        ),
                    )
                }
                node != null && tail == "renewal" && req.method == HttpMethod.Post -> {
                    val found = documents.firstOrNull { it.id == node }!!
                    val action = when {
                        body.contains("\"finish\"") -> "finish"
                        body.contains("\"cancel\"") -> "cancel"
                        else -> "start"
                    }
                    val requestedExpiry = Regex("\"expires_on\":\"([^\"]+)\"").find(body)
                        ?.groupValues?.get(1)
                    val replacement = Regex("\"number\":\"([^\"]+)\"").find(body)
                        ?.groupValues?.get(1)
                    val oldLast4 = found.numberLast4
                    val newLast4 = replacement
                        ?.replace(Regex("\\s+"), "")
                        ?.takeLast(4)
                    val updated = when (action) {
                        "finish" -> found.copy(
                            state = "renewed",
                            expiresOn = requestedExpiry ?: found.expiresOn,
                            numberLast4 = newLast4 ?: found.numberLast4,
                            daysLeft = 754,
                            expiryStatus = "ok",
                            renewedAt = "2026-12-21T00:00:00Z",
                        )
                        "cancel" -> found.copy(state = "pending")
                        else -> found.copy(state = "in_progress")
                    }
                    val cycleId = when (action) {
                        "start" -> "c${++cycleSeq}".also {
                            openCycleId = it
                            openCycleExpiresBefore = found.expiresOn
                        }
                        else -> (openCycleId ?: "c${++cycleSeq}").also { openCycleId = null }
                    }
                    val expiresBefore = if (action == "start") {
                        found.expiresOn
                    } else {
                        openCycleExpiresBefore ?: found.expiresOn
                    }
                    if (action != "start") openCycleExpiresBefore = null
                    documents.replaceAll { if (it.id == found.id) updated else it }
                    respondJson(
                        json.encodeToString(
                            DocumentRenewalResponse.serializer(),
                            DocumentRenewalResponse(
                                cycle = com.rferic.zero27apps.data.DocumentRenewalCycleDto(
                                    id = cycleId,
                                    documentId = node,
                                    expiresBefore = expiresBefore,
                                    expiresAfter = if (action == "finish") updated.expiresOn else null,
                                    startedOn = "2026-12-21",
                                    finishedOn = if (action == "start") null else "2026-12-21",
                                    numberLast4 = oldLast4,
                                ),
                                document = com.rferic.zero27apps.data.DocumentRenewalDocumentDto(
                                    id = node,
                                    state = updated.state,
                                    expiresOn = updated.expiresOn,
                                    renewedAt = updated.renewedAt,
                                    archivedAt = updated.archivedAt,
                                    numberLast4 = updated.numberLast4,
                                ),
                            ),
                        ),
                    )
                }
                node != null && req.method == HttpMethod.Delete -> {
                    documents.removeAll { it.id == node }
                    respond("", HttpStatusCode.NoContent)
                }
                else -> error(HttpStatusCode.NotFound, "not_found")
            }
        }
    }

    private fun render(
        api: FakePapersApi,
        eventsAvailable: Boolean,
        store: PaperAttachmentStore? = null,
        initialViewPreference: PaperViewPreference = PaperViewPreference(),
        onViewPreferenceChange: (PaperViewPreference) -> Unit = {},
        startAction: String? = null,
        onStartConsumed: () -> Unit = {},
        initialDocumentId: String? = null,
        onInitialDocumentConsumed: () -> Unit = {},
    ) {
        val client = ApiClient(
            "https://example.test",
            api.engine(),
            { "token" },
            { RefreshResult.Rejected },
        )
        compose.setContent {
            Zero27AppsTheme(preference = ThemePreference.LIGHT) {
                CompositionLocalProvider(LocalStrings provides AppStrings.es) {
                    PapersScreen(
                        api = client,
                        locale = "es",
                        eventsAvailable = eventsAvailable,
                        instance = "https://example.test",
                        callerId = "user-1",
                        onBack = {},
                        startAction = startAction,
                        onStartConsumed = onStartConsumed,
                        initialDocumentId = initialDocumentId,
                        onInitialDocumentConsumed = onInitialDocumentConsumed,
                        attachmentStore = store,
                        initialViewPreference = initialViewPreference,
                        onViewPreferenceChange = onViewPreferenceChange,
                    )
                }
            }
        }
        compose.waitForIdle()
    }

    private fun awaitText(text: String, substring: Boolean = false) {
        compose.waitUntil(timeoutMillis = 10_000) {
            compose.onAllNodesWithText(text, substring = substring, useUnmergedTree = true)
                .fetchSemanticsNodes().isNotEmpty()
        }
        compose.waitForIdle()
    }

    private fun awaitGone(text: String, substring: Boolean = false) {
        compose.waitUntil(timeoutMillis = 10_000) {
            compose.onAllNodesWithText(text, substring = substring, useUnmergedTree = true)
                .fetchSemanticsNodes().isEmpty()
        }
    }

    private fun newStore(
        auth: FakeAuthenticator,
        dir: File,
        crypto: FakeUnlockableCrypto = FakeUnlockableCrypto(),
    ): PaperAttachmentStore {
        var sequence = 0
        return PaperAttachmentStore(
            filesDir = dir,
            crypto = crypto,
            authenticator = auth,
            newAttachmentId = { "att-${++sequence}" },
        )
    }

    private fun seedLegacyAttachment(
        store: PaperAttachmentStore,
        crypto: FakeUnlockableCrypto,
        name: String,
    ) {
        val bytes = "legacy-photo".encodeToByteArray()
        val attachment = PaperAttachment(
            documentId = docId,
            attachmentId = "old-att",
            kind = PaperAttachmentKind.PHOTO,
            mime = "image/jpeg",
            size = bytes.size.toLong(),
            createdAt = 1_700_000_000_000L,
            originalName = name,
        )
        val root = store.rootDir.apply { mkdirs() }
        val index = PaperAttachmentIndex(attachments = listOf(attachment))
        writeFileAtomically(
            File(root, "index.enc"),
            PaperEncryptedBlob.seal(
                crypto.key,
                Json.encodeToString(PaperAttachmentIndex.serializer(), index).encodeToByteArray(),
            ),
        )
        File(root, docId).mkdirs()
        writeFileAtomically(
            File(root, "$docId/old-att.bin"),
            PaperEncryptedBlob.seal(crypto.key, bytes),
        )
    }

    @Test
    fun `without events access the detail never shows the alerts switch or event copy`() {
        val api = FakePapersApi(
            initialDocuments = listOf(doc()),
            initialLinks = mapOf(docId to DocumentEventLinkDto(status = "offered")),
        )
        render(api, eventsAvailable = false)

        awaitText("Seguro de vehículo")
        compose.onNodeWithText("Seguro de vehículo").performClick()
        awaitText("Número o referencia")

        assertTrue(compose.onAllNodesWithText("En trámite").fetchSemanticsNodes().isNotEmpty())
        assertTrue(
            compose.onAllNodesWithText("Alertas", substring = true, useUnmergedTree = true)
                .fetchSemanticsNodes().isEmpty(),
        )
        assertTrue(
            compose.onAllNodesWithText("evento", substring = true, ignoreCase = true, useUnmergedTree = true)
                .fetchSemanticsNodes().isEmpty(),
        )
        // Neither the alerts switch nor any other toggle (the removed QR-type
        // switch included) may exist without events access.
        assertTrue(compose.onAllNodes(isToggleable()).fetchSemanticsNodes().isEmpty())
        assertTrue(compose.onAllNodesWithText("Es tipo QR").fetchSemanticsNodes().isEmpty())
    }

    @Test
    fun `an initial document id opens its detail directly`() {
        val api = FakePapersApi(initialDocuments = listOf(doc()))
        var consumed = false
        render(
            api,
            eventsAvailable = false,
            initialDocumentId = docId,
            onInitialDocumentConsumed = { consumed = true },
        )

        awaitText("Número o referencia")
        awaitText("Coche de Ana")
        assertTrue(consumed)
        assertTrue(api.requests.contains(HttpMethod.Get to "/api/v1/papers/$docId"))
    }

    @Test
    fun `detail shows facts, masked number and reveals the full number through its route`() {
        val api = FakePapersApi(initialDocuments = listOf(doc()))
        render(api, eventsAvailable = false)

        awaitText("Seguro de vehículo")
        compose.onNodeWithText("Seguro de vehículo").performClick()
        awaitText("Número o referencia")

        assertTrue(compose.onAllNodesWithText("Coche de Ana").fetchSemanticsNodes().isNotEmpty())
        assertTrue(compose.onAllNodesWithText("•••• 678Z").fetchSemanticsNodes().isNotEmpty())
        assertTrue(compose.onAllNodesWithText("12345678Z").fetchSemanticsNodes().isEmpty())

        compose.onNodeWithText("Mostrar número").performClick()
        awaitText("12345678Z")
        assertTrue(
            api.requests.contains(HttpMethod.Get to "/api/v1/papers/$docId/number"),
        )
    }

    @Test
    fun `detail shows a read-only alerts summary with configured reminders and no editor`() {
        val api = FakePapersApi(
            initialDocuments = listOf(doc(alerts = true, alertDays = listOf(60, 30, 7))),
            initialLinks = mapOf(docId to DocumentEventLinkDto(status = "linked")),
        )
        render(api, eventsAvailable = true)

        awaitText("Seguro de vehículo")
        compose.onNodeWithText("Seguro de vehículo").performClick()
        awaitText("Número o referencia")
        awaitText("Alertas")
        awaitText("Alertas activadas")
        awaitText("Activa las alertas para que Fechas te avise antes de la caducidad. Cada día de la lista es un recordatorio.")
        awaitText("Recordatorios")
        awaitText("60 días antes de caducar")
        awaitText("30 días antes de caducar")
        awaitText("7 días antes de caducar")
        awaitText("Vinculado a un evento")
        awaitText("Android tiene las notificaciones bloqueadas para esta app.")
        awaitText("Abrir ajustes de Android")

        assertTrue(compose.onAllNodes(isToggleable()).fetchSemanticsNodes().isEmpty())
        assertTrue(
            compose.onAllNodesWithTag("paper-detail-alert-days").fetchSemanticsNodes().isEmpty(),
        )
        assertTrue(
            compose.onAllNodesWithTag("paper-detail-alerts-state").fetchSemanticsNodes().isNotEmpty(),
        )
        assertTrue(
            compose.onAllNodesWithText("Añadir recordatorio").fetchSemanticsNodes().isEmpty(),
        )
        assertTrue(compose.onAllNodesWithText("Volver a generar").fetchSemanticsNodes().isEmpty())
    }

    @Test
    fun `detail alerts off shows the disabled state without reminders or editor`() {
        val api = FakePapersApi(
            initialDocuments = listOf(doc(alerts = false)),
            initialLinks = mapOf(docId to DocumentEventLinkDto(status = "offered")),
        )
        render(api, eventsAvailable = true)

        awaitText("Seguro de vehículo")
        compose.onNodeWithText("Seguro de vehículo").performClick()
        awaitText("Número o referencia")
        awaitText("Alertas")
        awaitText("Alertas desactivadas")

        assertTrue(compose.onAllNodes(isToggleable()).fetchSemanticsNodes().isEmpty())
        assertTrue(compose.onAllNodesWithText("Recordatorios").fetchSemanticsNodes().isEmpty())
        assertTrue(
            compose.onAllNodesWithTag("paper-detail-reminders-title").fetchSemanticsNodes().isEmpty(),
        )
        assertTrue(
            compose.onAllNodesWithTag("paper-detail-reminder-60").fetchSemanticsNodes().isEmpty(),
        )
        assertTrue(
            compose.onAllNodesWithText("Añadir recordatorio").fetchSemanticsNodes().isEmpty(),
        )
    }

    @Test
    fun `detail dismissed link keeps informational status and hint without a regenerate button`() {
        val api = FakePapersApi(
            initialDocuments = listOf(doc(alerts = true)),
            initialLinks = mapOf(docId to DocumentEventLinkDto(status = "dismissed")),
        )
        render(api, eventsAvailable = true)

        awaitText("Seguro de vehículo")
        compose.onNodeWithText("Seguro de vehículo").performClick()
        awaitText("Número o referencia")
        awaitText("Evento descartado")
        awaitText("Edita el documento para volver a generarlo.")

        assertTrue(compose.onAllNodesWithText("Volver a generar").fetchSemanticsNodes().isEmpty())
        assertTrue(compose.onAllNodes(isToggleable()).fetchSemanticsNodes().isEmpty())
    }

    @Test
    fun `new document start action opens the create form once`() {
        val api = FakePapersApi()
        var consumed = 0
        render(
            api,
            eventsAvailable = false,
            startAction = "new_document",
            onStartConsumed = { consumed++ },
        )

        awaitText("Crear documento")
        assertTrue(compose.onAllNodesWithText("Crear documento").fetchSemanticsNodes().isNotEmpty())
        assertEquals(1, consumed)
    }

    @Test
    fun `create form opens as a bottom sheet over the list and cancel or back closes without saving`() {
        val api = FakePapersApi()
        render(api, eventsAvailable = false)

        awaitText("Nuevo documento")
        compose.onNodeWithText("Nuevo documento").performClick()
        awaitText("Crear documento")
        compose.onNodeWithTag("papers-form").assertExists()
        // The list stays composed underneath the modal sheet.
        compose.onNodeWithTag("papers-list").assertExists()

        compose.onNodeWithText("Cancelar").performClick()
        compose.waitUntil(10_000) {
            compose.onAllNodesWithTag("papers-form").fetchSemanticsNodes().isEmpty()
        }
        compose.onNodeWithTag("papers-list").assertExists()
        assertTrue(api.bodies.none { it.first == "POST" })

        compose.onNodeWithText("Nuevo documento").performClick()
        awaitText("Crear documento")
        compose.onNodeWithTag("papers-form").assertExists()
        Espresso.pressBack()
        compose.waitUntil(10_000) {
            compose.onAllNodesWithTag("papers-form").fetchSemanticsNodes().isEmpty()
        }
        compose.onNodeWithTag("papers-list").assertExists()
        assertTrue(api.bodies.none { it.first == "POST" })
    }

    @Test
    fun `edit form opens as a bottom sheet over the detail and cancel keeps the detail without saving`() {
        val api = FakePapersApi(initialDocuments = listOf(doc()))
        render(api, eventsAvailable = false)

        awaitText("Seguro de vehículo")
        compose.onNodeWithText("Seguro de vehículo").performClick()
        awaitText("Número o referencia")
        compose.onNodeWithText("Editar").performClick()
        awaitText("Editar documento")
        compose.onNodeWithTag("papers-form").assertExists()
        // The detail stays underneath the sheet instead of being replaced by a page.
        compose.onNodeWithTag("papers-detail").assertExists()

        compose.onNodeWithText("Cancelar").performClick()
        compose.waitUntil(10_000) {
            compose.onAllNodesWithTag("papers-form").fetchSemanticsNodes().isEmpty()
        }
        compose.onNodeWithTag("papers-detail").assertExists()
        assertTrue(api.bodies.none { it.first == "PATCH" })
    }

    @Test
    fun `create form requires a category and only offers alerts with expiry and events`() {
        val api = FakePapersApi()
        render(api, eventsAvailable = true)

        awaitText("Nuevo documento")
        compose.onNodeWithText("Nuevo documento").performClick()
        awaitText("Crear documento")

        compose.onNodeWithText("Crear documento").assertIsNotEnabled()
        assertTrue(compose.onAllNodesWithText("Elige una categoría.").fetchSemanticsNodes().isNotEmpty())
        compose.onNodeWithText("Elegir una categoría").performClick()
        compose.waitForIdle()
        compose.onNodeWithTag("paper-category-search").performTextInput("dni")
        awaitText("DNI")
        compose.onNodeWithTag("paper-category-personal.dni").performScrollTo().performClick()
        compose.waitForIdle()
        compose.onNodeWithText("Crear documento").assertIsEnabled()
        assertTrue(
            compose.onAllNodesWithText("Alertas", substring = true, useUnmergedTree = true)
                .fetchSemanticsNodes().isEmpty(),
        )

        compose.onNodeWithTag("paper-expires-on").performScrollTo().performClick()
        compose.waitForIdle()
        compose.onNodeWithText("Aceptar").performClick()
        awaitText("Alertas")
        awaitText("Activa las alertas para que Fechas te avise antes de la caducidad. Cada día de la lista es un recordatorio.")
    }

    @Test
    fun `edit form edits alerts and reminder days and saves the update body`() {
        val api = FakePapersApi(
            initialDocuments = listOf(doc(alerts = true, alertDays = listOf(60, 30, 7))),
            initialLinks = mapOf(docId to DocumentEventLinkDto(status = "linked")),
        )
        render(api, eventsAvailable = true)

        awaitText("Seguro de vehículo")
        compose.onNodeWithText("Seguro de vehículo").performClick()
        awaitText("Número o referencia")
        compose.onNodeWithText("Editar").performClick()
        awaitText("Editar documento")

        compose.onNodeWithTag("paper-form-alerts-switch").assertIsOn()
        compose.onNodeWithTag("paper-form-alert-days-remove-7").performScrollTo().performClick()
        compose.waitForIdle()
        compose.onNodeWithTag("paper-form-alert-days-input").performScrollTo()
            .performTextInput("14")
        compose.onNodeWithTag("paper-form-alert-days-add").performScrollTo().performClick()
        awaitText("Días antes: 14")

        compose.onNodeWithText("Guardar cambios").performClick()
        compose.waitUntil(10_000) {
            api.bodies.any {
                it.first == "PATCH" &&
                    it.second.contains("\"alerts_enabled\":true") &&
                    it.second.contains("\"alert_days\":[60,30,14]")
            }
        }
        compose.waitUntil(10_000) {
            compose.onAllNodesWithTag("papers-detail").fetchSemanticsNodes().isNotEmpty()
        }
        awaitText("Alertas activadas")
        awaitText("60 días antes de caducar")
        awaitText("30 días antes de caducar")
        awaitText("14 días antes de caducar")
        assertTrue(
            compose.onAllNodesWithText("7 días antes de caducar").fetchSemanticsNodes().isEmpty(),
        )
        assertTrue(compose.onAllNodes(isToggleable()).fetchSemanticsNodes().isEmpty())
    }

    @Test
    fun `edit form turns alerts on and links the event with the update payload`() {
        val api = FakePapersApi(
            initialDocuments = listOf(doc(alerts = false)),
            initialLinks = mapOf(docId to DocumentEventLinkDto(status = "offered")),
        )
        render(api, eventsAvailable = true)

        awaitText("Seguro de vehículo")
        compose.onNodeWithText("Seguro de vehículo").performClick()
        awaitText("Número o referencia")
        compose.onNodeWithText("Editar").performClick()
        awaitText("Editar documento")

        compose.onNodeWithTag("paper-form-alerts-switch").performScrollTo().assertIsOff()
        compose.onNodeWithTag("paper-form-alerts-switch").performScrollTo().performClick()
        compose.waitForIdle()
        compose.onNodeWithTag("paper-form-alerts-switch").assertIsOn()
        awaitText("Días antes: 60")
        awaitText("Días antes: 30")
        awaitText("Días antes: 7")

        compose.onNodeWithText("Guardar cambios").performClick()
        compose.waitUntil(10_000) {
            api.bodies.any {
                it.first == "PATCH" && it.second.contains("\"alerts_enabled\":true")
            }
        }
        compose.waitUntil(10_000) {
            compose.onAllNodesWithTag("papers-detail").fetchSemanticsNodes().isNotEmpty()
        }
        awaitText("Alertas activadas")
        awaitText("Vinculado a un evento")
        awaitText("60 días antes de caducar")
        assertTrue(
            api.bodies.any {
                it.first == "PATCH" && it.second.contains("\"alerts_enabled\":true")
            },
        )
        assertTrue(
            api.requests.any {
                it.first == HttpMethod.Patch && it.second == "/api/v1/papers/$docId"
            },
        )
    }

    @Test
    fun `edit form saving a dismissed alert link regenerates it with alerts enabled`() {
        val api = FakePapersApi(
            initialDocuments = listOf(doc(alerts = true, alertDays = listOf(60, 30, 7))),
            initialLinks = mapOf(docId to DocumentEventLinkDto(status = "dismissed")),
        )
        render(api, eventsAvailable = true)

        awaitText("Seguro de vehículo")
        compose.onNodeWithText("Seguro de vehículo").performClick()
        awaitText("Número o referencia")
        awaitText("Evento descartado")
        compose.onNodeWithText("Editar").performClick()
        awaitText("Editar documento")
        compose.onNodeWithTag("paper-form-alerts-switch").assertIsOn()
        compose.onNodeWithText("Guardar cambios").performClick()

        compose.waitUntil(10_000) {
            api.bodies.any {
                it.first == "PATCH" && it.second.contains("\"alerts_enabled\":true")
            }
        }
        compose.waitUntil(10_000) {
            compose.onAllNodesWithTag("papers-detail").fetchSemanticsNodes().isNotEmpty()
        }
        awaitText("Vinculado a un evento")
        assertTrue(compose.onAllNodesWithText("Evento descartado").fetchSemanticsNodes().isEmpty())
    }

    @Test
    fun `create form never shows alerts without events access even with an expiry`() {
        val api = FakePapersApi()
        render(api, eventsAvailable = false)

        awaitText("Nuevo documento")
        compose.onNodeWithText("Nuevo documento").performClick()
        awaitText("Crear documento")
        compose.onNodeWithTag("paper-expires-on").performScrollTo().performClick()
        compose.waitForIdle()
        compose.onNodeWithText("Aceptar").performClick()
        compose.waitForIdle()

        assertTrue(
            compose.onAllNodesWithText("Alertas", substring = true, useUnmergedTree = true)
                .fetchSemanticsNodes().isEmpty(),
        )
        assertTrue(
            compose.onAllNodesWithText("evento", substring = true, ignoreCase = true, useUnmergedTree = true)
                .fetchSemanticsNodes().isEmpty(),
        )
    }

    @Test
    fun `category picker searches by group and category and selects the result`() {
        val api = FakePapersApi()
        render(api, eventsAvailable = false)

        awaitText("Nuevo documento")
        compose.onNodeWithText("Nuevo documento").performClick()
        awaitText("Crear documento")
        compose.onNodeWithText("Elegir una categoría").performClick()
        compose.waitForIdle()
        awaitText("Seguro de vehículo")

        compose.onNodeWithTag("paper-category-search").performTextInput("vehiculo")
        awaitGone("DNI")
        awaitText("Seguro de vehículo")

        compose.onNodeWithTag("paper-category-search").performTextClearance()
        compose.onNodeWithTag("paper-category-search").performTextInput("personal")
        awaitGone("Seguro de vehículo")
        awaitText("DNI")

        compose.onNodeWithTag("paper-category-personal.dni").performScrollTo().performClick()
        compose.waitForIdle()
        assertTrue(compose.onAllNodesWithText("DNI").fetchSemanticsNodes().isNotEmpty())
        assertTrue(compose.onAllNodesWithText("Seguro de vehículo").fetchSemanticsNodes().isEmpty())
    }

    @Test
    fun `attachments section warns and disables both add actions without a screen lock`() {
        val auth = FakeAuthenticator(secure = false, canAuth = false)
        val store = newStore(auth, temp.newFolder("files-nolock"))
        val api = FakePapersApi(initialDocuments = listOf(doc()))
        render(api, eventsAvailable = false, store = store)

        awaitText("Seguro de vehículo")
        compose.onNodeWithText("Seguro de vehículo").performClick()
        awaitText("Número o referencia")

        awaitText("Los archivos solo se guardan en la app Android")
        awaitText("Configura un bloqueo de pantalla para guardar archivos")
        compose.onNodeWithText("Hacer foto").assertIsNotEnabled()
        compose.onNodeWithText("Elegir archivo").assertIsNotEnabled()
        compose.onNodeWithText("Enviar documento").assertIsNotEnabled()
    }

    @Test
    fun `send document action is disabled when the document has no files`() {
        val auth = FakeAuthenticator()
        val store = newStore(auth, temp.newFolder("files-empty-share"))
        val api = FakePapersApi(initialDocuments = listOf(doc()))
        render(api, eventsAvailable = false, store = store)

        awaitText("Seguro de vehículo")
        compose.onNodeWithText("Seguro de vehículo").performClick()
        awaitText("Número o referencia")
        awaitText("No hay archivos en este teléfono.")
        compose.onNodeWithText("Enviar documento").assertIsNotEnabled()
    }

    @Test
    fun `attachment badge and detail count render without unlocking`() {
        val auth = FakeAuthenticator()
        val crypto = FakeUnlockableCrypto()
        val store = newStore(auth, temp.newFolder("files-badge"), crypto)
        runBlocking {
            store.add(
                docId,
                PaperAttachmentInput("image/jpeg", ByteArray(2048) { 7 }, "foto.jpg"),
            )
        }
        val promptsAfterAdd = crypto.prompts
        val api = FakePapersApi(initialDocuments = listOf(doc()))
        render(api, eventsAvailable = false, store = store)

        awaitText("Seguro de vehículo")
        compose.onNodeWithTag("paper-attachment-badge-$docId", useUnmergedTree = true).assertExists()
        assertEquals(promptsAfterAdd, crypto.prompts)

        compose.onNodeWithText("Seguro de vehículo").performClick()
        awaitText("Número o referencia")
        awaitText("Archivos (1)")
        awaitText("1 archivo")
        awaitText("foto.jpg")
        assertEquals(promptsAfterAdd, crypto.prompts)
    }

    @Test
    fun `legacy attachments offer a one-time update without prompting until tapped`() {
        val auth = FakeAuthenticator()
        val crypto = FakeUnlockableCrypto()
        val store = newStore(auth, temp.newFolder("files-legacy-ui"), crypto)
        seedLegacyAttachment(store, crypto, "legacy.jpg")
        val api = FakePapersApi(initialDocuments = listOf(doc()))
        render(api, eventsAvailable = false, store = store)

        awaitText("Seguro de vehículo")
        assertTrue(compose.onAllNodesWithText("legacy.jpg").fetchSemanticsNodes().isEmpty())
        compose.onNodeWithText("Seguro de vehículo").performClick()
        awaitText("Número o referencia")
        awaitText("Archivos de una versión anterior")
        awaitText("Actualizar lista de archivos")
        assertEquals(0, crypto.prompts)
        assertTrue(compose.onAllNodesWithText("legacy.jpg").fetchSemanticsNodes().isEmpty())

        compose.onNodeWithText("Actualizar lista de archivos").performScrollTo().performClick()
        awaitText("Archivos (1)")
        awaitText("legacy.jpg")
        assertEquals(1, crypto.prompts)
    }

    @Test
    fun `attachment rows show type and size and delete removes the encrypted file`() {
        val auth = FakeAuthenticator()
        val store = newStore(auth, temp.newFolder("files-delete"))
        runBlocking {
            store.add(
                docId,
                PaperAttachmentInput("image/jpeg", ByteArray(2048) { 7 }, "foto.jpg"),
            )
        }
        val api = FakePapersApi(initialDocuments = listOf(doc()))
        render(api, eventsAvailable = false, store = store)

        awaitText("Seguro de vehículo")
        compose.onNodeWithText("Seguro de vehículo").performClick()
        awaitText("Número o referencia")
        awaitText("foto.jpg")
        assertTrue(
            compose.onAllNodesWithText("2 KB", substring = true).fetchSemanticsNodes().isNotEmpty(),
        )
        compose.onNodeWithText("Hacer foto").assertIsEnabled()
        compose.onNodeWithText("Enviar documento").assertIsEnabled()

        val attachmentId = runBlocking { store.listAttachments(docId).single().attachmentId }
        compose.onNodeWithTag("paper-attachment-delete-$attachmentId")
            .performScrollTo()
            .performClick()
        awaitText("¿Quitar este archivo?")
        compose.onNodeWithText("Quitar").performClick()
        awaitText("No hay archivos en este teléfono.")
        assertTrue(runBlocking { store.listAttachments(docId) }.isEmpty())
    }

    @Test
    fun `module shows due soon block, import action and filters by group`() {
        val api = FakePapersApi(
            initialDocuments = listOf(
                doc(
                    id = docId,
                    category = insurance,
                    expiresOn = "2027-01-15",
                    daysLeft = 30,
                    expiryStatus = "due_30",
                    bandDays = 30,
                ),
                doc(
                    id = "22222222-2222-4222-8222-222222222222",
                    category = dni,
                    subject = null,
                    expiresOn = null,
                    daysLeft = null,
                    expiryStatus = "none",
                    state = "pending",
                    numberLast4 = null,
                ),
            ),
        )
        render(api, eventsAvailable = false)

        awaitText("Seguro de vehículo")
        awaitText("Por vencer")
        assertTrue(compose.onAllNodesWithText("DNI").fetchSemanticsNodes().isNotEmpty())
        assertTrue(compose.onAllNodesWithText("Importar archivos").fetchSemanticsNodes().isEmpty())
        compose.onNodeWithContentDescription("Más acciones").performClick()
        awaitText("Restaurar copia cifrada")
        compose.onNodeWithText("Restaurar copia cifrada").performClick()
        awaitText("Elegir copia")
        assertTrue(
            compose.onAllNodesWithText("Nunca se sube nada al servidor", substring = true)
                .fetchSemanticsNodes().isNotEmpty(),
        )
        compose.onNodeWithText("Cancelar").performClick()
        awaitGone("Elegir copia")

        compose.onNodeWithTag("papers-group-select").performClick()
        awaitText("Vehículo")
        compose.onAllNodesWithText("Vehículo").onLast().performClick()
        awaitGone("DNI")
        assertTrue(compose.onAllNodesWithText("Seguro de vehículo").fetchSemanticsNodes().isNotEmpty())

        compose.onNodeWithTag("papers-sort-select").performClick()
        compose.onNodeWithTag("papers-sort-category").performClick()
        awaitText("Orden de categoría")
        assertTrue(compose.onAllNodesWithText("Orden de categoría").fetchSemanticsNodes().isNotEmpty())
    }

    @Test
    fun `filters are selects with labels and sort orders the list`() {
        val api = FakePapersApi(
            initialDocuments = listOf(
                doc(
                    id = docId,
                    category = insurance,
                    subject = "Coche de Ana",
                    expiresOn = "2027-01-15",
                    daysLeft = 100,
                    expiryStatus = "ok",
                ),
                doc(
                    id = "22222222-2222-4222-8222-222222222222",
                    category = dni,
                    subject = "Pasaporte de Ana",
                    expiresOn = "2028-01-15",
                    daysLeft = 400,
                    expiryStatus = "ok",
                    numberLast4 = null,
                ),
            ),
        )
        render(api, eventsAvailable = false)

        awaitText("Coche de Ana")
        awaitText("Pasaporte de Ana")
        awaitText("Ordenar por")
        awaitText("Grupo")
        awaitText("Categoría")
        compose.onNodeWithTag("papers-sort-select").assertExists().assertHeightIsAtLeast(44.dp)
        compose.onNodeWithTag("papers-group-select").assertExists().assertHeightIsAtLeast(44.dp)
        compose.onNodeWithTag("papers-category-select").assertExists().assertHeightIsAtLeast(44.dp)
        awaitText("Fecha de caducidad")
        awaitText("Todos los grupos")
        awaitText("Todas las categorías")

        val cocheTop = compose.onNodeWithText("Coche de Ana").fetchSemanticsNode().boundsInRoot.top
        val pasaporteTop = compose.onNodeWithText("Pasaporte de Ana").fetchSemanticsNode().boundsInRoot.top
        assertTrue("expiry order puts the sooner expiry first", cocheTop < pasaporteTop)

        compose.onNodeWithTag("papers-sort-select").performClick()
        compose.onNodeWithTag("papers-sort-category").performClick()
        awaitText("Orden de categoría")
        val cocheAfter = compose.onNodeWithText("Coche de Ana").fetchSemanticsNode().boundsInRoot.top
        val pasaporteAfter = compose.onNodeWithText("Pasaporte de Ana").fetchSemanticsNode().boundsInRoot.top
        assertTrue("category order puts Personal before Vehículo", pasaporteAfter < cocheAfter)

        compose.onNodeWithTag("papers-sort-select").performClick()
        compose.onNodeWithTag("papers-sort-expiry").performClick()
        awaitText("Fecha de caducidad")
    }

    @Test
    fun `category select opens the searchable sheet and filters by its group`() {
        val api = FakePapersApi(
            initialDocuments = listOf(
                doc(
                    id = docId,
                    category = insurance,
                    subject = "Coche de Ana",
                    expiresOn = "2027-01-15",
                    daysLeft = 100,
                    expiryStatus = "ok",
                ),
                doc(
                    id = "22222222-2222-4222-8222-222222222222",
                    category = dni,
                    subject = "Pasaporte de Ana",
                    expiresOn = null,
                    daysLeft = null,
                    expiryStatus = "none",
                    state = "pending",
                    numberLast4 = null,
                ),
            ),
        )
        render(api, eventsAvailable = false)

        awaitText("Coche de Ana")
        awaitText("Pasaporte de Ana")

        compose.onNodeWithTag("papers-category-select").performClick()
        awaitText("Elegir una categoría")
        compose.onNodeWithTag("paper-category-search").assertExists()
        compose.onNodeWithTag("paper-category-all").assertExists()
        assertTrue(
            compose.onAllNodesWithText("Todas las categorías").fetchSemanticsNodes().isNotEmpty(),
        )

        compose.onNodeWithTag("paper-category-search").performTextInput("VEHÍCULO")
        compose.waitUntil(10_000) {
            compose.onAllNodesWithTag("paper-category-personal.dni").fetchSemanticsNodes().isEmpty()
        }
        compose.onNodeWithTag("paper-category-vehicle.insurance").performClick()

        awaitGone("Elegir una categoría")
        awaitGone("Pasaporte de Ana")
        assertTrue(compose.onAllNodesWithText("Coche de Ana").fetchSemanticsNodes().isNotEmpty())
        assertTrue(compose.onAllNodesWithText("Seguro de vehículo").fetchSemanticsNodes().isNotEmpty())
        assertTrue(compose.onAllNodesWithText("Vehículo").fetchSemanticsNodes().isNotEmpty())
        assertTrue(compose.onAllNodesWithText("Todas las categorías").fetchSemanticsNodes().isEmpty())

        // Choosing All categories clears only the category; the group stays.
        compose.onNodeWithTag("papers-category-select").performClick()
        awaitText("Elegir una categoría")
        compose.onNodeWithTag("paper-category-all").performClick()
        awaitGone("Elegir una categoría")
        awaitText("Todas las categorías")
        assertTrue(compose.onAllNodesWithText("Pasaporte de Ana").fetchSemanticsNodes().isEmpty())

        // Choosing All groups clears both filters.
        compose.onNodeWithTag("papers-group-select").performClick()
        compose.onNodeWithTag("papers-group-option-all").performClick()
        awaitText("Pasaporte de Ana")
        assertTrue(compose.onAllNodesWithText("Todos los grupos").fetchSemanticsNodes().isNotEmpty())
    }

    @Test
    fun `choosing a category sets its group and choosing another group clears the category`() {
        val api = FakePapersApi(
            initialDocuments = listOf(
                doc(
                    id = docId,
                    category = insurance,
                    subject = "Coche de Ana",
                    expiresOn = "2027-01-15",
                    daysLeft = 100,
                    expiryStatus = "ok",
                ),
                doc(
                    id = "22222222-2222-4222-8222-222222222222",
                    category = dni,
                    subject = "Pasaporte de Ana",
                    expiresOn = null,
                    daysLeft = null,
                    expiryStatus = "none",
                    state = "pending",
                    numberLast4 = null,
                ),
            ),
        )
        render(api, eventsAvailable = false)

        awaitText("Coche de Ana")
        awaitText("Pasaporte de Ana")

        compose.onNodeWithTag("papers-category-select").performClick()
        awaitText("Elegir una categoría")
        compose.onNodeWithTag("paper-category-personal.dni").performClick()
        awaitGone("Elegir una categoría")
        awaitGone("Coche de Ana")
        assertTrue(compose.onAllNodesWithText("Pasaporte de Ana").fetchSemanticsNodes().isNotEmpty())
        assertTrue(compose.onAllNodesWithText("DNI").fetchSemanticsNodes().isNotEmpty())
        assertTrue(compose.onAllNodesWithText("Personal").fetchSemanticsNodes().isNotEmpty())

        compose.onNodeWithTag("papers-group-select").performClick()
        compose.onNodeWithTag("papers-group-option-vehicle").performClick()
        awaitGone("Pasaporte de Ana")
        assertTrue(compose.onAllNodesWithText("Coche de Ana").fetchSemanticsNodes().isNotEmpty())
        assertTrue(compose.onAllNodesWithText("Vehículo").fetchSemanticsNodes().isNotEmpty())
        assertTrue(compose.onAllNodesWithText("Todas las categorías").fetchSemanticsNodes().isNotEmpty())
    }

    @Test
    fun `folders tab keeps only the sort select`() {
        val api = FakePapersApi(
            initialDocuments = listOf(
                doc(
                    id = docId,
                    category = insurance,
                    subject = "Coche de Ana",
                    expiresOn = "2027-01-15",
                    daysLeft = 100,
                    expiryStatus = "ok",
                ),
                doc(
                    id = "22222222-2222-4222-8222-222222222222",
                    category = dni,
                    subject = "Pasaporte de Ana",
                    expiresOn = null,
                    daysLeft = null,
                    expiryStatus = "none",
                    state = "pending",
                    numberLast4 = null,
                ),
            ),
        )
        render(api, eventsAvailable = false)

        awaitText("Por categoría")
        compose.onNodeWithText("Por categoría").performClick()
        awaitText("Documentos: 1")

        compose.onNodeWithTag("papers-sort-select").assertExists()
        assertTrue(compose.onAllNodesWithTag("papers-group-select").fetchSemanticsNodes().isEmpty())
        assertTrue(compose.onAllNodesWithTag("papers-category-select").fetchSemanticsNodes().isEmpty())
        assertTrue(compose.onAllNodesWithText("Todos los grupos").fetchSemanticsNodes().isEmpty())
        assertTrue(compose.onAllNodesWithText("Todas las categorías").fetchSemanticsNodes().isEmpty())
        awaitText("Fecha de caducidad")

        compose.onNodeWithTag("papers-sort-select").performClick()
        compose.onNodeWithTag("papers-sort-category").performClick()
        awaitText("Orden de categoría")
    }

    @Test
    fun `search box filters the list ignoring accents and the clear button restores it`() {
        val otherId = "22222222-2222-4222-8222-222222222222"
        val api = FakePapersApi(
            initialDocuments = listOf(
                doc(
                    id = docId,
                    category = insurance,
                    subject = "Coche de Ana",
                    expiresOn = "2027-01-15",
                    daysLeft = 100,
                    expiryStatus = "ok",
                ),
                doc(
                    id = otherId,
                    category = dni,
                    subject = "Pasaporte de Ana",
                    expiresOn = null,
                    daysLeft = null,
                    expiryStatus = "none",
                    state = "pending",
                    numberLast4 = null,
                ),
            ),
        )
        render(api, eventsAvailable = false)

        awaitText("Coche de Ana")
        awaitText("Pasaporte de Ana")
        awaitText("Buscar documentos")

        compose.onNodeWithTag("papers-search").performTextInput("vehiculo")
        awaitGone("Pasaporte de Ana")
        assertTrue(compose.onAllNodesWithText("Coche de Ana").fetchSemanticsNodes().isNotEmpty())

        compose.onNodeWithTag("papers-search").performTextClearance()
        compose.onNodeWithTag("papers-search").performTextInput("pasaporte")
        awaitGone("Coche de Ana")
        assertTrue(compose.onAllNodesWithText("Pasaporte de Ana").fetchSemanticsNodes().isNotEmpty())

        compose.onNodeWithTag("papers-search").performTextClearance()
        awaitText("Coche de Ana")
        assertTrue(compose.onAllNodesWithText("Pasaporte de Ana").fetchSemanticsNodes().isNotEmpty())
    }

    @Test
    fun `tapping a row in the due soon block opens that document`() {
        val api = FakePapersApi(
            initialDocuments = listOf(
                doc(
                    id = docId,
                    category = insurance,
                    subject = "Coche de Ana",
                    expiresOn = "2027-01-15",
                    daysLeft = 5,
                    expiryStatus = "due_7",
                    bandDays = 7,
                ),
            ),
        )
        render(api, eventsAvailable = false)

        awaitText("Por vencer")
        compose.onNodeWithTag("due-soon-row-$docId").performClick()
        awaitText("Número o referencia")
        assertTrue(api.requests.contains(HttpMethod.Get to "/api/v1/papers/$docId"))
    }

    @Test
    fun `renewal keeps the number, reuses current files and keeps the old cycle in history`() {
        val auth = FakeAuthenticator()
        val store = newStore(auth, temp.newFolder("files-renew-keep"))
        val oldBytes = "dni-2024-photo".encodeToByteArray()
        val oldFile = runBlocking {
            store.add(
                docId,
                PaperAttachmentInput(PaperAttachmentMimes.JPEG, oldBytes, "dni-2024.jpg"),
            )
        }
        val api = FakePapersApi(
            initialDocuments = listOf(
                doc(
                    state = "pending",
                    expiresOn = "2027-01-15",
                    daysLeft = 100,
                    expiryStatus = "ok",
                    bandDays = null,
                    numberLast4 = "5678",
                ),
            ),
        )
        render(api, eventsAvailable = false, store = store)

        awaitText("Seguro de vehículo")
        compose.onNodeWithText("Seguro de vehículo").performClick()
        awaitText("Número o referencia")
        awaitText("dni-2024.jpg")
        compose.onNodeWithTag("paper-renew-button").performClick()
        awaitText("Paso 1 de 2")
        awaitText("Nueva fecha de caducidad")
        compose.onNodeWithText("Continuar").performClick()
        awaitText("Paso 2 de 2")
        awaitText("¿Cambia el número?")
        awaitText("Archivos de la renovación")
        awaitText("Archivos del ciclo anterior")
        compose.onNodeWithText("Confirmar renovación").performClick()

        compose.waitUntil(10_000) {
            runBlocking { store.listCycles(docId) }.isNotEmpty()
        }
        awaitGone("Paso 2 de 2")

        val renewals = api.requests.filter { it.second.endsWith("/renewal") }
        assertEquals(
            listOf(HttpMethod.Post, HttpMethod.Post),
            renewals.map { it.first },
        )
        val bodies = api.bodies.filter { it.first == "POST" && it.second.contains("\"action\"") }
        val finishBody = bodies.last().second
        assertTrue(finishBody.contains("\"action\":\"finish\""))
        assertTrue(finishBody.contains("\"expires_on\":\"2028-01-15\""))
        assertTrue(!finishBody.contains("\"number\""))

        val stored = runBlocking { store.listAttachments(docId) }
        assertEquals(2, stored.size)
        val historyFile = stored.single { it.cycleId == "c1" }
        val currentCopy = stored.single { it.cycleId == null }
        assertEquals(oldFile.attachmentId, historyFile.attachmentId)
        assertTrue(currentCopy.attachmentId != oldFile.attachmentId)
        assertEquals("dni-2024.jpg", currentCopy.originalName)
        assertTrue(runBlocking { store.readAttachment(historyFile.attachmentId) }.bytes.contentEquals(oldBytes))
        assertTrue(runBlocking { store.readAttachment(currentCopy.attachmentId) }.bytes.contentEquals(oldBytes))
        val cycle = runBlocking { store.listCycles(docId) }.single()
        assertEquals("c1", cycle.id)
        assertEquals("2027-01-15", cycle.expiresBefore)
        assertEquals("2028-01-15", cycle.expiresAfter)
        assertEquals("5678", cycle.numberLast4)
        assertTrue(cycle.finishedOn != null)

        awaitText("Ciclo 2027")
        awaitText("•••• 5678")
        awaitText("Archivos (1)")
        assertTrue(
            compose.onAllNodesWithText("dni-2024.jpg").fetchSemanticsNodes().size >= 2,
        )
    }

    @Test
    fun `renewal changes number, adds multiple files and deletes the old cycle files`() {
        val auth = FakeAuthenticator()
        val store = newStore(auth, temp.newFolder("files-renew-change"))
        val oldFile = runBlocking {
            store.add(
                docId,
                PaperAttachmentInput(PaperAttachmentMimes.JPEG, "old-card".encodeToByteArray(), "tarjeta-vieja.jpg"),
            )
        }
        val api = FakePapersApi(
            initialDocuments = listOf(
                doc(
                    state = "pending",
                    expiresOn = "2027-01-15",
                    daysLeft = 100,
                    expiryStatus = "ok",
                    bandDays = null,
                    numberLast4 = "4821",
                ),
            ),
        )
        render(api, eventsAvailable = false, store = store)

        awaitText("Seguro de vehículo")
        compose.onNodeWithText("Seguro de vehículo").performClick()
        awaitText("Número o referencia")
        compose.onNodeWithTag("paper-renew-button").performClick()
        awaitText("Paso 1 de 2")
        compose.onNodeWithText("Continuar").performClick()
        awaitText("Paso 2 de 2")

        compose.onNodeWithTag("paper-renewal-keep-number").assertIsSelected()
        compose.onNodeWithTag("paper-renewal-change-number").performScrollTo().performClick()
        compose.waitForIdle()
        compose.onNodeWithTag("paper-renewal-change-number").assertIsSelected()
        compose.onNodeWithTag("paper-renewal-number").performTextInput("4821 0934 7710 1190")
        compose.onNodeWithTag("paper-renewal-old-keep").assertIsSelected()
        compose.onNodeWithTag("paper-renewal-old-delete").performScrollTo().performClick()
        compose.waitForIdle()
        compose.onNodeWithTag("paper-renewal-old-delete").assertIsSelected()

        fun pickFile(content: String, name: String) {
            compose.onNodeWithTag("paper-renewal-file").performScrollTo().performClick()
            compose.waitForIdle()
            val launcher = shadowOf(compose.activity).nextStartedActivityForResult
            assertNotNull(launcher)
            assertEquals(Intent.ACTION_OPEN_DOCUMENT, launcher.intent.action)
            val pdf = content.encodeToByteArray()
            val uri = Uri.parse("content://com.example.provider/$name")
            shadowOf(compose.activity.contentResolver)
                .registerInputStream(uri, ByteArrayInputStream(pdf))
            compose.activity.activityResultRegistry.dispatchResult(
                launcher.requestCode,
                Activity.RESULT_OK,
                Intent().setData(uri),
            )
        }
        pickFile("%PDF-1.7\nfirst-renewal", "first")
        compose.waitUntil(10_000) {
            compose.onAllNodesWithTag("paper-renewal-remove-0", useUnmergedTree = true)
                .fetchSemanticsNodes().isNotEmpty()
        }
        pickFile("%PDF-1.7\nsecond-renewal", "second")
        compose.waitUntil(10_000) {
            compose.onAllNodesWithTag("paper-renewal-remove-1", useUnmergedTree = true)
                .fetchSemanticsNodes().isNotEmpty()
        }
        awaitText("Archivos nuevos (2)")
        awaitText("•••• 4821 → •••• 1190 (nuevo)")
        compose.onNodeWithText("Confirmar renovación").performClick()

        compose.waitUntil(10_000) {
            runBlocking { store.listCycles(docId) }.isNotEmpty()
        }
        awaitGone("Paso 2 de 2")
        compose.waitUntil(10_000) { api.documents.single().numberLast4 == "1190" }

        val finishBody = api.bodies.last { it.first == "POST" && it.second.contains("\"action\":\"finish\"") }.second
        assertTrue(finishBody.contains("\"number\":\"4821 0934 7710 1190\""))
        val stored = runBlocking { store.listAttachments(docId) }
        assertEquals(2, stored.size)
        assertTrue(stored.all { it.cycleId == null })
        assertTrue(stored.none { it.attachmentId == oldFile.attachmentId })
        assertTrue(stored.all { it.mime == PaperAttachmentMimes.PDF })
        awaitText("Archivos (2)")
        assertTrue(
            stored.any { runBlocking { store.readAttachment(it.attachmentId) }.bytes.contentEquals("%PDF-1.7\nfirst-renewal".encodeToByteArray()) },
        )
        assertTrue(
            stored.any { runBlocking { store.readAttachment(it.attachmentId) }.bytes.contentEquals("%PDF-1.7\nsecond-renewal".encodeToByteArray()) },
        )
        assertTrue(!File(store.rootDir, "$docId/${oldFile.attachmentId}.bin").exists())
        val cycle = runBlocking { store.listCycles(docId) }.single()
        assertEquals("4821", cycle.numberLast4)

        awaitText("•••• 1190")
        awaitText("Ciclo 2027")
        awaitText("•••• 4821")
        awaitText("Sin archivos guardados en este ciclo.")
    }

    @Test
    fun `in progress renewal finishes without starting again and cancel stays available`() {
        val auth = FakeAuthenticator()
        val store = newStore(auth, temp.newFolder("files-renew-inprogress"))
        val api = FakePapersApi(
            initialDocuments = listOf(
                doc(
                    state = "in_progress",
                    expiresOn = "2027-01-15",
                    daysLeft = 100,
                    expiryStatus = "ok",
                    bandDays = null,
                    numberLast4 = "678Z",
                ),
            ),
        )
        render(api, eventsAvailable = false, store = store)

        awaitText("Seguro de vehículo")
        compose.onNodeWithText("Seguro de vehículo").performClick()
        awaitText("Número o referencia")
        compose.onNodeWithTag("paper-renew-button").performClick()
        awaitText("Paso 1 de 2")
        compose.onNodeWithText("Continuar").performClick()
        awaitText("Paso 2 de 2")
        compose.onNodeWithText("Confirmar renovación").performClick()

        compose.waitUntil(10_000) {
            runBlocking { store.listCycles(docId) }.isNotEmpty()
        }
        val renewalBodies = api.bodies
            .filter { it.first == "POST" && it.second.contains("\"action\"") }
            .map { it.second }
        assertEquals(1, renewalBodies.size)
        assertTrue(renewalBodies.single().contains("\"action\":\"finish\""))
        assertTrue(runBlocking { store.listCycles(docId) }.single().finishedOn != null)
        awaitText("Ciclo 2027")
    }

    @Test
    fun `cancel on an in-progress renewal keeps the existing cancel action`() {
        val store = newStore(FakeAuthenticator(), temp.newFolder("files-renew-cancel"))
        val api = FakePapersApi(
            initialDocuments = listOf(doc(state = "in_progress", expiresOn = "2027-01-15")),
        )
        render(api, eventsAvailable = false, store = store)

        awaitText("Seguro de vehículo")
        compose.onNodeWithText("Seguro de vehículo").performClick()
        awaitText("Número o referencia")
        compose.onNodeWithTag("bottom-action-more").performClick()
        compose.waitForIdle()
        compose.onNodeWithText("Cancelar renovación").performClick()
        compose.waitUntil(10_000) {
            api.bodies.any { it.first == "POST" && it.second.contains("\"action\":\"cancel\"") }
        }
        compose.waitUntil(10_000) { api.documents.single().state == "pending" }
    }

    @Test
    fun `history renders saved cycles with their own files and deletes and views old files`() {
        val auth = FakeAuthenticator()
        val store = newStore(auth, temp.newFolder("files-history"))
        val oldIds = runBlocking {
            val current = store.add(
                docId,
                PaperAttachmentInput(PaperAttachmentMimes.JPEG, "current".encodeToByteArray(), "actual.jpg"),
            )
            val oldPhoto = store.addAll(
                docId,
                listOf(PaperAttachmentInput(PaperAttachmentMimes.JPEG, "old-photo".encodeToByteArray(), "viejo.jpg")),
                cycleId = "cycle-old",
            ).single()
            val oldQr = store.addAll(
                docId,
                listOf(
                    PaperAttachmentInput(
                        PaperAttachmentMimes.JPEG,
                        qrJpeg("https://example.com/old/7"),
                        "entrada.jpg",
                    ),
                ),
                cycleId = "cycle-old",
            ).single()
            store.saveRenewalCycle(
                docId,
                PaperRenewalCycleRecord(
                    id = "cycle-old",
                    documentId = docId,
                    expiresBefore = "2024-06-01",
                    expiresAfter = "2027-06-01",
                    startedOn = "2026-12-21",
                    finishedOn = "2026-12-21",
                    numberLast4 = "1190",
                ),
            )
            listOf(current.attachmentId, oldPhoto.attachmentId, oldQr.attachmentId)
        }
        val api = FakePapersApi(
            initialDocuments = listOf(
                doc(
                    state = "renewed",
                    expiresOn = "2027-06-01",
                    daysLeft = 100,
                    expiryStatus = "ok",
                    bandDays = null,
                    numberLast4 = "5678",
                ),
            ),
        )
        render(api, eventsAvailable = false, store = store)

        awaitText("Seguro de vehículo")
        compose.onNodeWithText("Seguro de vehículo").performClick()
        awaitText("Número o referencia")
        awaitText("Archivos (1)")
        awaitText("actual.jpg")
        awaitText("Ciclo 2024")
        awaitText("•••• 1190")
        awaitText("viejo.jpg")
        awaitText("entrada.jpg")
        compose.waitUntil(10_000) {
            compose.onAllNodesWithTag("paper-history-qr-${oldIds[2]}", useUnmergedTree = true)
                .fetchSemanticsNodes().isNotEmpty()
        }
        compose.onNodeWithTag("paper-history-qr-${oldIds[2]}", useUnmergedTree = true)
            .performScrollTo()
            .performClick()
        awaitText("Abrir enlace")
        compose.onNodeWithContentDescription("Cerrar").performClick()
        awaitGone("Abrir enlace")

        compose.onNodeWithTag("paper-history-delete-${oldIds[1]}", useUnmergedTree = true)
            .performScrollTo()
            .performClick()
        awaitText("¿Quitar este archivo?")
        compose.onNodeWithText("Quitar").performClick()
        compose.waitUntil(10_000) {
            runBlocking { store.listAttachments(docId) }.none { it.attachmentId == oldIds[1] }
        }
        awaitGone("viejo.jpg")
        awaitText("actual.jpg")

        compose.onNodeWithTag("paper-history-delete-${oldIds[2]}", useUnmergedTree = true)
            .performScrollTo()
            .performClick()
        awaitText("¿Quitar este archivo?")
        compose.onNodeWithText("Quitar").performClick()
        compose.waitUntil(10_000) {
            runBlocking { store.listAttachments(docId) }.none { it.attachmentId == oldIds[2] }
        }
        awaitGone("entrada.jpg")
        awaitText("Ciclo 2024")
        awaitText("Sin archivos guardados en este ciclo.")
        assertTrue(runBlocking { store.listAttachments(docId) }.single().cycleId == null)
    }

    @Test
    fun `deleting a document removes it on the server and deletes its local files`() {
        val auth = FakeAuthenticator()
        val store = newStore(auth, temp.newFolder("files-doc-delete"))
        runBlocking {
            store.add(docId, PaperAttachmentInput("image/jpeg", ByteArray(32) { 1 }, "foto.jpg"))
        }
        val api = FakePapersApi(initialDocuments = listOf(doc()))
        render(api, eventsAvailable = false, store = store)

        awaitText("Seguro de vehículo")
        compose.onNodeWithText("Seguro de vehículo").performClick()
        awaitText("Número o referencia")
        awaitText("foto.jpg")
        compose.onNodeWithTag("paper-detail-delete").performClick()
        awaitText("¿Borrar documento?")
        compose.onAllNodesWithText("Borrar").onLast().performClick()
        awaitText("Nuevo documento")
        compose.waitUntil(10_000) { api.documents.isEmpty() }
        compose.waitUntil(10_000) { runBlocking { store.listAttachments(docId) }.isEmpty() }
        assertTrue(api.requests.any { it.first == HttpMethod.Delete && it.second == "/api/v1/papers/$docId" })
    }

    @Test
    fun `list sync prunes orphans and a 404 on detail deletes that document's local files`() {
        val auth = FakeAuthenticator()
        val store = newStore(auth, temp.newFolder("files-404"))
        val orphan = "33333333-3333-4333-8333-333333333333"
        runBlocking {
            store.add(docId, PaperAttachmentInput("application/pdf", "%PDF-1.7".encodeToByteArray()))
            store.add(orphan, PaperAttachmentInput("image/jpeg", ByteArray(64) { 3 }, "old.jpg"))
        }
        val api = FakePapersApi(initialDocuments = listOf(doc()))
        api.hiddenDetailIds += docId
        render(api, eventsAvailable = false, store = store)

        awaitText("Seguro de vehículo")
        compose.waitUntil(10_000) {
            runBlocking { store.listAttachments(orphan) }.isEmpty()
        }
        assertTrue(runBlocking { store.listAttachments(docId) }.isNotEmpty())

        compose.onNodeWithText("Seguro de vehículo").performClick()
        awaitText("Ese elemento ya no existe.")
        compose.waitUntil(10_000) {
            runBlocking { store.listAttachments(docId) }.isEmpty()
        }
        assertTrue(api.requests.any { it.first == HttpMethod.Get && it.second.endsWith("/$docId") })
        assertTrue(runBlocking { store.listAttachments(orphan) }.isEmpty())
    }

    @Test
    fun `import files opens the picker, asks the passphrase and restores matching documents after unlock`() {
        val sourceStore = newStore(FakeAuthenticator(), temp.newFolder("files-import-src"))
        val otherDoc = "44444444-4444-4444-8444-444444444444"
        runBlocking {
            sourceStore.add(
                docId,
                PaperAttachmentInput(PaperAttachmentMimes.JPEG, "imported-photo".encodeToByteArray(), "imported.jpg"),
            )
            sourceStore.add(
                otherDoc,
                PaperAttachmentInput(PaperAttachmentMimes.PDF, "%PDF-1.7".encodeToByteArray()),
            )
        }
        val container = temp.newFile("export.papersx")
        runBlocking {
            PaperExportImport(sourceStore).export("correct horse battery") { FileOutputStream(container) }
        }
        val crypto = FakeUnlockableCrypto()
        val auth = FakeAuthenticator()
        val targetStore = PaperAttachmentStore(
            filesDir = temp.newFolder("files-import-dst"),
            crypto = crypto,
            authenticator = auth,
        )
        val api = FakePapersApi(initialDocuments = listOf(doc()))
        render(api, eventsAvailable = false, store = targetStore)

        awaitText("Seguro de vehículo")
        compose.onNodeWithContentDescription("Más acciones").performClick()
        awaitText("Restaurar copia cifrada")
        compose.onNodeWithText("Restaurar copia cifrada").performClick()
        awaitText("Elegir copia")
        compose.onNodeWithText("Elegir copia").performClick()
        compose.waitForIdle()
        val launcher = shadowOf(compose.activity).nextStartedActivityForResult
        assertNotNull(launcher)
        assertEquals(Intent.ACTION_OPEN_DOCUMENT, launcher.intent.action)
        assertTrue(launcher.intent.flags and Intent.FLAG_GRANT_READ_URI_PERMISSION != 0)
        val promptsBefore = crypto.prompts
        compose.activity.activityResultRegistry.dispatchResult(
            launcher.requestCode,
            Activity.RESULT_OK,
            Intent().setData(Uri.fromFile(container)),
        )

        awaitText("Frase de paso de la copia")
        compose.onAllNodes(hasSetTextAction()).onLast().performTextInput("correct horse battery")
        compose.onNodeWithText("Restaurar").performClick()

        awaitText("Archivos restaurados: 1")
        awaitText("Archivos sin documento visible (omitidos): 1")
        awaitText("Copia restaurada parcialmente")
        compose.onNodeWithTag("paper-import-result-partial").assertExists()
        assertEquals(promptsBefore + 1, crypto.prompts)
        val stored = runBlocking { targetStore.listAttachments(docId) }
        assertEquals(1, stored.size)
        assertEquals("imported.jpg", stored.single().originalName)
        assertEquals(
            "imported-photo",
            runBlocking { targetStore.readAttachment(stored.single().attachmentId) }.bytes.decodeToString(),
        )
        assertTrue(runBlocking { targetStore.listAttachments(otherDoc) }.isEmpty())
        assertTrue(api.requests.none { it.second.contains("file", ignoreCase = true) })
    }

    @Test
    fun `failed import shows a failure card and retry asks for the passphrase again`() {
        val sourceStore = newStore(FakeAuthenticator(), temp.newFolder("files-import-error-src"))
        runBlocking {
            sourceStore.add(
                docId,
                PaperAttachmentInput(PaperAttachmentMimes.JPEG, "photo".encodeToByteArray(), "photo.jpg"),
            )
        }
        val container = temp.newFile("export-error.papersx")
        runBlocking {
            PaperExportImport(sourceStore).export("correct horse battery") { FileOutputStream(container) }
        }
        val targetStore = PaperAttachmentStore(
            filesDir = temp.newFolder("files-import-error-dst"),
            crypto = FakeUnlockableCrypto(),
            authenticator = FakeAuthenticator(),
        )
        val api = FakePapersApi(initialDocuments = listOf(doc()))
        render(api, eventsAvailable = false, store = targetStore)

        awaitText("Seguro de vehículo")
        compose.onNodeWithContentDescription("Más acciones").performClick()
        awaitText("Restaurar copia cifrada")
        compose.onNodeWithText("Restaurar copia cifrada").performClick()
        awaitText("Elegir copia")
        compose.onNodeWithText("Elegir copia").performClick()
        compose.waitForIdle()
        val launcher = shadowOf(compose.activity).nextStartedActivityForResult
        assertNotNull(launcher)
        compose.activity.activityResultRegistry.dispatchResult(
            launcher.requestCode,
            Activity.RESULT_OK,
            Intent().setData(Uri.fromFile(container)),
        )

        awaitText("Frase de paso de la copia")
        compose.onAllNodes(hasSetTextAction()).onLast().performTextInput("wrong passphrase here")
        compose.onNodeWithText("Restaurar").performClick()

        awaitText("No se pudo restaurar la copia")
        awaitText(AppStrings.es.paperExportErrorPassphrase)
        compose.onNodeWithTag("paper-import-result-failure").assertExists()
        compose.onNodeWithTag("paper-import-retry").performClick()
        awaitText("Frase de paso de la copia")
        assertTrue(runBlocking { targetStore.listAttachments(docId) }.isEmpty())
    }

    @Test
    fun `view selector navigates the catalogue folders and remembers the opened path`() {
        val api = FakePapersApi(
            initialDocuments = listOf(
                doc(
                    id = docId,
                    category = insurance,
                    daysLeft = 20,
                    expiryStatus = "due_30",
                    bandDays = 30,
                ),
                doc(
                    id = "22222222-2222-4222-8222-222222222222",
                    category = dni,
                    subject = null,
                    expiresOn = null,
                    daysLeft = null,
                    expiryStatus = "none",
                    state = "pending",
                    numberLast4 = null,
                ),
            ),
        )
        val saved = mutableListOf<PaperViewPreference>()
        render(api, eventsAvailable = false, onViewPreferenceChange = { saved += it })

        awaitText("Seguro de vehículo")
        awaitText("Todos")
        awaitText("Por categoría")
        compose.onNodeWithText("Por categoría").performClick()

        awaitText("Documentos: 1")
        assertTrue(compose.onAllNodesWithText("Personal", substring = true).fetchSemanticsNodes().isNotEmpty())
        assertEquals(PaperViewPreference(PaperViewMode.FOLDERS), saved.last())

        compose.onNodeWithText("Vehículo", substring = true).performClick()
        awaitGone("Personal")
        assertTrue(compose.onAllNodesWithText("Seguro de vehículo", substring = true).fetchSemanticsNodes().isNotEmpty())
        assertEquals(PaperViewPreference(PaperViewMode.FOLDERS, "vehicle"), saved.last())

        compose.onNodeWithText("Seguro de vehículo", substring = true).performClick()
        awaitText("Coche de Ana")
        assertEquals(
            PaperViewPreference(PaperViewMode.FOLDERS, "vehicle", "vehicle.insurance"),
            saved.last(),
        )

        // Back to the group from the breadcrumb, then to the root.
        compose.onAllNodesWithText("Vehículo").onFirst().performClick()
        awaitGone("Coche de Ana")
        assertTrue(compose.onAllNodesWithText("Seguro de vehículo", substring = true).fetchSemanticsNodes().isNotEmpty())
        assertEquals(PaperViewPreference(PaperViewMode.FOLDERS, "vehicle"), saved.last())

        compose.onAllNodesWithText("Por categoría").onFirst().performClick()
        awaitText("Personal", substring = true)
        assertTrue(compose.onAllNodesWithText("Coche de Ana").fetchSemanticsNodes().isEmpty())
        assertEquals(PaperViewPreference(PaperViewMode.FOLDERS), saved.last())

        compose.onNodeWithText("Todos").performClick()
        awaitText("Por vencer")
        assertEquals(PaperViewPreference(PaperViewMode.ALL), saved.last())
    }

    @Test
    fun `restores the remembered folder and opens the category rows`() {
        val api = FakePapersApi(
            initialDocuments = listOf(doc(id = docId, category = insurance)),
        )
        render(
            api,
            eventsAvailable = false,
            initialViewPreference = PaperViewPreference(
                PaperViewMode.FOLDERS,
                "vehicle",
                "vehicle.insurance",
            ),
        )
        awaitText("Coche de Ana")
        awaitText("Seguro de vehículo")
        assertTrue(compose.onAllNodesWithText("Por vencer").fetchSemanticsNodes().isEmpty())
        assertTrue(compose.onAllNodesWithText("Vehículo").fetchSemanticsNodes().isNotEmpty())
    }

    @Test
    fun `shows a clear empty state for an empty category folder`() {
        val api = FakePapersApi(
            initialDocuments = listOf(doc(id = docId, category = insurance)),
        )
        render(
            api,
            eventsAvailable = false,
            initialViewPreference = PaperViewPreference(
                PaperViewMode.FOLDERS,
                "personal",
                "personal.dni",
            ),
        )
        awaitText("No hay documentos en esta categoría.")
        assertTrue(compose.onAllNodesWithText("Coche de Ana").fetchSemanticsNodes().isEmpty())
    }

    @Test
    fun `an unknown or mismatched stored folder falls back to All`() {
        val api = FakePapersApi(
            initialDocuments = listOf(doc(id = docId, category = insurance, daysLeft = 20, expiryStatus = "due_30")),
        )
        val saved = mutableListOf<PaperViewPreference>()
        render(
            api,
            eventsAvailable = false,
            initialViewPreference = PaperViewPreference(
                PaperViewMode.FOLDERS,
                "vehicle",
                "personal.dni",
            ),
            onViewPreferenceChange = { saved += it },
        )
        awaitText("Por vencer")
        awaitText("Coche de Ana")
        compose.waitUntil(10_000) { saved.isNotEmpty() }
        assertEquals(PaperViewPreference(PaperViewMode.ALL), saved.last())
    }

    @Test
    fun `create form buffers picked files and stores them under the new document`() {
        val auth = FakeAuthenticator()
        val store = newStore(auth, temp.newFolder("files-create-attach"))
        val api = FakePapersApi()
        render(api, eventsAvailable = false, store = store)

        awaitText("Nuevo documento")
        compose.onNodeWithText("Nuevo documento").performClick()
        awaitText("Crear documento")
        compose.onNodeWithText("Elegir una categoría").performClick()
        compose.waitForIdle()
        compose.onNodeWithTag("paper-category-search").performTextInput("dni")
        awaitText("DNI")
        compose.onNodeWithTag("paper-category-personal.dni").performScrollTo().performClick()
        compose.waitForIdle()

        compose.onNodeWithText("Elegir archivo").performScrollTo().performClick()
        compose.waitForIdle()
        val launcher = shadowOf(compose.activity).nextStartedActivityForResult
        assertNotNull(launcher)
        assertEquals(Intent.ACTION_OPEN_DOCUMENT, launcher.intent.action)
        val pdf = "%PDF-1.7\npending-create".encodeToByteArray()
        val uri = Uri.parse("content://com.example.provider/pending-create")
        shadowOf(compose.activity.contentResolver)
            .registerInputStream(uri, ByteArrayInputStream(pdf))
        compose.activity.activityResultRegistry.dispatchResult(
            launcher.requestCode,
            Activity.RESULT_OK,
            Intent().setData(uri),
        )
        awaitText("PDF")
        assertTrue(compose.onAllNodesWithText("${pdf.size} B").fetchSemanticsNodes().isNotEmpty())

        compose.onNodeWithText("Crear documento").performClick()
        compose.waitUntil(10_000) {
            runBlocking { store.listAttachments(docId) }.isNotEmpty()
        }
        val stored = runBlocking { store.listAttachments(docId) }.single()
        assertEquals("application/pdf", stored.mime)
        assertEquals(pdf.size.toLong(), stored.size)
        assertTrue(
            runBlocking { store.readAttachment(stored.attachmentId) }.bytes.contentEquals(pdf),
        )
        assertTrue(api.requests.any { it.first == HttpMethod.Post && it.second == "/api/v1/papers" })
        awaitText("Número o referencia")
        compose.onNodeWithTag("papers-detail").assertExists()
        awaitText("Editar")
        awaitText("Archivos (1)")
    }

    @Test
    fun `failed create keeps picked files in the form`() {
        val auth = FakeAuthenticator()
        val store = newStore(auth, temp.newFolder("files-create-fail"))
        val api = FakePapersApi()
        api.failCreate = true
        render(api, eventsAvailable = false, store = store)

        awaitText("Nuevo documento")
        compose.onNodeWithText("Nuevo documento").performClick()
        awaitText("Crear documento")
        compose.onNodeWithText("Elegir una categoría").performClick()
        compose.waitForIdle()
        compose.onNodeWithTag("paper-category-search").performTextInput("dni")
        awaitText("DNI")
        compose.onNodeWithTag("paper-category-personal.dni").performScrollTo().performClick()
        compose.waitForIdle()

        compose.onNodeWithText("Elegir archivo").performScrollTo().performClick()
        compose.waitForIdle()
        val launcher = shadowOf(compose.activity).nextStartedActivityForResult
        val pdf = "%PDF-1.7\nkeep-me".encodeToByteArray()
        val uri = Uri.parse("content://com.example.provider/keep-me")
        shadowOf(compose.activity.contentResolver)
            .registerInputStream(uri, ByteArrayInputStream(pdf))
        compose.activity.activityResultRegistry.dispatchResult(
            launcher.requestCode,
            Activity.RESULT_OK,
            Intent().setData(uri),
        )
        awaitText("PDF")

        compose.onNodeWithText("Crear documento").performClick()
        awaitText("El módulo no está disponible.")
        awaitText("PDF")
        assertTrue(compose.onAllNodesWithText("Crear documento").fetchSemanticsNodes().isNotEmpty())
        assertTrue(runBlocking { store.listAttachments(docId) }.isEmpty())
        compose.onNodeWithTag("papers-form").assertExists()
        assertTrue(compose.onAllNodesWithTag("papers-detail").fetchSemanticsNodes().isEmpty())
        assertTrue(compose.onAllNodesWithText("Editar").fetchSemanticsNodes().isEmpty())
    }

    @Test
    fun `successful create opens the saved document detail with the saved data and refreshed list`() {
        val api = FakePapersApi()
        render(api, eventsAvailable = false)

        awaitText("Nuevo documento")
        compose.onNodeWithText("Nuevo documento").performClick()
        awaitText("Crear documento")
        compose.onNodeWithText("Elegir una categoría").performClick()
        compose.waitForIdle()
        compose.onNodeWithTag("paper-category-search").performTextInput("dni")
        awaitText("DNI")
        compose.onNodeWithTag("paper-category-personal.dni").performScrollTo().performClick()
        compose.waitForIdle()
        compose.onNodeWithTag("paper-title").performScrollTo().performTextInput("DNI de Ana")

        compose.onNodeWithText("Crear documento").performClick()
        compose.waitUntil(10_000) {
            compose.onAllNodesWithTag("papers-detail").fetchSemanticsNodes().isNotEmpty()
        }
        awaitText("Editar")
        awaitText("DNI de Ana")
        awaitText("DNI")
        compose.onNodeWithTag("papers-detail").assertExists()
        assertTrue(compose.onAllNodesWithTag("papers-form").fetchSemanticsNodes().isEmpty())
        assertTrue(compose.onAllNodesWithTag("papers-list").fetchSemanticsNodes().isEmpty())
        assertTrue(compose.onAllNodesWithText("Crear documento").fetchSemanticsNodes().isEmpty())
        compose.waitUntil(10_000) {
            api.requests.count {
                it.first == HttpMethod.Get && it.second == "/api/v1/papers"
            } >= 2
        }
    }

    @Test
    fun `successful edit opens the saved document detail with the updated data`() {
        val api = FakePapersApi(initialDocuments = listOf(doc(title = "Seguro viejo")))
        render(api, eventsAvailable = false)

        awaitText("Seguro viejo")
        compose.onNodeWithText("Seguro viejo").performClick()
        awaitText("Número o referencia")
        compose.onNodeWithTag("papers-detail").assertExists()
        compose.onNodeWithText("Editar").performClick()
        awaitText("Editar documento")
        compose.onNodeWithTag("papers-form").assertExists()
        compose.onNodeWithTag("paper-title").performScrollTo().performTextClearance()
        compose.onNodeWithTag("paper-title").performTextInput("Seguro nuevo")
        compose.onNodeWithText("Guardar cambios").performClick()

        compose.waitUntil(10_000) {
            compose.onAllNodesWithTag("papers-detail").fetchSemanticsNodes().isNotEmpty()
        }
        awaitText("Seguro nuevo")
        awaitText("Editar")
        compose.onNodeWithTag("papers-detail").assertExists()
        assertTrue(compose.onAllNodesWithTag("papers-form").fetchSemanticsNodes().isEmpty())
        assertTrue(compose.onAllNodesWithTag("papers-list").fetchSemanticsNodes().isEmpty())
        assertTrue(compose.onAllNodesWithText("Guardar cambios").fetchSemanticsNodes().isEmpty())
        assertTrue(compose.onAllNodesWithText("Seguro viejo").fetchSemanticsNodes().isEmpty())
        assertTrue(
            api.bodies.any {
                it.first == "PATCH" && it.second.contains("\"title\":\"Seguro nuevo\"")
            },
        )
        compose.waitUntil(10_000) {
            api.requests.count {
                it.first == HttpMethod.Get && it.second == "/api/v1/papers"
            } >= 2
        }
    }

    @Test
    fun `failed edit stays on the form with the error and the edited values`() {
        val api = FakePapersApi(initialDocuments = listOf(doc(title = "Seguro viejo")))
        api.failUpdate = true
        render(api, eventsAvailable = false)

        awaitText("Seguro viejo")
        compose.onNodeWithText("Seguro viejo").performClick()
        awaitText("Número o referencia")
        compose.onNodeWithText("Editar").performClick()
        awaitText("Editar documento")
        compose.onNodeWithTag("paper-title").performScrollTo().performTextClearance()
        compose.onNodeWithTag("paper-title").performTextInput("Seguro nuevo")
        compose.onNodeWithText("Guardar cambios").performClick()

        awaitText("El módulo no está disponible.")
        compose.onNodeWithTag("papers-form").assertExists()
        // The form is a bottom sheet over the detail, so the detail stays composed underneath.
        compose.onNodeWithTag("papers-detail").assertExists()
        compose.onNodeWithText("Guardar cambios").assertExists()
        assertTrue(compose.onAllNodesWithText("Seguro nuevo").fetchSemanticsNodes().isNotEmpty())
        assertEquals(
            1,
            api.requests.count { it.first == HttpMethod.Get && it.second == "/api/v1/papers" },
        )
    }

    @Test
    fun `saving a document clears a previous detail error`() {
        val api = FakePapersApi(initialDocuments = listOf(doc(title = "Oculto")))
        api.hiddenDetailIds += docId
        render(api, eventsAvailable = false)

        awaitText("Oculto")
        compose.onNodeWithText("Oculto").performClick()
        awaitText("Ese elemento ya no existe.")
        compose.onNodeWithContentDescription("Atrás").performClick()
        awaitText("Nuevo documento")
        compose.onNodeWithText("Nuevo documento").performClick()
        awaitText("Crear documento")
        compose.onNodeWithText("Elegir una categoría").performClick()
        compose.waitForIdle()
        compose.onNodeWithTag("paper-category-search").performTextInput("dni")
        awaitText("DNI")
        compose.onNodeWithTag("paper-category-personal.dni").performScrollTo().performClick()
        compose.waitForIdle()
        compose.onNodeWithText("Crear documento").performClick()

        compose.waitUntil(10_000) {
            compose.onAllNodesWithTag("papers-detail").fetchSemanticsNodes().isNotEmpty()
        }
        awaitText("Editar")
        assertTrue(
            compose.onAllNodesWithText("Ese elemento ya no existe.").fetchSemanticsNodes().isEmpty(),
        )
    }

    @Test
    fun `restoring a foreign file shows the actionable backup error without asking the passphrase`() {
        val auth = FakeAuthenticator()
        val store = newStore(auth, temp.newFolder("files-foreign"))
        val api = FakePapersApi()
        render(api, eventsAvailable = false, store = store)

        awaitText("Nuevo documento")
        compose.onNodeWithContentDescription("Más acciones").performClick()
        awaitText("Restaurar copia cifrada")
        compose.onNodeWithText("Restaurar copia cifrada").performClick()
        awaitText("Elegir copia")
        compose.onNodeWithText("Elegir copia").performClick()
        compose.waitForIdle()
        val launcher = shadowOf(compose.activity).nextStartedActivityForResult
        assertNotNull(launcher)
        val uri = Uri.parse("content://com.example.provider/foreign-file")
        shadowOf(compose.activity.contentResolver)
            .registerInputStream(uri, ByteArrayInputStream("%PDF-1.7\nforeign".encodeToByteArray()))
        compose.activity.activityResultRegistry.dispatchResult(
            launcher.requestCode,
            Activity.RESULT_OK,
            Intent().setData(uri),
        )

        awaitText("Este archivo no es una copia de seguridad cifrada de Papeles", substring = true)
        assertTrue(
            compose.onAllNodesWithText("Frase de paso de la copia").fetchSemanticsNodes().isEmpty(),
        )
    }

    @Test
    fun `create keeps the document and shows the attachment error when saving files fails`() {
        val crypto = FakeUnlockableCrypto()
        val auth = FakeAuthenticator()
        var sequence = 0
        val store = PaperAttachmentStore(
            filesDir = temp.newFolder("files-create-attach-fail"),
            crypto = crypto,
            authenticator = auth,
            newAttachmentId = { "att-${++sequence}" },
        )
        val api = FakePapersApi()
        render(api, eventsAvailable = false, store = store)

        awaitText("Nuevo documento")
        compose.onNodeWithText("Nuevo documento").performClick()
        awaitText("Crear documento")
        compose.onNodeWithText("Elegir una categoría").performClick()
        compose.waitForIdle()
        compose.onNodeWithTag("paper-category-search").performTextInput("dni")
        awaitText("DNI")
        compose.onNodeWithTag("paper-category-personal.dni").performScrollTo().performClick()
        compose.waitForIdle()

        compose.onNodeWithText("Elegir archivo").performScrollTo().performClick()
        compose.waitForIdle()
        val launcher = shadowOf(compose.activity).nextStartedActivityForResult
        val pdf = "%PDF-1.7\nlater-fail".encodeToByteArray()
        val uri = Uri.parse("content://com.example.provider/later-fail")
        shadowOf(compose.activity.contentResolver)
            .registerInputStream(uri, ByteArrayInputStream(pdf))
        compose.activity.activityResultRegistry.dispatchResult(
            launcher.requestCode,
            Activity.RESULT_OK,
            Intent().setData(uri),
        )
        awaitText("PDF")
        crypto.failure = com.rferic.zero27apps.papers.local.PaperAttachmentError.WRITE_FAILED

        compose.onNodeWithText("Crear documento").performClick()
        awaitText("No se pudo guardar el archivo")
        awaitText("Número o referencia")
        assertTrue(api.requests.any { it.first == HttpMethod.Post && it.second == "/api/v1/papers" })
    }

    private fun qrJpeg(content: String): ByteArray {
        val qr = PaperQrGenerator.render(content, 512) ?: error("QR generation failed")
        val jpeg = ByteArrayOutputStream().also {
            assertTrue(qr.compress(android.graphics.Bitmap.CompressFormat.JPEG, 95, it))
        }.toByteArray()
        qr.recycle()
        return jpeg
    }

    @Test
    fun `list shows the QR button only for documents with a detected QR and opens the shared viewer`() {
        val auth = FakeAuthenticator()
        val store = newStore(auth, temp.newFolder("files-list-qr"))
        val otherId = "22222222-2222-4222-8222-222222222222"
        runBlocking {
            val added = store.add(
                docId,
                PaperAttachmentInput(PaperAttachmentMimes.JPEG, qrJpeg("https://example.com/ticket/42"), "entrada.jpg"),
            )
            assertTrue(added.qr)
            val plain = store.add(
                otherId,
                PaperAttachmentInput(PaperAttachmentMimes.JPEG, ByteArray(64) { 3 }, "foto.jpg"),
            )
            assertTrue(!plain.qr)
        }
        val api = FakePapersApi(
            initialDocuments = listOf(
                doc(id = docId, title = "Tarjeta de embarque", subject = "Vuelo MAD a LIS"),
                doc(
                    id = otherId,
                    category = dni,
                    title = "DNI",
                    subject = null,
                    expiresOn = null,
                    daysLeft = null,
                    expiryStatus = "none",
                    state = "pending",
                    numberLast4 = null,
                ),
            ),
        )
        render(api, eventsAvailable = false, store = store)

        awaitText("Tarjeta de embarque")
        compose.onNodeWithTag("paper-qr-button-$docId", useUnmergedTree = true).assertExists()
        assertTrue(
            compose.onAllNodesWithTag("paper-qr-button-$otherId", useUnmergedTree = true)
                .fetchSemanticsNodes().isEmpty(),
        )
        compose.onNodeWithTag("paper-qr-button-$docId", useUnmergedTree = true).performClick()
        awaitText("Abrir enlace")
        compose.onNodeWithText("Abrir archivo").assertExists()
        compose.onNodeWithText("QR detectado").assertExists()
        compose.onNodeWithTag("paper-qr-open-file-icon", useUnmergedTree = true).assertExists()
        compose.onNodeWithTag("paper-qr-view-full-icon", useUnmergedTree = true).assertExists()
        compose.onNodeWithTag("paper-qr-copy-icon", useUnmergedTree = true).assertExists()
        assertTrue(
            compose.onAllNodesWithText("Tarjeta de embarque").fetchSemanticsNodes().isNotEmpty(),
        )
        compose.onNodeWithText("Editar").performClick()
        awaitText("Editar documento")
        awaitText("Nombre del documento")
    }

    @Test
    fun `QR viewer from the list switches files and opens the detail from a file without QR`() {
        val auth = FakeAuthenticator()
        val store = newStore(auth, temp.newFolder("files-list-qr-switch"))
        val ids = runBlocking {
            val qr = store.add(
                docId,
                PaperAttachmentInput(PaperAttachmentMimes.JPEG, qrJpeg("https://example.com/ticket/42"), "entrada.jpg"),
            )
            assertTrue(qr.qr)
            val pdf = store.add(
                docId,
                PaperAttachmentInput(PaperAttachmentMimes.PDF, "%PDF-1.7".encodeToByteArray(), "mapa.pdf"),
            )
            listOf(qr.attachmentId, pdf.attachmentId)
        }
        val api = FakePapersApi(
            initialDocuments = listOf(doc(id = docId, title = "Entrada concierto", subject = "Sala Demo")),
        )
        render(api, eventsAvailable = false, store = store)

        awaitText("Entrada concierto")
        compose.onNodeWithTag("paper-qr-button-$docId", useUnmergedTree = true).performClick()
        awaitText("Abrir enlace")
        compose.onNodeWithText("Archivo 1 de 2").assertExists()
        compose.onNodeWithTag("paper-qr-file-${ids[1]}").performClick()
        awaitText("Este archivo no tiene QR")
        compose.onNodeWithText("Abrir archivo").assertExists()
        compose.onNodeWithTag("paper-qr-no-qr-open-file-icon", useUnmergedTree = true).assertExists()
        compose.onNodeWithText("Ir a la ficha").performClick()
        awaitText("Número o referencia")
        assertTrue(api.requests.contains(HttpMethod.Get to "/api/v1/papers/$docId"))
    }

    @Test
    fun `detail attachment QR chip opens the same viewer with the document header`() {
        val auth = FakeAuthenticator()
        val store = newStore(auth, temp.newFolder("files-detail-qr"))
        runBlocking {
            store.add(
                docId,
                PaperAttachmentInput(PaperAttachmentMimes.JPEG, qrJpeg("https://example.com/ticket/42"), "entrada.jpg"),
            )
        }
        val api = FakePapersApi(initialDocuments = listOf(doc(id = docId, title = "Seguro del coche")))
        render(api, eventsAvailable = false, store = store)

        awaitText("Seguro del coche")
        compose.onNodeWithText("Seguro del coche").performClick()
        awaitText("Número o referencia")
        compose.waitUntil(10_000) {
            compose.onAllNodesWithContentDescription("Acciones QR").fetchSemanticsNodes().isNotEmpty()
        }
        compose.onNodeWithTag("paper-attachment-qr-att-1", useUnmergedTree = true).performClick()
        awaitText("Abrir enlace")
        compose.onNodeWithText("Abrir archivo").assertExists()
        compose.onNodeWithTag("paper-qr-open-file-icon", useUnmergedTree = true).assertExists()
        compose.onNodeWithTag("paper-qr-view-full-icon", useUnmergedTree = true).assertExists()
        compose.onNodeWithTag("paper-qr-copy-icon", useUnmergedTree = true).assertExists()
        assertTrue(
            compose.onAllNodesWithText("Seguro del coche").fetchSemanticsNodes().isNotEmpty(),
        )
        assertTrue(compose.onAllNodesWithText("Editar").fetchSemanticsNodes().isNotEmpty())
    }

    @Test
    fun `form shows the option A wording and sends the document title`() {
        val api = FakePapersApi()
        render(api, eventsAvailable = false)

        awaitText("Nuevo documento")
        compose.onNodeWithText("Nuevo documento").performClick()
        awaitText("Crear documento")
        awaitText("Nombre del documento")
        awaitText("¿De quién o de qué es?")
        awaitText("¿Quién lo emite?")
        awaitText("Número o referencia")
        assertTrue(
            compose.onAllNodesWithText(
                "Se muestra en la lista. Si lo dejas vacío, se usa el nombre de la categoría.",
                substring = true,
            ).fetchSemanticsNodes().isNotEmpty(),
        )
        compose.onNodeWithText("Elegir una categoría").performClick()
        compose.waitForIdle()
        compose.onNodeWithTag("paper-category-search").performTextInput("dni")
        awaitText("DNI")
        compose.onNodeWithTag("paper-category-personal.dni").performScrollTo().performClick()
        compose.waitForIdle()
        compose.onNodeWithTag("paper-title").performScrollTo().performTextInput("DNI de Ana")
        compose.onNodeWithTag("paper-subject").performScrollTo().performTextInput("Ana")
        compose.onNodeWithTag("paper-issuer").performScrollTo().performTextInput("Gobierno")
        compose.onNodeWithText("Crear documento").performClick()
        compose.waitUntil(10_000) {
            api.bodies.any { it.first == "POST" && it.second.contains("\"title\":\"DNI de Ana\"") }
        }
        val body = api.bodies.first { it.first == "POST" }.second
        assertTrue(body.contains("\"subject\":\"Ana\""))
        assertTrue(body.contains("\"issuer\":\"Gobierno\""))
    }

    @Test
    fun `pending create attachments detect their QR automatically when the document is saved`() {
        val auth = FakeAuthenticator()
        val store = newStore(auth, temp.newFolder("files-create-qr"))
        val api = FakePapersApi()
        render(api, eventsAvailable = false, store = store)

        awaitText("Nuevo documento")
        compose.onNodeWithText("Nuevo documento").performClick()
        awaitText("Crear documento")
        compose.onNodeWithText("Elegir una categoría").performClick()
        compose.waitForIdle()
        compose.onNodeWithTag("paper-category-search").performTextInput("dni")
        awaitText("DNI")
        compose.onNodeWithTag("paper-category-personal.dni").performScrollTo().performClick()
        compose.waitForIdle()

        compose.onNodeWithText("Elegir archivo").performScrollTo().performClick()
        compose.waitForIdle()
        val launcher = shadowOf(compose.activity).nextStartedActivityForResult
        assertNotNull(launcher)
        val uri = Uri.parse("content://com.example.provider/pending-qr")
        shadowOf(compose.activity.contentResolver)
            .registerInputStream(uri, ByteArrayInputStream(qrJpeg("https://example.com/ticket/7")))
        compose.activity.activityResultRegistry.dispatchResult(
            launcher.requestCode,
            Activity.RESULT_OK,
            Intent().setData(uri),
        )
        awaitText("Foto")
        compose.onNodeWithText("Crear documento").performClick()
        compose.waitUntil(10_000) {
            runBlocking { store.listAttachments(docId) }.isNotEmpty()
        }
        val stored = runBlocking { store.listAttachments(docId) }.single()
        assertTrue(stored.qr)
        assertTrue(compose.onAllNodesWithText("Es tipo QR").fetchSemanticsNodes().isEmpty())
    }

    @Test
    fun `detail and list show the title with issuer as a secondary fact`() {
        val api = FakePapersApi(
            initialDocuments = listOf(
                doc(id = docId, title = "Seguro del coche", subject = "Coche de Ana")
                    .copy(issuer = "Mapfre"),
            ),
        )
        render(api, eventsAvailable = false)

        awaitText("Seguro del coche")
        compose.onNodeWithText("Seguro del coche").performClick()
        awaitText("Número o referencia")
        awaitText("Coche de Ana")
        awaitText("¿Quién lo emite?")
        awaitText("Mapfre")
    }

    @Test
    fun `search box matches the document title`() {
        val otherId = "22222222-2222-4222-8222-222222222222"
        val api = FakePapersApi(
            initialDocuments = listOf(
                doc(
                    id = docId,
                    category = insurance,
                    title = "Visa Oro",
                    subject = "Ana",
                    expiresOn = "2027-01-15",
                    daysLeft = 100,
                    expiryStatus = "ok",
                ),
                doc(
                    id = otherId,
                    category = dni,
                    title = "Poliza coche",
                    subject = "Coche de Ana",
                    expiresOn = null,
                    daysLeft = null,
                    expiryStatus = "none",
                    state = "pending",
                    numberLast4 = null,
                ),
            ),
        )
        render(api, eventsAvailable = false)

        awaitText("Visa Oro")
        awaitText("Poliza coche")
        compose.onNodeWithTag("papers-search").performTextInput("visa")
        awaitGone("Poliza coche")
        assertTrue(compose.onAllNodesWithText("Visa Oro").fetchSemanticsNodes().isNotEmpty())
        compose.onNodeWithTag("papers-search").performTextClearance()
        compose.onNodeWithTag("papers-search").performTextInput("poliza")
        awaitGone("Visa Oro")
        assertTrue(compose.onAllNodesWithText("Poliza coche").fetchSemanticsNodes().isNotEmpty())
    }

    @Test
    fun `dirty document form asks before discarding changes`() {
        val api = FakePapersApi(initialDocuments = listOf(doc(title = "Oculto")))
        render(api, eventsAvailable = false)
        awaitText("Nuevo documento")
        compose.onNodeWithText("Nuevo documento").performClick()
        awaitText("Crear documento")
        compose.onNodeWithText("Elegir una categoría").performClick()
        compose.waitForIdle()
        compose.onNodeWithTag("paper-category-search").performTextInput("dni")
        awaitText("DNI")
        compose.onNodeWithTag("paper-category-personal.dni").performScrollTo().performClick()
        compose.waitForIdle()
        compose.onNodeWithTag("paper-title").performScrollTo().performTextInput("Borrador")

        compose.onNodeWithTag("sheet-cancel").performClick()
        awaitText("¿Descartar cambios?")
        compose.onNodeWithTag("sheet-discard-keep").performClick()
        compose.onNodeWithTag("papers-form").assertExists()

        Espresso.pressBack()
        awaitText("¿Descartar cambios?")
        compose.onNodeWithTag("sheet-discard-confirm").performClick()
        compose.waitUntil(10_000) {
            compose.onAllNodesWithTag("papers-form").fetchSemanticsNodes().isEmpty()
        }
        compose.waitForIdle()
    }
}
