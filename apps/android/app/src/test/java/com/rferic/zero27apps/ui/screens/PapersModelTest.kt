package com.rferic.zero27apps.ui.screens

import com.rferic.zero27apps.data.ApiException
import com.rferic.zero27apps.data.DocumentCategoryDto
import com.rferic.zero27apps.data.DocumentCreateBody
import com.rferic.zero27apps.data.DocumentDto
import com.rferic.zero27apps.data.DocumentGroupDto
import com.rferic.zero27apps.data.DocumentUpdateBody
import com.rferic.zero27apps.papers.local.PAPER_MAX_ATTACHMENTS_PER_DOCUMENT
import com.rferic.zero27apps.papers.local.PaperAttachment
import com.rferic.zero27apps.papers.local.PaperAttachmentError
import com.rferic.zero27apps.papers.local.PaperAttachmentException
import com.rferic.zero27apps.papers.local.PaperAttachmentInput
import com.rferic.zero27apps.papers.local.PaperAttachmentKind
import com.rferic.zero27apps.papers.local.PaperAttachmentMimes
import com.rferic.zero27apps.papers.local.PaperOldCycleFilesAction
import com.rferic.zero27apps.papers.local.PaperRenewalCycleRecord
import com.rferic.zero27apps.papers.local.PaperRenewalFilesSource
import com.rferic.zero27apps.data.DocumentRenewalCycleDto
import com.rferic.zero27apps.ui.i18n.AppStrings
import com.rferic.zero27apps.ui.papers.paperAttachmentDate
import com.rferic.zero27apps.ui.papers.paperDateFromPickerMillis
import com.rferic.zero27apps.ui.papers.paperDateFormat
import com.rferic.zero27apps.ui.papers.paperDateToPickerMillis
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Pure rules of the Android Papers screen: server expiry projection, catalogue
 * filters and order, due-soon block; state/link/error copy in nine locales;
 * mandatory-category form validation and request bodies; and attachment
 * labels/sizes. No Compose or network here.
 */
class PapersModelTest {
    private val es = AppStrings.es
    private val en = AppStrings.en

    private fun doc(
        id: String,
        category: String = "personal.dni",
        group: String = "personal",
        title: String? = null,
        subject: String? = null,
        expiresOn: String? = null,
        daysLeft: Int? = null,
        expiryStatus: String = "none",
        bandDays: Int? = null,
        state: String = "pending",
        alerts: Boolean = false,
        archivedAt: String? = null,
        categoryColor: String = "",
        categoryIcon: String = "",
        groupColor: String = "",
        groupIcon: String = "",
    ) = DocumentDto(
        id = id,
        categoryKey = category,
        categoryLabel = category,
        categoryColor = categoryColor,
        categoryIcon = categoryIcon,
        groupKey = group,
        groupLabel = group,
        groupColor = groupColor,
        groupIcon = groupIcon,
        title = title,
        subject = subject,
        expiresOn = expiresOn,
        daysLeft = daysLeft,
        expiryStatus = expiryStatus,
        bandDays = bandDays,
        state = state,
        alertsEnabled = alerts,
        archivedAt = archivedAt,
    )

    @Test
    fun `expiry projection takes the server days_left, status and band`() {
        val due = paperExpiryProjection(
            doc("d1", expiresOn = "2026-12-25", daysLeft = 5, expiryStatus = "due_7", bandDays = 7),
        )
        assertEquals("2026-12-25", due.expiresOn)
        assertEquals(5, due.daysLeft)
        assertEquals(ExpiryStatus.DUE_7, due.status)
        assertEquals(7, due.bandDays)
        assertEquals("Caduca en 5 días", expiryLabel(due, es))
        assertEquals("≤ 7 días", bandLabel(due, es))

        val expired = paperExpiryProjection(
            doc("d2", expiresOn = "2026-12-01", daysLeft = -20, expiryStatus = "expired"),
        )
        assertEquals(ExpiryStatus.EXPIRED, expired.status)
        assertNull(expired.bandDays)
        val none = paperExpiryProjection(doc("d3"))
        assertEquals(ExpiryStatus.NONE, none.status)
        assertNull(none.daysLeft)
        val ok = paperExpiryProjection(
            doc("d4", expiresOn = "2027-06-01", daysLeft = 162, expiryStatus = "ok"),
        )
        assertEquals(ExpiryStatus.OK, ok.status)
        assertNull(ok.bandDays)
    }

    @Test
    fun `list filters by group and category and sorts by expiry or category`() {
        val categories = listOf(
            DocumentCategoryDto("personal.dni", "personal", 1, "DNI", color = "sky", icon = "id-card"),
            DocumentCategoryDto("vehicle.inspection", "vehicle", 6, "ITV", color = "amber", icon = "clipboard-check"),
            DocumentCategoryDto("vehicle.insurance", "vehicle", 7, "Seguro de vehículo", color = "rose", icon = "shield"),
            DocumentCategoryDto("other.other", "other", 17, "Otros", color = "graphite", icon = "file"),
        )
        val groups = listOf(
            DocumentGroupDto("personal", "Personal", 1, color = "sky", icon = "user"),
            DocumentGroupDto("vehicle", "Vehículo", 2, color = "indigo", icon = "car"),
            DocumentGroupDto("other", "Otros", 4, color = "graphite", icon = "folder"),
        )
        val documents = listOf(
            doc("no-expiry", "other.other", "other"),
            doc("dni-ok", "personal.dni", "personal", expiresOn = "2027-06-01"),
            doc("car-insurance", "vehicle.insurance", "vehicle", expiresOn = "2027-01-15"),
            doc("car-itv", "vehicle.inspection", "vehicle", expiresOn = "2026-12-05"),
            doc("archived", "personal.dni", "personal", expiresOn = "2026-12-25", archivedAt = "x"),
        )
        val categoryOptions = toCategoryOptions(categories)
        val groupOptions = toGroupOptions(groups)

        val byExpiry = filterPapers(documents, DocumentListQuery(), categoryOptions, groupOptions, "2026-12-20")
        assertEquals(
            listOf("car-itv", "car-insurance", "dni-ok", "no-expiry"),
            byExpiry.map { it.id },
        )
        val byCategory = filterPapers(
            documents,
            DocumentListQuery(sort = DocumentSort.CATEGORY),
            categoryOptions,
            groupOptions,
            "2026-12-20",
        )
        assertEquals(
            listOf("dni-ok", "car-itv", "car-insurance", "no-expiry"),
            byCategory.map { it.id },
        )
        val vehicle = filterPapers(
            documents,
            DocumentListQuery(groupKey = "vehicle"),
            categoryOptions,
            groupOptions,
            "2026-12-20",
        )
        assertEquals(listOf("car-itv", "car-insurance"), vehicle.map { it.id })
        val insurance = filterPapers(
            documents,
            DocumentListQuery(categoryKey = "vehicle.insurance"),
            categoryOptions,
            groupOptions,
            "2026-12-20",
        )
        assertEquals(listOf("car-insurance"), insurance.map { it.id })
    }

