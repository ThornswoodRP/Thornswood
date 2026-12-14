// test-4638-idle-sender.js
//
//     node tests/test-4638-idle-sender.js
//
// #4638: with push to talk up, the game's voice page went on sending.
//
// applyMic only switched the microphone's track off (enabled = false). A
// track switched off is still encoded and sent as silence. Measured in
// headless Chromium with a fake microphone on one loopback connection, getStats
// outbound-rtp (bytesSent + headerBytesSent) over three seconds each:
//
//   talking                         3,863 bytes a second, 50 packets
//   enabled = false (push to talk)  3,000 bytes a second, 50 packets
//   sender.replaceTrack(null)           0 bytes a second,  0 packets
//   replaceTrack(track) again       4,120 bytes a second, 50 packets
//
// So the page now takes the track off each connection's sender while the
// microphone is not live, and puts it back the moment it is.
//
// This runs the REAL page in a sandbox with a fake microphone and a fake
// RTCPeerConnection whose senders record what they carry, the way
// test-voice-relay-no-peers.js runs it. Read only.
//
//   1. a connection made while push to talk is up carries the microphone to
//      be negotiated as sending, and its sender is left with nothing on it;
//   2. key down puts the microphone on the sender at once, key up takes it
//      off again;
//   3. the position ticks that call applyMic five times a second change
//      nothing while nothing changed;
//   4. a staff silence takes it off while the key is still down;
//   5. a microphone that arrives after the connection was made goes on and
//      straight off the same way;
//   6. with push to talk off (always open) the sender carries it throughout.
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

let pass = 0, fail = 0;
function yes(what, cond, got) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what + (got === undefined ? '' : '\n      got ' + JSON.stringify(got))); }
}

const CR = String.fromCharCode(13);
const PAGE = process.env.VOICE_PAGE || path.join(__dirname, '..', 'game', 'ui', 'thornswood-voice.js');
const src = fs.readFileSync(PAGE, 'utf8').split(CR).join('');

function node() {
  return {
    gain: { value: 1, setTargetAtTime: function (v) { this.value = v; } },
    positionX: { value: 0 }, positionY: { value: 0 }, positionZ: { value: 0 },
    connect: function (x) { return x; }
  };
}
function FakeAudio() {
  this.state = 'running';
  this.currentTime = 0;
  this.destination = {};
  this.listener = { setOrientation: function () { } };
}
FakeAudio.prototype.createGain = function () { return node(); };
FakeAudio.prototype.createPanner = function () { return node(); };
FakeAudio.prototype.resume = function () { return Promise.resolve(); };

const settle = () => new Promise((r) => setImmediate(r));
async function settled() { for (let i = 0; i < 10; i++) await settle(); }

/* The page loaded fresh. mic.give() hands it the microphone it asked for. */
function page(opts) {
  opts = opts || {};
  const said = [];
  const made = [];
  const track = { kind: 'audio', label: 'Fake microphone', enabled: true, stop: function () { } };
  const stream = { getAudioTracks: function () { return [track]; }, getTracks: function () { return [track]; } };
  let give = null;
  function FakePc() {
    made.push(this);
    this.signalingState = 'stable';
    this.senders = [];
  }
  FakePc.prototype.addTrack = function (t) {
    if (opts.addTrackThrows) throw new Error('addTrack refused');
    // An RTCRtpSender as far as the page leans on it: the track it carries,
    // and replaceTrack, which changes that and resolves.
    const s = { track: t, calls: [], replaceTrack: function (x) { this.calls.push(x); this.track = x; return Promise.resolve(); } };
    this.senders.push(s);
    return s;
  };
  FakePc.prototype.addTransceiver = function () { };
  FakePc.prototype.getReceivers = function () { return []; };
  FakePc.prototype.close = function () { this.closed = true; };
  FakePc.prototype.createOffer = function () { return Promise.resolve({ type: 'offer', sdp: 'v=0' }); };
  FakePc.prototype.setLocalDescription = function () { return Promise.resolve(); };
  FakePc.prototype.setRemoteDescription = function () { return Promise.resolve(); };
  FakePc.prototype.addIceCandidate = function () { return Promise.resolve(); };
  FakePc.prototype.restartIce = function () { };

  const listeners = [];
  const net = {
    post: function () { return true; },
    on: function (fn) { listeners.push(fn); },
    board: function (fn) { listeners.push(fn); },
    peer: function () { return 1; },
    noVoice: function () { }
  };
  const el = function () {
    return { style: {}, appendChild: function () { }, setAttribute: function () { } };
  };
  const win = { thornswoodNet: net, skyrimPlatform: { sendMessage: function (k, line) { said.push(line); } }, AudioContext: FakeAudio };
  const sandbox = {
    window: win,
    document: { getElementById: function () { return null; }, createElement: el,
                body: { appendChild: function () { } }, head: { appendChild: function () { } },
                querySelector: function () { return null; } },
    navigator: { mediaDevices: {
      getUserMedia: function () { return new Promise(function (ok) { give = function () { ok(stream); }; }); },
      enumerateDevices: function () { return Promise.resolve([]); }
    } },
    location: { href: 'file:///x' },
    RTCPeerConnection: FakePc,
    Audio: function () { return { play: function () { return Promise.resolve(); } }; },
    setInterval: function () { return 0; }, clearInterval: function () { },
    setTimeout: function () { return 0; }, clearTimeout: function () { },
    console: { log: function () { } },
    fetch: function () { return Promise.reject(new Error('no network here')); },
    Promise: Promise, Map: Map, Math: Math, Number: Number, String: String, JSON: JSON,
    Date: Date, Object: Object, Array: Array, isFinite: isFinite
  };
  vm.createContext(sandbox);
  vm.runInContext(src, sandbox);
  function serve(m) { listeners.slice().forEach(function (fn) { fn(m); }); }
  return { V: win.thornswoodVoice, made: made, track: track, serve: serve, said: said,
           giveMic: async function () { if (give) give(); await settled(); } };
}

