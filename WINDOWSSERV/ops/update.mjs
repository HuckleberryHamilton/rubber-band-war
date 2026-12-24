// Pull the branch. If it moved, install and test the new version in a separate
// copy while the game keeps running, then put it live and restart the game.
// Duels in progress pause for a second or two and carry on: rooms and players
// are kept in the database, and pages reconnect by themselves.
// If anything fails, the last good version stays (or is put back), and the
// same broken commit is not tried again until a new push.
// Runs every minute from the "RubberBandWar-Update" task.
// By hand:  node update.mjs [--force]   (--force restarts even with nothing new;
//           SKIP_TESTS=1 skips the tests)
import fs from 'node:fs';
import path from 'node:path';
import { layout, loadEnvFile, git, health, sleep, readText, logLine, npmCi, runServerTests, shortId, DEFAULT_PORT } from './common.mjs';

const force = process.argv.includes('--force');
const L = layout();
const conf = { ...process.env, ...loadEnvFile(L.conf) };
const branch = conf.RBW_BRANCH || 'main';
const port = Number(conf.PORT || DEFAULT_PORT);
fs.mkdirSync(L.state, { recursive: true });
const stopFile = path.join(L.state, 'stop.request');
const holdFile = path.join(L.state, 'hold');
const stage = path.join(L.state, 'stage');
const say = (m) => logLine(L.state, m);
const writeLog = (name, text) => { try { fs.writeFileSync(path.join(L.state, name), text); } catch { /* ignore */ } };

// one update at a time (a lock older than 20 minutes is treated as left over)
const lock = path.join(L.state, 'update.lock');
try {
  try { if (Date.now() - fs.statSync(lock).mtimeMs > 20 * 60 * 1000) fs.rmSync(lock); } catch { /* none */ }
  fs.closeSync(fs.openSync(lock, 'wx'));
} catch { console.log('update: another update is running'); process.exit(0); }
process.on('exit', () => {
  try { fs.rmSync(lock, { force: true }); } catch { /* ignore */ }
  try { fs.rmSync(holdFile, { force: true }); } catch { /* never leave the game held down */ }
});

const unstage = () => {
  git(L.app, ['worktree', 'remove', '--force', stage]);
  fs.rmSync(stage, { recursive: true, force: true });
  git(L.app, ['worktree', 'prune']);
};

/** Healthy, running this commit, and (when oldPid is given) a new process. */
async function waitHealthy(commit, oldPid, seconds = Number(process.env.RBW_HEALTH_WAIT || 60)) {
  for (let i = 0; i < seconds; i++) {
    const h = await health(port);
    if (h && h.build === shortId(commit) && (oldPid == null || h.pid !== oldPid)) return true;
    await sleep(1000);
  }
  return false;
}

async function waitDown(seconds = 30) {
  for (let i = 0; i < seconds; i++) {
    if (!(await health(port, 1000))) return true;
    await sleep(1000);
  }
  return false;
}

/** Ask the running game to stop cleanly; the supervisor starts it again. */
async function restartAndWait(commit) {
  const before = await health(port);
  fs.writeFileSync(stopFile, 'stop');
  return waitHealthy(commit, before?.pid ?? null);
}

/**
 * Put a commit in the live folder. Packages are reinstalled only when
 * package.json or package-lock.json changed, with the game held down meanwhile
 * (Windows will not replace files a running program has open).
 */
async function goLive(commit, packages) {
  if (!packages) {
    if (!git(L.app, ['reset', '--quiet', '--hard', commit]).ok) return 'git reset';
    return (await restartAndWait(commit)) ? '' : 'restart / health check';
  }
  fs.writeFileSync(holdFile, 'packages');
  fs.writeFileSync(stopFile, 'stop');
  if (!(await waitDown())) { fs.rmSync(holdFile, { force: true }); return 'stopping the game for new packages'; }
  if (!git(L.app, ['reset', '--quiet', '--hard', commit]).ok) { fs.rmSync(holdFile, { force: true }); return 'git reset'; }
  const ci = npmCi(L.app);
  writeLog('install.log', ci.out);
  fs.rmSync(holdFile, { force: true });
  if (!ci.ok) return 'npm ci (see state/install.log)';
  return (await waitHealthy(commit, null)) ? '' : 'restart / health check';
}

async function main() {
  const cur = git(L.app, ['rev-parse', 'HEAD']).stdout.trim();
  if (!cur) { console.error('update: ' + L.app + ' is not a git checkout'); return 2; }
  if (!git(L.app, ['fetch', '--quiet', 'origin', branch]).ok) { console.error('update: fetch failed (network?)'); return 0; }
  const next = git(L.app, ['rev-parse', 'FETCH_HEAD']).stdout.trim();
  const bad = readText(path.join(L.state, 'bad-commit'));
  if (next === cur && !force) return 0;
  if (next === bad && !force) return 0; // wait for a new push

  say(`update: ${cur.slice(0, 7)} -> ${next.slice(0, 7)} (${branch})`);
  const markBad = () => fs.writeFileSync(path.join(L.state, 'bad-commit'), next);

  // 1. install and test the new version beside the live one
  unstage();
  const wt = git(L.app, ['worktree', 'add', '--detach', '--force', stage, next]);
  if (!wt.ok) { writeLog('install.log', wt.out); say(`update: FAILED to check out ${next.slice(0, 7)} (see state/install.log)`); return 1; }
  const ci = npmCi(stage);
  writeLog('install.log', ci.out);
  if (!ci.ok) { say(`update: FAILED at npm ci (see state/install.log). Still running ${cur.slice(0, 7)}.`); markBad(); unstage(); return 1; }
  if (process.env.SKIP_TESTS !== '1') {
    const t = runServerTests(stage);
    writeLog('test.log', t.out);
    if (!t.ok) { say(`update: FAILED at tests (see state/test.log). Still running ${cur.slice(0, 7)}.`); markBad(); unstage(); return 1; }
  }
  unstage();

  // 2. put it live
  const packages = next !== cur && !git(L.app, ['diff', '--quiet', cur, next, '--', 'package.json', 'package-lock.json']).ok;
  const failed = await goLive(next, packages);
  if (failed) {
    say(`update: FAILED at ${failed}. Putting ${cur.slice(0, 7)} back.`);
    markBad();
    const back = await goLive(cur, packages);
    if (back) say(`update: WARNING the old version did not come back either (${back}). Run: rubber status`);
    return 1;
  }
  say(`update: OK now running ${next.slice(0, 7)}${packages ? ' (new packages installed)' : ''}`);
  fs.writeFileSync(path.join(L.state, 'last-good'), next + '\n');
  fs.rmSync(path.join(L.state, 'bad-commit'), { force: true });
  return 0;
}

process.exitCode = await main();
