# Privacy and data flows

Principle: "As suas conversas ficam privadas."

This document describes every data source, what is read, where it is processed, how long it lives, and what is never done. It reflects the code as of the MVP. Any change to permissions, storage or network access must update this file first.

## Short version

- The app has **no internet permission**. Nothing it reads can leave the phone through the app. This is enforced by a test (`app/src/test/.../ManifestPolicyTest.kt`).
- Message content is analysed **in memory** and discarded when the analysis ends.
- The app **stores no message text and no links**. For each warning it stores **who sent the message** (the name or number shown by WhatsApp or the email app), the time and the risk codes, for 30 days, only on the phone. It also stores four settings (below).
- Warning notifications contain **no message content**. They name the sender only when the phone is unlocked.
- App data is **excluded from cloud backup and device transfer**.

## Data sources

| Source | Fields read | When | Processing | Lifetime |
|---|---|---|---|---|
| WhatsApp notification (`com.whatsapp`, `com.whatsapp.w4b`) | Title (contact name or number), the incoming messages visible in the notification (the newest alone; then, only for senders shown as a number, up to six of theirs together), group flag, post time | Each new notification, if the user enabled notification access and protection is not paused | In memory on the phone | Until analysis ends (milliseconds); a salted fingerprint is kept for de-duplication (see below) |
| Email app notification (Gmail, Outlook, Samsung Email, SAPO Mail, Yahoo Mail) | Title (sender display name), subject line, preview text | Same | Same | Same |
| Any other app's notification | **Nothing.** The package name is compared with the supported list before any field is read | Each notification | Package name comparison only | Not retained |
| Text shared into the app or selected with "Verificar burla" | The text, up to 20,000 characters | When the user chooses to share | In memory | While the result screen is open; removed from the stored intent |
| Text typed or pasted in "Verificar uma mensagem" | The text | When the user taps Verificar | In memory | While the screens are open |
| Clipboard | The current clipboard text | Only when the user taps "Já copiei. Verificar" | In memory | Same as typed text |

**Trusted person**: "Escolher dos meus contactos" opens the system contact list. Android gives the app only the one number the person chose, so the contacts permission is not needed.

**Read aloud**: "Ouvir em voz alta" passes our own warning text (never the message) to the phone's text-to-speech engine, which is another app and may use the internet.

The app does not request access to contacts, SMS, call logs, files, location, the microphone, the camera or accessibility services.

## Data derived from analysis

| Data | Content | Where | Lifetime |
|---|---|---|---|
| Risk assessment | Level, signal types, short evidence excerpts | Memory | Discarded with the screen or after the alert is sent |
| Alert payload | Enum codes only: level, confidence, source type, signal types, actions, limitations | Memory and the warning list | See next row. The notification's intent carries only the time of the warning |
| Warning list | Sender as displayed (at most 60 characters), time, and the same codes | Private `SharedPreferences` (`AlertHistory`) | 30 days, at most 50 entries. The person can erase all of it in "Avisos" |
| Pending reminders | The alert codes, a salted SHA-256 of the original notification's system key (the key can contain a phone number, so it is never kept as is), and counters | Memory (`AlertReminders`) | Until the person opens that warning, or 24 hours, at most 20 entries; lost when the process ends |
| De-duplication fingerprints | SHA-256 of a random per-process salt plus source, sender and text | Memory | At most 6 hours and 200 entries; lost when the process ends. The random salt means fingerprints cannot be compared with a list of known texts or across restarts |

Evidence excerpts (up to three short quotes from the message) are shown only on the result screen of a check the user started. They are never put in notifications or intents. IBANs are masked in evidence.

## Stored settings

Stored in the app's private `SharedPreferences`:

1. Onboarding completed (yes/no).
2. Automatic protection paused (yes/no).
3. Trusted person's name, optional, entered by the user.
4. Trusted person's phone number, optional, entered by the user.

Items 3 and 4 are personal data of a third person, entered voluntarily, used only to open the phone app (`ACTION_DIAL`, which does not place a call). They can be deleted with "Escolher outra pessoa" in the Help screen, or by clearing the app's data or uninstalling.

**Decision: keep the sender of flagged messages for 30 days.** The first version kept nothing, so a person could not tell which message a warning was about, or find it later. The sender's name is personal data of a third party: it is limited to flagged messages, to 30 days and to the phone, it can be erased, and the app says so in "Avisos" and in the settings.

## External services

None. The app has no internet permission, no analytics SDK, no crash-reporting SDK, and no advertising SDK.

The optional interfaces for link reputation and AI (`ThreatIntelligenceProvider`, `InferenceProvider`) are not connected to any service. If one is connected later:

- Link reputation receives host names only (tested in `ThreatIntelTest`), because full links can contain personal tokens.
- AI receives redacted text only (tested in `InferenceTest`).
- Both require adding internet permission, which fails `ManifestPolicyTest` until this document, the in-app privacy text, the Google Play Data safety form and the consent flow are updated.

## The user's own sharing

