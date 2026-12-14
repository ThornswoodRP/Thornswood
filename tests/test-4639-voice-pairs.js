/*
  test-4639-voice-pairs.js

      node tests/test-4639-voice-pairs.js

  #4639. In voice rooms of four to twelve, one to four pairs never
  connected: both sides thought the call was set up, the connection waited
  for good, and since it never failed, neither person was told.

  The game's voice overlay (game/ui/thornswood-voice.js) and the chat it
  rides on (game/ui/thornswood-chat.js) run in node's vm with their own
  sources, against the real voice-server.js over real WebSockets, the way
  test-1869-voice-negotiation.js runs them. The browser is stood in for by
  test-1869's RTCPeerConnection (signalling states, the implicit rollback,
  an answer that must answer the current offer, candidates refused before
  a remote description or for another session, negotiationneeded only when
  stable), with ICE added: a connection's ICE goes to checking once it has
  both descriptions and starts gathering, and to connected once it holds a
  candidate of the other's current session; one told to fail goes to
  failed instead, as a browser's does when no route works.

  1. The moment that leaves a pair waiting, every time. The impolite side
     (the lower peer id) reads the polite side's answer and its next offer
     together, as a busy page reads what came meanwhile, and is still
     applying the answer when the offer comes in. It took that offer for
     two crossing and ignored it, so the polite side sat on its offer for
     good: its microphone never reached the other, and that pair could not
     negotiate again. Both sides believed the call was set up.

  2. Twelve people join one room, in a different order each run, each
     microphone opening at its own moment, as the voice plugin opens them
     after the room is up. Every one of the 66 pairs connects and hears the
     other, in every run. On the code before #4639, 7 of 40 rooms had a
     pair left as in 1.

  3. A pair whose network lets no route through: their ICE fails, on both
     sides, again after its restart. Both people are told in words, in
     their chat, that they cannot hear each other, and nobody else is told
     anything. The log says no relay is set, which on this service is so.

  4. A pair whose network drops three times in a session, as a wifi change,
     a VPN or sleep drops it (#4783). Each time ICE fails, restarts and
     connects again, and nobody gives up. Before, a connection had one
     restart for its life, so the second drop left the pair silent.

  5. A pair with no route, on a service that hands out a TURN relay. Both
     are told, and the log says not even the relay reaches them, where it
     used to say a relay was needed whether one was set or not (#4783).

  VOICE_SERVER, VOICE_OVERLAY and VOICE_CHAT point it at other copies,
  which is how it is shown to fail on the code before #4639. RUNS sets how
  many rooms part 2 makes (40). Writes only to a temp folder, on a loopback
  port the system hands out.
*/
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');
const { spawn } = require('child_process');

const REPO = path.join(__dirname, '..');
const CR = String.fromCharCode(13);
const SERVER = process.env.VOICE_SERVER || path.join(REPO, 'voice', 'voice-server.js');
const OVERLAY = process.env.VOICE_OVERLAY || path.join(REPO, 'game', 'ui', 'thornswood-voice.js');
const CHAT = process.env.VOICE_CHAT || path.join(REPO, 'game', 'ui', 'thornswood-chat.js');
const RUNS = Number(process.env.RUNS) || 40;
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
/* A shuffle that is the same each time the test runs, so a run that fails
   fails the same way again. */
let seed = 4639;
function rand() { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; }
function shuffled(list) {
  const out = list.slice();
  for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); const t = out[i]; out[i] = out[j]; out[j] = t; }
  return out;
}

// ------------------------------------------------------------ the service --
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ts-4639-'));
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
let PORT = 0, BASE = '', srv = null;
const services = [];
/* A copy of the service; extra is more of its environment. Pages made from
   then on talk to it. */
