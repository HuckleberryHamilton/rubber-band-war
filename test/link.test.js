// How the game page finds the duel server (public/link.js, a plain browser script).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const ctx = { URL, AbortController, setTimeout, Date, Math, JSON };
ctx.window = ctx;
vm.runInNewContext(readFileSync(new URL("../public/link.js", import.meta.url), "utf8"), ctx);
const L = ctx.RBWLink;

test("the play link repo comes from the GitHub Pages address", () => {
  assert.deepEqual({ ...L.playLinkRepo({ hostname: "huckleberryhamilton.github.io", pathname: "/rubber-band-war/" }) }, { owner: "huckleberryhamilton", repo: "rubber-band-war" });
  assert.deepEqual({ ...L.playLinkRepo({ hostname: "huckleberryhamilton.github.io", pathname: "/rubber-band-war/index.html" }) }, { owner: "huckleberryhamilton", repo: "rubber-band-war" });
  assert.deepEqual({ ...L.playLinkRepo({ hostname: "a.example", pathname: "/" }, "Owner/rubber-band-war") }, { owner: "Owner", repo: "rubber-band-war" });
  assert.equal(L.playLinkRepo({ hostname: "crow-lantern.trycloudflare.com", pathname: "/" }), null, "served by the game server itself");
  assert.equal(L.playLinkRepo({ hostname: "127.0.0.1", pathname: "/" }), null);
  assert.equal(L.playLinkRepo({ hostname: "a.example", pathname: "/" }, "../evil"), null);
});

test("only a plain https trycloudflare address is accepted", () => {
  assert.equal(L.liveAddress({ url: "https://Crow-Lantern-Hollow.trycloudflare.com" }), "https://crow-lantern-hollow.trycloudflare.com");
  assert.equal(L.liveAddress({ url: "https://crow-lantern.trycloudflare.com/some/path?x=1" }), "https://crow-lantern.trycloudflare.com", "only the scheme and host are kept");
  for (const url of [
    "http://crow-lantern.trycloudflare.com",
    "https://evil.example",
    "https://crow-lantern.trycloudflare.com.evil.example",
    "https://api.trycloudflare.com",
    "https://a.b.trycloudflare.com",
    "https://user:pw@crow-lantern.trycloudflare.com",
    "https://crow-lantern.trycloudflare.com:8443",
    "javascript:alert(1)",
    "not a url",
  ]) assert.equal(L.liveAddress({ url }), null, url);
  assert.equal(L.liveAddress(null), null);
  assert.equal(L.liveAddress({ url: 5 }), null);
});

const reply = (status, body) => ({ ok: status < 300, status, json: async () => body });

test("server.json is read from GitHub's API, then the raw file", async () => {
  const repo = { owner: "o", repo: "r" };
  const asked = [];
  let doc = await L.readPlayLink(repo, async (url) => { asked.push(url); return reply(200, { url: "https://a-b.trycloudflare.com" }); });
  assert.equal(doc.url, "https://a-b.trycloudflare.com");
  assert.equal(asked.length, 1);
  assert.match(asked[0], /^https:\/\/api\.github\.com\/repos\/o\/r\/contents\/server\.json\?ref=play-link$/);

  asked.length = 0;
  doc = await L.readPlayLink(repo, async (url) => { asked.push(url); if (url.includes("api.github.com")) throw new Error("rate limited"); return reply(200, { url: "https://c-d.trycloudflare.com" }); });
  assert.equal(doc.url, "https://c-d.trycloudflare.com");
  assert.match(asked[1], /^https:\/\/raw\.githubusercontent\.com\/o\/r\/play-link\/server\.json\?t=\d+$/);

  doc = await L.readPlayLink(repo, async () => reply(404, {}));
  assert.equal(doc, null, "no play-link branch: nobody hosts duels");
  doc = await L.readPlayLink(repo, async () => { throw new Error("offline"); });
  assert.equal(doc, null);
});

test("findServer: own address when served by the game, the play link on GitHub Pages", async () => {
  let w = await L.findServer({ hostname: "127.0.0.1", pathname: "/" }, null, async () => { throw new Error("must not be asked"); });
  assert.deepEqual({ ...w }, { remote: false, base: "" });
  const pages = { hostname: "huckleberryhamilton.github.io", pathname: "/rubber-band-war/" };
  w = await L.findServer(pages, null, async () => reply(200, { v: 1, url: "https://new-tunnel-name.trycloudflare.com" }));
  assert.deepEqual({ ...w }, { remote: true, base: "https://new-tunnel-name.trycloudflare.com" });
  w = await L.findServer(pages, null, async () => reply(200, { url: "https://evil.example" }));
  assert.deepEqual({ ...w }, { remote: true, base: null }, "a bad address counts as asleep");
});
