/*
  test-1869-voice-negotiation.js

      node tests\test-1869-voice-negotiation.js

  #1869. voice/test-one-way.js drove the negotiation of the service's own
  browser page, which went in #1822, and nothing drove the clients that
  were left. The launcher's voice (a page, launcher\voice-host.html, until
  #4823 made it C#, launcher\app\VoiceSession.cs) turns away an offer or a
  candidate from somebody it has not opened. This measures whether that can
  happen, and runs the launcher's own code, unchanged, against the real
  service. It cannot happen to a client that reads its own socket: the
  service writes the roster that names somebody first, and the launcher
  opens everybody on a roster before it reads the next message.

  1. The service, over raw sockets. A socket is held backed (a probe in
     the service holds every write to it, as a kernel with no room would,
     #5090), two people join (so its roster is held, newest only), and the
     second sends it an offer and a candidate. When it is let go, the
     roster naming the sender comes before both, and the older roster
     never comes at all. So no socket is sent anything from somebody before
     the roster that names them.

  2. Two launchers. They join and connect to each other, real ICE and
     DTLS-SRTP on loopback, before either talks, and nobody is heard. Then
     both talk in the same moment and each hears the other. Only the lower
     peer id offers, so talking needs no new negotiation and two offers
     can never cross: neither connection starts again when they talk.

  3. The rules in the launcher's source the rest relies on.

  The game's overlay was the second client here, and parts that ran it
  through a stand-in browser (the order that dropped, an overlay joining
  again, what the chat kept for it), until #7002 took that client out: the
  game's chat socket joins carrying no voice, and nothing builds a
  connection to it (tests/test-1925-voice-relay-peers.js).

  The launchers are the launcher's own voice (tests\voice-launcher.js, the
  .NET 10 SDK), with real connections between them, each microphone a tone
  of its own and each mixer read back for what it plays. The network is a
  real WebSocket to the real voice-server.js.

  VOICE_SERVER points it at another copy of the service.
  Writes only to a temp folder, on loopback ports the system hands out.
*/
'use strict';
const fs = require('fs');
const os = require('os');
const net = require('net');
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');
const VL = require('./voice-launcher');

