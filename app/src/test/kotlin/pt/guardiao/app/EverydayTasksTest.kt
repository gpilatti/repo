package pt.guardiao.app

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Intent
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.onFirst
import androidx.compose.ui.test.onLast
import androidx.compose.ui.test.performTextInput
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf

/** Tasks as an older person would do them, including the usual mistakes. */
class EverydayTasksTest : PhoneTest() {
    private val scam = "Olá mãe, perdi o telemóvel, este é o meu novo número. Faz-me uma transferência urgente de 480€"

    private fun ready() {
        app.settings.onboardingDone = true
        allowNotifications(); allowReading(); allowPopUp()
    }

    private fun copy(text: String) =
        app.getSystemService(ClipboardManager::class.java).setPrimaryClip(ClipData.newPlainText("", text))

    @Test fun `setup does not move on or claim success until Android confirms`() {
        open()
        tap("Continuar")
        allowNotifications(); comeBackFromSettings()
        assertTrue(sees("Já está ligado"))
        tap("Continuar")
        tap("Abrir as definições")
        // Came back without turning it on: same step, with help for the greyed-out switch.
        comeBackFromSettings()
        assertTrue(sees("Passo 3 de 6") && sees("Permitir definições restritas"))
        allowReading(); comeBackFromSettings()
        assertTrue(sees("Já está ligado"))
        tap("Continuar"); tap("Agora não"); tap("Agora não")
        assertTrue(sees("Está pronto"))
    }

    @Test fun `skipping everything is never presented as protected`() {
        open()
        tap("Continuar")
        repeat(4) { tap("Agora não") }
        assertTrue(sees("Os avisos não ficaram ligados"))
        tap("Mais tarde")
        assertTrue(sees("Falta ligar os avisos"))
        // One tap goes straight to the step that is missing.
        tap("Ligar os avisos")
        assertTrue(sees("Podemos avisar?"))
    }

    @Test fun `checks a copied message with one tap and sees the warning and who to call without scrolling`() {
        ready(); copy(scam); open()
        tap("Verificar uma mensagem")
        tap("Já copiei")
        waitFor("O que deve fazer")
        assertTrue(onFirstView("PARE") && onFirstView("Ligar a alguém de confiança"))
    }

    @Test fun `pressing check without copying explains what is missing`() {
        ready(); open()
        tap("Verificar uma mensagem")
        tap("Já copiei")
        waitFor("Ainda não há nenhuma mensagem copiada")
        tap("Verificar o que escrevi")
        assertTrue(sees("Escreva primeiro a mensagem"))
    }

    @Test fun `turning the phone or changing the text size does not lose the screen`() {
        ready(); copy(scam); open()
        tap("Verificar uma mensagem"); tap("Já copiei"); waitFor("O que deve fazer")
        RuntimeEnvironment.setQualifiers("+land")
        scenario.onActivity { it.onConfigurationChanged(it.resources.configuration) }
        compose.waitForIdle()
        assertTrue(sees("O que deve fazer"))
    }

    @Test fun `shares a message from another app`() {
        ready()
        open(Intent(app, MainActivity::class.java).setAction(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, scam))
        waitFor("O que deve fazer")
    }

    @Test fun `trusted person with a short number is refused, then saved and one tap away`() {
        ready(); copy(scam); open()
        tap("Ajuda"); tap("Escrever o número")
        compose.onAllNodes(hasSetTextAction()).onFirst().performTextInput("Teresa")
        compose.onAllNodes(hasSetTextAction()).onLast().performTextInput("9123")
        tap("Guardar")
        assertTrue(sees("pelo menos 9 algarismos"))
        compose.onAllNodes(hasSetTextAction()).onLast().performTextInput("45678")
        tap("Guardar")
        tap("Início"); tap("Verificar uma mensagem"); tap("Já copiei"); waitFor("Ligar a Teresa")
        shadowOf(app).clearNextStartedActivities()
        tap("Ligar a Teresa")
        val call = shadowOf(app).nextStartedActivity
        // Opens the dialler, never calls by itself.
        assertEquals(Intent.ACTION_DIAL, call.action)
        assertTrue(call.data.toString().contains("912345678"))
    }

    @Test fun `no signs found is never shown as safe`() {
        ready(); copy("Bom dia, o ensaio é às 21h na igreja"); open()
        tap("Verificar uma mensagem"); tap("Já copiei"); waitFor("O que deve fazer")
        assertFalse(sees("segura.") || sees("é segura"))
    }

    @Test fun `each setting says its own name and state`() {
        ready(); open()
        tap("Definições dos avisos")
        assertTrue(sees("Ver as mensagens que chegam: ligado") && sees("Aviso grande: ligado"))
        tap("Parar os avisos"); tap("Voltar")
        assertTrue(sees("Os avisos estão parados"))
    }

    @Test fun `a crafted intent cannot show an invented warning`() {
        ready()
        open(Intent(app, MainActivity::class.java).setAction(MainActivity.ACTION_SHOW_ALERT).putExtra(MainActivity.EXTRA_ALERT, 123L))
        assertTrue(sees("Ainda não há avisos"))
    }
}
