/*
  test-7843-caption-choices.js

      node voice\tests\test-7843-caption-choices.js

  #7843. The voice service kept each person's caption choices,
  { t: 'captions', share, see }, by profile, and told none of the person's
  connections what they were. The P switches are in the game, so they arrive
  on the game's chat connection, but the launcher's voice connection
  (VoiceSession.cs) holds the microphone and has to decide whether to make
  words at all (#4605), and it could not know whether sharing was on.

  Against the real voice-server.js, with THORNSWOOD_CAPTIONS=on:

    1. A connection is told the profile's choices when it joins: sharing off
       and seeing on, with captions on for this service.
    2. { t: 'captions', share: true } on one connection reaches the profile's
       other connection as { t: 'captions', share: true, see: true, on: true },
       and the sender's own as well.
    3. A connection that joins afterwards is told sharing is on.
    4. Somebody else's connection is told nothing of it.
    5. The same choice said again sends nothing more.

  With THORNSWOOD_CAPTIONS unset a join says on: true; explicit off remains available.

  VOICE_SERVER points it at another copy of voice-server.js, which is how it
  is shown to fail on the code before #7843. Writes only to a temp folder,
  on a loopback port the system hands out.
*/
'use strict';
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const os = require('os');
const http = require('http');

const REPO_DIR = path.join(__dirname, '..', '..');
const SERVER = process.env.VOICE_SERVER || path.join(REPO_DIR, 'voice', 'voice-server.js');
const HEADLINES = path.join(path.dirname(SERVER), 'headlines.js');

let pass = 0, fail = 0;
function yes(what, cond, got) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what + (got === undefined ? '' : '\n      got ' + JSON.stringify(got))); }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/* Waits for the service's own "listening on ...:port" line (#7364): given
   port 0 it takes the port the service says it bound; given a port, it waits
   for that one. If the service stops first, the error says why, with what it
   printed. It keeps no clock of its own (#7859). */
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

function siteThatSaysYes() {
  return new Promise((ok) => {
    const site = http.createServer((req, res) => {
      req.resume();
      req.on('end', () => {
        if (req.method === 'POST' && req.url === '/api/play/owns') {
          res.writeHead(200, { 'content-type': 'application/json' }).end('{"ok":true}');
        } else {
          res.writeHead(404).end();
        }
      });
    });
    site.listen(0, '127.0.0.1', () => { site.unref(); ok('http://127.0.0.1:' + site.address().port); });
  });
}
let SITE = '';

/* A join token as the launcher gets one: minted by the service on its own clock (#1867). */
function joinToken(port, pid) {
  return new Promise((ok, bad) => {
    const body = JSON.stringify({ profileId: pid, ticket: 'a ticket the stand-in site takes' });
    const req = http.request({ host: '127.0.0.1', port: port, path: '/token', method: 'POST', agent: false,
                               headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(body) } }, (res) => {
      let b = '';
      res.on('data', (d) => { b += d; });
      res.on('end', () => {
        let doc = null;
        try { doc = JSON.parse(b); } catch (e) { bad(new Error('the token answer was not JSON: ' + b.slice(0, 200))); return; }
        if (res.statusCode === 200 && doc && typeof doc.token === 'string') { ok(doc.token); return; }
        bad(new Error('the service minted no token for profile ' + pid + ': ' + res.statusCode + ' ' + b.slice(0, 200)));
      });
    });
    req.on('error', bad);
    req.end(body);
  });
}

async function service(captions) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ts-7843-'));
  fs.copyFileSync(SERVER, path.join(dir, 'voice-server.js'));
  fs.copyFileSync(HEADLINES, path.join(dir, 'headlines.js'));
  const env = Object.assign({}, process.env, {
    THORNSWOOD_VOICE_PORT: '0',
    THORNSWOOD_VOICE_BIND: '127.0.0.1',
    THORNSWOOD_SITE: SITE,
    THORNSWOOD_CHAT_DIR: path.join(dir, 'chat')
  });
  delete env.THORNSWOOD_CAPTIONS;
  for (const k of Object.keys(env)) { if (k.indexOf('THORNSWOOD_CAPTION_') === 0) delete env[k]; }
  if (captions != null) { env.THORNSWOOD_CAPTIONS = captions; }
  const srv = spawn(process.execPath, ['voice-server.js'], { cwd: dir, env: env });
  const port = await listening(srv, 0);
  srv.stdout.on('data', () => { });
  srv.stderr.on('data', () => { });
  const socks = [];
  return {
    port: port, socks: socks,
    stop: async () => {
      for (const c of socks) c.ws.close();
      const gone = new Promise((r) => srv.once('exit', r));
      srv.kill();
      await gone;
      fs.rmSync(dir, { recursive: true, force: true });
    }
  };
}