    @Test
    fun `due soon uses server days left, keeps 0 to 60 days and orders soonest first`() {
        val documents = listOf(
            doc("ok", expiresOn = "2027-06-01", daysLeft = 162, expiryStatus = "ok"),
            doc("overdue", expiresOn = "2026-12-01", daysLeft = -19, expiryStatus = "expired"),
            doc("today", category = "personal.dni", expiresOn = "2026-12-20", daysLeft = 0, expiryStatus = "due_7", bandDays = 7),
            doc("window", category = "vehicle.insurance", expiresOn = "2027-02-18", daysLeft = 60, expiryStatus = "due_60", bandDays = 60),
            doc("past", expiresOn = "2027-02-19", daysLeft = 61, expiryStatus = "ok"),
            doc("none"),
            doc("archived", expiresOn = "2026-12-25", daysLeft = 5, expiryStatus = "due_7", bandDays = 7, archivedAt = "x"),
        )
        val items = dueSoonPapers(documents)
        assertEquals(listOf("today", "window"), items.map { it.id })
        assertEquals(ExpiryStatus.DUE_7, items.first().projection.status)
    }

    @Test
    fun `catalogue options carry category and group colour and icon`() {
        val categories = toCategoryOptions(
            listOf(
                DocumentCategoryDto(
                    "vehicle.insurance",
                    "vehicle",
                    7,
                    "Seguro de vehículo",
                    color = "rose",
                    icon = "shield",
                ),
            ),
        )
        val groups = toGroupOptions(
            listOf(DocumentGroupDto("vehicle", "Vehículo", 2, color = "indigo", icon = "car")),
        )
        assertEquals("rose", categories.single().color)
        assertEquals("shield", categories.single().icon)
        assertEquals("indigo", groups.single().color)
        assertEquals("car", groups.single().icon)
    }

    @Test
    fun `expanded catalogue filters new groups and categories and keeps their style`() {
        val categories = toCategoryOptions(
            listOf(
                DocumentCategoryDto("personal.dni", "personal", 1, "DNI", color = "sky", icon = "id-card"),
                DocumentCategoryDto("work.payslip", "work", 16, "Nómina", color = "emerald", icon = "file-badge"),
                DocumentCategoryDto("pets.insurance", "pets", 37, "Seguro de mascota", color = "rose", icon = "shield"),
            ),
        )
        val groups = toGroupOptions(
            listOf(
                DocumentGroupDto("personal", "Personal", 1, color = "sky", icon = "user"),
                DocumentGroupDto("work", "Trabajo", 5, color = "slate", icon = "clipboard-check"),
                DocumentGroupDto("pets", "Mascotas", 9, color = "teal", icon = "heart-pulse"),
            ),
        )
        val documents = listOf(
            doc("dni", "personal.dni", "personal"),
            doc("payslip", "work.payslip", "work"),
            doc("pet", "pets.insurance", "pets"),
        )
        val work = filterPapers(
            documents,
            DocumentListQuery(groupKey = "work"),
            categories,
            groups,
            "2026-12-20",
        )
        assertEquals(listOf("payslip"), work.map { it.id })
        val pets = filterPapers(
            documents,
            DocumentListQuery(categoryKey = "pets.insurance"),
            categories,
            groups,
            "2026-12-20",
        )
        assertEquals(listOf("pet"), pets.map { it.id })
        val searched = filterPapers(
            documents,
            DocumentListQuery(q = "nomina"),
            categories,
            groups,
            "2026-12-20",
        )
        assertEquals(listOf("payslip"), searched.map { it.id })
        assertEquals(PaperStyle("emerald", "file-badge"), paperCategoryStyle("work.payslip", "", "", categories))
        assertEquals(PaperStyle("slate", "clipboard-check"), paperGroupStyle("work", "", "", groups))
    }

    @Test
    fun `document style prefers the projection and falls back to the loaded catalogue`() {
        val categories = listOf(
            DocumentCategoryOption("vehicle.insurance", "vehicle", "Seguro", 7, "rose", "shield"),
        )
        val groups = listOf(DocumentGroupOption("vehicle", 2, "indigo", "car"))
        assertEquals(
            PaperStyle("amber", "umbrella"),
            paperCategoryStyle("vehicle.insurance", "amber", "umbrella", categories),
        )
        assertEquals(
            PaperStyle("rose", "shield"),
            paperCategoryStyle("vehicle.insurance", "", "", categories),
        )
        assertEquals(PaperStyle("", ""), paperCategoryStyle("other.other", null, null, categories))
        assertEquals(PaperStyle("indigo", "car"), paperGroupStyle("vehicle", "", "", groups))
        assertEquals(PaperStyle("teal", "key"), paperGroupStyle("vehicle", "teal", "key", groups))
        assertEquals(PaperStyle("", ""), paperGroupStyle("other", null, null, groups))
    }

