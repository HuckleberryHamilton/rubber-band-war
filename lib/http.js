import { handleOp } from "./duel.js";

const MAX_BODY = 16_384;

function json(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
    },
  });
}

export async function handleDuel(request) {
  if (request.method === "GET") {
    const url = new URL(request.url);
    if (url.searchParams.get("health") === "1") return json(200, { ok: true });
    return json(405, { ok: false, error: "POST a duel action." });
  }
  if (request.method !== "POST") return json(405, { ok: false, error: "POST a duel action." });
  const len = Number(request.headers.get("content-length") || 0);
  if (len > MAX_BODY) return json(413, { ok: false, error: "That message is too large." });
  let body;
  try {
    const text = await request.text();
    if (text.length > MAX_BODY) return json(413, { ok: false, error: "That message is too large." });
    body = text ? JSON.parse(text) : {};
  } catch {
    return json(400, { ok: false, error: "Could not read that message." });
  }
  try {
    const result = await handleOp(body);
    return json(result.ok === false ? 400 : 200, result);
  } catch (error) {
    console.error("duel error", error?.message || error);
    return json(500, { ok: false, error: "The duel server hit a problem. Try again." });
  }
}
