/*
  test-4665-voice-forward.js

      node voice\tests\test-4665-voice-forward.js

  #4665, option V3 (decided 26 Oct): voice goes through the voice service,
  which forwards each packet only to the people in range. Until now the
  audio never reached the service: each launcher sent it straight to every
  person on its roster, and each listener's own machine decided what it
  played. This proves the service half against the real voice-server.js,
  over real sockets:

    1. Off unless THORNSWOOD_VOICE_FORWARD is on: the roster does not say
       forward, and a binary frame goes to nobody, as before.
    2. On: the roster says forward: true, and a packet goes, byte for byte
       and marked with the speaker's peer id, to exactly the people in the
       same cell below the launcher's silent edge (1.7, 6 or 30 metres). Not
       back to the speaker, not through a wall into another cell, not past
       the reach.
    3. A personal voice mute (/voicemute) stops that speaker's packets to
       that listener only; staff silence (/silenced) stops all of them.
    4. A game page whose launcher holds the audio (voice: false) is sent
       none, and can send none.
    5. Ten at once, then one each 18 ms. Malformed packets and packets
       before the join go nowhere and close nothing.
    6. /health counts where they went.

  VOICE_SERVER points it at another copy of voice-server.js, which is how it
  was shown to fail on the code before #4665. Writes only to a temp folder,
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
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/* Waits for srv's own "listening on ...:port" line and gives the port it
   names, as test-most.js does. Each copy starts on port 0, so the system
   gives it a port as it binds (#7364). Given another port, it waits for
   that one. If the service stops first, the error says why, with what it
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

/* A join token as the launcher gets one, minted by the service. */
function joinToken(port, pid) {
  return new Promise((ok, bad) => {
    const body = JSON.stringify({ profileId: pid, ticket: 'a ticket the stand-in site takes' });
    const req = http.request({ host: '127.0.0.1', port: port, path: '/token', method: 'POST', agent: false,
                               headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(body) } }, (res) => {
      let b = '';
      res.on('data', (d) => { b += d; });
      res.on('end', () => {
        let doc = null;
        try { doc = JSON.parse(b); } catch (e) { doc = null; }
        if (res.statusCode === 200 && doc && typeof doc.token === 'string') { ok(doc.token); return; }
        bad(new Error('the service minted no token for profile ' + pid + ': ' + res.statusCode + ' ' + b.slice(0, 200)));
      });
    });
    req.on('error', bad);
    req.end(body);
  });
}

async function service(forward) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ts-4665-'));
  fs.copyFileSync(SERVER, path.join(dir, 'voice-server.js'));
  fs.copyFileSync(HEADLINES, path.join(dir, 'headlines.js'));
  const env = Object.assign({}, process.env, {
    THORNSWOOD_VOICE_PORT: '0',
    THORNSWOOD_VOICE_BIND: '127.0.0.1',
    THORNSWOOD_SITE: SITE,
    THORNSWOOD_CHAT_DIR: path.join(dir, 'chat'),
    THORNSWOOD_CHAT_RANGE: ''
  });
  delete env.THORNSWOOD_VOICE_FORWARD;
  if (forward != null) { env.THORNSWOOD_VOICE_FORWARD = forward; }
  const srv = spawn(process.execPath, ['voice-server.js'], { cwd: dir, env: env });
  let log = '';
  srv.stdout.on('data', (d) => { log += d; });
  srv.stderr.on('data', (d) => { log += d; });
  const port = await listening(srv, 0);
  const base = 'http://127.0.0.1:' + port;
  const socks = [];
  return {
    port: port, base: base, socks: socks,
    log: () => log,
    health: async () => (await fetch(base + '/health')).json(),
    stop: async () => {
      for (const c of socks) { try { c.ws.close(); } catch (e) { } }
      if (srv.exitCode === null) {
        await new Promise((r) => { srv.once('exit', r); srv.kill(); });
      }
      try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { }
    }
  };
}

