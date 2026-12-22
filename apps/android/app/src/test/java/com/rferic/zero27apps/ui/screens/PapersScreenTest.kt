package com.rferic.zero27apps.ui.screens

import android.app.Activity
import android.app.Application
import android.content.Intent
import android.net.Uri
import androidx.activity.ComponentActivity
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.assertIsOff
import androidx.compose.ui.test.assertIsOn
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.isToggleable
import androidx.compose.ui.test.junit4.createAndroidComposeRule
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
import com.rferic.zero27apps.data.ApiClient
import com.rferic.zero27apps.data.DocumentArchiveDocumentDto
import com.rferic.zero27apps.data.DocumentArchiveResponse
import com.rferic.zero27apps.data.DocumentCatalogueResponse
import com.rferic.zero27apps.data.DocumentCategoryDto
import com.rferic.zero27apps.data.DocumentDto
import com.rferic.zero27apps.data.DocumentEventLinkDto
import com.rferic.zero27apps.data.DocumentGroupDto
import com.rferic.zero27apps.data.DocumentHolderDto
import com.rferic.zero27apps.data.DocumentHolderResponse
import com.rferic.zero27apps.data.DocumentHoldersResponse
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
    private val holder = DocumentHolderDto("h1", "Ana", documentCount = 1)

    @Before
    fun setUp() {
        paperTestsUseSunJce()
    }

    private fun doc(
        id: String = docId,
        category: DocumentCategoryDto = insurance,
        subject: String? = "Coche de Ana",
        expiresOn: String? = "2027-01-15",
        daysLeft: Int? = 100,
        expiryStatus: String = "ok",
        bandDays: Int? = null,
        state: String = "in_progress",
        alerts: Boolean = false,
        numberLast4: String? = "678Z",
    ) = DocumentDto(
        id = id,
        holderId = "h1",
        holderName = "Ana",
        categoryKey = category.key,
        categoryLabel = category.label,
        categoryColor = category.color,
        categoryIcon = category.icon,
        groupKey = category.groupKey,
        groupLabel = if (category.groupKey == "personal") "Personal" else "Vehículo",
        groupColor = groups.firstOrNull { it.key == category.groupKey }?.color.orEmpty(),
        groupIcon = groups.firstOrNull { it.key == category.groupKey }?.icon.orEmpty(),
        subject = subject,
        numberLast4 = numberLast4,
        expiresOn = expiresOn,
        state = state,
        alertsEnabled = alerts,
        daysLeft = daysLeft,
        expiryStatus = expiryStatus,
        bandDays = bandDays,
    )

    private inner class FakePapersApi(
        initialDocuments: List<DocumentDto> = emptyList(),
        initialLinks: Map<String, DocumentEventLinkDto?> = emptyMap(),
        initialHolders: List<DocumentHolderDto> = listOf(holder),
    ) {
        val documents = initialDocuments.toMutableList()
        val links = initialLinks.toMutableMap()
        val holderList = initialHolders.toMutableList()
        var failCreate = false
        val requests = mutableListOf<Pair<HttpMethod, String>>()
        val bodies = mutableListOf<Pair<String, String>>()
        var listResponseIds: List<String>? = null
        val hiddenDetailIds = mutableSetOf<String>()
        var number = "12345678Z"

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
                req.method == HttpMethod.Get && node == "holders" -> respondJson(
                    json.encodeToString(
                        DocumentHoldersResponse.serializer(),
                        DocumentHoldersResponse(holderList),
                    ),
                )
                req.method == HttpMethod.Post && node == "holders" -> {
                    val created = DocumentHolderDto("h2", "Luis")
                    respondJson(
                        json.encodeToString(
                            DocumentHolderResponse.serializer(),
                            DocumentHolderResponse(created),
                        ),
                        HttpStatusCode.Created,
                    )
                }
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
                    val created = documents.firstOrNull() ?: doc(state = "pending")
                    respondJson(
                        json.encodeToString(
                            DocumentResponse.serializer(),
                            DocumentResponse(created, links[created.id]),
                        ),
                        HttpStatusCode.Created,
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
                    val finish = body.contains("\"finish\"")
                    val cancel = body.contains("\"cancel\"")
                    val updated = when {
                        finish -> found.copy(
                            state = "renewed",
                            expiresOn = "2029-01-15",
                            daysLeft = 754,
                            expiryStatus = "ok",
                        )
                        cancel -> found.copy(state = "pending")
                        else -> found.copy(state = "in_progress")
                    }
                    documents.replaceAll { if (it.id == found.id) updated else it }
                    respondJson(
                        json.encodeToString(
                            DocumentRenewalResponse.serializer(),
                            DocumentRenewalResponse(
                                cycle = com.rferic.zero27apps.data.DocumentRenewalCycleDto(
                                    id = "c1",
                                    documentId = node,
                                    expiresBefore = found.expiresOn,
                                    expiresAfter = if (finish) "2029-01-15" else null,
                                    startedOn = "2026-12-21",
                                    finishedOn = if (finish) "2026-12-21" else null,
                                ),
                                document = com.rferic.zero27apps.data.DocumentRenewalDocumentDto(
                                    id = node,
                                    state = updated.state,
                                    expiresOn = updated.expiresOn,
                                    renewedAt = updated.renewedAt,
                                    archivedAt = updated.archivedAt,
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
                        onBack = {},
                        startAction = startAction,
                        onStartConsumed = onStartConsumed,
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
        awaitText("Número de documento")

        assertTrue(compose.onAllNodesWithText("En trámite").fetchSemanticsNodes().isNotEmpty())
        assertTrue(
            compose.onAllNodesWithText("Alertas", substring = true, useUnmergedTree = true)
                .fetchSemanticsNodes().isEmpty(),
        )
        assertTrue(
            compose.onAllNodesWithText("evento", substring = true, ignoreCase = true, useUnmergedTree = true)
                .fetchSemanticsNodes().isEmpty(),
        )
        // The only toggleable left is the explicit "This is a QR code" option
        // of the add-image surface; the alerts switch must still be absent.
        val toggles = compose.onAllNodes(isToggleable()).fetchSemanticsNodes().filterNot { node ->
            node.config
                .getOrNull(androidx.compose.ui.semantics.SemanticsProperties.Text)
                .orEmpty()
                .any { it.text == "Es tipo QR" }
        }
        assertTrue(toggles.isEmpty())
    }

    @Test
    fun `detail shows facts, masked number and reveals the full number through its route`() {
        val api = FakePapersApi(initialDocuments = listOf(doc()))
        render(api, eventsAvailable = false)

        awaitText("Seguro de vehículo")
        compose.onNodeWithText("Seguro de vehículo").performClick()
        awaitText("Número de documento")

        assertTrue(compose.onAllNodesWithText("Coche de Ana").fetchSemanticsNodes().isNotEmpty())
        assertTrue(compose.onAllNodesWithText("Ana").fetchSemanticsNodes().isNotEmpty())
        assertTrue(compose.onAllNodesWithText("•••• 678Z").fetchSemanticsNodes().isNotEmpty())
        assertTrue(compose.onAllNodesWithText("12345678Z").fetchSemanticsNodes().isEmpty())

        compose.onNodeWithText("Mostrar número").performClick()
        awaitText("12345678Z")
        assertTrue(
            api.requests.contains(HttpMethod.Get to "/api/v1/papers/$docId/number"),
        )
    }

    @Test
    fun `alerts switch appears with expiry and event link and toggles through the event routes`() {
        val api = FakePapersApi(
            initialDocuments = listOf(doc(alerts = false)),
            initialLinks = mapOf(docId to DocumentEventLinkDto(status = "offered")),
        )
        render(api, eventsAvailable = true)

        awaitText("Seguro de vehículo")
        compose.onNodeWithText("Seguro de vehículo").performClick()
        awaitText("Número de documento")
        awaitText("Alertas")

        compose.onAllNodes(isToggleable()).onFirst().assertIsOff()
        compose.onAllNodes(isToggleable()).onFirst().performClick()
        compose.waitUntil(10_000) {
            api.requests.any { it.first == HttpMethod.Post && it.second.endsWith("/event") }
        }
        awaitText("Vinculado a un evento")
        compose.onAllNodes(isToggleable()).onFirst().assertIsOn()

        compose.onAllNodes(isToggleable()).onFirst().performClick()
        compose.waitUntil(10_000) {
            api.requests.any { it.first == HttpMethod.Delete && it.second.endsWith("/event") }
        }
        awaitText("Alertas desactivadas")
        compose.onAllNodes(isToggleable()).onFirst().assertIsOff()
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
    fun `create form requires a category and only offers alerts with expiry and events`() {
        val api = FakePapersApi()
        render(api, eventsAvailable = true)

        awaitText("Nuevo documento")
        compose.onNodeWithText("Nuevo documento").performClick()
        awaitText("Crear documento")

        compose.onNodeWithText("Crear documento").assertIsNotEnabled()
        assertTrue(compose.onAllNodesWithText("Elige una categoría.").fetchSemanticsNodes().isNotEmpty())
        // The only active holder is preselected and explained.
        awaitText("Ana")
        assertTrue(
            compose.onAllNodesWithText("Es la persona o bien al que pertenece el documento", substring = true)
                .fetchSemanticsNodes().isNotEmpty(),
        )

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
        awaitText("Crear un evento para esta caducidad")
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
    fun `empty holder list explains the holder and offers creating one`() {
        val api = FakePapersApi(initialHolders = emptyList())
        render(api, eventsAvailable = false)

        awaitText("Nuevo documento")
        compose.onNodeWithText("Nuevo documento").performClick()
        awaitText("Crear documento")
        awaitText("Aún no tienes titulares. Crea uno para asociar el documento", substring = true)
        compose.onNodeWithText("Crear titular").performClick()
        compose.onAllNodes(hasSetTextAction()).onFirst().performTextInput("Luis")
        compose.onNodeWithText("Guardar").performClick()
        awaitText("Luis")
        compose.waitUntil(10_000) {
            api.bodies.any { it.first == "POST" && it.second.contains("Luis") }
        }
    }

    @Test
    fun `quick holder creation selects the new holder on the create form`() {
        val api = FakePapersApi()
        render(api, eventsAvailable = false)

        awaitText("Nuevo documento")
        compose.onNodeWithText("Nuevo documento").performClick()
        awaitText("Crear documento")
        compose.onNodeWithText("Añadir titular").performClick()
        compose.onAllNodes(hasSetTextAction()).onFirst().performTextInput("Luis")
        compose.onNodeWithText("Guardar").performClick()

        awaitText("Luis")
        compose.waitUntil(10_000) {
            api.bodies.any { it.first == "POST" && it.second.contains("Luis") }
        }
        assertTrue(compose.onAllNodesWithText("Luis").fetchSemanticsNodes().isNotEmpty())
    }

    @Test
    fun `attachments section warns and disables both add actions without a screen lock`() {
        val auth = FakeAuthenticator(secure = false, canAuth = false)
        val store = newStore(auth, temp.newFolder("files-nolock"))
        val api = FakePapersApi(initialDocuments = listOf(doc()))
        render(api, eventsAvailable = false, store = store)

        awaitText("Seguro de vehículo")
        compose.onNodeWithText("Seguro de vehículo").performClick()
        awaitText("Número de documento")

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
        awaitText("Número de documento")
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
        awaitText("Número de documento")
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
        awaitText("Número de documento")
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
        awaitText("Número de documento")
        awaitText("foto.jpg")
        assertTrue(
            compose.onAllNodesWithText("2 KB", substring = true).fetchSemanticsNodes().isNotEmpty(),
        )
        compose.onNodeWithText("Hacer foto").assertIsEnabled()
        compose.onNodeWithText("Enviar documento").assertIsEnabled()

        compose.onAllNodesWithText("Borrar").onFirst().performClick()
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

        compose.onNodeWithText("Todos los grupos").performClick()
        awaitText("Vehículo")
        compose.onAllNodesWithText("Vehículo").onLast().performClick()
        awaitGone("DNI")
        assertTrue(compose.onAllNodesWithText("Seguro de vehículo").fetchSemanticsNodes().isNotEmpty())

        compose.onNodeWithText("Orden de categoría").performClick()
        assertTrue(compose.onAllNodesWithText("Orden de categoría").fetchSemanticsNodes().isNotEmpty())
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
        awaitText("Número de documento")
        assertTrue(api.requests.contains(HttpMethod.Get to "/api/v1/papers/$docId"))
    }

    @Test
    fun `renewal starts, finishes with a later expiry and shows the renewal history`() {
        val api = FakePapersApi(
            initialDocuments = listOf(
                doc(
                    state = "pending",
                    expiresOn = "2027-01-15",
                    daysLeft = 100,
                    expiryStatus = "ok",
                    bandDays = null,
                ),
            ),
        )
        render(api, eventsAvailable = false)

        awaitText("Seguro de vehículo")
        compose.onNodeWithText("Seguro de vehículo").performClick()
        awaitText("Número de documento")
        awaitText("Aún no hay renovaciones.")
        compose.onNodeWithText("Iniciar renovación").performClick()
        awaitText("Finalizar renovación")
        awaitText("2027-01-15 → En trámite")

        compose.onNodeWithTag("paper-renewal-date").performScrollTo().performClick()
        compose.waitForIdle()
        compose.onNodeWithText("Aceptar").performClick()
        compose.waitForIdle()
        compose.onNodeWithText("Finalizar renovación").performScrollTo().performClick()
        awaitText("Renovado")
        awaitText("2027-01-15 → 2029-01-15", substring = true)
        assertTrue(api.requests.any { it.first == HttpMethod.Post && it.second.endsWith("/renewal") })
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
        awaitText("Número de documento")
        awaitText("foto.jpg")
        compose.onAllNodesWithText("Borrar")[1].performScrollTo().performClick()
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
        awaitText("Ana")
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

        compose.onNodeWithText("Crear documento").performScrollTo().performClick()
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
        awaitText("Número de documento")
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

        compose.onNodeWithText("Crear documento").performScrollTo().performClick()
        awaitText("El módulo no está disponible.")
        awaitText("PDF")
        assertTrue(compose.onAllNodesWithText("Crear documento").fetchSemanticsNodes().isNotEmpty())
        assertTrue(runBlocking { store.listAttachments(docId) }.isEmpty())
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

        compose.onNodeWithText("Crear documento").performScrollTo().performClick()
        awaitText("No se pudo guardar el archivo")
        awaitText("Número de documento")
        assertTrue(api.requests.any { it.first == HttpMethod.Post && it.second == "/api/v1/papers" })
    }
}
