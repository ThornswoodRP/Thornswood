// test-10904-bed-guest-names.js
//
// #10904. "Let sleep here" on the look prompt shows a stranger as Stranger
// (#7476), but pressing it told the holder the stranger's real name ("Eve may
// sleep at Honeyside"), the property page listed the guest by it, and ending
// the night said it again. Now the holder is told and shown "a stranger"
// until they are friends, a friend is named, and the night book and the
// property log keep the real name, for staff. The guest is still told the
// holder's name: who holds a building is on its door and its deed.
//
// The real functions, lifted out of game/gamemode.js, over the real social
// block and the stand-in engine. Read only.
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const standInEngine = require('../../tests/stand-in-engine');
const REPO_DIR = path.join(__dirname, '..', '..');
const CR = String.fromCharCode(13);
const gm = (process.env.GM ? fs.readFileSync(process.env.GM, 'utf8')
                           : fs.readFileSync(path.join(REPO_DIR, 'game', 'gamemode.js'), 'utf8')).split(CR).join('');

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}
function done() {
  console.log('');
  console.log(pass + ' passed, ' + fail + ' failed');
  process.exitCode = fail ? 1 : 0;
}
function slice(src, start, end) {
  const a = src.indexOf(start);
  if (a < 0) { return null; }
  const b = src.indexOf(end, a + start.length);
  return b < 0 ? null : src.slice(a, b + end.length);
}

const prop = slice(gm, '// ==== thornswood property ====', '// ==== end thornswood property ====');
const SOCIAL = slice(gm, '// ==== thornswood social:', '// ==== end thornswood social ====');
const character = slice(gm, '// ==== thornswood character ====', '// ==== end thornswood character ====');
yes('the property, social and character blocks are in the gamemode', !!prop && !!SOCIAL && !!character);

function fn(name) {
  const head = '\n  function ' + name + '(';
  const a = prop.indexOf(head);
  if (a < 0 || prop.indexOf(head, a + 1) >= 0) { return null; }
  const b = prop.indexOf('\n  }\n', a + 1);
  return b < 0 ? null : prop.slice(a + 1, b + 4);
}
const NAMES = ['bedHas', 'guestOf', 'personName', 'profileOf', 'onlineActorOf', 'guestsOf', 'endGuest',
               'sleepHere', 'stopGuest'];
const lifted = {};
const missing = [];
if (prop) { NAMES.forEach(function (n) { lifted[n] = fn(n); if (!lifted[n]) { missing.push(n); } }); }
yes('every piece of "Let sleep here" is in the property block, once' +
    (missing.length ? ' (missing: ' + missing.join(', ') + ')' : ''), !!prop && missing.length === 0);

yes('the property page asks for the guests as the person looking knows them',
    !!character && /sleep: \(B && B\.guestsOf\) \? B\.guestsOf\(b, actorId\) : \[\] \}\);/.test(character));

const HOME = '1234:Skyrim.esm';
const ALICE = { actor: 0xff000101, pid: 101, name: 'Alice' };   // holds Honeyside
const EVE = { actor: 0xff000606, pid: 606, name: 'Eve' };       // a stranger to her
const BOB = { actor: 0xff000303, pid: 303, name: 'Bob' };       // her friend

