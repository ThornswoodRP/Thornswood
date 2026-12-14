/*
  test-5375-voice-renegotiate.js

      node tests/test-5375-voice-renegotiate.js

  #5375. The launcher's own voice (launcher/app/VoiceSession.cs and
  VoicePeer.cs, #4823) turned away every offer that reached the side that
  offered first, taking each for two offers crossing. Between a launcher and
  a game's overlay that side is the launcher whenever it has the lower peer
  id, and the overlay offers again on a connection that is already up as
  soon as its microphone opens after it answered, which is the usual order:
  the microphone is opened after the room is up. That offer was never
  answered, so the overlay sat on it for good and its microphone never
  reached the launcher.

  The service is the real voice-server.js. The launcher is its own voice,
  built from its own files (tests/voice-launcher.js, the .NET 10 SDK). The
  overlay and the chat it rides on run in node's vm with their own sources,
  as test-1869-voice-negotiation.js runs them, but the browser is stood in
  for by an RTCPeerConnection that speaks real SDP, which the launcher reads,
  and holds Chromium's rules for it: an offer while this side's own is out
  is rolled back (the polite side), an answer only in have-local-offer, an
  answer that says actpass refused, and a connection that is up keeps its
  ICE session, its certificate and its DTLS role, so an answer that changes
  any of them is refused. It sends no candidates of its own, so the
  launcher's ICE stays checking and never starts the pair again (#6533)
  while a part runs.

  1. A launcher offers, an overlay with its microphone still shut answers.
     Then its microphone opens and it offers again on that connection. The
     launcher answers, with the same ICE session and certificate and the DTLS
     role it holds, and the overlay takes that answer. The launcher did not
     start the connection again to do it.

  2. Two offers crossing: an overlay whose microphone is open from the start
     offers as the launcher does. The launcher, the impolite side, ignores
     the overlay's; the overlay, the polite side, rolls its own back and
     answers the launcher's. That pair settles once, as before #5375.

  VOICE_SERVER and VOICE_OVERLAY point it at other copies.
  Writes only to a temp folder, on loopback ports the system hands out.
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
const CHAT = path.join(REPO, 'game', 'ui', 'thornswood-chat.js');
const read = (f) => fs.readFileSync(f, 'utf8').split(CR).join('');

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
async function until(cond, ms) {
  const from = Date.now();
  while (Date.now() - from < (ms || 8000)) {
    if (cond()) return true;
    await sleep(20);
  }
  return !!cond();
}

// ------------------------------------------------------------ the service --
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ts-5375-'));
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
   binds (#7364). Given another port, it waits for that one. If the service
   stops first, the error says why, with what it printed. It keeps no clock
   of its own (#7859). */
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
let PORT = 0, BASE = '', srv = null;
async function start() {
  srv = spawn(process.execPath, ['voice-server.js'], {
    cwd: dir,
    env: Object.assign({}, process.env, {
      THORNSWOOD_VOICE_PORT: '0', THORNSWOOD_VOICE_BIND: '127.0.0.1',
      THORNSWOOD_SITE: '', THORNSWOOD_CHAT_DIR: path.join(dir, 'chat'), THORNSWOOD_CHAT_RANGE: '',
    }),
  });
  PORT = await listening(srv, 0);
  BASE = 'http://127.0.0.1:' + PORT;
}

/* Only somebody in the world is on a roster (#3570), and the view goes
   stale without the feed (#5516), so the people of the running part stand
   in one room, sent five times a second as the gamemode sends it. */
let seated = [];
let feed = null;
function seat(pids) {
  seated = pids;
  const post = () => fetch(BASE + '/positions', { method: 'POST', body: JSON.stringify({
    who: seated.map((pid) => ({ profileId: pid, pos: [0, 0, 0], angleZ: 0, cell: 'a room' })) }) });
  if (!feed) feed = setInterval(() => { post().catch(() => { }); }, 200);
  return post();
}

