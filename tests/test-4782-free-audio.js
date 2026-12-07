// test-4782-free-audio.js
//
//     node tests/test-4782-free-audio.js
//
// #4782: the game's voice page never freed a departed person's audio.
//
// open() builds a panner and a gain for each person and wires them to the
// speakers, and ontrack adds a source node in front of them. drop() closed
// the connection and paused the muted element, and left all three nodes
// connected, so the audio thread ran them for the rest of the session: one
// set for each person who left, each roster blip, and each time the chat
// socket dropped and the whole mesh was rebuilt. A second ontrack for the
// same person left the first source wired in with nothing holding it.
//
// This runs the REAL page in a sandbox with a stand-in audio context that
// records every node it makes and whether each is still connected, the way
// test-voice-relay-no-peers.js runs it. Read only.
//
//   1. one person leaving the roster leaves none of their nodes connected,
//      and everybody else's still are;
//   2. their muted element is paused and let go of its stream;
//   3. a second track for the same person takes the first source out;
//   4. the chat socket dropping takes down every node ever made;
//   5. the mesh rebuilt after that, and dropped again, still leaves none.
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

/* Every node the page makes, with what made it and whether it is wired in. */
const nodes = [];
function node(kind) {
  const n = {
    kind: kind, wired: false, owner: null,
    gain: { value: 1, setTargetAtTime: function (v) { this.value = v; } },
    positionX: { value: 0 }, positionY: { value: 0 }, positionZ: { value: 0 },
    connect: function (x) { this.wired = true; return x; },
    disconnect: function () { this.wired = false; }
  };
  nodes.push(n);
  return n;
}
function FakeAudio() {
  this.state = 'running';
  this.currentTime = 0;
  this.destination = {};
  this.listener = { setOrientation: function () { } };
}
FakeAudio.prototype.createGain = function () { return node('gain'); };
FakeAudio.prototype.createPanner = function () { return node('panner'); };
FakeAudio.prototype.createMediaStreamSource = function (s) { const n = node('source'); n.owner = s.who; return n; };
FakeAudio.prototype.resume = function () { return Promise.resolve(); };

const settle = () => new Promise((r) => setImmediate(r));
async function settled() { for (let i = 0; i < 10; i++) await settle(); }

const made = [];
const elements = [];
function FakePc() {
  made.push(this);
  this.signalingState = 'stable';
}
FakePc.prototype.addTrack = function (t) { return { track: t, replaceTrack: function (x) { this.track = x; return Promise.resolve(); } }; };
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
const el = function () { return { style: {}, appendChild: function () { }, setAttribute: function () { } }; };
const win = { thornswoodNet: net, skyrimPlatform: { sendMessage: function () { } }, AudioContext: FakeAudio };
const track = { kind: 'audio', enabled: true, stop: function () { } };
const stream = { getAudioTracks: function () { return [track]; }, getTracks: function () { return [track]; } };
const sandbox = {
  window: win,
  document: { getElementById: function () { return null; }, createElement: el,
              body: { appendChild: function () { } }, head: { appendChild: function () { } },
              querySelector: function () { return null; } },
  navigator: { mediaDevices: {
    getUserMedia: function () { return Promise.resolve(stream); },
    enumerateDevices: function () { return Promise.resolve([]); }
  } },
  location: { href: 'file:///x' },
  RTCPeerConnection: FakePc,
  Audio: function () {
    this.playing = false;
    this.play = function () { this.playing = true; return Promise.resolve(); };
    this.pause = function () { this.playing = false; };
    elements.push(this);
  },
  setInterval: function () { return 0; }, clearInterval: function () { },
  setTimeout: function () { return 0; }, clearTimeout: function () { },
  console: { log: function () { } },
  fetch: function () { return Promise.reject(new Error('no network here')); },
  Promise: Promise, Map: Map, Set: Set, Math: Math, Number: Number, String: String, JSON: JSON,
  Date: Date, Object: Object, Array: Array, isFinite: isFinite
};
vm.createContext(sandbox);
vm.runInContext(src, sandbox);
const V = win.thornswoodVoice;
function serve(m) { listeners.slice().forEach(function (fn) { fn(m); }); }

