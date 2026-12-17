import { test } from "node:test";
import assert from "node:assert/strict";
import { postScore, getBoard } from "../functions/api/room.js";

const kv = () => {
  const m = new Map();
  return {
    m,
    put: async (k, v, o) => m.set(k, o.metadata),
    list: async ({ prefix }) => ({ keys: [...m].filter(([k]) => k.startsWith(prefix)).map(([name, metadata]) => ({ name, metadata })) }),
  };
};
const post = (body, key = "turma") => new Request("http://x/api/room", { method: "POST", headers: { "x-game-key": key }, body: JSON.stringify(body) });
const env = () => ({ GAME_KEY: "turma", ROOMS: kv() });
const ok = { room: "abc1", team: "Equipa Azul", scenario: "Prumo", month: 5, months: 24, total: 48 };

test("room scores: key, validation, overwrite per team and ranking", async () => {
  const e = env();
  assert.equal((await postScore(post(ok, "errado"), e)).status, 401);
  assert.equal((await postScore(post({ ...ok, room: "a b" }), e)).status, 400);
  assert.equal((await postScore(post({ ...ok, total: 140 }), e)).status, 400);
  assert.equal(e.ROOMS.m.size, 0);

  await postScore(post(ok), e);
  await postScore(post({ ...ok, month: 6, total: 51 }), e); // mesma equipa: substitui
  await postScore(post({ ...ok, team: "Verde", total: 70, fired: "x" }), e);
  await postScore(post({ ...ok, room: "OUTRA", team: "Fora", total: 99 }), e);

  const r = await (await getBoard(new Request("http://x/api/room?sala=ABC1"), e)).json();
  assert.deepEqual(r.teams.map((t) => [t.team, t.total, t.status]), [["Verde", 70, "fired"], ["Equipa Azul", 51, ""]]);
  assert.equal((await getBoard(new Request("http://x/api/room?sala=x"), e)).status, 400);
});