/* One connection, joined. Keeps every { t: 'captions' } it is sent. */
async function join(svc, profileId, name) {
  const token = await joinToken(svc.port, profileId);
  return new Promise((done, failed) => {
    const ws = new WebSocket('ws://127.0.0.1:' + svc.port + '/', ['thornswood', token]);
    const c = { ws: ws, name: name, told: [] };
    let ok = false;
    ws.onopen = () => ws.send(JSON.stringify({ t: 'join', profileId: profileId, name: name }));
    ws.onmessage = (ev) => {
      const m = JSON.parse(ev.data);
      if (m.t === 'captions') { c.told.push(m); }
      if (m.t === 'welcome' && !ok) { ok = true; svc.socks.push(c); done(c); }
    };
    ws.onerror = () => { if (!ok) { failed(new Error('socket error joining ' + name)); } };
  });
}
const send = (c, m) => c.ws.send(JSON.stringify(m));
/* Until c has been told n choices, or the harness's own time runs out. */
async function told(c, n) {
  for (let i = 0; i < 100 && c.told.length < n; i++) await sleep(20);
  return c.told;
}

(async () => {
  SITE = await siteThatSaysYes();

  console.log('THORNSWOOD_CAPTIONS=on:');
  {
    const svc = await service('on');
    try {
      const game = await join(svc, 101, 'Aela');
      const t1 = await told(game, 1);
      yes('1 a joining connection is told the choices: sharing off, seeing on, captions on',
          t1.length === 1 && same(t1[0], { t: 'captions', share: false, see: true, on: true }), t1);

      const voice = await join(svc, 101, 'Aela');
      const other = await join(svc, 102, 'Brand');
      await told(voice, 1); await told(other, 1);
      const before = { game: game.told.length, voice: voice.told.length, other: other.told.length };

      send(game, { t: 'captions', share: true });
      const tv = await told(voice, before.voice + 1);
      yes('2 share:true on the game\'s connection reaches the voice connection as { share: true, see: true, on: true }',
          tv.length === before.voice + 1 && same(tv[tv.length - 1], { t: 'captions', share: true, see: true, on: true }), tv);
      const tg = await told(game, before.game + 1);
      yes('  and the sender\'s own connection is told it too',
          tg.length === before.game + 1 && same(tg[tg.length - 1], { t: 'captions', share: true, see: true, on: true }), tg);

      const later = await join(svc, 101, 'Aela');
      const tl = await told(later, 1);
      yes('3 a connection that joins afterwards is told sharing is on',
          tl.length >= 1 && same(tl[tl.length - 1], { t: 'captions', share: true, see: true, on: true }), tl);

      await sleep(200);
      yes('4 somebody else\'s connection is told nothing of it', other.told.length === before.other, other.told);

      const settled = voice.told.length;
      send(game, { t: 'captions', share: true });
      await sleep(300);
      yes('5 the same choice said again sends nothing more', voice.told.length === settled, voice.told);
    } finally { await svc.stop(); }
  }

  console.log('\nTHORNSWOOD_CAPTIONS unset:');
  {
    const svc = await service(null);
    try {
      const c = await join(svc, 201, 'Cass');
      const t = await told(c, 1);
      yes('6 a joining connection is told captions default on for this service',
          t.length === 1 && same(t[0], { t: 'captions', share: false, see: true, on: true }), t);
    } finally { await svc.stop(); }
  }
})().catch((e) => {
  fail++;
  console.log('FAIL  the harness itself: ' + String(e && e.stack || e).replace(/\n/g, '\n      '));
}).then(() => {
  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  process.exitCode = fail ? 1 : 0;
});
