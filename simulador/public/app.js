import { T } from "./strings.js";
import { loadScenario, newGame, tick, momentNow, applyDecision, applyDefault, applyChat, score, person, teamIds, teamMood, dateOf, seedFrom } from "./engine.js";

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const SCENARIOS = ["prumo", "ai-business-case"];
const PRACTICE = "semana-zero"; // treino: fora da lista, não guarda nem vai para o placar
const SAVE = "simulador-jogo";

let sc, st, cfg, current, timer = null, running = false, speed = 1, acc = 0;
let moment = null, cdLeft = 0, cdTimer = null, talkedTo = new Set();
let held = false; // pausa imposta pelo facilitador
const chats = {}; // histórico por pessoa (só no browser)

// ---------- arranque ----------
document.querySelectorAll("[data-t]").forEach((e) => (e.textContent = T[e.dataset.t]));
document.querySelectorAll("[data-tp]").forEach((e) => (e.placeholder = T[e.dataset.tp]));
document.querySelectorAll("[data-ta]").forEach((e) => e.setAttribute("aria-label", T[e.dataset.ta]));

async function fetchScenario(id) {
  const sc = await (await fetch(`scenarios/${id}.json`)).json();
  return sc.extends ? loadScenario(sc, await (await fetch(`scenarios/${sc.extends}.json`)).json()) : sc;
}
const catalog = {};
for (const id of [...SCENARIOS, PRACTICE]) catalog[id] = await fetchScenario(id);
$("#sScenario").innerHTML = SCENARIOS.map((id) => `<option value="${id}">${esc(catalog[id].title)}</option>`).join("");
const showIntro = () => ($("#sIntro").textContent = catalog[$("#sScenario").value].intro);
$("#sScenario").onchange = showIntro; showIntro();
const params = new URLSearchParams(location.search);
$("#sRoom").value = params.get("sala") || "";
$("#sTeam").value = params.get("equipa") || "";
const saved = JSON.parse(localStorage.getItem(SAVE) || "null");
if (saved && !saved.st.over) $("#sResume").hidden = false;
$("#start").showModal();
$("#start").addEventListener("cancel", (e) => e.preventDefault());

let practice = false;
$("#sPractice").onclick = () => { practice = true; $("#startForm").requestSubmit(); };
$("#startForm").onsubmit = (e) => {
  const team = $("#sTeam").value.trim();
  if (!team) { e.preventDefault(); practice = false; $("#sErr").textContent = T.needTeam; return; }
  cfg = { team, scenario: practice ? PRACTICE : $("#sScenario").value, mode: document.querySelector("[name=mode]:checked").value, room: $("#sRoom").value.toUpperCase().replace(/[^A-Z0-9-]/g, ""), key: $("#sKey").value };
  if (cfg.mode === "class" && cfg.room.length < 3 && !practice) { e.preventDefault(); $("#sErr").textContent = T.needRoom; return; }
  sc = catalog[cfg.scenario];
  st = newGame(sc, seedFrom(cfg.room || team)); // mesma sala, mesmos acontecimentos
  begin();
};
$("#sResume").onclick = () => {
  ({ cfg, st } = saved);
  cfg.key = $("#sKey").value || cfg.key;
  sc = catalog[cfg.scenario];
  $("#start").close();
  begin(true);
};

function begin(resumed = false) {
  $("#company").textContent = sc.company.split(",")[0];
  $("#scenarioTitle").textContent = sc.title;
  $("#ideas").innerHTML = sc.ideas.map(([l], i) => `<button type="button" data-i="${i}">${esc(l)}</button>`).join("");
  current = sc.cast[0].id;
  $("#feed").innerHTML = "";
  if (!resumed) addFeed({ month: 1, from: sc.labels?.system ?? "Sistema", text: sc.intro });
  renderAll();
  setRunning(false);
  selectPerson(current);
  const m = momentNow(sc, st);
  const openFirst = () => m && !st.decisions.some((d) => d.moment === m.month) && openMoment(m);
  if (sc.tour && !resumed) tour(0, openFirst); else setTimeout(openFirst, 600);
  publish();
  watchRoom();
}

