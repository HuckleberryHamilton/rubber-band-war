// One screen that says whether the duel server is healthy.   node status.mjs
import fs from 'node:fs';
import path from 'node:path';
import { layout, loadEnvFile, run, git, health, readText, isWin, TASKS, DEFAULT_PORT } from './common.mjs';

const L = layout();
const conf = { ...process.env, ...loadEnvFile(L.conf) };
const port = Number(conf.PORT || DEFAULT_PORT);
const row = (k, v) => console.log('  ' + k.padEnd(14) + ' ' + v);
const task = (name) => {
  if (!isWin) return 'n/a (not Windows)';
  const r = run('schtasks', ['/query', '/tn', name, '/fo', 'LIST']);
  if (!r.ok) return 'not installed';
  return (/^\s*Status:\s*(.+)$/im.exec(r.out) || [, 'installed'])[1].trim();
};

console.log(`Rubber band war status  (${new Date().toLocaleString()})\n`);
row('duel server', task(TASKS.server));
row('auto-update', task(TASKS.update));
row('tunnel task', task(TASKS.tunnel));
const tun = (() => { try { return JSON.parse(readText(path.join(L.state, 'tunnel.json'), 'null')); } catch { return null; } })();
row('tunnel', tun?.url ? `${tun.url} (since ${tun.since ? new Date(tun.since).toLocaleString() : '?'})` : 'no address yet');
row('play link', tun?.note ? tun.note : tun?.publishedUrl ? `game page points at ${tun.publishedUrl} (published ${new Date(tun.published).toLocaleString()})` : 'not published yet');
const h = await health(port, 3000);
row('game', h ? `answering on 127.0.0.1:${port}, build ${h.build}` : `NOT ANSWERING on 127.0.0.1:${port}   (see ${path.join(L.logs, 'server.log')})`);
row('version', (git(L.app, ['log', '-1', '--format=%h  %s  (%cr)']).stdout.trim() || '?') + ` [${conf.RBW_BRANCH || 'main'}]`);
const last = readText(path.join(L.state, 'update.log')).split('\n').pop();
if (last) row('last update', last);
const bad = readText(path.join(L.state, 'bad-commit'));
if (bad) row('ATTENTION', `commit ${bad.slice(0, 7)} failed to deploy, so the last good version keeps running. See ${path.join(L.state, 'test.log')} and install.log`);
if (fs.existsSync(path.join(L.state, 'halt'))) row('ATTENTION', 'paused (rubber resume starts it again)');
console.log('\nRecent server log:');
console.log(readText(path.join(L.logs, 'server.log')).split('\n').slice(-8).map((l) => '  ' + l.slice(0, 160)).join('\n') || '  (none yet)');
