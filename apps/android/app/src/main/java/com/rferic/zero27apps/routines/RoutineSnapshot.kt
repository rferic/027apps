package com.rferic.zero27apps.routines

import android.content.Context
import com.rferic.zero27apps.data.RoutineCategoryDto
import com.rferic.zero27apps.data.RoutineDto
import com.rferic.zero27apps.data.RoutineOccurrenceDto
import com.rferic.zero27apps.data.RoutineTodayResponseDto
import java.io.File
import kotlinx.serialization.Serializable
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json

/** A queued action on one take, applied locally first and sent later. */
@Serializable
data class QueuedRoutineAction(
    val id: String,
    val kind: String,
    val routineId: String,
    val date: String,
    val time: String,
    val state: String? = null,
    val markedAt: String? = null,
    val note: String? = null,
    val createdAtMs: Long = 0,
) {
    companion object {
        const val RESOLVE = "resolve"
        const val SNOOZE = "snooze"
        const val DISMISS = "dismiss"
        const val CORRECT = "correct"
    }
}

/** Why a queued action could not be applied: the server already closed the take. */
@Serializable
data class RoutineConflict(
    val routineId: String,
    val date: String,
    val time: String,
    val kind: String = "occurrence_closed",
    val winnerState: String? = null,
    val winnerBy: String? = null,
    val winnerAt: String? = null,
    val atMs: Long = 0,
)

/** The private local snapshot that keeps routines and alarms working offline. */
@Serializable
data class RoutineSnapshot(
    val routines: List<RoutineDto> = emptyList(),
    val today: RoutineTodayResponseDto = RoutineTodayResponseDto(),
    val categories: List<RoutineCategoryDto> = emptyList(),
    val queue: List<QueuedRoutineAction> = emptyList(),
    val conflicts: List<RoutineConflict> = emptyList(),
    val alarmQueue: List<RoutinePlannedAlarm> = emptyList(),
    val lastSyncAt: Long = 0,
    val meUserId: String? = null,
    val meName: String? = null,
    val defaultAlarmMode: String = "full_screen",
    val snoozeMinutes: Int = 10,
    val snoozeMax: Int = 3,
    val missedAfterMinutes: Int = 60,
    val maxTimesPerRoutine: Int = 12,
) {
    fun routine(id: String): RoutineDto? = routines.firstOrNull { it.id == id }

    fun occurrence(routineId: String, date: String, time: String): RoutineOccurrenceDto? =
        today.occurrences.firstOrNull {
            it.routineId == routineId && it.date == date && it.time == time
        }

    fun withOccurrence(updated: RoutineOccurrenceDto): RoutineSnapshot {
        val existing = today.occurrences.any {
            it.routineId == updated.routineId && it.date == updated.date && it.time == updated.time
        }
        val rows = when {
            existing -> today.occurrences.map {
                if (it.routineId == updated.routineId && it.date == updated.date && it.time == updated.time) {
                    updated
                } else {
                    it
                }
            }
            // A past day's correction resolves on the server and history; it
            // must not leak into today's list.
            today.date == updated.date -> today.occurrences + updated
            else -> today.occurrences
        }
        return copy(today = today.copy(occurrences = rows))
    }

    fun categoryLabel(key: String): String? =
        categories.firstOrNull { it.key == key }?.label?.takeIf { it.isNotBlank() }
}

/**
 * Private storage for the snapshot and the offline queue: a JSON file under
 * the app's private files directory (the app already ships
 * `allowBackup="false"`). Writes are atomic through a temp file.
 */
class RoutineSnapshotStore private constructor(private val file: File) {
    constructor(context: Context) : this(File(context.filesDir, "routines/snapshot.json"))

    private val json = Json {
        ignoreUnknownKeys = true
        encodeDefaults = true
        explicitNulls = false
    }

    @Synchronized
    fun read(): RoutineSnapshot {
        if (!file.isFile) return RoutineSnapshot()
        return runCatching { json.decodeFromString<RoutineSnapshot>(file.readText()) }
            .getOrElse { RoutineSnapshot() }
    }

    @Synchronized
    fun write(snapshot: RoutineSnapshot) {
        file.parentFile?.mkdirs()
        val temp = File(file.parentFile, "${file.name}.tmp")
        temp.writeText(json.encodeToString(snapshot))
        if (!temp.renameTo(file)) {
            file.writeText(temp.readText())
            temp.delete()
        }
    }

    /** Deletes the private snapshot and its queue (sign-out or account change). */
    @Synchronized
    fun clear() {
        if (file.exists()) file.delete()
    }

    /** Read-modify-write under the same lock. */
    @Synchronized
    fun update(transform: (RoutineSnapshot) -> RoutineSnapshot): RoutineSnapshot {
        val next = transform(read())
        write(next)
        return next
    }

    companion object {
        /** A file-backed store for tests (no Android context needed). */
        fun forFile(file: File): RoutineSnapshotStore = RoutineSnapshotStore(file)
    }
}