// ----------------------------------------- the browser, speaking real SDP --
function failure(name, message) { const e = new Error(message || name); e.name = name; return e; }
/* What these rules read from a description. */
function parse(sdp) {
  const got = { ufrag: '', pwd: '', fp: '', setup: '', dir: '' };
  for (const raw of String(sdp || '').split('\n')) {
    const l = raw.replace(/\r$/, '');
    if (l.startsWith('a=ice-ufrag:')) got.ufrag = l.slice(12).trim();
    else if (l.startsWith('a=ice-pwd:')) got.pwd = l.slice(10).trim();
    else if (l.startsWith('a=fingerprint:sha-256 ')) got.fp = l.slice(22).trim().toUpperCase();
    else if (l.startsWith('a=setup:')) got.setup = l.slice(8).trim();
    else if (/^a=(sendrecv|sendonly|recvonly|inactive)$/.test(l)) got.dir = l.slice(2);
  }
  return got;
}
let UID = 0;
const hex = () => Array.from(crypto.randomBytes(32)).map((b) => (b < 16 ? '0' : '') + b.toString(16).toUpperCase()).join(':');

/*
  RTCPeerConnection as Chromium holds it for one audio m-line. A
  description is SDP with the ICE username and password, the certificate's
  fingerprint, the DTLS role and the direction. The DTLS role is settled by
  the first offer and answer and kept after: an answer must say active or
  passive, never actpass, and on a connection that is up it must keep the
  role, the certificate and the ICE session (no ICE restart here).
*/
function rtcFor(page) {
  function PC() {
    this.uid = ++UID;
    page.pcs.push(this);
    this.signalingState = 'stable';
    this.iceConnectionState = 'new';
    this.localDescription = this.remoteDescription = null;
    this.currentLocalDescription = this.currentRemoteDescription = null;
    this.onicecandidate = this.onnegotiationneeded = this.ontrack = this.oniceconnectionstatechange = null;
    this.senders = 0; this.media = 0;
    this.negotiated = false; this.sending = false; this.fired = false;
    this.busy = 0; this.chain = Promise.resolve(); this.closed = false;
    this.ver = 1;
    this.session = String(1e9 + this.uid);
    this.ufrag = 'ov' + this.uid + crypto.randomBytes(3).toString('hex');
    this.pwd = crypto.randomBytes(18).toString('base64').replace(/[^A-Za-z0-9]/g, 'x');
    this.fp = hex();
    this.role = '';            // 'server' or 'client', once the first answer is in
    this.remote = null;        // what was read from the current remote description
    this.rollbacks = 0;
    this.offersMade = 0;
    this.answersTaken = [];
    this.refused = [];
    this.applied = 0;
    this.heard = false;
    this.gathered = false;
  }
  PC.prototype.op = function (fn) {
    const self = this;
    self.busy++;
    const p = self.chain.then(fn);
    self.chain = p.catch((e) => { self.refused.push(String(e && e.message || e)); }).then(() => {
      self.busy--;
      if (!self.busy) setTimeout(() => self.check(), 0);
    });
    return p;
  };
  PC.prototype.needed = function () { return this.media > 0 && (!this.negotiated || (this.senders > 0) !== this.sending); };
  PC.prototype.check = function () {
    if (this.closed || this.busy || this.signalingState !== 'stable' || this.fired || !this.needed()) return;
    this.fired = true;
    if (this.onnegotiationneeded) this.onnegotiationneeded({});
  };
  PC.prototype.changed = function () { this.fired = false; setTimeout(() => this.check(), 0); };
  // A sender, as the page uses one: what it carries, and replaceTrack, which
  // the page calls to open and close the microphone on it (#4638).
  PC.prototype.addTrack = function (t) { this.senders++; this.media++; this.changed();
    return { track: t, replaceTrack: function (x) { this.track = x; return Promise.resolve(); } }; };
  PC.prototype.addTransceiver = function () { this.media++; this.changed(); return {}; };
  PC.prototype.sdp = function (setup) {
    return ['v=0', 'o=- ' + this.session + ' ' + (++this.ver) + ' IN IP4 127.0.0.1', 's=-', 't=0 0', 'a=group:BUNDLE 0',
      'm=audio 9 UDP/TLS/RTP/SAVPF 111', 'c=IN IP4 0.0.0.0', 'a=ice-ufrag:' + this.ufrag, 'a=ice-pwd:' + this.pwd,
      'a=ice-options:trickle', 'a=fingerprint:sha-256 ' + this.fp, 'a=setup:' + setup, 'a=mid:0',
      'a=' + (this.senders > 0 ? 'sendrecv' : 'recvonly'), 'a=rtcp-mux', 'a=rtpmap:111 opus/48000/2', ''].join('\r\n');
  };
  PC.prototype.stableNow = function () {
    this.signalingState = 'stable';
    this.currentLocalDescription = this.localDescription;
    this.currentRemoteDescription = this.remoteDescription;
    this.negotiated = true;
    this.sending = parse(this.localDescription.sdp).dir === 'sendrecv';
    this.fired = false;
  };
  /* No candidates of its own, only the end of them: the launcher's ICE stays
     checking, with no pair to give up on, for as long as a part runs. */
  PC.prototype.gather = function () {
    const self = this;
    setTimeout(() => { if (!self.closed && self.onicecandidate) self.onicecandidate({ candidate: null }); }, 1);
  };
  PC.prototype.setLocalDescription = function (d) {
    const self = this;
    return self.op(() => {
      if (self.closed) throw failure('InvalidStateError', 'closed');
      const st = self.signalingState;
      const type = (d && d.type) || (st === 'have-remote-offer' ? 'answer' : 'offer');
      if (type === 'offer') {
        if (st !== 'stable' && st !== 'have-local-offer') throw failure('InvalidStateError', 'an offer in ' + st);
        self.localDescription = { type: 'offer', sdp: self.sdp('actpass') };
        self.signalingState = 'have-local-offer';
        self.offersMade++;
        self.fired = false;
      } else {
        if (st !== 'have-remote-offer') throw failure('InvalidStateError', 'an answer in ' + st);
        // The first answer takes the client's part, as Chromium does; a
        // later one keeps whatever part this side already has.
        if (!self.role) self.role = 'client';
        self.localDescription = { type: 'answer', sdp: self.sdp(self.role === 'client' ? 'active' : 'passive') };
        self.stableNow();
      }
      if (!self.gathered) { self.gathered = true; self.gather(); }
    });
  };
  /* What Chromium refuses of a description on a connection that is up. */
  PC.prototype.keeps = function (got) {
    if (!this.remote) return;
    if (got.ufrag !== this.remote.ufrag) throw failure('InvalidAccessError', 'a new ICE session, which these parts never restart');
    if (got.fp !== this.remote.fp) throw failure('InvalidAccessError', 'a new certificate with the same ICE session');
  };
  PC.prototype.setRemoteDescription = function (d) {
    const self = this;
    return self.op(() => {
      if (self.closed) throw failure('InvalidStateError', 'closed');
      const got = parse(d && d.sdp);
      if (!got.ufrag || !got.pwd || !got.fp) throw failure('OperationError', 'not a description');
      const st = self.signalingState;
      if (d.type === 'offer') {
        if (st === 'have-local-offer') { self.rollbacks++; self.localDescription = self.currentLocalDescription; }
        else if (st !== 'stable' && st !== 'have-remote-offer') throw failure('InvalidStateError', 'an offer in ' + st);
        if (got.setup !== 'actpass') throw failure('InvalidAccessError', 'an offer must say actpass, not ' + got.setup);
        self.keeps(got);
        self.remoteDescription = { type: 'offer', sdp: d.sdp };
        self.remote = got;
        self.signalingState = 'have-remote-offer';
      } else if (d.type === 'answer') {
        if (st !== 'have-local-offer') throw failure('InvalidStateError', 'an answer in ' + st);
        if (got.setup !== 'active' && got.setup !== 'passive') throw failure('InvalidAccessError', 'an answer that says ' + (got.setup || 'no DTLS role'));
        self.keeps(got);
        const role = got.setup === 'active' ? 'server' : 'client';
        if (self.role && role !== self.role) throw failure('InvalidAccessError', 'an answer that swaps the DTLS roles of a connection that is up');
        self.role = role;
        self.remoteDescription = { type: 'answer', sdp: d.sdp };
        self.remote = got;
        self.answersTaken.push(got);
        self.stableNow();
      } else {
        throw failure('TypeError', 'no type');
      }
      if ((got.dir === 'sendrecv' || got.dir === 'sendonly') && !self.heard) {
        self.heard = true;
        const track = { kind: 'audio', enabled: true };
        const stream = { id: 'from-launcher', getAudioTracks: () => [track], getTracks: () => [track] };
        if (self.ontrack) self.ontrack({ track: track, streams: [stream] });
      }
    });
  };
  PC.prototype.addIceCandidate = function (c) {
    const self = this;
    return self.op(() => {
      if (self.closed) throw failure('InvalidStateError', 'closed');
      if (!self.remote) throw failure('InvalidStateError', 'no remote description yet');
      if (c && c.usernameFragment && c.usernameFragment !== self.remote.ufrag) throw failure('OperationError', 'a candidate for another session');
      self.applied++;
    });
  };
  PC.prototype.restartIce = function () { throw failure('NotSupportedError', 'no ICE restart in this stand-in'); };
  PC.prototype.getReceivers = function () { return this.heard ? [{ track: { kind: 'audio', enabled: true } }] : []; };
  PC.prototype.close = function () { this.closed = true; this.signalingState = 'closed'; };
  return PC;
}

