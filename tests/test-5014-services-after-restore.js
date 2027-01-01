'use strict';
/*
  test-5014-services-after-restore.js

      node tests/test-5014-services-after-restore.js

  Issue #5014: a restore brings a deleted person back, and the recorded
  request has to take them out again. For the site and for voice this runs
  the whole sequence on made-up people in a scratch folder:

    1. a restored folder that still holds the person
    2. the service started with no request: they are still there, so nothing
       but the request takes them out below
    3. scripts/vps/Delete-Person.ps1 -Reapply -Delete, the real script, over a
       record that names them
    4. the service's own program started: site/server.js, and voice-server.js
       under Server-Log.js as its task runs it
    5. no file in the folder names them, by account or by character, and
       every file that named somebody else still does
    6. a second start, and the same again

  The site keeps one thing on purpose: a mark in roster.json for each of their
  character numbers, with a time and nothing else, until every game server has
  let go of them (#3677). It is looked at apart.

  The bot's half is bot/tests/test-5014-bot-after-restore.py, because only the
  bot's job has discord.py. The game server's is Rehearse-Restore -Deletion.
  Nothing leaves this machine.
*/
const { spawn, spawnSync } = require('child_process');
const { EventEmitter } = require('events');
const fs = require('fs');
const os = require('os');
const path = require('path');
const siteFiles = require('./site-files');

const REPO = path.resolve(__dirname, '..');
let pass = 0, fail = 0;
function yes(what, cond, more) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what + (more ? ': ' + more : '')); }
}
function put(p, v) {
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, typeof v === 'string' ? v : JSON.stringify(v));
}

const ME = '911111111111111111', YOU = '922222222222222222';
const P1 = 73500017, PY = 73600018;
const scratch = fs.mkdtempSync(path.join(process.env.THORNSWOOD_TEMP || os.tmpdir(), 'thornswood-5014-'));
const BOX = path.join(scratch, 'box');
const SITE = path.join(BOX, 'Thornswood-Docs'), VOICE = path.join(BOX, 'Thornswood-Voice');
const RECORD = path.join(scratch, 'Thornswood-Deletions');

// Every file under a folder that names one of these, by its path from there.
// The site's marks (above) are left out of roster.json, and nothing else is.
function naming(root, ids) {
  const out = [];
  (function walk(dir) {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) { walk(p); continue; }
      let text = fs.readFileSync(p, 'latin1');
      if (e.name === 'roster.json') {
        const r = JSON.parse(text);
        delete r.deleted;
        text = JSON.stringify(r);
      }
      if (ids.some((id) => text.indexOf(String(id)) >= 0)) out.push(path.relative(root, p).split(path.sep).join('/'));
    }
  })(root);
  return out.sort();
}
const mine = (root) => naming(root, [ME, P1]);
const yours = (root) => naming(root, [YOU, PY]);

// The real script, as Restore-Box.ps1 runs it after a backup is put back.
function reapply() {
  const at = (n) => path.join(BOX, n);
  const r = spawnSync('pwsh', ['-NoProfile', '-NonInteractive', '-File', path.join(REPO, 'scripts', 'vps', 'Delete-Person.ps1'), '-Reapply', '-Delete',
    '-SiteRoot', SITE, '-GameRoot', at('Thornswood-Server'), '-DevGameRoot', at('Thornswood-Server-Dev'),
    '-VoiceRoot', VOICE, '-DevVoiceRoot', at('Thornswood-Voice-Dev'), '-BotRoot', at('Thornswood-Bot'),
    '-RecordRoot', RECORD, '-AllowGamingPc'], { encoding: 'utf8' });
  if (r.error) throw r.error;
  return { code: r.status, out: r.stdout + r.stderr };
}

