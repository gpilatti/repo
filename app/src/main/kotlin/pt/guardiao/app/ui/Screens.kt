package pt.guardiao.app.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Call
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.Info
import androidx.compose.material.icons.filled.Person
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.filled.Share
import androidx.compose.material.icons.filled.Warning
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.platform.LocalClipboard
import androidx.compose.ui.platform.LocalContext
import kotlinx.coroutines.launch
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import pt.guardiao.app.R
import pt.guardiao.app.data.ProtectionStatus
import pt.guardiao.app.notify.AlertNotifier
import pt.guardiao.core.alert.AlertRecord
import pt.guardiao.core.model.MessageSource
import pt.guardiao.core.model.RiskLevel

@Composable
fun ScrollColumn(content: @Composable () -> Unit) {
    Column(
        Modifier.fillMaxSize().imePadding().verticalScroll(rememberScrollState()).padding(horizontal = 20.dp, vertical = 16.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp),
    ) { content() }
}

@Composable
fun HomeScreen(
    status: ProtectionStatus,
    alerts: List<AlertRecord>,
    onCheck: () -> Unit,
    onOpenAlert: (AlertRecord) -> Unit,
    onAllAlerts: () -> Unit,
    onTurnOn: () -> Unit,
    onResume: () -> Unit,
    onProtection: () -> Unit,
) {
    ScrollColumn {
        ScreenTitle(stringResource(R.string.app_name))
        // 1. Is protection active? If not, the fix is one button away.
        if (status.automaticActive) {
            InfoCard(
                stringResource(R.string.home_status_active), stringResource(R.string.home_status_active_detail),
                icon = Icons.Filled.CheckCircle,
            )
        } else {
            val missing = riskStyle(RiskLevel.CAUTION)
            InfoCard(
                stringResource(if (status.paused) R.string.home_status_paused else R.string.home_status_off),
                stringResource(if (status.paused) R.string.home_status_paused_detail else R.string.home_status_off_detail),
                container = missing.container, content = missing.content, icon = Icons.Filled.Warning,
            )
            if (status.paused) PrimaryButton(stringResource(R.string.protection_resume), onResume)
            else PrimaryButton(stringResource(R.string.home_turn_on), onTurnOn)
        }
        // 2. Has something important been detected?
        if (alerts.isNotEmpty()) {
            SectionTitle(stringResource(R.string.home_last_alert))
            AlertCard(alerts.first(), onOpenAlert)
            if (alerts.size > 1) SecondaryButton(stringResource(R.string.home_all_alerts, alerts.size), onAllAlerts)
        }
        // 3. What can I do now?
        SectionTitle(stringResource(R.string.home_check_title))
        SecondaryOrPrimary(status.automaticActive, stringResource(R.string.home_check_message), onCheck)
        TextButton(onClick = onProtection, modifier = Modifier.fillMaxWidth().heightIn(min = BigTouch)) {
            Text(stringResource(R.string.home_protection_settings), style = MaterialTheme.typography.labelLarge)
        }
    }
}

/** Only one filled button per screen, so it is always clear what comes first. */
@Composable
private fun SecondaryOrPrimary(primary: Boolean, text: String, onClick: () -> Unit) {
    if (primary) PrimaryButton(text, onClick) else SecondaryButton(text, onClick)
}

@Composable
fun AlertsScreen(alerts: List<AlertRecord>, onOpen: (AlertRecord) -> Unit, onClear: () -> Unit) {
    var confirming by remember { mutableStateOf(false) }
    ScrollColumn {
        ScreenTitle(stringResource(R.string.alerts_title))
        if (alerts.isEmpty()) {
            Text(stringResource(R.string.alerts_empty), style = MaterialTheme.typography.bodyLarge)
        } else {
            Text(stringResource(R.string.alerts_intro), style = MaterialTheme.typography.bodyLarge)
            alerts.forEach { AlertCard(it, onOpen) }
            Text(stringResource(R.string.alerts_privacy), style = MaterialTheme.typography.bodyMedium)
            SecondaryButton(stringResource(R.string.alerts_clear), { confirming = true })
        }
    }
    if (confirming) {
        AlertDialog(
            onDismissRequest = { confirming = false },
            title = { Text(stringResource(R.string.alerts_clear_question), style = MaterialTheme.typography.titleLarge) },
            text = { Text(stringResource(R.string.alerts_clear_detail), style = MaterialTheme.typography.bodyLarge) },
            confirmButton = { SecondaryButton(stringResource(R.string.alerts_clear_yes), { confirming = false; onClear() }) },
            dismissButton = { PrimaryButton(stringResource(R.string.alerts_clear_no), { confirming = false }) },
        )
    }
}