// Em modo aula, segue o estado da sala definido na consola do facilitador.
function watchRoom() {
  if (cfg.mode !== "class" || !cfg.room || sc.practice) return;
  let seen = null;
  const check = async () => {
    try {
      const c = await (await fetch(`api/room?sala=${encodeURIComponent(cfg.room)}&ctl=1`)).json();
      if (!c?.state || c.at === seen) return;
      const first = seen === null;
      seen = c.at;
      if (c.now - c.at > 3 * 3600 * 1000) return; // ordem antiga de outra aula
      if (first && c.state === "end") return; // quem entra depois do fim não é terminado à força
      control(c.state);
    } catch { /* sem ligação: o jogo continua */ }
  };
  check(); setInterval(check, 10000);
}
function control(state) {
  if (state === "end") {
    held = false; $("#held").hidden = true;
    if (st.over) return;
    closeMoment(); st.over = true; renderAll();
    return finish();
  }
  if (state === "run" && !held) return;
  held = state === "pause";
  $("#held").hidden = !held;
  setRunning(false);
  if (held) { clearInterval(cdTimer); if (moment) showCd(); toast(T.heldOn); }
  else { toast(T.heldOff); if (moment && cfg.mode === "class") runCd(); }
}

// Visita guiada do treino: destaca uma zona de cada vez; no fim abre o primeiro momento.
function tour(i, done) {
  document.querySelector(".coach-on")?.classList.remove("coach-on");
  const step = sc.tour[i];
  if (!step) { $("#coach").hidden = true; return done(); }
  $(step.target).classList.add("coach-on");
  $("#coachStep").textContent = T.tourStep(i + 1, sc.tour.length);
  $("#coachText").textContent = step.text;
  $("#coachNext").textContent = i + 1 < sc.tour.length ? T.tourNext : T.tourDone;
  $("#coachNext").onclick = () => tour(i + 1, done);
  $("#coachSkip").onclick = () => tour(sc.tour.length, done);
  $("#coach").hidden = false;
  $("#coachNext").focus();
}

// Em modo aula, envia a pontuação para o placar da sala. Falhas não interrompem o jogo.
function publish() {
  if (cfg.mode !== "class" || !cfg.room || sc.practice) return;
  const s = score(sc, st);
  fetch("api/room", {
    method: "POST", headers: { "content-type": "application/json", "x-game-key": cfg.key },
    body: JSON.stringify({
      room: cfg.room, team: cfg.team, scenario: sc.title, title: sc.career.ladder[st.career.level].title, month: st.month, months: sc.months, total: s.total, fired: st.fired || "", over: st.over,
      detail: { dims: s.dims.map(({ label, value }) => ({ label, value })), fired: st.fired || "", decisions: st.decisions.map(decisionDetail) },
    }),
  }).catch(() => {});
}

// Para a consola: resumo do Claude e nota de comunicação, nunca o texto do memorando.
function decisionDetail(d) {
  const c = d.communication;
  const comm = c ? Math.round(((+c.clarity || 3) + (+c.reasoning || 3) + (+c.consultation || 3)) / 3 * 10) / 10 : null;
  return { month: d.month, moment: d.moment, title: sc.moments.find((m) => m.month === d.moment)?.title ?? "", summary: d.summary || "", comm };
}

// ---------- render ----------
const initials = (n) => n.split(" ").map((w) => w[0]).join("").slice(0, 2);
const lvl = (v) => (v < 45 ? "low" : v < 60 ? "mid" : "");
const dateText = (m) => { const d = dateOf(sc, m); return `${T.months[d.month - 1]} ${d.year}`; };
const fmt = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
const num = (v, d) => Number(v).toLocaleString("pt-PT", { minimumFractionDigits: d, maximumFractionDigits: d });

function renderAll() { renderHeader(); renderTiles(); renderKpis(); renderPeople(); renderTo(); }

function renderHeader() {
  const job = sc.career.ladder[st.career.level];
  const rl = sc.career.reportingLines?.[st.reportsTo]?.label ?? "";
  $("#title").textContent = job.title;
  $("#salary").textContent = T.career(job.title, job.salaryK, rl);
  $("#dateLabel").textContent = dateText(st.month);
  $("#monthLabel").textContent = T.monthOf(st.month, sc.months);
  const next = sc.moments.find((m) => m.month > st.month || (m.month === st.month && !st.decisions.some((d) => d.moment === m.month)));
  $("#nextLabel").textContent = next ? `${dateText(next.month)}: ${next.title}` : T.noMoreMoments;
  if (!moment) $("#countdown").textContent = cfg.mode === "class" ? fmt(sc.decisionSeconds) : T.noLimit;
}

