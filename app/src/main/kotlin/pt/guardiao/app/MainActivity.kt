package pt.guardiao.app

import android.Manifest
import android.content.ActivityNotFoundException
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.provider.ContactsContract.CommonDataKinds.Phone
import android.speech.tts.TextToSpeech
import android.widget.Toast
import android.os.Build
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Home
import androidx.compose.material.icons.filled.Info
import androidx.compose.material.icons.filled.Warning
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.lifecycle.lifecycleScope
import kotlinx.coroutines.launch
import pt.guardiao.app.data.ProtectionStatus
import pt.guardiao.app.data.Samples
import pt.guardiao.app.ui.AlertsScreen
import pt.guardiao.app.ui.BigTouch
import pt.guardiao.app.ui.CheckScreen
import pt.guardiao.app.ui.GuardiaoTheme
import pt.guardiao.app.ui.HelpScreen
import pt.guardiao.app.ui.HomeScreen
import pt.guardiao.app.ui.OnboardingScreen
import pt.guardiao.app.ui.ProtectionScreen
import pt.guardiao.app.ui.ResultModel
import pt.guardiao.app.ui.ResultScreen
import pt.guardiao.app.ui.STEP_READ
import pt.guardiao.app.ui.STEP_WARN
import pt.guardiao.app.ui.TrustedPerson
import pt.guardiao.core.alert.AlertRecord
import pt.guardiao.core.explain.ExplanationCatalog
import pt.guardiao.core.explain.PtPtCatalog
import pt.guardiao.core.ingest.SharedTextAdapter
import pt.guardiao.core.model.IncomingMessage
import pt.guardiao.core.model.MessageSource
import java.util.Locale

/**
 * Single activity. Navigation is a small state machine rather than a library:
 * there are only a handful of screens and no deep back stack.
 */
class MainActivity : ComponentActivity() {

    private sealed interface Screen {
        data object Onboarding : Screen
        data class Tabs(val tab: Int) : Screen
        data class Check(val prefill: String) : Screen
        data object Protection : Screen

        /** [popUp]: opened by itself over another app, so closing it returns there. */
        class Result(val model: ResultModel, val back: Screen, val popUp: Boolean = false) : Screen
    }

    private val app get() = application as GuardiaoApp
    private var screen by mutableStateOf<Screen>(Screen.Tabs(0))
    private var onboardingStep by mutableIntStateOf(0)
    private var status by mutableStateOf(ProtectionStatus(false, false, false))
    private var alerts by mutableStateOf<List<AlertRecord>>(emptyList())
    private var trusted by mutableStateOf("" to "")
    private var busy by mutableStateOf(false)
    private var speech: TextToSpeech? = null

    // The UI is European Portuguese only for now. EnglishCatalog exists in core for a future full translation.
    private val catalog: ExplanationCatalog = PtPtCatalog

    private val notificationPermission = registerForActivityResult(ActivityResultContracts.RequestPermission()) {
        refreshStatus()
        // Android stops showing its question after two refusals: open the settings page instead.
        if (!it && !shouldShowRequestPermissionRationale(Manifest.permission.POST_NOTIFICATIONS)) {
            openFirst(ProtectionStatus.appNotificationSettingsIntent(this))
        }
    }

    /** The system contact list returns only the one number the person chose. No contacts permission needed. */
    private val pickTrusted = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
        val uri = result.data?.data ?: return@registerForActivityResult
        runCatching {
            contentResolver.query(uri, arrayOf(Phone.DISPLAY_NAME, Phone.NUMBER), null, null, null)?.use { c ->
                if (c.moveToFirst()) saveTrusted(c.getString(0).orEmpty(), c.getString(1).orEmpty())
            }
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge()
        super.onCreate(savedInstanceState)
        trusted = app.settings.trustedName to app.settings.trustedNumber
        if (!app.settings.onboardingDone) screen = Screen.Onboarding
        handleIntent(intent)
        setContent { GuardiaoTheme { Root() } }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        handleIntent(intent)
    }

