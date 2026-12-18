package com.rferic.zero27apps

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import com.rferic.zero27apps.data.FinancesExtractionRunner
import com.rferic.zero27apps.data.FinancesExtractionStatus
import com.rferic.zero27apps.ui.i18n.AppStrings
import java.util.Locale
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.collect
import kotlinx.coroutines.launch

/**
 * Keeps the process alive (foreground `dataSync`) while the application-scoped
 * [FinancesExtractionRunner] performs the long AI statement extraction, so
 * locking the phone or backgrounding the app does not tear down the request.
 * The service starts the ongoing localized notification immediately and stops
 * itself as soon as the runner leaves [FinancesExtractionStatus.Running]. It is
 * `START_NOT_STICKY`: if the process is killed mid-call, the in-memory file and
 * call are gone and the user retries after reopening the app.
 */
class FinancesExtractionService : Service() {
    private val serviceScope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private var watchJob: Job? = null
    private var stopping = false

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        ensureChannel()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        ensureChannel()
        startForegroundWithNotification()
        watchRunner()
        return START_NOT_STICKY
    }

    private fun startForegroundWithNotification() {
        val notification = buildNotification()
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            ServiceCompat.startForeground(
                this,
                NOTIFICATION_ID,
                notification,
                ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC,
            )
        } else {
            startForeground(NOTIFICATION_ID, notification)
        }
    }

    private fun watchRunner() {
        stopping = false
        watchJob?.cancel()
        watchJob = serviceScope.launch {
            FinancesExtractionRunner.shared.status.collect { status ->
                if (status !is FinancesExtractionStatus.Running) {
                    stopFromForeground()
                }
            }
        }
    }

    private fun stopFromForeground() {
        if (stopping) return
        stopping = true
        watchJob?.cancel()
        watchJob = null
        runCatching { stopForeground(STOP_FOREGROUND_REMOVE) }
        stopSelf()
    }

    override fun onDestroy() {
        watchJob?.cancel()
        watchJob = null
        runCatching { stopForeground(STOP_FOREGROUND_REMOVE) }
        super.onDestroy()
    }

    private fun ensureChannel() {
        val manager = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        val name = AppStrings.forLanguage(Locale.getDefault().language).financesExtracting
        val channel = NotificationChannel(CHANNEL_ID, name, NotificationManager.IMPORTANCE_LOW).apply {
            description = name
            setShowBadge(false)
        }
        manager.createNotificationChannel(channel)
    }

    private fun buildNotification(): Notification {
        val strings = AppStrings.forLanguage(Locale.getDefault().language)
        val open = Intent(this, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
        }
        val contentIntent = PendingIntent.getActivity(
            this,
            0,
            open,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        return NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(android.R.drawable.ic_dialog_info)
            .setContentTitle(strings.financesExtracting)
            .setContentText(strings.financesExtractingHint)
            .setStyle(NotificationCompat.BigTextStyle().bigText(strings.financesExtractingHint))
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setSilent(true)
            .setContentIntent(contentIntent)
            .setCategory(NotificationCompat.CATEGORY_PROGRESS)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .build()
    }

    companion object {
        internal const val CHANNEL_ID = "027apps.extraction"
        internal const val NOTIFICATION_ID = 2701

        fun start(context: Context) {
            val appContext = context.applicationContext
            val intent = Intent(appContext, FinancesExtractionService::class.java)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                appContext.startForegroundService(intent)
            } else {
                appContext.startService(intent)
            }
        }
    }
}