function renderTiles() {
  const moments = new Set(sc.moments.map((m) => m.month));
  $("#tiles").style.gridTemplateColumns = `repeat(${sc.months},${sc.months < 12 ? "34px" : "1fr"})`; // jogos curtos: azulejos juntos
  $("#tiles").innerHTML = Array.from({ length: sc.months }, (_, i) => {
    const m = i + 1, mo = moments.has(m);
    const cls = ["tile", m < st.month && "past", m === st.month && "now", mo && "moment", m > 1 && dateOf(sc, m).month === 1 && "year"].filter(Boolean).join(" ");
    return `<div class="${cls}" title="${esc(dateText(m))}">${mo ? "" : m}</div>`;
  }).join("");
}

let lastKpis = null;
function renderKpis() {
  const items = sc.kpis.filter((k) => !k.hidden).map((k) => {
    const v = st.kpis[k.id], prev = lastKpis?.[k.id] ?? k.start, d = v - prev;
    const good = k.lowerIsBetter ? d < 0 : d > 0;
    const delta = Math.abs(d) < 10 ** -(k.decimals ?? 0) / 2 ? "" : `<span class="d ${good ? "up" : "down"}">${d > 0 ? "+" : ""}${num(d, k.decimals ?? 0)}</span>`;
    return `<div class="kpi"><dt>${esc(k.label)}</dt><dd class="num">${num(v, k.decimals ?? 0)} ${esc(k.unit)}${delta}</dd></div>`;
  });
  items.push(`<div class="kpi"><dt>${T.teamMood}</dt><dd class="num">${teamMood(st)} /100</dd></div>`);
  $("#kpis").style.gridTemplateColumns = `repeat(${Math.min(items.length, 8)},1fr)`;
  $("#kpis").innerHTML = items.join("");
}

function peopleList() {
  const hired = Object.keys(st.people).filter((id) => !sc.cast.some((c) => c.id === id));
  return [...sc.cast.map((c) => c.id), ...hired];
}
function renderPeople() {
  const card = (id) => {
    const p = person(sc, id), s = st.people[id];
    return `<button class="person ${s.left ? "left" : ""}" data-id="${id}" aria-current="${id === current}"><div class="av ${s.team ? "team" : ""}">${initials(p.name)}</div><div><div class="p-name">${esc(p.name)}</div><div class="p-role">${esc(s.left ? T.left : p.role)}</div>${s.left ? "" : `<div class="meters"><span>${T.mood}</span><span class="bar ${lvl(s.mood)}"><i style="width:${s.mood}%"></i></span><span>${T.trust}</span><span class="bar ${lvl(s.trust)}"><i style="width:${s.trust}%"></i></span></div>`}</div></button>`;
  };
  const ids = peopleList();
  $("#people").innerHTML = `<div class="group">${T.leadership}</div>${ids.filter((id) => !st.people[id].team).map(card).join("")}<div class="group">${T.myTeam}</div>${ids.filter((id) => st.people[id].team).map(card).join("")}`;
}
function renderTo() {
  const checked = new Set([...document.querySelectorAll("#toList input:checked")].map((i) => i.value));
  $("#toList").innerHTML = peopleList().filter((id) => !st.people[id].left).map((id) => `<label><input type="checkbox" value="${id}" ${checked.has(id) ? "checked" : ""}>${esc(person(sc, id).name.split(" ")[0])}</label>`).join("");
}

function addFeed(f) {
  const li = document.createElement("li");
  li.className = "new" + (f.from === "Sistema" ? " sys" : "");
  const tag = f.kind ? `<span class="pill tag ${f.kind}">${f.kind === "bad" ? "risco" : f.kind === "warn" ? "atenção" : "positivo"}</span>` : "";
  const d = dateOf(sc, f.month);
  li.innerHTML = `<time class="num">${T.months[d.month - 1].slice(0, 3)} ${d.year}</time><div><span class="who">${esc(f.from)}</span>${tag}<p>${esc(f.text)}</p></div>`;
  $("#feed").prepend(li);
}
function toast(t) { const e = $("#toast"); e.textContent = t; e.classList.add("on"); clearTimeout(toast.h); toast.h = setTimeout(() => e.classList.remove("on"), 4500); }
const save = () => sc.practice || localStorage.setItem(SAVE, JSON.stringify({ cfg: { ...cfg, key: "" }, st }));

