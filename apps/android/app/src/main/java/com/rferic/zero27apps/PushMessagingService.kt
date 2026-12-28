package com.rferic.zero27apps

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import androidx.core.app.NotificationCompat
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage
import com.rferic.zero27apps.prefs.PrefsStringStore
import com.rferic.zero27apps.ui.i18n.AppStrings
import java.util.Locale

/** Displays data-only FCM messages; the server sends a key, never localized text. */
class PushMessagingService : FirebaseMessagingService() {
    override fun onNewToken(token: String) {
        FcmRegistrar(applicationContext).registerToken(token)
    }

    override fun onMessageReceived(message: RemoteMessage) {
        val data = message.data
        val locale = Locale.getDefault().language
        val strings = AppStrings.forLanguage(locale)
        val masked = PrefsStringStore(applicationContext).get("privacy.masked") == "true"
        // Routines: the local alarm is authoritative on Android, so the take
        // push the PWA needs is ignored here (DT10). The courtesy push shows a
        // normal notification and cancels the local alarm of that take.
        when (data["key"]) {
            "push.routines_take" -> return
            "push.routines_courtesy" -> {
                com.rferic.zero27apps.routines.RoutineCourtesy.handle(
                    applicationContext,
                    data,
                    locale,
                    masked,
                )
                return
            }
        }
        val title = PushText.title(data["module"])
        val manager = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        ensureChannel(this)
        // An invitation push opens the invitation screen, a date reminder its
        // event and every other push still opens the group it names. The server
        // only sends the request push to administrators, so no role check is
        // needed here. The decision lives in StartAction so it is unit-tested.
        val launch = StartAction.pushLaunch(data)
        val open = Intent(this, MainActivity::class.java)
            .putExtra("start", launch.start)
        launch.group?.let { open.putExtra("group", it) }
        launch.event?.let { open.putExtra("event", it) }
        // One PendingIntent per group or event: with a fixed request code every
        // notification reused the first intent and opened the wrong one.
        val requestCode = (launch.event ?: launch.group)?.hashCode() ?: 0
        val intent = PendingIntent.getActivity(
            this,
            requestCode,
            open,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        val builder = NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(android.R.drawable.ic_dialog_info)
            .setContentTitle(title)
            .setContentText(PushText.body(data, masked, locale, strings.pushEvent))
            .setContentIntent(intent)
            .setAutoCancel(true)
        // A request is answered from the notification (spec §5.2); the inbox
        // remains the place to find it when the push was missed.
        val notificationId = System.currentTimeMillis().toInt()
        val requestId = data["request_id"]
        if (data["key"] == TODO_REQUEST && !requestId.isNullOrBlank()) {
            TodoRequestActionReceiver.actions(this, requestId, notificationId).forEach(builder::addAction)
        }
        manager.notify(notificationId, builder.build())
    }

    companion object {
        const val CHANNEL_ID = "027apps.events"
        const val TODO_REQUEST = "push.todo_request_created"
        /** Every Finances event starts here; a tap opens the named group. */
        const val FINANCES_PREFIX = "push.finances_"

        /**
         * Creates the notification channel up front (app start and before each
         * push) so Android settings list it and the first reminder never races
         * channel creation.
         */
        fun ensureChannel(context: Context) {
            val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            manager.createNotificationChannel(
                NotificationChannel(CHANNEL_ID, "027Apps events", NotificationManager.IMPORTANCE_DEFAULT),
            )
        }
    }
}