// ---- the site
function restoreSite() {
  fs.rmSync(SITE, { recursive: true, force: true });
  siteFiles.copy(SITE);
  put(path.join(SITE, 'config.json'), { password: 'not-a-real-password', secret: 'not-a-real-secret-not-a-real-secret', botKey: 'not-a-real-key',
    discord: { clientId: '', clientSecret: '', botToken: '', guildId: '', invite: '' }, admins: [],
    gameCheckPort: 1, onlineFile: path.join(SITE, 'online.json') });
  const D = path.join(SITE, 'data'), FB = path.join(D, 'for-bot'), UP = path.join(SITE, 'uploads');
  const at = Date.now() - 3600000;
  const both = (row) => [row(ME, P1, 'mine'), row(YOU, PY, 'yours')];
  put(path.join(D, 'linked.json'), { [ME]: { name: 'Mine', profiles: [P1] }, [YOU]: { name: 'Yours', profiles: [PY] } });
  put(path.join(D, 'rules-accepted.json'), { [ME]: { at }, [YOU]: { at } });
  put(path.join(D, 'settings.json'), { [ME]: { at, files: {} }, [YOU]: { at, files: {} } });
  put(path.join(D, 'signins.json'), both((id) => ({ id, at, ip: '203.0.113.1' })));
  put(path.join(D, 'pcs.json'), both((id) => ({ id, at, pc: 'a'.repeat(32) })));
  put(path.join(D, 'logos.json'), both((account, p, n) => ({ id: n, server: 'main', key: 'book:' + n, account, state: 'sent', at })));
  put(path.join(D, 'sessions.json'), both((who, profile, n) => ({ session: 's-' + n, who, profile, start: at, end: at + 1000 })));
  for (const s of both((who, profile, n) => ({ session: 's-' + n, who, logs: { 'launcher.log': 'x' } }))) put(path.join(D, 'session-logs', s.session + '.json'), s);
  put(path.join(FB, 'trouble.json'), both((who, profile, n) => ({ session: 's-' + n, who, profile, at })));
  put(path.join(FB, 'inbox.json'), both((discordId) => ({ kind: 'ticket', ticket: 'apply', discordId, at })).concat(both((id, profileId) => ({ kind: 'help', profileId, at }))));
  put(path.join(FB, 'prayers.json'), both((id, profileId, n) => ({ id: n, profileId, at })));
  put(path.join(D, 'roster.json'), { who: { [P1]: { name: 'Mine', at }, [PY]: { name: 'Yours', at } },
    books: { main: { [P1]: { name: 'Mine', at }, [PY]: { name: 'Yours', at } } },
    servers: { main: { checked: [P1, PY], held: [P1, PY] } } });
  put(path.join(D, 'gallery-pending.json'), both((discordId, p, n) => ({ name: n + '-waiting.webm', discordId, at })));
  put(path.join(D, 'gallery.json'), both((id, p, n) => ({ name: n + '-shown.webm', url: '/shot/' + n + '-shown.webm' })));
  const notes = {};
  for (const [id, n] of [[ME, 'mine'], [YOU, 'yours']]) {
    for (const kind of ['waiting', 'shown']) {
      notes[n + '-' + kind + '.webm'] = { discordId: id, at };
      put(path.join(UP, n + '-' + kind + '.webm'), 'a picture');
    }
  }
  put(path.join(UP, 'uploads.json'), notes);
}
async function startSite() {
  const srv = spawn(process.execPath, ['server.js'], { cwd: SITE, stdio: ['ignore', 'pipe', 'pipe'],
    env: Object.assign({}, process.env, { THORNSWOOD_DOCS_PORT: '0', THORNSWOOD_GITHUB_API: 'http://127.0.0.1:1', THORNSWOOD_DOCS_LOCAL: '1', THORNSWOOD_CHAT_DIR: path.join(scratch, 'no-chat') }) });
  const gone = new Promise((ok) => srv.once('close', ok));
  try { return await siteFiles.saying(srv, (out) => /\[thornswood-docs\] (ready|NOT READY): /.test(out), 'ready'); }
  finally { srv.kill(); await gone; }
}

