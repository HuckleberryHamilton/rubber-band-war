// The Windows kit (WINDOWSSERV/ops). Plain Node, so it is tested here too.
// The end-to-end test runs the real supervisor and updater against a tiny
// stand-in game in a scratch git repo. It needs git and runs on Linux and
// macOS only (the Windows PC runs this file too, and skips that part).
import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync, unlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadEnvFile, health, npmCli, layout, shortId } from "../WINDOWSSERV/ops/common.mjs";
import { findTunnelUrl, parseRepo, tunnelConfig, publishPlayLink, playLinkDoc, patience, TOKEN_PLACEHOLDER } from "../WINDOWSSERV/ops/tunnel.mjs";

const here = fileURLToPath(new URL("..", import.meta.url));
const ops = path.join(here, "WINDOWSSERV", "ops");

test("rubber.env parses KEY=value lines and ignores comments", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "rbw-env-"));
  const f = path.join(dir, "rubber.env");
  writeFileSync(f, "\uFEFF# note\r\nPORT=8390\r\n\r\nALLOWED_ORIGINS=https://a.example,https://*.trycloudflare.com\r\nRBW_PGLITE_DIR=C:\\RubberBandWar\\data\r\nEMPTY=\r\n");
  const e = loadEnvFile(f);
  assert.equal(e.PORT, "8390");
  assert.equal(e.ALLOWED_ORIGINS, "https://a.example,https://*.trycloudflare.com");
  assert.equal(e.RBW_PGLITE_DIR, "C:\\RubberBandWar\\data");
  assert.equal(e.EMPTY, "");
  assert.equal(Object.keys(e).length, 4);
  rmSync(dir, { recursive: true, force: true });
});

test("the kit uses its own folder and finds npm without a shell", () => {
  const L = layout({ RBW_HOME: path.join(tmpdir(), "rbw-home") });
  assert.equal(L.app, path.join(tmpdir(), "rbw-home", "app"));
  assert.equal(path.basename(L.conf), "rubber.env");
  assert.ok(npmCli(), "npm-cli.js is found next to node");
  assert.equal(shortId("0123456789abcdef0123"), "0123456789ab");
});

test("health only counts this game, not another program on the port", async (t) => {
  let body = { ok: true, app: "somethingwicked" };
  const srv = http.createServer((req, res) => { res.setHeader("content-type", "application/json"); res.end(JSON.stringify(req.url === "/api/health" ? body : {})); });
  await new Promise((r) => srv.listen(0, "127.0.0.1", r));
  t.after(() => srv.close());
  const port = srv.address().port;
  assert.equal(await health(port), null);
  body = { ok: true, app: "rubber-band-war", build: "abc", pid: 1 };
  assert.equal((await health(port)).build, "abc");
  assert.equal(await health(1), null, "nothing listening");
});

test("tunnel: address, repo and settings", () => {
  assert.equal(findTunnelUrl("INF |  https://Crow-Lantern-Hollow.trycloudflare.com   |"), "https://crow-lantern-hollow.trycloudflare.com");
  assert.equal(findTunnelUrl('ERR Post "https://api.trycloudflare.com/tunnel": EOF'), null);
  assert.equal(parseRepo("https://github.com/HuckleberryHamilton/rubber-band-war.git"), "HuckleberryHamilton/rubber-band-war");
  const c = tunnelConfig({ RBW_REPO: "https://github.com/o/rubber-band-war", PLAYLINK_TOKEN: TOKEN_PLACEHOLDER });
  assert.deepEqual([c.port, c.repo, c.branch, c.token], [8390, "o/rubber-band-war", "play-link", ""], "own port; the placeholder is not a token");
  assert.equal(tunnelConfig({ PLAYLINK_REPO: "a/b", RBW_REPO: "https://github.com/c/d" }).repo, "a/b");
  assert.equal(patience("up", 0), 15);
  assert.equal(patience("down", 5), 24);
});

