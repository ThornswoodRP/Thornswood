/*
  test-10550-who-spoke.js

      node voice/tests/test-10550-who-spoke.js

  #10550. Speaking gives away somebody invisible. The chat and voice both run
  through the voice service, so it tells the gamemode who has spoken since it
  last asked for the commands (GET /commands, "spoke", by profile). This
  proves that against the real voice-server.js:

    1. a plain line, a whisper and a shout count; /me, /do, /ooc and a command
       don't;
    2. each is said once, and somebody holding their talk key is said for as
       long as they hold it;
    3. somebody staff have silenced is heard by nobody, so they don't count.

  Writes only to a temp folder, on a loopback port the system hands out.
*/
'use strict';
const { spawn } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');

const VOICE_DIR = path.join(__dirname, '..');
let pass = 0, fail = 0;
function yes(what, cond, why) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what + (why === undefined ? '' : ' ' + JSON.stringify(why))); }
}

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'thornswood-who-spoke-'));
for (const name of ['voice-server.js', 'headlines.js']) { fs.copyFileSync(path.join(VOICE_DIR, name), path.join(dir, name)); }
const KEY = crypto.randomBytes(32).toString('hex');
fs.writeFileSync(path.join(dir, 'token-key.txt'), KEY);
const url64 = (b) => b.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
function tokenFor(profileId) {
  const body = 'v2.' + profileId + '.' + Date.now() + '.' + url64(crypto.randomBytes(16));
  return body + '.' + url64(crypto.createHmac('sha256', KEY).update(body).digest());
}

const srv = spawn(process.execPath, ['voice-server.js'], {
  cwd: dir,
  env: Object.assign({}, process.env, {
    THORNSWOOD_VOICE_PORT: '0', THORNSWOOD_SITE: '', THORNSWOOD_CHAT_DIR: path.join(dir, 'chat')
  })
});
let printed = '';
const listening = new Promise((ok, bad) => {
  const more = (d) => {
    printed += d;
    const m = /\[voice\] listening on \S+:(\d+)/.exec(printed);
    if (m) { ok(Number(m[1])); }
  };
  srv.stdout.on('data', more);
  srv.stderr.on('data', more);
  srv.on('exit', (code) => bad(new Error('the voice service stopped (exit ' + code + '):\n' + printed)));
});

let port = 0;
const sockets = [];
function join(profileId, name) {
  return new Promise((ok, bad) => {
    const ws = new WebSocket('ws://127.0.0.1:' + port + '/', ['thornswood', tokenFor(profileId)]);
    sockets.push(ws);
    const c = { say: (text) => ws.send(JSON.stringify({ t: 'chat', text: text })),
                talk: (on) => ws.send(JSON.stringify({ t: 'talk', on: on })) };
    ws.onopen = () => ws.send(JSON.stringify({ t: 'join', profileId: profileId, name: name }));
    ws.onmessage = (ev) => { if (JSON.parse(ev.data).t === 'welcome') { ok(c); } };
    ws.onerror = () => bad(new Error('could not join'));
  });
}
const ask = async () => (await fetch('http://127.0.0.1:' + port + '/commands')).json();
/* What the service says once it has read everything c sent before this: a
   command goes last, and the ask that hands it out has read the rest. */
let mark = 0;
async function after(c) {
  const line = '/mark' + (++mark), who = new Set();
  c.say(line);
  for (;;) {
    const doc = await ask();
    doc.spoke.forEach((p) => who.add(p));
    if (doc.commands.some((x) => x.text === line)) { return Array.from(who).sort(); }
  }
}
const is = (got, want) => JSON.stringify(got) === JSON.stringify(want);

(async function () {
  port = await listening;
  const aela = await join(101, 'Aela'), brand = await join(102, 'Brand');
  yes('nobody has spoken yet, and a command is not speech', is(await after(aela), []));
  for (const line of ['Hello there.', '/w Come closer.', '/s Over here!']) {
    aela.say(line);
    const got = await after(aela);
    yes('"' + line + '" is speech', is(got, [101]), got);
    yes('  and is said once', is(await after(aela), []));
  }
  await new Promise((r) => setTimeout(r, 3000)); // the chat's own limit on lines
  for (const line of ['/me waves.', '/do The door creaks.', '/ooc brb']) {
    brand.say(line);
    const got = await after(brand);
    yes('"' + line + '" is not', is(got, []), got);
  }
  brand.talk(true);
  yes('somebody whose talk key is down is speaking', is(await after(brand), [102]));
  yes('  for as long as it is', is(await after(brand), [102]));
  brand.talk(false);
  await after(brand);
  yes('  and not after', is(await after(brand), []));
  const silenced = await fetch('http://127.0.0.1:' + port + '/silenced', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ profiles: { 102: Date.now() + 600000 } })
  });
  brand.talk(true);
  const got = await after(brand);
  yes('somebody silenced is heard by nobody', silenced.status < 300 && is(got, []), [silenced.status, got]);
})().catch((e) => { fail++; console.log('FAIL  the harness threw: ' + (e && e.stack || e)); })
  .then(() => {
    for (const ws of sockets) { ws.close(); }
    srv.removeAllListeners('exit');
    srv.on('exit', () => { fs.rmSync(dir, { recursive: true, force: true }); });
    srv.kill();
    console.log('\n' + pass + ' passed, ' + fail + ' failed');
    process.exitCode = fail ? 1 : 0;
  });