// ---------- tempo ----------
function setRunning(r) {
  running = r && !st.over && !moment && !held;
  const b = $("#playBtn");
  b.disabled = held;
  b.innerHTML = `<svg class="i"><use href="#i-${running ? "pause" : "play"}"/></svg><span>${running ? T.pause : T.play}</span>`;
  b.setAttribute("aria-label", running ? T.pause : T.play);
  $("#feedState").textContent = running ? T.running : T.paused;
  clearInterval(timer);
  if (running) timer = setInterval(step, 250);
}
function step() {
  acc += 0.25 * speed;
  if (acc < sc.secondsPerMonth) return;
  acc = 0;
  lastKpis = { ...st.kpis };
  const res = tick(sc, st);
  res.feed.forEach(addFeed);
  renderAll(); save();
  if (st.over) return finish();
  publish();
  if (res.moment) openMoment(res.moment);
}
$("#playBtn").onclick = () => setRunning(!running);
document.querySelectorAll(".speed button").forEach((b) => (b.onclick = () => {
  speed = +b.dataset.s;
  document.querySelectorAll(".speed button").forEach((x) => x.setAttribute("aria-pressed", x === b));
}));

// ---------- momentos ----------
function openMoment(m) {
  moment = m; talkedTo = new Set(); setRunning(false);
  $("#mTitle").textContent = m.title;
  $("#mWhen").textContent = T.momentWhen(dateText(m.month));
  $("#mBody").innerHTML = m.brief.map((p) => `<p>${esc(p)}</p>`).join("");
  clearInterval(cdTimer);
  if (cfg.mode === "class") { cdLeft = sc.decisionSeconds; runCd(); } else { $("#mCount").textContent = T.noLimit; $("#countdown").textContent = T.noLimit; }
  $("#moment").showModal();
}
function runCd() { if (held) return showCd(); showCd(); clearInterval(cdTimer); cdTimer = setInterval(() => { cdLeft--; showCd(); if (cdLeft <= 0) timeout(); }, 1000); }
function showCd() { for (const e of [$("#countdown"), $("#mCount")]) { e.textContent = fmt(Math.max(0, cdLeft)) + (held ? ` · ${T.heldShort}` : ""); e.classList.add("live"); } }
function closeMoment() { clearInterval(cdTimer); moment = null; $("#countdown").classList.remove("live"); if ($("#moment").open) $("#moment").close(); renderHeader(); }
function timeout() {
  const text = applyDefault(sc, st, moment);
  addFeed({ month: st.month, from: sc.career.firedBy, text, kind: "bad" });
  toast(T.timeout(text)); closeMoment(); renderAll(); save();
}
$("#mTalk").onclick = () => { $("#moment").close(); showTab("chat"); };
$("#mWrite").onclick = () => { $("#moment").close(); showTab("memo"); $("#memoText").focus(); };
$("#moment").addEventListener("cancel", (e) => e.preventDefault()); // Esc não fecha um momento por decidir

// ---------- servidor ----------
async function ask(body) {
  let r;
  try {
    r = await fetch("api/claude", { method: "POST", headers: { "content-type": "application/json", "x-game-key": cfg.key }, body: JSON.stringify({ scenarioId: sc.id, state: st, ...body }) });
  } catch { throw new Error(T.netError); }
  const data = await r.json().catch(() => ({ error: T.netError }));
  if (!r.ok) throw new Error(data.error || T.netError);
  return data;
}

// ---------- pessoas e conversa ----------
function selectPerson(id) {
  current = id; renderPeople();
  const p = person(sc, id);
  $("#chatAv").textContent = initials(p.name);
  $("#chatAv").className = "av" + (st.people[id].team ? " team" : "");
  $("#chatName").textContent = p.name; $("#chatRole").textContent = p.role;
  const h = chats[id] ||= [{ me: false, text: T.chatHello }];
  $("#chatLog").innerHTML = h.map((m) => `<div class="msg ${m.me ? "me" : "them"}">${esc(m.text)}</div>`).join("");
  $("#chatLog").scrollTop = 1e9;
}
$("#chatForm").onsubmit = async (e) => {
  e.preventDefault();
  const text = $("#chatInput").value.trim(), id = current;
  if (!text || st.people[id].left) return;
  const h = chats[id]; h.push({ me: true, text }); $("#chatInput").value = "";
  selectPerson(id);
  const first = person(sc, id).name.split(" ")[0];
  $("#chatLog").insertAdjacentHTML("beforeend", `<div class="msg them typing">${esc(T.typing(first))}</div>`);
  try {
    const r = await ask({ mode: "chat", personId: id, history: h.filter((m) => m.text !== T.chatHello) });
    h.push({ me: false, text: r.reply });
    talkedTo.add(id);
    const fact = applyChat(sc, st, id, r);
    if (fact) toast(T.discovered(first));
    renderPeople(); save();
  } catch (err) { h.pop(); $("#chatInput").value = text; toast(err.message); }
  if (current === id) selectPerson(id);
};

