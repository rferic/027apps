package com.rferic.zero27apps.ui.screens

import android.app.Application
import androidx.activity.ComponentActivity
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.getUnclippedBoundsInRoot
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onAllNodesWithTag
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performImeAction
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextClearance
import androidx.compose.ui.test.performTextInput
import com.rferic.zero27apps.data.DateEventDto
import com.rferic.zero27apps.data.DateParticipantCandidateDto
import com.rferic.zero27apps.data.DateParticipantDto
import com.rferic.zero27apps.data.DateSourceDto
import com.rferic.zero27apps.ui.i18n.AppStrings
import com.rferic.zero27apps.ui.i18n.LocalStrings
import com.rferic.zero27apps.ui.theme.ThemePreference
import com.rferic.zero27apps.ui.theme.Zero27AppsTheme
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = "es-rES-w390dp-h844dp-xxhdpi", sdk = [35], application = Application::class)
class DatesFormTest {
    @get:Rule
    val compose = createAndroidComposeRule<ComponentActivity>()

    private val catalogue = DateCatalogueOptions(
        groups = listOf(
            DateGroupOption("family", "Familia", 1, "rose", "heart"),
            DateGroupOption("health", "Salud", 2, "emerald", "stethoscope"),
            DateGroupOption("general", "General", 3, "slate", "tag"),
        ),
        categories = listOf(
            DateCategoryOption("birthday", "family", "Cumpleaños", 1, "rose", "cake"),
            DateCategoryOption("anniversary", "family", "Aniversario", 2, "rose", "heart"),
            DateCategoryOption("medical", "health", "Cita médica", 3, "emerald", "stethoscope"),
            DateCategoryOption("reminder", "general", "Recordatorio", 4, "slate", "bell"),
        ),
        source = DateSourceOption("source", "Evento enlazado", "slate", "link"),
    )

    private fun render(
        catalogue: DateCatalogueOptions = this.catalogue,
        editing: DateEventDto? = null,
        candidates: List<DateParticipantCandidateDto> = emptyList(),
        onSave: (DateEventDraft) -> Unit = {},
    ) {
        compose.setContent {
            Zero27AppsTheme(preference = ThemePreference.LIGHT) {
                Surface(color = MaterialTheme.colorScheme.background, modifier = Modifier.fillMaxSize()) {
                    CompositionLocalProvider(LocalStrings provides AppStrings.es) {
                        DatesFormSheet(
                            editing = editing,
                            userId = "u1",
                            timezone = "Europe/Madrid",
                            locale = "es",
                            strings = AppStrings.es,
                            candidates = candidates,
                            catalogue = catalogue,
                            serverError = null,
                            onDismissError = {},
                            onDismiss = {},
                            onOpenOrigin = {},
                            onSave = onSave,
                        )
                    }
                }
            }
        }
        compose.waitForIdle()
    }

    private fun awaitText(text: String) {
        compose.waitUntil(timeoutMillis = 5_000) {
            compose.onAllNodesWithText(text, useUnmergedTree = true).fetchSemanticsNodes().isNotEmpty()
        }
    }

    @Test
    fun `type picker searches accents and groups, selects and forces annual kinds all day`() {
        render()
        awaitText("Recordatorio")

        compose.onNodeWithTag("dates-shape-timed").assertExists()
        compose.onNodeWithTag("dates-shape-range").assertExists()
        compose.onNodeWithTag("dates-type-field").performClick()
        compose.waitForIdle()
        awaitText("Elegir un tipo")
        awaitText("Cita médica")

        compose.onNodeWithTag("dates-type-search").performTextInput("cumple")
        compose.waitForIdle()
        awaitText("Cumpleaños")
        assertTrue(compose.onAllNodesWithTag("dates-type-reminder").fetchSemanticsNodes().isEmpty())
        assertTrue(compose.onAllNodesWithTag("dates-type-birthday").fetchSemanticsNodes().isNotEmpty())

        compose.onNodeWithTag("dates-type-search").performTextClearance()
        compose.waitForIdle()
        compose.onNodeWithTag("dates-type-search").performTextInput("cita medica")
        compose.waitForIdle()
        awaitText("Cita médica")
        assertTrue(compose.onAllNodesWithText("Cumpleaños", useUnmergedTree = true).fetchSemanticsNodes().isEmpty())

        compose.onNodeWithTag("dates-type-search").performTextClearance()
        compose.waitForIdle()
        compose.onNodeWithTag("dates-type-search").performTextInput("familia")
        compose.waitForIdle()
        awaitText("Cumpleaños")
        awaitText("Aniversario")

        compose.onNodeWithTag("dates-type-birthday").performScrollTo().performClick()
        compose.waitForIdle()
        awaitText("Cumpleaños")
        assertTrue(compose.onAllNodesWithTag("dates-type-search").fetchSemanticsNodes().isEmpty())
        // Annual kinds keep only the all-day shape option.
        assertTrue(compose.onAllNodesWithTag("dates-shape-timed").fetchSemanticsNodes().isEmpty())
        compose.onNodeWithTag("dates-shape-all-day").assertIsSelected()
    }

