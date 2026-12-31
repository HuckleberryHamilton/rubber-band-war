// Co-op rooms for other games on the same site (first: Farvoid VII).
//
// Unlike duels, the game itself runs in the host's browser. This only links
// players together: the host opens a room and gets a 6-character code, up to
// three guests ask to join with it, the host lets each one in or says no, and
// the server passes messages between them.
//   guest -> server : {t:"join", code, name}   then waits ({t:"wait"})
//   server -> host  : {t:"ask", id, name}      host answers {t:"admit", id} or {t:"deny", id}
//   host  -> every guest : {t:"state", s}     what the host's game looks like now
//   host  -> one guest   : {t:"to", slot, m}  something for that player only
//   guest -> host        : {t:"in", ...} and {t:"cmd", c}, tagged with the guest's slot
// Rooms live in memory only. A dropped player has GRACE_MS to come back with
// {t:"resume", token} before the others are told they left.
import { randomBytes } from "node:crypto";

const CODE_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";
export const MAX_PLAYERS = 4;
export const GRACE_MS = 20_000;
export const CODE_LEN = 6;
export const ASK_MS = 90_000; // how long a guest waits for the host to answer
const MAX_ASKS = 4;
const MAX_ROOMS = 300;
const RATE = 90; // messages a second a socket may send before extras are dropped
const GAMES = new Set(["farvoid", "lasttower"]);

const rooms = new Map(); // code -> room
const byToken = new Map(); // token -> {room, slot}

