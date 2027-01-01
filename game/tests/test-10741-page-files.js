'use strict';
/*
  test-10741-page-files.js

      node game/tests/test-10741-page-files.js

  #10741: the game's own log had every line of our plugins a second time, and
  a line for each page file that came in. A page file is told of now only
  when it did not come in.

    L  log() in front, voice and emotes writes a line once: in the plugin's
       own file, and in the console only when that file can't be written
    P  the page code inject() writes, run over a stand-in page: a file that
       comes in says nothing, one that can't be fetched says so, and one that
       throws as it runs says so with the line, for that file alone
    Q  QuickLoot IE's settings file asks for warnings and errors only, in the
       words its own logger knows

  Read only.
*/
const fs = require('fs');
const path = require('path');
const read = (p) => fs.readFileSync(path.join(__dirname, '..', '..', p), 'utf8');
let passed = 0, failed = 0;
function yes(what, ok) { if (ok) { passed++; } else { failed++; } console.log((ok ? 'PASS  ' : 'FAIL  ') + what); }

function lift(src, head) {
  const at = src.indexOf(head);
  if (at < 0) { return ''; }
  const indent = /[ ]*$/.exec(src.slice(0, at))[0];
  return src.slice(at, src.indexOf('\n' + indent + '}', at) + indent.length + 2);
}
const FRONT = read('game/plugins/thornswood-front.js');

// #11282. Run the actual first arrival and overlay transitions on a clock.
// A real pick can keep its page. A fresh document must first finish parsing.
function loading() {
  const code = FRONT.replace(/\r/g, '');
  function slice(first, last) {
    const at = code.indexOf(first), end = code.indexOf(last, at);
    if (at < 0 || end < 0) throw new Error('missing loading transition ' + first);
    return code.slice(at, end);
  }
  const state = { pages: 0, panels: 0, flushes: 0 };
  const setup = slice('      phase = 1; at = now;', '\n    }\n\n    // Back in the world');
  const step = slice('    if (phase === 1 && (worldPageReady', '    if (phase !== 3) return;');
  const message = slice("    if (what === 'load:failed')", '    // Words above heads and speaking marks');
  const choose = lift(code, 'function menuChose(id)');
  return new Function('s', `
    const T = {js() {}, claimFocus() {}}, sp = {browser: { loadUrl() { s.pages++; }, setVisible() {}, setFocused() {} }};
    let menuPhase = 9, phase = 0, at = 0, worldPageReady = false, overlaysReady = false;
    let sentName, lastToken;
    const UI_URL = '', OVERLAYS = ['one.js', 'two.js'], HOST = 'test', VOICE_PORT = 0;
    let PROFILE = 1, menuChosenId = 0, menuChosenAt = 0, menuGiveUpTold = false, lineId = 0;
    const menuAgain = null, CHOICE_FILE = 'choice';
    function require() { return { writeFileSync() {}, unlinkSync() {} }; }
    function setMenuPhase(value) { menuPhase = value; } function applyFocus() {}
    s.pick = ${choose};
    const VOICE_URL = '', VOICE_SOCKET_URL = '', CHAT_FADE = 0, NEEDS_BARS = true;
    const PARTY_MARKERS = false, PARTY_STRIP = false, TEXT_SIZE = 0;
    function log() {} function inject() {} function chatSettings() {} function joinToken() {}
    function myName() { return 'Aldis'; } function hudPageUp() { s.panels++; }
    function tellServer() { s.flushes++; }
    s.receive = function (what) { ${message} };
    s.tick = function (now) { if (phase === 0) { ${setup} } ${step} };
    s.ready = () => !!T.ready;
    s.failed = () => !!T.joinFailed;
    return s;
  `)(state);
}
{
  const s = loading();
  s.pick(1); s.tick(0); // No return message from the browser.
  s.receive('world overlays ready'); // A stale acknowledgement before injection.
  s.tick(16);
  yes('an accepted pick keeps the document and injects on the next frame',
      s.pages === 0 && s.panels === 1 && !s.ready());
  s.receive('world overlays ready'); s.tick(32); s.tick(48);
  yes('the first frame after the last script flushes the waiting work once', s.ready() && s.flushes === 1);
  s.receive('load:failed');
  yes('an owner failure asks the front to return to the choice', s.failed());
}
{
  const s = loading();
  s.tick(0); s.tick(16);
  yes('a fresh page needs its own parse signal', s.pages === 1 && !s.panels);
  s.receive('world page ready'); s.tick(32);
  s.receive('world overlays ready'); s.tick(48);
  yes('a fresh page can be ready in 48 ms when each step takes a frame', s.ready() && s.panels === 1);
}
{
  const s = loading();
  let ms = 0;
  s.tick(ms);
  while (!s.ready() && ms < 2500) { ms += 16; s.tick(ms); }
  yes('lost browser messages still have a bounded wait at 16 ms a frame (' + ms + ' ms)',
      s.ready() && ms === 1824 && s.pages === 1 && s.panels === 1);
}