/* One connection, joined. Keeps every binary frame and the newest roster. */
async function join(svc, profileId, name, voice) {
  const token = await joinToken(svc.port, profileId);
  return new Promise((done, failed) => {
    const ws = new WebSocket('ws://127.0.0.1:' + svc.port + '/', ['thornswood', token]);
    ws.binaryType = 'arraybuffer';
    const c = { ws: ws, profileId: profileId, name: name, peer: 0, roster: null, got: [], closed: false };
    let ok = false;
    ws.onopen = () => {
      const msg = { t: 'join', profileId: profileId, name: name };
      if (voice === false) msg.voice = false;
      ws.send(JSON.stringify(msg));
    };
    ws.onmessage = (ev) => {
      if (typeof ev.data !== 'string') { c.got.push(Buffer.from(ev.data)); c.lastAt = Date.now(); return; }
      let m;
      try { m = JSON.parse(ev.data); } catch (e) { return; }
      if (m.t === 'welcome') { ok = true; c.peer = m.peer; svc.socks.push(c); done(c); }
      if (m.t === 'peers') { c.roster = m; }
      if (m.t === 'pos' || m.t === 'moved') {
        const ownRow = m.who && m.who[c.profileId];
        if (ownRow && ownRow.angleZ !== undefined) c.positionMark = ownRow.angleZ;
      }
    };
    ws.onclose = () => { c.closed = true; };
    ws.onerror = () => { if (!ok) { failed(new Error('socket error joining ' + name)); } };
    ws.addEventListener('close', (ev) => failed(new Error('the socket closed (code ' + ev.code + ') before its welcome')));
  });
}
const send = (c, m) => c.ws.send(JSON.stringify(m));

async function post(svc, route, doc) {
  const r = await fetch(svc.base + route, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(doc)
  });
  return r.status;
}

/* The road near Whiterun. A unit is a seventieth of a metre: Dagny is at
   Aela's elbow (1 m), Brand 5 m off, Cass 21 m up the road,
   Fenrig 100 m, and Eorlund 1.4 m away through the wall of the inn,
   its own cell. */
const ROAD = 'Tamriel';
const INN = 'WhiterunBanneredMare';
const ALL = {
  Aela:    { profileId: 101, pos: [0, 0, 0], cell: ROAD, actor: 0xff000101 },
  Brand:   { profileId: 102, pos: [350, 0, 0], cell: ROAD, actor: 0xff000102 },
  Cass:    { profileId: 103, pos: [1500, 0, 0], cell: ROAD, actor: 0xff000103 },
  Dagny:   { profileId: 104, pos: [70, 0, 0], cell: ROAD, actor: 0xff000104 },
  Eorlund: { profileId: 105, pos: [100, 0, 0], cell: INN, actor: 0xff000105 },
  Fenrig:  { profileId: 106, pos: [7000, 0, 0], cell: ROAD, actor: 0xff000106 }
};
const NAMES = Object.keys(ALL);
function place(svc, angleZ = 0) {
  return post(svc, '/positions', { who: NAMES.map((n) => Object.assign({ name: n, angleZ }, ALL[n])) });
}

let positionMark = 0;
async function placeBeforeSpeaking(svc, speaker) {
  // The /positions response only confirms receipt. The next position tick
  // refreshes the audible roster, which may have emptied during a slow run.
  // Changing the fixture's facing produces a wire update without moving anyone.
  const mark = ++positionMark;
  const deadline = Date.now() + 5000;
  do {
    if (await place(svc, mark) !== 204) throw new Error('Voice service refused the test positions');
    const refreshAt = Date.now() + 400;
    while (speaker.positionMark !== mark && Date.now() < refreshAt) await sleep(20);
    if (speaker.positionMark === mark) return;
  } while (Date.now() < deadline);
  throw new Error('No position tick before audio from ' + speaker.name);
}

/* A packet as a launcher sends it: [0x01][seq u16][Opus]. */
function packet(seq, opus) {
  const b = Buffer.alloc(3 + opus.length);
  b[0] = 0x01;
  b.writeUInt16BE(seq & 0xffff, 1);
  opus.copy(b, 3);
  return b;
}
const OPUS = Buffer.from([0x78, 0x0b, 0xe4, 0x51, 0x9a, 0x00, 0xff, 0x3c, 0x81, 0x7e]);

/* Sends from c, waits for the names expected, then a little longer for
   anybody who should not have it. Who got one, sorted. */
async function speak(svc, c, frames, expect) {
  await placeBeforeSpeaking(svc, c);
  for (const s of svc.socks) { s.got.length = 0; }
  svc.sentAt = Date.now();
  for (const f of frames) { c.ws.send(f); }
  const want = svc.socks.filter((s) => (expect || []).indexOf(s.name) >= 0);
  const until = Date.now() + 3000;
  while (Date.now() < until && !want.every((s) => s.got.length > 0)) { await sleep(20); }
  await sleep(250);
  return Array.from(new Set(svc.socks.filter((s) => s.got.length > 0).map((s) => s.label || s.name))).sort();
}
function heardBy(got, want) {
  const ok = same(got, want);
  if (!ok) { console.log('      heard by ' + (got.join(', ') || 'nobody') + ', not ' + (want.join(', ') || 'nobody')); }
  return ok;
}