    @Test
    fun `time shape options select and reveal date and time picker fields`() {
        render()
        awaitText("Recordatorio")

        compose.onNodeWithTag("dates-shape-all-day").assertIsSelected()
        compose.onNodeWithTag("dates-starts-on").assertExists()

        compose.onNodeWithTag("dates-shape-timed").performClick()
        compose.waitForIdle()
        compose.onNodeWithTag("dates-shape-timed").assertIsSelected()
        compose.onNodeWithTag("dates-start-date").assertExists()
        compose.onNodeWithTag("dates-start-time").assertExists()

        compose.onNodeWithTag("dates-shape-range").performClick()
        compose.waitForIdle()
        compose.onNodeWithTag("dates-start-date").assertExists()
        compose.onNodeWithTag("dates-start-time").assertExists()
        compose.onNodeWithTag("dates-end-date").assertExists()
        compose.onNodeWithTag("dates-end-time").assertExists()
    }

    @Test
    fun `edit mode prefills the localized date and opens the date picker`() {
        val allDay = DateEventDto(
            id = "e1",
            title = "Cumpleaños de Ana",
            kind = "birthday",
            allDay = true,
            startsOn = "2026-12-13",
            tz = "Europe/Madrid",
        )
        render(editing = allDay)
        awaitText(formatCalendarDate("2026-12-13", "es"))
        compose.onNodeWithTag("dates-type-field").assertExists()

        compose.onNodeWithTag("dates-starts-on").performClick()
        compose.waitForIdle()
        awaitText("Elegir fecha")
        awaitText("Aceptar")
        compose.onNodeWithText("Aceptar").performClick()
        compose.waitForIdle()
        awaitText(formatCalendarDate("2026-12-13", "es"))
    }

    @Test
    fun `edit mode prefills the local time and opens the time picker`() {
        val timed = DateEventDto(
            id = "e2",
            title = "Cena",
            kind = "reminder",
            allDay = false,
            startsAt = "2026-12-13T08:30:00Z",
            tz = "Europe/Madrid",
        )
        render(editing = timed)
        awaitText("09:30")
        compose.onNodeWithTag("dates-start-time").performClick()
        compose.waitForIdle()
        awaitText("Elegir hora")
        awaitText("Aceptar")
        compose.onNodeWithText("Aceptar").performClick()
        compose.waitForIdle()
        awaitText("09:30")
    }

    @Test
    fun `end date and time can be cleared in a range event`() {
        val range = DateEventDto(
            id = "e3",
            title = "Viaje",
            kind = "reminder",
            allDay = false,
            startsAt = "2026-12-13T08:30:00Z",
            endsAt = "2026-12-14T17:00:00Z",
            tz = "Europe/Madrid",
        )
        render(editing = range)
        awaitText(formatCalendarDate("2026-12-14", "es"))

        compose.onNodeWithTag("dates-end-date").performClick()
        compose.waitForIdle()
        awaitText("Borrar")
        compose.onNodeWithText("Borrar").performClick()
        compose.waitForIdle()
        assertTrue(
            compose.onAllNodesWithText(formatCalendarDate("2026-12-14", "es"), useUnmergedTree = true)
                .fetchSemanticsNodes().isEmpty(),
        )

        compose.onNodeWithTag("dates-end-time").performClick()
        compose.waitForIdle()
        awaitText("Elegir hora")
        awaitText("Borrar")
        compose.onNodeWithText("Borrar").performClick()
        compose.waitForIdle()
        assertTrue(compose.onAllNodesWithText("17:00", useUnmergedTree = true).fetchSemanticsNodes().isEmpty())
    }

