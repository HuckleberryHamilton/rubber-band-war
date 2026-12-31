// Co-op rooms (lib/coop.js) on /coop: a host opens a room, guests join with
// the code, the host lets each one in, and messages pass between them. The duel socket on /ws keeps working.
import { spawn } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import WebSocket from "ws";

const port = 5300 + Math.floor(Math.random() * 400);
const base = `http://127.0.0.1:${port}`;
const PAGES = "https://huckleberryhamilton.github.io";
let child;

before(async () => {
  child = spawn(process.execPath, ["server.js"], {
    cwd: fileURLToPath(new URL("..", import.meta.url)),
    env: { ...process.env, PORT: String(port), HOST: "127.0.0.1", RBW_PGLITE_DIR: mkdtempSync(join(tmpdir(), "rbw-coop-")), ALLOWED_ORIGINS: PAGES },
    stdio: "ignore",
  });
  for (let i = 0; i < 100; i++) {
    try { await fetch(`${base}/api/health`); return; } catch { await new Promise((r) => setTimeout(r, 100)); }
  }
  throw new Error("server did not start");
});
after(() => { if (child?.exitCode === null) child.kill("SIGKILL"); });

// a socket that keeps every message, with a way to wait for the next of a kind
function client(path = "/coop", origin = PAGES) {
  const ws = new WebSocket(`ws://127.0.0.1:${port}${path}`, { headers: { origin } });
  const got = [];
  const waiters = [];
  ws.on("message", (raw) => {
    const m = JSON.parse(String(raw));
    got.push(m);
    for (const w of [...waiters]) if (w.test(m)) { waiters.splice(waiters.indexOf(w), 1); w.done(m); }
  });
  const open = new Promise((res, rej) => { ws.once("open", res); ws.once("error", rej); });
  return {
    ws, got, open,
    send: (m) => ws.send(JSON.stringify(m)),
    next(t, ms = 3000) {
      const seen = got.find((m) => m.t === t && !m.taken);
      if (seen) { seen.taken = true; return Promise.resolve(seen); }
      return new Promise((res, rej) => {
        const w = { test: (m) => m.t === t, done: (m) => { m.taken = true; clearTimeout(timer); res(m); } };
        const timer = setTimeout(() => { waiters.splice(waiters.indexOf(w), 1); rej(new Error("no " + t)); }, ms);
        waiters.push(w);
      });
    },
    close: () => ws.close(),
  };
}

// a guest asks with the code and the host lets them in
async function joinVia(host, code, name, hello) {
  const g = client(); await g.open;
  g.send({ t: "join", game: "farvoid", code, name, hello });
  await g.next("wait");
  const ask = await host.next("ask");
  host.send({ t: "admit", id: ask.id });
  const room = await g.next("room");
  return { g, room, ask };
}

test("host opens a room, a guest joins, and messages pass both ways", async () => {
  const host = client(); await host.open;
  host.send({ t: "host", game: "farvoid", name: "Ham" });
  const room = await host.next("room");
  assert.match(room.code, /^[a-z2-9]{6}$/);
  assert.equal(room.slot, 0);

  const guest = client(); await guest.open;
  guest.send({ t: "join", game: "farvoid", code: room.code.toUpperCase(), name: "Rae", hello: { kit: { gun: 3 } } });
  assert.equal((await guest.next("wait")).host, "Ham");
  const ask = await host.next("ask");
  assert.equal(ask.name, "Rae");
  // nothing reaches a guest before the host lets them in
  host.send({ t: "state", s: { early: 1 } });
  await assert.rejects(guest.next("state", 300));
  host.send({ t: "admit", id: ask.id });
  const mine = await guest.next("room");
  assert.equal(mine.slot, 1);
  assert.equal(mine.host, "Ham");
  const joined = await host.next("joined");
  assert.deepEqual([joined.slot, joined.name, joined.hello.kit.gun], [1, "Rae", 3]);

  host.send({ t: "state", s: { clock: 1.5 } });
  assert.equal((await guest.next("state")).s.clock, 1.5);
  guest.send({ t: "in", x: 0.5, z: -1 });
  const input = await host.next("in");
  assert.deepEqual([input.slot, input.x, input.z], [1, 0.5, -1]);
  guest.send({ t: "cmd", c: { do: "act" } });
  assert.equal((await host.next("cmd")).c.do, "act");
  host.send({ t: "to", slot: 1, m: { say: "hi" } });
  assert.equal((await guest.next("to")).m.say, "hi");

  // a guest cannot send state to others
  const { g: third, room: r3 } = await joinVia(host, room.code, "Jo");
  assert.equal(r3.slot, 2);
  guest.send({ t: "state", s: { fake: 1 } });
  await assert.rejects(third.next("state", 400));

  guest.send({ t: "leave" });
  assert.equal((await host.next("left")).slot, 1);
  host.send({ t: "leave" });
  assert.equal((await third.next("closed")).t, "closed");
  for (const c of [host, guest, third]) c.close();
});

