package pt.guardiao.app.notify

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.provider.Settings
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import pt.guardiao.app.MainActivity
import pt.guardiao.app.R
import pt.guardiao.core.alert.AlertRecord
import pt.guardiao.core.explain.PtPtCatalog
import pt.guardiao.core.model.MessageSource
import pt.guardiao.core.model.RiskLevel
import java.util.concurrent.atomic.AtomicInteger

/**
 * Shows warnings. They contain no message content: only the risk headline and
 * who sent it. On the lock screen, a neutral public version is shown instead.
 */
class AlertNotifier(private val context: Context) {

    fun createChannel() {
        if (Build.VERSION.SDK_INT < 26) return
        val channel = NotificationChannel(CHANNEL_ID, context.getString(R.string.channel_alerts), NotificationManager.IMPORTANCE_HIGH).apply {
            description = context.getString(R.string.channel_alerts_description)
            lockscreenVisibility = android.app.Notification.VISIBILITY_PRIVATE
        }
        context.getSystemService(NotificationManager::class.java).createNotificationChannel(channel)
    }

    /**
     * Shows a warning and returns its notification id, or null if notifications
     * are not allowed. A reminder repeats an unopened warning with a short note.
     */
    fun show(record: AlertRecord, reminder: Boolean): Int? {
        if (Build.VERSION.SDK_INT >= 33 &&
            ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        ) return null

        val id = ids.incrementAndGet()
        val pending = PendingIntent.getActivity(context, id, openIntent(record), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
        val level = record.payload.level
        val source = describeSource(context, record)
        val prefix = if (reminder) context.getString(R.string.notif_reminder) + " " else ""
        val publicVersion = NotificationCompat.Builder(context, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_notification)
            .setContentTitle(context.getString(R.string.app_name))
            .setContentText(context.getString(R.string.notif_public))
            .build()

        val notification = NotificationCompat.Builder(context, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_notification)
            .setContentTitle(PtPtCatalog.headline(level))
            .setContentText("$prefix$source. ${context.getString(R.string.notif_open)}")
            .setStyle(NotificationCompat.BigTextStyle().bigText("$prefix$source. ${PtPtCatalog.summary(level)}"))
            .setPriority(if (level == RiskLevel.CRITICAL) NotificationCompat.PRIORITY_MAX else NotificationCompat.PRIORITY_HIGH)
            .setCategory(NotificationCompat.CATEGORY_MESSAGE)
            .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
            .setPublicVersion(publicVersion)
            .setContentIntent(pending)
            .setAutoCancel(true)
            .build()
        return try {
            NotificationManagerCompat.from(context).notify(id, notification)
            id
        } catch (_: SecurityException) {
            // Permission revoked between the check and the call: the in-app status will show it.
            null
        }
    }

    /**
     * Opens the warning screen by itself, over whatever is on the screen. Android
     * allows this only with the optional "aparecer por cima" permission.
     */
    fun popUp(record: AlertRecord): Boolean {
        if (!Settings.canDrawOverlays(context)) return false
        context.startActivity(openIntent(record).putExtra(MainActivity.EXTRA_POP_UP, true))
        return true
    }

    private fun openIntent(record: AlertRecord) = Intent(context, MainActivity::class.java)
        .setAction(MainActivity.ACTION_SHOW_ALERT)
        .putExtra(MainActivity.EXTRA_ALERT, record.atMillis)
        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)

    fun cancel(id: Int) {
        NotificationManagerCompat.from(context).cancel(id)
    }

    companion object {
        const val CHANNEL_ID = "scam_alerts"

        /** "De Maria, no WhatsApp": how the person recognises which message this is about. */
        fun describeSource(context: Context, record: AlertRecord): String {
            val place = context.getString(
                if (record.payload.source == MessageSource.EMAIL_NOTIFICATION) R.string.source_email else R.string.source_whatsapp,
            )
            return if (record.sender.isEmpty()) context.getString(R.string.source_unknown_sender, place)
            else context.getString(R.string.source_from, record.sender, place)
        }

        private val ids = AtomicInteger(1000)
    }
}
