import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { loadScenario, newGame, tick, momentNow, applyDecision, applyChat, applyDefault, score, brief, seedFrom } from "../public/engine.js";

const read = (f) => JSON.parse(readFileSync(new URL(`../public/scenarios/${f}`, import.meta.url)));
const prumo = read("prumo.json");
const ai = loadScenario(read("ai-business-case.json"), prumo);
const zero = loadScenario(read("semana-zero.json"), prumo);

function playThrough(sc, seed, decide = () => null) {
  const st = newGame(sc, seed);
  let moment = momentNow(sc, st);
  while (!st.over) {
    if (moment) {
      const r = decide(moment, st);
      r ? applyDecision(sc, st, { to: ["rv"], text: "x" }, r, moment.month) : applyDefault(sc, st, moment);
    }
    moment = tick(sc, st).moment;
  }
  return st;
}

test("scenarios reference only things that exist", () => {
  for (const sc of [prumo, ai, zero]) {
    const kpis = new Set(sc.kpis.map((k) => k.id));
    const ppl = new Set(sc.cast.map((p) => p.id));
    const fx = [...sc.initiatives.flatMap((i) => [i.onDone, i.onStart]), ...sc.events.map((e) => e.effects), ...sc.moments.map((m) => m.default?.effects)].filter(Boolean);
    for (const f of fx) {
      for (const k of Object.keys(f.kpis || {})) assert.ok(kpis.has(k), `${sc.id}: kpi ${k}`);
      for (const p of Object.keys(f.people || {})) assert.ok(ppl.has(p), `${sc.id}: pessoa ${p}`);
    }
    for (const d of sc.dynamics) assert.ok(kpis.has(d.target), `${sc.id}: dynamics ${d.target}`);
    assert.equal(sc.score.reduce((s, d) => s + d.weight, 0).toFixed(2), "1.00");
  }
});

test("no em or en dashes in scenario text", () => {
  for (const f of readdirSync(new URL("../public/scenarios/", import.meta.url))) {
    assert.ok(!/[\u2013\u2014]/.test(readFileSync(new URL(`../public/scenarios/${f}`, import.meta.url), "utf8")), f);
  }
});

test("same seed gives the same game", () => {
  const a = playThrough(prumo, seedFrom("SALA1")), b = playThrough(prumo, seedFrom("SALA1"));
  assert.deepEqual(a.kpis, b.kpis);
  assert.equal(score(prumo, a).total, score(prumo, b).total);
});

test("doing nothing is punished", () => {
  const st = playThrough(prumo, 7);
  const s = score(prumo, st);
  assert.ok(st.over);
  assert.ok(st.kpis.regulatory < 60 || st.fired, "regulador deve apertar a quem não decide");
  assert.ok(s.total < 50, `total ${s.total}`);
});

test("a sensible player beats a passive one", () => {
  const plan = {
    1: [{ type: "initiative", ref: "growth_dashboard" }, { type: "initiative", ref: "model_validation" }],
    4: [{ type: "initiative", ref: "drift_monitoring" }, { type: "hire", ref: "c_mle" }, { type: "initiative", ref: "team_development" }],
    8: [{ type: "hire", ref: "c_de1" }, { type: "initiative", ref: "warehouse_bigquery" }, { type: "initiative", ref: "governance_policy" }],
    11: [{ type: "initiative", ref: "ai_act_conformity" }, { type: "initiative", ref: "human_review" }],
    16: [{ type: "initiative", ref: "genai_collections_governed" }],
    21: [{ type: "initiative", ref: "due_diligence_pack" }],
  };
  const comm = { clarity: 4, reasoning: 4, consultation: 4 };
  const good = playThrough(prumo, 7, (m) => ({ actions: plan[m.month], communication: comm, summary: "plano" }));
  const lazy = playThrough(prumo, 7);
  assert.ok(score(prumo, good).total > score(prumo, lazy).total + 10, `${score(prumo, good).total} vs ${score(prumo, lazy).total}`);
  assert.ok(good.people.c_mle && good.people.c_de1, "contratações chegaram");
});