// ---- voice
function restoreVoice() {
  fs.rmSync(VOICE, { recursive: true, force: true });
  fs.mkdirSync(VOICE, { recursive: true });
  for (const n of ['voice-server.js', 'headlines.js']) fs.copyFileSync(path.join(REPO, 'voice', n), path.join(VOICE, n));
  fs.copyFileSync(path.join(REPO, 'scripts', 'vps', 'Server-Log.js'), path.join(VOICE, 'server-log.js'));
  const d = new Date(), two = (n) => String(n).padStart(2, '0');
  const day = d.getFullYear() + '-' + two(d.getMonth() + 1) + '-' + two(d.getDate());
  const line = (profileId, text) => JSON.stringify({ at: Date.now(), kind: 'say', profileId, name: 'x', text }) + '\n';
  put(path.join(VOICE, 'chat', day + '.jsonl'), line(P1, 'one') + line(PY, 'two') + line(P1, 'three'));
  // Which game notices each character was already told (voice-server.js, #8797).
  put(path.join(VOICE, 'chat', 'notices-told.json'), { [P1]: { 'cart:1': 4 }, [PY]: { 'cart:1': 2 } });
}
/* Waits for srv's own "listening on ...:port" line and gives the port it
   names, as every harness that starts the voice service does (#1703). */
function listening(srv, port) {
  return new Promise((ok, bad) => {
    let out = '';
    const said = (d) => {
      out += d;
      const m = /\[voice\] listening on \S+:(\d+)/.exec(out);
      if (m && (port === 0 || Number(m[1]) === port)) { end(null, Number(m[1])); }
    };
    const more = (d) => { out += d; };
    const gone = (code) => end(new Error((/EADDRINUSE/.test(out) ? 'something else already holds port ' + port + ', so ' : '') +
                                         'the voice service stopped (exit ' + code + ') before it was listening. It printed:\n' + out));
    function end(err, got) {
      srv.stdout.removeListener('data', said);
      srv.stderr.removeListener('data', more);
      srv.removeListener('exit', gone);
      if (err) { bad(err); } else { ok(got); }
    }
    srv.stdout.on('data', said);
    srv.stderr.on('data', more);
    srv.on('exit', gone);
  });
}
// Voice under its log writer. The writer puts all voice prints in voice.log
// and nothing on its own output, so what this start adds to that file is
// handed on as the service's output.
async function startVoice() {
  const log = path.join(VOICE, 'voice.log');
  let read = fs.existsSync(log) ? fs.statSync(log).size : 0;
  const from = read;
  const env = Object.assign({}, process.env, { THORNSWOOD_VOICE_PORT: '0', THORNSWOOD_VOICE_BIND: '127.0.0.1', THORNSWOOD_SITE: '' });
  delete env.THORNSWOOD_CHAT_DIR;
  delete env.THORNSWOOD_NOTICE_FILE;
  // Voice is stopped by its own process id, and the writer then ends by
  // itself, once voice has ended. Stopping the writer instead left voice in
  // this folder for a moment after the writer was gone, and Windows deletes
  // no folder a program is running in. Node loads this file first in both
  // programs, and only voice writes its id down.
  const pidFile = path.join(scratch, 'voice.pid'), first = path.join(scratch, 'say-pid.js');
  fs.rmSync(pidFile, { force: true });
  put(first, "if (/voice-server\\.js$/.test(process.argv[1] || '')) require('fs').writeFileSync(" + JSON.stringify(pidFile) + ', String(process.pid));\n');
  env.NODE_OPTIONS = ((env.NODE_OPTIONS || '') + ' --require ' + JSON.stringify(first)).trim();
  const writer = spawn(process.execPath, ['server-log.js', '--log', log, '--days', '90', '--stamp', 'voice-server.js'],
    { cwd: VOICE, env, stdio: ['ignore', 'ignore', 'pipe'] });
  const srv = new EventEmitter();
  srv.stdout = new EventEmitter();
  srv.stderr = writer.stderr;
  const gone = new Promise((ok) => writer.once('close', ok));
  const look = () => {
    if (!fs.existsSync(log)) return;
    const all = fs.readFileSync(log);
    if (all.length > read) { const more = all.subarray(read); read = all.length; srv.stdout.emit('data', more.toString('utf8')); }
  };
  const tail = setInterval(look, 50);
  writer.once('exit', (code) => { look(); srv.emit('exit', code); });
  try {
    const port = await listening(srv, 0);
    if (!port) throw new Error('voice said no port');
  } finally {
    clearInterval(tail);
    if (writer.exitCode === null && writer.signalCode === null) process.kill(Number(fs.readFileSync(pidFile, 'utf8')));
    await gone;
  }
  return fs.readFileSync(log).subarray(from).toString('utf8');
}

