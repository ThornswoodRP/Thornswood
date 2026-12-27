// test-4478-4476-frame-asks.js
//
// #4478. The front plugin asked the game whether a menu was open about four
// times a frame: the race handler every frame, the console handler for its
// two menus every frame, and the race menu again from the close key line
// and the idle check, for answers that cannot change inside one frame. Now
// the race handler is the one update handler that asks about the race menu,
// four times a second like the controls tick, the idle check and the close
// key line read its answer, each of the console's two menus is asked once a
// frame, and the frame line says how many asks a frame there were.
//
// #4476. guard wrote every failure of a handler with its whole stack, to
// disk on the game's thread, so a handler failing every frame wrote about
// sixty stack traces a second; the name tags handler tried and logged a
// refused colour every frame for every such tag. Now the first failure has
// its stack, the same one again is counted and said once its thirty seconds
// are up, a different one is written at once, and a refused tag colour is
// kept and not tried again. The same holds for the emotes plugin's guard.
//
// The real blocks are lifted out of the plugins and run in a vm with a fake
// game and clock.
//
// Read only.
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const ROOT = path.join(__dirname, '..', '..');
const CR = String.fromCharCode(13);
function read(p) { return fs.readFileSync(path.join(ROOT, p), 'utf8').split(CR).join(''); }
const front = read('game/plugins/thornswood-front.js');
const emotes = read('game/plugins/thornswood-emotes.js');

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}
function between(src, start, end) {
  const a = src.indexOf(start);
  if (a < 0) { return null; }
  const b = src.indexOf(end, a + start.length);
  return b < 0 ? null : src.slice(a, b + end.length);
}

// ============================================================ #4476, guard
const frontGuard = between(front, '  const FAILED_EVERY_MS = 30000;', '        if (took > row.worst) { row.worst = took; }\n      }\n    };\n  }\n');
const emotesGuard = between(emotes, 'function guard(name, fn) {', '  log(name, \'threw:\', e && e.stack ? e.stack : e);\n}\n');
yes('the front\'s guard and the emotes plugin\'s guard are where this expects them', !!frontGuard && !!emotesGuard);

function guardWorld(code) {
  const w = { now: 1000000, lines: [] };
  const box = {
    Date: { now: function () { return w.now; } }, Math: Math, String: String, Object: Object,
    log: function () { w.lines.push(Array.prototype.join.call(arguments, ' ')); },
    spent: {}
  };
  vm.createContext(box);
  vm.runInContext(code + '\n;globalThis.__guard = guard; globalThis.__say = failedSay;', box);
  w.guard = box.__guard;
  w.say = box.__say;
  return w;
}

function failingEveryFrame(code, label) {
  const w = guardWorld(code);
  let message = 'texts.at: no such text 41';
  const h = w.guard('name tags', function () { throw new Error(message); });
  const ok = w.guard('pulse', function () { });
  // Sixty frames a second for a minute.
  for (let i = 0; i < 3600; i++) { w.now += 1000 / 60; h(); ok(); }
  const stacks = w.lines.filter(function (l) { return /^name tags threw: Error: texts\.at/.test(l); });
  const counts = w.lines.filter(function (l) { return /^name tags threw the same \d+ more time\(s\) in 30s: texts\.at/.test(l); });
  yes(label + ': a handler failing every frame for a minute wrote ' + w.lines.length +
      ' lines (was 3600, at most a few a second is the bar)', w.lines.length <= 6);
  yes(label + ': its first failure still has its stack', stacks.length >= 1 && /\n\s+at /.test(stacks[0]));
  yes(label + ': and the repeats are counted, each thirty seconds in one line', counts.length >= 1 &&
      counts.every(function (l) { return /the same (17\d\d|18\d\d) more/.test(l); }));
  const before = w.lines.length;
  message = 'something else';
  h();
  yes(label + ': a different failure is written at once, with its stack',
      w.lines.length > before && /^name tags threw: Error: something else\n\s+at /.test(w.lines[w.lines.length - 1]));
  // A quiet minute, then the same failure: new again, stack and all.
  for (let i = 0; i < 3600; i++) { w.now += 1000 / 60; ok(); }
  w.say(w.now);
  const quiet = w.lines.length;
  h();
  yes(label + ': after a quiet thirty seconds the next failure has its stack again',
      w.lines.length === quiet + 1 && /^name tags threw: Error: something else\n\s+at /.test(w.lines[quiet]));
  return w;
}
if (frontGuard) { failingEveryFrame(frontGuard, 'front'); }
if (emotesGuard) { failingEveryFrame(emotesGuard, 'emotes'); }

