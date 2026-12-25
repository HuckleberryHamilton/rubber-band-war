// Authoritative lobby and match events for online duels.
// Movement stays client-owned so dodges feel instant. The server owns rooms,
// shots, boosts, round results, rematches, and disconnect grace.

import { randomBytes } from "node:crypto";
import { sql, withTx } from "./db.js";

export const CODE_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";
export const JOIN_TIMEOUT_MS = 25000;
export const AWAY_AFTER_MS = Number(process.env.RBW_AWAY_MS || 4000);
export const GRACE_MS = Number(process.env.RBW_GRACE_MS || 28000);
export const KO_WINDOW_MS = 700;
export const BOOST_FIRST_MS = 5000;
export const BOOST_NEXT_MS = 8000;
export const READY_MS = 1500;
export const COLORS = ["pink", "mint", "blue", "orange", "yellow", "violet", "charcoal", "gold", "lime", "frost", "prism"];
export const HATS = ["headband", "none", "cap", "party", "crown", "chef", "propeller", "viking", "wizard"];
export const SHAPES = ["block", "cat", "star", "cookie", "heart", "dino", "strawberry", "ghost", "robot", "rocket"];
export const BANDS = ["classic", "thick", "zip", "curl", "gum"];
export const BOOSTS = ["triple", "smash", "shield"];

const nowMs = () => Date.now();

export function newCode() {
  const bytes = randomBytes(4);
  let out = "";
  for (let i = 0; i < 4; i++) out += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  return out;
}

export function newToken() {
  return randomBytes(18).toString("base64url");
}

