package com.rferic.zero27apps.ui.admin

/**
 * Who may open the Administración section, and what the section offers.
 *
 * The app never decides permissions on its own: the server resolves the role
 * from the session JWT (`packages/core/src/auth/caller.ts`) and maps it to
 * fixed scopes (`guard.ts`), so a `user` receives `403 insufficient_scope` on
 * every administration endpoint. These helpers only decide what to show; the
 * `403` is the barrier and is rendered as [AdminAccess.Denied].
 */
object AdminAccess {
    const val USER = "user"
    const val ADMIN = "admin"
    const val SUPER_ADMIN = "super_admin"

    /** Roles with any administration surface. `null` (no session) never can. */
    fun canOpen(role: String?): Boolean = role == ADMIN || role == SUPER_ADMIN

    /** `security` settings are the only section a plain `admin` cannot touch. */
    fun canEditSecurity(role: String?): Boolean = role == SUPER_ADMIN

    /**
     * Account lifecycle (deactivate, reactivate and purge) requires the
     * `users:deactivate` scope, which the server grants to `super_admin` only
     * (`packages/core/src/auth/guard.ts`, `packages/core/src/users/api.ts`).
     * The panel already hides those actions from a plain `admin`; the app must
     * not offer what the server would answer with `403`.
     */
    fun canDeactivateUsers(role: String?): Boolean = role == SUPER_ADMIN

    /** What the section renders: the list of blocks, or the honest denial. */
    sealed interface State {
        data object Loading : State
        data class Ready(val sections: List<AdminSection>) : State
        data object Denied : State
    }

    /**
     * Resolves the state from the role the server returned. A role that cannot
     * open the section resolves to [State.Denied] and not to an empty list, so
     * the screen explains why instead of looking broken.
     */
    fun state(role: String?): State =
        if (canOpen(role)) State.Ready(ADMIN_SECTIONS) else State.Denied
}

/**
 * The blocks of the section, in the order the approved Centro de mando groups
 * them: Personas y acceso · Plataforma · Ajustes. The key is stable: it is what
 * the navigation carries.
 */
enum class AdminSection(val key: String) {
    PEOPLE("people"),
    INVITATIONS("invitations"),
    REQUESTS("requests"),
    ACCESS("access"),
    MODULES("modules"),
    BACKUPS("backups"),
    AI("ai"),
    KEYS("keys"),
    SETTINGS("settings"),
}

val ADMIN_SECTIONS: List<AdminSection> = AdminSection.entries.toList()