    @Test
    fun `source events keep the read only badge and no type picker`() {
        val source = DateEventDto(
            id = "e4",
            title = "Matrícula",
            kind = "source",
            allDay = true,
            startsOn = "2026-12-13",
            source = DateSourceDto("papers", "doc-1", "expires_on"),
            tz = "Europe/Madrid",
        )
        render(editing = source)
        awaitText("Evento enlazado")
        assertTrue(compose.onAllNodesWithTag("dates-type-field").fetchSemanticsNodes().isEmpty())
        assertTrue(compose.onAllNodesWithTag("dates-starts-on").fetchSemanticsNodes().isEmpty())
    }

    private val people = listOf(
        DateParticipantCandidateDto("u-1", "José Pérez"),
        DateParticipantCandidateDto("u-2", "Ana López"),
        DateParticipantCandidateDto("u-3", "Luis"),
    )

    @Test
    fun `participant search filters accents, selects several and removes chips`() {
        render(candidates = people)
        awaitText("Recordatorio")
        // The suggestions stay hidden until the user types.
        assertTrue(
            compose.onAllNodesWithTag("dates-participant-suggestion-u-1").fetchSemanticsNodes().isEmpty(),
        )
        assertTrue(
            compose.onAllNodesWithTag("dates-participant-suggestion-u-2").fetchSemanticsNodes().isEmpty(),
        )

        compose.onNodeWithTag("dates-participant-search").performScrollTo().performTextInput("jose")
        compose.waitForIdle()
        awaitText("José Pérez")
        assertTrue(
            compose.onAllNodesWithTag("dates-participant-suggestion-u-2").fetchSemanticsNodes().isEmpty(),
        )

        compose.onNodeWithTag("dates-participant-suggestion-u-1").performScrollTo().performClick()
        compose.waitForIdle()
        compose.onNodeWithTag("dates-participant-chip-u-1").assertExists()
        awaitText("Seleccionados: 1")
        // Clearing the query hides the suggestions until the user types again.
        assertTrue(
            compose.onAllNodesWithTag("dates-participant-suggestions").fetchSemanticsNodes().isEmpty(),
        )
        compose.onNodeWithTag("dates-participant-search").performTextInput("ana")
        compose.waitForIdle()
        awaitText("Ana López")
        compose.onNodeWithTag("dates-participant-suggestion-u-2").performScrollTo().performClick()
        compose.waitForIdle()
        compose.onNodeWithTag("dates-participant-chip-u-2").assertExists()
        awaitText("Seleccionados: 2")

        compose.onNodeWithTag("dates-participant-chip-u-1-remove").performScrollTo().performClick()
        compose.waitForIdle()
        assertTrue(
            compose.onAllNodesWithTag("dates-participant-chip-u-1").fetchSemanticsNodes().isEmpty(),
        )
        awaitText("Seleccionados: 1")
    }

    @Test
    fun `participant guest without account is added and saved with the selected people`() {
        var saved: DateEventDraft? = null
        val event = DateEventDto(
            id = "e5",
            title = "Cena",
            kind = "reminder",
            allDay = true,
            startsOn = "2026-12-25",
            tz = "Europe/Madrid",
            createdBy = "u1",
        )
        render(editing = event, candidates = people, onSave = { saved = it })
        awaitText("Cena")

        compose.onNodeWithTag("dates-participant-search").performScrollTo().performTextInput("jose")
        compose.waitForIdle()
        compose.onNodeWithTag("dates-participant-suggestion-u-1").performScrollTo().performClick()
        compose.waitForIdle()

        compose.onNodeWithTag("dates-participant-guest-input").performScrollTo().performTextInput("Abuela")
        compose.onNodeWithTag("dates-participant-guest-add").performScrollTo().performClick()
        compose.waitForIdle()
        compose.onNodeWithTag("dates-participant-chip-guest-Abuela").assertExists()
        awaitText("Invitado")

        compose.onNodeWithText("Guardar evento").performClick()
        compose.waitForIdle()
        assertEquals(
            listOf(
                DateParticipantInput("u-1", "José Pérez"),
                DateParticipantInput(null, "Abuela"),
            ),
            saved?.participants,
        )
    }

