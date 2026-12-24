// Keeps the game server running. Started at boot by the "RubberBandWar"
// scheduled task. If the server exits (a crash, or an update asking for a
// restart through state/stop.request) it is started again a moment later.
//   state/hold  : wait before starting again (an update is swapping packages)
//   state/halt  : stop for good (rubber pause and rubber uninstall make it)
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { layout, loadEnvFile, sleep, git, shortId } from './common.mjs';

const L = layout();
for (const d of [L.state, L.data, L.logs]) fs.mkdirSync(d, { recursive: true });
/** rubber.env, read again before each start so "rubber restart" picks up edits */
const settings = () => {
  const conf = loadEnvFile(L.conf);
  delete conf.PLAYLINK_TOKEN; // the game has no use for the GitHub token the tunnel uses
  return conf;
};
const stopFile = path.join(L.state, 'stop.request');
const haltFile = path.join(L.state, 'halt');
const holdFile = path.join(L.state, 'hold');
const logFile = path.join(L.logs, 'server.log');

if (!fs.existsSync(path.join(L.app, 'server.js'))) { console.error('supervise: no game found in ' + L.app); process.exit(2); }

let child = null;
let stopping = false;
const quit = async () => {
  stopping = true;
  fs.writeFileSync(stopFile, 'stop');
  await sleep(4000);
  if (child && child.exitCode === null) child.kill();
  process.exit(0);
};
for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(sig, quit);

/** Wait while an update holds the server down; a hold older than 15 minutes is left over. */
async function waitForHold() {
  while (!stopping && fs.existsSync(holdFile)) {
    try { if (Date.now() - fs.statSync(holdFile).mtimeMs > 15 * 60 * 1000) { fs.rmSync(holdFile, { force: true }); break; } } catch { break; }
    await sleep(1000);
  }
}

while (!stopping) {
  await waitForHold();
  if (stopping || fs.existsSync(haltFile)) break;
  fs.rmSync(stopFile, { force: true });
  try { if (fs.statSync(logFile).size > 20 * 1024 * 1024) fs.renameSync(logFile, logFile + '.1'); } catch { /* no log yet */ }
  const out = fs.openSync(logFile, 'a');
  const started = Date.now();
  const conf = settings();
  const build = shortId(git(L.app, ['rev-parse', 'HEAD']).stdout) || 'unknown';
  child = spawn(process.execPath, ['server.js'], {
    cwd: L.app,
    env: {
      ...process.env,
      ...conf,
      NODE_ENV: 'production',
      NODE_NO_WARNINGS: '1',
      STOP_FILE: stopFile,
      RBW_BUILD: build,
      RBW_PGLITE_DIR: conf.RBW_PGLITE_DIR || L.data,
    },
    stdio: ['ignore', out, out],
    windowsHide: true,
  });
  await new Promise((res) => child.on('exit', res).on('error', res));
  fs.closeSync(out);
  if (stopping || fs.existsSync(haltFile)) break;
  // a server that dies right after starting should not spin the CPU,
  // unless an update asked for the stop on purpose
  // (an update that rolls back asks again, which ends the wait at once)
  const asked = fs.existsSync(stopFile) || fs.existsSync(holdFile);
  const wait = !asked && Date.now() - started < 10000 ? 30 : 1;
  for (let i = 0; i < wait && !stopping; i++) {
    await sleep(1000);
    if (i > 0 && (fs.existsSync(stopFile) || fs.existsSync(holdFile))) break;
  }
}
