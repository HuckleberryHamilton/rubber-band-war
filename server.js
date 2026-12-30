import { createServer } from "node:http";
import { existsSync } from "node:fs";
import { readFile, stat } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { WebSocketServer } from "ws";
import { handleDuel } from "./lib/http.js";
import { handleOp, sweep } from "./lib/duel.js";
import { coopMessage, coopClosed, coopStats } from "./lib/coop.js";
import { closeDb } from "./lib/db.js";
import { parseAllowed, originAllowed, corsHeaders } from "./lib/origin.js";

const root = fileURLToPath(new URL("./public", import.meta.url));
const port = Number(process.env.PORT || 3000);
const host = process.env.HOST || "0.0.0.0";

const MAX_BODY = 16_384;
// Pages allowed to use the duel server (see lib/origin.js). Empty = any.
const allowed = parseAllowed(process.env.ALLOWED_ORIGINS);
// Which version is running, for the Windows updater (it sets RBW_BUILD).
const BUILD = process.env.RBW_BUILD || "dev";

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".jpg": "image/jpeg",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
};

function safePath(urlPath) {
  let decoded;
  try { decoded = decodeURIComponent(urlPath.split("?")[0]); } catch { return null; }
  const cleaned = normalize(decoded).replace(/^(\.\.[/\\])+/, "");
  const full = join(root, cleaned === "/" ? "index.html" : cleaned);
  if (!full.startsWith(root)) return null;
  return full;
}

async function serveStatic(url, res) {
  let file = safePath(url.pathname);
  if (!file) {
    res.writeHead(400);
    res.end("Bad path");
    return;
  }
  try {
    let info = await stat(file);
    if (info.isDirectory()) {
      file = join(file, "index.html");
      info = await stat(file);
    }
    const body = await readFile(file);
    res.writeHead(200, {
      "content-type": TYPES[extname(file)] || "application/octet-stream",
      "cache-control": file.endsWith("index.html") ? "no-store" : "public, max-age=60",
    });
    res.end(body);
  } catch {
    if (!extname(file)) {
      try {
        const body = await readFile(join(root, "index.html"));
        res.writeHead(200, { "content-type": TYPES[".html"], "cache-control": "no-store" });
        res.end(body);
        return;
      } catch {}
    }
    res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
    res.end("Not found");
  }
}

async function handleRequest(req, res) {
  let url;
  try { url = new URL(req.url || "/", "http://local"); } catch {
    res.writeHead(400, { "content-type": "text/plain; charset=utf-8" });
    res.end("Bad address");
    return;
  }
  if (url.pathname === "/api/duel" || url.pathname === "/api/health") {
    // The game page may live on GitHub Pages while this server sits behind a
    // tunnel, so these two answer allowed pages on other addresses too.
    const origin = req.headers.origin;
    const cors = corsHeaders(origin, allowed);
    if (!originAllowed(origin, allowed)) {
      res.writeHead(403, { "content-type": "application/json; charset=utf-8", vary: "Origin" });
      res.end(JSON.stringify({ ok: false, error: "This page may not use the duel server." }));
      return;
    }
    if (req.method === "OPTIONS") {
      res.writeHead(204, cors);
      res.end();
      return;
    }
    const headers = new Headers();
    for (const [k, v] of Object.entries(req.headers)) {
      if (typeof v === "string") headers.set(k, v);
      else if (Array.isArray(v)) headers.set(k, v.join(","));
    }
    const chunks = [];
    let size = 0;
    for await (const chunk of req) {
      size += chunk.length;
      if (size > MAX_BODY) {
        res.writeHead(413, { "content-type": "application/json; charset=utf-8", connection: "close" });
        res.end(JSON.stringify({ ok: false, error: "That message is too large." }));
        return;
      }
      chunks.push(chunk);
    }
    const body = Buffer.concat(chunks);
    const request = new Request(`http://local${req.url}`, {
      method: url.pathname === "/api/health" ? "GET" : req.method,
      headers,
      body: req.method === "GET" || req.method === "HEAD" ? undefined : body,
    });
    const response = url.pathname === "/api/health"
      ? new Response(JSON.stringify({ ok: true, app: "rubber-band-war", build: BUILD, pid: process.pid, coop: coopStats() }), { headers: { "content-type": "application/json", "cache-control": "no-store" } })
      : await handleDuel(request);
    res.writeHead(response.status, { ...Object.fromEntries(response.headers), ...cors });
    res.end(Buffer.from(await response.arrayBuffer()));
    return;
  }
  await serveStatic(url, res);
}

