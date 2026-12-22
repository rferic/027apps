package com.rferic.zero27apps.ui.screens

import com.rferic.zero27apps.data.WidgetDto
import com.rferic.zero27apps.ui.i18n.AppStrings
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import kotlinx.serialization.json.putJsonObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/**
 * The `dates.next` home widget card: the server sends the number of days and
 * the English keys plus `params.title`; the app names the module and phrase in
 * the device language and replaces the title placeholder.
 */
class DatesWidgetTest {
    private fun datesWidget(value: String, title: String? = null) = WidgetDto(
        key = "dates.next",
        title = "Days to next event",
        moduleKey = "dates",
        data = buildJsonObject {
            put("value", value)
            put("label", "Days to next event")
            if (title != null) {
                put("detail", "{title}")
                putJsonObject("params") { put("title", title) }
            }
        },
    )

    @Test
    fun `days to the next event show the module label and the event title`() {
        val widget = datesWidget("4", "Dentist")
        val resolved = widgetValue(widget)
        val copy = widgetCopy(widget, resolved, AppStrings.es)
        assertEquals("Fechas", copy.title)
        assertEquals("Días hasta el próximo evento", copy.label)
        assertEquals("Dentist", copy.detail)
        assertEquals("4", resolved?.value)
    }

    @Test
    fun `no upcoming event shows the empty sentence instead of a zero title`() {
        val widget = datesWidget("0")
        val resolved = widgetValue(widget)
        val copy = widgetCopy(widget, resolved, AppStrings.en)
        assertEquals("Dates", copy.title)
        assertEquals("No upcoming events.", copy.detail)
    }

    @Test
    fun `a quoted title is not confused with another placeholder`() {
        assertEquals("Next: Dentist", substituteWidgetParams("Next: {title}", mapOf("title" to "Dentist")))
        assertNull(substituteWidgetParams(null, emptyMap()))
        // The placeholder is replaced only by a scalar params entry.
        assertEquals("{unknown}", substituteWidgetParams("{unknown}", mapOf("title" to "Dentist")))
        assertEquals(
            JsonPrimitive("5"),
            widgetValue(datesWidget("5"))?.let { JsonPrimitive(it.value) },
        )
        assertNull(widgetValue(WidgetDto(key = "dates.next", data = null)))
    }
}