function openDrawer(id) {
  const p = person(sc, id), s = st.people[id], first = p.name.split(" ")[0];
  const hidden = (p.hidden || []).map((h, i) => s.unlocked.includes(i) ? `<div class="locked open"><svg class="i"><use href="#i-key"/></svg><span>${esc(h)}</span></div>` : `<div class="locked"><svg class="i"><use href="#i-lock"/></svg><span>${esc(T.locked(first))}</span></div>`).join("");
  const rel = (p.relations || []).map(([o, t]) => `<li><span>${esc(person(sc, o)?.name ?? o)}</span><span class="p-role">${esc(t)}</span></li>`).join("");
  $("#drawer").innerHTML = `<header><div class="av ${s.team ? "team" : ""}">${initials(p.name)}</div><div><h3>${esc(p.name)}</h3><div class="p-role">${esc(p.role)}, ${p.age} anos</div></div><button class="icon-btn" id="closeDrawer" aria-label="${T.closeProfile}"><svg class="i"><use href="#i-x"/></svg></button></header>
  <div class="body"><div class="meters" style="font-size:13px"><span>${T.mood}</span><span class="bar ${lvl(s.mood)}"><i style="width:${s.mood}%"></i></span><span>${T.trust}</span><span class="bar ${lvl(s.trust)}"><i style="width:${s.trust}%"></i></span></div>
  <h4>${T.background}</h4><p>${esc(p.bg)}</p><h4>${T.traits}</h4><div class="traits">${p.traits.map((t) => `<span>${esc(t)}</span>`).join("")}</div>
  <h4>${T.motive}</h4><p>${esc(p.motive)}</p>${rel ? `<h4>${T.relations}</h4><ul class="rel">${rel}</ul>` : ""}
  <h4>${T.unknown}</h4>${hidden}${s.left ? "" : `<p style="margin-top:16px"><button class="btn" id="talkTo"><svg class="i"><use href="#i-chat"/></svg>${esc(T.talkTo(first))}</button></p>`}</div>`;
  $("#drawer").classList.add("open"); $("#drawer").setAttribute("aria-hidden", "false"); $("#scrim").classList.add("on");
  $("#closeDrawer").onclick = closeDrawer; $("#closeDrawer").focus();
  if ($("#talkTo")) $("#talkTo").onclick = () => { closeDrawer(); selectPerson(id); showTab("chat"); $("#chatInput").focus(); };
}
function closeDrawer() { $("#drawer").classList.remove("open"); $("#drawer").setAttribute("aria-hidden", "true"); $("#scrim").classList.remove("on"); }
$("#people").onclick = (e) => { const b = e.target.closest(".person"); if (b) openDrawer(b.dataset.id); };
$("#scrim").onclick = closeDrawer;
document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeDrawer(); });
function showTab(t) { for (const x of ["chat", "memo"]) { $("#t-" + x).setAttribute("aria-selected", x === t); $("#tab-" + x).hidden = x !== t; } }
$("#t-chat").onclick = () => showTab("chat"); $("#t-memo").onclick = () => showTab("memo");

