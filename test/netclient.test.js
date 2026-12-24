// public/net.js finding its duel server, in a stand-in browser: on GitHub
// Pages it uses the tunnel address from the play link (or says the server is
// asleep), and served by server.js it uses the page's own address.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const read = (f) => readFileSync(new URL(`../public/${f}`, import.meta.url), "utf8");

function page({ href, playLink, wsOpens = true }) {
  const log = { ws: [], fetch: [], states: [] };
  const loc = new URL(href);
  class FakeWS {
    constructor(url) {
      this.url = url; this.readyState = 0; log.ws.push(url);
      setTimeout(() => { if (wsOpens) { this.readyState = 1; this.onopen?.(); } else this.onerror?.(); }, 5);
    }
    send(text) {
      const msg = JSON.parse(text);
      setTimeout(() => this.onmessage?.({ data: JSON.stringify({ ok: true, token: "tok", nonce: msg.nonce }) }), 1);
    }
    close() { this.readyState = 3; }
  }
  const reply = (status, body) => ({ ok: status < 300, status, json: async () => body });
  const ctx = {
    URL, URLSearchParams, AbortController, setTimeout, clearTimeout, queueMicrotask, Date, Math, JSON, Promise, Map, Set, Object, String, Number, Error,
    location: { href, protocol: loc.protocol, host: loc.host, hostname: loc.hostname, pathname: loc.pathname, search: loc.search },
    document: { querySelector: () => null, getElementById: () => null },
    sessionStorage: { setItem() {} },
    performance: { now: () => Date.now() },
    WebSocket: FakeWS,
    gear: { name: "Ham", col: "pink", hat: "none", band: "classic" },
    fetch: async (url, init) => {
      log.fetch.push(url);
      if (/github/.test(url)) return typeof playLink === "function" ? playLink() : playLink ? reply(200, { url: playLink }) : reply(404, {});
      return reply(200, { ok: true, token: "tok-http" });
    },
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(read("link.js"), ctx);
  vm.runInContext(read("net.js") + "\n;globalThis.net=net;", ctx);
  ctx.net.on = (s, why) => log.states.push(why ? `${s}:${why}` : s);
  return { net: ctx.net, log, ctx };
}

test("on GitHub Pages the duel server is the tunnel the play link names", async () => {
  const { net, log } = page({ href: "https://huckleberryhamilton.github.io/rubber-band-war/", playLink: "https://crow-lantern-hollow.trycloudflare.com" });
  await net.init();
  assert.equal(net.remote, true);
  assert.equal(net.base, "https://crow-lantern-hollow.trycloudflare.com");
  assert.deepEqual(log.ws, ["wss://crow-lantern-hollow.trycloudflare.com/ws"]);
  assert.equal(net.token, "tok");
  assert.equal(log.states.at(-1), "idle");
});

test("with no play link the page says the duel server is asleep, and tries nothing else", async () => {
  const { net, log } = page({ href: "https://huckleberryhamilton.github.io/rubber-band-war/", playLink: null });
  await net.init();
  assert.equal(log.states.at(-1), "none:asleep");
  assert.deepEqual(log.ws, []);
  assert.ok(log.fetch.every((u) => /github/.test(u)), "no duel server was called");
});

test("a play link that is not a tunnel address counts as asleep", async () => {
  const { net, log } = page({ href: "https://huckleberryhamilton.github.io/rubber-band-war/", playLink: "https://evil.example" });
  await net.init();
  assert.equal(log.states.at(-1), "none:asleep");
  assert.deepEqual(log.ws, []);
});

test("served by server.js, the page uses its own address and never asks GitHub", async () => {
  const { net, log } = page({ href: "https://crow-lantern.trycloudflare.com/?code=ab12" });
  await net.init();
  assert.equal(net.remote, false);
  assert.deepEqual(log.ws, ["wss://crow-lantern.trycloudflare.com/ws"]);
  assert.equal(log.fetch.length, 0);
  assert.equal(log.states.at(-1), "idle");
});

test("without a socket, the HTTP fallback calls the tunnel's /api/duel", async () => {
  const { net, log } = page({ href: "https://huckleberryhamilton.github.io/rubber-band-war/", playLink: "https://crow-lantern.trycloudflare.com", wsOpens: false });
  await net.init();
  assert.equal(net.http, true);
  assert.ok(log.fetch.includes("https://crow-lantern.trycloudflare.com/api/duel"));
  assert.equal(net.token, "tok-http");
});

test("a new tunnel address is picked up when the connection drops, at most every 30 seconds", async () => {
  let current = "https://first-name.trycloudflare.com";
  const reply = (status, body) => ({ ok: status < 300, status, json: async () => body });
  const { net } = page({ href: "https://huckleberryhamilton.github.io/rubber-band-war/", playLink: () => reply(200, { url: current }) });
  await net.init();
  assert.equal(net.base, "https://first-name.trycloudflare.com");
  current = "https://second-name.trycloudflare.com";
  assert.equal(await net.refreshBase(), false, "too soon: not asked again");
  net.lastLook -= 31000;
  assert.equal(await net.refreshBase(), true);
  assert.equal(net.base, "https://second-name.trycloudflare.com");
  assert.equal(net.wsUrl(), "wss://second-name.trycloudflare.com/ws");
});
