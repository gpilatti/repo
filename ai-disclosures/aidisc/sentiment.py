"""Per-sentence sentiment: how the sentence positions Data/AI for the company.

Not general financial tone. positive = investment, hiring, launches, partnerships, adoption,
efficiency, AI revenue; negative = risk, threat, disruption, competition, regulation,
security/privacy, cost/failure; neutral = incidental use ("market data") or boilerplate.
"""
from __future__ import annotations

import logging
import os
import re
from typing import Literal

from pydantic import BaseModel

log = logging.getLogger(__name__)

MODEL = os.environ.get("AIDISC_MODEL", "claude-opus-5-5")
BATCH = 30
# server-side refusal fallback exists for these; Haiku has none
_FALLBACK_MODELS = {"claude-opus-5-5", "claude-opus-5", "claude-sonnet-5-5", "claude-fable-5-1", "claude-fable-5-2"}

Label = Literal["positive", "neutral", "negative"]

SYSTEM = """You label sentences from listed companies' disclosures (annual reports, earnings releases,
call transcripts, shareholder documents, regulatory announcements). Each sentence mentions a
Data/AI term. Label how the sentence positions Data/AI FOR THE COMPANY, not the general financial tone.

positive: the company invests in, hires for, launches, partners on, adopts, or earns revenue from
  Data/AI; Data/AI improves its efficiency, products or growth.
negative: Data/AI appears as a risk, threat, disruption, competitive pressure, regulatory burden,
  security or privacy exposure, cost, or failure for the company.
neutral: the term is incidental ("market data", "data as of 31 December", "see the data below"),
  generic boilerplate, a definition, or balanced with no clear direction.

Risk-factor boilerplate that names AI as a risk is negative. Forward-looking safe-harbour text is neutral.
Sentences may be in any language. Return one label per id, for every id given."""


class _Item(BaseModel):
    id: int
    sentiment: Label


class _Batch(BaseModel):
    labels: list[_Item]


# ------------------------------------------------------------------ offline rules (testing only)
_POS = re.compile(r"invest|launch|partner|adopt|deploy|hir(e|ing)|growth|improv|efficien|productiv|innovat|"
                  r"opportunit|revenue|expand|leverag|enhanc|accelerat|benefit|strong|record|new (product|platform)|"
                  r"投资|推出|合作|提升|赋能|創新|導入|活用|강화|도입|확대", re.I)
_NEG = re.compile(r"risk|threat|disrupt|compet|regulat|breach|cyber|attack|privacy|fraud|loss|fail|litigation|"
                  r"uncertain|adverse|harm|liabilit|could (negatively|adversely)|penalt|costly|decline|"
                  r"风险|威胁|監管|リスク|脅威|위험|규제", re.I)


def rules_label(sentence: str) -> Label:
    p, n = len(_POS.findall(sentence)), len(_NEG.findall(sentence))
    return "positive" if p > n else "negative" if n > p else "neutral"


# ------------------------------------------------------------------ Claude
class Classifier:
    def __init__(self, model: str = MODEL, use_api: bool | None = None):
        self.model = model
        self.client = None
        if use_api is not False:
            try:
                import anthropic
                self.client = anthropic.Anthropic()
                self.client.models.retrieve(model)   # fails fast without credentials
            except Exception as e:
                if use_api:
                    raise
                log.warning("Claude unavailable (%s); using the offline keyword rules, which are weak", e)
                self.client = None
        self.source = model if self.client else "rules"

    def label(self, sentences: list[str]) -> list[tuple[Label, str]]:
        """(label, label_source) per sentence, same order."""
        out: list[tuple[Label, str]] = []
        for i in range(0, len(sentences), BATCH):
            chunk = sentences[i:i + BATCH]
            out.extend(self._claude(chunk) if self.client else [(rules_label(s), "rules") for s in chunk])
        return out

    def _claude(self, chunk: list[str]) -> list[tuple[Label, str]]:
        import anthropic
        body = "\n".join(f"<s id=\"{j}\">{s}</s>" for j, s in enumerate(chunk))
        kw = dict(model=self.model, max_tokens=4096, output_config={"effort": "low"},
                  system=[{"type": "text", "text": SYSTEM, "cache_control": {"type": "ephemeral"}}],
                  messages=[{"role": "user", "content": body}], output_format=_Batch)
        if self.model in _FALLBACK_MODELS:
            kw.update(betas=["server-side-fallback-2026-07-01"], fallbacks="default")
        try:
            r = self.client.beta.messages.parse(**kw)
        except anthropic.BadRequestError as e:
            log.warning("batch rejected (%s); rules used for %d sentences", e, len(chunk))
            return [(rules_label(s), "rules") for s in chunk]
        if r.stop_reason == "refusal" or r.parsed_output is None:
            log.warning("refusal/unparsed batch (%s); rules used for %d sentences", r.stop_reason, len(chunk))
            return [(rules_label(s), "rules") for s in chunk]
        got = {it.id: it.sentiment for it in r.parsed_output.labels}
        served = r.model or self.model
        return [(got[j], served) if j in got else (rules_label(s), "rules") for j, s in enumerate(chunk)]
