import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import assert from "node:assert/strict";

process.env.RBW_PGLITE_DIR = mkdtempSync(join(tmpdir(), "rbw-duel-"));
process.env.RBW_AWAY_MS = "400";
process.env.RBW_GRACE_MS = "900";
const { handleOp, KO_WINDOW_MS, GRACE_MS, AWAY_AFTER_MS } = await import("../lib/duel.js");

async function hello(name, col = "pink") {
  const r = await handleOp({ op: "hello", gear: { name, col, hat: "headband", band: "classic" } });
  assert.equal(r.ok, true);
  return r.token;
}

async function op(token, body) {
  return handleOp({ token, ...body });
}

test("private duel pairs by code and rejects a third player", async () => {
  const a = await hello("Ann", "pink");
  const b = await hello("Ben", "mint");
  const c = await hello("Cat", "blue");
  const host = await op(a, { op: "host" });
  assert.equal(host.ok, true);
  assert.match(host.room.code, /^[a-z0-9]{4}$/);
  const join = await op(b, { op: "join", code: host.room.code });
  assert.equal(join.ok, true);
  assert.equal(join.room.status, "playing");
  assert.equal(join.room.foe.name, "Ann");
  const third = await op(c, { op: "join", code: host.room.code });
  assert.equal(third.ok, false);
  assert.equal(third.full, true);
  assert.match(third.error, /two players/);
});

test("quick match pairs two waiting players", async () => {
  const a = await hello("Q1", "orange");
  const b = await hello("Q2", "yellow");
  const first = await op(a, { op: "quick" });
  assert.equal(first.room.status, "waiting");
  const second = await op(b, { op: "quick" });
  assert.equal(second.ok, true);
  assert.equal(second.room.status, "playing");
  assert.equal(second.room.code, first.room.code);
  const hostView = await op(a, { op: "poll" });
  assert.equal(hostView.room.status, "playing");
  assert.equal(hostView.room.foe.name, "Q2");
});

test("shots are all delivered, including more than seven", async () => {
  const a = await hello("S1");
  const b = await hello("S2", "mint");
  const host = await op(a, { op: "host" });
  await op(b, { op: "join", code: host.room.code });
  for (let i = 0; i < 12; i++) {
    const sent = await op(a, { op: "shot", shot: { round: 1, x0: 180 + i, tx: 200, p: 0.7, k: "classic" } });
    assert.equal(sent.ok, true);
  }
  const view = await op(b, { op: "poll" });
  const shots = view.room.shots.filter((s) => s.from === 0);
  assert.equal(shots.length, 12);
  assert.deepEqual(shots.map((s) => s.x0), [180, 181, 182, 183, 184, 185, 186, 187, 188, 189, 190, 191]);
});

test("cover damage syncs downward for both players", async () => {
  const a = await hello("C1");
  const b = await hello("C2", "mint");
  const host = await op(a, { op: "host" });
  await op(b, { op: "join", code: host.room.code });
  await op(a, { op: "state", state: { m: 1, r: 1, h: 0, x: 200, c: [2, 4, 4, 4, 3] } });
  const view = await op(b, { op: "poll" });
  assert.equal(view.room.covers[0], 2);
  await op(b, { op: "state", state: { m: 1, r: 1, h: 0, x: 210, c: [2, 1, 4, 4, 3] } });
  const again = await op(a, { op: "poll" });
  assert.equal(again.room.covers[1], 1);
});

test("boost spawn and pickup stay shared", async () => {
  const a = await hello("B1");
  const b = await hello("B2", "mint");
  const host = await op(a, { op: "host" });
  const joined = await op(b, { op: "join", code: host.room.code });
  const playAt = joined.room.playAt;
  let seenA, seenB;
  for (let i = 0; i < 20; i++) {
    await new Promise((r) => setTimeout(r, 400));
    seenA = await op(a, { op: "poll" });
    seenB = await op(b, { op: "poll" });
    if (seenA.room.boost && Date.now() >= playAt + 5000) break;
  }
  assert.ok(seenA.room.boost, "host should see the boost");
  assert.equal(seenA.room.boost.n, seenB.room.boost.n);
  assert.equal(seenA.room.boost.kind, seenB.room.boost.kind);
  assert.equal(seenA.room.boost.x, seenB.room.boost.x);
  const n = seenA.room.boost.n;
  await op(a, { op: "boost", n });
  const afterA = await op(a, { op: "poll" });
  const afterB = await op(b, { op: "poll" });
  assert.equal(afterA.room.boost, null);
  assert.equal(afterB.room.boost, null);
  const taken = afterB.room.events.find((e) => e.type === "boostTaken");
  assert.ok(taken);
  assert.equal(taken.slot, 0);
});

