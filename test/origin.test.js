// Which pages may use the duel server (lib/origin.js).
import test from "node:test";
import assert from "node:assert/strict";
import { parseAllowed, originAllowed, corsHeaders } from "../lib/origin.js";

const list = parseAllowed("https://huckleberryhamilton.github.io, https://*.trycloudflare.com,http://localhost:8390/");

test("the allowed list is read from a comma list", () => {
  assert.deepEqual(list, ["https://huckleberryhamilton.github.io", "https://*.trycloudflare.com", "http://localhost:8390"]);
  assert.deepEqual(parseAllowed(""), []);
  assert.deepEqual(parseAllowed(undefined), []);
});

test("the Pages site, tunnel addresses and this PC are allowed", () => {
  assert.equal(originAllowed("https://huckleberryhamilton.github.io", list), true);
  assert.equal(originAllowed("https://HuckleberryHamilton.github.io", list), true, "case does not matter");
  assert.equal(originAllowed("https://crow-lantern-hollow.trycloudflare.com", list), true);
  assert.equal(originAllowed("http://localhost:8390", list), true);
  assert.equal(originAllowed(undefined, list), true, "no Origin header: not a browser page");
});

test("other pages are refused", () => {
  for (const o of [
    "https://evil.example",
    "https://huckleberryhamilton.github.io.evil.example",
    "https://someone-else.github.io",
    "http://crow-lantern.trycloudflare.com",      // not https
    "https://trycloudflare.com",                   // the bare name is not under it
    "https://x.trycloudflare.com.evil.example",
    "https://evil-trycloudflare.com",
    "http://localhost:3000",                       // another port
    "null",
    "https://huckleberryhamilton.github.io/path",
  ]) assert.equal(originAllowed(o, list), false, o);
});

test("an empty list allows any page (local play and tests)", () => {
  assert.equal(originAllowed("https://anything.example", []), true);
  assert.equal(corsHeaders("https://anything.example", [])["access-control-allow-origin"], "*");
});

test("CORS headers name the page only when it is allowed", () => {
  const h = corsHeaders("https://huckleberryhamilton.github.io", list);
  assert.equal(h["access-control-allow-origin"], "https://huckleberryhamilton.github.io");
  assert.match(h["access-control-allow-methods"], /POST/);
  assert.match(h["access-control-allow-headers"], /content-type/);
  assert.equal(h.vary, "Origin");
  assert.deepEqual(corsHeaders("https://evil.example", list), {});
  assert.deepEqual(corsHeaders(undefined, list), {});
});
