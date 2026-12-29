package com.rferic.zero27apps.ui.screens

import com.rferic.zero27apps.data.WidgetDto
import com.rferic.zero27apps.ui.i18n.AppStrings
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import kotlinx.serialization.json.putJsonObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** The `routines.next_app` and `routines.today_app` home cards translate the server's English keys. */
class RoutinesWidgetTest {
    private fun nextWidget(value: String, title: String?) = WidgetDto(
        key = "routines.next_app",
        title = "Next routine",
        moduleKey = "routines",
        data = buildJsonObject {
            put("value", value)
            put("label", "Next routine")
            if (title != null) {
                put("detail", "{title}")
                putJsonObject("params") { put("title", title) }
            }
        },
    )

    private fun todayWidget(value: String, nextTitle: String?) = WidgetDto(
        key = "routines.today_app",
        title = "Pending today",
        moduleKey = "routines",
        data = buildJsonObject {
            put("value", value)
            put("label", "Pending today")
            if (nextTitle != null) {
                put("detail", "Next: {title}")
                putJsonObject("params") { put("title", nextTitle) }
            }
        },
    )

    @Test
    fun `next routine shows minutes and the routine title`() {
        val widget = nextWidget("45", "Vitamin")
        val resolved = widgetValue(widget)
        val copy = widgetCopy(widget, resolved, AppStrings.es)
        assertEquals("Próxima rutina", copy.title)
        assertEquals("Próxima rutina", copy.label)
        assertEquals("Vitamin", copy.detail)
        assertEquals("45", resolved?.value)
    }

    @Test
    fun `no upcoming routine shows the empty sentence`() {
        val widget = nextWidget("0", null)
        val copy = widgetCopy(widget, widgetValue(widget), AppStrings.en)
        assertEquals("Next routine", copy.title)
        assertEquals("No upcoming routines.", copy.detail)
    }

    @Test
    fun `pending today shows the count and the next pending routine title`() {
        val widget = todayWidget("3", "Vitamin")
        val resolved = widgetValue(widget)
        val copy = widgetCopy(widget, resolved, AppStrings.es)
        assertEquals("Pendientes hoy", copy.title)
        assertEquals("Pendientes hoy", copy.label)
        assertEquals("Vitamin", copy.detail)
        assertEquals("3", resolved?.value)
        val emptyCopy = widgetCopy(todayWidget("0", null), widgetValue(todayWidget("0", null)), AppStrings.es)
        assertEquals("Pendientes hoy", emptyCopy.title)
        assertNull(emptyCopy.detail)
    }
}