    @Test
    fun `due soon carries the category style from the document or catalogue`() {
        val categories = listOf(
            DocumentCategoryOption("vehicle.insurance", "vehicle", "Seguro", 7, "rose", "shield"),
        )
        val documents = listOf(
            doc(
                "with-style",
                category = "vehicle.insurance",
                group = "vehicle",
                expiresOn = "2026-12-25",
                daysLeft = 5,
                expiryStatus = "due_7",
                bandDays = 7,
                categoryColor = "amber",
                categoryIcon = "umbrella",
            ),
            doc(
                "from-catalogue",
                category = "vehicle.insurance",
                group = "vehicle",
                expiresOn = "2026-12-26",
                daysLeft = 6,
                expiryStatus = "due_7",
                bandDays = 7,
            ),
        )
        val items = dueSoonPapers(documents, categories = categories)
        assertEquals("amber", items.first { it.id == "with-style" }.categoryColor)
        assertEquals("umbrella", items.first { it.id == "with-style" }.categoryIcon)
        assertEquals("rose", items.first { it.id == "from-catalogue" }.categoryColor)
        assertEquals("shield", items.first { it.id == "from-catalogue" }.categoryIcon)
    }

    @Test
    fun `state, link and error labels are localized and never leak event copy without a link`() {
        assertEquals("Pendiente", paperStateLabel("pending", es))
        assertEquals("En trámite", paperStateLabel("in_progress", es))
        assertEquals("Renovado", paperStateLabel("renewed", es))
        assertEquals("In progress", paperStateLabel("in_progress", en))
        assertNull(paperLinkStatusLabel(null, es))
        assertEquals("Vinculado a un evento", paperLinkStatusLabel("linked", es))
        assertEquals("Sin sincronizar", paperLinkStatusLabel("unsynced", es))
        assertEquals("Evento descartado", paperLinkStatusLabel("dismissed", es))
        assertEquals("Baja pendiente", paperLinkStatusLabel("pending_removal", es))
        assertEquals("Alertas desactivadas", paperLinkStatusLabel("offered", es))

        for (locale in listOf(en, es, AppStrings.ca, AppStrings.gl, AppStrings.eu, AppStrings.pt, AppStrings.fr, AppStrings.it, AppStrings.de)) {
            assertEquals(locale.paperErrorValidation, paperErrorLabel(ApiException("validation_failed", 400), locale))
            assertEquals(locale.paperErrorCategory, paperErrorLabel(ApiException("category_not_found", 400), locale))
            assertEquals(locale.paperErrorAlertsExpiry, paperErrorLabel(ApiException("alerts_require_expiry", 400), locale))
            assertEquals(locale.paperErrorEventLink, paperErrorLabel(ApiException("event_link_unavailable", 503), locale))
            assertEquals(locale.paperErrorEventSync, paperErrorLabel(ApiException("event_link_sync_failed", 409), locale))
            assertEquals(locale.paperErrorExpiryNotAdvanced, paperErrorLabel(ApiException("expiry_not_advanced", 400), locale))
            assertEquals(locale.paperErrorRenewal, paperErrorLabel(ApiException("invalid_renewal_transition", 409), locale))
            assertEquals(locale.paperErrorArchived, paperErrorLabel(ApiException("document_archived", 409), locale))
            assertEquals(locale.paperErrorNotFound, paperErrorLabel(ApiException("not_found", 404), locale))
            assertEquals(locale.paperErrorGeneric, paperErrorLabel(ApiException("something_else", 500), locale))
            assertEquals(locale.failureNetwork, paperErrorLabel(ApiException.networkFailure(java.io.IOException("offline")), locale))
        }
    }

    @Test
    fun `form requires a category and valid ISO dates`() {
        val valid = PaperFormState(
            categoryKey = "personal.dni",
            expiresOn = "2027-01-15",
        )
        assertNull(paperFormIssue(valid))
        assertEquals(PaperFormIssue.CATEGORY_REQUIRED, paperFormIssue(valid.copy(categoryKey = "")))
        assertEquals(PaperFormIssue.INVALID_DATE, paperFormIssue(valid.copy(expiresOn = "15/01/2027")))
        assertEquals(PaperFormIssue.INVALID_DATE, paperFormIssue(valid.copy(issuedOn = "2026-02-30")))
        assertNull(paperFormIssue(valid.copy(expiresOn = "")))
    }

    @Test
    fun `document name prefers the title and falls back to the category label`() {
        assertEquals("Tarjeta visa", paperDocumentName("Tarjeta visa", "Tarjeta"))
        assertEquals("Tarjeta", paperDocumentName(null, "Tarjeta"))
        assertEquals("Tarjeta", paperDocumentName("   ", "Tarjeta"))
        assertEquals("DNI mío", paperDocumentName(doc("d1", title = "DNI mío", category = "Personal")))
        assertEquals("Personal", paperDocumentName(doc("d2", title = null, category = "Personal")))
    }

    @Test
    fun `search matches the title, subject and category label`() {
        val categories = listOf(
            DocumentCategoryOption("personal.card", "personal", "Tarjeta", 7, "cyan", "id-card"),
            DocumentCategoryOption("vehicle.insurance", "vehicle", "Seguro de vehículo", 13, "rose", "shield"),
        )
        val groups = listOf(
            DocumentGroupOption("personal", 1, "sky", "user", "Personal"),
            DocumentGroupOption("vehicle", 6, "indigo", "car", "Vehículo"),
        )
        val documents = listOf(
            doc("card", "personal.card", "personal", title = "Visa Oro", subject = "Ana"),
            doc("car", "vehicle.insurance", "vehicle", title = "Poliza coche", subject = "Coche"),
        )
        assertEquals(
            listOf("card"),
            filterPapers(documents, DocumentListQuery(q = "visa oro"), categories, groups, "2026-12-20").map { it.id },
        )
        assertEquals(
            listOf("card"),
            filterPapers(documents, DocumentListQuery(q = "ana"), categories, groups, "2026-12-20").map { it.id },
        )
        assertEquals(
            listOf("card"),
            filterPapers(documents, DocumentListQuery(q = "tarjeta"), categories, groups, "2026-12-20").map { it.id },
        )
        assertEquals(
            listOf("car"),
            filterPapers(documents, DocumentListQuery(q = "poliza"), categories, groups, "2026-12-20").map { it.id },
        )
        assertEquals(
            listOf("car"),
            filterPapers(documents, DocumentListQuery(q = "coche"), categories, groups, "2026-12-20").map { it.id },
        )
        assertEquals(
            PaperStyle("cyan", "id-card"),
            paperCategoryStyle("personal.card", "", "", categories),
        )
    }

