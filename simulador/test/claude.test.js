import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { handle, build } from "../functions/api/claude.js";
import { newGame } from "../public/engine.js";

const prumo = JSON.parse(readFileSync(new URL("../public/scenarios/prumo.json", import.meta.url)));
const st = newGame(prumo, 1);
const req = (body, key = "turma") => new Request("http://x/api/claude", { method: "POST", headers: { "x-game-key": key }, body: JSON.stringify(body) });
const fake = (out, stop = "end_turn") => {
  const calls = [];
  return { calls, beta: { messages: { create: async (p) => (calls.push(p), { stop_reason: stop, content: [{ type: "text", text: JSON.stringify(out) }] }) } } };
};

test("rejects wrong class code and bad input before spending tokens", async () => {
  const c = fake({});
  assert.equal((await handle(req({}, "errado"), { GAME_KEY: "turma" }, c)).status, 401);
  assert.equal((await handle(req({ mode: "chat", scenarioId: "prumo", state: st, personId: "xx", history: [{ me: true, text: "olá" }] }), { GAME_KEY: "turma" }, c)).status, 400);
  assert.equal((await handle(req({ mode: "memo", scenarioId: "prumo", state: st, memo: { text: "curto", to: [] } }), {}, c)).status, 400);
  assert.equal(c.calls.length, 0);
});

test("memo request carries the catalog, schema and the cached scenario context", async () => {
  const out = { summary: "s", actions: [], communication: { clarity: 3, reasoning: 3, consultation: 3, feedback: "f" }, reactions: [] };
  const c = fake(out);
  const r = await handle(req({ mode: "memo", scenarioId: "prumo", state: st, moment: 1, memo: { text: "Decido avançar com a validação do modelo porque o risco é alto.", to: ["hb"] } }), { GAME_KEY: "turma" }, c);
  assert.equal(r.status, 200);
  assert.deepEqual(await r.json(), out);
  const p = c.calls[0];
  assert.equal(p.model, "claude-opus-5-5");
  assert.equal(p.output_config.format.type, "json_schema");
  assert.equal(p.system[0].cache_control.type, "ephemeral");
  assert.match(p.system[0].text, /model_validation/);
  assert.match(p.system[1].text, /O pedido da CEO/);
});

test("chat drops leading assistant turns and refusals become a clear error", async () => {
  assert.equal(build({ mode: "chat", scenarioId: "prumo", state: st, personId: "sm", history: [{ me: false, text: "Olá" }, { me: true, text: "Como estás?" }] })[2].messages[0].role, "user");
  const r = await handle(req({ mode: "chat", scenarioId: "ai-business-case", state: st, personId: "sm", history: [{ me: true, text: "Olá" }] }), {}, fake({}, "refusal"));
  assert.equal(r.status, 422);
});
