# Guardião

An Android app that helps older adults in Portugal recognise scams arriving by WhatsApp and email, explains the risk in plain European Portuguese, and suggests a safe next step.

"Guardião" is a working name.

## What it does today

- **Verificar uma mensagem**: copy a message and check it with one tap (or type, share or select it), with a plain-language answer that can be read aloud.
- **Avisos automáticos** (after the user turns on notification access): reads the text visible in WhatsApp and email notifications, analyses it on the phone, and shows a warning when the risk is high. The warning says who sent the message, never what it said. Until it is opened, it pops up again when the phone is unlocked (up to 3 times in 24 hours) and when the person opens the suspicious message. With an optional permission, that last one is a full-screen warning.
- **Avisos**: the list of warnings from the last 30 days, with sender and time, so the message can be found.
- **Ajuda**: what to do if you already paid, simple rules, the APAV helpline, an optional trusted person chosen from the contacts, a practice warning.
- No internet permission, no stored messages, no analytics, no backups.

## What it does not do

- It does not read WhatsApp history, photos, audio, calls or SMS, nor messages in a chat that is already open.
- It does not read full emails, only the notification preview.
- It does not block, delete or reply to messages, and never contacts anyone by itself.
- It does not guarantee that a message is safe. On a holdout set of new synthetic messages it caught 19 out of 40 scams, with no false alarms in 40 everyday messages. See [docs/TESTING_AND_EVALUATION.md](docs/TESTING_AND_EVALUATION.md).

## Project layout

| Path | What |
|---|---|
| `core/` | Detection engine in plain Kotlin. No Android dependency. Unit tests and scenario fixtures |
| `app/` | Android app: Jetpack Compose UI, notification listener, warning notifications |
| `piloto/` | Cable installer for the pilot (Windows and Mac), consent sheet, packaging script |
| `docs/` | Feasibility, privacy, threat model, testing, security review |
| `.github/workflows/android.yml` | Builds and tests everything on GitHub, and produces a debug APK |

## For developers

Requirements: JDK 17 or newer. For the app, also the Android SDK with platform 36.

```
./gradlew :core:test                    # engine tests and evaluation reports (no Android SDK needed)
./gradlew :app:assembleDebug            # debug APK in app/build/outputs/apk/debug/
./gradlew :app:testDebugUnitTest :app:lintDebug
```

If no Android SDK is configured (no `ANDROID_HOME` and no `sdk.dir` in `local.properties`), the build includes only `core`.

### Extending

- **New phrase rule**: add a `PhraseRule` to `core/.../detect/Lexicon.kt` (patterns in folded form: lower case, no accents), add a test in `RuleTest`, and add or update scenario fixtures.
- **New signal type**: add it to `SignalType`, add wording in `PtPtCatalog` and `EnglishCatalog` (a test fails otherwise), and decide how `RiskPolicy` combines it.
- **New message source**: implement `MessageSourceAdapter`, declare its `SourceCapabilities`, and document it in `docs/FEASIBILITY_AND_ARCHITECTURE.md`.
- **Link reputation or AI**: implement `ThreatIntelligenceProvider` or `InferenceProvider` and pass it to `FraudAnalyzer`. Anything that leaves the phone requires internet permission, which fails `ManifestPolicyTest` until the privacy documentation and consent flow are updated.

## Trying the app on a phone (step by step, no technical knowledge needed)

This installs a **test version**. It is not the final app and it is not on Google Play.

**What you need**: an Android phone (Android 8 or newer) and access to the GitHub page of this project.

1. **Download the app file**
   - On a computer, open https://github.com/gpilatti/repo/actions
   - Click the most recent line with a green tick, named "Build and test".
   - Scroll to the bottom, to the section "Artifacts", and click **guardiao-debug-apk**. A zip file downloads.
   - Open the zip. Inside is a file ending in `.apk`.
2. **Copy it to the phone**: send the `.apk` file to yourself by email or put it on Google Drive, then open it on the phone.
3. **Allow the installation**: Android will warn that it cannot install apps from this source. Tap **Definições**, turn on **Permitir desta fonte**, go back and tap **Instalar**. This is expected for test versions.
   - If Play Protect says **"App bloqueada para proteger o dispositivo"**, first tap **Mais detalhes** and look for **Instalar mesmo assim**. If there is only **OK**, the block cannot be skipped from that window. On a test phone only: open the **Play Store**, tap your profile picture, **Play Protect**, the gear icon, and turn off **Analisar apps com o Play Protect**. Install the file, then **turn it back on straight away**. Do not do this on the phone of someone who is not involved in testing.
4. **Open Guardião** and follow the introduction.
5. **To test automatic warnings**: when the introduction opens "Acesso a notificações", find Guardião and turn it on.
   - If the switch is greyed out, this is Android's protection for apps installed outside Google Play. Go to **Definições > Aplicações > Guardião**, tap the **⋮** menu at the top right, tap **Permitir definições restritas**, confirm, and try again.
6. **What to expect**: ask someone to send you a WhatsApp message like "Olá mãe, mudei de número, preciso que me faças uma transferência urgente de 300€". A warning should appear within seconds. If nothing appears, note the phone model and Android version and report it: device testing has not been done yet.

**To remove the test app**: hold the Guardião icon, tap **Desinstalar**. Nothing remains on the phone.

## Documentation

- [Guia de instalação para familiares (pt-PT)](docs/GUIA_INSTALACAO.md)
- [Feasibility and architecture](docs/FEASIBILITY_AND_ARCHITECTURE.md)
- [Privacy and data flows](docs/PRIVACY_AND_DATA_FLOWS.md)
- [Threat model and scenarios](docs/THREAT_MODEL_AND_SCENARIOS.md)
- [Testing and evaluation](docs/TESTING_AND_EVALUATION.md)
- [Security review and release blockers](docs/SECURITY_REVIEW.md)
