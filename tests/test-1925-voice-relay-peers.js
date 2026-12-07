/*
  test-1925-voice-relay-peers.js

      node tests\test-1925-voice-relay-peers.js

  #1925. Every connection to the voice service is a peer on its roster, the
  game's chat socket (game\ui\thornswood-chat.js) included, and the
  launcher's voice (then the page launcher\voice-host.html, C# since #4823,
  launcher\app\VoiceSession.cs) built a WebRTC connection to everybody on
  the roster but itself. While a launcher holds the audio,
  which is the usual case, the game's overlay (game\ui\thornswood-voice.js)
  is in relay mode and takes no signalling, so each of those connections
  sent its offer and candidates through the service and then waited in
  have-local-offer for good, one per person in the room, and the peer count
  the launcher reports counted them. The overlay going into relay mode
  then told the service, through the chat, that its connection carried no
  voice. Since #7002 the overlay carries no voice at all, so the chat says
  so in every join, from the first: the roster marks the socket on the
  first roster that names it, and no launcher builds a connection to it,
  even for a moment.

  1. Three people, each with a launcher holding the audio and a game whose
     chat socket joined. Every launcher holds two connections, one to each
     other launcher, never more, reports 2, and everybody hears everybody
     once the microphones open. No game page made a WebRTC connection or
     asked for a microphone. A game that joins again (a new name is a new
     connection) joins marked, and no launcher builds anything to it.

  2. The service on its own: a join that says it carries no voice is marked
     on the first roster; the mark only ever goes on, once, so a socket that
     sends it again and again, or tries to turn it back, costs the room one
     roster and no more.

  3. The chat on its own: every join says it carries no voice, the first
     and every one after, and nothing else is sent for it.

  The game's pages run in node's vm with their own sources, against a real
  WebSocket to the real voice-server.js, with a browser that counts any
  WebRTC connection or microphone a page asks for. The launchers are the
  launcher's own voice (tests\voice-launcher.js), real connections between
  them, each microphone a tone of its own and each mixer read back for what
  it plays. VOICE_SERVER, VOICE_OVERLAY and VOICE_CHAT point it at other
  copies. Writes only to temp folders, on loopback ports the system hands
  out.
*/
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');
const { spawn } = require('child_process');
const VL = require('./voice-launcher');

const REPO = path.join(__dirname, '..');
const CR = String.fromCharCode(13);
const SERVER = process.env.VOICE_SERVER || path.join(REPO, 'voice', 'voice-server.js');
const OVERLAY = process.env.VOICE_OVERLAY || path.join(REPO, 'game', 'ui', 'thornswood-voice.js');
const CHAT = process.env.VOICE_CHAT || path.join(REPO, 'game', 'ui', 'thornswood-chat.js');
const read = (f) => fs.readFileSync(f, 'utf8').split(CR).join('');

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
async function until(cond, ms) {
  const from = Date.now();
  while (Date.now() - from < (ms || 5000)) {
    if (cond()) return true;
    await sleep(20);
  }
  return !!cond();
}

// ------------------------------------------------------------ the service --
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ts-1925-'));
fs.copyFileSync(SERVER, path.join(dir, 'voice-server.js'));
fs.copyFileSync(path.join(path.dirname(SERVER), 'headlines.js'), path.join(dir, 'headlines.js'));
const KEY = crypto.randomBytes(32).toString('hex');
fs.writeFileSync(path.join(dir, 'token-key.txt'), KEY);
function tokenFor(pid) {
  const b64 = (buf) => buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const body = 'v2.' + pid + '.' + Date.now() + '.' + b64(crypto.randomBytes(16));
  return body + '.' + b64(crypto.createHmac('sha256', KEY).update(body).digest());
}