/* Everyone joined and placed, and each roster naming the others in view. */
async function room(svc) {
  const c = {};
  for (const n of NAMES) { c[n] = await join(svc, ALL[n].profileId, n); }
  await place(svc);
  const until = Date.now() + 5000;
  while (Date.now() < until && !(c.Aela.roster && c.Aela.roster.peers.length >= 4)) { await sleep(20); }
  return c;
}

// ----------------------------------------------------------------- off ----
async function off() {
  console.log('');
  console.log('THORNSWOOD_VOICE_FORWARD unset, which is how every service is left until the launcher sends to it:');
  const svc = await service(null);
  try {
    const c = await room(svc);
    yes('OFF the roster does not say forward', !!c.Aela.roster && c.Aela.roster.forward === undefined);
    yes('OFF a packet goes to nobody', heardBy(await speak(svc, c.Aela, [packet(1, OPUS)], []), []));
    yes('OFF and the connection that sent it stays open', !c.Aela.closed);
    const h = await svc.health();
    yes('OFF /health says forwarding is off', !!h.voiceForward && h.voiceForward.on === false && h.voiceForward.out === 0);
  } finally { await svc.stop(); }
}

// ------------------------------------------------------------------ on ----
async function on() {
  console.log('');
  console.log('THORNSWOOD_VOICE_FORWARD=on:');
  const svc = await service('on');
  try {
    const c = await room(svc);
    yes('ON the roster says forward: true', !!c.Aela.roster && c.Aela.roster.forward === true);

    // Before anything: a packet from a connection that never joined.
    const stray = new WebSocket('ws://127.0.0.1:' + svc.port + '/', ['thornswood', await joinToken(svc.port, 107)]);
    await new Promise((r) => { stray.onopen = r; });
    for (const s of svc.socks) { s.got.length = 0; }
    stray.send(packet(1, OPUS));
    await sleep(300);
    yes('ON a packet before the join goes to nobody', svc.socks.every((s) => s.got.length === 0));
    stray.close();

    // #10143: read the launcher's actual distances. One unit inside,
    // exactly at silence, and one unit outside, along three different axes.
    const host = fs.readFileSync(path.join(REPO_DIR, 'launcher', 'app', 'VoiceSession.cs'), 'utf8');
    const units = Number(/const double UNITS_PER_METRE = ([\d.]+)/.exec(host)[1]);
    const ranges = [...host.matchAll(/\{ "(\w+)",\s+new Range \{[^}]*Quiet = ([\d.]+)/g)];
    yes('the launcher names all three modes and their silent distances',
        same(ranges.map((m) => m[1]).sort(), ['local', 'whisper', 'yell']) && units > 0);
    const saved = [ALL.Dagny.pos, ALL.Brand.pos, ALL.Cass.pos];
    for (const [, mode, metres] of ranges) {
      const edge = Math.round(Number(metres) * units);
      ALL.Dagny.pos = [edge - 1, 0, 0];
      ALL.Brand.pos = [0, edge, 0];
      ALL.Cass.pos = [0, 0, edge + 1];
      send(c.Aela, { t: 'vmode', mode });
      await sleep(150);
      yes(mode + ' forwards only inside the launcher cutoff at ' + metres + ' m',
          heardBy(await speak(svc, c.Aela, [packet(6, OPUS)], ['Dagny']), ['Dagny']));
      await sleep(1100);
    }
    [ALL.Dagny.pos, ALL.Brand.pos, ALL.Cass.pos] = saved;
    send(c.Aela, { t: 'vmode', mode: 'local' });
    await sleep(1100);

    const local = await speak(svc, c.Aela, [packet(7, OPUS)], ['Brand', 'Dagny']);
    yes('ON talking, Aela is heard by Brand (5 m) and Dagny (1 m) only: not herself, not Eorlund through the wall, not Cass (21 m) or Fenrig (100 m)',
        heardBy(local, ['Brand', 'Dagny']));
    const f = c.Dagny.got[0];
    const want = Buffer.concat([Buffer.from([0x01]), Buffer.alloc(4), Buffer.from([0x00, 0x07]), OPUS]);
    want.writeUInt32BE(c.Aela.peer, 1);
    yes('ON what Dagny gets is [0x01][Aela\'s peer id][seq][the Opus, byte for byte]', !!f && f.equals(want));
    yes('ON one packet in, one packet out to each', c.Dagny.got.length === 1 && c.Brand.got.length === 1);

    send(c.Aela, { t: 'vmode', mode: 'whisper' });
    await sleep(150);
    yes('ON whispering (1.7 m), only Dagny', heardBy(await speak(svc, c.Aela, [packet(8, OPUS)], ['Dagny']), ['Dagny']));
    await sleep(1100);
    send(c.Aela, { t: 'vmode', mode: 'yell' });
    await sleep(150);
    yes('ON yelling (30 m), Brand, Cass and Dagny, still not through the wall or to Fenrig',
        heardBy(await speak(svc, c.Aela, [packet(9, OPUS)], ['Brand', 'Cass', 'Dagny']), ['Brand', 'Cass', 'Dagny']));
    await sleep(1100);
    send(c.Aela, { t: 'vmode', mode: 'local' });
    await sleep(150);

    yes('ON (Brand turns Aela\'s voice off)', await post(svc, '/voicemute', { by: { 102: [101] } }) === 200);
    yes('ON Brand\'s mute: Dagny still hears Aela, Brand does not',
        heardBy(await speak(svc, c.Aela, [packet(10, OPUS)], ['Dagny']), ['Dagny']));
    yes('ON and Brand\'s mute is his alone: Aela still hears Brand',
        heardBy(await speak(svc, c.Brand, [packet(11, OPUS)], ['Aela', 'Dagny']), ['Aela', 'Dagny']));
    await post(svc, '/voicemute', { by: {} });

    yes('ON (staff silence Aela)', await post(svc, '/silenced', { profiles: { 101: Date.now() + 60000 } }) === 200);
    yes('ON silenced, Aela is heard by nobody', heardBy(await speak(svc, c.Aela, [packet(12, OPUS)], []), []));
    yes('ON and Dagny, who is not silenced, still is',
        heardBy(await speak(svc, c.Dagny, [packet(13, OPUS)], ['Aela', 'Brand']), ['Aela', 'Brand']));
    await post(svc, '/silenced', { profiles: {} });
    await sleep(150);
    yes('ON once the silence is lifted, Aela is heard again',
        heardBy(await speak(svc, c.Aela, [packet(14, OPUS)], ['Brand', 'Dagny']), ['Brand', 'Dagny']));

    // Dagny's game page, as it joins when her launcher holds the audio.
    const page = await join(svc, 104, 'Dagny', false);
    page.label = 'Dagny\'s game page';
    yes('ON a game page whose launcher holds the audio is sent none',
        heardBy(await speak(svc, c.Aela, [packet(15, OPUS)], ['Brand', 'Dagny']), ['Brand', 'Dagny']));
    yes('ON and what it sends goes to nobody', heardBy(await speak(svc, page, [packet(16, OPUS)], []), []));

    await sleep(300);
    const burst = [];
    for (let i = 0; i < 40; i++) burst.push(packet(100 + i, OPUS));
    await speak(svc, c.Aela, burst, ['Dagny']);
    // The service lets ten through, then one more for each 18 ms of its own
    // clock (#9148). It took the forty after svc.sentAt and passed the last
    // one on before Dagny's lastAt, so over that time at most ten and one
    // each 18 ms can get through, however long a busy machine took.
    const through = c.Dagny.got.length;
    const span = c.Dagny.lastAt - svc.sentAt;
    const most = 10 + Math.ceil(span / 18);
    yes('ON forty at once: the ten of a burst, then one each 18 ms (' + through + ' in ' + span + ' ms, at most ' + most + ')',
        through >= 10 && through <= most && through < 40);

    await sleep(300);
    const bad = [Buffer.from([0x01, 0x00]), Buffer.concat([Buffer.from([0x02, 0x00, 0x01]), OPUS]),
                 packet(200, Buffer.alloc(1276, 7))];
    yes('ON too short, the wrong kind, or longer than Opus allows: nobody hears it',
        heardBy(await speak(svc, c.Aela, bad, []), []));
    yes('ON and the connection that sent them stays open', !c.Aela.closed);
    yes('ON the largest Opus packet still goes',
        heardBy(await speak(svc, c.Aela, [packet(201, Buffer.alloc(1275, 7))], ['Brand', 'Dagny']), ['Brand', 'Dagny']));

    const h = await svc.health();
    const v = h.voiceForward || {};
    yes('ON /health says it is on and counts where they went (' + JSON.stringify(v) + ')',
        v.on === true && v.out > 0 && v.silenced === 1 && v.tooFast >= 40 - through && v.bad >= 4 && v.in >= v.out / 3);
  } finally { await svc.stop(); }
}

(async () => {
  SITE = await siteThatSaysYes();
  await off();
  await on();
})().catch((e) => {
  fail++;
  console.log('FAIL  the harness itself: ' + String(e && e.stack || e).replace(/\n/g, '\n      '));
}).then(() => {
  console.log('');
  console.log(pass + ' passed, ' + fail + ' failed');
  process.exitCode = fail ? 1 : 0;
});
