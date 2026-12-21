import { test } from "node:test";
import assert from "node:assert/strict";
import { route } from "../functions/api/room.js";

export const memKv = () => {
  const m = new Map();
  return {
    m,
    put: async (k, v, o) => m.set(k, { v, meta: o?.metadata }),
    get: async (k) => m.get(k)?.v ?? null,
    list: async ({ prefix }) => ({ keys: [...m].filter(([k]) => k.startsWith(prefix)).map(([name, x]) => ({ name, metadata: x.meta })) }),
  };
};
const post = (body, h = { "x-game-key": "turma" }) => new Request("http://x/api/room", { method: "POST", headers: h, body: JSON.stringify(body) });
const get = (qs, h = {}) => new Request(`http://x/api/room?${qs}`, { headers: h });
const env = () => ({ GAME_KEY: "turma", FACILITATOR_KEY: "prof", ROOMS: memKv() });
const ok = { room: "abc1", team: "Equipa Azul", scenario: "Prumo", month: 5, months: 24, total: 48 };

test("room scores: key, validation, overwrite per team and ranking", async () => {
  const e = env();
  assert.equal((await route(post(ok, { "x-game-key": "errado" }), e)).status, 401);
  assert.equal((await route(post({ ...ok, room: "a b" }), e)).status, 400);
  assert.equal((await route(post({ ...ok, total: 140 }), e)).status, 400);
  assert.equal(e.ROOMS.m.size, 0);

  await route(post(ok), e);
  await route(post({ ...ok, month: 6, total: 51 }), e); // mesma equipa: substitui
  await route(post({ ...ok, team: "Verde", total: 70, fired: "x" }), e);
  await route(post({ ...ok, room: "OUTRA", team: "Fora", total: 99 }), e);

  const r = await (await route(get("sala=ABC1"), e)).json();
  assert.deepEqual(r.teams.map((t) => [t.team, t.total, t.status]), [["Verde", 70, "fired"], ["Equipa Azul", 51, ""]]);
  assert.equal(r.teams[0].dims, undefined, "o placar público não mostra detalhe");
  assert.equal((await route(get("sala=x"), e)).status, 400);
});

test("console: separate key, decision detail trimmed, room control read by students", async () => {
  const e = env();
  const long = "a".repeat(2000);
  await route(post({ ...ok, detail: { dims: [{ label: "Valor", value: 60 }], decisions: [{ month: 1, moment: 1, title: "O pedido da CEO", summary: long, comm: 4, text: "memorando inteiro" }] } }), e);

  assert.equal((await route(get("sala=ABC1&consola=1", { "x-facilitator-key": "turma" }), e)).status, 401, "o código da turma não abre a consola");
  assert.equal((await route(get("sala=ABC1&consola=1"), { ...e, FACILITATOR_KEY: "" })).status, 503);
  const c = await (await route(get("sala=ABC1&consola=1", { "x-facilitator-key": "prof" }), e)).json();
  const d = c.teams[0].decisions[0];
  assert.equal(d.summary.length, 400);
  assert.equal(d.text, undefined, "o texto do memorando não é guardado");
  assert.equal(c.teams[0].dims[0].value, 60);
  assert.equal(c.ctl.state, "run");

  assert.equal((await route(post({ room: "ABC1", action: "pause" }), e)).status, 401, "alunos não controlam a sala");
  assert.equal((await route(post({ room: "ABC1", action: "explode" }, { "x-facilitator-key": "prof" }), e)).status, 400);
  await route(post({ room: "abc1", action: "pause" }, { "x-facilitator-key": "prof" }), e);
  assert.equal((await (await route(get("sala=ABC1&ctl=1"), e)).json()).state, "pause");
  const board = await (await route(get("sala=ABC1"), e)).json();
  assert.equal(board.teams.length, 1, "a chave de controlo não aparece como equipa");
});