// ------------------------------------------------------ the rest of a page --
function param(v) { return { value: v, setTargetAtTime: function (x) { this.value = x; } }; }
function audioNode() {
  return { connect: (to) => to, disconnect: () => { }, gain: param(1), positionX: param(0), positionY: param(0),
           positionZ: param(0), setPosition: () => { }, panningModel: '', distanceModel: '', refDistance: 1,
           rolloffFactor: 1, maxDistance: 10000 };
}
function audioFor() {
  return function AudioContext() {
    this.state = 'running';
    this.currentTime = 0;
    this.destination = audioNode();
    this.listener = { forwardX: param(0), forwardY: param(0), forwardZ: param(-1), upX: param(0), upY: param(1),
                      upZ: param(0), setOrientation: () => { }, setPosition: () => { } };
    this.createGain = audioNode;
    this.createPanner = audioNode;
    this.createMediaStreamSource = () => audioNode();
    this.resume = () => Promise.resolve();
  };
}
function FakeAudio() { this.muted = false; this.srcObject = null; }
FakeAudio.prototype.play = function () { return Promise.resolve(); };
FakeAudio.prototype.pause = function () { };
/* A microphone that opens when the test says so: page.mic(). */
function mediaFor(page) {
  let open = null;
  const gate = new Promise((ok) => { open = ok; });
  page.mic = () => open();
  const track = { kind: 'audio', enabled: true, label: 'Microphone (test)', stop: () => { } };
  const stream = { id: 'mic-' + page.name, getAudioTracks: () => [track], getTracks: () => [track] };
  return {
    getUserMedia: () => gate.then(() => stream),
    enumerateDevices: () => Promise.resolve([{ kind: 'audioinput', deviceId: 'default', label: track.label }]),
  };
}
function element() {
  return { style: {}, className: '', innerHTML: '', textContent: '', id: '', setAttribute: () => { }, appendChild: () => { } };
}
function timersFor(page) {
  return {
    setTimeout: (f, ms) => { const h = setTimeout(f, ms); page.timers.push(h); return h; },
    clearTimeout: (h) => clearTimeout(h),
    setInterval: (f, ms) => { const h = setInterval(f, ms); page.timers.push(h); return h; },
    clearInterval: (h) => clearInterval(h),
  };
}
/* A real WebSocket to the service. page.holdSignals() keeps the signalling
   that arrives (sdp and ice, in order) until page.release(), so part 2 has
   both sides make their offers before either reads the other's. */