    @Test
    fun `alerts on the form need an expiry and available events`() {
        assertTrue(canOfferAlertsOnForm("2027-01-15", eventsAvailable = true))
        assertFalse(canOfferAlertsOnForm("", eventsAvailable = true))
        assertFalse(canOfferAlertsOnForm("   ", eventsAvailable = true))
        assertFalse(canOfferAlertsOnForm("2027-01-15", eventsAvailable = false))
    }

    @Test
    fun `reminder day labels localize the configured days in the nine locales`() {
        val locales = listOf(
            AppStrings.en,
            AppStrings.es,
            AppStrings.ca,
            AppStrings.gl,
            AppStrings.eu,
            AppStrings.fr,
            AppStrings.de,
            AppStrings.it,
            AppStrings.pt,
        )
        assertEquals("30 days before expiry", paperReminderDayLabel(30, AppStrings.en))
        assertEquals("30 días antes de caducar", paperReminderDayLabel(30, AppStrings.es))
        assertEquals("1 day before expiry", paperReminderDayLabel(1, AppStrings.en))
        assertEquals("1 día antes de caducar", paperReminderDayLabel(1, AppStrings.es))
        for (locale in locales) {
            val label = paperReminderDayLabel(7, locale)
            assertTrue("label lost the day: $label", label.contains("7"))
            assertTrue("label kept the placeholder: $label", !label.contains("{days}"))
        }
    }

    @Test
    fun `alert days normalize, add, remove and fall back to the default cadence`() {
        assertEquals(listOf(90, 30, 14, 1), paperNormalizeAlertDays(listOf(1, 90, 30, 14, 30)))
        assertEquals(listOf(60, 30, 7), paperNormalizeAlertDays(emptyList()))
        assertEquals(listOf(365, 1), paperNormalizeAlertDays(listOf(0, 366, 1, 365)))
        assertEquals(listOf(60, 30, 14, 7), paperAddAlertDay(listOf(60, 30, 7), 14))
        assertNull(paperAddAlertDay(listOf(60, 30, 7), 30))
        assertNull(paperAddAlertDay(listOf(60, 30, 7), 0))
        assertNull(paperAddAlertDay(listOf(60, 30, 7), 366))
        assertNull(
            paperAddAlertDay(listOf(10, 9, 8, 7, 6, 5, 4, 3, 2, 1), 11),
        )
        assertEquals(listOf(60, 30), paperRemoveAlertDay(listOf(60, 30, 7), 7))
        assertEquals(listOf(60, 30, 7), paperRemoveAlertDay(listOf(7), 7))
        assertEquals(listOf(90, 14), paperNormalizeAlertDays(PAPER_DEFAULT_ALERT_DAYS + listOf(90, 14)).filter { it == 90 || it == 14 })
    }

    @Test
    fun `create body sends alert_days when alerts are offered and edit sends changes only`() {
        val original = doc("d1", expiresOn = "2027-01-15", alerts = true)
            .copy(alertDays = listOf(60, 30, 7))
        val form = PaperFormState(
            categoryKey = original.categoryKey,
            expiresOn = "2027-01-15",
            alertsEnabled = true,
            alertDays = listOf(14, 90),
        )
        val created = paperCreateBody(form, eventsAvailable = true)
        assertEquals(listOf(90, 14), created.alertDays)
        assertNull(paperCreateBody(form, eventsAvailable = false).alertDays)

        val updated = paperUpdateBody(original, form, eventsAvailable = true)
        assertEquals(listOf(90, 14), updated.alertDays)

        val unchanged = paperUpdateBody(
            original,
            form.copy(alertDays = listOf(60, 30, 7)),
            eventsAvailable = true,
        )
        assertNull(unchanged.alertDays)
        assertEquals(listOf(90, 14), paperFormFromDocument(original.copy(alertDays = listOf(90, 14))).alertDays)
    }

    @Test
    fun `create body normalizes the number and only sends alerts when offered`() {
        val form = PaperFormState(
            categoryKey = "personal.dni",
            title = "  DNI de Ana  ",
            subject = "  Ana  ",
            issuer = " ",
            number = "  ab 1234 ",
            issuedOn = "2025-01-02",
            expiresOn = "2027-01-15",
            alertsEnabled = true,
        )
        val body = paperCreateBody(form, eventsAvailable = true)
        assertEquals("personal.dni", body.categoryKey)
        assertEquals("DNI de Ana", body.title)
        assertEquals("Ana", body.subject)
        assertNull(body.issuer)
        assertEquals("AB 1234", body.number)
        assertEquals("2025-01-02", body.issuedOn)
        assertEquals("2027-01-15", body.expiresOn)
        assertEquals(true, body.alertsEnabled)

        val noEvents = paperCreateBody(form, eventsAvailable = false)
        assertNull(noEvents.alertsEnabled)
        val noExpiry = paperCreateBody(form.copy(expiresOn = ""), eventsAvailable = true)
        assertNull(noExpiry.expiresOn)
        assertNull(noExpiry.alertsEnabled)
        assertEquals(DocumentCreateBody(categoryKey = "personal.dni"), paperCreateBody(
            PaperFormState(categoryKey = "personal.dni"),
            eventsAvailable = false,
        ))
    }

