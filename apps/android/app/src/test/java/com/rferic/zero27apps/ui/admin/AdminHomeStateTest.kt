package com.rferic.zero27apps.ui.admin

import com.rferic.zero27apps.data.AdminApiKeyDto
import com.rferic.zero27apps.data.AdminBackupOverviewDto
import com.rferic.zero27apps.data.AdminBackupRunDto
import com.rferic.zero27apps.data.AdminInvitationRequestDto
import com.rferic.zero27apps.data.AdminSettingCategoryDto
import com.rferic.zero27apps.data.AiConnectorDto
import com.rferic.zero27apps.data.RequestRequesterDto
import com.rferic.zero27apps.ui.i18n.AppStrings
import java.time.Instant
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * The Administración Centro de mando: who may resolve quota requests, which
 * alerts the hero shows, and every row line built from the snapshot. The clock
 * is fixed so staleness never depends on when the suite runs.
 */
class AdminHomeStateTest {
    private val es = AppStrings.es
    private val now = Instant.parse("2026-12-24T10:00:00Z")

    @Test
    fun `only a pending request accepts an action`() {
        assertTrue(AdminHome.canResolve(request(state = "pending")))
        for (state in listOf("approved", "rejected", "cancelled")) {
            assertFalse(AdminHome.canResolve(request(state = state)))
        }
    }

    @Test
    fun `approving grants what was asked, never a negative amount`() {
        assertEquals(3, AdminHome.approveAmount(request(amount = 3)))
        assertEquals(0, AdminHome.approveAmount(request(amount = -2)))
    }

    @Test
    fun `a rejection needs a reason`() {
        assertTrue(AdminHome.canReject("Sin cupo este mes"))
        assertFalse(AdminHome.canReject("   "))
    }

    @Test
    fun `each state maps to its own label`() {
        assertEquals("adminRequestApproved", AdminHome.stateKey("approved"))
        assertEquals("adminRequestRejected", AdminHome.stateKey("rejected"))
        assertEquals("adminRequestCancelled", AdminHome.stateKey("cancelled"))
        assertEquals("adminStatusPending", AdminHome.stateKey("pending"))
    }

    @Test
    fun `the requester is a name, or the id, never a blank row`() {
        assertEquals("Ana", AdminHome.who(request(name = "Ana")))
        assertEquals("u1", AdminHome.who(request(name = "")))
        assertEquals("—", AdminHome.who(request(name = "", id = "")))
    }

    private fun request(
        state: String = "pending",
        amount: Int = 1,
        name: String = "Ana",
        id: String = "u1",
    ) = AdminInvitationRequestDto(
        id = "r1",
        state = state,
        amount = amount,
        requester = RequestRequesterDto(id = id, displayName = name),
    )


    // --- centro de mando: alerts --------------------------------------------

    @Test
    fun `requests, stale backup and AI issues raise alerts in order with their section`() {
        val snapshot = AdminHome.Snapshot(
            loading = false,
            pendingRequests = listOf(
                request(name = "Ana Demo"),
                request(name = "Luis", id = "u2"),
            ),
            requestsLoaded = true,
            backups = backupAt("2026-12-15T02:00:00Z"),
            backupsLoaded = true,
            connectors = listOf(connector(name = "OpenAI casa", status = "no_balance")),
            connectorsLoaded = true,
        )

        val alerts = AdminHome.alerts(snapshot, es, now)

        assertEquals(
            listOf(AdminHome.AlertKind.REQUESTS, AdminHome.AlertKind.BACKUP, AdminHome.AlertKind.AI),
            alerts.map { it.kind },
        )
        assertEquals(AdminSection.REQUESTS, alerts[0].section)
        assertEquals("2 peticiones de invitación", alerts[0].title)
        assertEquals("Ana Demo, Luis", alerts[0].note)
        assertEquals(AdminSection.BACKUPS, alerts[1].section)
        assertEquals("Copia de seguridad caducada", alerts[1].title)
        assertEquals("Última copia hace 9 días · el límite es 7", alerts[1].note)
        assertEquals(AdminSection.AI, alerts[2].section)
        assertEquals("Conector de IA con aviso", alerts[2].title)
        assertEquals("OpenAI casa no puede hacer llamadas", alerts[2].note)
    }