    override fun onResume() {
        super.onResume()
        refreshStatus()
    }

    private fun refreshStatus() {
        status = ProtectionStatus.read(this, app.settings)
        alerts = app.alerts.all()
    }

    override fun onStop() {
        speech?.stop()
        super.onStop()
    }

    override fun onDestroy() {
        speech?.shutdown()
        super.onDestroy()
    }

    private fun saveTrusted(name: String, number: String) {
        app.settings.trustedName = name
        app.settings.trustedNumber = number
        trusted = app.settings.trustedName to app.settings.trustedNumber
    }

    private fun openAlert(record: AlertRecord, back: Screen, popUp: Boolean = false) {
        app.reminders.acknowledge(record)
        screen = Screen.Result(ResultModel.fromAlert(record, catalog), back, popUp)
    }

    /** Text arriving from the share sheet or the text-selection menu goes straight to the check screen. */
    private fun handleIntent(intent: Intent?) {
        intent ?: return
        val shared = when (intent.action) {
            Intent.ACTION_SEND -> intent.getCharSequenceExtra(Intent.EXTRA_TEXT)?.toString()
            Intent.ACTION_PROCESS_TEXT -> intent.getCharSequenceExtra(Intent.EXTRA_PROCESS_TEXT)?.toString()
            else -> null
        }
        when {
            shared != null -> {
                screen = Screen.Check(shared.take(SharedTextAdapter.MAX_SHARED_CHARS))
                SharedTextAdapter.toMessage(shared)?.let { analyseAndShow(it, Screen.Check(shared)) }
            }
            // Only the time of a warning we recorded ourselves: another app cannot make us show an invented one.
            intent.action == ACTION_SHOW_ALERT -> {
                val at = intent.getLongExtra(EXTRA_ALERT, 0)
                val record = app.alerts.all().find { it.atMillis == at }
                if (record == null) screen = Screen.Tabs(TAB_ALERTS)
                else openAlert(record, Screen.Tabs(TAB_ALERTS), intent.getBooleanExtra(EXTRA_POP_UP, false))
            }
        }
        // Drop the content from the stored intent so it is not kept or redelivered.
        intent.removeExtra(Intent.EXTRA_TEXT)
        intent.removeExtra(Intent.EXTRA_PROCESS_TEXT)
    }

    private fun analyseAndShow(message: IncomingMessage, back: Screen) {
        busy = true
        lifecycleScope.launch {
            val assessment = app.analyzer.analyse(message)
            screen = Screen.Result(ResultModel.fromAssessment(assessment, catalog), back)
            busy = false
        }
    }

    private fun showPractice(back: Screen) {
        analyseAndShow(IncomingMessage(MessageSource.SAMPLE, Samples.PRACTICE), back)
    }

    private fun callTrusted() {
        val number = app.settings.trustedNumber
        val uri = if (number.isNotBlank()) Uri.parse("tel:${Uri.encode(number)}") else Uri.parse("tel:")
        // ACTION_DIAL opens the phone app without calling: the user stays in control. No permission needed.
        openFirst(Intent(Intent.ACTION_DIAL, uri))
    }

    /** Shares a short help request with a person the user picks. Never includes the message itself. */
    private fun shareWarning(model: ResultModel) {
        val text = buildString {
            appendLine(getString(R.string.share_intro))
            appendLine(model.explanation.headline)
            model.explanation.reasons.forEach { appendLine("• $it") }
            appendLine()
            append(getString(R.string.share_outro))
        }
        val send = Intent(Intent.ACTION_SEND).setType("text/plain")
            .putExtra(Intent.EXTRA_SUBJECT, getString(R.string.share_subject))
            .putExtra(Intent.EXTRA_TEXT, text)
        openFirst(Intent.createChooser(send, getString(R.string.result_share)))
    }

