package pt.guardiao.core

import org.junit.Test
import pt.guardiao.core.alert.AlertHistory
import pt.guardiao.core.alert.AlertPayload
import pt.guardiao.core.ingest.NotificationAdapter
import pt.guardiao.core.ingest.NotificationFields
import pt.guardiao.core.model.MessageSource
import pt.guardiao.core.model.RiskLevel
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

class AlertHistoryTest {
    private var stored = ""
    private var now = 1_000L
    private val day = 24 * 60 * 60 * 1000L
    private fun history() = AlertHistory({ stored }, { stored = it }, clock = { now })
    private val payload = AlertPayload.from(
        MessageSource.WHATSAPP_NOTIFICATION, analyse("Olá mãe, este é o meu novo número. Faz-me uma transferência de 480€"),
    )

    @Test fun `survives a restart, newest first, with distinct entries`() {
        history().add("Maria | trabalho\nx", payload)
        history().add("+351 900 000 001", payload)
        val all = history().all()
        assertEquals(listOf("+351 900 000 001", "Maria | trabalho x"), all.map { it.sender })
        assertEquals(payload, all[0].payload)
        assertEquals(2, all.map { it.atMillis }.distinct().size)
    }

    @Test fun `expired entries are erased from storage`() {
        history().add("Maria", payload)
        now += 31 * day
        assertTrue(history().all().isEmpty())
        assertEquals("", stored)
    }

    @Test fun `is bounded, tolerates damaged lines and can be cleared`() {
        repeat(60) { history().add("n$it", payload) }
        assertEquals(50, history().all().size)
        stored = "lixo\n$stored"
        assertEquals(50, history().all().size)
        history().clear()
        assertTrue(history().all().isEmpty())
    }

    @Test fun `never holds message text or prints the sender`() {
        val r = history().add("Maria", payload)
        assertFalse(stored.contains("480") || stored.contains("transfer", ignoreCase = true) && stored.contains("mãe"))
        assertFalse(r.toString().contains("Maria"))
    }

    @Test fun `a story sent in pieces is recognised as a whole`() {
        val who = "+351 900 000 001"
        val pieces = listOf("Olá mãe", "este é o meu novo número", "podes fazer-me uma transferência?")
        val fields = NotificationFields("com.whatsapp", who, null, null, messages = pieces.map { who to it }, isGroupConversation = false)
        val whole = assertNotNull(NotificationAdapter.toConversation(fields))
        assertEquals(RiskLevel.CRITICAL, analyse(whole).level)
        // Other people in a group are not mixed in, and a single message has no conversation.
        val group = NotificationFields("com.whatsapp", "Grupo", null, null, messages = listOf("Ana" to "mudei de número", "Rui" to "olá"))
        assertNull(NotificationAdapter.toConversation(group))
    }

    @Test fun `messages of a saved contact are never joined`() {
        val fields = NotificationFields(
            "com.whatsapp", "Teresa", null, null, isGroupConversation = false,
            messages = listOf("Teresa" to "O teu telemóvel caiu na água outra vez?", "Teresa" to "O jantar são 12€, manda por mb way"),
        )
        assertNull(NotificationAdapter.toConversation(fields))
    }
}
