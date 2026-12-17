// Motor do simulador: tudo o que é número vive aqui, de forma determinística.
// Um cenário é um ficheiro JSON; o motor não conhece nenhum cenário em particular.
// O Claude nunca altera o estado diretamente: devolve ações que este motor valida e limita.

export function loadScenario(sc, base) {
  if (!sc.extends) return sc;
  if (!base || base.id !== sc.extends) throw new Error(`Cenário ${sc.id} precisa do cenário base ${sc.extends}`);
  const merged = { ...base, ...sc };
  for (const k of ["cast", "candidates", "economics", "ideas"]) merged[k] = sc[k] ?? base[k];
  delete merged.extends;
  return merged;
}

// PRNG com semente: a mesma sala tem os mesmos acontecimentos aleatórios.
function rng(st) {
  let t = (st.rng += 0x6d2b79f5);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
export function seedFrom(text) {
  let h = 2166136261;
  for (const c of String(text)) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return h >>> 0;
}

const kpiDef = (sc, id) => sc.kpis.find((k) => k.id === id);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const round = (v, d = 3) => Math.round(v * 10 ** d) / 10 ** d;

function setKpi(sc, st, id, value) {
  const d = kpiDef(sc, id);
  if (!d) return;
  st.kpis[id] = round(clamp(value, d.min, d.max));
}
function addKpi(sc, st, id, delta) {
  if (id in st.kpis) setKpi(sc, st, id, st.kpis[id] + delta);
}
function addPerson(st, id, mood = 0, trust = 0) {
  const p = st.people[id];
  if (!p || p.left) return;
  p.mood = clamp(Math.round(p.mood + mood), 0, 100);
  p.trust = clamp(Math.round(p.trust + trust), 0, 100);
}
function test(st, cond) {
  if (!cond) return true;
  const v = st.kpis[cond.kpi];
  return { "<": v < cond.value, "<=": v <= cond.value, ">": v > cond.value, ">=": v >= cond.value }[cond.op] ?? false;
}
// Efeitos declarados no cenário: {kpis:{id:delta}, people:{id:{mood,trust}}, team:{mood,trust}}
function applyEffects(sc, st, fx = {}) {
  for (const [id, d] of Object.entries(fx.kpis || {})) addKpi(sc, st, id, d);
  for (const [id, p] of Object.entries(fx.people || {})) addPerson(st, id, p.mood, p.trust);
  if (fx.team) for (const id of teamIds(st)) addPerson(st, id, fx.team.mood, fx.team.trust);
}
// Custo mensal recorrente (k€). Em run-rate (EBITDA anual) entra uma vez; em custo acumulado soma todos os meses.
function addMonthly(sc, st, deltaK) {
  st.monthlyK = round(st.monthlyK + deltaK, 2);
  if (sc.runRateCostKpi) addKpi(sc, st, sc.runRateCostKpi, (-deltaK * 12) / 1000);
}
const loaded = (sc, salaryK) => (salaryK * (sc.economics.employerCostFactor ?? 1.25)) / 12;

// O jogo começa no mês 1, por isso o primeiro momento pede-se aqui e não a tick().
export const momentNow = (sc, st) => (st.over ? null : sc.moments.find((m) => m.month === st.month) || null);
export const teamIds = (st) => Object.keys(st.people).filter((id) => st.people[id].team && !st.people[id].left);
export const person = (sc, id) => [...sc.cast, ...(sc.candidates || [])].find((p) => p.id === id);
export const dateOf = (sc, month) => {
  const m = sc.startMonth - 1 + month - 1;
  return { month: (m % 12) + 1, year: sc.startYear + Math.floor(m / 12) };
};

export function newGame(sc, seed = 1) {
  const st = {
    scenario: sc.id, month: 1, rng: seed >>> 0, kpis: {}, people: {}, monthlyK: 0, oneOffK: 0,
    initiatives: [], pending: [], reportsTo: sc.career?.startReportsTo ?? null,
    career: { level: 0 }, decisions: [], log: [], over: false, fired: null, done: [],
  };
  for (const k of sc.kpis) st.kpis[k.id] = k.start;
  for (const p of sc.cast) st.people[p.id] = { mood: p.mood, trust: p.trust, team: !!p.team, left: false, unlocked: [] };
  return st;
}

// Avança um mês. Devolve o que aconteceu, para a interface mostrar.
export function tick(sc, st) {
  if (st.over) return { feed: [], moment: null };
  const feed = [];
  const say = (from, text, kind = null) => { feed.push({ month: st.month + 1, from, text, kind }); };
  st.month++;

  for (const r of sc.dynamics || []) {
    if (!test(st, r.if)) continue;
    addKpi(sc, st, r.target, (r.const || 0) + (r.terms || []).reduce((s, [k, c]) => s + c * (st.kpis[k] ?? 0), 0));
  }
  if (sc.cumulativeCostKpi) addKpi(sc, st, sc.cumulativeCostKpi, st.monthlyK / 1000);

  for (const it of st.initiatives) {
    if (--it.monthsLeft > 0) continue;
    const def = sc.initiatives.find((i) => i.id === it.id);
    addMonthly(sc, st, -def.monthlyCostK + (def.runCostK || 0));
    applyEffects(sc, st, def.onDone);
    st.done.push(def.id);
    say(sc.labels?.system ?? "Sistema", `Concluído: ${def.label}.`, "ok");
  }
  st.initiatives = st.initiatives.filter((i) => i.monthsLeft > 0);

  for (const h of st.pending.filter((h) => h.arrives <= st.month)) {
    const c = person(sc, h.id);
    st.people[h.id] = { mood: 72, trust: 60, team: true, left: false, unlocked: [] };
    addMonthly(sc, st, loaded(sc, c.salaryK));
    say(c.name, `Primeiro dia como ${c.role}. Obrigado pela confiança.`);
  }
  st.pending = st.pending.filter((h) => h.arrives > st.month);

  for (const e of (sc.events || []).filter((e) => e.month === st.month && test(st, e.if))) {
    applyEffects(sc, st, e.effects);
    say(e.from, e.text, e.kind);
  }
  for (const e of sc.randomEvents || []) {
    if (st.month >= (e.minMonth || 1) && rng(st) < e.p) {
      applyEffects(sc, st, e.effects);
      say(e.from, e.text, e.kind);
    }
  }

  // Pessoas da equipa muito insatisfeitas podem sair (o sorteio também usa a semente).
  for (const id of teamIds(st)) {
    const p = st.people[id];
    if (p.mood < (sc.economics.quitBelowMood ?? 30) && rng(st) < 0.5) {
      p.left = true;
      const def = person(sc, id);
      addMonthly(sc, st, -loaded(sc, def.salaryK || 0));
      for (const o of teamIds(st)) addPerson(st, o, -6, 0);
      say(def.name, `Decidi sair da empresa. Entrego a carta hoje.`, "bad");
    }
  }

  const c = sc.career;
  if (c) {
    const fire = c.fireIf.find((f) => test(st, f));
    if (fire) {
      st.fired = fire.reason; st.over = true;
      say(c.firedBy ?? "CEO", fire.reason, "bad");
    } else {
      const next = c.promote[st.career.level];
      if (next && st.month >= next.minMonth && test(st, next.if)) {
        st.career.level++;
        say(c.firedBy ?? "CEO", `Parabéns. Passas a ${c.ladder[st.career.level].title}.`, "ok");
      }
    }
  }
  if (st.month >= sc.months) st.over = true;
  return { feed, moment: momentNow(sc, st) };
}

// Aplica o resultado de um memorando (vindo do Claude) com limites do cenário.
// Devolve o que foi aplicado e o que foi recusado, para mostrar ao jogador.
export function applyDecision(sc, st, memo, result, momentMonth = null) {
  const applied = [], rejected = [];
  const econ = sc.economics;
  for (const a of result.actions || []) {
    if (a.type === "initiative") {
      const def = sc.initiatives.find((i) => i.id === a.ref);
      if (!def) { rejected.push(`Iniciativa desconhecida: ${a.ref}`); continue; }
      if (st.initiatives.some((i) => i.id === def.id) || (st.done.includes(def.id) && !def.repeatable)) {
        rejected.push(`${def.label}: já em curso ou concluída`); continue;
      }
      st.initiatives.push({ id: def.id, monthsLeft: def.months });
      addMonthly(sc, st, def.monthlyCostK);
      applyEffects(sc, st, def.onStart);
      applied.push(`Iniciativa: ${def.label} (${def.months} meses, ${def.monthlyCostK} k€/mês)`);
    } else if (a.type === "hire") {
      const c = (sc.candidates || []).find((x) => x.id === a.ref);
      if (!c || st.people[c.id] || st.pending.some((h) => h.id === c.id)) { rejected.push(`Contratação inválida: ${a.ref}`); continue; }
      const lead = econ.hireLeadMonths;
      st.pending.push({ id: c.id, arrives: st.month + lead[0] + Math.floor(rng(st) * (lead[1] - lead[0] + 1)) });
      st.oneOffK += (c.salaryK * (econ.recruiterFeePct ?? 0)) ;
      applied.push(`Contratação: ${c.name}, ${c.role} (${c.salaryK} k€/ano), chega dentro de ${lead[0]} a ${lead[1]} meses`);
    } else if (a.type === "fire") {
      const p = st.people[a.ref], def = person(sc, a.ref);
      if (!p || p.left || !p.team) { rejected.push(`Só podes despedir pessoas da tua equipa: ${a.ref}`); continue; }
      p.left = true;
      addMonthly(sc, st, -loaded(sc, def.salaryK || 0));
      st.oneOffK += ((def.salaryK || 0) / 12) * econ.fireCostMonths;
      for (const o of teamIds(st)) addPerson(st, o, -10, -5);
      applied.push(`Saída de ${def.name} (custo de rescisão ${econ.fireCostMonths} meses de salário)`);
    } else if (a.type === "promote") {
      const p = st.people[a.ref], def = person(sc, a.ref);
      if (!p || p.left || !p.team) { rejected.push(`Promoção inválida: ${a.ref}`); continue; }
      addPerson(st, a.ref, 15, 10);
      addMonthly(sc, st, loaded(sc, (def.salaryK || 0) * 0.12));
      applied.push(`Promoção de ${def.name} (+12% salário)`);
    } else if (a.type === "reportingLine") {
      const rl = sc.career?.reportingLines?.[a.ref];
      if (!rl || st.reportsTo === a.ref) { rejected.push(`Linha de reporte inválida: ${a.ref}`); continue; }
      st.reportsTo = a.ref;
      applyEffects(sc, st, rl.effects);
      applied.push(`Passas a reportar ${rl.label}`);
    } else if (a.type === "adjust") {
      const d = kpiDef(sc, a.kpi);
      if (!d || !d.maxStep || typeof a.delta !== "number") { rejected.push(`Ajuste inválido: ${a.kpi}`); continue; }
      const delta = clamp(a.delta, -d.maxStep, d.maxStep);
      addKpi(sc, st, d.id, delta);
      applied.push(`${d.label}: ${delta > 0 ? "+" : ""}${round(delta, 2)}`);
    } else if (a.type === "set") {
      const d = kpiDef(sc, a.kpi);
      if (!d || !d.settable || typeof a.delta !== "number") { rejected.push(`Valor não pode ser fixado: ${a.kpi}`); continue; }
      setKpi(sc, st, d.id, a.delta);
      applied.push(`${d.label}: fixado em ${st.kpis[d.id]}`);
    }
  }

  // Comunicação: o mesmo conteúdo, mal comunicado, custa confiança.
  const c = result.communication || {};
  const avg = ([c.clarity, c.reasoning, c.consultation].map((x) => clamp(Number(x) || 3, 1, 5)).reduce((a, b) => a + b) / 3);
  for (const id of memo.to || []) addPerson(st, id, 0, (avg - 3) * 3);
  if (sc.trustKpi) addKpi(sc, st, sc.trustKpi, (avg - 3) * 2);
  for (const r of result.reactions || []) addPerson(st, r.personId, clamp(r.moodDelta || 0, -10, 10), clamp(r.trustDelta || 0, -10, 10));

  st.decisions.push({ month: st.month, moment: momentMonth, to: memo.to, text: memo.text, summary: result.summary, applied, rejected, communication: c });
  return { applied, rejected, avg: round(avg, 1) };
}

// Sem decisão dentro do tempo: a empresa decide por ti.
export function applyDefault(sc, st, moment) {
  st.decisions.push({ month: st.month, moment: moment.month, to: [], text: "", summary: moment.default?.text ?? "Sem decisão.", applied: [], rejected: [], communication: null });
  applyEffects(sc, st, moment.default?.effects);
  return moment.default?.text ?? "";
}

// Conversa: o Claude pode revelar um facto escondido e mexer pouco no humor e na confiança.
export function applyChat(sc, st, id, res) {
  const p = st.people[id], def = person(sc, id);
  if (!p || p.left) return null;
  addPerson(st, id, clamp(res.moodDelta || 0, -3, 3), clamp(res.trustDelta || 0, -3, 3));
  const i = res.reveal;
  if (Number.isInteger(i) && i >= 0 && i < (def.hidden || []).length && !p.unlocked.includes(i)) {
    p.unlocked.push(i);
    return def.hidden[i];
  }
  return null;
}

export function teamMood(st) {
  const ids = teamIds(st);
  const departed = Object.values(st.people).filter((p) => p.team && p.left).length;
  const avg = ids.length ? ids.reduce((s, id) => s + st.people[id].mood, 0) / ids.length : 0;
  return clamp(Math.round(avg - departed * 10), 0, 100);
}

export function score(sc, st) {
  const special = {
    teamMood: () => teamMood(st),
    career: () => (st.fired ? 0 : (st.career.level / Math.max(1, sc.career.ladder.length - 1)) * 60 + (st.kpis[sc.trustKpi] ?? 50) * 0.4),
    netValue: () => clamp((((st.kpis.realizedValue ?? 0) * 2 - (st.kpis.costToDate ?? 0)) / 3) * 100, 0, 100),
    promiseGap: () => {
      const p = st.kpis.promisedValue ?? 0, r = st.kpis.realizedValue ?? 0;
      return p <= 0 ? 0 : clamp(100 - (Math.abs(p - r) / p) * 100, 0, 100);
    },
  };
  const dims = sc.score.map((d) => {
    const vals = d.terms.map((t) => (t.special ? special[t.special]() : clamp(((st.kpis[t.kpi] - t.from) / (t.to - t.from)) * 100, 0, 100)));
    return { id: d.id, label: d.label, weight: d.weight, value: Math.round(vals.reduce((a, b) => a + b, 0) / vals.length) };
  });
  const total = Math.round(dims.reduce((s, d) => s + d.value * d.weight, 0));
  return { dims, total };
}

// Resumo compacto do estado para o Claude (servidor).
export function brief(sc, st) {
  const { month, year } = dateOf(sc, st.month);
  const k = sc.kpis.filter((d) => !d.hidden).map((d) => `${d.label}: ${st.kpis[d.id]} ${d.unit}`).join("; ");
  const ppl = Object.entries(st.people).map(([id, p]) => `${id} ${p.left ? "(saiu)" : `humor ${p.mood} confiança ${p.trust}`}`).join("; ");
  const running = st.initiatives.map((i) => `${i.id} (faltam ${i.monthsLeft} meses)`).join(", ") || "nenhuma";
  const last = st.decisions.slice(-3).map((d) => `mês ${d.month}: ${d.summary}`).join(" | ") || "nenhuma";
  return `Data: ${month}/${year} (mês ${st.month} de ${sc.months}). Cargo do jogador: ${sc.career?.ladder[st.career.level].title ?? ""}, reporta a ${st.reportsTo ?? "-"}.
Indicadores: ${k}. Moral da equipa: ${teamMood(st)}.
Pessoas: ${ppl}.
Iniciativas em curso: ${running}. Concluídas: ${st.done.join(", ") || "nenhuma"}. Contratações a caminho: ${st.pending.map((h) => h.id).join(", ") || "nenhuma"}.
Últimas decisões: ${last}.`;
}