/* Waits for srv's own "listening on ...:port" line and gives the port it
   names. Each copy starts on port 0, so the system gives it a port as it
   binds and no other process can take that port first (#7364). Given another
   port, it waits for that one. If the service stops first, the error says
   why, with what it printed. It keeps no clock of its own (#7859): the
   harness's clock stops a service that never speaks. */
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
let PORT = 0, BASE = '', srv = null, srvLog = '';
async function start() {
  srv = spawn(process.execPath, ['voice-server.js'], {
    cwd: dir,
    env: Object.assign({}, process.env, {
      THORNSWOOD_VOICE_PORT: '0', THORNSWOOD_VOICE_BIND: '127.0.0.1',
      THORNSWOOD_SITE: '', THORNSWOOD_CHAT_DIR: path.join(dir, 'chat'), THORNSWOOD_CHAT_RANGE: '',
    }),
  });
  srv.stdout.on('data', (d) => { srvLog += d; });
  srv.stderr.on('data', (d) => { srvLog += d; });
  PORT = await listening(srv, 0);
  BASE = 'http://127.0.0.1:' + PORT;
  // Everybody below is in the world, since only somebody in the world holds
  // a voice place and is on the roster (#3570): the gamemode's position
  // feed, stood in for, everybody in one room. A roster names only who is
  // in reach, by a view that goes stale after three seconds without the
  // feed (#5516), so it is sent five times a second, as the gamemode does.
  const who = [601, 602, 603, 701, 702, 703, 801, 802, 803, 804].map((pid) => ({ profileId: pid, pos: [0, 0, 0], angleZ: 0, cell: 'a room' }));
  const post = () => fetch(BASE + '/positions', { method: 'POST', body: JSON.stringify({ who: who }) });
  const fed = await post();
  if (fed.status !== 204) throw new Error('/positions answered ' + fed.status);
  roomFeed = setInterval(() => { post().catch(() => { }); }, 200);
}
let roomFeed = null;
async function health() { return (await fetch(BASE + '/health')).json(); }

// ------------------------------------------------ the browser, stood in for --
/*
  Nothing in a game page should build a WebRTC connection or open a
  microphone (#7002), so this browser has both only to count them.
*/
function rtcFor(page) {
  return function RTCPeerConnection() { page.pcs.push(this); this.close = () => { }; };
}
function mediaFor(page) {
  return { getUserMedia: () => { page.asks++; return Promise.reject(new Error('no microphone in a game page')); } };
}
function element() {
  return { style: {}, className: '', innerHTML: '', textContent: '', id: '', setAttribute: () => { }, appendChild: () => { } };
}
/* Timers the page sets, cleared when its test is done. */
function timersFor(page) {
  return {
    setTimeout: (f, ms) => { const h = setTimeout(f, ms); page.timers.push(h); return h; },
    clearTimeout: (h) => clearTimeout(h),
    setInterval: (f, ms) => { const h = setInterval(f, ms); page.timers.push(h); return h; },
    clearInterval: (h) => clearInterval(h),
  };
}
/*
  The network. The pages ask for wss://thornswood.test/voice/, which Caddy
  carries to the service; here a real WebSocket goes straight to it on
  loopback. Everything the service sends is kept on page.wire as well.
  page.hold() keeps what arrives until page.release(), so a test can have
  two pages make their offers before either reads the other's: the glare
  a slow link makes, every time rather than when the timing falls that way.
*/
function socketFor(page) {
  return function WebSocketToService(url, protocols) {
    page.urls.push(url);
    const real = new WebSocket('ws://127.0.0.1:' + PORT + '/', protocols);
    page.sockets.push(real);
    const self = this;
    self.onopen = self.onmessage = self.onclose = self.onerror = null;
    Object.defineProperty(self, 'readyState', { get: () => real.readyState });
    real.onopen = () => { if (self.onopen) self.onopen({}); };
    const deliver = (data) => {
      let m = null;
      try { m = JSON.parse(data); } catch (e) { }
      if (m) page.wire.push(m);
      if (self.onmessage) self.onmessage({ data: data });
    };
    real.onmessage = (ev) => {
      if (page.held) { page.held.push(() => deliver(ev.data)); return; }
      deliver(ev.data);
    };
    real.onclose = () => { if (self.onclose) self.onclose({}); };
    real.onerror = () => { if (self.onerror) self.onerror({}); };
    self.send = (d) => real.send(d);
    self.close = () => { try { real.close(); } catch (e) { } };
  };
}
function newPage(name, pid, kind) {
  const page = { name: name, pid: pid, kind: kind, pcs: [], asks: 0, said: [], wire: [], urls: [], timers: [],
                 sockets: [], held: null };
  page.hold = () => { page.held = page.held || []; };
  page.release = () => { const q = page.held || []; page.held = null; q.forEach((f) => f()); };
  return page;
}
const pages = [];
function closePage(page) {
  for (const h of page.timers) { clearTimeout(h); clearInterval(h); }
  for (const s of page.sockets) { try { s.onclose = null; s.close(); } catch (e) { } }
}

const CHAT_SRC = read(CHAT);
const OVERLAY_SRC = read(OVERLAY);

/*
  A launcher: its own voice, configured as Voice.cs configures it, with a
  join token for its profile, and every later ask answered with a fresh
  one. Its microphone is a tone of its own.
*/
const launchers = [];
async function launcher(name, pid, tone) {
  const l = await VL.start({ clock: 'real', wire: 'ws', tone: tone, name: name });
  launchers.push(l);
  l.tone = tone;
  l.listeners.push((e) => { if (e.ev === 'host' && e.kind === 'token' && e.text === 'need') l.send({ do: 'token', token: tokenFor(pid) }); });
  await l.send({ do: 'configure', profileId: pid, name: name, token: tokenFor(pid), base: 'https://127.0.0.1:' + PORT });
  return l;
}