    @Test
    fun `one request reads in singular`() {
        val snapshot = AdminHome.Snapshot(
            loading = false,
            pendingRequests = listOf(request(name = "Ana")),
            requestsLoaded = true,
        )
        val alerts = AdminHome.alerts(snapshot, es, now)
        assertEquals("1 petición de invitación", alerts.single().title)
    }

    @Test
    fun `backup alert appears at seven days, not at six, and warns when none succeeded`() {
        val sixDays = AdminHome.Snapshot(loading = false, backups = backupAt("2026-12-18T10:00:00Z"), backupsLoaded = true)
        val sevenDays = AdminHome.Snapshot(loading = false, backups = backupAt("2026-12-17T10:00:00Z"), backupsLoaded = true)
        val never = AdminHome.Snapshot(loading = false, backups = AdminBackupOverviewDto(), backupsLoaded = true)

        assertTrue(AdminHome.alerts(sixDays, es, now).isEmpty())
        assertEquals("Copia de seguridad caducada", AdminHome.alerts(sevenDays, es, now).single().title)
        val missing = AdminHome.alerts(never, es, now).single()
        assertEquals("Sin copia de seguridad", missing.title)
        assertEquals("Todavía no hay ninguna copia correcta.", missing.note)
        assertEquals(AdminSection.BACKUPS, missing.section)
    }

    @Test
    fun `a failed read is not an alert and is not a healthy check either`() {
        val snapshot = AdminHome.Snapshot(loading = false, requestsLoaded = false, backupsLoaded = false, connectorsLoaded = false)

        assertTrue(AdminHome.alerts(snapshot, es, now).isEmpty())
        assertEquals(AdminHome.HeroTone.UNKNOWN, AdminHome.heroTone(snapshot, emptyList()))
        assertEquals("No se pudo comprobar el estado", AdminHome.heroTitle(snapshot, emptyList(), es))
        assertEquals("Algunos datos no están disponibles ahora mismo.", AdminHome.heroNote(AdminHome.HeroTone.UNKNOWN, es))
    }

    @Test
    fun `archived and active connectors never alert`() {
        val snapshot = AdminHome.Snapshot(
            loading = false,
            connectors = listOf(
                connector(name = "Claude", status = "active"),
                connector(name = "Viejo", status = "no_balance", archivedAt = "2026-11-01T00:00:00Z"),
            ),
            connectorsLoaded = true,
        )
        assertTrue(AdminHome.alerts(snapshot, es, now).isEmpty())
        assertTrue(AdminHome.aiIssues(snapshot.connectors).isEmpty())
    }

    @Test
    fun `hero moves from checking to ok and to warning with counts`() {
        val loading = AdminHome.Snapshot(loading = true)
        assertEquals(AdminHome.HeroTone.CHECKING, AdminHome.heroTone(loading, emptyList()))
        assertEquals("Comprobando el estado de la instancia…", AdminHome.heroTitle(loading, emptyList(), es))
        assertEquals("", AdminHome.heroNote(AdminHome.HeroTone.CHECKING, es))

        val ok = AdminHome.Snapshot(loading = false, requestsLoaded = true, backupsLoaded = true, connectorsLoaded = true)
        assertEquals(AdminHome.HeroTone.OK, AdminHome.heroTone(ok, emptyList()))
        assertEquals("Todo en orden", AdminHome.heroTitle(ok, emptyList(), es))
        assertEquals("La instancia responde y no hay nada pendiente.", AdminHome.heroNote(AdminHome.HeroTone.OK, es))

        val one = AdminHome.Snapshot(loading = false, pendingRequests = listOf(request()), requestsLoaded = true)
        val oneAlert = AdminHome.alerts(one, es, now)
        assertEquals(AdminHome.HeroTone.WARNING, AdminHome.heroTone(one, oneAlert))
        assertEquals("1 cosa requiere tu atención", AdminHome.heroTitle(one, oneAlert, es))

        val snapshot = AdminHome.Snapshot(
            loading = false,
            pendingRequests = listOf(request(), request(id = "u2")),
            requestsLoaded = true,
            backups = backupAt("2026-12-15T02:00:00Z"),
            backupsLoaded = true,
            connectorsLoaded = true,
        )
        val alerts = AdminHome.alerts(snapshot, es, now)
        assertEquals("2 cosas requieren tu atención", AdminHome.heroTitle(snapshot, alerts, es))
        assertEquals("Revisa lo pendiente y despáchalo desde aquí.", AdminHome.heroNote(AdminHome.HeroTone.WARNING, es))
    }

