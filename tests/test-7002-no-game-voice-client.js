/*
  test-7002-no-game-voice-client.js

      node tests\test-7002-no-game-voice-client.js

  #7002. The game carried a whole voice client of its own beside the
  launcher's (#4666): game\ui\thornswood-voice.js opened the microphone in
  the game's browser and built a WebRTC connection to each person, used when
  no launcher held the audio, and game\plugins\thornswood-voice.js read
  Microphone and MicrophoneName out of Thornswood.ini for it. Two clients on
  one profile fought over the same place on the server, and the game's
  browser opening a capture device was what took the keyboard away. The
  launcher is the one voice client now, and the game keeps what only it can
  show: the microphone at the bottom of the screen, the speaking marks and
  the party strip's table, and the keys and the mute list it carries to the
  launcher through files.

  This checks:

    S  the sources: the game's page, plugin and chat hold no microphone, no
       WebRTC and no audio graph, the plugin reads no Microphone setting and
       no loopback port, and the ini ships no Microphone line;
    P  the REAL page in a sandbox whose browser counts every connection,
       microphone and audio context asked for, fed everything the chat's
       socket carries (a roster, offers, candidates, positions, a silence):
       nothing is asked for, the speaking marks are drawn from the
       positions, the party strip's table is there, and the microphone
       says NO VOICE until the launcher reports;
    G  the REAL plugin, in a sandbox, with front's whose-game check:
       the page is told who it is once the front is ready and again when
       the page says it is here, whichever comes second, not on a timer;
       the launcher's state is pushed again when the page arrives; push to
       talk still goes to the launcher's file; nothing reads voice-port.txt.

  Read only. Never connects to anything.
*/
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const pluginPass = require('./fixtures/plugin-pass');

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}

const ROOT = path.join(__dirname, '..');
const CR = String.fromCharCode(13);
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8').split(CR).join('');
const PAGE = read('game/ui/thornswood-voice.js');
const PLUGIN = read('game/plugins/thornswood-voice.js');
const CHAT = read('game/ui/thornswood-chat.js');
const INI = read('launcher/Thornswood.ini');
// Comments in this repository quote old code on purpose; only code counts.
const code = (src) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

