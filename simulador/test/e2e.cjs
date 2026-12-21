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
  const claudeRoute = async (route) => {
    const body = JSON.parse(route.request().postData()); calls.push(body);
    const res = body.mode === "chat" ? { reply: "Estou cansada, mas posso ajudar.", reveal: 0, moodDelta: 2, trustDelta: 3 }
      : body.mode === "memo" ? { summary: "Dashboard e validação", actions: [{ type: "initiative", ref: "growth_dashboard", kpi: "", delta: 0 }, { type: "initiative", ref: "model_validation", kpi: "", delta: 0 }], communication: { clarity: 4, reasoning: 3, consultation: 4, feedback: "Claro, falta o impacto no risco." }, reactions: [{ personId: "hb", text: "Finalmente alguém pergunta pelo modelo.", moodDelta: 4, trustDelta: 6 }] }
      : { headline: "Um mandato prudente.", people: [{ personId: "rv", verdict: "Queria mais velocidade." }], moments: [{ month: 1, comparison: "Bem." }], lessons: ["Medir antes de prometer."] };
    await route.fulfill({ json: res });
  };
  await p.route("**/api/claude", claudeRoute);
  // placar: usa a função real com um KV em memória
  const { route: roomApi } = await import("../functions/api/room.js");
  const kv = new Map();
  const store = { get: (k) => kv.get(k)?.meta, keys: () => kv.keys() }; // metadata por equipa, como o placar a vê
  const kvEnv = { GAME_KEY: "turma", FACILITATOR_KEY: "prof", ROOMS: {
    put: async (k, v, o) => kv.set(k, { v, meta: o?.metadata }), get: async (k) => kv.get(k)?.v ?? null,
    list: async ({ prefix }) => ({ keys: [...kv].filter(([k]) => k.startsWith(prefix)).map(([name, x]) => ({ name, metadata: x.meta })) }) } };
  const postScore = (req, e) => roomApi(req, e);
  const roomRoute = async (route) => {
    const q = route.request();
    const req = new Request(q.url(), { method: q.method(), headers: q.headers(), body: q.method() === "POST" ? q.postData() : undefined });
    const res = await roomApi(req, kvEnv);
    await route.fulfill({ status: res.status, json: await res.json() });
  };
  await p.route("**/api/room*", roomRoute);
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
  ok(["over", "fired"].includes(store.get("ABC:equipa azul")?.status), "pontuação final publicada na sala");
  const board = await b.newPage({ viewport: { width: 1600, height: 900 } });
  board.on("pageerror", (e) => errs.push(e.message));
  await board.route("**/api/room*", roomRoute);
  for (const [team, total, month, fired] of [["Lisboa Data", 71, 14, ""], ["Os Analíticos", 38, 12, "x"], ["Equipa Norte", 55, 15, ""]])
    await postScore(new Request("http://x/api/room", { method: "POST", headers: { "x-game-key": "turma" }, body: JSON.stringify({ room: "ABC", team, scenario: "Prumo", title: "Head of Data & Analytics", month, months: 24, total, fired }) }), kvEnv);
  await board.goto(url + "placar.html?sala=abc");
  await board.waitForSelector("text=Equipa Azul");
  ok((await board.textContent("#rows")).includes(String(store.get("ABC:equipa azul").total)), "placar mostra a equipa e a pontuação");
  await board.screenshot({ path: ".impeccable/review/board.png" });
  await board.goto(url + "placar.html"); await board.click("#pNew");
  ok(/^[A-Z2-9]{5}$/.test(await board.inputValue("#pRoom")), "placar gera código de sala");
  // consola do facilitador: detalhe das equipas e controlo da sala
  const con = await b.newPage({ viewport: { width: 1440, height: 900 } });
  con.on("pageerror", (e) => errs.push(e.message));
  con.on("dialog", (d) => d.accept());
  await con.route("**/api/room*", roomRoute);
  await con.goto(url + "consola.html?sala=abc");
  await con.fill("#lKey", "errada"); await con.click("#login button");
  await con.waitForSelector("#lErr:has-text('inválida')");
  ok(true, "consola recusa chave errada");
  await con.goto(url + "consola.html?sala=abc");
  await con.fill("#lKey", "prof"); await con.click("#login button");
  await con.waitForSelector("text=Dashboard e validação");
  ok((await con.textContent("#moments")).includes("O pedido da CEO"), "consola mostra decisões por momento");
  await con.screenshot({ path: ".impeccable/review/console.png", fullPage: true });

  const s2 = await b.newPage({ viewport: { width: 1440, height: 900 } });
  s2.on("pageerror", (e) => errs.push(e.message));
  await s2.route("**/api/room*", roomRoute); await s2.route("**/api/claude", claudeRoute);
  await s2.clock.install();
  await s2.goto(url + "?sala=abc");
  await s2.fill("#sTeam", "Equipa Pausa"); await s2.fill("#sKey", "turma"); await s2.click("#sGo");
  await s2.clock.runFor(1000);
  await con.click('[data-action="pause"]'); await con.waitForSelector("#state:has-text('pausa')");
  await s2.clock.runFor(10000);
  const c1 = await s2.textContent("#mCount"); await s2.clock.runFor(5000);
  ok(await s2.isVisible("#held") && c1 === (await s2.textContent("#mCount")) && await s2.isDisabled("#playBtn"), "pausa do facilitador congela a contagem");
  await s2.screenshot({ path: ".impeccable/review/held.png" });
  await con.click('[data-action="run"]'); await con.waitForSelector("#state:has-text('decorrer')");
  await s2.clock.runFor(10000);
  await s2.waitForSelector("#held", { state: "hidden", timeout: 5000 }).catch(() => {});
  await s2.clock.runFor(3000); // a resposta do servidor chega em tempo real, depois do relógio falso avançar
  ok(!(await s2.isVisible("#held")) && (await s2.textContent("#mCount")) !== c1, "retomar devolve a contagem");
  await con.click('[data-action="end"]'); await con.waitForSelector("#state:has-text('Terminado')");
  await s2.clock.runFor(10000);
  await s2.waitForSelector("#end[open]", { timeout: 5000 }).catch(() => {});
  ok(await s2.isVisible("#end") && store.get("ABC:equipa pausa")?.status === "over", "terminar fecha o jogo da equipa e publica");

  // semana zero: visita guiada, um momento, fim sem debrief e sem placar
  const z = await b.newPage({ viewport: { width: 1440, height: 900 } });
  z.on("pageerror", (e) => errs.push(e.message));
  await z.route("**/api/room*", roomRoute);
  await z.route("**/api/claude", (r) => { calls.push("treino"); r.fulfill({ json: {} }); });
  await z.clock.install();
  await z.goto(url + "?sala=abc");
  await z.fill("#sTeam", "Treino Azul"); await z.click("#sPractice");
  ok(await z.isVisible("#coach") && (await z.getAttribute("#playBtn", "class")).includes("coach-on"), "treino abre a visita guiada");
  await z.screenshot({ path: ".impeccable/review/tour.png" });
  for (let i = 0; i < 6; i++) await z.click("#coachNext");
  ok(!(await z.isVisible("#coach")) && await z.isVisible("#moment"), "visita termina e abre o momento de treino");
  await z.clock.runFor(181000);
  for (let i = 0; i < 10 && !(await z.isVisible("#end")); i++) { if ((await z.textContent("#playBtn")).includes("Jogar")) await z.click("#playBtn"); await z.clock.runFor(7000); }
  ok(await z.isVisible("#end") && (await z.textContent("#eTitle")) === "Treino concluído", "treino acaba com ecrã próprio");
  ok(![...store.keys()].some((k) => k.includes("treino")) && !calls.includes("treino") && !(await z.evaluate(() => localStorage.getItem("simulador-jogo"))), "treino não publica, não gasta debrief nem guarda");
  await z.click("#eNew");
  await z.waitForURL(/equipa=Treino/); await z.waitForSelector("#start[open]");
  ok((await z.inputValue("#sTeam")) === "Treino Azul" && (await z.inputValue("#sRoom")) === "ABC", "volta ao início com equipa e sala");
  ok(errs.length === 0, "sem erros na página " + errs.join(" | "));
  await b.close(); server.close();
})();