test("a room holds four players and wrong codes are refused", async () => {
  const host = client(); await host.open;
  host.send({ t: "host", game: "farvoid", name: "H" });
  const { code } = await host.next("room");
  const gs = [];
  for (let i = 0; i < 3; i++) { const { g, room } = await joinVia(host, code, "G" + i); assert.equal(room.slot, i + 1); gs.push(g); }
  const late = client(); await late.open;
  late.send({ t: "join", game: "farvoid", code, name: "Late" });
  assert.equal((await late.next("error")).code, "full");
  late.send({ t: "join", game: "farvoid", code: "zzzzzz" === code ? "yyyyyy" : "zzzzzz", name: "X" });
  assert.equal((await late.next("error")).code, "none");
  for (const c of [host, late, ...gs]) c.close();
});

test("a dropped guest can come back with its token", async () => {
  const host = client(); await host.open;
  host.send({ t: "host", game: "farvoid", name: "H" });
  const { code } = await host.next("room");
  const { g, room: { token } } = await joinVia(host, code, "G");
  g.ws.terminate();
  assert.equal((await host.next("away")).slot, 1);
  const g2 = client(); await g2.open;
  g2.send({ t: "resume", token });
  assert.equal((await g2.next("room")).slot, 1);
  assert.equal((await host.next("back")).slot, 1);
  host.send({ t: "state", s: { n: 2 } });
  assert.equal((await g2.next("state")).s.n, 2);
  for (const c of [host, g2]) c.close();
});

test("other pages may not open a co-op socket, and /ws still serves duels", async () => {
  const bad = client("/coop", "https://evil.example");
  await assert.rejects(bad.open);
  const duel = new WebSocket(`ws://127.0.0.1:${port}/ws`, { headers: { origin: PAGES } });
  await new Promise((res, rej) => { duel.once("open", res); duel.once("error", rej); });
  const reply = new Promise((res) => duel.once("message", (raw) => res(JSON.parse(String(raw)))));
  duel.send(JSON.stringify({ op: "hello", nonce: 1, gear: {} }));
  const r = await reply;
  assert.equal(r.nonce, 1);
  assert.ok(r.token);
  duel.close();
  const other = new WebSocket(`ws://127.0.0.1:${port}/nope`, { headers: { origin: PAGES } });
  await assert.rejects(new Promise((res, rej) => { other.once("open", res); other.once("error", rej); }));
  const h = await (await fetch(`${base}/api/health`)).json();
  assert.equal(typeof h.coop.rooms, "number");
});

test("the host can say no, and a guest who gives up is taken off the list", async () => {
  const host = client(); await host.open;
  host.send({ t: "host", game: "farvoid", name: "H" });
  const { code } = await host.next("room");
  const g = client(); await g.open;
  g.send({ t: "join", game: "farvoid", code, name: "Stranger" });
  await g.next("wait");
  const ask = await host.next("ask");
  host.send({ t: "deny", id: ask.id });
  assert.equal((await g.next("error")).code, "denied");
  // a second ask, then the guest closes the page before an answer
  const g2 = client(); await g2.open;
  g2.send({ t: "join", game: "farvoid", code, name: "Quitter" });
  const ask2 = await host.next("ask");
  g2.ws.terminate();
  assert.equal((await host.next("askGone")).id, ask2.id);
  host.send({ t: "admit", id: ask2.id }); // too late: nothing happens
  await assert.rejects(host.next("joined", 300));
  // a waiting guest cannot send controls to the host
  const g3 = client(); await g3.open;
  g3.send({ t: "join", game: "farvoid", code, name: "Pushy" });
  await g3.next("wait");
  g3.send({ t: "in", x: 1, z: 1 });
  await assert.rejects(host.next("in", 300));
  for (const c of [host, g, g3]) c.close();
});

test("The Last Tower Lite has rooms of its own, and one game's code does not open another's", async () => {
  const host = client(); await host.open;
  host.send({ t: "host", game: "lasttower", name: "Keeper" });
  const room = await host.next("room");
  assert.equal(room.game, "lasttower");
  const g = client(); await g.open;
  g.send({ t: "join", game: "farvoid", code: room.code, name: "Lost" });
  assert.equal((await g.next("error")).code, "none");
  g.send({ t: "join", game: "lasttower", code: room.code, name: "Pal", hello: { cls: "mage" } });
  host.send({ t: "admit", id: (await host.next("ask")).id });
  assert.equal((await g.next("room")).slot, 1);
  assert.equal((await host.next("joined")).hello.cls, "mage");
  for (const c of [host, g]) c.close();
});
