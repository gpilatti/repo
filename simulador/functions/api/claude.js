// Cloudflare Pages Function: POST /api/claude
// Segredos (Cloudflare > Pages > Settings > Variables): ANTHROPIC_API_KEY e GAME_KEY (código da turma).
import Anthropic from "@anthropic-ai/sdk";
import prumo from "../../public/scenarios/prumo.json" with { type: "json" };
import aiCase from "../../public/scenarios/ai-business-case.json" with { type: "json" };
import practice from "../../public/scenarios/semana-zero.json" with { type: "json" };
import { loadScenario, person } from "../../public/engine.js";
import { scenarioContext, chatRequest, memoRequest, debriefRequest } from "./prompts.js";

const SCENARIOS = { prumo, "ai-business-case": loadScenario(aiCase, prumo), "semana-zero": loadScenario(practice, prumo) };
const MODEL = "claude-opus-5-5";
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

// Valida o pedido do browser antes de gastar tokens. Devolve [erro, pedido montado].
export function build(body) {
  const sc = SCENARIOS[body?.scenarioId];
  const st = body?.state;
  if (!sc || !st || typeof st !== "object" || !st.people || !st.kpis) return ["Cenário ou estado inválido"];
  if (body.mode === "chat") {
    const h = Array.isArray(body.history) ? body.history.slice(-12) : [];
    if (!person(sc, body.personId) || !st.people[body.personId] || !h.length || !h.at(-1).me) return ["Conversa inválida"];
    if (h.some((m) => typeof m.text !== "string" || m.text.length > 1200)) return ["Mensagem demasiado longa"];
    // A API exige que a conversa comece pelo utilizador.
    while (h.length && !h[0].me) h.shift();
    return [null, sc, chatRequest(sc, st, body.personId, h)];
  }
  if (body.mode === "memo") {
    const m = body.memo;
    if (!m || typeof m.text !== "string" || m.text.length < 20 || m.text.length > 4000 || !Array.isArray(m.to)) return ["Memorando inválido"];
    const moment = sc.moments.find((x) => x.month === body.moment) || null;
    return [null, sc, memoRequest(sc, st, m, moment)];
  }
  if (body.mode === "debrief") {
    if (!body.result?.dims) return ["Resultado em falta"];
    return [null, sc, debriefRequest(sc, st, body.result)];
  }
  return ["Modo desconhecido"];
}

export async function handle(request, env, client) {
  if (env.GAME_KEY && request.headers.get("x-game-key") !== env.GAME_KEY) return json({ error: "Código da turma inválido." }, 401);
  const raw = await request.text();
  if (raw.length > 80_000) return json({ error: "Pedido demasiado grande." }, 413);
  let body;
  try { body = JSON.parse(raw); } catch { return json({ error: "JSON inválido." }, 400); }
  const [err, sc, req] = build(body);
  if (err) return json({ error: err }, 400);

  // shortcut: sem limite de gasto por sala; depende do limite mensal na Console da Anthropic. Acrescentar contador em KV com as salas.
  try {
    const res = await client.beta.messages.create({
      model: MODEL,
      max_tokens: req.maxTokens,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: req.effort, format: { type: "json_schema", schema: req.schema } },
      system: [
        { type: "text", text: scenarioContext(sc), cache_control: { type: "ephemeral" } },
        { type: "text", text: req.specific },
      ],
      messages: req.messages,
    });
    if (res.stop_reason === "refusal") return json({ error: "O modelo recusou este pedido. Reformula o texto." }, 422);
    if (res.stop_reason === "max_tokens") return json({ error: "Resposta incompleta. Tenta de novo." }, 502);
    const text = res.content.filter((b) => b.type === "text").map((b) => b.text).join("");
    return json(JSON.parse(text));
  } catch (e) {
    if (e instanceof Anthropic.RateLimitError) return json({ error: "Muitos pedidos ao mesmo tempo. Espera uns segundos." }, 429);
    if (e instanceof Anthropic.AuthenticationError) return json({ error: "Chave da API inválida no servidor." }, 500);
    if (e instanceof Anthropic.APIError) return json({ error: `Erro do Claude (${e.status ?? "rede"}).` }, 502);
    if (e instanceof SyntaxError) return json({ error: "Resposta do Claude em formato inesperado." }, 502);
    throw e;
  }
}

export async function onRequestPost({ request, env }) {
  if (!env.ANTHROPIC_API_KEY) return json({ error: "Servidor sem ANTHROPIC_API_KEY configurada." }, 500);
  return handle(request, env, new Anthropic({ apiKey: env.ANTHROPIC_API_KEY }));
}
