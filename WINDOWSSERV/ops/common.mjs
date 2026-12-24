// Shared helpers for the Windows kit. Plain Node, no packages, and nothing
// here is Windows-only, so the same code is tested on Linux too.
// Adapted from SomethingWicked's WINDOWSSERV kit; everything is renamed so
// both games can run on the same PC without touching each other.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

export const isWin = process.platform === 'win32';
export const APP = 'rubber-band-war';
export const DEFAULT_PORT = 8390;
/** Scheduled task names (SomethingWicked's all start with SomethingWicked). */
export const TASKS = { server: 'RubberBandWar', update: 'RubberBandWar-Update', tunnel: 'RubberBandWar-Tunnel' };

/** Where everything lives. RBW_HOME overrides (used by tests). */
export function layout(env = process.env) {
  const home = path.resolve(env.RBW_HOME || (isWin ? 'C:\\RubberBandWar' : path.join(os.homedir(), 'RubberBandWar-server')));
  return {
    home,
    app: path.resolve(env.RBW_APP_DIR || path.join(home, 'app')),
    state: path.join(home, 'state'),
    data: path.join(home, 'data'),
    logs: path.join(home, 'logs'),
    conf: env.RBW_CONF || path.join(home, 'rubber.env'),
  };
}

/** Read KEY=value lines (comments with #, no quotes needed). */
export function loadEnvFile(file) {
  const out = {};
  let text = '';
  try { text = fs.readFileSync(file, 'utf8'); } catch { return out; }
  for (const raw of text.replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const i = line.indexOf('=');
    if (i < 1) continue;
    out[line.slice(0, i).trim()] = line.slice(i + 1).trim();
  }
  return out;
}

export function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

/** Run a program to completion. Never throws. */
export function run(cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, { encoding: 'utf8', windowsHide: true, maxBuffer: 64 * 1024 * 1024, ...opts });
  return { ok: r.status === 0, code: r.status, stdout: r.stdout || '', out: (r.stdout || '') + (r.stderr || '') + (r.error ? String(r.error.message) : '') };
}

export function git(app, args) { return run('git', ['-c', 'safe.directory=*', ...args], { cwd: app }); }

/**
 * npm's own script, run with this node. On Windows "npm" is npm.cmd, which
 * Node will not start without a shell, so the scripts never call it by name.
 * @returns {string|null}
 */
export function npmCli(env = process.env) {
  const dir = path.dirname(process.execPath);
  const tries = [
    env.NPM_CLI,
    path.join(dir, 'node_modules', 'npm', 'bin', 'npm-cli.js'),            // Windows installs
    path.join(dir, '..', 'lib', 'node_modules', 'npm', 'bin', 'npm-cli.js'), // Linux and macOS installs
  ].filter(Boolean);
  return tries.find((f) => fs.existsSync(f)) || null;
}

/** npm ci for the game's packages (no dev tools: the browser test is not run here). */
export function npmCi(cwd) {
  const cli = npmCli();
  if (!cli) return { ok: false, code: null, stdout: '', out: 'npm was not found next to node (' + process.execPath + ')' };
  return run(process.execPath, [cli, 'ci', '--omit=dev', '--no-audit', '--no-fund', '--loglevel=error'], { cwd });
}

/** The tests the PC runs before an update goes live (no browser needed). */
export function runServerTests(cwd) {
  const cli = npmCli();
  if (!cli) return { ok: false, code: null, stdout: '', out: 'npm was not found next to node' };
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT; // inside a test run this would swallow the nested results
  return run(process.execPath, [cli, 'run', '--silent', 'test:server'], { cwd, env });
}

/**
 * GET /api/health on the local game server. Null if nothing answers, or if
 * something other than this game answers on that port.
 */
export async function health(port, timeoutMs = 2000) {
  try {
    const r = await fetch(`http://127.0.0.1:${port}/api/health`, { signal: AbortSignal.timeout(timeoutMs) });
    if (!r.ok) return null;
    const j = await r.json();
    return j?.ok && j.app === APP ? j : null;
  } catch { return null; }
}

export function readText(file, fallback = '') { try { return fs.readFileSync(file, 'utf8').trim(); } catch { return fallback; } }

/** Append a timestamped line to state/update.log (kept to the last 300 lines). */
export function logLine(stateDir, msg) {
  const line = `${new Date().toISOString().replace('T', ' ').slice(0, 19)} ${msg}`;
  console.log(line);
  try {
    const f = path.join(stateDir, 'update.log');
    const old = readText(f).split('\n').filter(Boolean);
    fs.writeFileSync(f, [...old, line].slice(-300).join('\n') + '\n');
  } catch { /* logging must never break an update */ }
}

/** The short commit id the server reports as its build. */
export function shortId(sha) { return String(sha || '').trim().slice(0, 12); }