async function start(extra) {
  srv = spawn(process.execPath, ['voice-server.js'], {
    cwd: dir,
    env: Object.assign({}, process.env, {
      THORNSWOOD_VOICE_PORT: '0', THORNSWOOD_VOICE_BIND: '127.0.0.1',
      THORNSWOOD_SITE: '', THORNSWOOD_CHAT_DIR: path.join(dir, 'chat'), THORNSWOOD_CHAT_RANGE: '',
    }, extra || {}),
  });
  services.push(srv);
  srv.stdout.on('data', () => { });
  srv.stderr.on('data', () => { });
  PORT = await listening(srv, 0);
  BASE = 'http://127.0.0.1:' + PORT;
}

// ------------------------------------------------ the browser, stood in for --
function failure(name, message) { const e = new Error(message || name); e.name = name; return e; }
const descOf = (d) => { try { return d ? JSON.parse(d.sdp) : null; } catch (e) { return null; } };
let UID = 0;
/* Connections, by uid, and the pairs of profiles whose ICE can never meet. */
const byUid = new Map();
const blocked = new Set();
const pairKey = (a, b) => (a < b ? a + '/' + b : b + '/' + a);

/*
  RTCPeerConnection, as test-1869-voice-negotiation.js stands it in, with ICE.
  A description's sdp is JSON naming the connection that made it, its
  version, whether that side sends audio, its ICE session and, for an
  answer, which offer it answers.

  ICE: checking once the connection holds both descriptions, connected
  when it holds a candidate from the other's current session (one side
  holding the other's is enough, as in test-1869: its checks reach the
  other, which learns the route from them; the other is told connected by
  that). A pair in blocked goes to failed instead, after checking.
*/
function rtcFor(page) {
  function PC(cfg) {
    this.uid = ++UID;
    byUid.set(this.uid, this);
    this.page = page;
    page.pcs.push(this);
    this.signalingState = 'stable';
    this.iceConnectionState = 'new';
    this.localDescription = null;
    this.remoteDescription = null;
    this.currentLocalDescription = null;
    this.currentRemoteDescription = null;
    this.onicecandidate = this.onnegotiationneeded = this.ontrack = this.oniceconnectionstatechange = null;
    this.senders = 0;
    this.media = 0;
    this.ver = 0;
    this.ufrag = 'u' + this.uid;
    this.gathered = false;
    this.negotiated = false;
    this.sending = false;
    this.fired = false;
    this.busy = 0;
    this.chain = Promise.resolve();
    this.closed = false;
    this.applied = {};
    this.hearing = {};
    this.states = [];
  }
  /* Each operation takes a few milliseconds, as the browser's signalling
     thread does; messages that arrive meanwhile are read meanwhile. */
  PC.prototype.op = function (fn) {
    const self = this;
    self.busy++;
    const p = self.chain.then(() => new Promise((ok) => setTimeout(ok, 1 + Math.floor(rand() * 6)))).then(fn);
    self.chain = p.catch(() => { }).then(() => {
      self.busy--;
      if (!self.busy) setTimeout(() => self.check(), 0);
    });
    return p;
  };
  PC.prototype.needed = function () {
    return this.media > 0 && (!this.negotiated || (this.senders > 0) !== this.sending);
  };
  PC.prototype.check = function () {
    if (this.closed || this.busy || this.signalingState !== 'stable' || this.fired || !this.needed()) return;
    this.fired = true;
    if (this.onnegotiationneeded) this.onnegotiationneeded({});
  };
  PC.prototype.changed = function () { this.fired = false; setTimeout(() => this.check(), 0); };
  PC.prototype.addTrack = function (t) {
    this.senders++; this.media++; this.changed();
    return { track: t, replaceTrack: function (x) { this.track = x; return Promise.resolve(); } };
  };
  PC.prototype.addTransceiver = function () { this.media++; this.changed(); return {}; };
  PC.prototype.ice = function (st) {
    if (this.closed || this.iceConnectionState === st) return;
    this.iceConnectionState = st;
    this.states.push(st);
    if (this.oniceconnectionstatechange) this.oniceconnectionstatechange({});
  };
  /* The other end of this connection: whoever made the remote description. */
  PC.prototype.other = function () {
    const r = descOf(this.remoteDescription);
    return r ? byUid.get(r.pc) : null;
  };
  PC.prototype.blockedPair = function () {
    const o = this.other();
    return !!o && blocked.has(pairKey(this.page.pid, o.page.pid));
  };
  /* ICE moves when there is something new to try. */
  PC.prototype.iceStep = function () {
    if (this.closed || !this.remoteDescription || !this.localDescription) return;
    const o = this.other();
    if (this.iceConnectionState === 'new') this.ice('checking');
    if (this.iceConnectionState !== 'checking' || !o) return;
    const r = descOf(this.remoteDescription);
    if (this.blockedPair()) {
      // Every route tried and none answered.
      setTimeout(() => { if (this.iceConnectionState === 'checking' && descOf(this.remoteDescription).ufrag === r.ufrag) this.ice('failed'); }, 30);
      return;
    }
    if (this.applied[r.ufrag]) { this.ice('connected'); o.iceStep(); return; }
    if (o.applied[descOf(this.localDescription).ufrag] && o.iceConnectionState === 'connected') this.ice('connected');
  };
  PC.prototype.gather = function () {
    const self = this, u = self.ufrag;
    [1, 2].forEach((n) => setTimeout(() => {
      if (self.closed || !self.onicecandidate) return;
      self.onicecandidate({ candidate: { candidate: 'candidate:' + n + ' 1 udp 2122260223 192.0.2.' + (self.uid % 250) +
                                                    ' ' + (50000 + n) + ' typ host', sdpMid: '0', sdpMLineIndex: 0,
                                         usernameFragment: u } });
    }, n));
    setTimeout(() => { if (!self.closed && self.onicecandidate) self.onicecandidate({ candidate: null }); }, 4);
  };
  PC.prototype.hear = function (body) {
    if (!body.send || this.hearing[body.pc]) return;
    this.hearing[body.pc] = true;
    const track = { kind: 'audio', enabled: true, from: body.pc };
    const stream = { id: 'from-' + body.pc, from: body.pc, getAudioTracks: () => [track], getTracks: () => [track] };
    if (this.ontrack) this.ontrack({ track: track, streams: [stream] });
  };
  PC.prototype.stableNow = function () {
    this.signalingState = 'stable';
    this.currentLocalDescription = this.localDescription;
    this.currentRemoteDescription = this.remoteDescription;
    this.negotiated = true;
    this.sending = !!descOf(this.localDescription).send;
    this.fired = false;
  };
  PC.prototype.setLocalDescription = function (d) {
    const self = this;
    return self.op(() => {
      if (self.closed) throw failure('InvalidStateError', 'closed');
      const st = self.signalingState;
      const type = (d && d.type) || (st === 'have-remote-offer' ? 'answer' : 'offer');
      if (type === 'offer' && st !== 'stable' && st !== 'have-local-offer') throw failure('InvalidStateError', 'an offer in ' + st);
      if (type === 'answer' && st !== 'have-remote-offer') throw failure('InvalidStateError', 'an answer in ' + st);
      const body = { pc: self.uid, v: ++self.ver, send: self.senders > 0, ufrag: self.ufrag };
      if (type === 'answer') body.answers = descOf(self.remoteDescription).v;
      self.localDescription = { type: type, sdp: JSON.stringify(body) };
      if (type === 'offer') { self.signalingState = 'have-local-offer'; self.fired = false; }
      else { self.stableNow(); }
      if (!self.gathered) { self.gathered = true; self.gather(); }
      setTimeout(() => self.iceStep(), 0);
    });
  };
  PC.prototype.setRemoteDescription = function (d) {
    const self = this;
    return self.op(() => {
      if (self.closed) throw failure('InvalidStateError', 'closed');
      const body = descOf(d);
      if (!body || typeof body.pc !== 'number') throw failure('OperationError', 'not a description');
      const st = self.signalingState;
      if (d.type === 'offer') {
        if (st === 'have-local-offer') {
          // The implicit rollback: the polite side's own offer is withdrawn.
          self.localDescription = self.currentLocalDescription;
        } else if (st !== 'stable' && st !== 'have-remote-offer') {
          throw failure('InvalidStateError', 'an offer in ' + st);
        }
        self.remoteDescription = { type: 'offer', sdp: d.sdp };
        self.signalingState = 'have-remote-offer';
        self.hear(body);
        return;
      }
      if (d.type === 'answer') {
        if (st !== 'have-local-offer') throw failure('InvalidStateError', 'an answer in ' + st);
        if (body.answers !== descOf(self.localDescription).v) throw failure('InvalidAccessError', 'an answer to an offer this connection no longer has');
        self.remoteDescription = { type: 'answer', sdp: d.sdp };
        self.stableNow();
        self.hear(body);
        setTimeout(() => self.iceStep(), 0);
        return;
      }
      throw failure('TypeError', 'no type');
    });
  };
  PC.prototype.addIceCandidate = function (c) {
    const self = this;
    return self.op(() => {
      if (self.closed) throw failure('InvalidStateError', 'closed');
      if (!self.remoteDescription) throw failure('InvalidStateError', 'no remote description yet');
      const r = descOf(self.remoteDescription);
      if (!c || c.usernameFragment !== r.ufrag) throw failure('OperationError', 'a candidate for another session');
      self.applied[r.ufrag] = (self.applied[r.ufrag] || 0) + 1;
      setTimeout(() => self.iceStep(), 0);
    });
  };
  PC.prototype.restartIce = function () {
    this.ufrag = 'u' + this.uid + 'r' + (++this.ver);
    this.gathered = false;
    this.negotiated = false;
    this.iceConnectionState = 'new';
    this.changed();
  };
  PC.prototype.getReceivers = function () {
    return Object.keys(this.hearing).map(() => ({ track: { kind: 'audio', enabled: true } }));
  };
  PC.prototype.close = function () { this.closed = true; this.signalingState = 'closed'; this.iceConnectionState = 'closed'; };
  return PC;
}