/*
  The game's page: the chat file, which holds the socket and joins as soon
  as it has a token, and the voice overlay, which gets on it when the voice
  plugin configures it (page.configure).
*/
function gamePage(name, pid, withToken) {
  const page = newPage(name, pid, 'game');
  const doc = { createElement: () => element(), body: element(), head: element() };
  const box = Object.assign({
    THORNSWOOD: { host: 'thornswood.test', port: 443, profileId: pid, name: name, token: withToken ? tokenFor(pid) : '',
                  base: 'https://thornswood.test/voice' },
    skyrimPlatform: { sendMessage: (to, line) => page.said.push(to + ': ' + line) },
    document: doc,
    navigator: { mediaDevices: mediaFor(page) },
    location: { href: 'file:///Data/Platform/UI/index.html' },
    isSecureContext: true,
    RTCPeerConnection: rtcFor(page),
    WebSocket: socketFor(page),
    fetch: () => Promise.reject(new Error('no launcher here')),
    console: { log: (l) => page.said.push('console: ' + l) },
  }, timersFor(page));
  box.window = box;
  vm.createContext(box);
  vm.runInContext(CHAT_SRC, box, { filename: 'thornswood-chat.js' });
  vm.runInContext(OVERLAY_SRC, box, { filename: 'thornswood-voice.js' });
  page.box = box;
  page.peer = () => Number(box.thornswoodNet.peer()) || 0;
  page.configure = () => box.thornswoodVoice.configure({ profileId: pid });
  pages.push(page);
  return page;
}

// ---------------------------------------------------------------- reading --
/* The page's own lines that say a negotiation went wrong. */
function troubles(page) {
  return page.said.filter((l) => /offer failed|sdp failed|could not offer|listener threw|threw/i.test(l));
}

/* The last peer count a launcher reported to the launcher, and the most it
   reported from its event `from` on. */
function reported(l) {
  const said = l.host('peers');
  return said.length ? Number(said[said.length - 1]) : -1;
}
function maxSince(l, from) {
  return l.events.slice(from).filter((e) => e.ev === 'host' && e.kind === 'peers').reduce((m, e) => Math.max(m, Number(e.text)), 0);
}
function lastRoster(P) {
  const all = P.wire.filter((m) => m.t === 'peers');
  return all.length ? all[all.length - 1] : null;
}
/* Every launcher hears every other's tone in what it plays. */
async function allHear(list) {
  const from = Date.now();
  while (Date.now() - from < 20000) {
    let all = true;
    for (const l of list) {
      const lv = await l.hear(list.filter((o) => o !== l).map((o) => o.tone));
      if (!list.every((o) => o === l || lv[String(o.tone)] > 0.05)) { all = false; break; }
    }
    if (all) return true;
    await sleep(250);
  }
  return false;
}
/* What a launcher said that means a negotiation went wrong. */
const troubleRe = /offer failed|sdp failed|could not offer|listener threw|threw|could not reach/i;
function launcherTroubles(l) { return l.host('log').filter((t) => troubleRe.test(t)); }

