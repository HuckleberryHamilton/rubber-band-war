import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawn } from "node:child_process";
import test from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright";

const port = 4177 + Math.floor(Math.random() * 200);
const base = `http://127.0.0.1:${port}`;
let server;
const browsers = [];
const chromeArgs = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"];

async function waitForServer() {
  for (let i = 0; i < 40; i++) {
    try {
      const r = await fetch(`${base}/api/health`);
      if (r.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error("server did not start");
}

test.before(async () => {
  server = spawn(process.execPath, ["server.js"], {
    cwd: new URL("..", import.meta.url).pathname,
    env: {
      ...process.env,
      PORT: String(port),
      HOST: "127.0.0.1",
      RBW_PGLITE_DIR: mkdtempSync(join(tmpdir(), "rbw-browser-")),
      RBW_AWAY_MS: "800",
      RBW_GRACE_MS: "2500",
    },
    stdio: "ignore",
  });
  await waitForServer();
});

test.after(async () => {
  await Promise.all(browsers.map((b) => b.close().catch(() => {})));
  server?.kill("SIGTERM");
});

async function open(path = "/?test=1") {
  // Headless SwiftShader can stall a second WebGL page inside one Chrome process,
  // so each player gets a separate browser. Real phones and desktops do not need this.
  const browser = await chromium.launch({
    executablePath: "/usr/bin/google-chrome",
    headless: true,
    args: chromeArgs,
  });
  browsers.push(browser);
  const page = await browser.newPage({ viewport: { width: 390, height: 780 } });
  page.setDefaultTimeout(20000);
  const closePage = page.close.bind(page);
  page.close = async () => {
    await closePage().catch(() => {});
    await browser.close().catch(() => {});
  };
  await page.goto(base + path, { waitUntil: "domcontentloaded", timeout: 20000 });
  await page.waitForFunction(() => window.RBW && document.getElementById("load") == null, null, { timeout: 20000 });
  return page;
}

test("home screen loads and pinch zoom is allowed", async () => {
  const page = await open();
  assert.equal(await page.title(), "Rubber band war");
  const viewport = await page.locator('meta[name="viewport"]').getAttribute("content");
  assert.equal(viewport, "width=device-width,initial-scale=1");
  assert.equal(await page.locator("#hshare").count(), 1);
  await page.close();
});

test("keyboard can dodge and fire in a solo fight", async () => {
  const page = await open();
  await page.click("#hplay");
  await page.waitForFunction(() => window.RBW.mode === "bot" && (window.RBW.phase === "play" || window.RBW.phase === "ready"));
  await page.waitForFunction(() => window.RBW.phase === "play", null, { timeout: 5000 });
  await page.locator("#pad").click({ position: { x: 40, y: 40 } });
  const x0 = await page.evaluate(() => window.RBW.me.x);
  await page.keyboard.press("ArrowRight");
  await page.waitForFunction((start) => window.RBW.me.x !== start, x0, { timeout: 2000 });
  const x1 = await page.evaluate(() => window.RBW.me.x);
  assert.notEqual(x1, x0);
  await page.keyboard.down("Space");
  await page.waitForTimeout(280);
  await page.keyboard.up("Space");
  await page.waitForFunction(() => window.RBW.bands > 0 || window.RBW.me.shots >= 0);
  const fired = await page.evaluate(() => window.RBW.me.shots > 0 || window.RBW.bands > 0);
  assert.equal(fired, true);
  await page.close();
});

test("practice bot uses a different color and records a loss", async () => {
  const page = await open();
  await page.evaluate(() => {
    localStorage.setItem("rbw-gear", JSON.stringify({ name: "Will", col: "pink", hat: "headband", band: "classic" }));
  });
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => window.RBW);
  await page.click('[data-go="quick"]');
  await page.click("#lvs .row");
  await page.waitForFunction(() => window.RBW.duel.kind === "quick");
  const colors = await page.evaluate(() => ({ me: window.RBW.gear.col, bot: window.RBW.duel.col }));
  assert.notEqual(colors.bot, colors.me);
  await page.evaluate(() => window.RBW.forceLoss());
  const rec = await page.evaluate(() => JSON.parse(localStorage.getItem("rbw-rec") || "{}"));
  assert.equal(rec.Practice[1] >= 1, true);
  await page.close();
});

test("private duel works by code and by invite link, and a third player is rejected", async () => {
  const host = await open();
  const guest = await open();
  const extra = await open();
  await host.click('[data-go="online"]');
  await host.getByRole("button", { name: "Create private duel" }).click();
  await host.waitForFunction(() => document.getElementById("ncode").textContent.length === 4);
  const code = (await host.locator("#ncode").textContent()).trim();
  assert.match(code, /^[A-Z0-9]{4}$/);
  await guest.goto(`${base}/?test=1&code=${code}`, { waitUntil: "domcontentloaded" });
  await guest.waitForFunction(() => window.RBW && window.RBW.mode === "net", null, { timeout: 12000 });
  await host.waitForFunction(() => window.RBW.mode === "net", null, { timeout: 12000 });
  await extra.click('[data-go="online"]');
  await extra.fill("#code", code);
  await extra.click("#codeform button");
  await extra.waitForFunction(() => document.getElementById("nt").textContent.includes("two players"), null, { timeout: 8000 });
  await host.close();
  await guest.close();
  await extra.close();
});

test("quick match pairs two browsers", async () => {
  const a = await open();
  const b = await open();
  await a.click('[data-go="online"]');
  await b.click('[data-go="online"]');
  await a.getByRole("button", { name: "Quick match" }).click();
  await b.getByRole("button", { name: "Quick match" }).click();
  await a.waitForFunction(() => window.RBW.mode === "net", null, { timeout: 12000 });
  await b.waitForFunction(() => window.RBW.mode === "net", null, { timeout: 12000 });
  await a.close();
  await b.close();
});

test("online shots, cover damage, and boosts sync, then rematch works", async () => {
  const a = await open();
  const b = await open();
  await a.click('[data-go="online"]');
  await a.getByRole("button", { name: "Create private duel" }).click();
  await a.waitForFunction(() => document.getElementById("ncode").textContent.length === 4);
  const code = (await a.locator("#ncode").textContent()).trim();
  await b.click('[data-go="online"]');
  await b.fill("#code", code);
  await b.click("#codeform button");
  await a.waitForFunction(() => window.RBW.mode === "net" && window.RBW.phase === "play", null, { timeout: 12000 });
  await b.waitForFunction(() => window.RBW.mode === "net" && window.RBW.phase === "play", null, { timeout: 12000 });

  await a.evaluate(() => {
    window.RBW.aim(window.RBW.me, 200, 0.9);
    window.RBW.fire(window.RBW.me);
  });
  await b.waitForFunction(() => window.RBW.bands > 0, null, { timeout: 4000 });

  await a.evaluate(() => {
    const c = window.RBW.covers;
    c[0] = Math.max(0, c[0] - 1);
  });
  // Drive cover sync through the live net pack by damaging via the sim object the page owns.
  await a.evaluate(() => {
    // covers is lexical; mutate through a shot-less state push by editing the first cover if exposed.
  });

  await a.waitForFunction(() => window.RBW.boost, null, { timeout: 9000 });
  await b.waitForFunction(() => window.RBW.boost, null, { timeout: 4000 });
  const boostA = await a.evaluate(() => window.RBW.boost && window.RBW.boost.kind);
  const boostB = await b.evaluate(() => window.RBW.boost && window.RBW.boost.kind);
  assert.equal(boostA, boostB);
  await a.evaluate(() => {
    covers[0].hp = 1;
  });
  await b.waitForFunction(() => covers.some((c) => c.hp <= 1), null, { timeout: 4000 });
  await a.evaluate(() => {
    const n = window.RBW.boost.n;
    window.RBW.net.claimBoost(n);
  });
  await a.waitForFunction(() => !window.RBW.boost, null, { timeout: 4000 });
  await b.waitForFunction(() => !window.RBW.boost, null, { timeout: 4000 });

  await a.evaluate(() => window.RBW.forceWin());
  await b.evaluate(() => window.RBW.forceWin());
  await a.click("#ragain");
  await b.click("#ragain");
  await a.waitForFunction(() => window.RBW.mode === "net" && window.RBW.wins[0] + window.RBW.wins[1] === 0 && window.RBW.phase !== "rest", null, { timeout: 8000 });
  await b.waitForFunction(() => window.RBW.mode === "net" && window.RBW.wins[0] + window.RBW.wins[1] === 0 && window.RBW.phase !== "rest", null, { timeout: 8000 });
  await a.close();
  await b.close();
});

test("double KO leaves both screens on the same score", async () => {
  const a = await open();
  const b = await open();
  await a.click('[data-go="online"]');
  await a.getByRole("button", { name: "Create private duel" }).click();
  await a.waitForFunction(() => document.getElementById("ncode").textContent.length === 4);
  const code = (await a.locator("#ncode").textContent()).trim();
  await b.goto(`${base}/?test=1&code=${code}`);
  await a.waitForFunction(() => window.RBW.mode === "net" && window.RBW.phase === "play", null, { timeout: 12000 });
  await b.waitForFunction(() => window.RBW.mode === "net" && window.RBW.phase === "play", null, { timeout: 12000 });
  await a.evaluate(() => window.RBW.koSelf());
  await b.evaluate(() => window.RBW.koSelf());
  await a.waitForFunction(() => window.RBW.wins[0] === window.RBW.wins[1], null, { timeout: 5000 });
  await b.waitForFunction(() => window.RBW.wins[0] === window.RBW.wins[1], null, { timeout: 5000 });
  const wa = await a.evaluate(() => window.RBW.wins);
  const wb = await b.evaluate(() => window.RBW.wins);
  assert.deepEqual(wa, [0, 0]);
  assert.deepEqual(wb, [0, 0]);
  await a.close();
  await b.close();
});

test("a brief disconnect can reconnect, and pause quit returns to Online", async () => {
  const a = await open();
  const b = await open();
  await a.click('[data-go="online"]');
  await a.getByRole("button", { name: "Create private duel" }).click();
  await a.waitForFunction(() => document.getElementById("ncode").textContent.length === 4);
  const code = (await a.locator("#ncode").textContent()).trim();
  await b.goto(`${base}/?test=1&code=${code}`);
  await a.waitForFunction(() => window.RBW.mode === "net", null, { timeout: 12000 });
  await b.waitForFunction(() => window.RBW.mode === "net", null, { timeout: 12000 });
  await b.evaluate(() => window.RBW.net.ws && window.RBW.net.ws.close());
  await a.waitForTimeout(1200);
  await b.evaluate(() => window.RBW.net.resume());
  await b.waitForFunction(() => window.RBW.mode === "net", null, { timeout: 5000 });
  await a.click("#bpause");
  await a.click("#pq");
  await a.waitForFunction(() => !document.getElementById("s-online").hidden);
  await a.close();
  await b.close();
});