    @Test
    fun `edit body clears blank fields with explicit null and keeps the number when blank`() {
        val original = doc(
            "d1",
            subject = "Old",
            expiresOn = "2027-01-15",
            alerts = true,
        )
        val updated = paperUpdateBody(
            original = original,
            form = PaperFormState(
                categoryKey = "vehicle.inspection",
                title = "",
                subject = "",
                issuer = "Mapfre",
                number = "",
                issuedOn = "",
                expiresOn = "",
                alertsEnabled = false,
            ),
            eventsAvailable = true,
        )
        assertEquals("vehicle.inspection", updated.categoryKey)
        assertEquals(JsonNull, updated.title)
        assertEquals(JsonNull, updated.subject)
        assertEquals(JsonPrimitive("Mapfre"), updated.issuer)
        assertNull(updated.number)
        assertEquals(JsonNull, updated.issuedOn)
        assertEquals(JsonNull, updated.expiresOn)
        assertNull("clearing the expiry omits alerts", updated.alertsEnabled)

        val keepAlerts = paperUpdateBody(
            original = original,
            form = PaperFormState(
                categoryKey = original.categoryKey,
                expiresOn = "2027-01-15",
                alertsEnabled = true,
            ),
            eventsAvailable = true,
        )
        assertEquals(JsonPrimitive("2027-01-15"), keepAlerts.expiresOn)
        assertEquals(true, keepAlerts.alertsEnabled)

        val noEvents = paperUpdateBody(
            original = original,
            form = PaperFormState(
                categoryKey = original.categoryKey,
                expiresOn = "2027-01-15",
                alertsEnabled = true,
            ),
            eventsAvailable = false,
        )
        assertNull(noEvents.alertsEnabled)
        assertEquals(JsonPrimitive("2027-01-15"), noEvents.expiresOn)
    }

    @Test
    fun `papers adds no notification type label`() {
        val strings = AppStrings.es
        assertEquals("papers.expiring", notificationTypeLabel("papers.expiring", strings))
        assertEquals("papers.renewal", notificationTypeLabel("papers.renewal", strings))
        assertFalse(notificationTypeLabel("notificationTodoTask", strings).isBlank())
    }

    @Test
    fun `edit form starts from the stored document`() {
        val original = doc(
            "d1",
            title = "Pasaporte de Ana",
            subject = "Ana",
            expiresOn = "2030-05-01",
            alerts = true,
        ).copy(issuer = "Gobierno", issuedOn = "2020-05-01")
        val form = paperFormFromDocument(original)
        assertEquals("personal.dni", form.categoryKey)
        assertEquals("Pasaporte de Ana", form.title)
        assertEquals("Ana", form.subject)
        assertEquals("Gobierno", form.issuer)
        assertEquals("", form.number)
        assertEquals("2020-05-01", form.issuedOn)
        assertEquals("2030-05-01", form.expiresOn)
        assertTrue(form.alertsEnabled)
    }

    @Test
    fun `attachment size and kind labels are human readable`() {
        assertEquals("512 B", formatPaperSize(512))
        assertEquals("20 KB", formatPaperSize(20 * 1024L))
        assertEquals("2.0 MB", formatPaperSize(2L * 1024L * 1024L))
        assertEquals("PDF", paperAttachmentKindLabel("application/pdf", es))
        assertEquals("Foto", paperAttachmentKindLabel("image/jpeg", es))
        assertEquals("Photo", paperAttachmentKindLabel("image/png", en))
        assertEquals("file", paperAttachmentKindIcon("application/pdf"))
        assertEquals("image", paperAttachmentKindIcon("image/png"))
        assertEquals("1 archivo", paperAttachmentsCountLabel(1, es))
        assertEquals("2 archivos", paperAttachmentsCountLabel(2, es))
        assertEquals("1 file", paperAttachmentsCountLabel(1, en))
        assertEquals("3 files", paperAttachmentsCountLabel(3, en))
        assertEquals("Archivos (2)", es.paperFilesCount.replace("{count}", "2"))
        assertTrue(paperAttachmentDate(1_700_000_000_000L, "es").isNotBlank())
    }

    @Test
    fun `category folders keep catalogue order and count visible documents`() {
        val categories = listOf(
            DocumentCategoryOption("personal.dni", "personal", "DNI", 1, "sky", "id-card"),
            DocumentCategoryOption("vehicle.inspection", "vehicle", "ITV", 2, "amber", "clipboard-check"),
            DocumentCategoryOption("vehicle.insurance", "vehicle", "Seguro de vehículo", 3, "rose", "shield"),
            DocumentCategoryOption("other.other", "other", "Otros", 4, "graphite", "file"),
        )
        val groups = listOf(
            DocumentGroupOption("personal", 1, "sky", "user", "Personal"),
            DocumentGroupOption("vehicle", 2, "indigo", "car", "Vehículo"),
            DocumentGroupOption("other", 3, "graphite", "folder", "Otros"),
        )
        val documents = listOf(
            doc("a", "personal.dni", "personal"),
            doc("b", "vehicle.insurance", "vehicle"),
            doc("c", "vehicle.insurance", "vehicle", archivedAt = "2026-12-01"),
            doc("d", "other.other", "other"),
        )

        val folders = paperFolders(documents, categories, groups, DocumentListQuery(), "2026-12-20")
        assertEquals(listOf("personal", "vehicle", "other"), folders.map { it.key })
        val vehicle = folders.first { it.key == "vehicle" }
        assertEquals("Vehículo", vehicle.label)
        assertEquals("indigo", vehicle.color)
        assertEquals("car", vehicle.icon)
        assertEquals(1, vehicle.count)
        assertEquals(listOf("vehicle.inspection", "vehicle.insurance"), vehicle.categories.map { it.key })
        val insurance = vehicle.categories.first { it.key == "vehicle.insurance" }
        assertEquals("Seguro de vehículo", insurance.label)
        assertEquals("rose", insurance.color)
        assertEquals("shield", insurance.icon)
        assertEquals(1, insurance.count)
        assertEquals(0, vehicle.categories.first { it.key == "vehicle.inspection" }.count)

        val withArchived = paperFolders(
            documents,
            categories,
            groups,
            DocumentListQuery(includeArchived = true),
            "2026-12-20",
        )
        assertEquals(2, withArchived.first { it.key == "vehicle" }.count)

        val searched = paperFolders(
            documents,
            categories,
            groups,
            DocumentListQuery(q = "seguro"),
            "2026-12-20",
        )
        assertEquals(0, searched.first { it.key == "personal" }.count)
        assertEquals(1, searched.first { it.key == "vehicle" }.count)
        assertEquals(0, searched.first { it.key == "other" }.count)
    }