const clean = (v, n) => String(v ?? "").replace(/[^\p{L}\p{N} ._'-]/gu, "").trim().slice(0, n);

function newCode() {
  for (let k = 0; k < 50; k++) {
    const b = randomBytes(CODE_LEN);
    let c = "";
    for (let i = 0; i < CODE_LEN; i++) c += CODE_ALPHABET[b[i] % CODE_ALPHABET.length];
    if (!rooms.has(c)) return c;
  }
  return null;
}

function send(sock, msg) {
  if (sock && sock.readyState === 1) {
    try { sock.send(typeof msg === "string" ? msg : JSON.stringify(msg)); } catch {}
  }
}

function seat(room, slot) { return room.seats[slot]; }
function others(room, slot) { return room.seats.filter((s, i) => s && i !== slot); }
function roster(room) { return room.seats.map((s, i) => (s ? { slot: i, name: s.name, away: !s.sock } : null)).filter(Boolean); }

function dropAsk(room, id, why, code) {
  const a = room.asks.get(id);
  if (!a) return;
  room.asks.delete(id);
  clearTimeout(a.timer);
  if (a.sock.ask === a) a.sock.ask = null;
  if (why) send(a.sock, { t: "error", error: why, code });
}

function closeRoom(room, why) {
  if (!rooms.has(room.code)) return;
  rooms.delete(room.code);
  for (const id of [...room.asks.keys()]) dropAsk(room, id, why, "none");
  for (const s of room.seats) {
    if (!s) continue;
    clearTimeout(s.timer);
    byToken.delete(s.token);
    if (s.sock) { s.sock.coop = null; send(s.sock, { t: "closed", why }); }
  }
}

function dropSeat(room, slot, why) {
  const s = seat(room, slot);
  if (!s) return;
  clearTimeout(s.timer);
  byToken.delete(s.token);
  room.seats[slot] = null;
  if (s.sock) s.sock.coop = null;
  if (slot === 0) { closeRoom(room, why || "The host left."); return; }
  send(room.seats[0]?.sock, { t: "left", slot, name: s.name });
  for (const o of others(room, 0)) send(o.sock, { t: "roster", players: roster(room) });
  if (!room.seats.some(Boolean)) rooms.delete(room.code);
}

function attach(sock, room, slot) {
  const s = seat(room, slot);
  if (s.sock && s.sock !== sock) { s.sock.coop = null; try { s.sock.close(); } catch {} }
  clearTimeout(s.timer);
  s.timer = null;
  s.sock = sock;
  sock.coop = { room, slot };
}

function welcome(room, slot) {
  const s = seat(room, slot);
  send(s.sock, { t: "room", code: room.code, game: room.game, slot, token: s.token, host: room.seats[0]?.name || "", players: roster(room) });
}

/** A socket closed: keep the seat for GRACE_MS. */
export function coopClosed(sock) {
  if (sock.ask) {
    const { room, id } = sock.ask;
    dropAsk(room, id);
    send(room.seats[0]?.sock, { t: "askGone", id });
  }
  const at = sock.coop;
  if (!at) return;
  sock.coop = null;
  const { room, slot } = at;
  const s = seat(room, slot);
  if (!s || s.sock !== sock) return;
  s.sock = null;
  if (slot === 0) for (const o of others(room, 0)) send(o.sock, { t: "hostAway" });
  else send(room.seats[0]?.sock, { t: "away", slot });
  s.timer = setTimeout(() => dropSeat(room, slot, slot === 0 ? "The host left." : ""), GRACE_MS);
}

/** One message from a co-op socket. */
export function coopMessage(sock, raw) {
  const now = Date.now();
  if (!sock.rate || now - sock.rate.t > 1000) sock.rate = { t: now, n: 0 };
  if (++sock.rate.n > RATE) return;
  let msg;
  try { msg = JSON.parse(String(raw)); } catch {}
  if (!msg || typeof msg !== "object" || typeof msg.t !== "string") { send(sock, { t: "error", error: "Could not read that message." }); return; }
  const at = sock.coop;

  if (msg.t === "host" || msg.t === "join" || msg.t === "resume") {
    if (sock.ask) { const { room, id } = sock.ask; dropAsk(room, id); send(room.seats[0]?.sock, { t: "askGone", id }); }
    if (at) { // one room per socket
      if (msg.t === "resume" && at.room.seats[at.slot]?.token === msg.token) { welcome(at.room, at.slot); return; }
      dropSeat(at.room, at.slot);
    }
    if (msg.t === "host") {
      const game = String(msg.game || "");
      if (!GAMES.has(game)) { send(sock, { t: "error", error: "Unknown game." }); return; }
      if (rooms.size >= MAX_ROOMS) { send(sock, { t: "error", error: "The server is full. Try again soon." }); return; }
      const code = newCode();
      if (!code) { send(sock, { t: "error", error: "Could not make a room code. Try again." }); return; }
      const room = { code, game, seats: [null, null, null, null], asks: new Map(), nextAsk: 1, made: now };
      room.seats[0] = { name: clean(msg.name, 14) || "Host", token: randomBytes(16).toString("hex"), sock: null, timer: null };
      rooms.set(code, room);
      byToken.set(room.seats[0].token, { room, slot: 0 });
      attach(sock, room, 0);
      welcome(room, 0);
      return;
    }
    if (msg.t === "join") {
      const room = rooms.get(String(msg.code || "").toLowerCase().trim());
      if (!room || String(msg.game || "") !== room.game) { send(sock, { t: "error", error: "No room has that code. Check it with your friend.", code: "none" }); return; }
      if (!room.seats[0]) { send(sock, { t: "error", error: "That room has closed.", code: "none" }); return; }
      if (!room.seats.some((s, i) => i > 0 && !s)) { send(sock, { t: "error", error: `That room already has ${MAX_PLAYERS} players.`, code: "full" }); return; }
      if (room.asks.size >= MAX_ASKS) { send(sock, { t: "error", error: "Too many people are waiting to join that room. Try again in a minute.", code: "busy" }); return; }
      const id = room.nextAsk++;
      const ask = { id, room, sock, name: clean(msg.name, 14) || "A friend", hello: msg.hello ?? null, timer: null };
      ask.timer = setTimeout(() => { dropAsk(room, id, "The host didn't answer. Ask them to look at their screen, then try again.", "none"); send(room.seats[0]?.sock, { t: "askGone", id }); }, ASK_MS);
      room.asks.set(id, ask);
      sock.ask = ask;
      send(sock, { t: "wait", host: room.seats[0].name });
      send(room.seats[0].sock, { t: "ask", id, name: ask.name });
      return;
    }
    const found = byToken.get(String(msg.token || ""));
    if (!found || !rooms.has(found.room.code)) { send(sock, { t: "error", error: "That room has closed.", code: "none" }); return; }
    attach(sock, found.room, found.slot);
    welcome(found.room, found.slot);
    if (found.slot === 0) for (const o of others(found.room, 0)) send(o.sock, { t: "hostBack" });
    else send(found.room.seats[0]?.sock, { t: "back", slot: found.slot });
    return;
  }

  if (!at && sock.ask && msg.t === "leave") { const { room, id } = sock.ask; dropAsk(room, id); send(room.seats[0]?.sock, { t: "askGone", id }); send(sock, { t: "closed", why: "You stopped asking." }); return; }
  if (!at) { send(sock, { t: "error", error: sock.ask ? "Still waiting for the host." : "Not in a room.", code: sock.ask ? "wait" : "none" }); return; }
  const { room, slot } = at;
  if (msg.t === "leave") { dropSeat(room, slot, slot === 0 ? "The host closed the room." : ""); send(sock, { t: "closed", why: "You left." }); return; }
  if (msg.t === "ping") { send(sock, { t: "pong", n: msg.n }); return; }
  if (slot === 0) {
    if (msg.t === "state") {
      const out = JSON.stringify({ t: "state", s: msg.s });
      for (const o of others(room, 0)) send(o.sock, out);
      return;
    }
    if (msg.t === "to") { const s = seat(room, msg.slot | 0); if ((msg.slot | 0) > 0 && s) send(s.sock, { t: "to", m: msg.m }); return; }
    if (msg.t === "admit" || msg.t === "deny") {
      const a = room.asks.get(msg.id | 0);
      if (!a) return;
      if (msg.t === "deny") { dropAsk(room, a.id, "The host didn't let you in this time.", "denied"); return; }
      const slot2 = room.seats.findIndex((s, i) => i > 0 && !s);
      if (slot2 < 0) { dropAsk(room, a.id, `That room already has ${MAX_PLAYERS} players.`, "full"); return; }
      dropAsk(room, a.id);
      if (a.sock.readyState !== 1) return;
      if (a.sock.coop) dropSeat(a.sock.coop.room, a.sock.coop.slot);
      room.seats[slot2] = { name: a.name, token: randomBytes(16).toString("hex"), sock: null, timer: null };
      byToken.set(room.seats[slot2].token, { room, slot: slot2 });
      attach(a.sock, room, slot2);
      welcome(room, slot2);
      send(sock, { t: "joined", slot: slot2, name: a.name, hello: a.hello });
      for (const o of others(room, 0)) send(o.sock, { t: "roster", players: roster(room) });
      return;
    }
    if (msg.t === "kick") { if ((msg.slot | 0) > 0) { const s = seat(room, msg.slot | 0); if (s?.sock) send(s.sock, { t: "closed", why: "The host removed you." }); dropSeat(room, msg.slot | 0); } return; }
    return;
  }
  if (msg.t === "in" || msg.t === "cmd") {
    const { t, ...rest } = msg;
    send(room.seats[0]?.sock, { t, slot, ...rest });
  }
}

/** For tests and the health line. */
export function coopStats() { return { rooms: rooms.size, players: [...rooms.values()].reduce((n, r) => n + r.seats.filter(Boolean).length, 0) }; }
export function coopReset() { for (const r of [...rooms.values()]) closeRoom(r, "reset"); }
