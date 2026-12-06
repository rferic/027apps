package com.rferic.zero27apps.ui.admin

/**
 * Categorías y accesos: the two pure decisions behind the screen.
 *
 * - A category slug is derived from its name, lowercase ASCII, and the server
 *   still validates it.
 * - A module toggle is optimistic in the UI but never assumed: the screen
 *   re-reads the grants after the call so what is shown is what the server has.
 */
object Categories {
    /**
     * `Ana María` → `ana-maria`; accents are folded so a Spanish name does not
     * produce a URL nobody can type. Empty when the name has no letters.
     */
    fun slug(name: String): String =
        name.trim().lowercase()
            .map { c ->
                when (c) {
                    'á', 'à', 'ä', 'â' -> 'a'
                    'é', 'è', 'ë', 'ê' -> 'e'
                    'í', 'ì', 'ï', 'î' -> 'i'
                    'ó', 'ò', 'ö', 'ô' -> 'o'
                    'ú', 'ù', 'ü', 'û' -> 'u'
                    'ñ' -> 'n'
                    'ç' -> 'c'
                    else -> c
                }
            }
            .joinToString("")
            .replace(Regex("[^a-z0-9]+"), "-")
            .trim('-')

    fun isValidName(name: String): Boolean = name.trim().isNotEmpty()

    /** The create form is complete only with a name and a slug the server accepts. */
    fun canCreate(name: String): Boolean = isValidName(name) && slug(name).isNotEmpty()

    /** Whether a module is currently granted to the person. */
    fun isGranted(grants: List<com.rferic.zero27apps.data.AdminModuleRefDto>, key: String): Boolean =
        grants.any { it.key == key }

    /** A module that can be granted: an active one the person does not have. */
    fun grantable(
        modules: List<com.rferic.zero27apps.data.AdminModuleDto>,
        grants: List<com.rferic.zero27apps.data.AdminModuleRefDto>,
    ): List<com.rferic.zero27apps.data.AdminModuleDto> =
        modules.filter { Modules.isActive(it.state) && !isGranted(grants, it.key) }

    /** One row of the grant list: a non-delegable module is shown but cannot be granted. */
    data class GrantOffer(
        val module: com.rferic.zero27apps.data.AdminModuleDto,
        val allowed: Boolean,
    )

    /**
     * The rows the grant list paints. Unlike [grantable], a module that does not
     * delegate is still listed, with `allowed = false`, so the screen can explain
     * why instead of hiding a capability the instance advertises.
     */
    fun offers(
        modules: List<com.rferic.zero27apps.data.AdminModuleDto>,
        grants: List<com.rferic.zero27apps.data.AdminModuleRefDto>,
    ): List<GrantOffer> =
        modules
            .filter { Modules.isActive(it.state) && !isGranted(grants, it.key) }
            .map { GrantOffer(it, it.delegable) }

    /** A search is worth sending with two characters; one letter matches half the instance. */
    fun canSearch(query: String): Boolean = query.trim().length >= 2

    /** Search results without the people already in the category, matched by id. */
    fun addable(
        people: List<com.rferic.zero27apps.data.AdminUserDto>,
        members: List<com.rferic.zero27apps.data.AdminCategoryMemberDto>,
    ): List<com.rferic.zero27apps.data.AdminUserDto> {
        val current = members.map { it.id }.toSet()
        return people.filter { it.id !in current }
    }
}
