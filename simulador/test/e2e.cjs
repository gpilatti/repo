// Teste de ponta a ponta no browser, com o Claude simulado. Uso: node test/e2e.cjs
const { chromium } = require("playwright");
const http = require("http"), fs = require("fs"), path = require("path");
const root = path.join(__dirname, "../public");
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json" };
const server = http.createServer((q, r) => {
  const f = path.join(root, decodeURIComponent(q.url.split("?")[0]) === "/" ? "index.html" : decodeURIComponent(q.url.split("?")[0]));
  if (!f.startsWith(root) || !fs.existsSync(f)) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { "content-type": types[path.extname(f)] || "text/plain" }); fs.createReadStream(f).pipe(r);
}).listen(0);
const ok = (c, m) => { if (!c) { console.error("FALHOU:", m); process.exitCode = 1; } else console.log("ok", m); };

(async () => {
  const url = `http://localhost:${server.address().port}/`;
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
  const errs = []; p.on("pageerror", (e) => errs.push(e.message));
  const calls = [];
  await p.route("**/api/claude", async (route) => {
    const body = JSON.parse(route.request().postData()); calls.push(body);
    const res = body.mode === "chat" ? { reply: "Estou cansada, mas posso ajudar.", reveal: 0, moodDelta: 2, trustDelta: 3 }
      : body.mode === "memo" ? { summary: "Dashboard e validação", actions: [{ type: "initiative", ref: "growth_dashboard", kpi: "", delta: 0 }, { type: "initiative", ref: "model_validation", kpi: "", delta: 0 }], communication: { clarity: 4, reasoning: 3, consultation: 4, feedback: "Claro, falta o impacto no risco." }, reactions: [{ personId: "hb", text: "Finalmente alguém pergunta pelo modelo.", moodDelta: 4, trustDelta: 6 }] }
      : { headline: "Um mandato prudente.", people: [{ personId: "rv", verdict: "Queria mais velocidade." }], moments: [{ month: 1, comparison: "Bem." }], lessons: ["Medir antes de prometer."] };
    await route.fulfill({ json: res });
  });
  await p.clock.install();
  await p.goto(url + "?sala=abc");
  await p.fill("#sTeam", "Equipa Azul"); await p.fill("#sKey", "turma");
  await p.click("#sGo");
  await p.clock.runFor(1000);
  ok(await p.isVisible("#moment"), "momento 1 abre no início");
  await p.screenshot({ path: ".impeccable/review/game-moment.png" });
  await p.click("#mTalk");
  await p.click('.person[data-id="sm"]'); await p.click("#talkTo");
  await p.fill("#chatInput", "Como está o modelo?"); await p.press("#chatInput", "Enter");
  await p.waitForSelector("text=Estou cansada");
  ok(calls.at(-1).mode === "chat" && calls.at(-1).history.at(-1).text === "Como está o modelo?", "conversa enviada ao servidor");
  await p.click("#t-memo"); await p.click("#ideas button");
  await p.fill("#memoText", "Vou entregar o dashboard ao board e pedir validação independente do modelo com a Helena antes de mexer na aprovação.");
  await p.check('#toList input[value="hb"]');
  await p.click("#sendMemo");
  await p.waitForSelector("text=O que foi posto em marcha");
  ok(calls.at(-1).memo.talkedTo.includes("sm") && calls.at(-1).moment === 1, "memorando leva quem foi ouvido e o momento");
  ok(!(await p.isVisible("#moment")), "momento fecha depois da decisão");
  await p.screenshot({ path: ".impeccable/review/game-memo.png" });
  await p.click("#playBtn");
  await p.clock.runFor(16000);
  ok((await p.textContent("#monthLabel")).includes("mês 2"), "relógio avança um mês");
  // corre o resto do jogo sem decisões; cada momento expira sozinho
  for (let i = 0; i < 40 && !(await p.isVisible("#end")); i++) {
    if (await p.isVisible("#moment")) await p.clock.runFor(241000);
    else { if ((await p.textContent("#playBtn")).includes("Jogar")) await p.click("#playBtn"); await p.clock.runFor(16000); }
  }
  await p.waitForSelector("text=Medir antes de prometer", { timeout: 5000 }).catch(() => {});
  ok(await p.isVisible("#end"), "jogo termina com debrief");
  await p.screenshot({ path: ".impeccable/review/game-end.png" });
  ok(errs.length === 0, "sem erros na página " + errs.join(" | "));
  await b.close(); server.close();
})();