// ----------------------------------------------------------------- part 1 --
async function partOne() {
  console.log('1. three people, each with a launcher holding the audio and a game:');
  const L = [await launcher('Aela', 601, 440), await launcher('Brynjolf', 602, 550), await launcher('Camilla', 603, 660)];
  yes('the three launchers join', await until(() => L.every((l) => l.host('status').indexOf('connected') >= 0), 15000));
  const G = [gamePage('Aela', 601, true), gamePage('Brynjolf', 602, true), gamePage('Camilla', 603, true)];
  yes('the three games\' chat sockets join', await until(() => G.every((g) => g.peer() > 0 && g.box.thornswoodNet.isUp())));
  G.forEach((g) => g.configure());
  yes('the roster marks the three chat sockets as carrying no voice',
      await until(() => G.every((g) => {
        const r = lastRoster(g);
        return !!r && r.peers.length === 6 &&
               G.every((h) => r.peers.some((p) => p.peer === h.peer() && p.voice === false)) &&
               r.peers.filter((p) => p.voice !== false).length === 3;
      })));
  const firstNamings = G.map((g) => G[0].wire.find((m) => m.t === 'peers' && m.peers.some((p) => p.peer === g.peer())));
  yes('and so does the first roster that names each of them, because their joins said so',
      firstNamings.every((r, i) => !!r && r.peers.find((p) => p.peer === G[i].peer()).voice === false));
  yes('every launcher holds the two connections to the other launchers (' + L.map(reported).join(', ') + ')',
      await until(() => L.every((l) => reported(l) === 2), 15000));
  yes('and never built one to a chat socket, even for a moment (at most ' + L.map((l) => maxSince(l, 0)).join(', ') + ')',
      L.every((l) => maxSince(l, 0) <= 2));

  for (const l of L) { await l.send({ do: 'ptt', on: true }); }
  yes('with the microphones open, everybody hears everybody', await allHear(L));
  yes('no game page built a WebRTC connection or asked for a microphone',
      G.every((g) => g.pcs.length === 0 && g.asks === 0));

  // A new name closes the chat's connection and opens another, a new peer.
  const marks = L.map((l) => l.events.length);
  const firstId = G[0].peer();
  const asked = () => G[0].said.filter((l) => /^thornswood-front: token\? 601$/.test(l)).length;
  const n = asked();
  G[0].box.thornswoodNet.setName('Aela the Huntress');
  await until(() => asked() > n, 8000);
  G[0].box.thornswoodNet.setToken(tokenFor(601));
  yes('a game that joins again does so as a new peer', await until(() => G[0].peer() > 0 && G[0].peer() !== firstId));
  const newId = G[0].peer();
  yes('the room is sent a roster naming it', await until(() => G.slice(1).every((g) => {
    const r = lastRoster(g);
    return !!r && r.peers.some((p) => p.peer === newId);
  })));
  const firstNaming = G[1].wire.find((m) => m.t === 'peers' && m.peers.some((p) => p.peer === newId));
  yes('and the first roster that names it marks it, because its join said so',
      !!firstNaming && firstNaming.peers.find((p) => p.peer === newId).voice === false);
  await sleep(500);
  yes('so no launcher built a connection to it, even for a moment',
      L.every((l, i) => maxSince(l, marks[i]) <= 2 && reported(l) === 2));
  const said = [].concat(...L.map(launcherTroubles), ...G.map(troubles));
  yes('and no launcher or page said anything failed', !said.length);
  if (said.length) console.log('      ' + said.join('\n      '));
  G.forEach(closePage);
  for (const l of L) { await l.quit(); }
  await sleep(200);
}

// ----------------------------------------------------------------- part 3 --
const plain = [];
/* held: everything after the welcome is kept until s.release(), the way
   page.hold() keeps a page's, so a test can have this socket read its
   messages after another socket has read its own (#5860). */