    // --- centro de mando: row lines -----------------------------------------

    @Test
    fun `row lines carry real counts and stay empty while loading`() {
        val loading = AdminHome.Snapshot()
        assertNull(AdminHome.peopleLine(loading, es))
        assertNull(AdminHome.invitationsLine(loading, es))
        assertNull(AdminHome.requestsLine(loading, es))
        assertNull(AdminHome.accessLine(loading, es))
        assertNull(AdminHome.modulesLine(loading, es))
        assertNull(AdminHome.backupsLine(loading, es, now))
        assertNull(AdminHome.aiLine(loading, es))
        assertNull(AdminHome.keysLine(loading, es, now))
        assertNull(AdminHome.settingsLine(loading, es, "super_admin"))

        val snapshot = AdminHome.Snapshot(
            loading = false,
            members = 6,
            activeMembers = 5,
            pendingInvitations = 2,
            pendingRequests = listOf(request()),
            requestsLoaded = true,
            categories = 2,
            modulesActive = 4,
            modulesTotal = 5,
            keys = listOf(
                key(kind = "service"),
                key(id = "k2", kind = "delegated"),
                key(id = "k3", kind = "delegated", expiresAt = "2026-09-01T00:00:00Z"),
                key(id = "k4", kind = "delegated", revokedAt = "2026-11-01T00:00:00Z"),
            ),
            backups = backupAt("2026-12-15T02:00:00Z"),
            backupsLoaded = true,
            connectors = listOf(connector(name = "Claude", status = "active"), connector(id = "c2", name = "OpenAI", status = "no_balance")),
            connectorsLoaded = true,
            settingCategories = listOf(
                AdminSettingCategoryDto(categoryKey = "instance"),
                AdminSettingCategoryDto(categoryKey = "security"),
                AdminSettingCategoryDto(categoryKey = "backups"),
            ),
        )

        assertEquals("6 personas · 1 desactivadas", AdminHome.peopleLine(snapshot, es))
        assertEquals("2 pendientes", AdminHome.invitationsLine(snapshot, es))
        assertEquals("1 pendientes", AdminHome.requestsLine(snapshot, es))
        assertEquals("2 categorías · 6 personas", AdminHome.accessLine(snapshot, es))
        assertEquals("4 activos · 5 instalados", AdminHome.modulesLine(snapshot, es))
        assertEquals("Última copia hace 9 días · caducada", AdminHome.backupsLine(snapshot, es, now))
        assertEquals("Caducada", AdminHome.backupBadge(snapshot, es, now))
        assertEquals("1 con aviso", AdminHome.aiLine(snapshot, es))
        assertEquals("2 activas · 1 de servicio", AdminHome.keysLine(snapshot, es, now))
        assertEquals("3 secciones", AdminHome.settingsLine(snapshot, es, "super_admin"))
        assertEquals("2 de 3 secciones · Seguridad solo superadmin", AdminHome.settingsLine(snapshot, es, "admin"))
    }

