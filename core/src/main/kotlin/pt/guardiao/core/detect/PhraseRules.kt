package pt.guardiao.core.detect

import pt.guardiao.core.model.Confidence
import pt.guardiao.core.model.Evidence
import pt.guardiao.core.model.Finding
import pt.guardiao.core.model.FindingKind
import pt.guardiao.core.model.Provenance
import pt.guardiao.core.model.SignalType

/**
 * A phrase rule matches folded text (lower case, no accents). Patterns are
 * written in folded form: "telemovel", not "telemóvel".
 *
 * When [negatable] is true, a match preceded by a negation such as "nunca" or
 * "não" is ignored, so that "nunca partilhe este código" (a legitimate safety
 * notice) does not count as a request for a code.
 */
class PhraseRule(
    val id: String,
    val type: SignalType,
    val confidence: Confidence,
    patterns: List<String>,
    val negatable: Boolean = false,
) {
    val regexes: List<Regex> = patterns.map { Regex(it) }
}

class PhraseRuleDetector(private val rules: List<PhraseRule> = Lexicon.ALL) : FraudSignalDetector {

    override fun detect(input: AnalysisInput): List<Finding> {
        val folded = input.text.folded
        val findings = mutableListOf<Finding>()
        for (rule in rules) {
            val excerpts = mutableListOf<Evidence>()
            for (regex in rule.regexes) {
                for (match in regex.findAll(folded)) {
                    if (rule.negatable && isNegated(folded, match.range.first)) continue
                    if (isReported(folded, match.range.first)) continue
                    excerpts += Evidence(input.text.excerpt(match.range.first, match.range.last + 1))
                    if (excerpts.size >= MAX_EVIDENCE_PER_RULE) break
                }
                if (excerpts.size >= MAX_EVIDENCE_PER_RULE) break
            }
            if (excerpts.isNotEmpty()) {
                findings += Finding(
                    type = rule.type,
                    confidence = rule.confidence,
                    provenance = Provenance.RULE,
                    kind = FindingKind.OBSERVED,
                    ruleId = rule.id,
                    evidence = excerpts,
                )
            }
        }
        return findings
    }

    private fun isNegated(folded: String, matchStart: Int): Boolean {
        val windowStart = (matchStart - NEGATION_WINDOW).coerceAtLeast(0)
        val before = folded.substring(windowStart, matchStart)
        return NEGATION.containsMatchIn(before)
    }

    /**
     * "Há mensagens falsas a dizer que a conta foi bloqueada" describes a scam, it is not one.
     * Same sentence only, so a warning at the start does not excuse a request that follows.
     */
    private fun isReported(folded: String, matchStart: Int): Boolean {
        val before = folded.substring((matchStart - REPORT_WINDOW).coerceAtLeast(0), matchStart)
        return REPORTED.containsMatchIn(before.substring(before.indexOfLast { it in ".!?\n" } + 1))
    }

    private companion object {
        const val REPORT_WINDOW = 160
        val REPORTED = Regex("""\b(mensagens (falsas|fraudulentas)|se (te|lhe) ligarem|ha quem se faca passar|a quem lhe envia mensagens|fake messages)\b""")
        const val MAX_EVIDENCE_PER_RULE = 2
        const val NEGATION_WINDOW = 30
        val NEGATION = Regex("""\b(nunca|nao|jamais|nem|never|not|don't|do not|nobody|ninguem)\b""")
    }
}
