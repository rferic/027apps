package com.rferic.zero27apps.ui.screens

import com.rferic.zero27apps.ui.i18n.Strings
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.Instant
import java.time.ZoneId

class DocumentExpiryTest {
    private val today = "2026-12-20"

    private val strings = Strings(
        mapOf(
            "documentExpiryNoDate" to "No expiry date",
            "documentExpiryUpToDate" to "Up to date",
            "documentExpiryToday" to "Expires today",
            "documentExpiryExpiredDaysAgo" to "Expired {days} days ago",
            "documentExpiryExpiredOneDayAgo" to "Expired 1 day ago",
            "documentExpiryInDays" to "Expires in {days} days",
            "documentExpiryInOneDay" to "Expires in 1 day",
            "documentExpiryBand" to "≤ {days} days",
            "documentExpiringSoon" to "Expiring soon",
        ),
    )

    @Test
    fun `bands use the 60, 30 and 7 day thresholds`() {
        assertEquals(listOf(60, 30, 7), EXPIRY_BANDS_DAYS)
        assertEquals(60, DUE_SOON_WINDOW_DAYS)
        val cases = listOf(
            Triple<String?, Int?, ExpiryStatus>(null, null, ExpiryStatus.NONE),
            Triple("2026-12-19", -1, ExpiryStatus.EXPIRED),
            Triple("2026-12-20", 0, ExpiryStatus.DUE_7),
            Triple("2026-12-26", 6, ExpiryStatus.DUE_7),
            Triple("2026-12-27", 7, ExpiryStatus.DUE_7),
            Triple("2026-12-28", 8, ExpiryStatus.DUE_30),
            Triple("2027-01-19", 30, ExpiryStatus.DUE_30),
            Triple("2027-01-20", 31, ExpiryStatus.DUE_60),
            Triple("2027-02-18", 60, ExpiryStatus.DUE_60),
            Triple("2027-02-19", 61, ExpiryStatus.OK),
        )
        for ((expiresOn, days, status) in cases) {
            val projection = projectExpiry(expiresOn, today)
            assertEquals(expiresOn, days, projection.daysLeft)
            assertEquals(expiresOn, status, projection.status)
        }
        assertNull(projectExpiry("2027-06-01", today).bandDays)
        assertEquals(7, projectExpiry("2026-12-25", today).bandDays)
        assertEquals(30, projectExpiry("2027-01-15", today).bandDays)
        assertEquals(60, projectExpiry("2027-02-10", today).bandDays)
    }

    @Test
    fun `today follows the instance timezone`() {
        val now = Instant.parse("2026-12-20T23:30:00Z")
        val madrid = projectExpiryAt("2026-12-21", now, ZoneId.of("Europe/Madrid"))
        assertEquals(0, madrid.daysLeft)
        assertEquals(ExpiryStatus.DUE_7, madrid.status)
        val utc = projectExpiryAt("2026-12-21", now, ZoneId.of("UTC"))
        assertEquals(1, utc.daysLeft)
    }

    @Test
    fun `labels show today, days or expiry without naming events`() {
        assertEquals("No expiry date", expiryLabel(projectExpiry(null, today), strings))
        assertEquals("Expires today", expiryLabel(projectExpiry("2026-12-20", today), strings))
        assertEquals("Expires in 5 days", expiryLabel(projectExpiry("2026-12-25", today), strings))
        assertEquals("Expires in 1 day", expiryLabel(projectExpiry("2026-12-21", today), strings))
        assertEquals("Expired 1 day ago", expiryLabel(projectExpiry("2026-12-19", today), strings))
        assertEquals("Expired 3 days ago", expiryLabel(projectExpiry("2026-12-17", today), strings))
        assertEquals("Up to date", expiryLabel(projectExpiry("2027-06-01", today), strings))
        assertEquals("≤ 7 days", bandLabel(projectExpiry("2026-12-25", today), strings))
        assertNull(bandLabel(projectExpiry("2027-06-01", today), strings))
        val labels = listOf(
            expiryLabel(projectExpiry(null, today), strings),
            expiryLabel(projectExpiry("2026-12-20", today), strings),
            expiryLabel(projectExpiry("2026-12-25", today), strings),
            expiryLabel(projectExpiry("2026-12-17", today), strings),
            expiryLabel(projectExpiry("2027-06-01", today), strings),
            strings.documentExpiringSoon,
        )
        val forbidden = Regex("event|aviso|alert|notific|recordator|reminder", RegexOption.IGNORE_CASE)
        for (label in labels) assertFalse(label, forbidden.containsMatchIn(label))
    }

    @Test
    fun `due soon keeps upcoming documents in order without archived, expired or no date`() {
        val rows = listOf(
            DocumentExpiryRow("ok", "personal.dni", expiresOn = "2027-06-01"),
            DocumentExpiryRow("overdue", "personal.dni", expiresOn = "2026-12-01"),
            DocumentExpiryRow("today", "personal.dni", expiresOn = "2026-12-20"),
            DocumentExpiryRow("window", "personal.dni", expiresOn = "2027-02-18"),
            DocumentExpiryRow("past", "personal.dni", expiresOn = "2027-02-19"),
            DocumentExpiryRow("none", "personal.dni", expiresOn = null),
            DocumentExpiryRow("archived", "personal.dni", expiresOn = "2026-12-25", archived = true),
        )
        assertEquals(
            listOf("today", "window"),
            dueSoonDocuments(rows, today).map { it.document.id },
        )
        assertEquals(
            listOf("today", "window", "past"),
            dueSoonDocuments(rows, today, 90).map { it.document.id },
        )
        assertTrue(isDueSoon(projectExpiry("2026-12-20", today)))
        assertFalse(isDueSoon(projectExpiry("2026-12-19", today)))
        assertFalse(isDueSoon(projectExpiry(null, today)))
    }