async function sequence(name, root, restore, start, tookIt) {
  console.log('\n' + name);
  restore();
  const had = mine(root), others = yours(root);
  yes(name + ': the restored folder holds the person, and somebody else', had.length > 0 && others.length > 0, JSON.stringify([had, others]));
  await start();
  let now = mine(root);
  yes('  a start with no request leaves every one of those files naming them', had.every((f) => now.indexOf(f) >= 0),
    'gone from ' + had.filter((f) => now.indexOf(f) < 0).join(', '));

  restore();
  const re = reapply();
  const request = path.join(root, name === 'the site' ? 'data' : '.', 'deletion-requests.json');
  yes('  Delete-Person.ps1 -Reapply asks it again', re.code === 0 && /REAPPLIED/.test(re.out) && fs.existsSync(request), re.out);
  const said = await start();
  now = mine(root);
  yes('  its own start takes the request, says so and deletes it', tookIt.test(said) && !fs.existsSync(request), said);
  yes('  no file names them any more', now.length === 0, 'still in ' + now.join(', '));
  yes('  every file that named somebody else still does', JSON.stringify(yours(root)) === JSON.stringify(others), JSON.stringify(yours(root)));
  const again = await start();
  now = mine(root);
  yes('  after a second start they are still gone', now.length === 0, 'in ' + now.join(', '));
  yes('  and it had no request to take', !tookIt.test(again) && !fs.existsSync(request));
  yes('  and everybody else is still there', JSON.stringify(yours(root)) === JSON.stringify(others), JSON.stringify(yours(root)));
}

(async () => {
  try {
    put(path.join(RECORD, 'requests.jsonl'), JSON.stringify({ at: '2026-12-01T00:00:00Z', discordId: ME, profiles: [P1], by: 'Tester' }) + '\n');
    await sequence('the site', SITE, restoreSite, startSite, /deletion requests: 1 person\(s\): .*done, and the request is gone/);
    const marks = JSON.parse(fs.readFileSync(path.join(SITE, 'data', 'roster.json'), 'utf8')).deleted || {};
    yes('  what the roster keeps is their character number with a time, and nothing else',
      Object.keys(marks).join() === String(P1) && Object.keys(marks[P1]).sort().join() === 'at,clear', JSON.stringify(marks));
    yes('  their pictures went and the other person\'s stayed',
      fs.readdirSync(path.join(SITE, 'uploads')).filter((n) => /\.webm$/.test(n)).sort().join() === 'yours-shown.webm,yours-waiting.webm');
    await sequence('voice', VOICE, restoreVoice, startVoice, /deletions: chat: .*the request is done, and gone/);
    // A character with no line of chat left, only what they were told.
    restoreVoice();
    for (const n of fs.readdirSync(path.join(VOICE, 'chat'))) if (/\.jsonl$/.test(n)) fs.rmSync(path.join(VOICE, 'chat', n));
    reapply();
    await startVoice();
    yes('  somebody with no chat left is asked for and taken out as well', mine(VOICE).length === 0, 'still in ' + mine(VOICE).join(', '));
  } catch (e) {
    yes('the harness ran to the end', false, (e && e.stack) || String(e));
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }
  console.log('');
  console.log(pass + ' passed, ' + fail + ' failed');
  process.exitCode = fail ? 1 : 0;
})();