/* One boot: the engine, the real social block, and the beds over them. */
function boot() {
  const people = {};
  const online = [];
  const mp = standInEngine({
    makeProperty: function () { },
    get: function (id, key) {
      if (id === 0 && key === 'onlinePlayers') { return online.slice(); }
      const p = people[id];
      if (!p) { return undefined; }
      if (key === 'appearance') { return { name: p.name }; }
      if (key === 'worldOrCellDesc') { return HOME; }
      if (key === 'profileId') { return p.pid; }
      return p.props[key];
    },
    set: function (id, key, v) { if (people[id]) { people[id].props[key] = JSON.parse(JSON.stringify(v)); } }
  });
  [ALICE, EVE, BOB].forEach(function (p) {
    people[p.actor] = { pid: p.pid, name: p.name, props: {} };
    online.push(p.actor);
  });
  const ctx = {
    mp: mp, JSON: JSON, Object: Object, Array: Array, String: String, Number: Number, Math: Math, Date: Date,
    isFinite: isFinite, parseInt: parseInt, isNaN: isNaN,
    console: { log: function () { }, error: function () { } },
    guard: function (name, f) { return f; },
    setInterval: function () { return 1; }, clearInterval: function () { },
    notify: function () { }, say: function () { }, log: function () { }
  };
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  vm.runInContext(SOCIAL, ctx, { filename: 'gamemode.js social' });
  const told = {};
  const logged = [];
  const body = [
    'var bedBook = { guests: {} }; var NIGHT_MS = 8 * 3600000; var GUEST_NAME_MAX = 64; var bedState = { lying: {} };',
    'function holderOf(b) { return b === ' + JSON.stringify(HOME) + ' ? { by: ' + ALICE.pid + ', name: "Alice" } : null; }',
    'function isBuilding(c) { return c === ' + JSON.stringify(HOME) + '; }',
    'function nameOf() { return "Honeyside"; }',
    'function saveBedBook() { }', 'function redrawPanel() { }',
    'function plog() { LOGGED(Array.prototype.slice.call(arguments).join(" ")); }',
    'function stillLying() { return ""; }', 'function getUp() { }', 'function bedBuilding() { return ""; }',
    'function tellBed(a, line) { TOLD(a, line); }'
  ];
  if (prop && /\n  function guestSeen\(/.test(prop)) { body.push(fn('guestSeen')); }
  NAMES.forEach(function (n) { body.push(lifted[n]); });
  body.push('return { sleepHere: sleepHere, guestsOf: guestsOf, book: function () { return bedBook; } };');
  const api = new Function('mp', 'g', 'TOLD', 'LOGGED', body.join('\n'))(mp, ctx,
    function (a, l) { (told[a] = told[a] || []).push(l); }, function (l) { logged.push(l); });
  api.told = told;
  api.logged = logged;
  api.befriend = function (a, b) { ctx.__thornswoodSocial.befriend(a.actor, b.actor); };
  /* The holder presses the key on somebody (the look prompt's /sleephere <form id>). */
  api.press = function (holder, guest) {
    const said = [];
    api.sleepHere(['/sleephere', guest.actor.toString(16)], holder.actor, holder.pid, function (pid, m) {
      if (pid === holder.pid) { said.push(m); }
    });
    return said.join('\n');
  };
  /* The holder presses Stop beside a guest on the property page. */
  api.stop = function (holder, guest) {
    const said = [];
    api.sleepHere(['/sleephere', 'stop', String(guest.pid), HOME], holder.actor, holder.pid, function (pid, m) {
      if (pid === holder.pid) { said.push(m); }
    });
    return said.join('\n');
  };
  return api;
}

if (!prop || !SOCIAL || !character || missing.length) { done(); } else {
  const s = boot();
  s.befriend(ALICE, BOB);

  // ------------------------------------------------------- a stranger --
  const let1 = s.press(ALICE, EVE);
  yes('S1 letting a stranger sleep there tells the holder "A stranger" (got "' + let1 + '")',
      /^A stranger may sleep at Honeyside for one night/.test(let1) && let1.indexOf('Eve') === -1);
  yes('S2 the property page lists the stranger as "A stranger"',
      JSON.stringify(s.guestsOf(HOME, ALICE.actor)) === JSON.stringify([{ pid: EVE.pid, name: 'A stranger' }]));
  yes('S3 the night book and the property log keep the real name, for staff',
      s.book().guests[HOME][EVE.pid].name === 'Eve' && /Alice let Eve sleep at Honeyside/.test(s.logged.join('\n')));
  yes('S4 the guest is told who holds the building, as its door and deed say',
      /^Alice lets you sleep at Honeyside tonight/.test((s.told[EVE.actor] || [])[0] || ''));
  const end1 = s.press(ALICE, EVE);
  yes('S5 pressing the key again ends the night and still says "A stranger" (got "' + end1 + '")',
      end1 === 'A stranger may no longer sleep at Honeyside.');
  s.press(ALICE, EVE);
  const stop1 = s.stop(ALICE, EVE);
  yes('S6 Stop on the property page says "A stranger" too (got "' + stop1 + '")',
      stop1 === 'A stranger may no longer sleep at Honeyside.');

  // ---------------------------------------------------------- a friend --
  const let2 = s.press(ALICE, BOB);
  yes('F1 a friend is named (got "' + let2 + '")', /^Bob may sleep at Honeyside for one night/.test(let2));
  yes('F2 and listed by name on the property page',
      JSON.stringify(s.guestsOf(HOME, ALICE.actor)) === JSON.stringify([{ pid: BOB.pid, name: 'Bob' }]));
  const stop2 = s.stop(ALICE, BOB);
  yes('F3 and named when the night is stopped (got "' + stop2 + '")', stop2 === 'Bob may no longer sleep at Honeyside.');

  // ------------------------------------------------- a stranger met later --
  s.press(ALICE, EVE);
  s.befriend(ALICE, EVE);
  yes('M1 once they are friends, the page names the guest let in as a stranger',
      JSON.stringify(s.guestsOf(HOME, ALICE.actor)) === JSON.stringify([{ pid: EVE.pid, name: 'Eve' }]));
  done();
}
