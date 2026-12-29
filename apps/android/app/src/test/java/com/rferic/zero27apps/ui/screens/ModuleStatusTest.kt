package com.rferic.zero27apps.ui.screens

import com.rferic.zero27apps.data.ModuleBrandingDto
import com.rferic.zero27apps.data.ModuleDto
import com.rferic.zero27apps.data.WidgetDto
import com.rferic.zero27apps.ui.i18n.AppStrings
import com.rferic.zero27apps.ui.privacy.formatMoney
import kotlinx.serialization.json.Json
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** The Módulos live list's status copy and filters (direction B). */
class ModuleStatusTest {
    private val strings = AppStrings.es
    private val json = Json { ignoreUnknownKeys = true }

    private fun module(key: String, name: String) = ModuleDto(
        key = key,
        name = name,
        version = "1.0.0",
        branding = ModuleBrandingDto(color = "emerald"),
    )

    private fun widget(key: String, moduleKey: String, data: String) = WidgetDto(
        key = key,
        moduleKey = moduleKey,
        title = key,
        data = json.parseToJsonElement(data),
    )

    @Test
    fun `OweNo shows its active group count`() {
        val status = moduleStatus(
            module("owe-no", "OweNo"),
            listOf(widget("owe-no.summary", "owe-no", """{"value":"3","label":"groups"}""")),
            strings,
            "es",
        )

        assertEquals("3 grupos", status.text)
        assertEquals(null, status.badge)
        assertFalse(status.news)
    }

    @Test
    fun `NotNow shows open tasks with a counter and counts as news`() {
        val todo = module("todo", "NotNow")
        val four = moduleStatus(
            todo,
            listOf(widget("todo.my_tasks", "todo", """{"value":"4","label":"Your tasks"}""")),
            strings,
            "es",
        )
        val none = moduleStatus(
            todo,
            listOf(widget("todo.my_tasks", "todo", """{"value":"0","label":"Your tasks"}""")),
            strings,
            "es",
        )

        assertEquals("4 tareas abiertas", four.text)
        assertEquals("4", four.badge)
        assertTrue(four.news)
        assertEquals("Nada pendiente", none.text)
        assertEquals(null, none.badge)
        assertFalse(none.news)
    }

    @Test
    fun `Finances shows the month spending in the user's money format`() {
        val status = moduleStatus(
            module("finances", "Finanzas"),
            listOf(
                widget(
                    "finances.summary",
                    "finances",
                    """{"value":"124000","label":"EUR","currency":"EUR","month_total_minor":124000}""",
                ),
            ),
            strings,
            "es",
        )

        assertEquals(
            "${formatMoney(124000, "EUR", "es")} · Gasto del mes",
            status.text,
        )
        assertFalse(status.news)
    }

    @Test
    fun `Dates shows the next event or the no-upcoming empty status`() {
        val dates = module("dates", "Fechas")
        val next = moduleStatus(
            dates,
            listOf(
                widget(
                    "dates.next",
                    "dates",
                    """{"value":"2","label":"Days to next event","detail":"{title}","params":{"title":"Dentista"}}""",
                ),
            ),
            strings,
            "es",
        )
        val none = moduleStatus(
            dates,
            listOf(widget("dates.next", "dates", """{"value":"0","label":"Days to next event"}""")),
            strings,
            "es",
        )

        assertEquals("Próximo: Dentista", next.text)
        assertEquals("No hay próximos eventos.", none.text)
    }

    @Test
    fun `Papers shows the renewal and days, marks due soon as urgent news`() {
        val papers = module("papers", "Papeles")
        val soon = moduleStatus(
            papers,
            listOf(
                widget(
                    "papers.summary",
                    "papers",
                    """{"value":"12","label":"Next renewal","detail":"Identity card"}""",
                ),
            ),
            strings,
            "es",
        )
        val later = moduleStatus(
            papers,
            listOf(
                widget(
                    "papers.summary",
                    "papers",
                    """{"value":"45","label":"Next renewal","detail":"Identity card"}""",
                ),
            ),
            strings,
            "es",
        )
        val never = moduleStatus(
            papers,
            listOf(widget("papers.summary", "papers", """{"value":"0","label":"No expiry date"}""")),
            strings,
            "es",
        )

        assertEquals("Próxima renovación: DNI · 12 días", soon.text)
        assertTrue(soon.urgent)
        assertTrue(soon.news)
        assertEquals("Próxima renovación: DNI · 45 días", later.text)
        assertFalse(later.news)
        assertEquals("Sin vencimiento", never.text)
    }

    @Test
    fun `Routines shows the next routine title instead of a raw placeholder`() {
        val routines = module("routines", "Routines")
        val next = moduleStatus(
            routines,
            listOf(
                widget(
                    "routines.next_app",
                    "routines",
                    """{"value":"45","label":"Next routine","detail":"{title}","params":{"title":"Medication"}}""",
                ),
            ),
            strings,
            "es",
        )
        val none = moduleStatus(
            routines,
            listOf(widget("routines.next", "routines", """{"value":"0","label":"Next routine"}""")),
            strings,
            "es",
        )
        val pending = moduleStatus(
            routines,
            listOf(
                widget(
                    "routines.today_app",
                    "routines",
                    """{"value":"3","label":"Pending today","detail":"Next: {title}","params":{"title":"Laundry"}}""",
                ),
            ),
            strings,
            "es",
        )

        assertEquals("Próxima rutina: Medication", next.text)
        assertFalse(next.text.orEmpty().contains("{title}"))
        assertEquals("No hay próximas rutinas.", none.text)
        assertEquals("Pendientes hoy: Laundry", pending.text)
    }

    @Test
    fun `a module without widget data keeps an empty status`() {
        val status = moduleStatus(module("todo", "NotNow"), emptyList(), strings, "es")

        assertEquals(ModuleStatus(null), status)
    }

    @Test
    fun `active count uses singular, plural and none`() {
        assertEquals("Sin módulos activos", activeModulesLabel(0, strings))
        assertEquals("1 módulo activo", activeModulesLabel(1, strings))
        assertEquals("8 módulos activos", activeModulesLabel(8, strings))
    }

    @Test
    fun `search ignores case and accents and keeps panel order`() {
        val modules = listOf(
            module("owe-no", "OweNo"),
            module("todo", "NotNow"),
            module("papers", "Papeles"),
        )
        val widgets = listOf(
            widget("owe-no.summary", "owe-no", """{"value":"3"}"""),
            widget("todo.my_tasks", "todo", """{"value":"4"}"""),
            widget("papers.summary", "papers", """{"value":"12","label":"Next renewal","detail":"Pasaporte"}"""),
        )

        assertEquals("papeles", normalizeModuleSearch("  Papeles "))
        assertEquals("renovacion", normalizeModuleSearch("Renovación"))

        val statuses = modules.associateWith { moduleStatus(it, widgets, strings, "es") }
        val matches = modules.filter { moduleRowMatches(it, statuses.getValue(it), "renovacion", false) }
        assertEquals(listOf("papers"), matches.map { it.key })

        val byStatus = modules.filter { moduleRowMatches(it, statuses.getValue(it), "tareas", false) }
        assertEquals(listOf("todo"), byStatus.map { it.key })

        val news = modules.filter { moduleRowMatches(it, statuses.getValue(it), "", true) }
        assertEquals(listOf("todo", "papers"), news.map { it.key })
    }
}
