package com.rferic.zero27apps.ui

import androidx.compose.runtime.saveable.Saver
import androidx.compose.runtime.saveable.listSaver

/**
 * Where the three-tab shell is: the tab underneath and the module screen open
 * on top of it. A module belongs to Módulos, so opening one moves the shell to
 * that tab — the footer never marks Inicio while a module is on screen.
 */
internal data class ShellNavigation(
    val tab: Int = HOME,
    val openModule: String? = null,
) {
    /** The footer tab to paint: an open module always sits under Módulos. */
    val selectedTab: Int get() = if (openModule != null) MODULES else tab

    /** The place `rememberLocation` stores; the open module wins over the tab. */
    val location: String get() = when {
        openModule != null -> "module:$openModule"
        tab == MODULES -> "modules"
        tab == SETTINGS -> "settings"
        else -> "home"
    }

    /** Opens a module under Módulos, whichever tab or action launched it. */
    fun open(module: String): ShellNavigation = ShellNavigation(tab = MODULES, openModule = module)

    /** Closing (or backing out of) a module leaves the shell on Módulos. */
    fun closeModule(): ShellNavigation = copy(openModule = null)

    /** A footer tap exits any open module and shows the chosen tab. */
    fun selectTab(index: Int): ShellNavigation = ShellNavigation(tab = index)

    companion object {
        const val HOME = 0
        const val MODULES = 1
        const val SETTINGS = 2

        /** What a cold start restores from the saved location. */
        fun restore(saved: String?, savedModule: String?): ShellNavigation = when {
            savedModule != null -> ShellNavigation(tab = MODULES, openModule = savedModule)
            saved == "modules" -> ShellNavigation(tab = MODULES)
            saved == "settings" -> ShellNavigation(tab = SETTINGS)
            else -> ShellNavigation()
        }

        /** `rememberSaveable` needs a saver: a data class is not Bundle-storable. */
        val Saver: Saver<ShellNavigation, Any> = listSaver(
            save = { listOf(it.tab, it.openModule.orEmpty()) },
            restore = { ShellNavigation(tab = it[0] as Int, openModule = (it[1] as String).ifEmpty { null }) },
        )
    }
}
