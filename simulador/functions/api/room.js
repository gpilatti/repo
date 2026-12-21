// Cloudflare Pages Function: /api/room
// POST (x-game-key): a equipa publica a pontuação e o resumo das decisões.
// POST com "action" (x-facilitator-key): o facilitador pausa, retoma ou termina o jogo da sala.
// GET ?sala=: placar. GET ?sala=&ctl=1: estado da sala, lido pelos alunos. GET ?sala=&consola=1 (x-facilitator-key): detalhe por equipa.
// Precisa de um namespace KV ligado como ROOMS e da variável FACILITATOR_KEY (diferente do GAME_KEY, que os alunos conhecem).
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
const ROOM = /^[A-Z0-9-]{3,12}$/;
const TTL = 30 * 24 * 3600; // 30 dias, como combinado
const ACTIONS = ["pause", "run", "end"];
const str = (v, n) => String(v ?? "").slice(0, n);
const num = (v, lo, hi) => Number.isFinite(v) && v >= lo && v <= hi;
const roomOf = (v) => { const r = String(v ?? "").toUpperCase(); return ROOM.test(r) ? r : null; };

// Só o necessário para a consola: nunca o texto integral do memorando.
function detailOf(d) {
  const dims = (Array.isArray(d?.dims) ? d.dims : []).slice(0, 8).map((x) => ({ label: str(x?.label, 40), value: num(x?.value, 0, 100) ? x.value : 0 }));
  const decisions = (Array.isArray(d?.decisions) ? d.decisions : []).slice(-20).map((x) => ({
    month: num(x?.month, 0, 60) ? x.month : 0, moment: num(x?.moment, 0, 60) ? x.moment : null,
    title: str(x?.title, 80), summary: str(x?.summary, 400), comm: num(x?.comm, 1, 5) ? x.comm : null,
  }));
  return { dims, decisions, fired: str(d?.fired, 200) };
}

async function postScore(b, request, env) {
  if (env.GAME_KEY && request.headers.get("x-game-key") !== env.GAME_KEY) return json({ error: "Código da turma inválido." }, 401);
  const room = roomOf(b?.room);
  const team = str(b?.team, 40).trim();
  if (!room || !team || !num(b.total, 0, 100) || !num(b.month, 0, 60) || !num(b.months, 1, 60)) return json({ error: "Pontuação inválida." }, 400);
  const meta = {
    team, month: b.month, months: b.months, total: b.total,
    scenario: str(b.scenario, 60), title: str(b.title, 60),
    status: b.fired ? "fired" : b.over ? "over" : "", at: Date.now(),
  };
  // A metadata serve o placar com um só list(); o valor (detalhe) só é lido pela consola.
  await env.ROOMS.put(`${room}:${team.toLowerCase()}`, JSON.stringify(detailOf(b.detail)), { metadata: meta, expirationTtl: TTL });
  return json({ ok: true });
}

const facilitator = (request, env) => {
  if (!env.FACILITATOR_KEY) return json({ error: "Servidor sem FACILITATOR_KEY configurada." }, 503);
  if (request.headers.get("x-facilitator-key") !== env.FACILITATOR_KEY) return json({ error: "Chave do facilitador inválida." }, 401);
  return null;
};

async function postControl(b, request, env) {
  const denied = facilitator(request, env);
  if (denied) return denied;
  const room = roomOf(b.room);
  if (!room || !ACTIONS.includes(b.action)) return json({ error: "Pedido inválido." }, 400);
  const ctl = { state: b.action, at: Date.now() };
  await env.ROOMS.put(`ctl:${room}`, JSON.stringify(ctl), { expirationTtl: 24 * 3600 });
  return json(ctl);
}

// shortcut: o KV pode demorar até ~60 s a propagar fora da localização onde se escreveu; numa sala de aula é a mesma. Passar a Durable Object se a pausa chegar tarde.
// "now" deixa o browser medir a idade da ordem sem depender do relógio do aluno.
const getControl = async (room, env) => ({ state: "run", at: 0, ...JSON.parse((await env.ROOMS.get(`ctl:${room}`)) || "{}"), now: Date.now() });

async function listTeams(room, env) {
  const { keys } = await env.ROOMS.list({ prefix: `${room}:` });
  return keys.filter((k) => k.metadata).map((k) => ({ key: k.name, ...k.metadata })).sort((a, b) => b.total - a.total || a.team.localeCompare(b.team));
}

export async function route(request, env) {
  if (!env.ROOMS) return json({ error: "Servidor sem KV ROOMS configurado." }, 500);
  if (request.method === "POST") {
    let b;
    try { b = JSON.parse((await request.text()).slice(0, 20000)); } catch { return json({ error: "JSON inválido." }, 400); }
    return b?.action ? postControl(b, request, env) : postScore(b, request, env);
  }
  const q = new URL(request.url).searchParams;
  const room = roomOf(q.get("sala"));
  if (!room) return json({ error: "Código de sala inválido." }, 400);
  if (q.has("ctl")) return json(await getControl(room, env));
  const teams = await listTeams(room, env);
  if (!q.has("consola")) return json({ room, teams: teams.map(({ key, ...t }) => t) });
  const denied = facilitator(request, env);
  if (denied) return denied;
  const full = await Promise.all(teams.map(async ({ key, ...t }) => ({ ...t, ...JSON.parse((await env.ROOMS.get(key)) || "{}") })));
  return json({ room, ctl: await getControl(room, env), teams: full });
}

export const onRequestPost = ({ request, env }) => route(request, env);
export const onRequestGet = ({ request, env }) => route(request, env);