    @Test
    fun `paper view preference round-trips and invalid values fall back to All`() {
        val all = PaperViewPreference()
        assertEquals("all", encodePaperViewPreference(all))
        assertEquals(all, parsePaperViewPreference("all"))
        assertEquals(all, parsePaperViewPreference(null))
        assertEquals(all, parsePaperViewPreference(""))
        assertEquals(all, parsePaperViewPreference("garbage"))
        assertEquals(all, parsePaperViewPreference("folders||personal.dni"))
        assertEquals(all, parsePaperViewPreference("folders|has space|"))
        assertEquals(all, parsePaperViewPreference("tree"))

        val root = PaperViewPreference(PaperViewMode.FOLDERS)
        assertEquals("folders||", encodePaperViewPreference(root))
        assertEquals(root, parsePaperViewPreference(encodePaperViewPreference(root)))

        val category = PaperViewPreference(
            PaperViewMode.FOLDERS,
            "vehicle",
            "vehicle.insurance",
        )
        assertEquals("folders|vehicle|vehicle.insurance", encodePaperViewPreference(category))
        assertEquals(category, parsePaperViewPreference(encodePaperViewPreference(category)))
    }

    @Test
    fun `paper view preference is saved and restored through the app preference store`() {
        val values = mutableMapOf<String, String>()
        val store = object : com.rferic.zero27apps.StringStore {
            override fun get(key: String): String? = values[key]
            override fun put(key: String, value: String) {
                values[key] = value
            }
            override fun remove(key: String) {
                values.remove(key)
            }
        }
        val prefs = PaperViewPreferenceStore(store)
        assertEquals(PaperViewPreference(), prefs.load())

        val chosen = PaperViewPreference(PaperViewMode.FOLDERS, "vehicle", "vehicle.insurance")
        prefs.save(chosen)
        assertEquals("papers.view", PaperViewPreferenceStore.KEY)
        assertEquals("folders|vehicle|vehicle.insurance", values["papers.view"])
        assertEquals(chosen, prefs.load())

        prefs.save(PaperViewPreference(PaperViewMode.FOLDERS))
        assertEquals(PaperViewPreference(PaperViewMode.FOLDERS), prefs.load())

        prefs.save(PaperViewPreference(PaperViewMode.ALL))
        assertEquals(PaperViewPreference(), prefs.load())

        values["papers.view"] = "not a valid preference"
        assertEquals(PaperViewPreference(), prefs.load())
    }

    @Test
    fun `paper view preference is sanitized against the loaded catalogue`() {
        val categories = listOf(
            DocumentCategoryOption("personal.dni", "personal", "DNI", 1, "sky", "id-card"),
            DocumentCategoryOption("vehicle.insurance", "vehicle", "Seguro", 2, "rose", "shield"),
        )
        val groups = listOf(
            DocumentGroupOption("personal", 1, "sky", "user", "Personal"),
            DocumentGroupOption("vehicle", 2, "indigo", "car", "Vehículo"),
        )
        val valid = PaperViewPreference(PaperViewMode.FOLDERS, "vehicle", "vehicle.insurance")
        assertEquals(valid, sanitizePaperViewPreference(valid, categories, groups))
        assertEquals(
            PaperViewPreference(PaperViewMode.FOLDERS, "vehicle"),
            sanitizePaperViewPreference(
                PaperViewPreference(PaperViewMode.FOLDERS, "vehicle"),
                categories,
                groups,
            ),
        )
        assertEquals(
            PaperViewPreference(PaperViewMode.FOLDERS),
            sanitizePaperViewPreference(
                PaperViewPreference(PaperViewMode.FOLDERS),
                categories,
                groups,
            ),
        )
        assertEquals(
            PaperViewPreference(),
            sanitizePaperViewPreference(
                PaperViewPreference(PaperViewMode.FOLDERS, "gone"),
                categories,
                groups,
            ),
        )
        assertEquals(
            PaperViewPreference(),
            sanitizePaperViewPreference(
                PaperViewPreference(PaperViewMode.FOLDERS, "personal", "vehicle.insurance"),
                categories,
                groups,
            ),
        )
        assertEquals(
            PaperViewPreference(),
            sanitizePaperViewPreference(
                PaperViewPreference(PaperViewMode.ALL, "vehicle"),
                categories,
                groups,
            ),
        )
    }