test("tunnel: the play link is written as one commit on its own branch, and only when it changed", async () => {
  const gh = { ref: null, doc: null, calls: [] };
  const reply = (status, j) => ({ status, ok: status < 300, json: async () => j });
  const f = async (url, init = {}) => {
    const method = init.method || "GET";
    const p = new URL(url).pathname.replace("/repos/o/r", "");
    gh.calls.push(`${method} ${p}`);
    assert.equal(init.headers.Authorization, "Bearer tok_123");
    const body = init.body ? JSON.parse(init.body) : null;
    if (method === "GET" && p === "/git/ref/heads/play-link") return gh.ref ? reply(200, { object: { sha: gh.ref } }) : reply(404, {});
    if (method === "GET" && p === "/contents/server.json") return gh.doc ? reply(200, { content: Buffer.from(gh.doc).toString("base64") }) : reply(404, {});
    if (method === "POST" && p === "/git/trees") { gh.pending = body.tree.find((e) => e.path === "server.json").content; return reply(201, { sha: "tree1" }); }
    if (method === "POST" && p === "/git/commits") return reply(201, { sha: "c" + gh.calls.length });
    if ((method === "POST" && p === "/git/refs") || (method === "PATCH" && p === "/git/refs/heads/play-link")) { gh.ref = "c"; gh.doc = gh.pending; return reply(method === "POST" ? 201 : 200, {}); }
    return reply(500, { message: "unexpected " + method + " " + p });
  };
  const doc = playLinkDoc("https://one-two.trycloudflare.com", "abc", new Date("2026-12-24T00:00:00Z"));
  assert.deepEqual(await publishPlayLink({ token: "tok_123", repo: "o/r", branch: "play-link", doc, fetch: f }), { changed: true });
  assert.ok(gh.calls.includes("POST /git/refs"), "the branch is created");
  assert.equal(JSON.parse(gh.doc).url, "https://one-two.trycloudflare.com");
  gh.calls.length = 0;
  assert.deepEqual(await publishPlayLink({ token: "tok_123", repo: "o/r", branch: "play-link", doc, fetch: f }), { changed: false });
  assert.ok(!gh.calls.some((c) => c.startsWith("POST")), "same address: nothing written");
  const next = playLinkDoc("https://three-four.trycloudflare.com", "abc");
  assert.deepEqual(await publishPlayLink({ token: "tok_123", repo: "o/r", branch: "play-link", doc: next, fetch: f }), { changed: true });
  assert.ok(gh.calls.includes("PATCH /git/refs/heads/play-link"));
  assert.ok(!gh.calls.some((c) => c.includes("heads/main")), "main is never touched");
});

// ---------------------------------------------------------------------------
// supervise.mjs + update.mjs end to end

const have = (cmd) => spawnSync(cmd, ["--version"]).status === 0;

const LOCK = (v) => JSON.stringify({ name: "stand-in", version: v, lockfileVersion: 3, requires: true, packages: { "": { name: "stand-in", version: v } } }, null, 2) + "\n";
const PKG = (v) => JSON.stringify({ name: "stand-in", version: v, private: true, type: "module", scripts: { "test:server": "node check.js" } }, null, 2) + "\n";
const SERVER = (tag) => `import http from "node:http"; import fs from "node:fs";
// ${tag}
if (fs.existsSync("CRASH")) process.exit(1);
const s = http.createServer((req, res) => { res.setHeader("content-type", "application/json");
  res.end(JSON.stringify({ ok: true, app: "rubber-band-war", build: process.env.RBW_BUILD, pid: process.pid, data: process.env.RBW_PGLITE_DIR, token: process.env.PLAYLINK_TOKEN || null })); });
s.listen(+process.env.PORT, "127.0.0.1");
setInterval(() => { if (process.env.STOP_FILE && fs.existsSync(process.env.STOP_FILE)) { s.close(); process.exit(0); } }, 200);
`;

