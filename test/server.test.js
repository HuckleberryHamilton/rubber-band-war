import { spawn } from "node:child_process";
import { mkdtempSync } from "node:fs";
import net from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import WebSocket from "ws";

const port = 4300 + Math.floor(Math.random() * 500);
const base = `http://127.0.0.1:${port}`;
let child;

before(async () => {
  child = spawn(process.execPath, ["server.js"], {
    cwd: fileURLToPath(new URL("..", import.meta.url)),
    env: { ...process.env, PORT: String(port), HOST: "127.0.0.1", RBW_PGLITE_DIR: mkdtempSync(join(tmpdir(), "rbw-server-")) },
    stdio: "ignore",
  });
  for (let i = 0; i < 100; i++) {
    try { await fetch(`${base}/api/health`); return; } catch { await new Promise((r) => setTimeout(r, 100)); }
  }
  throw new Error("server did not start");
});
after(() => { child?.kill("SIGKILL"); });

// fetch tidies odd addresses, so send them exactly as written.
const rawGet = (path) => new Promise((resolve, reject) => {
  let out = "";
  const s = net.connect(port, "127.0.0.1", () => s.write(`GET ${path} HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n`));
  s.on("data", (d) => { out += d; });
  s.on("close", () => resolve(out.split("\r\n")[0]));
  s.on("error", reject);
});
const openSocket = () => new Promise((resolve, reject) => {
  const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
  ws.once("open", () => resolve(ws));
  ws.once("error", reject);
});
async function stillUp() {
  await new Promise((r) => setTimeout(r, 200));
  assert.equal(child.exitCode, null, "the server should still be running");
  assert.equal((await fetch(`${base}/api/health`)).status, 200);
}

test("odd addresses get a 400 and the server stays up", async () => {
  for (const path of ["/%", "/%E0%A4%A", "//"]) {
    assert.match(await rawGet(path), / 400 /, path);
    await stillUp();
  }
  assert.equal((await fetch(`${base}/`)).status, 200);
});

test("a malformed WebSocket frame only closes that socket", async () => {
  const other = await openSocket();
  const bad = await openSocket();
  bad.on("error", () => {});
  const closed = new Promise((r) => bad.once("close", r));
  bad._socket.write(Buffer.from([0xff, 0xff, 0xff, 0xff]));
  await closed;
  await stillUp();
  const reply = new Promise((r) => other.once("message", (d) => r(JSON.parse(String(d)))));
  other.send(JSON.stringify({ op: "hello", nonce: 1 }));
  assert.equal((await reply).ok, true);
  other.close();
});

test("messages that are not objects get an error reply", async () => {
  const ws = await openSocket();
  for (const text of ["null", "5", "not json"]) {
    const reply = new Promise((r) => ws.once("message", (d) => r(JSON.parse(String(d)))));
    ws.send(text);
    assert.equal((await reply).ok, false, text);
  }
  ws.close();
  await stillUp();
});

test("oversized requests are refused", async () => {
  const r = await fetch(`${base}/api/duel`, { method: "POST", body: "x".repeat(20_000) });
  assert.equal(r.status, 413);
  await stillUp();
});