const me = { peer: 1, profileId: 100, name: 'Me', mode: 'local' };
const sera = { peer: 2, profileId: 200, name: 'Sera', mode: 'local' };
const brand = { peer: 3, profileId: 300, name: 'Brand', mode: 'local' };

/* Each connection made so far gets a stream, the way a remote track arrives. */
function tracksArrive(tag) {
  made.forEach(function (pc, i) {
    if (pc.closed || pc.gotTrack === tag) return;
    pc.gotTrack = tag;
    pc.ontrack({ streams: [{ who: pc.who || ('pc' + i), getTracks: function () { return []; } }] });
  });
}
const wired = () => nodes.filter((n) => n.wired);
const kinds = (list) => list.map((n) => n.kind).sort().join(',');

(async () => {
  V.configure({ host: 'voice.test', port: 7789, profileId: 100, name: 'Me', pushToTalk: true, microphone: true });
  await settled();
  serve({ t: 'peers', peers: [me, sera, brand] });
  await settled();
  made[0].who = 'Sera'; made[1].who = 'Brand';
  tracksArrive('a');
  await settled();
  yes('two connections, and three nodes wired in for each (' + kinds(wired()) + ')',
      made.length === 2 && wired().length === 6, nodes.length);

  // ---------------------------------------------- one person leaves
  const seraNodes = nodes.slice(0, 2).concat(nodes.filter((n) => n.owner === 'Sera'));
  serve({ t: 'peers', peers: [me, brand] });
  await settled();
  yes('1 Sera leaves the roster, and none of her nodes is still wired in',
      made[0].closed && seraNodes.every((n) => !n.wired), kinds(seraNodes.filter((n) => n.wired)));
  yes('  and Brand\'s three still are', wired().length === 3 && !made[1].closed, kinds(wired()));
  yes('2 her muted element is paused and holds no stream',
      !elements[0].playing && elements[0].srcObject === null, { playing: elements[0].playing, src: !!elements[0].srcObject });

  // ------------------------------------------ a second track for Brand
  const firstSource = nodes.find((n) => n.owner === 'Brand');
  made[1].gotTrack = null;
  tracksArrive('b');
  await settled();
  const sources = nodes.filter((n) => n.owner === 'Brand' && n.kind === 'source');
  yes('3 a second track for Brand takes the first source out, and the new one is in',
      sources.length === 2 && !firstSource.wired && sources[1].wired, sources.map((n) => n.wired));
  yes('  and the first muted element is paused', !elements[1].playing, elements[1].playing);

  // --------------------------------------------- the chat socket drops
  serve({ t: '__closed' });
  await settled();
  yes('4 the chat socket drops, and not one of the ' + nodes.length + ' nodes ever made is still wired in',
      wired().length === 0, kinds(wired()));

  // ------------------------------------------ rebuilt, and dropped again
  const before = made.length;
  serve({ t: 'peers', peers: [me, sera, brand] });
  await settled();
  tracksArrive('c');
  await settled();
  yes('the mesh comes back: two new connections, six nodes wired in', made.length === before + 2 && wired().length === 6, kinds(wired()));
  serve({ t: '__closed' });
  await settled();
  yes('5 dropped again, and still none of the ' + nodes.length + ' is wired in', wired().length === 0, kinds(wired()));

  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  process.exitCode = fail ? 1 : 0;
})().catch((e) => { fail++; console.log('FAIL  the run threw: ' + String(e && e.stack || e).replace(/\n/g, '\n      ')); console.log('\n' + pass + ' passed, ' + fail + ' failed'); process.exitCode = 1; });
