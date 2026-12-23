package pt.guardiao.app

import org.junit.Assert.assertTrue
import org.junit.Test
import org.robolectric.RuntimeEnvironment
import pt.guardiao.core.alert.AlertPayload
import pt.guardiao.core.model.IncomingMessage
import pt.guardiao.core.model.MessageSource

/** Every screen, on the phones older people have: small, with very large text, in dark mode. */
class ScreenComfortTest : PhoneTest() {

    @Test fun `normal phone`() = walk("normal")

    @Test fun `very large text`() {
        RuntimeEnvironment.setFontScale(2f)
        walk("letra200")
    }

    @Test fun `small phone with large text`() {
        RuntimeEnvironment.setQualifiers("+w320dp-h568dp")
        RuntimeEnvironment.setFontScale(1.3f)
        walk("pequeno")
    }

    @Test fun `dark mode`() {
        RuntimeEnvironment.setQualifiers("+night")
        walk("escuro")
    }

    /** The whole height at once, to review the full content of each screen. */
    @Test fun `long pictures`() {
        RuntimeEnvironment.setQualifiers("+h1900dp")
        walk("inteiro")
    }

    private fun walk(set: String) {
        val problems = mutableListOf<String>()
        fun step(name: String) {
            picture("$set-$name")
            problems += discomforts("$set-$name")
        }
        open()
        step("01-ola")
        tap("Continuar"); step("02-avisar")
        tap("Agora não"); step("03-ler")
        tap("Abrir as definições"); step("04-ler-ajuda")
        tap("Agora não"); step("05-grande")
        tap("Agora não"); step("06-confianca")
        tap("Escrever o número"); step("07-confianca-escrever")
        tap("Agora não"); step("08-fim-sem-avisos")
        tap("Mais tarde"); step("09-inicio-desligado")

        val message = IncomingMessage(MessageSource.WHATSAPP_NOTIFICATION, "Olá mãe, este é o meu novo número. Preciso de uma transferência de 480€", "+351 900 000 001")
        app.alerts.add("Banco Exemplo Apoio ao Cliente", AlertPayload.from(MessageSource.EMAIL_NOTIFICATION, kotlinx.coroutines.runBlocking { app.analyzer.analyse(message) }))
        app.alerts.add("+351 900 000 001", AlertPayload.from(message.source, kotlinx.coroutines.runBlocking { app.analyzer.analyse(message) }))
        allowNotifications(); allowReading(); allowPopUp()
        app.settings.trustedName = "Teresa"; app.settings.trustedNumber = "900 000 009"
        scenario.close()
        open()
        step("10-inicio-ligado")
        tap("De +351"); step("11-aviso")
        tap("Percebi")
        tap("Avisos"); step("12-lista")
        tap("Apagar todos"); assertTrue(sees("Apagar todos os avisos?"))
        tap("Não apagar")
        assertTrue(sees("De +351"))
        tap("Ajuda"); step("14-ajuda")
        tap("Início")
        tap("Verificar uma mensagem"); step("15-verificar")
        tap("Voltar")
        tap("Definições dos avisos"); step("16-definicoes")
        assertTrue(problems.joinToString("\n"), problems.isEmpty())
    }
}