    /** Reads the short part aloud: what it is and what to do. */
    private fun listen(model: ResultModel) {
        val e = model.explanation
        val text = (listOf(e.headline, e.summary) + e.actions).joinToString(" ")
        speech?.let { it.speak(text, TextToSpeech.QUEUE_FLUSH, null, "aviso"); return }
        speech = TextToSpeech(this) { result ->
            if (result == TextToSpeech.SUCCESS) {
                speech?.language = Locale.forLanguageTag("pt-PT")
                speech?.speak(text, TextToSpeech.QUEUE_FLUSH, null, "aviso")
            } else {
                speech = null
                Toast.makeText(this, R.string.result_listen_failed, Toast.LENGTH_LONG).show()
            }
        }
    }

    private fun requestNotifications() {
        if (Build.VERSION.SDK_INT >= 33 &&
            checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        ) notificationPermission.launch(Manifest.permission.POST_NOTIFICATIONS)
        else openFirst(ProtectionStatus.appNotificationSettingsIntent(this))
    }

    private fun openAccess() = openFirst(*ProtectionStatus.notificationAccessIntents(this).toTypedArray())

    private fun openPopUpSettings() = openFirst(ProtectionStatus.popUpIntent(this))

    /** Opens the first page this phone has. Some phones lack one; the screen keeps working. */
    private fun openFirst(vararg intents: Intent) {
        for (intent in intents) {
            try {
                startActivity(intent)
                return
            } catch (_: ActivityNotFoundException) {
                // Try the next one.
            }
        }
    }

    private fun close(result: Screen.Result) {
        speech?.stop()
        if (result.popUp) moveTaskToBack(true)
        screen = if (result.back is Screen.Check) Screen.Tabs(TAB_HOME) else result.back
    }

    @Composable
    private fun Root() {
        val current = screen
        BackHandler(enabled = current != Screen.Tabs(TAB_HOME) && !(current is Screen.Onboarding && onboardingStep == 0 && !app.settings.onboardingDone)) {
            when (current) {
                is Screen.Result -> if (current.popUp) close(current) else screen = current.back
                Screen.Onboarding -> if (onboardingStep > 0) onboardingStep-- else screen = Screen.Tabs(TAB_HOME)
                else -> screen = Screen.Tabs(TAB_HOME)
            }
        }
        when (current) {
            Screen.Onboarding -> Scaffold { pad ->
                Box(Modifier.padding(pad)) {
                    OnboardingScreen(
                        step = onboardingStep,
                        status = status,
                        onStep = { onboardingStep = it },
                        onRequestNotifications = ::requestNotifications,
                        onOpenNotificationAccess = ::openAccess,
                        onOpenPopUp = ::openPopUpSettings,
                        onOpenAppDetails = { openFirst(ProtectionStatus.appDetailsIntent(this@MainActivity)) },
                        onShowPractice = { showPractice(Screen.Onboarding) },
                        onFinish = {
                            app.settings.onboardingDone = true
                            onboardingStep = 0
                            screen = Screen.Tabs(TAB_HOME)
                        },
                        trustedPerson = { TrustedPerson(trusted.first, trusted.second, ::saveTrusted, ::pickTrusted) },
                        hasTrustedPerson = trusted.second.isNotEmpty(),
                    )
                }
            }
            is Screen.Tabs -> Scaffold(bottomBar = { BottomBar(current.tab) }) { pad ->
                Box(Modifier.padding(pad)) {
                    when (current.tab) {
                        TAB_HOME -> HomeScreen(
                            status, alerts,
                            onCheck = { screen = Screen.Check("") },
                            onOpenAlert = { openAlert(it, current) },
                            onAllAlerts = { screen = Screen.Tabs(TAB_ALERTS) },
                            onTurnOn = {
                                onboardingStep = if (status.canPostNotifications) STEP_READ else STEP_WARN
                                screen = Screen.Onboarding
                            },
                            onResume = ::togglePause,
                            onProtection = { screen = Screen.Protection },
                        )
                        TAB_ALERTS -> AlertsScreen(alerts, onOpen = { openAlert(it, current) }, onClear = { app.alerts.clear(); refreshStatus() })
                        else -> HelpScreen(
                            trusted.first, trusted.second,
                            onSaveTrusted = ::saveTrusted,
                            onPickTrusted = ::pickTrusted,
                            onCallTrusted = ::callTrusted,
                            onCallHelpline = { openFirst(Intent(Intent.ACTION_DIAL, Uri.parse("tel:800219090"))) },
                            onPractice = { showPractice(current) },
                            onOnboarding = {
                                // Repeating the setup means wanting the warnings on.
                                if (app.settings.monitoringPaused) togglePause()
                                onboardingStep = 0
                                screen = Screen.Onboarding
                            },
                        )
                    }
                }
            }
            Screen.Protection -> WithBack({ screen = Screen.Tabs(TAB_HOME) }) {
                ProtectionScreen(
                    status,
                    onOpenAccess = ::openAccess,
                    onOpenNotificationSettings = ::requestNotifications,
                    onOpenPopUp = ::openPopUpSettings,
                    onTogglePause = ::togglePause,
                )
            }
            is Screen.Check -> WithBack({ screen = Screen.Tabs(TAB_HOME) }) {
                CheckScreen(current.prefill, busy, if (trusted.second.isEmpty()) "" else trusted.first, ::callTrusted) { text ->
                    SharedTextAdapter.toMessage(text)?.let {
                        analyseAndShow(IncomingMessage(MessageSource.MANUAL_ENTRY, it.body, completeness = it.completeness), Screen.Check(text))
                    }
                }
            }
            is Screen.Result -> WithBack({ if (current.popUp) close(current) else screen = current.back }) {
                ResultScreen(
                    current.model,
                    trustedName = if (trusted.second.isEmpty()) "" else trusted.first,
                    onListen = { listen(current.model) },
                    onCallTrusted = ::callTrusted,
                    onShare = { shareWarning(current.model) },
                    onHelp = { screen = Screen.Tabs(TAB_HELP) },
                    onDone = { close(current) },
                )
            }
        }
    }

