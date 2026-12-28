package com.rferic.zero27apps.routines

import android.content.Context
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import com.rferic.zero27apps.BuildConfig
import com.rferic.zero27apps.InstanceStore
import com.rferic.zero27apps.auth.EncryptedStringStore
import com.rferic.zero27apps.auth.KeystoreSecretCipher
import com.rferic.zero27apps.auth.StoredSession
import com.rferic.zero27apps.data.ApiClient
import com.rferic.zero27apps.data.ApiException
import com.rferic.zero27apps.data.RefreshResult
import com.rferic.zero27apps.data.keepaliveOkHttpEngine
import com.rferic.zero27apps.prefs.PrefsStringStore
import java.util.concurrent.TimeUnit

/**
 * Periodic snapshot sync (WorkManager, every 15 minutes — the platform floor)
 * and immediate retry of the offline queue. Like the widget worker it reads
 * the stored session token and never rotates the refresh token.
 */
class RoutineSyncWorker(
    context: Context,
    params: WorkerParameters,
) : CoroutineWorker(context, params) {
    override suspend fun doWork(): Result {
        val context = applicationContext
        val prefs = PrefsStringStore(context)
        val instance = InstanceStore(prefs, BuildConfig.DEFAULT_INSTANCE_URL).current()
        val sessionStore = EncryptedStringStore(KeystoreSecretCipher(), prefs, "session")
        val snapshot = StoredSession.read(sessionStore) ?: return Result.success()
        val api = ApiClient(
            baseUrl = instance,
            engine = keepaliveOkHttpEngine(),
            token = { StoredSession.accessToken(sessionStore) },
            refresh = { RefreshResult.Rejected },
            protectionBypass = BuildConfig.VERCEL_PROTECTION_BYPASS,
        )
        return try {
            val me = runCatching { api.me() }.getOrNull()
            val locale = me?.locale?.takeIf { it.isNotBlank() }
                ?: java.util.Locale.getDefault().language
            val result = RoutineSync.perform(
                api = api,
                store = RoutineSnapshotStore(context),
                context = context,
                locale = locale,
                nowMs = System.currentTimeMillis(),
                meUserId = me?.id ?: snapshot.user?.id,
                meName = me?.displayName,
            )
            if (result.networkError) Result.retry() else Result.success()
        } catch (error: ApiException) {
            if (error.network || error.status >= 500) Result.retry() else Result.success()
        } catch (_: Throwable) {
            Result.retry()
        } finally {
            api.close()
        }
    }

    companion object {
        const val PERIODIC = "routines-sync-periodic"
        const val ONCE = "routines-sync-once"

        /** 15 minutes is the shortest WorkManager periodic interval. */
        fun schedule(context: Context) {
            val constraints = Constraints.Builder()
                .setRequiredNetworkType(NetworkType.CONNECTED)
                .build()
            runCatching {
                WorkManager.getInstance(context).enqueueUniquePeriodicWork(
                    PERIODIC,
                    ExistingPeriodicWorkPolicy.KEEP,
                    PeriodicWorkRequestBuilder<RoutineSyncWorker>(15, TimeUnit.MINUTES)
                        .setConstraints(constraints)
                        .build(),
                )
            }
        }

        /** Sends the queued actions as soon as there is network, retrying with backoff. */
        fun syncNow(context: Context) {
            val constraints = Constraints.Builder()
                .setRequiredNetworkType(NetworkType.CONNECTED)
                .build()
            val request = OneTimeWorkRequestBuilder<RoutineSyncWorker>()
                .setConstraints(constraints)
                .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 30, TimeUnit.SECONDS)
                .build()
            runCatching {
                WorkManager.getInstance(context).enqueueUniqueWork(
                    ONCE,
                    ExistingWorkPolicy.REPLACE,
                    request,
                )
            }
        }

        /** A signed-out device stops syncing and cancels its alarms. */
        fun cancel(context: Context) {
            runCatching {
                WorkManager.getInstance(context).cancelUniqueWork(PERIODIC)
                WorkManager.getInstance(context).cancelUniqueWork(ONCE)
            }
            RoutineAlarmScheduler.arm(context, null)
        }

        /**
         * Signing out or switching instance forgets everything Routines kept on
         * this device: the periodic and one-shot work, the armed alarm and the
         * private snapshot with the previous user's routines and offline queue
         * (spec R18). Nothing of the old session stays visible or can be sent
         * as the next account.
         */
        fun clear(context: Context) {
            cancel(context)
            runCatching { RoutineSnapshotStore(context).write(RoutineSnapshot()) }
        }
    }
}
