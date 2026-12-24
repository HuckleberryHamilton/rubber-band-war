// Which web pages may talk to the duel server.
//
// ALLOWED_ORIGINS is a comma list of origins such as
//   https://huckleberryhamilton.github.io,https://*.trycloudflare.com,http://localhost:8390
// A leading "*." matches one or more names under it. Empty or unset allows any
// page, which keeps local play and the tests simple; the Windows server's
// rubber.env always sets it.
//
// A request with no Origin header (curl, a health check) is allowed: an origin
// check only stops other web pages from using a player's browser, and anything
// that is not a browser can send whatever origin it likes anyway.

/** @param {string|undefined} text */
export function parseAllowed(text) {
  return String(text || "")
    .split(",")
    .map((s) => s.trim().toLowerCase().replace(/\/+$/, ""))
    .filter(Boolean);
}

/**
 * @param {string|undefined|null} origin the request's Origin header
 * @param {string[]} allowed from parseAllowed
 */
export function originAllowed(origin, allowed) {
  if (!allowed.length) return true;
  if (origin === undefined || origin === null || origin === "") return true;
  const o = String(origin).toLowerCase();
  let u;
  try { u = new URL(o); } catch { return false; }
  if (u.origin !== o) return false; // "null", paths, user names: never
  for (const a of allowed) {
    if (a === o) return true;
    const m = /^(https?):\/\/\*\.([a-z0-9.-]+)(:\d+)?$/.exec(a);
    if (m && u.protocol === m[1] + ":" && (u.port ? ":" + u.port : "") === (m[3] || "")
      && u.hostname.endsWith("." + m[2]) && u.hostname.length > m[2].length + 1) return true;
  }
  return false;
}

/**
 * CORS headers for an allowed page on another address. None for same-origin or
 * non-browser requests (no Origin header) or when the origin is refused.
 * @param {string|undefined|null} origin
 * @param {string[]} allowed
 */
export function corsHeaders(origin, allowed) {
  if (!origin || !originAllowed(origin, allowed)) return {};
  return {
    "access-control-allow-origin": allowed.length ? String(origin) : "*",
    "access-control-allow-methods": "GET, POST, OPTIONS",
    "access-control-allow-headers": "content-type",
    "access-control-max-age": "600",
    vary: "Origin",
  };
}