test("Claude cannot push numbers past the limits", () => {
  const st = newGame(prumo, 1);
  const before = st.kpis.revenue;
  const r = applyDecision(prumo, st, { to: [], text: "x" }, {
    actions: [{ type: "adjust", kpi: "revenue", delta: 500 }, { type: "set", kpi: "revenue", delta: 999 }, { type: "fire", ref: "rv" }, { type: "initiative", ref: "nao_existe" }],
    communication: { clarity: 9, reasoning: 9, consultation: 9 },
    reactions: [{ personId: "hb", moodDelta: -99, trustDelta: 99 }],
  });
  assert.equal(st.kpis.revenue, before + 1);
  assert.equal(r.rejected.length, 3);
  assert.equal(st.people.hb.trust, 48 + 10);
  assert.equal(r.avg, 5);
});

test("hiring costs money and arrives later; firing costs severance", () => {
  const st = newGame(prumo, 3);
  const e0 = st.kpis.ebitda;
  applyDecision(prumo, st, { to: [], text: "x" }, { actions: [{ type: "hire", ref: "c_de2" }, { type: "fire", ref: "bn" }] });
  assert.ok(!st.people.c_de2 && st.pending.length === 1);
  assert.ok(st.oneOffK > 0);
  for (let i = 0; i < 4; i++) tick(prumo, st);
  assert.ok(st.people.c_de2, "chegou");
  assert.ok(st.people.bn.left);
  assert.ok(st.kpis.ebitda < e0 + 1);
});

test("chat reveals at most a real hidden fact", () => {
  const st = newGame(prumo, 1);
  assert.equal(applyChat(prumo, st, "sm", { reveal: 0 }), prumo.cast.find((p) => p.id === "sm").hidden[0]);
  assert.equal(applyChat(prumo, st, "sm", { reveal: 0 }), null);
  assert.equal(applyChat(prumo, st, "sm", { reveal: 9 }), null);
});

test("AI slice: value only appears with production and adoption", () => {
  const passive = playThrough(ai, 5);
  assert.equal(passive.kpis.realizedValue, 0);
  const plan = {
    1: [{ type: "set", kpi: "promisedValue", delta: 1.5 }, { type: "initiative", ref: "baseline_measurement" }, { type: "initiative", ref: "data_assessment" }, { type: "initiative", ref: "ai_act_assessment" }],
    4: [{ type: "initiative", ref: "data_remediation" }, { type: "initiative", ref: "buy_vendor" }, { type: "initiative", ref: "dpia" }],
    8: [{ type: "initiative", ref: "pilot_ab" }, { type: "initiative", ref: "golive" }, { type: "initiative", ref: "mlops_monitoring" }],
    11: [{ type: "initiative", ref: "change_management" }, { type: "initiative", ref: "process_redesign" }, { type: "initiative", ref: "benefit_tracking" }],
    16: [],
  };
  const good = playThrough(ai, 5, (m) => ({ actions: plan[m.month], communication: { clarity: 4, reasoning: 4, consultation: 4 }, summary: "plano" }));
  assert.ok(good.kpis.realizedValue > 0.3, `realizado ${good.kpis.realizedValue}`);
  assert.ok(score(ai, good).total > score(ai, passive).total + 15, `${score(ai, good).total} vs ${score(ai, passive).total}`);
  assert.match(brief(ai, good), /Valor realizado/);
  assert.doesNotMatch(brief(ai, good), /Em produção/);
});

test("week zero is a short practice that ends without firing anyone", () => {
  const st = playThrough(zero, 1);
  assert.equal(st.month, 3);
  assert.equal(st.fired, null);
  assert.ok(zero.practice && zero.tour.length > 0);
  assert.deepEqual(zero.moments.map((m) => m.month), [1]);
});
