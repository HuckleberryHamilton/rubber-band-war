// The duel server behind a tunnel: the game page on GitHub Pages calls it from
// another address, so it answers allowed pages with CORS headers and refuses
// others, on /api/duel and on the WebSocket. Also the health answer the
// Windows updater reads, and the clean stop it asks for.
import { spawn } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import WebSocket from "ws";

const port = 4900 + Math.floor(Math.random() * 400);
const base = `http://127.0.0.1:${port}`;
const PAGES = "https://huckleberryhamilton.github.io";
const stopFile = join(mkdtempSync(join(tmpdir(), "rbw-stop-")), "stop.request");
let child;

before(async () => {
  child = spawn(process.execPath, ["server.js"], {
    cwd: fileURLToPath(new URL("..", import.meta.url)),
    env: {
      ...process.env,
      PORT: String(port),
      HOST: "127.0.0.1",
      RBW_PGLITE_DIR: mkdtempSync(join(tmpdir(), "rbw-cors-")),
      ALLOWED_ORIGINS: `${PAGES},https://*.trycloudflare.com`,
      RBW_BUILD: "abc123def456",
      STOP_FILE: stopFile,
    },
    stdio: "ignore",
  });
  for (let i = 0; i < 100; i++) {
    try { await fetch(`${base}/api/health`); return; } catch { await new Promise((r) => setTimeout(r, 100)); }
  }
  throw new Error("server did not start");
});
after(() => { if (child?.exitCode === null) child.kill("SIGKILL"); });

const duel = (origin, body = { op: "hello" }) => fetch(`${base}/api/duel`, {
  method: "POST",
  headers: { "content-type": "application/json", ...(origin ? { origin } : {}) },
  body: JSON.stringify(body),
});

test("health says which game and version is running", async () => {
  const h = await (await fetch(`${base}/api/health`)).json();
  assert.equal(h.ok, true);
  assert.equal(h.app, "rubber-band-war");
  assert.equal(h.build, "abc123def456");
  assert.equal(h.pid, child.pid);
});

test("the GitHub Pages page may call /api/duel from its own address", async () => {
  const pre = await fetch(`${base}/api/duel`, { method: "OPTIONS", headers: { origin: PAGES, "access-control-request-method": "POST", "access-control-request-headers": "content-type" } });
  assert.equal(pre.status, 204);
  assert.equal(pre.headers.get("access-control-allow-origin"), PAGES);
  assert.match(pre.headers.get("access-control-allow-headers"), /content-type/);
  const r = await duel(PAGES);
  assert.equal(r.status, 200);
  assert.equal(r.headers.get("access-control-allow-origin"), PAGES);
  assert.equal((await r.json()).ok, true);
  const t = await duel("https://crow-lantern.trycloudflare.com");
  assert.equal(t.status, 200, "a page served through the tunnel itself");
  assert.equal((await duel(null)).status, 200, "no Origin header (not a browser page)");
});

test("other pages are refused", async () => {
  const r = await duel("https://evil.example");
  assert.equal(r.status, 403);
  assert.equal(r.headers.get("access-control-allow-origin"), null);
  const pre = await fetch(`${base}/api/duel`, { method: "OPTIONS", headers: { origin: "https://evil.example" } });
  assert.equal(pre.status, 403);
});

const socket = (origin) => new Promise((resolve) => {
  const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`, origin ? { origin } : {});
  ws.once("open", () => { ws.close(); resolve("open"); });
  ws.once("unexpected-response", (_req, res) => resolve(res.statusCode));
  ws.once("error", () => resolve("error"));
});

test("the WebSocket checks the page too", async () => {
  assert.equal(await socket(PAGES), "open");
  assert.equal(await socket("https://crow-lantern.trycloudflare.com"), "open");
  assert.equal(await socket(null), "open");
  assert.equal(await socket("https://evil.example"), 401);
});

test("the stop file stops the server cleanly", async () => {
  const exited = new Promise((r) => child.once("exit", (code) => r(code)));
  writeFileSync(stopFile, "stop");
  assert.equal(await Promise.race([exited, new Promise((r) => setTimeout(() => r("still running"), 6000))]), 0);
});