"Pedir ajuda por mensagem" opens Android's share sheet with a short text: the warning headline and reasons, and a request to call. **It never includes the message itself.** The user chooses the recipient and app. The app cannot see what happens afterwards.

## Logging and failures

- Analysis code may only log through `SafeLogger`, which accepts an event code and numbers. No logger is connected in the MVP.
- A test (`PrivacyTest`) fails if engine code contains `println`, `System.out`, file writers or network classes.
- A test (`ManifestPolicyTest`) fails if app code uses `Log.`, `println` or `printStackTrace`.
- `toString()` of every class that holds message content returns a redacted placeholder, so an accidental log or crash message cannot include content (tested).
- Errors in a detector, in link reputation or in AI degrade to the remaining results; they do not crash and do not record content.

**Not fully under our control**: if the app crashes, Android may generate a crash report. With no crash SDK, this report goes only to Google Play's developer console (Android vitals) if the user allowed diagnostics. It contains a stack trace, and because `toString()` is redacted, it should not contain message content. This has not been tested with a real crash.

## Reminders

A warning that has not been opened pops up again (the same content-free notification, marked "Ainda não abriu este aviso"):

- when the phone is unlocked: at most 3 times, at least 10 minutes apart, within 24 hours;
- when the person opens the original WhatsApp or email notification, or the chat (the sending app then clears its notification): once. If the person allowed "Aviso grande", the warning screen opens by itself at this moment instead of the notification.

To know these moments, the listener receives Android's "phone unlocked" event and the reason a supported app's notification was removed. Neither carries message content. Opening a warning stops the reminders of that warning only.

"Aviso grande" uses `SYSTEM_ALERT_WINDOW` ("aparecer por cima de outras aplicações") only so that Android lets the app open its own warning screen. Nothing is drawn over other apps, and `ManifestPolicyTest` fails if overlay drawing code is added. The permission is optional.

## Lock screen

Warning notifications use `VISIBILITY_PRIVATE` with a neutral public version: "O Guardião tem um aviso para si. Desbloqueie o telemóvel para ver." The private version contains the risk headline, the sender and the source (for example "De Maria, no WhatsApp").

## Backup

`android:allowBackup="false"`, plus `dataExtractionRules` that exclude every domain from cloud backup and device-to-device transfer (Android 12+), plus `fullBackupContent` exclusions for Android 11 and older. Consequence: settings (including the trusted person) are not restored on a new phone.

## What the operating system and other apps do

We do not control:

- WhatsApp and email apps, which store their own messages.
- Android's own notification history, if the user enabled it, which stores the original notifications (not our warnings' content, because they have none).
- The keyboard app, if the user types or pastes a message.
- The clipboard, which other apps may read in some Android versions.

The privacy text in the app says "Não guardamos mensagens", not "nenhuma mensagem é guardada em lado nenhum".

## Legal assessment (preliminary, not legal advice)

**GDPR applies.** Message content is personal data of the user and of third parties (the senders). The app's controller is whoever publishes it.

- **Role**: because all processing happens on the user's device and nothing reaches the publisher, the publisher does not receive personal data from messages. The publisher is still responsible for the design (Article 25, data protection by design and by default) and for transparency (Articles 12 to 14) in the app and store listing.
- **Household exemption** (Article 2(2)(c)): may cover the user's own processing on their phone, but does not remove the publisher's obligations for how the tool is designed. Get legal confirmation.
- **Lawful basis**: consent for notification access (explicit, granular, revocable in Android settings), or legitimate interest of the user in fraud protection for the senders' data. Senders are not informed; the minimisation measures (content only in memory, no transfer, 30-day limit on the sender of flagged messages) are what make this proportionate.
- **Article 22 (automated decisions)**: the app does not take decisions with legal or similarly significant effects. It does not block, delete or send anything. It gives advice that the user can ignore. The app keeps the displayed name of the sender of a flagged message for 30 days, but does not score or profile senders. This is new and should be part of the DPIA.
- **Special categories**: message content may reveal health, religion and so on. It is processed transiently and not stored (only the sender of flagged messages is). A DPIA (Article 35) is advisable because the app reads communications of third parties systematically, even if transiently. Recommended before public release.
- **ePrivacy (Directive 2002/58/EC, Lei n.º 41/2004 in Portugal)**: the confidentiality of communications obligations bind providers of communication services; reading a notification on the recipient's own device with the recipient's consent is different from interception. Get legal confirmation, especially if any server component is added.
- **Portugal**: Lei n.º 58/2019 implements the GDPR. The CNPD is the supervisory authority.
- **EU AI Act**: the MVP uses no AI model. If an on-device or cloud model is added, a fraud-warning assistant for consumers is unlikely to be high-risk under Annex III, but the transparency obligations of Article 50 and the general-purpose model provider's terms should be checked at that point.

## Known limitations

- Device testing of the listener has not happened yet; the field mapping is based on Android documentation.
- The de-duplication fingerprint, although salted and in memory, is still derived from content. It is the minimum we found that prevents repeated alerts.
- If the user's phone has malware with accessibility access, it can read the same screens our app shows. This is outside our control.