function socketAs(pid, join, held) {
  return new Promise((ok, bad) => {
    const ws = new WebSocket('ws://127.0.0.1:' + PORT + '/', ['thornswood', tokenFor(pid)]);
    plain.push(ws);
    const s = { ws: ws, got: [], peer: 0, send: (m) => ws.send(JSON.stringify(m)), held: held ? [] : null };
    s.release = () => { const q = s.held || []; s.held = null; q.forEach((m) => s.got.push(m)); };
    ws.onopen = () => s.send(Object.assign({ t: 'join', profileId: pid }, join));
    ws.onmessage = (ev) => {
      let m = null;
      try { m = JSON.parse(ev.data); } catch (e) { }
      if (!m) return;
      if (m.t === 'welcome') { s.got.push(m); s.peer = m.peer; ok(s); return; }
      if (s.held) { s.held.push(m); return; }
      s.got.push(m);
    };
    ws.onerror = () => bad(new Error('no socket for ' + pid));
  });
}
async function partTwo() {
  console.log('\n2. the service on its own:');
  const O = await socketAs(801, { name: 'watching' });
  const X = await socketAs(802, { name: 'relay from the start', voice: false });
  const naming = (id) => O.got.find((m) => m.t === 'peers' && m.peers.some((p) => p.peer === id));
  await until(() => !!naming(X.peer));
  const xRow = naming(X.peer) ? naming(X.peer).peers.find((p) => p.peer === X.peer) : {};
  yes('a join that says it carries no voice is marked on the first roster that names it', xRow.voice === false);
  const Y = await socketAs(803, { name: 'says nothing' });
  await until(() => !!naming(Y.peer));
  const yRow = naming(Y.peer) ? naming(Y.peer).peers.find((p) => p.peer === Y.peer) : {};
  yes('a join that says nothing carries voice, as every page older than this does', !!yRow.peer && !('voice' in yRow));

  const rosters = () => O.got.filter((m) => m.t === 'peers').length;
  const r0 = rosters();
  Y.send({ t: 'voice', on: true });
  Y.send({ t: 'voice' });
  for (let i = 0; i < 20; i++) { Y.send({ t: 'voice', on: false }); Y.send({ t: 'voice', on: true }); }
  // Something the watcher is sent after all of that, from the same socket,
  // so everything the burst made has reached it first.
  Y.send({ t: 'vmode', mode: 'yell' });
  await until(() => O.got.some((m) => m.t === 'vmode' && m.from === Y.peer));
  yes('forty switches from one socket cost the room one roster (' + (rosters() - r0) + ')', rosters() - r0 === 1);
  const last = O.got.filter((m) => m.t === 'peers').pop();
  yes('and the mark holds: turning it back on does nothing',
      !!last && last.peers.find((p) => p.peer === Y.peer).voice === false);
  const r1 = rosters();
  // Z reads what it is sent only after O has read the roster naming Z: two
  // sockets, each read on its own, so this is one order the gate can give
  // (#5860), made the order every run. The service writes both in one loop,
  // but O having read its copy says nothing about whether Z has read its
  // own, so Z's is checked once Z has it.
  const Z = await socketAs(804, { name: 'later' }, true);
  await until(() => !!naming(Z.peer));
  Z.release();
  await until(() => Z.got.some((m) => m.t === 'peers'));
  yes('a socket that joins after still sees both marked on its own roster', (() => {
    const r = Z.got.find((m) => m.t === 'peers');
    return !!r && r.peers.find((p) => p.peer === X.peer).voice === false &&
           r.peers.find((p) => p.peer === Y.peer).voice === false && !('voice' in r.peers.find((p) => p.peer === O.peer));
  })());
  // One roster names the newcomer. Rosters now name only who is in reach
  // and come with a newcomer's first view (#5516), so the mode Y said above,
  // which rides the next roster, can come in one of its own just before.
  const namingZ = O.got.filter((m) => m.t === 'peers').slice(r1).filter((m) => m.peers.some((p) => p.peer === Z.peer)).length;
  yes('and that join cost one roster naming it (' + namingZ + ')', namingZ === 1);
}

// ----------------------------------------------------------------- part 3 --
function partThree() {
  console.log('\n3. the chat on its own:');
  const made = [];
  function FakeSocket() { made.push(this); this.readyState = 0; this.sent = []; }
  FakeSocket.prototype.send = function (m) { this.sent.push(JSON.parse(m)); };
  FakeSocket.prototype.close = function () { this.readyState = 3; };
  const box = { WebSocket: FakeSocket, console: { log: () => { } },
                THORNSWOOD: { host: 'thornswood.test', port: 443, profileId: 7, name: 'tester', token: 'v2.7.1.x',
                              base: 'https://thornswood.test/voice' },
                skyrimPlatform: { sendMessage: () => { } },
                setTimeout: () => 0, clearTimeout: () => { }, setInterval: () => 0, clearInterval: () => { } };
  box.window = box;
  vm.createContext(box);
  vm.runInContext(CHAT_SRC, box, { filename: 'thornswood-chat.js' });
  const n = box.thornswoodNet;
  yes('the chat has no switch for voice: it never carries any', !('noVoice' in n));
  made[0].readyState = 1;
  made[0].onopen();
  const join = made[0].sent[0] || {};
  yes('its first join says it carries no voice', join.t === 'join' && join.voice === false);
  made[0].onmessage({ data: JSON.stringify({ t: 'welcome', peer: 9, profileId: 7 }) });
  yes('and nothing else is sent for it', !made[0].sent.some((m) => m.t === 'voice'));
  made[0].readyState = 3;
  made[0].onclose();
  n.setToken('v2.7.2.y');
  const again = made[1];
  if (again) { again.readyState = 1; again.onopen(); }
  const join2 = (again && again.sent[0]) || {};
  yes('and the next connection says it in its join too', join2.t === 'join' && join2.voice === false &&
      !again.sent.some((m) => m.t === 'voice'));
}

(async () => {
  await start();
  await partOne();
  await partTwo();
  partThree();
})().catch((e) => {
  fail++;
  console.log('FAIL  the harness itself: ' + String(e && e.stack || e).replace(/\n/g, '\n      '));
}).then(async () => {
  if (roomFeed) clearInterval(roomFeed);
  pages.forEach(closePage);
  for (const s of plain) { try { s.onclose = null; s.close(); } catch (e) { } }
  for (const l of launchers) { await l.quit(); }
  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  const rm = () => { try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { } };
  process.exitCode = fail ? 1 : 0;
  if (srv && srv.exitCode === null) { srv.once('exit', rm); srv.kill(); }
  else { rm(); }
});
