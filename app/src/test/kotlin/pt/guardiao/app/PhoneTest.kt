package pt.guardiao.app

import android.Manifest
import android.app.Application
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Canvas
import android.provider.Settings
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsNode
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.SemanticsNodeInteraction
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasScrollAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onFirst
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.text.TextLayoutResult
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import org.junit.Before
import org.junit.Rule
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import org.robolectric.shadows.ShadowSettings
import java.io.File

/** A simulated phone: starts the real app and touches only what a person can see. */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [35], qualifiers = "pt-rPT-w360dp-h740dp-xhdpi")
abstract class PhoneTest {
    @get:Rule val compose = createEmptyComposeRule()

    protected val app: GuardiaoApp get() = ApplicationProvider.getApplicationContext()
    protected lateinit var scenario: ActivityScenario<MainActivity>

    /** AndroidX remembers the last list between tests, so each phone starts with an explicit "nothing allowed". */
    @Before fun nothingAllowedYet() {
        Settings.Secure.putString(app.contentResolver, "enabled_notification_listeners", "")
        ShadowSettings.setCanDrawOverlays(false)
    }

    protected fun allowNotifications() = shadowOf(app as Application).grantPermissions(Manifest.permission.POST_NOTIFICATIONS)

    protected fun allowReading() {
        Settings.Secure.putString(
            app.contentResolver, "enabled_notification_listeners",
            "${app.packageName}/pt.guardiao.app.notify.MessageNotificationListener",
        )
    }

    protected fun allowPopUp() = ShadowSettings.setCanDrawOverlays(true)

    protected fun open(intent: Intent = Intent(app, MainActivity::class.java)) {
        scenario = ActivityScenario.launch(intent)
        compose.waitForIdle()
    }

    /** Leaves for the system settings and comes back. */
    protected fun comeBackFromSettings() {
        scenario.moveToState(androidx.lifecycle.Lifecycle.State.STARTED)
        scenario.moveToState(androidx.lifecycle.Lifecycle.State.RESUMED)
        compose.waitForIdle()
    }

    protected fun button(text: String): SemanticsNodeInteraction = compose.onAllNodes(hasText(text, substring = true) and hasClickAction()).onFirst()

    protected fun tap(text: String) {
        val node = button(text)
        if (compose.onAllNodes(hasScrollAction()).fetchSemanticsNodes().isNotEmpty()) runCatching { node.performScrollTo() }
        node.performClick()
        compose.waitForIdle()
    }

    protected fun sees(text: String) = compose.onAllNodesWithText(text, substring = true).fetchSemanticsNodes().isNotEmpty()

    protected fun waitFor(text: String) = compose.waitUntil(10_000) { sees(text) }

    /** Visible without scrolling. */
    protected fun onFirstView(text: String): Boolean {
        val node = compose.onAllNodesWithText(text, substring = true).fetchSemanticsNodes().firstOrNull() ?: return false
        return node.boundsInRoot.height > 0 && node.boundsInRoot.bottom <= app.resources.displayMetrics.heightPixels && node.size.height <= node.boundsInRoot.height + 1
    }

    protected fun picture(name: String) {
        val dir = System.getProperty("guardiao.screens") ?: return
        compose.waitForIdle()
        scenario.onActivity { a ->
            val v = a.window.decorView
            val b = Bitmap.createBitmap(v.width, v.height, Bitmap.Config.ARGB_8888)
            v.draw(Canvas(b))
            File(dir).mkdirs()
            File(dir, "$name.png").outputStream().use { b.compress(Bitmap.CompressFormat.PNG, 100, it) }
        }
    }

    /** What makes a screen hard for shaky hands, weak eyes or a screen reader. */
    protected fun discomforts(where: String): List<String> {
        val density = app.resources.displayMetrics.density
        val problems = mutableListOf<String>()
        fun name(n: SemanticsNode) = n.config.getOrNull(SemanticsProperties.Text)?.joinToString()
            ?: n.config.getOrNull(SemanticsProperties.ContentDescription)?.joinToString() ?: ""
        compose.onAllNodes(hasClickAction()).fetchSemanticsNodes().forEach { n ->
            if (n.size.height / density < 55.5f) problems += "alvo pequeno (${n.size.height / density}dp): ${name(n)}"
            if (name(n).isBlank()) problems += "botão sem nome para o leitor de ecrã"
        }
        compose.onAllNodes(androidx.compose.ui.test.SemanticsMatcher.keyIsDefined(SemanticsProperties.Text), useUnmergedTree = true)
            .fetchSemanticsNodes().forEach { n ->
                val results = mutableListOf<TextLayoutResult>()
                n.config.getOrNull(SemanticsActions.GetTextLayoutResult)?.action?.invoke(results)
                results.forEach { r ->
                    val text = r.layoutInput.text.text
                    val cut = (0 until r.lineCount).any { r.getLineRight(it) - r.getLineLeft(it) > r.size.width + 1 } || r.multiParagraph.height > r.size.height + 1
                    if (cut || (0 until r.lineCount).any { r.isLineEllipsized(it) }) problems += "texto cortado: $text"
                    for (line in 0 until r.lineCount - 1) {
                        val end = r.getLineEnd(line)
                        if (end in 1 until text.length && text[end - 1].isLetter() && text[end].isLetter()) problems += "palavra partida: $text"
                    }
                    if (r.layoutInput.style.fontSize.value < 18f) problems += "letra pequena (${r.layoutInput.style.fontSize}): $text"
                }
            }
        return problems.distinct().map { "$where: $it" }
    }
}