    @Test
    fun `category search filters by category and group label ignoring accents and case`() {
        val categories = listOf(
            DocumentCategoryOption("personal.dni", "personal", "DNI", 1, "sky", "id-card"),
            DocumentCategoryOption("vehicle.inspection", "vehicle", "ITV", 6, "amber", "clipboard-check"),
            DocumentCategoryOption("vehicle.insurance", "vehicle", "Seguro de vehículo", 7, "rose", "shield"),
            DocumentCategoryOption("work.payslip", "work", "Nómina", 16, "emerald", "file-badge"),
        )
        val groups = listOf(
            DocumentGroupOption("work", 3, "emerald", "file-badge", "Trabajo"),
            DocumentGroupOption("personal", 1, "sky", "user", "Personal"),
            DocumentGroupOption("vehicle", 2, "indigo", "car", "Vehículo"),
        )

        val all = searchPaperCategories("", categories, groups)
        assertEquals(listOf("personal", "vehicle", "work"), all.map { it.group.key })
        assertEquals(listOf("vehicle.inspection", "vehicle.insurance"), all[1].categories.map { it.key })

        val vehicle = searchPaperCategories("vehiculo", categories, groups)
        assertEquals(listOf("vehicle"), vehicle.map { it.group.key })
        assertEquals(listOf("vehicle.inspection", "vehicle.insurance"), vehicle.single().categories.map { it.key })

        val seguro = searchPaperCategories("SEGURO", categories, groups)
        assertEquals(listOf("vehicle.insurance"), seguro.single().categories.map { it.key })

        val trabajo = searchPaperCategories("trabajo", categories, groups)
        assertEquals(listOf("work"), trabajo.map { it.group.key })
        assertEquals(listOf("work.payslip"), trabajo.single().categories.map { it.key })

        val nomina = searchPaperCategories("nomina", categories, groups)
        assertEquals(listOf("work.payslip"), nomina.single().categories.map { it.key })

        assertTrue(searchPaperCategories("zzz", categories, groups).isEmpty())
    }

    @Test
    fun `pending attachments append with stable keys, respect the limit and remove by key`() {
        val first = PaperAttachmentInput(PaperAttachmentMimes.JPEG, ByteArray(10), "foto.jpg")
        val second = PaperAttachmentInput(PaperAttachmentMimes.PDF, ByteArray(20), "dni.pdf")
        val initial = paperAddPending(emptyList(), listOf(first, second), nextKey = 4)
        assertEquals(listOf(4, 5), initial.map { it.key })
        assertEquals(listOf("image/jpeg", "application/pdf"), initial.map { it.input.mime })
        assertEquals(listOf("foto.jpg", "dni.pdf"), initial.map { it.input.originalName })

        val removed = paperRemovePending(initial, 4)
        assertEquals(listOf(5), removed.map { it.key })
        assertEquals("dni.pdf", removed.single().input.originalName)

        val full = List(PAPER_MAX_ATTACHMENTS_PER_DOCUMENT) { index ->
            PaperPendingAttachment(key = index, input = PaperAttachmentInput(PaperAttachmentMimes.JPEG, byteArrayOf(1)))
        }
        val error = assertThrows(PaperAttachmentException::class.java) {
            paperAddPending(full, listOf(first), nextKey = 100)
        }
        assertEquals(PaperAttachmentError.TOO_MANY_ATTACHMENTS, error.error)
        assertEquals(full, paperAddPending(full, emptyList(), nextKey = 100))
    }

    @Test
    fun `paper dates format for the locale and round trip through picker millis`() {
        val es = paperDateFormat("2027-01-15", "es")
        assertTrue(es.isNotBlank())
        assertTrue(es != "2027-01-15")
        assertTrue(es.contains("2027"))
        val en = paperDateFormat("2027-01-15", "en")
        assertTrue(en.isNotBlank())
        assertTrue(en != "2027-01-15")
        assertEquals("", paperDateFormat("", "es"))
        assertEquals("not-a-date", paperDateFormat("not-a-date", "es"))

        val millis = paperDateToPickerMillis("2027-01-15")
        assertNotNull(millis)
        assertEquals("2027-01-15", paperDateFromPickerMillis(millis))
        assertNull(paperDateToPickerMillis("2027-13-40"))
        assertNull(paperDateToPickerMillis(""))
        assertEquals("", paperDateFromPickerMillis(null))
    }

    @Test
    fun `renewal expiry must be a real later day and default advances one year`() {
        assertEquals(PaperRenewalIssue.INVALID_DATE, paperRenewalExpiryIssue("", "2027-01-15"))
        assertEquals(PaperRenewalIssue.INVALID_DATE, paperRenewalExpiryIssue("2027-02-31", "2027-01-15"))
        assertEquals(
            PaperRenewalIssue.EXPIRY_NOT_ADVANCED,
            paperRenewalExpiryIssue("2027-01-15", "2027-01-15"),
        )
        assertEquals(
            PaperRenewalIssue.EXPIRY_NOT_ADVANCED,
            paperRenewalExpiryIssue("2026-12-31", "2027-01-15"),
        )
        assertNull(paperRenewalExpiryIssue("2027-01-16", "2027-01-15"))

        assertEquals("2028-01-15", paperRenewalDefaultExpiry("2027-01-15", "2026-12-23"))
        assertEquals("2027-12-23", paperRenewalDefaultExpiry("2026-01-01", "2026-12-23"))
        assertEquals("", paperRenewalDefaultExpiry("2027-01-15", "not-a-date"))
    }

    @Test
    fun `renewal number keeps or normalizes the replacement and rejects blank change`() {
        assertNull(paperRenewalNumberIssue(PaperRenewalNumberMode.KEEP, ""))
        assertEquals(
            PaperRenewalIssue.NUMBER_REQUIRED,
            paperRenewalNumberIssue(PaperRenewalNumberMode.CHANGE, "   "),
        )
        assertNull(paperRenewalNumberIssue(PaperRenewalNumberMode.CHANGE, " 4821 0934 7710 1190 "))
        assertNull(paperRenewalFinishNumber(PaperRenewalNumberMode.KEEP, "ignored"))
        assertEquals(
            "4821 0934 7710 1190",
            paperRenewalFinishNumber(PaperRenewalNumberMode.CHANGE, "  4821 0934   7710 1190 "),
        )
    }

