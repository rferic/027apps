package com.rferic.zero27apps.routines

import android.content.Context
import com.rferic.zero27apps.BuildConfig
import com.rferic.zero27apps.InstanceStore
import com.rferic.zero27apps.auth.EncryptedStringStore
import com.rferic.zero27apps.auth.KeystoreSecretCipher
import com.rferic.zero27apps.auth.StoredSession
import com.rferic.zero27apps.data.ApiClient
import com.rferic.zero27apps.data.RefreshResult
import com.rferic.zero27apps.data.keepaliveOkHttpEngine
import com.rferic.zero27apps.prefs.PrefsStringStore

/** The outcome of one sync: the snapshot now stored and whether the network failed. */
data class RoutineSyncResult(
    val snapshot: RoutineSnapshot,
    val networkError: Boolean = false,
)

/**
 * Synchronisation of the local snapshot: flush the offline queue first, then
 * replace routines / today / catalogue with the server's truth and rebuild the
 * alarm queue. Opening the app and the 15-minute WorkManager job call this same
 * function; a network failure keeps the previous snapshot and the queue intact.
 */
object RoutineSync {
    /** Sends the queue and persists the reconciled snapshot, then rearms alarms. */
    suspend fun flushOnly(
        api: ApiClient,
        store: RoutineSnapshotStore,
        context: Context?,
        nowMs: Long = System.currentTimeMillis(),
    ): RoutineSnapshot {
        val result = RoutineOfflineQueue.flush(api, store.read(), nowMs)
        store.write(result.snapshot)
        if (context != null) RoutineAlarmScheduler.scheduleNext(context, nowMs)
        return result.snapshot
    }

    /**
     * The snapshot as seen by [userId]: another account's routines, queued
     * actions and conflicts are never shown or flushed (spec R18, one active
     * session per device).
     */
    fun forUser(
        userId: String?,
        snapshot: RoutineSnapshot,
        displayName: String? = null,
    ): RoutineSnapshot {
        val id = userId?.takeIf { it.isNotBlank() }
        val name = displayName?.takeIf { it.isNotBlank() }
        if (id != null && snapshot.meUserId != null && snapshot.meUserId != id) {
            return RoutineSnapshot(meUserId = id, meName = name)
        }
        val nextId = id ?: snapshot.meUserId
        val nextName = name ?: snapshot.meName
        return if (nextId == snapshot.meUserId && nextName == snapshot.meName) {
            snapshot
        } else {
            snapshot.copy(meUserId = nextId, meName = nextName)
        }
    }

    suspend fun perform(
        api: ApiClient,
        store: RoutineSnapshotStore,
        context: Context?,
        locale: String,
        nowMs: Long = System.currentTimeMillis(),
        meUserId: String? = null,
        meName: String? = null,
    ): RoutineSyncResult {
        val stored = store.read()
        var snapshot = forUser(meUserId, stored, meName)
        // Spec R18: a different account owns this device now. Drop the previous
        // user's snapshot (routines, offline queue, conflicts, alarm queue) and
        // its pending alarm before flushing anything with the new credentials.
        if (snapshot !== stored) {
            store.write(snapshot)
            if (context != null) RoutineAlarmScheduler.arm(context, null)
        }
        if (!meUserId.isNullOrBlank() || !meName.isNullOrBlank()) {
            snapshot = snapshot.copy(
                meUserId = meUserId?.takeIf { it.isNotBlank() } ?: snapshot.meUserId,
                meName = meName?.takeIf { it.isNotBlank() } ?: snapshot.meName,
            )
            store.write(snapshot)
        }
        val flush = RoutineOfflineQueue.flush(api, snapshot, nowMs)
        snapshot = flush.snapshot
        store.write(snapshot)
        if (context != null) RoutineAlarmScheduler.scheduleNext(context, nowMs)
        if (flush.networkError) return RoutineSyncResult(snapshot, networkError = true)
        return try {
            val routines = api.routines(includePaused = true)
            val today = api.routineToday()
            val categories = api.routineCategories(locale).categories
            snapshot = snapshot.copy(
                routines = routines,
                today = today,
                categories = categories,
                lastSyncAt = nowMs,
            )
            store.write(snapshot)
            if (context != null) RoutineAlarmScheduler.scheduleNext(context, nowMs)
            RoutineSyncResult(snapshot)
        } catch (error: com.rferic.zero27apps.data.ApiException) {
            RoutineSyncResult(snapshot, networkError = error.network || error.status == 0)
        }
    }

    /**
     * Best-effort flush from a broadcast receiver: uses the stored session
     * token without creating a second Supabase client (it would rotate the
     * refresh token and revoke the app's session). An expired token simply
     * leaves the action queued for the next in-app sync.
     */
    suspend fun bestEffortFlush(context: Context, nowMs: Long = System.currentTimeMillis()) {
        var api: ApiClient? = null
        try {
            val prefs = PrefsStringStore(context)
            val instance = InstanceStore(prefs, BuildConfig.DEFAULT_INSTANCE_URL).current()
            val sessionStore = EncryptedStringStore(KeystoreSecretCipher(), prefs, "session")
            val token = StoredSession.accessToken(sessionStore) ?: return
            val client = ApiClient(
                baseUrl = instance,
                engine = keepaliveOkHttpEngine(),
                token = { StoredSession.accessToken(sessionStore) ?: token },
                refresh = { RefreshResult.Rejected },
                protectionBypass = BuildConfig.VERCEL_PROTECTION_BYPASS,
            )
            api = client
            val store = RoutineSnapshotStore(context)
            val result = RoutineOfflineQueue.flush(client, store.read(), nowMs)
            store.write(result.snapshot)
            RoutineAlarmScheduler.scheduleNext(context, nowMs)
        } catch (_: Throwable) {
            // Offline, no session or an expired token: the queue stays for the
            // next in-app sync or WorkManager run.
        } finally {
            runCatching { api?.close() }
        }
    }
}
