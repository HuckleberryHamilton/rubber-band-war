import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { WebSocketServer } from "ws";
import { handleDuel } from "./lib/http.js";
import { handleOp, sweep } from "./lib/duel.js";

const root = fileURLToPath(new URL("./public", import.meta.url));
const port = Number(process.env.PORT || 3000);
const host = process.env.HOST || "0.0.0.0";

const MAX_BODY = 16_384;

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
      ? new Response(JSON.stringify({ ok: true }), { headers: { "content-type": "application/json" } })
      : await handleDuel(request);
    res.writeHead(response.status, Object.fromEntries(response.headers));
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

const wss = new WebSocketServer({ server, path: "/ws", maxPayload: MAX_BODY });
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
  for (const socket of wss.clients) {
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

function shutdown() {
  clearInterval(heartbeat);
  clearInterval(sweeper);
  wss.close();
  server.close(() => process.exit(0));
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
