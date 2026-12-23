package pt.guardiao.app

import android.app.Notification
import android.app.NotificationManager
import android.os.Process
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import androidx.core.app.NotificationCompat
import androidx.core.app.Person
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.robolectric.Robolectric
import org.robolectric.Shadows.shadowOf
import org.robolectric.util.ReflectionHelpers
import org.robolectric.util.ReflectionHelpers.ClassParameter
import pt.guardiao.app.notify.MessageNotificationListener

/** From the message arriving to the warning on screen, through the real listener. */
class IncomingMessageTest : PhoneTest() {
    private val listener by lazy { Robolectric.setupService(MessageNotificationListener::class.java) }
    private val manager get() = app.getSystemService(NotificationManager::class.java)
    private val scam = "Olá mãe, este é o meu novo número. Faz-me uma transferência de 480€"
    private val unknown = "+351 900 000 001"

    private fun whatsApp(sender: String, vararg texts: String, id: Int = 1): StatusBarNotification {
        val style = NotificationCompat.MessagingStyle(Person.Builder().setName("Eu").build())
        texts.forEachIndexed { i, t -> style.addMessage(t, 1000L + i, Person.Builder().setName(sender).build()) }
        val n = NotificationCompat.Builder(app, "x").setSmallIcon(R.drawable.ic_notification).setStyle(style).build()
        @Suppress("DEPRECATION")
        return StatusBarNotification("com.whatsapp", "com.whatsapp", id, null, 10_000, 0, 0, n, Process.myUserHandle(), System.currentTimeMillis())
    }

    private fun warnings() = manager.activeNotifications.map { it.notification }

    private fun eventually(what: String, check: () -> Boolean) {
        repeat(60) { if (check()) return; Thread.sleep(50) }
        throw AssertionError("não aconteceu: $what")
    }

    private fun opened(sbn: StatusBarNotification) {
        val ranking = ReflectionHelpers.newInstance(NotificationListenerService.RankingMap::class.java)
            ?: ReflectionHelpers.callConstructor(NotificationListenerService.RankingMap::class.java, ClassParameter.from(Array<NotificationListenerService.Ranking>::class.java, emptyArray<NotificationListenerService.Ranking>()))
        listener.onNotificationRemoved(sbn, ranking, NotificationListenerService.REASON_CLICK)
    }

    @Test fun `a scam makes a warning that says who sent it, and hides it on the lock screen`() {
        allowNotifications()
        listener.onNotificationPosted(whatsApp(unknown, scam))
        eventually("aviso") { warnings().size == 1 }
        val n = warnings().single()
        assertTrue(n.extras.getCharSequence(Notification.EXTRA_TEXT).toString().contains(unknown))
        val public = n.publicVersion.extras.getCharSequence(Notification.EXTRA_TEXT).toString()
        assertFalse(public.contains(unknown) || public.contains("burla"))
        assertFalse(n.extras.toString().contains("480"))
        assertEquals(unknown, app.alerts.all().single().sender)
    }

    @Test fun `opening the suspicious message brings the large warning, with the right content`() {
        allowNotifications(); allowPopUp()
        app.settings.onboardingDone = true
        val sbn = whatsApp(unknown, scam)
        listener.onNotificationPosted(sbn)
        eventually("aviso") { warnings().isNotEmpty() }
        opened(sbn)
        var popUp: android.content.Intent? = null
        eventually("aviso grande") { popUp = popUp ?: shadowOf(app).nextStartedActivity; popUp != null }
        open(popUp!!)
        assertTrue(sees("De $unknown, no WhatsApp"))
        assertTrue(sees("Hoje, às") && sees("abra o WhatsApp e procure $unknown"))
        assertTrue(sees("Percebi"))
        picture("aviso-grande")
    }

    @Test fun `without the pop-up permission the warning is repeated as a notification`() {
        allowNotifications()
        val sbn = whatsApp(unknown, scam)
        listener.onNotificationPosted(sbn)
        eventually("aviso") { warnings().isNotEmpty() }
        opened(sbn)
        eventually("lembrete") { warnings().any { it.extras.getCharSequence(Notification.EXTRA_TEXT).toString().contains("Ainda não abriu") } }
        assertEquals(1, warnings().size)
        assertNull(shadowOf(app).nextStartedActivity)
    }

    @Test fun `a story told in pieces gives one warning, not several`() {
        allowNotifications()
        listener.onNotificationPosted(whatsApp(unknown, "Olá mãe"))
        listener.onNotificationPosted(whatsApp(unknown, "Olá mãe", "este é o meu novo número"))
        listener.onNotificationPosted(whatsApp(unknown, "Olá mãe", "este é o meu novo número", "podes fazer uma transferência?"))
        eventually("aviso") { app.alerts.all().size == 1 }
        listener.onNotificationPosted(whatsApp(unknown, "Olá mãe", "este é o meu novo número", "podes fazer uma transferência?", "obrigado"))
        Thread.sleep(500)
        assertEquals(1, app.alerts.all().size)
    }

    @Test fun `everyday messages, other apps and paused warnings stay silent`() {
        allowNotifications()
        listener.onNotificationPosted(whatsApp("Teresa", "Mãe, já cheguei a casa. Beijinhos"))
        app.settings.monitoringPaused = true
        listener.onNotificationPosted(whatsApp(unknown, scam, id = 2))
        Thread.sleep(500)
        assertTrue(warnings().isEmpty() && app.alerts.all().isEmpty())
    }
}