function param(v) { return { value: v, setTargetAtTime: function (x) { this.value = x; } }; }
function audioNode() {
  return { connect: (to) => to, disconnect: () => { }, gain: param(1), positionX: param(0), positionY: param(0),
           positionZ: param(0), setPosition: () => { }, panningModel: '', distanceModel: '', refDistance: 1,
           rolloffFactor: 1, maxDistance: 10000 };
}
function audioFor(page) {
  return function AudioContext() {
    this.state = 'running';
    this.currentTime = 0;
    this.destination = audioNode();
    this.listener = { forwardX: param(0), forwardY: param(0), forwardZ: param(-1), upX: param(0), upY: param(1),
                      upZ: param(0), setOrientation: () => { }, setPosition: () => { } };
    this.createGain = audioNode;
    this.createPanner = audioNode;
    this.createMediaStreamSource = (stream) => { page.played.push(stream); return audioNode(); };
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
/* A real WebSocket to the service, for the address the page asks for. */
function socketFor(page) {
  return function WebSocketToService(url, protocols) {
    const real = new WebSocket('ws://127.0.0.1:' + PORT + '/', protocols);
    page.sockets.push(real);
    const self = this;
    self.onopen = self.onmessage = self.onclose = self.onerror = null;
    Object.defineProperty(self, 'readyState', { get: () => real.readyState });
    real.onopen = () => { if (self.onopen) self.onopen({}); };
    real.onmessage = (ev) => {
      if (page.held) {
        const f = () => { if (self.onmessage) self.onmessage({ data: ev.data }); };
        f.data = String(ev.data);
        page.held.push(f);
        return;
      }
      if (self.onmessage) self.onmessage({ data: ev.data });
    };
    real.onclose = () => { if (self.onclose) self.onclose({}); };
    real.onerror = () => { if (self.onerror) self.onerror({}); };
    self.send = (d) => real.send(d);
    self.close = () => { try { real.close(); } catch (e) { } };
  };
}
const pages = [];
function closePage(page) {
  for (const h of page.timers) { clearTimeout(h); clearInterval(h); }
  for (const s of page.sockets) { try { s.onclose = null; s.close(); } catch (e) { } }
  for (const pc of page.pcs) pc.close();
}

const CHAT_SRC = read(CHAT);
const OVERLAY_SRC = read(OVERLAY);

/* The game's page: the chat, which holds the socket, and the voice overlay
   on it, configured with the microphone shut until page.open(). What the
   chat box is given to show is kept on page.shown. */
function gamePage(name, pid) {
  const page = { name: name, pid: pid, pcs: [], played: [], said: [], shown: [], timers: [], sockets: [] };
  const doc = { createElement: () => element(), body: element(), head: element() };
  const box = Object.assign({
    THORNSWOOD: { host: 'thornswood.test', port: 443, profileId: pid, name: name, token: tokenFor(pid),
                  base: 'https://thornswood.test/voice' },
    skyrimPlatform: { sendMessage: (to, line) => page.said.push(to + ': ' + line) },
    thornswoodChat: { add: (parts) => page.shown.push(parts.map((p) => p.text).join('')) },
    document: doc,
    navigator: { mediaDevices: mediaFor(page) },
    location: { href: 'file:///Data/Platform/UI/index.html' },
    isSecureContext: true,
    AudioContext: audioFor(page),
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
  page.configure = (mic) => box.thornswoodVoice.configure({ host: 'thornswood.test', port: 443, profileId: pid, name: name,
                                                             pushToTalk: true, microphone: !!mic, micName: '' });
  page.open = () => { page.configure(true); page.mic(); };
  /* What arrives is kept until release, then read all in one go, as a page
     busy for a moment reads what came meanwhile. */
  page.held = null;
  page.hold = () => { page.held = page.held || []; };
  page.release = () => { const q = page.held || []; page.held = null; q.forEach((f) => f()); };
  pages.push(page);
  return page;
}

// ---------------------------------------------------------------- reading --
/* The two connections that make a pair between P and Q, when both are
   stable on each other's current description and ICE is connected on both. */
function link(P, Q) {
  for (const a of P.pcs) {
    for (const b of Q.pcs) {
      if (a.closed || b.closed || a.signalingState !== 'stable' || b.signalingState !== 'stable') continue;
      const al = descOf(a.currentLocalDescription), ar = descOf(a.currentRemoteDescription);
      const bl = descOf(b.currentLocalDescription), br = descOf(b.currentRemoteDescription);
      if (!al || !ar || !bl || !br) continue;
      if (ar.pc !== b.uid || br.pc !== a.uid || ar.v !== bl.v || br.v !== al.v) continue;
      if (a.iceConnectionState !== 'connected' || b.iceConnectionState !== 'connected') continue;
      return { a: a, b: b, al: al, bl: bl };
    }
  }
  return null;
}
function hears(P, Q) {
  const l = link(P, Q);
  return !!l && !!l.bl.send && P.played.some((s) => s.from === l.b.uid);
}
function pairs(list) {
  const out = [];
  for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) out.push([list[i], list[j]]);
  return out;
}
/* What a pair that never connected was left doing, for the report. */
function stuck(P, Q) {
  const a = P.pcs.filter((pc) => !pc.closed && pc.other() && pc.other().page === Q).pop() ||
            P.pcs.filter((pc) => !pc.closed).find((pc) => !pc.remoteDescription);
  const b = Q.pcs.filter((pc) => !pc.closed && pc.other() && pc.other().page === P).pop();
  const say = (pc) => pc ? pc.signalingState + '/' + pc.iceConnectionState : 'none';
  return P.name + ' and ' + Q.name + ' (' + say(a) + ', ' + say(b) + ')';
}

/* Everybody stands in one room, as the gamemode says five times a second. */
let seatFeed = null;
let seated = [];
function seat(pids) {
  seated = pids;
  const post = () => fetch(BASE + '/positions', { method: 'POST', body: JSON.stringify({
    who: seated.map((pid) => ({ profileId: pid, pos: [0, 0, 0], angleZ: 0, cell: 'a room' })) }) }).catch(() => { });
  if (!seatFeed) seatFeed = setInterval(post, 200);
  return post();
}

// ----------------------------------------------------------------- part 1 --
/*
  The moment that left a pair waiting. Lydia (the lower peer id, so the
  impolite one) offers when her microphone opens. Mjoll answers it, and her
  own microphone opens straight after, so she offers her own. Lydia is busy
  and reads both together: she is still applying the answer when the new
  offer comes in.

  Each step waits on the one before it, so the order is the harness's and
  not the clock's: Lydia holds what arrives from her offer on, Mjoll's
  microphone opens only once she has answered, and Lydia reads the answer
  and the offer in one go only once both are sent.
*/
async function partOne() {
  console.log('1. an answer and the next offer read together:');
  const L = gamePage('Lydia', 3001);
  await seat([3001, 3002]);
  L.configure(false);
  await until(() => L.peer() > 0, 10000);
  // Mjoll's page, and so her socket, only once Lydia has joined, so Lydia
  // has the lower peer id by the order of the steps.
  const M = gamePage('Mjoll', 3002);
  const both = [L, M];
  M.configure(false);
  await until(() => M.peer() > 0, 10000);
  yes('they connect with both microphones shut', await until(() => !!link(L, M), 10000));
  yes('and Lydia is the impolite one, the lower peer id', L.peer() < M.peer());
  const toM = () => L.pcs.find((pc) => !pc.closed);
  const toL = () => M.pcs.find((pc) => !pc.closed);
  L.hold();
  L.open();
  await until(() => toM().signalingState === 'have-local-offer', 5000);
  const offered = descOf(toM().localDescription);
  // Mjoll answers Lydia's offer with her microphone still shut.
  yes('Mjoll answers Lydia\'s offer',
      await until(() => {
        const pc = toL(), r = descOf(pc.currentRemoteDescription);
        return pc.signalingState === 'stable' && !!r && r.pc === offered.pc && r.v === offered.v;
      }, 5000));
  // Then her microphone opens, and she offers it.
  M.open();
  yes('and offers her own microphone straight after',
      await until(() => {
        const pc = toL(), l = descOf(pc.localDescription);
        return pc.signalingState === 'have-local-offer' && !!l && l.send;
      }, 5000));
  // Both reach Lydia before she reads anything: the offer was sent after
  // the answer on the same socket, so once it is held the answer is too.
  yes('and Lydia holds the answer and the offer, unread',
      await until(() => (L.held || []).some((f) => /"offer"/.test(f.data)), 5000) &&
      L.held.some((f) => /"answer"/.test(f.data)));
  L.release();
  yes('Lydia takes Mjoll\'s offer once her answer is in, and both settle',
      await until(() => toL().signalingState === 'stable' && toM().signalingState === 'stable', 5000));
  console.log('      Lydia ' + toM().signalingState + ', Mjoll ' + toL().signalingState);
  yes('and each hears the other', await until(() => hears(L, M) && hears(M, L), 5000));
  both.forEach(closePage);
  seated = [];
  await sleep(300);
}

// ----------------------------------------------------------------- part 2 --
async function partTwo() {
  console.log('\n2. twelve people in one room, ' + RUNS + ' times over:');
  const NAMES = ['Aela', 'Brand', 'Cass', 'Dagny', 'Eorlund', 'Farkas', 'Gerdur', 'Hulda', 'Irileth', 'Jordis', 'Kharjo', 'Lydia'];
  const bad = [];
  let total = 0;
  for (let run = 0; run < RUNS; run++) {
    const base = 1000 + run * 100;
    const order = shuffled(NAMES.map((n, i) => ({ name: n, pid: base + i })));
    await seat(order.map((x) => x.pid));
    const room = [];
    // In they come, a few at a time, each overlay on as its socket joins.
    for (const x of order) {
      const g = gamePage(x.name, x.pid);
      g.configure(false);
      room.push(g);
      if (rand() < 0.5) await sleep(Math.floor(rand() * 40));
    }
    await until(() => room.every((g) => g.peer() > 0), 10000);
    // The microphones open as each person's plugin gets to it.
    for (const g of shuffled(room)) {
      g.open();
      if (rand() < 0.6) await sleep(Math.floor(rand() * 30));
    }
    const all = pairs(room);
    total += all.length;
    await until(() => all.every(([P, Q]) => hears(P, Q) && hears(Q, P)), 20000);
    const left = all.filter(([P, Q]) => !(hears(P, Q) && hears(Q, P)));
    console.log('      run ' + (run + 1) + ': ' + (all.length - left.length) + ' of ' + all.length + ' pairs connected and hear each other' +
                (left.length ? ': not ' + left.map(([P, Q]) => stuck(P, Q)).join(', ') : ''));
    left.forEach(([P, Q]) => bad.push('run ' + (run + 1) + ' ' + P.name + ' and ' + Q.name));
    room.forEach(closePage);
    seated = [];
    await sleep(400);
  }
  yes('in every run every pair of the twelve connects and each hears the other (' + (total - bad.length) + ' of ' + total + ')', !bad.length);
  const told = pages.filter((g) => g.shown.some((l) => /hear/i.test(l)));
  yes('and nobody was told a pair could not connect', !told.length);
}

// ----------------------------------------------------------------- part 3 --
async function partThree() {
  console.log('\n3. a pair with no route between them:');
  const A = gamePage('Ulfric', 2001);
  const B = gamePage('Vilkas', 2002);
  const C = gamePage('Ysolda', 2003);
  const room = [A, B, C];
  blocked.add(pairKey(A.pid, B.pid));
  await seat(room.map((g) => g.pid));
  room.forEach((g) => g.configure(false));
  await until(() => room.every((g) => g.peer() > 0), 10000);
  room.forEach((g) => g.open());
  yes('the others connect as usual', await until(() => hears(A, C) && hears(C, A) && hears(B, C) && hears(C, B), 10000));
  const toldA = () => A.shown.filter((l) => l.indexOf('Vilkas') >= 0);
  const toldB = () => B.shown.filter((l) => l.indexOf('Ulfric') >= 0);
  const failedOn = (g) => g.pcs.some((pc) => pc.states.indexOf('failed') >= 0);
  const ok = await until(() => failedOn(A) && failedOn(B), 10000);
  yes('their ICE fails on both sides (' + [A, B].map((g) => g.name + ' ' + g.pcs.map((pc) => pc.states.join('>')).join(' | ')).join('; ') + ')', ok);
  await until(() => toldA().length > 0 && toldB().length > 0, 5000);
  yes('Ulfric is told in his chat that he and Vilkas cannot hear each other (' + JSON.stringify(toldA()) + ')', toldA().length === 1);
  yes('and Vilkas is told the same about Ulfric (' + JSON.stringify(toldB()) + ')', toldB().length === 1);
  yes('in plain words, not a code', toldA().concat(toldB()).every((l) => /hear/i.test(l) && !/\b(ice|turn|stun|peer|webrtc)\b/i.test(l)));
  yes('Ysolda, who hears both, is told nothing', !C.shown.some((l) => /hear/i.test(l)));
  const logA = A.said.filter((l) => /^thornswood-voice: .*failed again after its restart/.test(l));
  yes('and the log says no relay is set, which is so (' + JSON.stringify(logA) + ')',
      logA.length === 1 && /none is set/.test(logA[0]));
  room.forEach(closePage);
}

/* The network under a connected pair goes, as a wifi change or sleep takes
   it: ICE on both sides goes disconnected, then failed. */
function dropNetwork(P, Q) {
  const l = link(P, Q);
  if (!l) return false;
  [l.a, l.b].forEach((pc) => { pc.ice('disconnected'); pc.ice('failed'); });
  return true;
}

// ----------------------------------------------------------------- part 4 --
async function partFour() {
  console.log('\n4. a pair whose network drops, and drops again later:');
  const A = gamePage('Ralof', 4001);
  const B = gamePage('Hadvar', 4002);
  const both = [A, B];
  await seat(both.map((g) => g.pid));
  both.forEach((g) => g.configure(false));
  await until(() => both.every((g) => g.peer() > 0), 10000);
  both.forEach((g) => g.open());
  yes('they connect and hear each other', await until(() => hears(A, B) && hears(B, A), 10000));
  for (const n of [1, 2, 3]) {
    yes('the network drops (' + n + ')', dropNetwork(A, B));
    yes('  and they hear each other again after it', await until(() => hears(A, B) && hears(B, A), 10000));
  }
  yes('nobody is told they cannot hear each other', !A.shown.concat(B.shown).some((l) => /hear/i.test(l)));
  yes('and nobody gave up', !A.said.concat(B.said).some((l) => /failed again after its restart/.test(l)));
  both.forEach(closePage);
}

// ----------------------------------------------------------------- part 5 --
async function partFive() {
  console.log('\n5. a pair with no route, on a service that hands out a TURN relay:');
  // A relay is offered only with a key to make its credentials from (#5519).
  await start({ THORNSWOOD_TURN_URL: 'turn:127.0.0.1:3478', THORNSWOOD_TURN_SECRET: 'test-relay-key' });
  seatFeed && clearInterval(seatFeed);
  seatFeed = null;
  const A = gamePage('Ulfric', 5001);
  const B = gamePage('Vilkas', 5002);
  const both = [A, B];
  blocked.add(pairKey(A.pid, B.pid));
  await seat(both.map((g) => g.pid));
  both.forEach((g) => g.configure(false));
  await until(() => both.every((g) => g.peer() > 0), 10000);
  yes('the page is handed the relay', await until(() => A.said.some((l) => /relay yes/.test(l)), 5000));
  both.forEach((g) => g.open());
  const toldA = () => A.shown.filter((l) => l.indexOf('Vilkas') >= 0 && /hear/.test(l));
  const toldB = () => B.shown.filter((l) => l.indexOf('Ulfric') >= 0 && /hear/.test(l));
  await until(() => toldA().length > 0 && toldB().length > 0, 10000);
  yes('both are told they cannot hear each other', toldA().length === 1 && toldB().length === 1);
  const logA = A.said.filter((l) => /^thornswood-voice: .*failed again after its restart/.test(l));
  yes('and the log says not even the relay reaches them, not that one is needed (' + JSON.stringify(logA) + ')',
      logA.length === 1 && /Not even the TURN relay/.test(logA[0]) && !/needs a TURN relay/.test(logA[0]));
  both.forEach(closePage);
}

(async () => {
  await start();
  await partOne();
  await partTwo();
  await partThree();
  await partFour();
  await partFive();
})().catch((e) => {
  fail++;
  console.log('FAIL  the harness itself: ' + String(e && e.stack || e).replace(/\n/g, '\n      '));
}).then(async () => {
  if (seatFeed) clearInterval(seatFeed);
  pages.forEach(closePage);
  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  const rm = () => { try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { } };
  process.exitCode = fail ? 1 : 0;
  const running = services.filter((s) => s.exitCode === null);
  let left = running.length;
  if (!left) { rm(); return; }
  running.forEach((s) => { s.once('exit', () => { if (--left === 0) rm(); }); s.kill(); });
});