    @Test
    fun `participant search shows no results and the IME action adds a guest`() {
        render(candidates = people)
        awaitText("Recordatorio")

        compose.onNodeWithTag("dates-participant-search").performScrollTo().performTextInput("zzz")
        compose.waitForIdle()
        awaitText("No hay personas que coincidan con la búsqueda.")
        compose.onNodeWithTag("dates-participant-search").performImeAction()
        compose.waitForIdle()
        compose.onNodeWithTag("dates-participant-chip-guest-zzz").assertExists()
    }

    @Test
    fun `participant picker shows the all selected state`() {
        val allSelected = DateEventDto(
            id = "e6",
            title = "Cena",
            kind = "reminder",
            allDay = true,
            startsOn = "2026-12-25",
            tz = "Europe/Madrid",
            createdBy = "u1",
            participants = listOf(DateParticipantDto("p1", "José Pérez", "u-1")),
        )
        render(editing = allSelected, candidates = listOf(people.first()))
        awaitText("Todas las personas con acceso están seleccionadas.")
        assertTrue(compose.onAllNodesWithTag("dates-participant-suggestions").fetchSemanticsNodes().isEmpty())
    }

    @Test
    @Config(qualifiers = "es-rES-w360dp-h800dp-xxhdpi", sdk = [35], application = Application::class)
    fun `reminder row reflows with labelled unit radios and a 48dp remove at 360dp`() {
        render()
        awaitText("Recordatorio")
        compose.onNodeWithText("Añadir recordatorio").performScrollTo().performClick()
        compose.waitForIdle()

        compose.onNodeWithTag("dates-reminder-value-1").performScrollTo().assertExists()
        compose.onNodeWithTag("dates-reminder-unit-days-1").assertIsSelected()
        compose.onNodeWithTag("dates-reminder-unit-hours-1").performClick()
        compose.waitForIdle()
        compose.onNodeWithTag("dates-reminder-unit-hours-1").assertIsSelected()

        val row = compose.onNodeWithTag("dates-reminder-1").getUnclippedBoundsInRoot()
        assertTrue("reminder row starts off screen: ${row.left}", row.left.value >= 0f)
        assertTrue("reminder row exceeds 360dp: ${row.right}", row.right.value <= 360f)
        val remove = compose.onNodeWithTag("dates-reminder-remove-1").getUnclippedBoundsInRoot()
        assertTrue(
            "remove target is under 48dp: ${remove.bottom - remove.top}",
            (remove.bottom - remove.top).value >= 47.5f,
        )
    }

    @Test
    fun `participant inputs keep visible labels and announce the match count`() {
        render(candidates = people)
        awaitText("Recordatorio")
        compose.onNodeWithTag("dates-participant-search").performScrollTo()
        compose.onNodeWithText("Buscar persona…", useUnmergedTree = true).assertExists()
        compose.onNodeWithText("Nombre del invitado", useUnmergedTree = true).assertExists()

        compose.onNodeWithTag("dates-participant-search").performTextInput("jose")
        compose.waitForIdle()
        awaitText("Coincidencias: 1")
        compose.onNodeWithText("Buscar persona…", useUnmergedTree = true).assertExists()
        compose.onNodeWithTag("dates-participant-results-count").assertExists()
    }

    @Test
    fun `non creator sees participants read only without the picker`() {
        val event = DateEventDto(
            id = "e7",
            title = "Cena",
            kind = "reminder",
            allDay = true,
            startsOn = "2026-12-25",
            tz = "Europe/Madrid",
            createdBy = "u-other",
            participants = listOf(DateParticipantDto("p1", "Luis", "u-2")),
        )
        render(editing = event, candidates = people)
        awaitText("Luis")
        awaitText("Solo la persona creadora puede gestionar los participantes.")
        assertTrue(compose.onAllNodesWithTag("dates-participant-search").fetchSemanticsNodes().isEmpty())
        assertTrue(compose.onAllNodesWithTag("dates-participant-guest-input").fetchSemanticsNodes().isEmpty())
        assertTrue(compose.onAllNodesWithTag("dates-participant-chip-u-2").fetchSemanticsNodes().isEmpty())
    }
}
