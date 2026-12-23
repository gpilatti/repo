package pt.guardiao.app.data

import android.Manifest
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.provider.Settings as AndroidSettings
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import pt.guardiao.app.notify.MessageNotificationListener

/** What the app can actually do right now. The UI never claims more than this. */
data class ProtectionStatus(
    val notificationAccessGranted: Boolean,
    val canPostNotifications: Boolean,
    val paused: Boolean,
    /** The large warning on top of the open message. Optional: without it, the warning is a notification. */
    val canPopUp: Boolean = false,
) {
    val automaticActive: Boolean get() = notificationAccessGranted && canPostNotifications && !paused

    companion object {
        fun read(context: Context, settings: Settings): ProtectionStatus {
            val access = NotificationManagerCompat.getEnabledListenerPackages(context).contains(context.packageName)
            val permission = Build.VERSION.SDK_INT < 33 ||
                ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED
            val enabled = NotificationManagerCompat.from(context).areNotificationsEnabled()
            return ProtectionStatus(access, permission && enabled, settings.monitoringPaused, AndroidSettings.canDrawOverlays(context))
        }

        /** Settings pages for notification access, best first: this app's own switch, then the full list. */
        fun notificationAccessIntents(context: Context): List<Intent> {
            val list = Intent(AndroidSettings.ACTION_NOTIFICATION_LISTENER_SETTINGS)
            if (Build.VERSION.SDK_INT < 30) return listOf(list)
            val component = ComponentName(context, MessageNotificationListener::class.java)
            val direct = Intent(AndroidSettings.ACTION_NOTIFICATION_LISTENER_DETAIL_SETTINGS)
                .putExtra(AndroidSettings.EXTRA_NOTIFICATION_LISTENER_COMPONENT_NAME, component.flattenToString())
            return listOf(direct, list)
        }

        fun popUpIntent(context: Context) =
            Intent(AndroidSettings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.fromParts("package", context.packageName, null))

        /** Where "Permitir definições restritas" is, for apps installed outside Google Play. */
        fun appDetailsIntent(context: Context) =
            Intent(AndroidSettings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", context.packageName, null))

        fun appNotificationSettingsIntent(context: Context): Intent =
            Intent(AndroidSettings.ACTION_APP_NOTIFICATION_SETTINGS)
                .putExtra(AndroidSettings.EXTRA_APP_PACKAGE, context.packageName)
    }
}
