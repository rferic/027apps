package com.rferic.zero27apps

import com.rferic.zero27apps.data.AppActionDto
import com.rferic.zero27apps.ui.ActionRoute
import com.rferic.zero27apps.ui.actionLabel
import com.rferic.zero27apps.ui.actionRoute
import com.rferic.zero27apps.ui.i18n.AppStrings
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** The global "+" actions map manifest screens to module forms and labels. */
class AppRootActionsTest {
    @Test
    fun `dates and papers actions open their create forms`() {
        assertEquals(ActionRoute("dates", "new_event"), actionRoute("new_event"))
        assertEquals(ActionRoute("papers", "new_document"), actionRoute("new_document"))
        assertEquals(ActionRoute("owe-no", "expense"), actionRoute("owe_expense"))
        assertEquals(ActionRoute("todo", "new_task"), actionRoute("new_task"))
        assertEquals(ActionRoute("finances", "finances_import"), actionRoute("finances_import"))
        assertNull(actionRoute("unknown"))
    }

    @Test
    fun `action labels follow the device language`() {
        val event = AppActionDto(key = "new_event", label = "New event", screen = "new_event")
        val document = AppActionDto(
            key = "new_document",
            label = "New document",
            screen = "new_document",
        )

        assertEquals("New event", actionLabel(event, AppStrings.en))
        assertEquals("Nuevo evento", actionLabel(event, AppStrings.es))
        assertEquals("Nou esdeveniment", actionLabel(event, AppStrings.ca))
        assertEquals("New document", actionLabel(document, AppStrings.en))
        assertEquals("Nuevo documento", actionLabel(document, AppStrings.es))
        assertEquals("Nou document", actionLabel(document, AppStrings.ca))
        assertEquals(
            "Fallback label",
            actionLabel(AppActionDto(key = "other", label = "Fallback label"), AppStrings.es),
        )
    }
}