@Composable
fun CheckScreen(initialText: String, busy: Boolean, trustedName: String, onCallTrusted: () -> Unit, onCheck: (String) -> Unit) {
    var text by remember(initialText) { mutableStateOf(initialText) }
    var error by remember { mutableStateOf<Int?>(null) }
    val clipboard = LocalClipboard.current
    val scope = rememberCoroutineScope()
    ScrollColumn {
        ScreenTitle(stringResource(R.string.check_title))
        Text(stringResource(R.string.check_steps), style = MaterialTheme.typography.bodyLarge)
        if (busy) {
            CircularProgressIndicator()
            Text(stringResource(R.string.check_working), style = MaterialTheme.typography.bodyLarge)
        } else {
            PrimaryButton(stringResource(R.string.check_paste), {
                scope.launch {
                    val clip = clipboard.getClipEntry()?.clipData
                    val pasted = if (clip != null && clip.itemCount > 0) clip.getItemAt(0).text?.toString() else null
                    if (pasted.isNullOrBlank()) error = R.string.check_nothing_copied
                    else { text = pasted; error = null; onCheck(pasted) }
                }
            })
        }
        error?.let {
            Text(
                stringResource(it),
                color = MaterialTheme.colorScheme.error,
                style = MaterialTheme.typography.bodyLarge,
                modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite },
            )
        }
        SectionTitle(stringResource(R.string.check_write))
        OutlinedTextField(
            value = text,
            onValueChange = { text = it; error = null },
            label = { Text(stringResource(R.string.check_hint)) },
            textStyle = MaterialTheme.typography.bodyLarge,
            modifier = Modifier.fillMaxWidth().heightIn(min = 120.dp),
        )
        if (!busy) {
            SecondaryButton(stringResource(R.string.check_run), {
                if (text.isBlank()) error = R.string.check_empty else onCheck(text)
            })
        }
        Text(stringResource(R.string.check_privacy_note), style = MaterialTheme.typography.bodyMedium)
        SectionTitle(stringResource(R.string.check_trouble))
        SecondaryButton(
            if (trustedName.isBlank()) stringResource(R.string.result_call_trusted) else stringResource(R.string.result_call_name, trustedName),
            onCallTrusted, icon = Icons.Filled.Call,
        )
    }
}

@Composable
private fun CallTrusted(name: String, onCall: () -> Unit) = PrimaryButton(
    if (name.isBlank()) stringResource(R.string.result_call_trusted) else stringResource(R.string.result_call_name, name),
    onCall, icon = Icons.Filled.Call,
)

/** Order matters: what this is, who can help, what to do. The reasons come after. */
@Composable
fun ResultScreen(
    model: ResultModel,
    trustedName: String,
    onListen: () -> Unit,
    onCallTrusted: () -> Unit,
    onShare: () -> Unit,
    onHelp: () -> Unit,
    onDone: () -> Unit,
) {
    val e = model.explanation
    ScrollColumn {
        RiskBanner(model.level, e.headline, e.summary)
        model.record?.let {
            Text(
                "${AlertNotifier.describeSource(LocalContext.current, it)}. ${whenText(it)}.",
                style = MaterialTheme.typography.titleLarge,
            )
            if (it.sender.isNotEmpty()) {
                val find = if (it.payload.source == MessageSource.EMAIL_NOTIFICATION) R.string.find_email else R.string.find_whatsapp
                Text(stringResource(find, it.sender), style = MaterialTheme.typography.bodyLarge)
            }
        }
        if (model.level >= RiskLevel.CAUTION) CallTrusted(trustedName, onCallTrusted)
        SecondaryButton(stringResource(R.string.result_listen), onListen, icon = Icons.Filled.PlayArrow)
        SectionTitle(stringResource(R.string.result_what_to_do))
        Bullets(e.actions)
        if (model.level >= RiskLevel.CAUTION) SecondaryButton(stringResource(R.string.result_already_paid), onHelp, icon = Icons.Filled.Info)
        SecondaryButton(stringResource(R.string.result_understood), onDone)
        if (e.reasons.isNotEmpty()) {
            SectionTitle(stringResource(R.string.result_why))
            Bullets(e.reasons)
        }
        if (model.evidence.isNotEmpty()) {
            SectionTitle(stringResource(R.string.result_evidence))
            Bullets(model.evidence.map { "\"$it\"" })
        }
        Text((listOf(e.confidenceNote) + e.limitations).joinToString(" "), style = MaterialTheme.typography.bodyMedium)
        if (model.record != null) Text(stringResource(R.string.result_find_message), style = MaterialTheme.typography.bodyMedium)
        if (model.level >= RiskLevel.CAUTION) {
            SecondaryButton(stringResource(R.string.result_share), onShare, icon = Icons.Filled.Share)
        }
    }
}