// One bad request must never stop the server: every live duel runs through it.
const server = createServer((req, res) => {
  handleRequest(req, res).catch((error) => {
    console.error("request error", error?.message || error);
    if (res.headersSent) { res.destroy(); return; }
    res.writeHead(500, { "content-type": "text/plain; charset=utf-8" });
    res.end("Something went wrong.");
  });
});

const wss = new WebSocketServer({
  noServer: true,
  maxPayload: MAX_BODY,
  verifyClient: ({ origin }) => originAllowed(origin, allowed),
});
// Co-op rooms for the site's other games (lib/coop.js). The host's game sends
// its whole state a few times a second, so messages may be larger than a duel's.
const coop = new WebSocketServer({
  noServer: true,
  maxPayload: 96 * 1024,
  verifyClient: ({ origin }) => originAllowed(origin, allowed),
});
// Two socket servers on one port: send each upgrade to the one for its path.
server.on("upgrade", (req, socket, head) => {
  let path = "";
  try { path = new URL(req.url || "/", "http://local").pathname; } catch {}
  const target = path === "/ws" ? wss : path === "/coop" ? coop : null;
  if (!target) { socket.on("error", () => {}); socket.end("HTTP/1.1 400 Bad Request\r\n\r\n"); return; }
  target.handleUpgrade(req, socket, head, (ws) => target.emit("connection", ws, req));
});
coop.on("connection", (socket) => {
  socket.isAlive = true;
  socket.on("error", (error) => { console.error("coop socket error", error?.message || error); });
  socket.on("pong", () => { socket.isAlive = true; });
  socket.on("message", (raw) => {
    try { coopMessage(socket, raw); } catch (error) { console.error("coop error", error?.message || error); }
  });
  socket.on("close", () => { try { coopClosed(socket); } catch {} });
});
wss.on("connection", (socket) => {
  socket.isAlive = true;
  // Without this listener, a malformed frame would crash the process. ws closes the socket itself.
  socket.on("error", (error) => { console.error("ws socket error", error?.message || error); });
  socket.on("pong", () => { socket.isAlive = true; });
  socket.on("message", async (raw) => {
    let msg;
    try { msg = JSON.parse(String(raw)); } catch {}
    if (!msg || typeof msg !== "object") {
      socket.send(JSON.stringify({ ok: false, error: "Could not read that message." }));
      return;
    }
    try {
      const result = await handleOp(msg);
      if (socket.readyState === 1) socket.send(JSON.stringify({ ...result, replyTo: msg.op, nonce: msg.nonce }));
    } catch (error) {
      console.error("ws duel error", error?.message || error);
      if (socket.readyState === 1) socket.send(JSON.stringify({ ok: false, error: "The duel server hit a problem. Try again.", nonce: msg.nonce }));
    }
  });
});

const heartbeat = setInterval(() => {
  for (const socket of [...wss.clients, ...coop.clients]) {
    if (!socket.isAlive) {
      socket.terminate();
      continue;
    }
    socket.isAlive = false;
    socket.ping();
  }
}, 15000);

const sweeper = setInterval(() => { sweep().catch(() => {}); }, 10 * 60 * 1000);

server.listen(port, host, () => {
  console.log(`Rubber band war listening on http://127.0.0.1:${port}`);
});

// The Windows supervisor asks for a clean stop by creating STOP_FILE (a
// signal from one Windows program to another kills without warning).
const stopFile = process.env.STOP_FILE || "";
const stopWatch = stopFile ? setInterval(() => { if (existsSync(stopFile)) shutdown(); }, 1000) : null;

let stopping = false;
function shutdown() {
  if (stopping) return;
  stopping = true;
  clearInterval(heartbeat);
  clearInterval(sweeper);
  if (stopWatch) clearInterval(stopWatch);
  for (const socket of [...wss.clients, ...coop.clients]) socket.terminate();
  wss.close();
  coop.close();
  // open sockets would keep server.close waiting: give it a moment, then go
  const done = () => closeDb().finally(() => process.exit(0));
  const late = setTimeout(done, 3000);
  server.close(() => { clearTimeout(late); done(); });
  server.closeAllConnections?.();
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