const REPO = path.join(__dirname, '..');
const CR = String.fromCharCode(13);
const SERVER = process.env.VOICE_SERVER || path.join(REPO, 'voice', 'voice-server.js');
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
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ts-1869-'));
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
/*
  A socket that has stopped reading, made in the service's own process
  (#5090). Part 1 is about what the service does while a socket is backed:
  a write the kernel did not take. A socket left unread on loopback was not
  that for long: the reader's kernel took more as its window grew, and on
  GitHub's hosted Windows runner the service's own send buffer took a whole
  tick a second or more after the feed stopped, so the checks measured each
  runner's kernel. This probe, preloaded with -r, stands in for a kernel
  with no room for one socket: told "hold <port>" on the service's stdin,
  every write to the socket from that port is kept here, in order, and
  answered false, and its writableLength counts what is kept. Told "let go
  <port>", it writes what it kept, in order, and the socket drains. Nothing
  else about the service changes. voice/tests/test-backpressure.js measures what
  real backpressure does to the service's memory.
*/
function hold() {
  const net = require('net');
  const write = net.Socket.prototype.write;
  const held = new Map();
  net.Socket.prototype.write = function (chunk) {
    const h = held.get(this.remotePort);
    if (!h || h.socket !== this) { return write.apply(this, arguments); }
    const b = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    h.chunks.push(b);
    h.bytes += b.length;
    return false;
  };
  const sockets = new Map();
  const server = net.Server.prototype.emit;
  net.Server.prototype.emit = function (ev, s) {
    if (ev === 'connection' && s) { sockets.set(s.remotePort, s); s.on('close', () => sockets.delete(s.remotePort)); }
    return server.apply(this, arguments);
  };
  let line = '';
  process.stdin.on('data', (d) => {
    line += d;
    let at;
    while ((at = line.indexOf(String.fromCharCode(10))) >= 0) {
      const words = line.slice(0, at).trim().split(' ');
      line = line.slice(at + 1);
      const port = Number(words[words.length - 1]);
      const s = sockets.get(port);
      if (words[0] === 'hold' && s) {
        const h = { socket: s, chunks: [], bytes: 0 };
        held.set(port, h);
        Object.defineProperty(s, 'writableLength', { configurable: true, get: () => h.bytes });
        process.stdout.write('[hold] holding ' + port + String.fromCharCode(10));
      } else if (words[0] === 'let' && held.has(port)) {
        const h = held.get(port);
        held.delete(port);
        delete s.writableLength;
        for (const c of h.chunks) { write.call(s, c); }
        process.stdout.write('[hold] let go ' + port + ' after ' + h.chunks.length + ' write(s)' + String.fromCharCode(10));
        process.nextTick(() => s.emit('drain'));
      }
    }
  });
}
fs.writeFileSync(path.join(dir, 'hold.js'), '(' + hold.toString() + ')();');
let PORT = 0, BASE = '', srv = null, srvLog = '';
async function start() {
  srv = spawn(process.execPath, ['-r', path.join(dir, 'hold.js'), 'voice-server.js'], {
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
}
async function health() { return (await fetch(BASE + '/health')).json(); }

// ------------------------------------------------- raw sockets, for part 1 --
const raw = [];
/* The handshake by hand, so what the service writes is read frame by frame
   and nothing in between answers for it. */
function openRaw(pid) {
  return new Promise((resolve, reject) => {
    const key = crypto.randomBytes(16).toString('base64');
    const s = net.connect(PORT, '127.0.0.1', () => {
      s.write('GET / HTTP/1.1\r\nHost: 127.0.0.1:' + PORT + '\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n' +
              'Sec-WebSocket-Key: ' + key + '\r\nSec-WebSocket-Protocol: thornswood, ' + tokenFor(pid) + '\r\n' +
              'Sec-WebSocket-Version: 13\r\n\r\n');
    });
    raw.push(s);
    let head = Buffer.alloc(0);
    const onData = (d) => {
      head = Buffer.concat([head, d]);
      const at = head.indexOf('\r\n\r\n');
      if (at < 0) { return; }
      s.removeListener('data', onData);
      s.pause();
      s.rest = head.slice(at + 4);
      clearTimeout(late); resolve(s);
    };
    s.on('data', onData);
    s.on('error', () => { });
    const late = setTimeout(() => reject(new Error('no handshake in four seconds')), 4000);
  });
}
/* A masked text frame, the way a browser sends one. */
function sendRaw(s, obj) {
  const data = Buffer.from(JSON.stringify(obj), 'utf8');
  const len = data.length;
  let head;
  if (len < 126) { head = Buffer.from([0x81, 0x80 | len]); }
  else { head = Buffer.alloc(4); head[0] = 0x81; head[1] = 0x80 | 126; head.writeUInt16BE(len, 2); }
  const mask = crypto.randomBytes(4);
  const body = Buffer.alloc(len);
  for (let i = 0; i < len; i++) body[i] = data[i] ^ mask[i & 3];
  s.write(Buffer.concat([head, mask, body]));
}
/* Every JSON frame the service sends, in the order it sent them. */
function readRaw(s, onMsg) {
  let buf = s.rest || Buffer.alloc(0);
  const drain = () => {
    for (;;) {
      if (buf.length < 2) return;
      const op = buf[0] & 0x0f;
      let len = buf[1] & 0x7f;
      let off = 2;
      if (len === 126) { if (buf.length < 4) return; len = buf.readUInt16BE(2); off = 4; }
      else if (len === 127) { if (buf.length < 10) return; len = Number(buf.readBigUInt64BE(2)); off = 10; }
      if (buf.length < off + len) return;
      const body = buf.slice(off, off + len);
      buf = buf.slice(off + len);
      if (op !== 1) continue;
      let m = null;
      try { m = JSON.parse(body.toString('utf8')); } catch (e) { }
      if (m) onMsg(m);
    }
  };
  s.on('data', (d) => { buf = Buffer.concat([buf, d]); drain(); });
  drain();
  s.resume();
}

const SESSION_SRC = read(path.join(REPO, 'launcher', 'app', 'VoiceSession.cs'));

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
/* In the room: the service took its join, which it says with the roster that
   names it. "connected" is only the socket open and the join sent, and a
   socket that opens after it can still join first and take the lower peer
   id. */
const joined = (l) => until(() => l.host('peers').length > 0, 15000);
/* The address the launcher's voice last dialled. */
function dialled(l) {
  const said = l.host('log').filter((t) => /^connecting to /.test(t));
  return said.length ? said[said.length - 1].slice('connecting to '.length) : '';
}
/* The launcher's ICE to the person by that name reached connected. */
function iceUp(l, name) {
  return l.host('debug').some((t) => /^peer \d+ \(/.test(t) && t.endsWith(' (' + name + ') is connected'));
}
/* How many times the launcher's connections began their checks. */
const checks = (l) => l.host('debug').filter((t) => /^peer \d+ \(.*\) is checking$/.test(t)).length;
/* The last peer count a launcher reported to the launcher, and the most it
   reported from its event `from` on. */
function reported(l) {
  const said = l.host('peers');
  return said.length ? Number(said[said.length - 1]) : -1;
}
function maxSince(l, from) {
  return l.events.slice(from).filter((e) => e.ev === 'host' && e.kind === 'peers').reduce((m, e) => Math.max(m, Number(e.text)), 0);
}
const HEARD = 0.1;    // a voice at full level in front reads about 0.25
const SILENT = 0.02;
/* What each launcher hears of every other's tone, as "who: level". */
async function levels(list) {
  const out = [];
  for (const l of list) {
    const lv = await l.hear(list.filter((o) => o !== l).map((o) => o.tone));
    for (const o of list) { if (o !== l) out.push({ who: l.name + ' hears ' + o.name, v: lv[String(o.tone)] || 0 }); }
  }
  return out;
}
/* Every launcher hears every other's tone in what it plays. */
async function allHear(list) {
  const from = Date.now();
  while (Date.now() - from < 20000) {
    if ((await levels(list)).every((x) => x.v > HEARD)) return true;
    await sleep(250);
  }
  return false;
}
/* What a launcher said that means a negotiation went wrong. */
const troubleRe = /offer failed|sdp failed|could not offer|listener threw|threw|could not reach/i;
function launcherTroubles(l) { return l.host('log').filter((t) => troubleRe.test(t)); }

// ----------------------------------------------------------------- part 1 --
/*
  Fifteen hundred people walking, a unit further each feed, so every tick
  carries every row and a socket that does not read backs up. The one that
  stops reading is among them, so it is sent all of it.
*/
const ROWS = 1500;
let step = 0;
function feed() {
  const who = Array.from({ length: ROWS }, (_, i) => ({ profileId: 100000 + i, pos: [12345 + i, -2345 + step, 1234],
                                                       angleZ: 90, cell: '0x0001a26f', name: 'Walker ' + i }));
  step++;
  return fetch(BASE + '/positions', { method: 'POST', body: JSON.stringify({ who: who }) }).catch(() => { });
}

async function partOne() {
  console.log('1. the service, on a socket that has stopped reading:');
  // Only somebody in the world holds a voice place and is sent the roster
  // (#3570), so the one that stops reading stands among the walkers first.
  await fetch(BASE + '/positions', { method: 'POST', body: JSON.stringify({ who: [
    { profileId: 100000, pos: [12345, -2345, 1234], angleZ: 90, cell: '0x0001a26f', name: 'Walker 0' }] }) });
  const E = await openRaw(100000);
  const got = [];
  readRaw(E, (m) => got.push(m));
  sendRaw(E, { t: 'join', profileId: 100000, name: 'stops reading' });
  yes('it joins and has the room\'s roster', await until(() => got.some((m) => m.t === 'peers')));
  const eId = (got.find((m) => m.t === 'welcome') || {}).peer;

  // From here the service's writes to it are held, as a kernel with no room
  // holds them, and the next position tick to it is the write it is refused.
  srv.stdin.write('hold ' + E.localPort + '\n');
  yes('the probe holds every write to it', await until(() => srvLog.includes('[hold] holding ' + E.localPort)));
  const before = got.length;
  await feed();
  let h0 = await health();
  for (const t0 = Date.now(); h0.backed !== 1 && Date.now() - t0 < 5000; h0 = await health()) { await sleep(50); }
  yes('a tick of the feed to it is refused, so it is backed (backed ' + h0.backed + ', ' + h0.largestQueueBytes + ' bytes waiting)',
      h0.backed === 1 && h0.largestQueueBytes > 0);
  if (h0.backed !== 1) { return; }
  const skipped0 = (await health()).skippedRosters;

  const N1 = await openRaw(100001);
  const n1 = [];
  readRaw(N1, (m) => n1.push(m));
  sendRaw(N1, { t: 'join', profileId: 100001, name: 'first in' });
  await until(() => n1.some((m) => m.t === 'peers'));
  const n1Id = (n1.find((m) => m.t === 'welcome') || {}).peer;

  const N2 = await openRaw(100002);
  const n2 = [];
  readRaw(N2, (m) => n2.push(m));
  sendRaw(N2, { t: 'join', profileId: 100002, name: 'second in' });
  await until(() => n2.some((m) => m.t === 'peers'));
  const n2Id = (n2.find((m) => m.t === 'welcome') || {}).peer;
  // skippedRosters moves only inside sendLatest while the socket is backed,
  // so it rising is the proof the second roster replaced the first on a
  // backed socket.
  const h = await health();
  yes('two people join while it is backed, and the first roster is replaced unsent (skippedRosters ' +
      skipped0 + ' to ' + h.skippedRosters + ', backed ' + h.backed + ' just after)', h.skippedRosters > skipped0 && h.backed === 1);

  // The newcomer offers to it at once, off its own roster, and sends a candidate.
  const theirs = n2.find((m) => m.t === 'peers');
  yes('the newcomer\'s roster names the backed socket, which is who it offers to',
      !!theirs && theirs.peers.some((p) => p.peer === eId));
  // The roster it holds has to go out ahead of the offer (send). The
  // service counts a held roster written ahead of a message where that
  // happens, and a drain that sent it first is not counted.
  const ahead0 = h.rostersAhead;
  sendRaw(N2, { t: 'sdp', to: eId, sdp: { type: 'offer', sdp: 'measured offer' } });
  sendRaw(N2, { t: 'ice', to: eId, candidate: { candidate: 'candidate:1 1 udp 1 192.0.2.9 50000 typ host', sdpMid: '0', sdpMLineIndex: 0 } });
  let hr = await health();
  for (const t0 = Date.now(); hr.rostersAhead === ahead0 && Date.now() - t0 < 5000; hr = await health()) { await sleep(50); }
  yes('and the roster it held goes out ahead of the offer relayed to it (rostersAhead ' + ahead0 + ' to ' +
      hr.rostersAhead + ', backed ' + hr.backed + ' after)', hr.rostersAhead === ahead0 + 1 && hr.backed === 1);

  srv.stdin.write('let go ' + E.localPort + '\n');
  const heard = await until(() => got.slice(before).some((m) => m.t === 'ice' && m.from === n2Id), 15000);
  yes('when it is let go, the offer and the candidate reach it', heard);
  const after = got.slice(before).filter((m) => m.t === 'peers' || m.t === 'sdp' || m.t === 'ice');
  const names = (m, id) => m.t === 'peers' && m.peers.some((p) => p.peer === id);
  const rosterAt = after.findIndex((m) => names(m, n2Id));
  const sdpAt = after.findIndex((m) => m.t === 'sdp' && m.from === n2Id);
  const iceAt = after.findIndex((m) => m.t === 'ice' && m.from === n2Id);
  console.log('      what it read, in order: ' + after.map((m) => m.t === 'peers'
    ? 'roster[' + m.peers.map((p) => p.peer).join(',') + ']' : m.t + ' from ' + m.from).join(', '));
  yes('the roster naming the sender comes before its offer', rosterAt >= 0 && sdpAt > rosterAt);
  yes('and before its candidate', rosterAt >= 0 && iceAt > rosterAt);
  yes('and the roster that named only the first newcomer never comes at all, as sendLatest says',
      !after.some((m) => names(m, n1Id) && !names(m, n2Id)));
  for (const s of [E, N1, N2]) { try { s.destroy(); } catch (e) { } }
  await sleep(300);
}

// ----------------------------------------------------------------- part 2 --
async function partTwo() {
  console.log('\n2. two launchers, and both starting to talk at once:');
  const P = await launcher('Aela', 201, 440);
  await joined(P);
  const Q = await launcher('Brynjolf', 202, 550);
  const both = [P, Q];
  await joined(Q);
  const base = 'wss://127.0.0.1:' + PORT + '/';
  yes('both join through the voice address the launcher gave them (' + both.map(dialled).join(', ') + ')',
      both.every((l) => l.host('status').indexOf('connected') >= 0 && dialled(l) === base));
  yes('they connect to each other before either talks, ICE up on both sides',
      await until(() => iceUp(P, 'Brynjolf') && iceUp(Q, 'Aela'), 15000));
  yes('each holds one connection, the one to the other (' + both.map(reported).join(', ') + ')',
      await until(() => both.every((l) => reported(l) === 1)));
  await sleep(600);
  const quiet = await levels(both);
  yes('and nobody is heard yet, because nobody talks (' + quiet.map((x) => x.who + ' ' + x.v.toFixed(3)).join(', ') + ')',
      quiet.every((x) => x.v < SILENT));
  const before = both.map(checks);

  // Both in the same moment.
  await Promise.all(both.map((l) => l.send({ do: 'ptt', on: true })));
  yes('once both talk at once, each hears the other', await allHear(both));
  const loud = await levels(both);
  console.log('      ' + loud.map((x) => x.who + ' ' + x.v.toFixed(3)).join(', '));
  yes('talking needed no new negotiation: neither connection began its checks again (' + before.join(', ') + ' to ' +
      both.map(checks).join(', ') + ')', both.every((l, i) => checks(l) === before[i] && before[i] >= 1));
  yes('neither tried a connection again', both.every((l) => !l.host('debug').some((t) => /failed, trying again/.test(t))));
  const said = [].concat(launcherTroubles(P), launcherTroubles(Q));
  yes('and neither said anything failed', !said.length);
  if (said.length) console.log('      ' + said.join('\n      '));
  await P.quit();
  await Q.quit();
  await sleep(200);
}

// -------------------------------------------------------------- the source --
function partThree() {
  console.log('\n3. the launcher\'s own rules:');
  const open = /Open\(peer, [^;\n]*, myPeer < peer\);/.test(SESSION_SRC);
  const build = /(?:^|\n)\s*if \(!rec\.Initiator\) return;\s*\n\s*try\s*\{\s*string sdp = pc\.Description\(\);\s*SendSdp\(id, "offer", sdp\);/.test(SESSION_SRC);
  yes('the launcher: the lower peer id offers, and only it', open && build && (SESSION_SRC.match(/SendSdp\([^;]*"offer"/g) || []).length === 1);
  yes('and the side that offered takes no offer, since every other end is a launcher that keeps that rule (#4667)',
      /if \(type == "offer"\)\s*\{\s*if \(rec\.Initiator\) return;/.test(SESSION_SRC.replace(/^[ \t]*\/\/.*$/gm, '')) &&
      !/Renegotiate|\.Answer\(\)/.test(SESSION_SRC));
  yes('and it turns away signalling only from a peer it does not hold, as the roster comes first',
      /int from = \(int\)Num\(m, "from"\);\s*if \(!conns\.TryGetValue\(from, out rec\)\) return;/.test(SESSION_SRC) &&
      /if \(!conns\.TryGetValue\(\(int\)Num\(m, "from"\), out rec\)\) return;/.test(SESSION_SRC));
}

/*
  The launchers of part 2 are in the world, since only somebody in the world
  holds a voice place and is on the roster (#3570). The walkers of part 1 are
  done with, so the feed is now these, standing in one room. A roster names
  only who is in reach, by a view that goes stale after three seconds
  without the feed (#5516), so it is sent five times a second from here to
  the end, as the gamemode sends it.
*/
let seatFeed = null;
function seatPages() {
  const who = [201, 202].map((pid) => ({ profileId: pid, pos: [0, 0, 0], angleZ: 0, cell: 'a room' }));
  const post = () => fetch(BASE + '/positions', { method: 'POST', body: JSON.stringify({ who: who }) });
  seatFeed = setInterval(() => { post().catch(() => { }); }, 200);
  return post();
}

(async () => {
  await start();
  await partOne();
  await seatPages();
  await partTwo();
  partThree();
})().catch((e) => {
  fail++;
  console.log('FAIL  the harness itself: ' + String(e && e.stack || e).replace(/\n/g, '\n      '));
}).then(async () => {
  if (seatFeed) clearInterval(seatFeed);
  for (const l of launchers) { await l.quit(); }
  for (const s of raw) { try { s.destroy(); } catch (e) { } }
  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  const rm = () => { try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { } };
  process.exitCode = fail ? 1 : 0;
  if (srv && srv.exitCode === null) { srv.once('exit', rm); srv.kill(); }
  else { rm(); }
});
