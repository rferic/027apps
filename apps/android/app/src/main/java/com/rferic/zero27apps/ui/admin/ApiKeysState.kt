package com.rferic.zero27apps.ui.admin

import com.rferic.zero27apps.data.AdminApiKeyDto
import com.rferic.zero27apps.data.AdminApiKeyScopesDto
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.time.format.FormatStyle
import java.util.Locale

/**
 * API keys: what the list may offer and how the scope allowlist is presented.
 *
 * The allowlist is the Core's (`GET /api-keys/scopes`); the app groups it by its
 * namespace for reading, and never keeps a copy of the scopes themselves.
 */
object ApiKeys {
    /** A revoked key is history; an expired one no longer authenticates. */
    fun isUsable(key: AdminApiKeyDto): Boolean = key.revokedAt == null && key.expiresAt == null

    fun canRevoke(key: AdminApiKeyDto): Boolean = key.revokedAt == null

    /** Service keys belong to the instance: only a super_admin may mint them. */
    fun canCreateService(callerRole: String?): Boolean = callerRole == AdminAccess.SUPER_ADMIN

    fun scopesFor(callerRole: String?, kind: String, scopes: AdminApiKeyScopesDto): List<String> =
        if (kind == "service") {
            if (canCreateService(callerRole)) scopes.service.superAdmin else scopes.service.admin
        } else {
            scopes.delegated
        }

    /**
     * `users:write` → `users`. The prefix before the colon is the Core namespace
     * or the module key, which is what a person recognises in the form.
     */
    fun groupOf(scope: String): String = scope.substringBefore(":")

    fun grouped(scopes: List<String>): List<Pair<String, List<String>>> =
        scopes.groupBy { groupOf(it) }.toSortedMap().map { (group, list) -> group to list.sorted() }

    /** The create form: a name and at least one scope, as the server requires. */
    fun canCreate(name: String, chosen: Set<String>): Boolean =
        name.trim().isNotEmpty() && chosen.isNotEmpty()

    /** A key row shows the prefix, never a secret the server did not send. */
    fun display(key: AdminApiKeyDto): String =
        if (key.prefix.isBlank()) key.name else "${key.name} · ${key.prefix}…"

    /**
     * The row's second line, in UI copy instead of raw enums: localized kind,
     * permission count and expiry date ("Servicio · 2 permisos · caduca el
     * 1 jun 2027"). An unknown kind falls back to the delegated label, never to
     * the raw server enum.
     */
    fun meta(key: AdminApiKeyDto, strings: com.rferic.zero27apps.ui.i18n.Strings, locale: Locale, zone: ZoneId): String {
        val kind = if (key.kind == "service") strings.adminKeyService else strings.adminKeyDelegated
        val count = strings.adminKeyScopesCount.replace("{count}", key.scopes.size.toString())
        val expiry = expiryText(key.expiresAt, locale, zone)
            ?.let { strings.adminKeyExpiresOn.replace("{date}", it) }
            ?: strings.adminKeyNoExpiry
        return "$kind · $count · $expiry"
    }

    /**
     * The expiry as a readable date in [locale] and [zone]; null when the key has
     * none or the server sent a value that is not an ISO instant, so the caller
     * falls back to the "no expiry" text.
     */
    fun expiryText(expiresAt: String?, locale: Locale, zone: ZoneId): String? {
        if (expiresAt.isNullOrBlank()) return null
        return runCatching {
            DateTimeFormatter.ofLocalizedDate(FormatStyle.MEDIUM)
                .withLocale(locale)
                .withZone(zone)
                .format(Instant.parse(expiresAt))
        }.getOrNull()
    }
}