const ROOM = { t: 'peers', peers: [
  { peer: 1, profileId: 100, name: 'Me', mode: 'local' },
  { peer: 2, profileId: 200, name: 'Sera', mode: 'local' }
] };
const TICK = { t: 'pos', who: {
  100: { pos: [0, 0, 0], angleZ: 0, cell: 'a', name: 'Me', talk: 0, mode: 'local' },
  200: { pos: [70, 0, 0], angleZ: 0, cell: 'a', name: 'Sera', talk: 0, mode: 'local' }
} };
const sender = (p) => (p.made[0] && p.made[0].senders[0]) || null;

(async () => {
  // ------------------------------------------- push to talk, mic first
  {
    const p = page();
    p.V.configure({ host: 'voice.test', port: 7789, profileId: 100, name: 'Me', pushToTalk: true, microphone: true });
    await p.giveMic();
    p.serve(ROOM);
    await settled();
    const s = sender(p);
    yes('1 a connection is made, and the microphone is added to it to be negotiated as sending',
        p.made.length === 1 && !!s && s.calls.length <= 1, s && s.calls.length);
    yes('  with push to talk up its sender carries nothing, so nothing is sent', !!s && s.track === null,
        s && (s.track ? 'the microphone' : s.track));

    p.V.setTalking(true);
    await settled();
    yes('2 key down puts the microphone back on the sender at once', !!s && s.track === p.track);
    p.V.setTalking(false);
    await settled();
    yes('  key up takes it off again', !!s && s.track === null);

    const before = s ? s.calls.length : -1;
    for (let i = 0; i < 10; i++) p.serve(TICK);
    await settled();
    yes('3 ten position ticks with nothing changed ask the sender nothing (' + (s ? s.calls.length - before : '?') + ' calls)',
        !!s && s.calls.length === before);

    p.V.setTalking(true);
    await settled();
    p.serve({ t: 'hush', profileId: 100, on: true, left: 600 });
    await settled();
    yes('4 a staff silence takes the microphone off while the key is still down', !!s && s.track === null);
    p.serve({ t: 'hush', profileId: 100, on: false });
    await settled();
    yes('  and the end of it puts it back while the key is down', !!s && s.track === p.track);
  }

  // ---------------------------------- the room first, the microphone after
  {
    const p = page();
    p.V.configure({ host: 'voice.test', port: 7789, profileId: 100, name: 'Me', pushToTalk: true, microphone: true });
    p.serve(ROOM);
    await settled();
    await p.giveMic();
    const s = sender(p);
    yes('5 a microphone that arrives after the connection goes on it, and straight off with push to talk up',
        !!s && s.calls.length >= 1 && s.track === null);
  }

  // ------------------------------------------------------- always open
  {
    const p = page();
    p.V.configure({ host: 'voice.test', port: 7789, profileId: 100, name: 'Me', pushToTalk: false, microphone: true });
    await p.giveMic();
    p.serve(ROOM);
    await settled();
    for (let i = 0; i < 3; i++) p.serve(TICK);
    await settled();
    const s = sender(p);
    yes('6 with the microphone always open the sender carries it throughout', !!s && s.track === p.track && s.calls.length === 0,
        s && s.calls.length);
  }

  // ------------------- the microphone arrives, and a connection refuses it
  {
    // When addTrack throws there, that connection never gets a sender and
    // sendMic has nothing to act on for the rest of the session. It used to
    // be caught and dropped, so nothing said so.
    const p = page({ addTrackThrows: true });
    p.V.configure({ host: 'voice.test', port: 7789, profileId: 100, name: 'Me', pushToTalk: true, microphone: true });
    p.serve(ROOM);
    await settled();
    await p.giveMic();
    const line = p.said.find((l) => /could not give the microphone to/.test(l)) || '';
    yes('7 a connection that refuses the late microphone is said, naming who will not hear you',
        /^mic \| could not give the microphone to Sera, so they will not hear you: addTrack refused$/.test(line), p.said);
  }

  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  process.exitCode = fail ? 1 : 0;
})().catch((e) => { fail++; console.log('FAIL  the run threw: ' + String(e && e.stack || e).replace(/\n/g, '\n      ')); console.log('\n' + pass + ' passed, ' + fail + ' failed'); process.exitCode = 1; });
