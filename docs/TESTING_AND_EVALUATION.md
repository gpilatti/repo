# Testing and evaluation

## How to run

| What | Command | Needs |
|---|---|---|
| Engine tests and evaluation | `./gradlew :core:test` | JDK 17 or newer |
| App unit tests, lint, debug APK | `./gradlew :app:testDebugUnitTest :app:lintDebug :app:assembleDebug` | JDK 17 and the Android SDK (`ANDROID_HOME`) |
| Everything, automatically | Push to GitHub; see `.github/workflows/android.yml` | Nothing locally |

`:app:testDebugUnitTest` also writes a picture of every screen to `app/build/reports/screens/`.

Reports after `:core:test`:

- `core/build/reports/evaluation.md`: metrics on the tuning corpus.
- `core/build/reports/holdout.md`: metrics on the holdout corpus.
- `core/build/reports/tests/test/index.html`: test results.

In GitHub Actions, both evaluation reports appear in the run summary, and the debug APK is attached to the run as an artifact.

## What is tested

| Area | Test class | Examples |
|---|---|---|
| Every phrase rule | `RuleTest` | urgency, threats, secrecy, new number, family claims, money, unusual payment, credentials (with negation), remote access, lures |
| Links | `LinkTest` | official domains not flagged, lookalikes, `brand@evil` trick, punycode, IP links, shorteners, bare domains, malformed links, link text mismatch |
| Risk policy | `PolicyTest` | single weak tactics stay low; money from a known contact without pressure; classic critical combinations; AI alone cannot raise risk; truncated content lowers confidence; "no warning" never claims safety |
| AI layer | `InferenceTest` | prompt injection cannot downgrade; ungrounded evidence discarded; unknown types discarded; confidence capped; timeout; network failure; redaction and size limit |
| Link reputation | `ThreatIntelTest` | listed host is critical; only host names sent; failures and timeouts degrade |
| Privacy | `PrivacyTest` | `toString` redaction; logger receives codes only; alert payload has no content; malformed payloads rejected; explanations contain no message text; no logging or network calls in engine code |
| Ingestion and alerts | `AlertAndIngestionTest` | de-duplication and its bounds; alert threshold; unsupported apps ignored; group summaries ignored; newest message used; hidden previews marked redacted; email previews marked truncated; shared text bounded |
| Explanations | `ExplanationTest` | every signal and action has text in pt-PT and English; texts are short; no promise of safety; never tells the user to call a number from the message |
| Scenarios | `ScenarioTest` | all labelled cases must land in their expected range with expected signals |
| Warning list | `AlertHistoryTest` | survives a restart, 30-day limit, 50 entries, damaged data, no message text; scams told in pieces; contacts' messages never joined |
| Everyday tasks | `EverydayTasksTest` (app) | the real app on a simulated phone: setup never claims success without the permission; one-tap check of a copied message; pressing without copying; turning the phone; wrong phone number; "no signs" is never "safe"; crafted intents |
| Message to warning | `IncomingMessageTest` (app) | the real listener with WhatsApp-style notifications: sender shown, neutral lock screen, large warning on opening, reminder without the permission, one warning per story, silence for everyday messages |
| Comfort | `ScreenComfortTest` (app) | 15 screens in 5 setups (normal, 200% text, small phone, dark, full height): targets of at least 56dp, every button named, no cut text, no words split across lines, text of at least 18sp |
| App manifest and text | `ManifestPolicyTest` (app) | no internet permission; no SMS, contacts, accessibility or other broad permissions; no drawing over other apps; backups disabled; no "totally protected" wording; no logging in app code |

Total: 87 engine tests plus 26 app tests.

### Simulated walk-through

Six invented Portuguese personas aged 69 to 83 (`.claude/agents/utilizadores-senior.md`) walked through the pictures. It found 1 blocking and 9 serious problems; the texts, order of buttons and settings screen were changed because of it. **It is a simulation by a language model.** It finds obvious problems but says nothing about how real people behave.

## Not tested yet

- **On a real phone**: everything above runs on Robolectric, a simulated Android. Real WhatsApp and email notifications, the large warning opening by itself, Android 15 OTP redaction, battery managers, the manufacturer's settings pages and TalkBack still need a real device.
- **With real older adults.**
- **A real crash** with the privacy-safe `toString` in place.

## Decision policy

- **HIGH and CRITICAL** require a combination of tactics, or one tactic that is close to unique to fraud: asking for a code or PIN, asking to install remote-access software, paying with gift cards or crypto, a link that imitates a bank. These produce an automatic notification.
- **CAUTION** covers single notable signs, such as a new-number claim or a suspicious link. Shown only when the user checks a message, never as an automatic notification. Wording recommends confirming, not accusing.
- **NO_WARNING** is shown as "Não encontrámos sinais de alerta. Isto não garante que a mensagem seja verdadeira."
- Urgency, money vocabulary, a bank's name, or a family greeting alone never produce a warning.
- A familiar sender name never lowers risk. A saved contact can lower a plain money request (no urgency, no other tactic) from CAUTION to NO_WARNING.

The policy rules are listed, with identifiers, in `core/src/main/kotlin/pt/guardiao/core/policy/RiskPolicy.kt`. Every assessment records the rules that decided it.

## Results

Positive means "an automatic alert would be shown" (HIGH or CRITICAL). **All data is synthetic.** These numbers say nothing about real-world performance.

### Tuning corpus (rules were adjusted using these)

| | Count |
|---|---|
| Scam cases | 136 |
| Benign controls | 91 |
| True positives | 130 |
| False negatives | 6 (S03-02, D-05, D-07, E-28, H-01, H-08EN, all shown as "Merece atenção") |
| False positives | 0 |

Precision 1.00, recall 0.96, false-positive rate 0.00. Ambiguous cases are excluded.

The 160 new cases come from the agents in `.claude/agents/`: 45 social engineering and 45 technical scams, 70 everyday messages. Before the rules were extended, the same engine alerted on 14 of the 87 new scams labelled as such and gave 8 false alarms on the 70 everyday messages. It now alerts on 86 and gives none.

These numbers are inflated: the rules were written and adjusted while looking at these cases. The test suite enforces them only as a guard against regressions.

### Holdout corpus (80 cases, written by a separate agent, texts not read by the rule writer)

| | Rules before | Rules now |
|---|---|---|
| Scams caught (of 40) | 9 | 19 |
| **Recall** | **0.23** | **0.48** |
| Everyday messages with an alert (of 40) | 1 | 0 |

Six more scams are shown as "Merece atenção" when the person checks the message, without an automatic alert.

**Interpretation**: the extended rules double the recall on unseen wording and add no false alarm, but the app still misses about half. Phrase rules catch the wording they were written for. A semantic model on the phone is the next real step.

Limits of this holdout: the same kind of language model wrote both corpora, so real scams may be harder or easier. The total was looked at a few times while the rules were being extended (never the texts), so it is slightly optimistic. The first 16-case holdout was retired to the tuning corpus (`s15_retired_holdout.json`).

Rule for the holdout: if a rule is changed because of a holdout case, that case moves to the tuning corpus and a new holdout case is written.

## Next steps for evaluation

1. Grow the corpus with paraphrases written by several people, not by the rule author. Target: at least 300 cases, balanced across scenarios, with at least as many benign as scam messages.
2. Collect real scam texts from public official alerts (PJ, CTT, CGD, AT pages), anonymised, with their source.
3. Measure an on-device model on the holdout before and after combining it with rules.
4. Run moderated usability sessions with older adults, measuring whether they understand the warning and choose a safe action.