    @Test
    fun `list filters by category, group and translated category name and sorts by expiry or category`() {
        val categories = listOf(
            DocumentCategoryOption("personal.dni", "personal", "DNI", 1),
            DocumentCategoryOption("vehicle.inspection", "vehicle", "ITV", 6),
            DocumentCategoryOption("vehicle.insurance", "vehicle", "Seguro de vehículo", 7),
            DocumentCategoryOption("home.insurance", "home", "Seguro de hogar", 10),
            DocumentCategoryOption("other.other", "other", "Otros", 17),
        )
        val groups = listOf(
            DocumentGroupOption("personal", 1),
            DocumentGroupOption("vehicle", 2),
            DocumentGroupOption("home", 3),
            DocumentGroupOption("other", 4),
        )
        val rows = listOf(
            DocumentExpiryRow("no-expiry", "other.other", subject = "Papeles"),
            DocumentExpiryRow("dni-ok", "personal.dni", expiresOn = "2027-06-01"),
            DocumentExpiryRow(
                "car-insurance",
                "vehicle.insurance",
                subject = "Coche de Ana",
                expiresOn = "2027-01-15",
            ),
            DocumentExpiryRow("car-itv", "vehicle.inspection", expiresOn = "2026-12-05"),
            DocumentExpiryRow("home", "home.insurance", expiresOn = "2026-12-20"),
            DocumentExpiryRow(
                "archived",
                "personal.dni",
                expiresOn = "2026-12-25",
                archived = true,
            ),
        )

        val defaultOrder = listDocuments(rows, DocumentListQuery(), today, categories, groups)
        assertEquals(
            listOf("car-itv", "home", "car-insurance", "dni-ok", "no-expiry"),
            defaultOrder.map { it.document.id },
        )
        val byCategory = listDocuments(
            rows,
            DocumentListQuery(sort = DocumentSort.CATEGORY),
            today,
            categories,
            groups,
        )
        assertEquals(
            listOf("dni-ok", "car-itv", "car-insurance", "home", "no-expiry"),
            byCategory.map { it.document.id },
        )
        val vehicle = listDocuments(
            rows,
            DocumentListQuery(groupKey = "vehicle"),
            today,
            categories,
            groups,
        )
        assertEquals(listOf("car-itv", "car-insurance"), vehicle.map { it.document.id })
        val vehicleByCategories = listDocuments(
            rows,
            DocumentListQuery(groupCategories = listOf("vehicle.inspection", "vehicle.insurance")),
            today,
            categories,
            groups,
        )
        assertEquals(listOf("car-itv", "car-insurance"), vehicleByCategories.map { it.document.id })
        val category = listDocuments(
            rows,
            DocumentListQuery(categoryKey = "vehicle.insurance"),
            today,
            categories,
            groups,
        )
        assertEquals(listOf("car-insurance"), category.map { it.document.id })
        val bySearch = listDocuments(
            rows,
            DocumentListQuery(q = "SEGURO DE VEHICULO"),
            today,
            categories,
            groups,
        )
        assertEquals(listOf("car-insurance"), bySearch.map { it.document.id })
        val bySubject = listDocuments(
            rows,
            DocumentListQuery(q = "coche de ana"),
            today,
            categories,
            groups,
        )
        assertEquals(listOf("car-insurance"), bySubject.map { it.document.id })
        val band = listDocuments(
            rows,
            DocumentListQuery(expiryStatus = ExpiryStatus.DUE_30),
            today,
            categories,
            groups,
        )
        assertEquals(listOf("car-insurance"), band.map { it.document.id })
        val archived = listDocuments(
            rows,
            DocumentListQuery(categoryKey = "personal.dni", includeArchived = true),
            today,
            categories,
            groups,
        )
        assertEquals(listOf("archived", "dni-ok"), archived.map { it.document.id })
    }

    @Test
    fun `alerts switch needs expiry, non archived document and available port`() {
        assertTrue(canOfferAlertsSwitch("2027-01-01", archived = false, eventLinkAvailable = true))
        assertFalse(canOfferAlertsSwitch(null, archived = false, eventLinkAvailable = true))
        assertFalse(canOfferAlertsSwitch("2027-01-01", archived = false, eventLinkAvailable = false))
        assertFalse(canOfferAlertsSwitch("2027-01-01", archived = true, eventLinkAvailable = true))
    }

    @Test
    fun `search looks at the document title as well as the subject and category`() {
        val categories = listOf(
            DocumentCategoryOption("personal.card", "personal", "Tarjeta", 7),
            DocumentCategoryOption("vehicle.insurance", "vehicle", "Seguro de vehículo", 13),
        )
        val groups = listOf(DocumentGroupOption("personal", 1), DocumentGroupOption("vehicle", 2))
        val rows = listOf(
            DocumentExpiryRow("card", "personal.card", title = "Visa Oro", subject = "Ana"),
            DocumentExpiryRow("car", "vehicle.insurance", title = "Poliza coche", subject = "Coche de Ana"),
        )
        val byTitle = listDocuments(rows, DocumentListQuery(q = "visa"), "2026-12-20", categories, groups)
        assertEquals(listOf("card"), byTitle.map { it.document.id })
        val byTitleAccent = listDocuments(rows, DocumentListQuery(q = "poliza"), "2026-12-20", categories, groups)
        assertEquals(listOf("car"), byTitleAccent.map { it.document.id })
        val bySubject = listDocuments(rows, DocumentListQuery(q = "ana"), "2026-12-20", categories, groups)
        assertEquals(setOf("card", "car"), bySubject.map { it.document.id }.toSet())
    }
}