// ------------------------------------------------------------------ S --
{
  const page = code(PAGE), plugin = code(PLUGIN), chat = code(CHAT);
  const all = page + plugin + chat;
  yes('S no microphone is asked for anywhere in the game', !/getUserMedia|mediaDevices|enumerateDevices/.test(all));
  yes('S no WebRTC connection is built anywhere in the game', !/RTCPeerConnection|addTransceiver|addIceCandidate|setRemoteDescription/.test(all));
  yes('S no audio graph is made anywhere in the game', !/AudioContext|createPanner|createGain|createMediaStreamSource/.test(all));
  yes('S the page takes no part in signalling', !/'sdp'|'ice'|'peers'/.test(page));
  yes('S the page fetches nothing from the launcher over loopback', !/fetch\(|127\.0\.0\.1|setLauncherPort/.test(page));
  yes('S the plugin reads no Microphone or MicrophoneName setting', !/Microphone'|MicrophoneName|MIC_ON|MIC_NAME/.test(plugin));
  yes('S and no loopback port', !/voice-port\.txt|PORT_FILE|setLauncherPort/.test(plugin));
  yes('S the chat has no switch for voice, and every join says it carries none',
      !/noVoice|carriesVoice/.test(chat) && /var join = \{ t: 'join', profileId: ME, name: NAME, voice: false \};/.test(chat));
  yes('S the ini ships no Microphone line', !/^\s*Microphone\s*=/m.test(INI) && !/getUserMedia/.test(INI));
  yes('S and keeps the three voice keys', /^PushToTalk = 47$/m.test(INI) && /^VoiceModeKey = 48$/m.test(INI) &&
      /^VoiceLockKey = 24$/m.test(INI));
}

// ------------------------------------------------------------------ P --
function page() {
  const asked = { pcs: 0, mics: 0, audio: 0, fetches: 0 };
  const made = [];
  const said = [];
  let listener = null;
  const el = () => { const e = { style: {}, className: '', innerHTML: '', id: '', appendChild: () => { }, setAttribute: () => { } }; made.push(e); return e; };
  const posted = [];
  const win = {
    thornswoodNet: {
      post: (m) => { posted.push(m); return true; },
      board: (fn) => { listener = fn; },
      on: () => { },
      peer: () => 9,
      isUp: () => true
    },
    skyrimPlatform: { sendMessage: (to, line) => said.push([to, line]) }
  };
  const sandbox = {
    window: win,
    document: { createElement: el, body: el(), head: el(), getElementById: () => null, querySelector: () => null },
    navigator: { mediaDevices: { getUserMedia: () => { asked.mics++; return Promise.reject(new Error('no')); } } },
    location: { href: 'file:///Data/Platform/UI/index.html' },
    RTCPeerConnection: function () { asked.pcs++; },
    AudioContext: function () { asked.audio++; },
    fetch: () => { asked.fetches++; return Promise.reject(new Error('no')); },
    setInterval: () => 0, clearInterval: () => { }, setTimeout: () => 0, clearTimeout: () => { },
    console: { log: () => { } },
    Promise: Promise, Map: Map, Math: Math, Number: Number, String: String, JSON: JSON,
    Date: Date, Object: Object, Array: Array, isFinite: isFinite
  };
  vm.createContext(sandbox);
  vm.runInContext(PAGE, sandbox, { filename: 'thornswood-voice.js' });
  return {
    V: win.thornswoodVoice, asked: asked, said: said, posted: posted,
    say: (m) => { if (listener) listener(m); },
    has: () => !!listener,
    word: () => {
      const b = made.find((e) => e.id === 'thornswood-mic');
      const m = /<span[^>]*>([^<]*)<\/span>/.exec(b ? b.innerHTML : '');
      return m ? m[1] : '';
    },
    marks: () => { const m = said.filter((a) => a[0] === 'thornswood-front'); return m.length ? m[m.length - 1][1] : ''; }
  };
}
{
  const g = page();
  yes('P the page tells the plugin it is here as it loads',
      g.said.some((a) => a[0] === 'thornswood-voice-ready'));
  yes('P before the launcher says anything, the microphone says NO VOICE', g.word() === 'NO VOICE');
  g.V.configure({ profileId: 7 });
  yes('P configured, it gets on the chat\'s socket and tells the room its range',
      g.has() && g.posted.some((m) => m.t === 'vmode' && m.mode === 'local'));
  const row = (x, extra) => Object.assign({ pos: [x, 0, 0], angleZ: 0, cell: 'c' }, extra || {});
  g.say({ t: 'welcome', peer: 9, profileId: 7 });
  g.say({ t: 'peers', peers: [{ peer: 4, profileId: 4 }, { peer: 9, profileId: 7 }], iceServers: [{ urls: 'stun:x' }] });
  g.say({ t: 'sdp', from: 4, sdp: { type: 'offer', sdp: 'v=0' } });
  g.say({ t: 'ice', from: 4, candidate: { candidate: 'x' } });
  g.say({ t: 'vmode', from: 4, profileId: 4, mode: 'yell' });
  g.say({ t: 'pos', at: 1, who: { 7: row(0), 4: row(140, { talk: 1, actor: 0xff000004, mode: 'local' }) } });
  yes('P a roster, an offer and candidates build nothing: no connection, no microphone, no audio, no fetch',
      g.asked.pcs === 0 && g.asked.mics === 0 && g.asked.audio === 0 && g.asked.fetches === 0);
  yes('P the speaking mark is drawn from the positions', g.marks() === 'marks:[{"a":4278190084,"m":"local"}]');
  yes('P and the party strip\'s table is there', !!g.V.who()[4] && !!g.V.who()[7]);
  g.say({ t: 'hush', profileId: 4, on: true });
  yes('P a staff silence takes the mark away', g.marks() === 'marks:[]');
  g.say({ t: 'hush', profileId: 4, on: false });
  g.say({ t: 'moved', at: 2, who: { 4: { pos: [1400, 0, 0] } }, gone: [] });
  yes('P and somebody walking out of their range takes it away too', g.marks() === 'marks:[]');
  g.V.setLauncherStatus(true, 1, false, 'yell', false);
  yes('P once the launcher reports a microphone, the word is its range', g.word() === 'YELL');
  g.V.setMode('whisper');
  yes('P the mode key tells the room on the chat\'s socket',
      g.posted.filter((m) => m.t === 'vmode').pop().mode === 'whisper');
  yes('P and still nothing was asked of the browser',
      g.asked.pcs === 0 && g.asked.mics === 0 && g.asked.audio === 0 && g.asked.fetches === 0);
}

// ------------------------------------------------------------------ G --
const OUR = JSON.parse(read('scripts/vps/vps.json')).address;
function plugin() {
  const files = {
    'Data/Platform/Plugins/skymp5-client-settings.txt': JSON.stringify({ 'server-ip': OUR, gameData: { profileId: 7 } }),
    'Data/Platform/thornswood-session.txt': String(Date.now()),
    'Data/SKSE/Plugins/Thornswood.ini': read('launcher/Thornswood.ini'),
    'Data/Platform/voice-status.txt': '1 2 0 local 0',
    'Data/Platform/voice-port.txt': '47780'
  };
  const reads = [];
  let pending = [];
  const fakeFs = {
    readFileSync: (p) => { reads.push(p); if (!(p in files)) { throw new Error('ENOENT ' + p); } return files[p]; },
    readFile: (p, enc, cb) => { reads.push(p); pending.push(() => { if (p in files) { cb(null, files[p]); } else { cb(new Error('ENOENT ' + p)); } }); },
    writeFileSync: (p, t) => { files[p] = String(t); },
    appendFileSync: (p, t) => { files[p] = (files[p] || '') + String(t); }
  };
  const handlers = {};
  const scripts = [];
  let clock = Date.now();
  const sp = {
    on: (n, f) => { (handlers[n] = handlers[n] || []).push(f); },
    printConsole: () => { },
    browser: { executeJavaScript: (s) => { scripts.push(String(s)); } },
    // The engine's background reader (#8364), answered on a later tick with
    // the text, or with nothing when the file is not there.
    readFileInBackground: (p, cb) => { reads.push(p); pending.push(() => cb(p in files ? files[p] : undefined)); },
    Debug: { notification: () => { } }
  };
  const box = {
    skyrimPlatform: sp,
    require: (n) => { if (n === 'fs') { return fakeFs; } throw new Error(n); },
    console: console, Date: { now: () => clock, parse: Date.parse, UTC: Date.UTC },
    JSON: JSON, Number: Number, String: String, Math: Math, Array: Array, Object: Object,
    RegExp: RegExp, Error: Error, isFinite: isFinite
  };
  vm.createContext(box);
  pluginPass.load(box, PLUGIN, { filename: 'thornswood-voice.js' });
  const frame = (ms) => {
    clock += ms || 16;
    const due = pending; pending = []; due.forEach((f) => f());
    (handlers.update || []).forEach((f) => f());
  };
  return {
    box: box, files: files, reads: reads, scripts: scripts,
    run: (ms) => { for (let t = 0; t < ms; t += 16) { frame(16); } },
    msg: (...a) => (handlers.browserMessage || []).forEach((f) => f({ arguments: a })),
    key: (code, down) => (handlers.buttonEvent || []).forEach((f) => f({ code: code, isDown: down, isUp: !down })),
    count: (what) => scripts.filter((s) => s.indexOf(what) >= 0).length
  };
}
{
  // The front ready first, the page arriving later.
  const pl = plugin();
  pl.run(2000);
  yes('G before the front is ready, the page is told nothing', pl.count('configure(') === 0);
  pl.box.Thornswood.ready = true;
  pl.run(100);
  yes('G the front ready, the page is told who it is, once', pl.count('configure({"profileId":7})') === 1);
  pl.run(20000);
  yes('G and not again on a timer: twenty seconds on, still once', pl.count('configure(') === 1);
  const status = pl.count('setLauncherStatus(');
  pl.msg('thornswood-voice-ready', '');
  pl.run(500);
  yes('G the page saying it is here is told again', pl.count('configure(') === 2);
  yes('G and handed the launcher\'s state again, though it has not changed', pl.count('setLauncherStatus(') === status + 1);

  pl.key(47, true);
  yes('G push to talk still goes to the launcher\'s file', pl.files['Data/Platform/voice-ptt.txt'] === '1 local');
  pl.key(47, false);
  yes('G nothing reads voice-port.txt, and the page is never told a port',
      !pl.reads.some((p) => /voice-port\.txt$/.test(p)) && pl.count('setLauncherPort') === 0);
}
{
  // The page here first, the front ready later: the readiness is what lands.
  const pl = plugin();
  pl.msg('thornswood-voice-ready', '');
  pl.run(100);
  yes('G a page that arrives before the front is ready is not told yet', pl.count('configure(') === 0);
  pl.box.Thornswood.ready = true;
  pl.run(100);
  yes('G and is told once the front is', pl.count('configure({"profileId":7})') === 1);
  pl.box.Thornswood.profile = () => 8;
  pl.run(100);
  yes('G another character picked at the choice is told at once', pl.count('configure({"profileId":8})') === 1);
}

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
