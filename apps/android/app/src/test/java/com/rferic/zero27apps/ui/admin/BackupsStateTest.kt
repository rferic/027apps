package com.rferic.zero27apps.ui.admin

import com.rferic.zero27apps.data.AdminBackupOverviewDto
import com.rferic.zero27apps.data.AdminBackupRunDto
import com.rferic.zero27apps.data.ApiException
import com.rferic.zero27apps.ui.i18n.AppStrings
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Copias: the backup engine, its history and the one destructive action —
 * preparing a restore into a non-productive target. The server owns the rules
 * (whether a run is due, which target is production, who may act); this only
 * mirrors them so the phone does not offer what would come back as an error.
 */
class BackupsStateTest {
    // --- lanzar un backup lo deja en el historial ---------------------------

    @Test
    fun `a launched backup appears at the top of the history at once`() {
        val overview = AdminBackupOverviewDto(
            runs = listOf(run("old", trigger = "schedule", status = "success")),
        )
        val after = Backups.afterLaunch(
            overview,
            runId = "new",
            trigger = "manual",
            claimedAt = "2026-12-06T10:00:00Z",
        )
        assertEquals("new", after.runs.first().id)
        assertEquals("manual", after.runs.first().trigger)
        assertEquals("running", after.runs.first().status)
        assertEquals("old", after.runs.last().id)
    }

    @Test
    fun `re-launching never duplicates a run already in the history`() {
        val overview = AdminBackupOverviewDto(runs = listOf(run("r1", trigger = "manual", status = "running")))
        val after = Backups.afterLaunch(overview, runId = "r1", trigger = "manual", claimedAt = "2026-12-06T10:00:00Z")
        assertEquals(1, after.runs.size)
    }

    // --- el simulacro caducado muestra badge --------------------------------

    @Test
    fun `a stale drill shows the badge`() {
        assertTrue(Backups.showsStaleDrill(AdminBackupOverviewDto(drillStale = true)))
        assertFalse(Backups.showsStaleDrill(AdminBackupOverviewDto(drillStale = false)))
    }

    @Test
    fun `a drill never run reads as never, not as zero days`() {
        assertNull(Backups.drillAgeText(AdminBackupOverviewDto(drillAgeDays = null)))
        assertEquals("12", Backups.drillAgeText(AdminBackupOverviewDto(drillAgeDays = 12)))
    }

    // --- preparar restauración exige confirmación y no toca producción -------

    @Test
    fun `preparing a restore needs the written confirmation`() {
        val snapshot = "a1b2c3d4e5"
        val target = "postgres://target.example/family"
        assertFalse(Backups.canPrepareRestore(snapshot, target, typed = ""))
        assertFalse(Backups.canPrepareRestore(snapshot, target, typed = "latest"))
        assertTrue(Backups.canPrepareRestore(snapshot, target, typed = snapshot))
    }

    @Test
    fun `a restore without a non-productive target is not offered`() {
        assertFalse(Backups.canPrepareRestore("latest", "   ", typed = "latest"))
    }

    @Test
    fun `only latest or a hex snapshot is accepted, mirroring the server`() {
        assertTrue(Backups.isValidSnapshot("latest"))
        assertTrue(Backups.isValidSnapshot("A1B2C3D4"))
        assertFalse(Backups.isValidSnapshot("prod"))
        assertFalse(Backups.isValidSnapshot("a1b2c3d")) // seven hex digits is too short
        assertFalse(Backups.isValidSnapshot(""))
    }

    // --- 403 en «sin permiso» ----------------------------------------------

    @Test
    fun `a forbidden answer reads as no access`() {
        val strings = AppStrings.en
        assertEquals(
            strings.adminNoAccess,
            adminMessage(ApiException("insufficient_scope", 403), strings),
        )
        assertEquals(
            strings.adminNoAccess,
            Backups.errorText(ApiException("insufficient_scope", 403), strings),
        )
    }

    @Test
    fun `a backup already running keeps its own message, not a raw status`() {
        val strings = AppStrings.en
        assertEquals(strings.adminBackupBusy, Backups.errorText(ApiException("http_409", 409), strings))
        assertEquals(
            strings.adminBackupNotConfigured,
            Backups.errorText(ApiException("http_503", 503), strings),
        )
    }

    // --- historial ----------------------------------------------------------

    @Test
    fun `the history can be narrowed to a status, and null keeps every run`() {
        val runs = listOf(
            run("a", trigger = "manual", status = "success"),
            run("b", trigger = "manual", status = "failed"),
        )
        assertEquals(listOf("b"), Backups.runsByStatus(runs, "failed").map { it.id })
        assertEquals(2, Backups.runsByStatus(runs, null).size)
    }

    // --- labels -------------------------------------------------------------

    @Test
    fun `status and trigger map to string keys`() {
        assertEquals("adminBackupSucceeded", Backups.statusKey("success"))
        assertEquals("adminBackupFailed", Backups.statusKey("failed"))
        assertEquals("adminBackupRunning", Backups.statusKey("whatever"))
        assertEquals("adminBackupTriggerScheduled", Backups.triggerKey("schedule"))
        assertEquals("adminBackupTriggerDrill", Backups.triggerKey("drill"))
        assertEquals("adminBackupTriggerRestore", Backups.triggerKey("restore"))
        assertEquals("adminBackupTriggerManual", Backups.triggerKey("manual"))
    }

    @Test
    fun `bytes and duration never show a fake zero`() {
        assertEquals("—", Backups.formatBytes(null))
        assertEquals("512 B", Backups.formatBytes(512L))
        assertEquals("1.0 KiB", Backups.formatBytes(1024L))
        assertEquals("1.5 MiB", Backups.formatBytes((1.5 * 1024 * 1024).toLong()))
        assertEquals("—", Backups.formatDuration(null))
        assertEquals("42s", Backups.formatDuration(42_000L))
        assertEquals("1m 5s", Backups.formatDuration(65_000L))
    }

    private fun run(id: String, trigger: String, status: String) =
        AdminBackupRunDto(id = id, trigger = trigger, status = status)
}
