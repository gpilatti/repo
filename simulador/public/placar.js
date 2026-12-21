import { T } from "./strings.js";
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
document.querySelectorAll("[data-t]").forEach((e) => (e.textContent = T[e.dataset.t]));

const room = (new URLSearchParams(location.search).get("sala") || "").toUpperCase().replace(/[^A-Z0-9-]/g, "");
if (room.length < 3) {
  $("#pick").hidden = false;
  // Sem 0/O e 1/I, para ler bem no projetor.
  $("#pNew").onclick = () => ($("#pRoom").value = Array.from(crypto.getRandomValues(new Uint8Array(5)), (b) => "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[b % 32]).join(""));
  $("#pick").onsubmit = (e) => { e.preventDefault(); location.search = "?sala=" + encodeURIComponent($("#pRoom").value.toUpperCase()); };
} else {
  $("#live").hidden = false;
  $("#code").textContent = `${T.boardRoom} ${room}`;
  $("#join").textContent = `${location.origin}${location.pathname.replace(/placar(\.html)?$/, "")}?sala=${room}`;
  document.title = `${T.board} ${room}`;
  // 15 s = um mês de jogo. O KV gratuito só aceita 1000 list() por dia; não consultar com o separador escondido.
  load(); setInterval(() => document.hidden || load(), 15000);
  document.addEventListener("visibilitychange", () => document.hidden || load());
}

async function load() {
  try {
    const r = await fetch(`api/room?sala=${room}`);
    const d = await r.json();
    if (!r.ok) throw new Error(d.error);
    $("#note").textContent = d.teams.length ? "" : T.boardEmpty;
    $("#rows").innerHTML = d.teams.map((t, i) => {
      const st = t.status === "fired" ? `<span class="tag bad">${T.boardFired}</span>` : t.status === "over" ? `<span class="tag">${T.boardOver}</span>` : "";
      return `<tr class="${t.status}"><td class="num">${i + 1}</td><td><b>${esc(t.team)}</b> ${st}</td><td class="num">${t.month} / ${t.months}</td><td>${esc(t.title)}</td><td class="r num score">${t.total}</td></tr>`;
    }).join("");
  } catch {
    $("#note").textContent = T.boardStale;
  }
}