// ---------- memorando ----------
$("#ideas").onclick = (e) => {
  const b = e.target.closest("button"); if (!b) return;
  const t = $("#memoText"); t.value = sc.ideas[b.dataset.i][1]; t.focus(); t.setSelectionRange(t.value.length, t.value.length);
};
$("#memoForm").onsubmit = async (e) => {
  e.preventDefault();
  const text = $("#memoText").value.trim(), out = $("#memoResult"), btn = $("#sendMemo");
  if (text.length < 40) { out.innerHTML = `<div class="result">${T.memoShort}</div>`; return; }
  const to = [...document.querySelectorAll("#toList input:checked")].map((i) => i.value);
  const memo = { text, to, talkedTo: [...talkedTo] };
  btn.disabled = true; btn.setAttribute("aria-busy", "true"); btn.textContent = T.sending;
  clearInterval(cdTimer); // o tempo de espera pelo Claude não conta contra a equipa
  try {
    const r = await ask({ mode: "memo", memo, moment: moment?.month ?? null });
    lastKpis = { ...st.kpis };
    const res = applyDecision(sc, st, memo, r, moment?.month ?? null);
    for (const x of r.reactions || []) if (st.people[x.personId]) addFeed({ month: st.month, from: person(sc, x.personId).name, text: x.text });
    const li = (a) => a.map((x) => `<li>${esc(x)}</li>`).join("");
    out.innerHTML = `<div class="result"><h3>${T.communication(res.avg)}</h3><p>${esc(r.communication?.feedback)}</p>
      ${res.applied.length ? `<h3>${T.applied}</h3><ul>${li(res.applied)}</ul>` : `<p>${T.nothingApplied}</p>`}
      ${res.rejected.length ? `<h3>${T.rejected}</h3><ul>${li(res.rejected)}</ul>` : ""}</div>`;
    $("#memoText").value = "";
    if (moment) { closeMoment(); toast(T.resume); }
    renderAll(); save();
  } catch (err) { toast(err.message); if (moment && cfg.mode === "class") runCd(); }
  btn.disabled = false; btn.removeAttribute("aria-busy"); btn.textContent = T.sendMemo;
};

// ---------- fim ----------
async function finish() {
  if ($("#end").open) return;
  setRunning(false); clearInterval(cdTimer);
  const s = score(sc, st);
  if (sc.practice) return practiceEnd(s);
  publish();
  $("#eTitle").textContent = st.fired ? T.firedTitle : T.endTitle;
  $("#eSub").textContent = `${cfg.team} · ${sc.title}`;
  const dims = s.dims.map((d) => `<div><dt>${esc(d.label)} (${Math.round(d.weight * 100)}%)</dt><dd class="num">${d.value}</dd></div>`).join("");
  $("#eBody").innerHTML = `<p>${T.score}</p><div class="total num">${s.total} / 100</div>${st.fired ? `<p>${esc(st.fired)}</p>` : ""}<dl class="dims">${dims}</dl><p id="dLoading">${T.writingDebrief}</p>`;
  $("#end").showModal();
  localStorage.removeItem(SAVE);
  try {
    const d = await ask({ mode: "debrief", result: s });
    const expert = Object.fromEntries(sc.moments.map((m) => [m.month, m]));
    $("#dLoading").outerHTML = `<h3>${esc(d.headline)}</h3>
      <h3>${T.peopleSay}</h3>${d.people.filter((p) => person(sc, p.personId)).map((p) => `<blockquote><b>${esc(person(sc, p.personId).name)}:</b> ${esc(p.verdict)}</blockquote>`).join("")}
      <h3>${T.momentsReview}</h3>${d.moments.map((m) => `<p><b>${esc(expert[m.month]?.title ?? m.month)}.</b> ${esc(m.comparison)}</p><p class="expert">${T.expertView} ${esc(expert[m.month]?.expert ?? "")}</p>`).join("")}
      <h3>${T.lessons}</h3><ul>${d.lessons.map((l) => `<li>${esc(l)}</li>`).join("")}</ul>`;
  } catch (err) {
    $("#dLoading").outerHTML = `<h3>${T.momentsReview}</h3>${sc.moments.map((m) => `<p><b>${esc(m.title)}.</b></p><p class="expert">${T.expertView} ${esc(m.expert)}</p>`).join("")}<p class="err">${esc(err.message)}</p>`;
  }
}
// O treino acaba sem debrief do Claude (poupa um pedido) e volta ao início com a equipa e a sala preenchidas.
function practiceEnd(s) {
  $("#eTitle").textContent = T.practiceEndTitle;
  $("#eSub").textContent = `${cfg.team} · ${sc.title}`;
  $("#eBody").innerHTML = `<p>${T.practiceEnd(s.total)}</p><h3>${T.momentsReview}</h3>${sc.moments.map((m) => `<p><b>${esc(m.title)}.</b></p><p class="expert">${T.expertView} ${esc(m.expert)}</p>`).join("")}`;
  $("#ePrint").hidden = true;
  $("#eNew").textContent = T.practiceGo;
  $("#eNew").onclick = () => (location.search = new URLSearchParams({ sala: cfg.room, equipa: cfg.team }).toString());
  $("#end").showModal();
}
$("#ePrint").onclick = () => window.print();
$("#eNew").onclick = () => location.reload();
