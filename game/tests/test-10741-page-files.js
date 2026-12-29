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
const pageCode = new Function('T', lift(FRONT, 'function inject(file) {') + '\nreturn inject;')({ js: function (t) { return t; } });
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
  w.inject = function (file) { new Function('window', 'document', pageCode(file))(w.window, w.document); return w.scripts[w.scripts.length - 1]; };
  w.threw = function (s, message, line) { w.listeners.slice().forEach(function (l) { l[1]({ filename: s.src, message: message, lineno: line }); }); };
  return w;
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