test("double KO is a draw and both clients see the same score", async () => {
  const a = await hello("D1");
  const b = await hello("D2", "mint");
  const host = await op(a, { op: "host" });
  await op(b, { op: "join", code: host.room.code });
  await op(a, { op: "ko", round: 1 });
  await new Promise((r) => setTimeout(r, 40));
  await op(b, { op: "ko", round: 1 });
  await new Promise((r) => setTimeout(r, KO_WINDOW_MS + 30));
  const va = await op(a, { op: "poll" });
  const vb = await op(b, { op: "poll" });
  assert.equal(va.room.lastResult.draw, true);
  assert.equal(vb.room.lastResult.draw, true);
  assert.deepEqual(va.room.slotWins, [0, 0]);
  assert.deepEqual(vb.room.slotWins, [0, 0]);
  assert.deepEqual(va.room.wins, [0, 0]);
  assert.deepEqual(vb.room.wins, [0, 0]);
});

test("a later double KO cannot crown both players", async () => {
  const a = await hello("E1");
  const b = await hello("E2", "mint");
  const host = await op(a, { op: "host" });
  await op(b, { op: "join", code: host.room.code });
  await op(b, { op: "ko", round: 1 });
  await new Promise((r) => setTimeout(r, KO_WINDOW_MS + 40));
  let va = await op(a, { op: "poll" });
  assert.deepEqual(va.room.slotWins, [1, 0]);
  await op(a, { op: "next" });
  va = await op(a, { op: "poll" });
  const round = va.room.round;
  await op(a, { op: "ko", round });
  await op(b, { op: "ko", round });
  await new Promise((r) => setTimeout(r, KO_WINDOW_MS + 40));
  va = await op(a, { op: "poll" });
  const vb = await op(b, { op: "poll" });
  assert.equal(va.room.lastResult.draw, true);
  assert.deepEqual(va.room.wins, [1, 0]);
  assert.deepEqual(vb.room.wins, [0, 1]);
  assert.equal(va.room.lastResult.matchOver, false);
  assert.notEqual(va.room.wins[0] > va.room.wins[1] && vb.room.wins[0] > vb.room.wins[1], true);
});

test("rematch starts a new match only after both players agree", async () => {
  const a = await hello("R1");
  const b = await hello("R2", "mint");
  const host = await op(a, { op: "host" });
  await op(b, { op: "join", code: host.room.code });
  await op(a, { op: "rematch" });
  let vb = await op(b, { op: "poll" });
  assert.equal(vb.room.match, 1);
  assert.ok(vb.room.events.some((e) => e.type === "wantRematch"));
  await op(b, { op: "rematch" });
  const va = await op(a, { op: "poll" });
  vb = await op(b, { op: "poll" });
  assert.equal(va.room.match, 2);
  assert.equal(vb.room.match, 2);
  assert.deepEqual(va.room.wins, [0, 0]);
});

test("disconnect marks the rival away, then reconnect restores the duel", async () => {
  const a = await hello("K1");
  const b = await hello("K2", "mint");
  const host = await op(a, { op: "host" });
  await op(b, { op: "join", code: host.room.code });
  await new Promise((r) => setTimeout(r, AWAY_AFTER_MS + 150));
  const away = await op(a, { op: "poll" });
  assert.equal(away.room.foeAway, true);
  const back = await op(b, { op: "resume" });
  assert.equal(back.room.foeAway, false);
  assert.equal(back.room.status, "playing");
  const hostSees = await op(a, { op: "poll" });
  assert.equal(hostSees.room.foeAway, false);
});

test("a rival who stays gone past the grace period ends the duel", async () => {
  const a = await hello("G1");
  const b = await hello("G2", "mint");
  const host = await op(a, { op: "host" });
  await op(b, { op: "join", code: host.room.code });
  await new Promise((r) => setTimeout(r, AWAY_AFTER_MS + GRACE_MS + 200));
  const end = await op(a, { op: "poll" });
  assert.equal(end.room.status, "closed");
});

test("quick match skips a player who has left", async () => {
  const ghost = await hello("Ghost");
  const real = await hello("Real", "mint");
  const old = await op(ghost, { op: "quick" });
  await new Promise((r) => setTimeout(r, AWAY_AFTER_MS + 100));
  const mine = await op(real, { op: "quick" });
  assert.equal(mine.room.status, "waiting");
  assert.notEqual(mine.room.code, old.room.code);
  await op(real, { op: "leave" });
});

test("quick match still finds a player who keeps checking in", async () => {
  const a = await hello("Patient");
  const b = await hello("Late", "mint");
  const first = await op(a, { op: "quick" });
  const until = Date.now() + AWAY_AFTER_MS * 2;
  while (Date.now() < until) {
    await new Promise((r) => setTimeout(r, 80));
    await op(a, { op: "poll" });
  }
  const second = await op(b, { op: "quick" });
  assert.equal(second.room.status, "playing");
  assert.equal(second.room.code, first.room.code);
});

test("searching twice leaves only one room to match with", async () => {
  const a = await hello("Twice");
  const b = await hello("Once", "mint");
  await op(a, { op: "quick" });
  const latest = await op(a, { op: "quick" });
  const match = await op(b, { op: "quick" });
  assert.equal(match.room.code, latest.room.code);
  assert.equal((await op(a, { op: "poll" })).room.status, "playing");
});