    @Test
    fun `renewal file plan counts duplicates, moves and the document limit`() {
        assertEquals(
            10,
            paperRenewalTotalAfter(
                totalExisting = 5,
                currentCycleCount = 5,
                filesSource = PaperRenewalFilesSource.USE_CURRENT,
                newFileCount = 0,
                oldFilesAction = PaperOldCycleFilesAction.KEEP,
            ),
        )
        assertEquals(
            5,
            paperRenewalTotalAfter(
                totalExisting = 5,
                currentCycleCount = 5,
                filesSource = PaperRenewalFilesSource.USE_CURRENT,
                newFileCount = 0,
                oldFilesAction = PaperOldCycleFilesAction.DELETE,
            ),
        )
        assertEquals(
            6,
            paperRenewalTotalAfter(
                totalExisting = 5,
                currentCycleCount = 2,
                filesSource = PaperRenewalFilesSource.NEW_FILES,
                newFileCount = 1,
                oldFilesAction = PaperOldCycleFilesAction.KEEP,
            ),
        )
        assertEquals(
            4,
            paperRenewalTotalAfter(
                totalExisting = 5,
                currentCycleCount = 2,
                filesSource = PaperRenewalFilesSource.NEW_FILES,
                newFileCount = 1,
                oldFilesAction = PaperOldCycleFilesAction.DELETE,
            ),
        )
        assertEquals(
            15,
            paperRenewalFileSlots(5, 2, PaperOldCycleFilesAction.KEEP),
        )
        assertEquals(
            17,
            paperRenewalFileSlots(5, 2, PaperOldCycleFilesAction.DELETE),
        )
        assertEquals(
            PaperRenewalIssue.FILES_REQUIRED,
            paperRenewalFilesIssue(
                PaperRenewalFilesSource.NEW_FILES,
                newFileCount = 0,
                totalExisting = 0,
                currentCycleCount = 0,
                oldFilesAction = PaperOldCycleFilesAction.KEEP,
            ),
        )
        assertNull(
            paperRenewalFilesIssue(
                PaperRenewalFilesSource.USE_CURRENT,
                newFileCount = 0,
                totalExisting = 0,
                currentCycleCount = 0,
                oldFilesAction = PaperOldCycleFilesAction.KEEP,
            ),
        )
        assertEquals(
            PaperRenewalIssue.TOO_MANY_FILES,
            paperRenewalFilesIssue(
                PaperRenewalFilesSource.NEW_FILES,
                newFileCount = 1,
                totalExisting = 20,
                currentCycleCount = 20,
                oldFilesAction = PaperOldCycleFilesAction.KEEP,
            ),
        )
        assertNull(
            paperRenewalFilesIssue(
                PaperRenewalFilesSource.NEW_FILES,
                newFileCount = 1,
                totalExisting = 20,
                currentCycleCount = 20,
                oldFilesAction = PaperOldCycleFilesAction.DELETE,
            ),
        )
        assertEquals(
            "Elige una fecha de caducidad válida.",
            paperRenewalIssueLabel(PaperRenewalIssue.INVALID_DATE, es),
        )
        assertEquals(
            "Un documento admite como máximo 20 archivos",
            paperRenewalIssueLabel(PaperRenewalIssue.TOO_MANY_FILES, es),
        )
        assertTrue(paperRenewalIssueLabel(PaperRenewalIssue.NUMBER_REQUIRED, en).isNotBlank())
        assertTrue(paperRenewalIssueLabel(PaperRenewalIssue.FILES_REQUIRED, en).isNotBlank())
    }

    @Test
    fun `attachment cycles group current files apart from each renewal cycle`() {
        fun attachment(id: String, cycleId: String?, createdAt: Long) = PaperAttachment(
            documentId = "doc-1",
            attachmentId = id,
            kind = PaperAttachmentKind.PHOTO,
            mime = PaperAttachmentMimes.JPEG,
            size = 10,
            createdAt = createdAt,
            cycleId = cycleId,
        )
        val groups = groupPaperAttachmentsByCycle(
            listOf(
                attachment("b", "cycle-1", 20),
                attachment("current", null, 30),
                attachment("a", "cycle-1", 10),
                attachment("old", "cycle-0", 5),
            ),
        )
        assertEquals(listOf("current"), groups.current.map { it.attachmentId })
        assertEquals(listOf("a", "b"), groups.byCycle.getValue("cycle-1").map { it.attachmentId })
        assertEquals(listOf("old"), groups.byCycle.getValue("cycle-0").map { it.attachmentId })
    }

    @Test
    fun `cycle records map labels, masked number, state and upsert order`() {
        val cycle = PaperRenewalCycleRecord(
            id = "c1",
            documentId = "doc-1",
            expiresBefore = "2024-03-01",
            expiresAfter = "2027-03-01",
            startedOn = "2026-12-21",
            finishedOn = "2026-12-21",
            numberLast4 = "1190",
        )
        assertEquals("Ciclo 2024", paperCycleTitle(cycle, es))
        assertEquals("Cycle 2024", paperCycleTitle(cycle, en))
        assertEquals(
            "Ciclo anterior",
            paperCycleTitle(cycle.copy(expiresBefore = null, startedOn = ""), es),
        )
        assertEquals("•••• 1190", paperCycleNumberLabel("1190", es))
        assertEquals("Sin número", paperCycleNumberLabel(null, es))
        assertEquals("Renovado", paperCycleStateLabel(cycle, es))
        assertEquals("En trámite", paperCycleStateLabel(cycle.copy(finishedOn = null), es))

        val newer = cycle.copy(id = "c2", expiresBefore = "2027-03-01")
        val upserted = paperUpsertCycle(listOf(cycle), newer)
        assertEquals(listOf("c2", "c1"), upserted.map { it.id })
        val replaced = paperUpsertCycle(upserted, newer.copy(numberLast4 = "9999"))
        assertEquals(listOf("c2", "c1"), replaced.map { it.id })
        assertEquals("9999", replaced.first().numberLast4)

        val mapped = paperRenewalCycleRecord(
            DocumentRenewalCycleDto(
                id = "c3",
                documentId = "doc-1",
                expiresBefore = "2025-01-01",
                expiresAfter = "2028-01-01",
                startedOn = "2026-12-22",
                finishedOn = "2026-12-22",
                numberLast4 = "5678",
            ),
        )
        assertEquals(cycle.copy(id = "c3", expiresBefore = "2025-01-01", expiresAfter = "2028-01-01", startedOn = "2026-12-22", finishedOn = "2026-12-22", numberLast4 = "5678"), mapped)
    }
}