export function cleanName(v) {
  return String(v || "Rival").replace(/[^\w \-']/g, "").trim().slice(0, 12) || "Rival";
}

export function pick(list, v, fallback) {
  return typeof v === "string" && list.includes(v) ? v : fallback;
}

export function cleanGear(g = {}) {
  return {
    name: cleanName(g.name),
    col: pick(COLORS, g.col, "pink"),
    hat: pick(HATS, g.hat, "headband"),
    band: pick(BANDS, g.band, "classic"),
    shape: pick(SHAPES, g.shape, "block"),
  };
}

function clamp(v, a, b) {
  const n = Number(v);
  if (!Number.isFinite(n)) return a;
  return Math.max(a, Math.min(b, n));
}

function hash(s) {
  let h = 2166136261;
  for (const c of String(s)) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return h >>> 0;
}

function mulberry(a) {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function emptyPlayer(slot, gear, token) {
  return {
    slot,
    token,
    id: token.slice(0, 10),
    ...gear,
    connected: true,
    lastSeen: nowMs(),
    awaySince: 0,
    rematch: false,
    koRound: 0,
    shotAck: 0,
    state: null,
  };
}

function publicPlayer(p) {
  if (!p) return null;
  return { name: p.name, col: p.col, hat: p.hat, band: p.band, shape: p.shape || "block", slot: p.slot, connected: p.connected, rematch: !!p.rematch };
}

function makeRoom(code, kind, host) {
  return {
    code,
    kind,
    status: "waiting",
    created: nowMs(),
    updated: nowMs(),
    match: 1,
    round: 1,
    wins: [0, 0],
    phase: "lobby",
    playAt: 0,
    players: [host, null],
    shots: [],
    shotSeq: 0,
    boost: null,
    boostN: 0,
    nextBoostAt: 0,
    covers: [4, 4, 4, 4, 3],
    events: [],
    eventSeq: 0,
    ko: null,
    lastResult: null,
    seed: 0,
  };
}

function pushEvent(room, type, data = {}) {
  room.eventSeq += 1;
  room.events.push({ seq: room.eventSeq, type, t: nowMs(), ...data });
  if (room.events.length > 80) room.events.splice(0, room.events.length - 80);
}

function foeOf(room, slot) {
  return room.players[slot === 0 ? 1 : 0];
}

function snapshot(room, slot) {
  const me = room.players[slot];
  const foe = foeOf(room, slot);
  return {
    code: room.code,
    kind: room.kind,
    status: room.status,
    match: room.match,
    round: room.round,
    wins: slot === 0 ? room.wins.slice() : [room.wins[1], room.wins[0]],
    slotWins: room.wins.slice(),
    phase: room.phase,
    playAt: room.playAt,
    seed: room.seed,
    you: publicPlayer(me),
    foe: publicPlayer(foe),
    foeState: foe?.state || null,
    foeAway: !!(foe && !foe.connected),
    shots: room.shots.filter((s) => s.from !== slot),
    boost: room.boost,
    covers: room.covers.slice(),
    lastResult: room.lastResult,
    events: room.events.filter((e) => e.seq > (me?.eventAck || 0)),
    eventSeq: room.eventSeq,
    now: nowMs(),
  };
}

async function loadSession(q, token) {
  if (!token) return null;
  const rows = await q("select body from duel_sessions where token=$1", [token]);
  return rows[0]?.body || null;
}

async function saveSession(q, session) {
  await q(
    `insert into duel_sessions(token, player_id, code, body, updated_at)
     values($1,$2,$3,$4::jsonb,now())
     on conflict (token) do update set player_id=$2, code=$3, body=$4::jsonb, updated_at=now()`,
    [session.token, session.playerId, session.code || null, JSON.stringify(session)],
  );
}

async function loadRoom(q, code) {
  const rows = await q("select body from duel_rooms where code=$1 for update", [code]);
  return rows[0]?.body || null;
}

async function saveRoom(q, room) {
  room.updated = nowMs();
  await q(
    `insert into duel_rooms(code, body, updated_at)
     values($1,$2::jsonb,now())
     on conflict (code) do update set body=$2::jsonb, updated_at=now()`,
    [room.code, JSON.stringify(room)],
  );
}

async function deleteRoom(q, code) {
  await q("delete from duel_rooms where code=$1", [code]);
}

function markSeen(player) {
  player.connected = true;
  player.lastSeen = nowMs();
  player.awaySince = 0;
}

function tickRoom(room) {
  const t = nowMs();
  for (const p of room.players) {
    if (!p) continue;
    if (p.connected && t - p.lastSeen > AWAY_AFTER_MS) {
      p.connected = false;
      p.awaySince = p.awaySince || (p.lastSeen + AWAY_AFTER_MS);
      pushEvent(room, "away", { slot: p.slot });
    }
    if (!p.connected && p.awaySince && t - p.awaySince >= GRACE_MS) {
      p.expired = true;
    }
  }
  if (room.players.some((p) => p?.expired)) {
    const gone = room.players.find((p) => p?.expired);
    const stay = room.players.find((p) => p && !p.expired);
    room.status = "closed";
    room.phase = "closed";
    pushEvent(room, "gone", { slot: gone.slot, winner: stay ? stay.slot : null });
  }
  if (room.ko && t >= room.ko.deadline) resolveKo(room);
  if (room.phase === "ready" && room.playAt && t >= room.playAt) room.phase = "play";
  if (room.phase === "play" || room.phase === "ready") maybeBoost(room, t);
}

function maybeBoost(room, t) {
  if (room.boost || !room.nextBoostAt || t < room.nextBoostAt) return;
  if (room.phase !== "play" && !(room.phase === "ready" && t >= room.playAt)) return;
  const rng = mulberry(hash(`${room.code}/${room.match}/${room.round}/boost/${room.boostN}`));
  room.boost = {
    n: room.boostN,
    x: rng() < 0.5 ? 96 : 304,
    kind: BOOSTS[Math.floor(rng() * 3)],
    at: t,
  };
  room.boostN += 1;
  room.nextBoostAt = 0;
  pushEvent(room, "boost", { boost: room.boost });
}

function startRound(room) {
  room.round = room.wins[0] + room.wins[1] + (room.lastResult?.draw ? room.round : 0) || 1;
  // Round number is wins played + 1, counting draw rounds that awarded no win.
  const played = (room.roundLog || []).length;
  room.round = played + 1;
  room.phase = "ready";
  room.playAt = nowMs() + READY_MS;
  room.seed = hash(`${room.code}/${room.match}/${room.round}`);
  room.boost = null;
  room.boostN = 0;
  room.nextBoostAt = room.playAt + BOOST_FIRST_MS;
  room.covers = [4, 4, 4, 4, 3];
  room.shots = [];
  room.ko = null;
  room.lastResult = null;
  for (const p of room.players) {
    if (!p) continue;
    p.koRound = 0;
    p.state = null;
  }
  pushEvent(room, "round", { round: room.round, match: room.match, seed: room.seed, playAt: room.playAt });
}

function resolveKo(room) {
  if (!room.ko) return;
  const slots = [...new Set(room.ko.slots)];
  room.ko = null;
  const draw = slots.length >= 2;
  let winner = null;
  if (!draw && slots.length === 1) winner = slots[0] === 0 ? 1 : 0;
  if (!draw && winner != null) room.wins[winner] += 1;
  room.roundLog = room.roundLog || [];
  room.roundLog.push({ round: room.round, winner, draw });
  const matchOver = Math.max(room.wins[0], room.wins[1]) >= 2;
  room.phase = matchOver ? "matchover" : "roundover";
  room.status = matchOver ? "over" : "playing";
  room.lastResult = { round: room.round, winner, draw, wins: room.wins.slice(), matchOver };
  room.boost = null;
  pushEvent(room, "result", room.lastResult);
}

function beginMatch(room) {
  room.status = "playing";
  room.match = room.match || 1;
  room.wins = [0, 0];
  room.roundLog = [];
  room.round = 0;
  startRound(room);
  pushEvent(room, "matched", {
    match: room.match,
    players: room.players.map(publicPlayer),
  });
}

async function uniqueCode(q) {
  for (let i = 0; i < 12; i++) {
    const code = newCode();
    const rows = await q("select code from duel_rooms where code=$1", [code]);
    if (!rows.length) return code;
  }
  throw new Error("Could not allocate a duel code.");
}

async function findQuickWaiter(q, exceptToken) {
  const rows = await q("select body from duel_rooms where (body->>'kind')='quick' and (body->>'status')='waiting' for update");
  const all = rows.map((r) => r.body);
  // Searching again replaces this player's earlier search, so nobody can match with the old room.
  for (const room of all.filter((r) => r.players[0]?.token === exceptToken)) {
    room.status = "closed";
    room.phase = "closed";
    await saveRoom(q, room);
  }
  // A waiting browser checks in several times a second. A quiet one has probably left.
  const t = nowMs();
  const rooms = all.filter((r) => r.players[0] && r.players[0].token !== exceptToken && !r.players[1]
    && t - r.players[0].lastSeen <= AWAY_AFTER_MS);
  rooms.sort((a, b) => a.created - b.created);
  return rooms[0] || null;
}

function applyState(player, raw = {}) {
  player.state = {
    m: clamp(raw.m, 1, 99) | 0,
    r: clamp(raw.r, 1, 20) | 0,
    h: clamp(raw.h, 0, 3) | 0,
    x: clamp(raw.x, 42, 358),
    d: raw.d ? 1 : 0,
    a: raw.a == null ? -1 : clamp(raw.a, -1, 1),
    s: raw.s ? 1 : 0,
    b: raw.b ? 1 : 0,
    boost: typeof raw.boost === "string" ? raw.boost : null,
    c: Array.isArray(raw.c) ? raw.c.slice(0, 5).map((v) => clamp(v, 0, 8) | 0) : null,
  };
  if (player.state.c) {
    // Cover damage only goes down.
  }
}

function mergeCovers(room, incoming) {
  if (!Array.isArray(incoming)) return;
  for (let i = 0; i < 5; i++) {
    const v = incoming[i];
    if (Number.isFinite(v) && v < room.covers[i]) room.covers[i] = Math.max(0, v | 0);
  }
}

export async function handleOp(input) {
  const op = String(input?.op || "");
  const gear = input?.gear ? cleanGear(input.gear) : null;
  return withTx(async (q) => {
    if (op === "hello") {
      const token = newToken();
      const session = { token, playerId: token.slice(0, 10), code: null, gear: gear || cleanGear({}), created: nowMs() };
      await saveSession(q, session);
      return { ok: true, token, playerId: session.playerId };
    }

    const token = String(input?.token || "");
    const session = await loadSession(q, token);
    if (!session) return { ok: false, error: "Session expired. Reload and try again." };
    if (gear) session.gear = gear;

    const reply = async (room, slot, extra = {}) => {
      if (room) {
        tickRoom(room);
        if (room.status === "closed") {
          await saveRoom(q, room);
        } else {
          await saveRoom(q, room);
        }
      }
      session.code = room && room.status !== "closed" ? room.code : session.code;
      await saveSession(q, session);
      return { ok: true, ...extra, room: room ? snapshot(room, slot ?? 0) : null };
    };

    if (op === "leave") {
      if (session.code) {
        const room = await loadRoom(q, session.code);
        if (room) {
          const slot = room.players.findIndex((p) => p?.token === token);
          if (slot >= 0) {
            pushEvent(room, "gone", { slot, winner: slot === 0 ? 1 : 0 });
            room.status = "closed";
            room.phase = "closed";
            await saveRoom(q, room);
          }
        }
      }
      session.code = null;
      await saveSession(q, session);
      return { ok: true, left: true };
    }

    if (op === "host") {
      if (session.code) {
        const old = await loadRoom(q, session.code);
        if (old && old.status !== "closed") {
          old.status = "closed";
          await saveRoom(q, old);
        }
      }
      const code = await uniqueCode(q);
      const host = emptyPlayer(0, session.gear, token);
      const room = makeRoom(code, "private", host);
      session.code = code;
      await saveRoom(q, room);
      await saveSession(q, session);
      return { ok: true, room: snapshot(room, 0) };
    }

    if (op === "quick") {
      const waiting = await findQuickWaiter(q, token);
      if (waiting) {
        const room = await loadRoom(q, waiting.code);
        if (room && room.status === "waiting" && !room.players[1]) {
          room.players[1] = emptyPlayer(1, session.gear, token);
          beginMatch(room);
          session.code = room.code;
          await saveRoom(q, room);
          await saveSession(q, session);
          return { ok: true, room: snapshot(room, 1) };
        }
      }
      const code = await uniqueCode(q);
      const host = emptyPlayer(0, session.gear, token);
      const room = makeRoom(code, "quick", host);
      session.code = code;
      await saveRoom(q, room);
      await saveSession(q, session);
      return { ok: true, room: snapshot(room, 0) };
    }

    if (op === "join") {
      const code = String(input.code || "").toLowerCase();
      if (!/^[a-z0-9]{4}$/.test(code)) return { ok: false, error: "Codes have 4 letters or numbers." };
      const room = await loadRoom(q, code);
      if (!room || room.status === "closed") return { ok: false, error: "No one is waiting with that code." };
      tickRoom(room);
      const existing = room.players.findIndex((p) => p?.token === token);
      if (existing >= 0) {
        markSeen(room.players[existing]);
        await saveRoom(q, room);
        return { ok: true, room: snapshot(room, existing) };
      }
      if (room.players[0] && room.players[1]) {
        return { ok: false, error: "That duel already has two players.", full: true };
      }
      if (room.status !== "waiting" || room.players[1]) {
        return { ok: false, error: "That duel already has two players.", full: true };
      }
      room.players[1] = emptyPlayer(1, session.gear, token);
      beginMatch(room);
      session.code = code;
      await saveRoom(q, room);
      await saveSession(q, session);
      return { ok: true, room: snapshot(room, 1) };
    }

    if (!session.code) return { ok: false, error: "You are not in a duel." };
    const room = await loadRoom(q, session.code);
    if (!room) return { ok: false, error: "That duel is gone." };
    const slot = room.players.findIndex((p) => p?.token === token);
    if (slot < 0) return { ok: false, error: "You are not in that duel." };
    const me = room.players[slot];
    const wasAway = !me.connected;
    markSeen(me);
    tickRoom(room);
    if (wasAway && me.connected && room.status !== "closed") pushEvent(room, "back", { slot });

    if (room.status === "closed") {
      await saveRoom(q, room);
      session.code = null;
      await saveSession(q, session);
      return { ok: true, room: snapshot(room, slot), closed: true };
    }

    if (op === "poll" || op === "ping") {
      if (input.eventAck) me.eventAck = Math.max(me.eventAck || 0, input.eventAck | 0);
      return reply(room, slot);
    }

    if (op === "state") {
      applyState(me, input.state || {});
      mergeCovers(room, input.state?.c);
      if (input.eventAck) me.eventAck = Math.max(me.eventAck || 0, input.eventAck | 0);
      return reply(room, slot);
    }

    if (op === "shot") {
      const s = input.shot || {};
      room.shotSeq += 1;
      const shot = {
        id: room.shotSeq,
        from: slot,
        match: room.match,
        round: clamp(s.round, 1, 20) | 0,
        x0: clamp(s.x0, 42, 358),
        tx: clamp(s.tx, -100, 500),
        p: clamp(s.p, 0, 1),
        k: pick([...BANDS, "smash"], s.k, "classic"),
      };
      room.shots.push(shot);
      if (room.shots.length > 40) room.shots.splice(0, room.shots.length - 40);
      pushEvent(room, "shot", { shot });
      return reply(room, slot, { shotId: shot.id });
    }

    if (op === "ko") {
      const round = clamp(input.round, 1, 20) | 0;
      if (round === room.round && (room.phase === "play" || room.phase === "ready" || room.phase === "roundover")) {
        me.koRound = round;
        if (!room.ko || room.ko.round !== round) room.ko = { round, slots: [slot], deadline: nowMs() + KO_WINDOW_MS };
        else if (!room.ko.slots.includes(slot)) room.ko.slots.push(slot);
        if (room.ko.slots.length >= 2) resolveKo(room);
      }
      return reply(room, slot);
    }

    if (op === "boost") {
      const n = input.n | 0;
      if (room.boost && room.boost.n === n) {
        const taken = room.boost;
        room.boost = null;
        room.nextBoostAt = nowMs() + BOOST_NEXT_MS;
        pushEvent(room, "boostTaken", { n, slot, kind: taken.kind, x: taken.x });
      }
      return reply(room, slot);
    }

    if (op === "next") {
      if (room.phase === "roundover" && room.lastResult && !room.lastResult.matchOver) startRound(room);
      return reply(room, slot);
    }

    if (op === "rematch") {
      me.rematch = true;
      const foe = foeOf(room, slot);
      if (foe?.rematch) {
        room.match += 1;
        room.wins = [0, 0];
        room.roundLog = [];
        room.status = "playing";
        for (const p of room.players) if (p) p.rematch = false;
        startRound(room);
        pushEvent(room, "rematch", { match: room.match });
      } else {
        pushEvent(room, "wantRematch", { slot });
      }
      return reply(room, slot);
    }

    if (op === "resume") {
      markSeen(me);
      return reply(room, slot, { resumed: true });
    }

    return reply(room, slot);
  });
}

export async function sweep() {
  const rows = await sql("select code, body from duel_rooms");
  for (const row of rows) {
    const room = row.body;
    const t = nowMs();
    if (t - (room.updated || 0) > 2 * 60 * 60 * 1000) {
      await sql("delete from duel_rooms where code=$1", [row.code]);
    }
  }
}
