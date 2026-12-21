import { T } from "./strings.js";
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
document.querySelectorAll("[data-t]").forEach((e) => (e.textContent = T[e.dataset.t]));

const KEY = "simulador-facilitador"; // só nesta sessão do browser
const room = (new URLSearchParams(location.search).get("sala") || "").toUpperCase().replace(/[^A-Z0-9-]/g, "");
let key = sessionStorage.getItem(KEY) || "";

$("#lRoom").value = room;
if (room.length < 3 || !key) {
  $("#login").hidden = false;
  $("#lErr").textContent = sessionStorage.getItem(KEY + ":erro") || "";
  sessionStorage.removeItem(KEY + ":erro");
  $("#login").onsubmit = (e) => {
    e.preventDefault();
    sessionStorage.setItem(KEY, $("#lKey").value);
    location.search = "?sala=" + encodeURIComponent($("#lRoom").value.toUpperCase());
  };
} else start();

function start() {
  $("#live").hidden = false;
  $("#code").textContent = `${T.boardRoom} ${room}`;
  document.title = `${T.console} ${room}`;
  $("#boardLink").href = `placar.html?sala=${room}`;
  $("#refresh").onclick = load;
  document.querySelectorAll("[data-action]").forEach((b) => (b.onclick = () => act(b.dataset.action)));
  // 30 s: cada leitura é um list() no KV, que no plano gratuito tem 1000 por dia.
  load(); setInterval(() => document.hidden || load(), 30000);
}

async function call(url, opts = {}) {
  const r = await fetch(url, { ...opts, headers: { "content-type": "application/json", "x-facilitator-key": key, ...opts.headers } });
  const d = await r.json().catch(() => ({ error: T.netError }));
  if (r.status === 401) { sessionStorage.removeItem(KEY); key = ""; }
  if (!r.ok) throw new Error(d.error || T.netError);
  return d;
}

async function act(action) {
  if (action === "end" && !confirm(T.ctlEndConfirm)) return;
  try { showState((await call("api/room", { method: "POST", body: JSON.stringify({ room, action }) })).state); $("#err").textContent = ""; }
  catch (e) { $("#err").textContent = e.message; }
}

function showState(s) {
  $("#state").textContent = T.ctlState[s] ?? s;
  $("#state").className = `pill ${s === "pause" ? "warn" : s === "end" ? "bad" : "ok"}`;
}

async function load() {
  let d;
  try { d = await call(`api/room?sala=${room}&consola=1`); $("#err").textContent = ""; }
  catch (e) {
    if (key) { $("#err").textContent = e.message; return; }
    sessionStorage.setItem(KEY + ":erro", e.message); location.reload(); // chave recusada: volta ao início com o aviso
    return;
  }
  showState(d.ctl.state);
  $("#note").textContent = d.teams.length ? T.updatedAt(new Date().toLocaleTimeString("pt-PT", { hour: "2-digit", minute: "2-digit" })) : T.noTeams;
  $("#rows").innerHTML = d.teams.map((t, i) => {
    const last = t.decisions?.at(-1);
    const tag = t.status === "fired" ? `<span class="tag bad">${T.boardFired}</span>` : t.status === "over" ? `<span class="tag">${T.boardOver}</span>` : "";
    return `<tr class="${t.status}"><td class="num">${i + 1}</td><td><b>${esc(t.team)}</b> ${tag}<div class="hint">${esc(t.scenario)} · ${esc(t.title)}</div>${t.fired ? `<div class="hint">${esc(t.fired)}</div>` : ""}</td>
      <td class="num">${t.month} / ${t.months}</td><td class="r num score">${t.total}</td>
      <td class="dims-cell">${(t.dims || []).map((x) => `<span>${esc(x.label)} <b class="num">${x.value}</b></span>`).join("")}</td>
      <td class="last">${last ? `${esc(last.summary)}${last.comm ? ` <span class="hint">(${T.commScore(last.comm)})</span>` : ""}` : ""}</td></tr>`;
  }).join("");

  // Para o debrief: o que cada equipa decidiu em cada momento, lado a lado.
  const byMoment = new Map();
  for (const t of d.teams) for (const x of t.decisions || []) {
    if (!x.moment) continue;
    const k = `${t.scenario} · ${x.title || x.moment}`;
    if (!byMoment.has(k)) byMoment.set(k, { month: x.moment, rows: [] });
    byMoment.get(k).rows.push({ team: t.team, ...x });
  }
  $("#moments").innerHTML = [...byMoment].sort((a, b) => a[1].month - b[1].month).map(([title, m]) => `<section class="moment-block"><h3>${esc(title)}</h3><ul>${m.rows.map((r) =>
    `<li><b>${esc(r.team)}:</b> ${r.comm ? `${esc(r.summary)} <span class="hint">(${T.commScore(r.comm)})</span>` : `<span class="hint">${T.noDecision}</span> ${esc(r.summary)}`}</li>`).join("")}</ul></section>`).join("");
}