yes('the front says a stopped handler\'s count from the frame marker',
    /function frameWent\(\) \{\n    frames\+\+;\n    const now = Date\.now\(\);\n[^\n]*\n    if \(failingRows\) \{ failedSay\(now\); \}/.test(front));
yes('the emotes plugin says it from guard itself', /finally \{ if \(failingRows\) \{ failedSay\(Date\.now\(\)\); \} \}/.test(emotes));

// ======================================================= #4476, name tags
const TAGS_HEAD = "  sp.on('update', guard('name tags', () => {";
const tags = between(front, TAGS_HEAD, '\n  }));\n');
yes('the name tags handler is where this expects it', !!tags);
if (tags) {
  const w = { tries: 0, said: [], handlers: [], ids: { 20: 41 }, colourOf: {} };
  const box = {
    Number: Number, Object: Object,
    globalThis: { thornswoodHideAllNames: false },
    sp: {
      on: function (ev, fn) { w.handlers.push(fn); },
      // The client no longer has text 41: setTextColor refuses it, as texts.at does.
      setTextColor: function (id, c) { w.tries++; if (id === 41) { throw new Error('invalid map<K, T> key'); } w.colourOf[id] = c; }
    },
    guard: function (n, fn) { return fn; },
    say: function (t) { w.said.push(String(t)); },
    nameTags: function () { return w.ids; },
    nearList: function () { return {}; },
    clearCharacterNumberTags: function () { },
    drawCharacterNumberTag: function () { },
    removeCharacterNumberTag: function () { },
    characterNumberTags: {},
    tagHide: {}, tagParty: { '14': true }, tagWrote: {}, tagSaid: '',
    TAG_COLOURS: { party: [0, 1, 0, 1], hidden: [0, 0, 0, 0], plain: [1, 1, 1, 1] }
  };
  vm.createContext(box);
  vm.runInContext(tags, box);
  for (let i = 0; i < 120; i++) { w.handlers[0](); }
  yes('a tag colour the client refuses is tried once in 120 frames, tried ' + w.tries, w.tries === 1);
  yes('and said once, said ' + w.said.filter(function (s) { return /setTextColor threw/.test(s); }).length,
      w.said.filter(function (s) { return /setTextColor threw/.test(s); }).length === 1);
  box.tagHide = { '14': true };
  w.handlers[0]();
  yes('a new colour for the refused text is tried afresh', w.tries === 2);
  w.ids = { 20: 42 };
  box.tagHide = {};
  w.handlers[0]();
  yes('and a new text for the tag is written', w.tries === 3 && w.colourOf[42] && w.colourOf[42][1] === 1);
}

// ===================================================== #4478, menu asks
const race = between(front, '  function raceMenuOpen() {', '\n  }\n');
const raceHandler = between(front, "  sp.on('update', guard('race', () => {", '    raceWasOpen = open;\n');
const consoleHandler = between(front, "  sp.on('update', guard('console', () => {", '\n  }));\n');
const closeLine = between(front, "  sp.on('update', guard('close key line', () => {", '\n  }));\n');
yes('the race menu ask and the race, close key line and console handlers are where this expects them',
    !!race && !!raceHandler && !!consoleHandler && !!closeLine);
yes('the frame line says how many menu asks a frame, and starts the count again each line',
    /\(menuAsks \/ Math\.max\(1, frames\)\)\.toFixed\(2\) \+ ' menu asks a frame/.test(front) &&
    /    frames = 0;\n    menuAsks = 0;/.test(front));
yes('the idle check reads the race handler\'s answer and asks nothing itself',
    /    const creating = raceWasOpen;\n    if \(afkInput\(\) \|\| creating\) \{/.test(front));
yes('the close key line reads it too', !!closeLine && /if \(raceWasOpen\) \{ closeLineShow\(\); \}/.test(closeLine) &&
    closeLine.indexOf('isMenuOpen') < 0 && closeLine.indexOf('raceMenuOpen') < 0);
yes('the close key itself still asks at the press',
    /\/\/ and the end of somebody's session\.\n    if \(!raceMenuOpen\(\)\) \{ closeArmedAt = 0; return; \}/.test(front));

if (race && raceHandler && consoleHandler && closeLine) {
  const w = { now: 1000000, up: {}, asks: [], handlers: [], frame: 0, shut: [], line: 'hidden' };
  const box = {
    Date: { now: function () { return w.now; } }, Math: Math,
    T: { ready: true },
    sp: {
      on: function (ev, fn) { if (ev === 'update') { w.handlers.push(fn); } },
      storage: require('../../tests/fixtures/engine-storage')(),
      Ui: { isMenuOpen: function (n) { w.asks.push(w.frame + ' ' + n); return !!w.up[n]; } }
    },
    guard: function (n, fn) { return fn; },
    log: function () { }, tellServer: function () { },
    RACE_ASK_MS: 250, RACE_BEAT_MS: 60000, CLOSE_LINE_EVERY: 500, CLOSE_ARM_MS: 3000,
    CONSOLE_MENUS: ['Console Native UI Menu', 'Console'],
    shutConsole: function (n) { w.shut.push(n); },
    closeLineShow: function () { w.line = 'shown'; }, closeLineHide: function () { w.line = 'hidden'; }
  };
  vm.createContext(box);
  vm.runInContext('let menuAsks = 0;\n' + race +
    'let raceWasOpen = false; let raceAskedAt = 0; let raceToldAt = 0;\n' +
    raceHandler + '\n  }));\n' +
    'let closeLineAt = 0; let closeArmedAt = 0;\n' + closeLine +
    'let consoleSince = 0; let consoleBlockedNatively = false;\n' + consoleHandler +
    '\n;globalThis.__asks = function () { return menuAsks; };', box);
  function frames(n) {
    for (let i = 0; i < n; i++) {
      w.now += 1000 / 60; w.frame++;
      w.handlers.forEach(function (fn) { fn(); });
    }
  }
  frames(600);
  const per = {};
  w.asks.forEach(function (a) { per[a] = (per[a] || 0) + 1; });
  const twice = Object.keys(per).filter(function (k) { return per[k] > 1; });
  yes('in ten seconds of play no menu was asked about twice in one frame' + (twice.length ? ' (' + twice.slice(0, 3).join(', ') + ')' : ''),
      twice.length === 0);
  const raceAsks = w.asks.filter(function (a) { return /RaceSex Menu$/.test(a); }).length;
  yes('the race menu was asked about four times a second, not every frame (' + raceAsks + ' in 10 s, was 600 and more)',
      raceAsks >= 38 && raceAsks <= 42);
  const consoleAsks = w.asks.filter(function (a) { return / Console$| Console Native UI Menu$/.test(a); }).length;
  yes('the console, the cheat gate, still has each of its two menus asked once a frame (' + consoleAsks + ' in 600 frames)',
      consoleAsks === 1200);
  yes('the frame line\'s count is every ask the handlers made (' + box.__asks() + ' of ' + w.asks.length + ')',
      box.__asks() === w.asks.length);
  w.up['RaceSex Menu'] = true;
  frames(45);
  yes('the race menu opening is seen inside a quarter second, and the close key line shows from that answer',
      w.line === 'shown');
  w.up['RaceSex Menu'] = false;
  frames(45);
  yes('and goes with it', w.line === 'hidden');
  w.up.Console = true;
  frames(30);
  yes('a console that stays up is still shut after its grace', w.shut.length === 1 && w.shut[0] === 'Console');
  vm.runInContext('consoleBlockedNatively = true', box);
  const beforeNative = w.asks.filter(function (a) { return / Console$| Console Native UI Menu$/.test(a); }).length;
  frames(60);
  const afterNative = w.asks.filter(function (a) { return / Console$| Console Native UI Menu$/.test(a); }).length;
  yes('the native console guard does not run the menu polling or close fallback',
      beforeNative === afterNative && w.shut.length === 1);
}

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