test("supervisor + updater: good pushes go live, bad ones never do or are rolled back", { timeout: 240000 }, async (t) => {
  if (process.platform === "win32" || !have("git")) return t.skip("needs git, on Linux or macOS");
  const root = mkdtempSync(path.join(tmpdir(), "rbw-upd-"));
  const work = path.join(root, "work"), origin = path.join(root, "origin.git"), home = path.join(root, "home"), app = path.join(home, "app");
  const port = 27000 + Math.floor(Math.random() * 2000);
  /** @type {import('node:child_process').ChildProcess|null} */
  let sup = null;
  t.after(async () => {
    try { mkdirSync(path.join(home, "state"), { recursive: true }); writeFileSync(path.join(home, "state", "halt"), ""); writeFileSync(path.join(home, "state", "stop.request"), "stop"); } catch { /* gone */ }
    await new Promise((r) => setTimeout(r, 600));
    try { sup?.kill("SIGKILL"); } catch { /* gone */ }
    rmSync(root, { recursive: true, force: true });
  });
  const git = (cwd, ...a) => {
    const r = spawnSync("git", ["-c", "user.email=t@example.invalid", "-c", "user.name=t", "-c", "init.defaultBranch=main", ...a], { cwd, encoding: "utf8" });
    assert.equal(r.status, 0, `git ${a.join(" ")}: ${r.stderr}`);
    return r.stdout.trim();
  };
  const put = (rel, text) => { mkdirSync(path.dirname(path.join(work, rel)), { recursive: true }); writeFileSync(path.join(work, rel), text); };
  const push = (msg) => { git(work, "add", "-A"); git(work, "commit", "-qm", msg); git(work, "push", "-q", "origin", "HEAD:main"); return git(work, "rev-parse", "HEAD"); };

  mkdirSync(work);
  mkdirSync(home);
  git(root, "init", "-q", "--bare", origin);
  git(work, "init", "-q");
  put("server.js", SERVER("v1"));
  put("check.js", 'import fs from "node:fs"; if (fs.existsSync("FAIL_TESTS")) { console.error("told to fail"); process.exit(1); }\n');
  put("package.json", PKG("1.0.0"));
  put("package-lock.json", LOCK("1.0.0"));
  git(work, "remote", "add", "origin", origin);
  const first = push("first");
  git(root, "clone", "-q", "--branch", "main", origin, app);
  writeFileSync(path.join(home, "rubber.env"), `PORT=${port}\r\nRBW_BRANCH=main\r\nPLAYLINK_TOKEN=secret-token\r\n`);

  /** @type {Record<string, string|undefined>} */
  const env = { ...process.env, RBW_HOME: home, RBW_HEALTH_WAIT: "10" };
  delete env.NODE_TEST_CONTEXT;
  delete env.SKIP_TESTS;
  sup = spawn(process.execPath, [path.join(ops, "supervise.mjs")], { env, stdio: "ignore" });
  const update = () => spawnSync(process.execPath, [path.join(ops, "update.mjs")], { env, encoding: "utf8", timeout: 120000 });
  const h = async () => { for (let i = 0; i < 100; i++) { const r = await health(port, 500); if (r) return r; await new Promise((res) => setTimeout(res, 100)); } return null; };
  const live = () => git(app, "rev-parse", "HEAD");
  const log = () => readFileSync(path.join(home, "state", "update.log"), "utf8");

  const h0 = await h();
  assert.ok(h0, "the supervisor started the game");
  assert.equal(h0.build, shortId(first));
  assert.equal(h0.data, path.join(home, "data"), "the database lives outside the app folder");
  assert.equal(h0.token, null, "the game never sees the GitHub token");

  // 1. a good push: tested, live, restarted
  put("server.js", SERVER("v2"));
  const second = push("v2");
  let r = update();
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.equal(live(), second);
  const h1 = await h();
  assert.equal(h1.build, shortId(second));
  assert.notEqual(h1.pid, h0.pid, "restarted");
  assert.equal(existsSync(path.join(home, "state", "stage")), false, "staging copy cleaned up");
  assert.equal(update().status, 0, "nothing new: nothing happens");
  assert.equal((await h()).pid, h1.pid);

  // 2. a push whose tests fail never touches the live copy
  put("FAIL_TESTS", "yes");
  const broken = push("broken tests");
  r = update();
  assert.equal(r.status, 1);
  assert.equal(live(), second);
  assert.equal((await h()).pid, h1.pid, "and the game was not restarted");
  assert.equal(readFileSync(path.join(home, "state", "bad-commit"), "utf8").trim(), broken);
  assert.match(readFileSync(path.join(home, "state", "test.log"), "utf8"), /told to fail/);
  assert.equal(update().status, 0, "the same broken commit is not retried");

  // 3. new packages: the game is held down while npm ci runs, then comes back
  unlinkSync(path.join(work, "FAIL_TESTS"));
  put("package.json", PKG("1.0.1"));
  put("package-lock.json", LOCK("1.0.1"));
  const pkgs = push("new packages");
  r = update();
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.equal(live(), pkgs);
  assert.equal((await h()).build, shortId(pkgs));
  assert.match(log(), /new packages installed/);
  assert.equal(existsSync(path.join(home, "state", "hold")), false, "the hold is lifted");
  assert.equal(existsSync(path.join(home, "state", "bad-commit")), false, "a good push clears the warning");

  // 4. passes its tests but will not start: the last good version is put back
  put("CRASH", "yes");
  const crash = push("crashes at start");
  r = update();
  assert.equal(r.status, 1, r.stdout + r.stderr);
  assert.equal(live(), pkgs, "back on the last good commit");
  const h4 = await h();
  assert.ok(h4, "the old version is running again");
  assert.equal(h4.build, shortId(pkgs));
  assert.equal(readFileSync(path.join(home, "state", "bad-commit"), "utf8").trim(), crash);
  assert.match(log(), /Putting .* back/);
});
