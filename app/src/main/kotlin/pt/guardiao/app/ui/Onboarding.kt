package pt.guardiao.app.ui

import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import pt.guardiao.app.R
import pt.guardiao.app.data.ProtectionStatus

const val STEP_WARN = 1
const val STEP_READ = 2
private const val STEPS = 6

/**
 * Setup: one idea per step. A permission step stays on screen until Android
 * confirms the permission or the person chooses "Agora não", so nobody leaves
 * believing the protection is on when it is not.
 */
@Composable
fun OnboardingScreen(
    step: Int,
    status: ProtectionStatus,
    onStep: (Int) -> Unit,
    onRequestNotifications: () -> Unit,
    onOpenNotificationAccess: () -> Unit,
    onOpenPopUp: () -> Unit,
    onOpenAppDetails: () -> Unit,
    onShowPractice: () -> Unit,
    onFinish: () -> Unit,
    trustedPerson: @Composable () -> Unit,
    hasTrustedPerson: Boolean,
) {
    val next = { onStep(step + 1) }
    ScrollColumn {
        Text(stringResource(R.string.onb_step, step + 1, STEPS), style = MaterialTheme.typography.bodyMedium)
        when (step) {
            0 -> {
                Step(R.string.onb_1_title, R.string.onb_1_body)
                PrimaryButton(stringResource(R.string.onb_continue), next)
            }
            STEP_WARN -> Permission(
                R.string.onb_4_title, R.string.onb_4_body, R.string.onb_4_allow, status.canPostNotifications, onRequestNotifications, next,
            )
            STEP_READ -> Permission(
                R.string.onb_5_title, R.string.onb_5_body, R.string.onb_open_settings, status.notificationAccessGranted, onOpenNotificationAccess, next,
            ) {
                // Android greys out the switch for apps installed outside Google Play.
                Text(stringResource(R.string.onb_5_blocked), style = MaterialTheme.typography.bodyLarge)
                SecondaryButton(stringResource(R.string.onb_5_blocked_open), onOpenAppDetails)
            }
            3 -> Permission(
                R.string.onb_popup_title, R.string.onb_popup_body, R.string.onb_open_settings, status.canPopUp, onOpenPopUp, next,
            )
            4 -> {
                ScreenTitle(stringResource(R.string.help_trusted_title))
                trustedPerson()
                if (hasTrustedPerson) PrimaryButton(stringResource(R.string.onb_continue), next) else NotNow(next)
            }
            else -> {
                if (status.automaticActive) {
                    Step(R.string.onb_done_title, R.string.onb_done_body)
                    PrimaryButton(stringResource(R.string.onb_finish), onFinish)
                } else {
                    Step(R.string.onb_done_manual_title, R.string.onb_done_manual_body)
                    PrimaryButton(stringResource(R.string.onb_turn_on_now), { onStep(if (status.canPostNotifications) STEP_READ else STEP_WARN) })
                    SecondaryButton(stringResource(R.string.onb_later), onFinish)
                }
                SecondaryButton(stringResource(R.string.help_practice), onShowPractice)
            }
        }
    }
}

@Composable
private fun Step(title: Int, body: Int) {
    ScreenTitle(stringResource(title))
    Text(stringResource(body), style = MaterialTheme.typography.bodyLarge)
}

@Composable
private fun Permission(
    title: Int, body: Int, action: Int, granted: Boolean, onAsk: () -> Unit, next: () -> Unit, trouble: @Composable () -> Unit = {},
) {
    var asked by remember(title) { mutableStateOf(false) }
    ScreenTitle(stringResource(title))
    if (granted) {
        InfoCard(stringResource(R.string.onb_granted), "", icon = Icons.Filled.CheckCircle)
        PrimaryButton(stringResource(R.string.onb_continue), next)
        return
    }
    Text(stringResource(body), style = MaterialTheme.typography.bodyLarge)
    PrimaryButton(stringResource(action), { asked = true; onAsk() })
    if (asked) trouble()
    NotNow(next)
}

@Composable
private fun NotNow(onClick: () -> Unit) {
    TextButton(onClick = onClick, modifier = Modifier.fillMaxWidth().heightIn(min = BigTouch)) {
        Text(stringResource(R.string.onb_not_now), style = MaterialTheme.typography.labelLarge)
    }
}