function socketFor(page) {
  return function WebSocketToService(url, protocols) {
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
      let t = '';
      try { t = JSON.parse(ev.data).t; } catch (e) { }
      if (page.held && (t === 'sdp' || t === 'ice')) { page.held.push(() => deliver(ev.data)); return; }
      deliver(ev.data);
    };
    real.onclose = () => { if (self.onclose) self.onclose({}); };
    real.onerror = () => { if (self.onerror) self.onerror({}); };
    self.send = (d) => real.send(d);
    self.close = () => { try { real.close(); } catch (e) { } };
  };
}
const CHAT_SRC = read(CHAT);
const OVERLAY_SRC = read(OVERLAY);
const pages = [];
/* A game: the chat, which joins as soon as it has a token, and the voice
   overlay on it, configured with a microphone it opens when page.mic() is
   called. */
function gamePage(name, pid) {
  const page = { name: name, pid: pid, pcs: [], said: [], wire: [], timers: [], sockets: [], held: null };
  page.holdSignals = () => { page.held = page.held || []; };
  page.release = () => { const q = page.held || []; page.held = null; q.forEach((f) => f()); };
  const doc = { createElement: () => element(), body: element(), head: element() };
  const box = Object.assign({
    THORNSWOOD: { host: 'thornswood.test', port: 443, profileId: pid, name: name, token: tokenFor(pid),
                  base: 'https://thornswood.test/voice' },
    skyrimPlatform: { sendMessage: (to, line) => page.said.push(to + ': ' + line) },
    document: doc,
    navigator: { mediaDevices: mediaFor(page) },
    location: { href: 'file:///Data/Platform/UI/index.html' },
    isSecureContext: true,
    AudioContext: audioFor(),
    RTCPeerConnection: rtcFor(page),
    Audio: FakeAudio,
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
  box.thornswoodVoice.configure({ host: 'thornswood.test', port: 443, profileId: pid, name: name,
                                  pushToTalk: true, microphone: true, micName: '' });
  pages.push(page);
  return page;
}
function closePage(page) {
  for (const h of page.timers) { clearTimeout(h); clearInterval(h); }
  for (const s of page.sockets) { try { s.onclose = null; s.close(); } catch (e) { } }
  for (const pc of page.pcs) pc.close();
}
const live = (page) => page.pcs.filter((pc) => !pc.closed);
/* The other peers the rosters a page was sent have named. The welcome that
   gives the page its own id can come before the roster that names anybody
   else, so a part waits for this to name somebody. */
const others = (page) => page.wire.filter((m) => m.t === 'peers').map((m) => (m.peers || []).map((p) => p.peer)).flat()
  .filter((p) => typeof p === 'number' && p !== page.peer());
/* What a page was sent from somebody, by kind of description. */
const sdpFrom = (page, peer, type) => page.wire.filter((m) => m.t === 'sdp' && m.from === peer && m.sdp && m.sdp.type === type);

// ------------------------------------------------------------- launchers --
const launchers = [];
async function launcher(name, pid) {
  const l = await VL.start({ clock: 'real', wire: 'ws', tone: 440, name: name });
  launchers.push(l);
  l.listeners.push((e) => { if (e.ev === 'host' && e.kind === 'token' && e.text === 'need') l.send({ do: 'token', token: tokenFor(pid) }); });
  await l.send({ do: 'configure', profileId: pid, name: name, token: tokenFor(pid), base: 'https://127.0.0.1:' + PORT });
  return l;
}
const joined = (l) => until(() => l.host('peers').length > 0, 15000);
const checks = (l) => l.host('debug').filter((t) => /^peer \d+ \(.*\) is checking$/.test(t)).length;
const sdpTrouble = (l) => l.host('log').filter((t) => /sdp failed|offer failed/.test(t));

// ----------------------------------------------------------------- part 1 --
async function partOne() {
  console.log('\n1. an overlay\'s microphone opens after it answered, and it offers again:');
  await seat([5101, 5102]);
  const L = await launcher('Aela', 5101);
  yes('the launcher is in the room', await joined(L));
  const B = gamePage('Brynjolf', 5102);
  yes('the overlay is in the room, after the launcher', await until(() => B.peer() > 0, 10000));
  yes('the launcher has the lower peer id, so it offers and the overlay answers',
      await until(() => others(B).length === 1 && others(B)[0] < B.peer(), 10000));
  const LP = others(B)[0] || 0;

  const settled = (pc) => pc && pc.signalingState === 'stable' && pc.currentRemoteDescription && pc.currentLocalDescription;
  yes('the overlay took the launcher\'s offer and answered it, its microphone still shut',
      await until(() => live(B).length === 1 && settled(live(B)[0]) && live(B)[0].currentLocalDescription.type === 'answer'));
  const pc = live(B)[0];
  const offer = pc ? parse(pc.currentRemoteDescription.sdp) : {};
  yes('  that answer said active and recvonly, as Chromium answers', !!pc && parse(pc.currentLocalDescription.sdp).setup === 'active' &&
      parse(pc.currentLocalDescription.sdp).dir === 'recvonly');
  yes('  and the launcher is checking the connection, once', await until(() => checks(L) === 1, 5000));
  // The overlay offered too as it opened the connection, as Chromium does
  // for a receive-only transceiver, and gave way to the launcher's offer.
  const before = pc ? pc.offersMade : 0;

  B.mic();
  yes('the microphone opens and the overlay offers again on that connection',
      await until(() => pc.offersMade === before + 1, 5000));
  yes('the launcher answers it (on main it never did, and the overlay waited in have-local-offer)',
      await until(() => pc.answersTaken.length === 1 && pc.signalingState === 'stable', 8000));
  const ans = pc.answersTaken[0] || {};
  yes('  with the same ICE session as its offer', ans.ufrag === offer.ufrag && ans.pwd === offer.pwd);
  yes('  the same certificate', !!ans.fp && ans.fp === offer.fp);
  yes('  and the DTLS role it holds, passive, the server, never actpass', ans.setup === 'passive');
  yes('the overlay took it: its microphone goes to the launcher now', pc.sending === true && pc.refused.length === 0);
  yes('the launcher did not start the connection again for it: one offer, one ICE check',
      sdpFrom(B, LP, 'offer').length === 1 && checks(L) === 1);
  yes('and it logged no trouble with any description', sdpTrouble(L).length === 0);
  yes('the overlay\'s connection is the one it had: none closed, none new', B.pcs.length === 1 && live(B).length === 1);

  closePage(B);
  await L.quit();
}

// ----------------------------------------------------------------- part 2 --
async function partTwo() {
  console.log('\n2. two offers crossing, the launcher impolite and the overlay polite:');
  await seat([5201, 5202]);
  const L = await launcher('Ulfric', 5201);
  yes('the launcher is in the room', await joined(L));
  const I = gamePage('Ingrid', 5202);
  I.holdSignals();
  I.mic();
  yes('the overlay is in the room, after the launcher', await until(() => I.peer() > 0, 10000));
  yes('  and the launcher has the lower peer id', await until(() => others(I).length === 1 && others(I)[0] < I.peer(), 10000));
  const LP = others(I)[0] || 0;
  yes('its microphone is open from the start, so it offers too',
      await until(() => live(I).length === 1 && live(I)[0].signalingState === 'have-local-offer', 8000));
  const pc = live(I)[0];
  // Both offers are out. The launcher's waits here until the overlay reads
  // it. The overlay's own reaches the launcher before anything else the
  // overlay sends it, its answer included: one socket, in order.
  yes('the launcher\'s offer is on its way to the overlay', await until(() => (I.held || []).length > 0, 8000));
  yes('  and the overlay\'s crossing offer already carries its microphone', !!pc && pc.senders > 0 &&
      parse(pc.localDescription.sdp).dir === 'sendrecv');
  I.release();
  yes('the overlay rolls its own offer back and answers the launcher\'s', await until(() => !!pc && pc.rollbacks === 1 &&
      pc.signalingState === 'stable' && pc.currentLocalDescription && pc.currentLocalDescription.type === 'answer', 8000));
  yes('  sending its microphone in that answer', !!pc && pc.sending === true);
  yes('the launcher answered nothing: it ignored the offer that crossed its own',
      sdpFrom(I, LP, 'answer').length === 0 && sdpFrom(I, LP, 'offer').length === 1);
  yes('  and the overlay made no further offer', !!pc && pc.offersMade === 1);
  yes('nothing was refused on either side', !!pc && pc.refused.length === 0 && sdpTrouble(L).length === 0);

  closePage(I);
  await L.quit();
}

(async () => {
  await start();
  await partOne();
  await partTwo();
})().catch((e) => {
  fail++;
  console.log('FAIL  the harness itself: ' + String(e && e.stack || e).replace(/\n/g, '\n      '));
}).then(async () => {
  if (feed) clearInterval(feed);
  pages.forEach(closePage);
  for (const l of launchers) { try { await l.quit(); } catch (e) { } }
  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  const rm = () => { try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { } };
  process.exitCode = fail ? 1 : 0;
  if (srv && srv.exitCode === null) { srv.once('exit', rm); srv.kill(); }
  else { rm(); }
});
