package com.rferic.zero27apps.ui.screens

import com.rferic.zero27apps.data.WidgetDto
import com.rferic.zero27apps.ui.i18n.AppStrings
import com.rferic.zero27apps.ui.i18n.Strings
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import kotlinx.serialization.json.putJsonObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNull
import org.junit.Test

/**
 * The papers home widgets send English keys and category labels from the
 * server; the app translates the labels, the category and the no-expiry state
 * in the device language.
 */
class PapersWidgetTest {
    private val categoryLabels = listOf(
        "Identity card",
        "Card",
        "Passport",
        "Driving licence",
        "Birth certificate",
        "Marriage certificate",
        "Criminal record certificate",
        "Family book",
        "Custody or guardianship",
        "Minor travel permit",
        "School scholarship or aid",
        "Health card",
        "Vaccination certificate",
        "Medical insurance",
        "Medical report",
        "Employment contract",
        "Payslip",
        "Work history report",
        "Employer certificate",
        "Severance settlement",
        "Income tax return",
        "Title deed",
        "Lease agreement",
        "Home insurance",
        "Energy certificate",
        "Mortgage",
        "Vehicle registration",
        "Vehicle inspection",
        "Vehicle insurance",
        "Bill of sale",
        "Academic degree",
        "Academic certificate",
        "Enrolment",
        "Visa",
        "Travel insurance",
        "Travel booking",
        "Veterinary record",
        "Pet insurance",
        "Other",
    )

    private val locales = listOf(
        "en" to AppStrings.en,
        "es" to AppStrings.es,
        "ca" to AppStrings.ca,
        "it" to AppStrings.it,
        "fr" to AppStrings.fr,
        "de" to AppStrings.de,
        "pt" to AppStrings.pt,
        "gl" to AppStrings.gl,
        "eu" to AppStrings.eu,
    )

    private fun summary(value: String, label: String, detail: String? = null) = WidgetDto(
        key = "papers.summary",
        title = "Next renewal",
        moduleKey = "papers",
        data = buildJsonObject {
            put("value", value)
            put("label", label)
            if (detail != null) put("detail", detail)
        },
    )

    private fun metric() = WidgetDto(
        key = "papers.metric",
        title = "Renewals in window",
        moduleKey = "papers",
        data = buildJsonObject {
            put("value", "2")
            put("label", "Renewals in window")
            put("detail", "In progress {in_progress} · Expired {expired}")
            putJsonObject("params") {
                put("in_progress", 1)
                put("expired", 1)
            }
        },
    )

    @Test
    fun `next renewal shows the translated title, label and category`() {
        val widget = summary("4", "Next renewal", "Passport")
        val copy = widgetCopy(widget, widgetValue(widget), AppStrings.es)

        assertEquals("Próxima renovación", copy.title)
        assertEquals("Próxima renovación", copy.label)
        assertEquals("Pasaporte", copy.detail)
    }

    @Test
    fun `no expiry date shows the translated empty state`() {
        val widget = summary("0", "No expiry date")
        val copy = widgetCopy(widget, widgetValue(widget), AppStrings.es)

        assertEquals("Próxima renovación", copy.title)
        assertEquals("Sin caducidad", copy.label)
        assertNull(copy.detail)
    }

    @Test
    fun `panel metric translates its label and detail params`() {
        val widget = metric()
        val copy = widgetCopy(widget, widgetValue(widget), AppStrings.es)

        assertEquals("Renovaciones en ventana", copy.title)
        assertEquals("Renovaciones en ventana", copy.label)
        assertEquals("En trámite 1 · Caducados 1", copy.detail)
    }

    @Test
    fun `every category label is translated in the nine locales`() {
        for ((locale, strings) in locales) {
            for (label in categoryLabels) {
                val translated = strings.paperCategoryLabel(label)
                assertEquals("$locale: $label must not be blank", true, translated.isNotBlank())
                if (locale != "en" && !(locale == "fr" && label == "Visa")) {
                    assertNotEquals("$locale: $label was not translated", label, translated)
                }
            }
        }
        assertEquals("Pasaporte", AppStrings.es.paperCategoryLabel("Passport"))
        assertEquals("DNI", AppStrings.es.paperCategoryLabel("Identity card"))
        assertEquals("Tarjeta", AppStrings.es.paperCategoryLabel("Card"))
        assertEquals("Card", AppStrings.en.paperCategoryLabel("Card"))
        assertEquals("Otros", AppStrings.es.paperCategoryLabel("Other"))
        assertEquals("Unknown category", AppStrings.es.paperCategoryLabel("Unknown category"))
    }

    @Test
    fun `the widget labels exist in the nine locales`() {
        for ((locale, strings) in locales) {
            assertEquals("$locale next renewal", true, strings.paperWidgetNextRenewal.isNotBlank())
            assertEquals("$locale no expiry", true, strings.paperWidgetNoExpiry.isNotBlank())
            assertEquals("$locale window", true, strings.paperWidgetRenewalsWindow.isNotBlank())
            assertEquals(
                "$locale detail",
                true,
                strings.paperWidgetRenewalDetail.contains("{in_progress}") &&
                    strings.paperWidgetRenewalDetail.contains("{expired}"),
            )
        }
        assertEquals("Próxima renovación", AppStrings.es.paperWidgetNextRenewal)
        assertEquals("Sin caducidad", AppStrings.es.paperWidgetNoExpiry)
        assertEquals("Renovaciones en ventana", AppStrings.es.paperWidgetRenewalsWindow)
    }
}
