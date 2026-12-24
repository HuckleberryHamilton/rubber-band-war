import { readFileSync } from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";

const html = readFileSync(new URL("../public/index.html", import.meta.url), "utf8");
const main = readFileSync(new URL("../public/main.js", import.meta.url), "utf8");
const net = readFileSync(new URL("../public/net.js", import.meta.url), "utf8");
const sim = readFileSync(new URL("../public/sim.js", import.meta.url), "utf8");

test("viewport allows pinch zoom and the canvas keeps touch gameplay crisp", () => {
  assert.match(html, /name="viewport" content="width=device-width,initial-scale=1"/);
  assert.doesNotMatch(html, /user-scalable\s*=\s*no/);
  assert.doesNotMatch(html, /maximum-scale\s*=\s*1/);
  assert.match(html, /canvas\{[^}]*touch-action:none/);
  assert.match(html, /#pad\{touch-action:none\}/);
});

test("Claude multiplayer tags are gone and invite sharing is real", () => {
  assert.doesNotMatch(html, /claude-share/);
  assert.doesNotMatch(net, /window\.claude/);
  assert.match(html, /id="nsharebtn"/);
  assert.match(main, /navigator\.share/);
  assert.match(main, /clipboard\.writeText/);
  assert.match(net, /get\('code'\)/);
});

test("practice records include losses and the bot color stays distinct", () => {
  assert.match(main, /duel\.kind==='quick'\)\{const r=store\.get\('rec'/);
  assert.doesNotMatch(main, /duel\.ai!==LV\.Practice/);
  assert.match(main, /function pickBotCol/);
  assert.match(main, /c!==gear\.col/);
});

test("pause quit returns online players to the Online screen", () => {
  assert.match(main, /toMenu\(duel\.kind==='net'\?'online':'home'\)/);
});

test("keyboard can charge and fire", () => {
  assert.match(main, /fireKey/);
  assert.match(main, /ArrowUp/);
  assert.match(main, /keyCharge/);
});

test("slow devices are no longer capped to 50ms frames", () => {
  assert.doesNotMatch(main, /clamp\(\(n-last\)\/1000,0,\.05\)/);
  assert.match(main, /real>\.5/);
});

test("join timeout and disconnect grace are forgiving", () => {
  assert.match(net, /JOIN_MS=25000/);
  assert.match(net, /resume/);
});

test("online rounds are scored by the server, not local double KO guesses", () => {
  assert.match(sim, /if\(mode==='net'\)\{banner='';return\}/);
  assert.match(net, /applyResult/);
  assert.doesNotMatch(net, /shots\.slice\(-7\)/);
});