    private fun togglePause() {
        app.settings.monitoringPaused = !app.settings.monitoringPaused
        refreshStatus()
    }

    private fun pickTrusted() {
        val pick = Intent(Intent.ACTION_PICK).setType(Phone.CONTENT_TYPE)
        try {
            pickTrusted.launch(pick)
        } catch (_: ActivityNotFoundException) {
            // No contacts app: typing the number still works.
        }
    }

    @Composable
    private fun WithBack(onBack: () -> Unit, content: @Composable () -> Unit) {
        Scaffold(topBar = {
            TextButton(onClick = onBack, modifier = Modifier.statusBarsPadding().padding(horizontal = 8.dp).heightIn(min = BigTouch)) {
                Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = null)
                Text(stringResource(R.string.back), Modifier.padding(start = 12.dp), style = MaterialTheme.typography.labelLarge)
            }
        }) { pad -> Box(Modifier.padding(pad)) { content() } }
    }

    @Composable
    private fun BottomBar(selected: Int) {
        NavigationBar {
            listOf(
                Triple(R.string.tab_home, Icons.Filled.Home, TAB_HOME),
                Triple(R.string.tab_alerts, Icons.Filled.Warning, TAB_ALERTS),
                Triple(R.string.tab_help, Icons.Filled.Info, TAB_HELP),
            ).forEach { (label, icon, index) ->
                NavigationBarItem(
                    selected = selected == index,
                    onClick = { screen = Screen.Tabs(index) },
                    icon = { Icon(icon, contentDescription = null) },
                    label = { Text(stringResource(label), style = MaterialTheme.typography.bodyMedium, maxLines = 1) },
                )
            }
        }
    }

    companion object {
        const val ACTION_SHOW_ALERT = "pt.guardiao.app.SHOW_ALERT"
        const val EXTRA_ALERT = "alert"
        const val EXTRA_POP_UP = "pop_up"
        private const val TAB_HOME = 0
        private const val TAB_ALERTS = 1
        private const val TAB_HELP = 2
    }
}
