package com.rferic.zero27apps.ui.admin

import com.rferic.zero27apps.data.AdminApiKeyDto
import com.rferic.zero27apps.data.AdminApiKeyScopesDto
import com.rferic.zero27apps.data.AdminApiKeyServiceScopesDto
import com.rferic.zero27apps.ui.i18n.AppStrings
import java.time.ZoneOffset
import java.util.Locale
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Keys and scopes: the allowlist comes from the server, the grouping is ours. */
class ApiKeysStateTest {
    @Test
    fun `a revoked key can no longer be revoked`() {
        assertFalse(ApiKeys.canRevoke(key(revokedAt = "2026-12-01T00:00:00Z")))
        assertTrue(ApiKeys.canRevoke(key(revokedAt = null)))
    }

    @Test
    fun `only a super admin may mint a service key`() {
        assertTrue(ApiKeys.canCreateService("super_admin"))
        assertFalse(ApiKeys.canCreateService("admin"))
        assertFalse(ApiKeys.canCreateService("user"))
    }

    @Test
    fun `the offered scopes are the ones the caller may actually use`() {
        val scopes = AdminApiKeyScopesDto(
            delegated = listOf("profile:read", "users:read"),
            service = AdminApiKeyServiceScopesDto(
                admin = listOf("users:read"),
                superAdmin = listOf("users:read", "maintenance:run"),
            ),
        )
        assertEquals(listOf("profile:read", "users:read"), ApiKeys.scopesFor("admin", "delegated", scopes))
        assertEquals(listOf("users:read"), ApiKeys.scopesFor("admin", "service", scopes))
        assertEquals(listOf("users:read", "maintenance:run"), ApiKeys.scopesFor("super_admin", "service", scopes))
    }

    @Test
    fun `scopes are grouped by their namespace, sorted`() {
        val grouped = ApiKeys.grouped(listOf("users:write", "profile:read", "users:read", "modules:grant"))
        assertEquals(listOf("modules", "profile", "users"), grouped.map { it.first })
        assertEquals(listOf("users:read", "users:write"), grouped.first { it.first == "users" }.second)
    }

    @Test
    fun `a group of a module scope is the module key`() {
        assertEquals("owe-no", ApiKeys.groupOf("owe-no:read_write"))
        assertEquals("users", ApiKeys.groupOf("users:read"))
    }

    @Test
    fun `the form needs a name and at least one scope`() {
        assertTrue(ApiKeys.canCreate("CI", setOf("users:read")))
        assertFalse(ApiKeys.canCreate("  ", setOf("users:read")))
        assertFalse(ApiKeys.canCreate("CI", emptySet()))
    }

    @Test
    fun `the row shows the prefix and never an invented secret`() {
        assertEquals("CI · 027_svc_ab…", ApiKeys.display(key(prefix = "027_svc_ab")))
        assertEquals("CI", ApiKeys.display(key(prefix = "")))
    }

    @Test
    fun `the expiry reads as a date in the given locale and zone`() {
        assertEquals(
            "Sep 1, 2026",
            ApiKeys.expiryText("2026-09-01T00:00:00Z", Locale.US, ZoneOffset.UTC),
        )
    }

    @Test
    fun `an absent or invalid expiry has no text`() {
        assertNull(ApiKeys.expiryText(null, Locale.US, ZoneOffset.UTC))
        assertNull(ApiKeys.expiryText("", Locale.US, ZoneOffset.UTC))
        assertNull(ApiKeys.expiryText("not-a-date", Locale.US, ZoneOffset.UTC))
    }

    @Test
    fun `the row meta is localized copy, never the raw server enum`() {
        val service = key(
            kind = "service",
            scopes = listOf("users:read", "modules:manage"),
            expiresAt = "2026-09-01T00:00:00Z",
        )
        assertEquals(
            "Service · 2 permissions · expires Sep 1, 2026",
            ApiKeys.meta(service, AppStrings.en, Locale.US, ZoneOffset.UTC),
        )
        val delegated = key(kind = "delegated", scopes = listOf("users:read"), expiresAt = null)
        assertEquals(
            "Delegated · 1 permissions · No expiry",
            ApiKeys.meta(delegated, AppStrings.en, Locale.US, ZoneOffset.UTC),
        )
        val spanish = ApiKeys.meta(service, AppStrings.es, Locale.forLanguageTag("es-ES"), ZoneOffset.UTC)
        assertTrue(spanish, spanish.startsWith("Servicio · 2 permisos · caduca el "))
        assertFalse(spanish.contains("service"))
    }

    private fun key(
        revokedAt: String? = null,
        prefix: String = "027_usr_x",
        kind: String = "delegated",
        scopes: List<String> = emptyList(),
        expiresAt: String? = null,
    ) = AdminApiKeyDto(
        id = "k1",
        name = "CI",
        kind = kind,
        scopes = scopes,
        expiresAt = expiresAt,
        prefix = prefix,
        revokedAt = revokedAt,
    )
}