// ---- L -------------------------------------------------------------------
['front', 'voice', 'emotes'].forEach(function (name) {
  const src = read('game/plugins/thornswood-' + name + '.js');
  const code = lift(src, 'function log() {');
  const run = function (broken) {
    const w = { console: [], file: [] };
    const fsm = { appendFileSync: function (f, t) { if (broken) { throw new Error('locked'); } w.file.push(t); } };
    const log = new Function('sp', 'fsm', 'LOG_FILE', 'clock', code + '\nreturn log;')(
      { printConsole: function (t) { w.console.push(t); } }, fsm, 'x.log', function () { return '10:00:00.000'; });
    log('one', 'line');
    return w;
  };
  const well = run(false), bad = run(true);
  yes('L1 ' + name + ' writes a line once, in its own log', well.file.length === 1 && /one line\n$/.test(well.file[0]) && well.console.length === 0);
  yes('L2 ' + name + ' says it in the console when its log can\'t be written', bad.file.length === 0 && bad.console.length === 1);
});

// ---- P -------------------------------------------------------------------
const pageCode = new Function('T', lift(FRONT, 'function inject(file, index, files) {') + '\nreturn inject;')({ js: function (t) { return t; } });
function page() {
  const w = { told: [], scripts: [], listeners: [] };
  w.window = {
    skyrimPlatform: { sendMessage: function (to, what) { w.told.push(to + ' ' + what); } },
    addEventListener: function (n, f) { w.listeners.push([n, f]); },
    removeEventListener: function (n, f) { w.listeners = w.listeners.filter(function (l) { return l[0] !== n || l[1] !== f; }); }
  };
  w.document = {
    getElementById: function (id) { return w.scripts.filter(function (s) { return s.id === id; })[0] || null; },
    createElement: function () {
      let src = '';
      return Object.defineProperty({}, 'src', { get: function () { return src; }, set: function (v) { src = 'file:///Data/Platform/UI/' + v; } });
    },
    head: { appendChild: function (s) { w.scripts.push(s); } }
  };
  w.inject = function (file, index, files) { new Function('window', 'document', pageCode(file, index, files))(w.window, w.document); return w.scripts[w.scripts.length - 1]; };
  w.threw = function (s, message, line) { w.listeners.slice().forEach(function (l) { l[1]({ filename: s.src, message: message, lineno: line }); }); };
  return w;
}
{
  const w = page();
  ['thornswood-theme.js', 'thornswood-box.js', 'thornswood-creation.js'].forEach(w.inject);
  w.scripts[0].onload();
  w.scripts[1].onload();
  yes('only the last ordered script can tell the front to proceed', !w.told.length && w.scripts.every(s => s.async === false));
  w.scripts[2].onload();
  yes('the last script tells the front immediately and drops its listener',
      w.told.join() === 'thornswood-front world overlays ready' && !w.listeners.length);
}
{
  const w = page();
  const a = w.inject('thornswood-theme.js'), b = w.inject('thornswood-box.js'), c = w.inject('thornswood-ride.js');
  a.onload();
  yes('P1 a file that comes in says nothing', w.told.length === 0);
  w.threw(b, 'ReferenceError: x is not defined', 12);
  b.onload();
  yes('P2 a file that throws as it runs is told of once, with its line', w.told.length === 1 &&
    w.told[0] === 'thornswood-front thornswood-box.js stopped as it loaded: ReferenceError: x is not defined (line 12)');
  c.onerror();
  yes('P3 a file that can\'t be fetched is told of', w.told.length === 2 && w.told[1] === 'thornswood-front could not fetch thornswood-ride.js');
  w.inject('thornswood-theme.js');
  yes('P4 a file already in is not put in again', w.scripts.length === 3);
}
yes('P5 no page says in the log that it is in', !/ is in'\)/.test(FRONT) && !/ is in"\)/.test(FRONT));

// ---- Q -------------------------------------------------------------------
{
  const text = read('game/ours/Data/SKSE/Plugins/QuickLootIE.json');
  // spdlog's own names, which QuickLoot reads these with; any other word switches its log off.
  yes('Q1 QuickLoot\'s log holds warnings and errors only',
    /^\t"logLevel": "warning",$/m.test(text) && /^\t"logFlush": "warning",$/m.test(text));
}

console.log('\n' + passed + ' passed, ' + failed + ' failed');
process.exitCode = failed ? 1 : 0;