    @Test
    fun `backup line reads fresh, today and never`() {
        val recent = AdminHome.Snapshot(loading = false, backups = backupAt("2026-12-20T10:00:00Z"), backupsLoaded = true)
        val today = AdminHome.Snapshot(loading = false, backups = backupAt("2026-12-24T09:00:00Z"), backupsLoaded = true)
        val never = AdminHome.Snapshot(loading = false, backups = AdminBackupOverviewDto(), backupsLoaded = true)

        assertEquals("Última copia hace 4 días", AdminHome.backupsLine(recent, es, now))
        assertNull(AdminHome.backupBadge(recent, es, now))
        assertEquals("Última copia hoy", AdminHome.backupsLine(today, es, now))
        assertEquals("Sin copias todavía", AdminHome.backupsLine(never, es, now))
        assertNull(AdminHome.backupsLine(AdminHome.Snapshot(loading = false), es, now))
    }

    @Test
    fun `AI line counts active connectors when there are no warnings`() {
        val snapshot = AdminHome.Snapshot(
            loading = false,
            connectors = listOf(
                connector(name = "Claude", status = "active"),
                connector(id = "c2", name = "Old", status = "no_balance", archivedAt = "2026-11-01T00:00:00Z"),
            ),
            connectorsLoaded = true,
        )
        assertEquals("1 conectores", AdminHome.aiLine(snapshot, es))
        assertNull(AdminHome.aiLine(AdminHome.Snapshot(loading = false), es))
    }

    @Test
    fun `settings category labels fall back to the server text when unknown`() {
        assertEquals("Instancia", InstanceSettings.categoryLabel("instance", es))
        assertEquals("Seguridad", InstanceSettings.categoryLabel("security", es))
        assertEquals("JWT, CORS and other security-relevant values.", InstanceSettings.categoryHelp("security", AppStrings.en))
        assertNull(InstanceSettings.categoryLabel("email", es))
        assertNull(InstanceSettings.categoryHelp("email", es))
    }

    @Test
    fun `timestamps parse ISO offsets and ignore junk`() {
        assertEquals(Instant.parse("2026-12-05T02:03:41Z"), AdminHome.parseInstant("2026-12-05T02:03:41Z"))
        assertEquals(Instant.parse("2026-12-05T01:03:41Z"), AdminHome.parseInstant("2026-12-05T02:03:41+01:00"))
        assertNull(AdminHome.parseInstant("no-es-fecha"))
        assertNull(AdminHome.parseInstant("  "))
        assertNull(AdminHome.parseInstant(null))
    }

    @Test
    fun `only a usable key counts, expired or revoked does not`() {
        assertTrue(AdminHome.isKeyUsable(key(), now))
        assertFalse(AdminHome.isKeyUsable(key(revokedAt = "2026-11-01T00:00:00Z"), now))
        assertFalse(AdminHome.isKeyUsable(key(expiresAt = "2026-12-24T09:59:59Z"), now))
        assertTrue(AdminHome.isKeyUsable(key(expiresAt = "2026-12-24T10:00:01Z"), now))
        assertTrue(AdminHome.isKeyUsable(key(expiresAt = "not-a-date"), now))
    }

    private fun backupAt(finishedAt: String): AdminBackupOverviewDto = AdminBackupOverviewDto(
        lastBackup = AdminBackupRunDto(
            id = "run-1",
            trigger = "schedule",
            status = "success",
            claimedAt = finishedAt,
            finishedAt = finishedAt,
        ),
        maintenance = false,
    )

    private fun connector(
        id: String = "c1",
        name: String,
        status: String,
        archivedAt: String? = null,
    ) = AiConnectorDto(
        id = id,
        name = name,
        provider = "openai",
        status = status,
        archivedAt = archivedAt,
    )

    private fun key(
        id: String = "k1",
        kind: String = "service",
        revokedAt: String? = null,
        expiresAt: String? = null,
    ) = AdminApiKeyDto(
        id = id,
        name = "Clave $id",
        kind = kind,
        prefix = "set_${id}",
        scopes = listOf("users:read"),
        revokedAt = revokedAt,
        expiresAt = expiresAt,
    )
}