@Composable
fun ProtectionScreen(
    status: ProtectionStatus,
    onOpenAccess: () -> Unit,
    onOpenNotificationSettings: () -> Unit,
    onOpenPopUp: () -> Unit,
    onTogglePause: () -> Unit,
) {
    ScrollColumn {
        ScreenTitle(stringResource(R.string.protection_title))
        Setting(R.string.protection_read, R.string.protection_read_detail, status.notificationAccessGranted, onOpenAccess)
        Setting(R.string.protection_warn, R.string.protection_warn_detail, status.canPostNotifications, onOpenNotificationSettings)
        Setting(R.string.protection_popup, R.string.protection_popup_detail, status.canPopUp, onOpenPopUp)
        if (status.notificationAccessGranted) {
            SecondaryButton(
                stringResource(if (status.paused) R.string.protection_resume else R.string.protection_pause),
                onTogglePause,
            )
        }
        SectionTitle(stringResource(R.string.protection_limits_title))
        Text(stringResource(R.string.protection_limits_body), style = MaterialTheme.typography.bodyLarge)
        SectionTitle(stringResource(R.string.protection_privacy_title))
        Text(stringResource(R.string.protection_privacy_body), style = MaterialTheme.typography.bodyLarge)
    }
}

@Composable
private fun Setting(title: Int, detail: Int, on: Boolean, onChange: () -> Unit) {
    val name = stringResource(title)
    InfoCard(
        stringResource(if (on) R.string.setting_on else R.string.setting_off, name), stringResource(detail),
        icon = if (on) Icons.Filled.CheckCircle else Icons.Filled.Warning,
    )
    if (!on) PrimaryButton(stringResource(R.string.protection_turn_on), onChange)
}

@Composable
fun HelpScreen(
    trustedName: String,
    trustedNumber: String,
    onSaveTrusted: (String, String) -> Unit,
    onPickTrusted: () -> Unit,
    onCallTrusted: () -> Unit,
    onCallHelpline: () -> Unit,
    onPractice: () -> Unit,
    onOnboarding: () -> Unit,
) {
    ScrollColumn {
        ScreenTitle(stringResource(R.string.help_title))
        InfoCard(stringResource(R.string.help_already_paid_title), stringResource(R.string.help_already_paid_body), icon = Icons.Filled.Warning)
        if (trustedNumber.isNotEmpty()) CallTrusted(trustedName, onCallTrusted)
        Text(stringResource(R.string.help_line_detail), style = MaterialTheme.typography.bodyLarge)
        SecondaryButton(stringResource(R.string.help_line), onCallHelpline, icon = Icons.Filled.Call)
        SectionTitle(stringResource(R.string.help_rules_title))
        Text(stringResource(R.string.help_rules_body), style = MaterialTheme.typography.bodyLarge)
        SectionTitle(stringResource(R.string.help_trusted_title))
        TrustedPerson(trustedName, trustedNumber, onSaveTrusted, onPickTrusted)
        SectionTitle(stringResource(R.string.help_more))
        SecondaryButton(stringResource(R.string.help_practice), onPractice)
        SecondaryButton(stringResource(R.string.help_onboarding_again), onOnboarding)
    }
}

/** Choosing from the phone's contacts comes first: typing a number is hard and easy to get wrong. */
@Composable
fun TrustedPerson(name: String, number: String, onSave: (String, String) -> Unit, onPick: () -> Unit) {
    if (number.isNotEmpty()) {
        InfoCard(name.ifEmpty { number }, if (name.isEmpty()) "" else number, icon = Icons.Filled.CheckCircle)
        SecondaryButton(stringResource(R.string.help_trusted_remove), { onSave("", "") })
        return
    }
    var typing by remember { mutableStateOf(false) }
    Text(stringResource(R.string.help_trusted_body), style = MaterialTheme.typography.bodyLarge)
    if (!typing) {
        PrimaryButton(stringResource(R.string.help_trusted_pick), onPick, icon = Icons.Filled.Person)
        SecondaryButton(stringResource(R.string.help_trusted_type), { typing = true })
        return
    }
    var newName by remember { mutableStateOf("") }
    var newNumber by remember { mutableStateOf("") }
    var invalid by remember { mutableStateOf(false) }
    OutlinedTextField(
        value = newName, onValueChange = { newName = it },
        label = { Text(stringResource(R.string.help_trusted_name)) },
        textStyle = MaterialTheme.typography.bodyLarge, singleLine = true, modifier = Modifier.fillMaxWidth(),
    )
    OutlinedTextField(
        value = newNumber, onValueChange = { newNumber = it; invalid = false },
        label = { Text(stringResource(R.string.help_trusted_number)) },
        textStyle = MaterialTheme.typography.bodyLarge, singleLine = true, isError = invalid,
        supportingText = if (invalid) ({ Text(stringResource(R.string.help_trusted_invalid), style = MaterialTheme.typography.bodyLarge) }) else null,
        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Phone), modifier = Modifier.fillMaxWidth(),
    )
    PrimaryButton(stringResource(R.string.help_trusted_save), {
        if (newNumber.count { it.isDigit() } < 9) invalid = true else onSave(newName, newNumber)
    })
    SecondaryButton(stringResource(R.string.help_trusted_pick), onPick, icon = Icons.Filled.Person)
}
