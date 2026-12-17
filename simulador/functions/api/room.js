// Cloudflare Pages Function: /api/room
// POST (com x-game-key): a equipa publica a sua pontuação. GET ?sala=CODIGO: placar da sala.
// Precisa de um namespace KV ligado como ROOMS (Pages > Settings > Bindings).
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
const ROOM = /^[A-Z0-9-]{3,12}$/;
const TTL = 30 * 24 * 3600; // 30 dias, como combinado

export async function postScore(request, env) {
  if (env.GAME_KEY && request.headers.get("x-game-key") !== env.GAME_KEY) return json({ error: "Código da turma inválido." }, 401);
  let b;
  try { b = JSON.parse((await request.text()).slice(0, 4000)); } catch { return json({ error: "JSON inválido." }, 400); }
  const room = String(b?.room ?? "").toUpperCase();
  const team = String(b?.team ?? "").trim().slice(0, 40);
  const n = (v, lo, hi) => Number.isFinite(v) && v >= lo && v <= hi;
  if (!ROOM.test(room) || !team || !n(b.total, 0, 100) || !n(b.month, 0, 60) || !n(b.months, 1, 60)) return json({ error: "Pontuação inválida." }, 400);
  const meta = {
    team, month: b.month, months: b.months, total: b.total,
    scenario: String(b.scenario ?? "").slice(0, 60), title: String(b.title ?? "").slice(0, 60),
    status: b.fired ? "fired" : b.over ? "over" : "", at: Date.now(),
  };
  // Os dados vão na metadata para o GET ler tudo com um só list(), sem um get() por equipa.
  await env.ROOMS.put(`${room}:${team.toLowerCase()}`, "", { metadata: meta, expirationTtl: TTL });
  return json({ ok: true });
}

export async function getBoard(request, env) {
  const room = (new URL(request.url).searchParams.get("sala") ?? "").toUpperCase();
  if (!ROOM.test(room)) return json({ error: "Código de sala inválido." }, 400);
  // shortcut: list() do KV pode atrasar até ~60 s noutras localizações; passar a Durable Object se o placar parecer parado.
  const { keys } = await env.ROOMS.list({ prefix: `${room}:` });
  const teams = keys.map((k) => k.metadata).filter(Boolean).sort((a, b) => b.total - a.total || a.team.localeCompare(b.team));
  return json({ room, teams });
}

const noKv = () => json({ error: "Servidor sem KV ROOMS configurado." }, 500);
export const onRequestPost = ({ request, env }) => (env.ROOMS ? postScore(request, env) : noKv());
export const onRequestGet = ({ request, env }) => (env.ROOMS ? getBoard(request, env) : noKv());
