// test-5999-needs-write-refused.js
//
//     node game/tests/test-5999-needs-write-refused.js
//
// #5999: the needs block's write() caught a failed mp.set and answered false,
// and none of its callers read the answer. So when the engine refused a
// needs record, settle(), worked() and the rest carried on as if the meters
// were saved: a swing of work was counted with its rest never taken, a meal
// was said to go down with its hunger never filled, and nothing reached the
// log. The engine refuses a set only with a reason (a form that is gone, a
// property never made), and write() now says that reason in the log and
// throws, so every caller stops at the write it made.
//
// Drives the real needs block out of game/gamemode.js over a fake mp whose
// set refuses one character the way the engine does, and reads the callers
// outside the block that caught a needs throw.
const REPO_DIR = require('path').join(__dirname, '..', '..');
const fs = require('fs');
const path = require('path');
const standInEngine = require('../../tests/stand-in-engine');
const SRC = process.env.GM || path.join(REPO_DIR, 'game', 'gamemode.js');
const CR = String.fromCharCode(13);
const src = fs.readFileSync(SRC, 'utf8').split(CR).join('');
const read = (...p) => fs.readFileSync(path.join(REPO_DIR, ...p), 'utf8').split(CR).join('');

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}

const A = '// ==== thornswood needs: hunger, thirst and exhaustion ====';
const B = '// ==== end thornswood needs ====';
const a = src.indexOf(A);
const b = a < 0 ? -1 : src.indexOf(B, a);
const block = (a >= 0 && b >= 0) ? src.slice(a, b) : null;

const ALE = 0x34c5e;      // ale, by the food table below
const BREAD = 0x65c97;    // an ALCH the food table does not know: a meal of 15
const ME = 0xff000001;
const OTHER = 0xff000002;

function rig() {
  const store = {};
  const online = [];
  const refuse = {};
  const clock = { now: 1000000000000 };
  const said = [];
  const logged = [];
  const g = {};
  const types = {};
  types[ALE] = 'ALCH'; types[BREAD] = 'ALCH';
  const Fake = standInEngine({
    // The sky's clock is the rig's own, so the night the needs read (#10645) is its.
    getRealmClock: function () { return { realMs: clock.now, gameMs: clock.now, rate: 1 }; },
    makeProperty: function () { },
    getDescFromId: function () { return ''; },
    lookupEspmRecordById: function (id) {
      return types[id] ? { record: { type: types[id] } } : { record: null };
    },
    get: function (id, key) {
      if (id === 0 && key === 'onlinePlayers') { return online.slice(); }
      if (key === 'worldOrCellDesc') { return 'cell:X.esm'; }
      return store[id] ? store[id].v : undefined;
    },
    set: function (id, key, v) {
      // What CustomPropertyBinding::Set raises for a form that is gone.
      if (refuse[id]) { throw new Error('Form with id 0x' + id.toString(16) + " doesn't exist"); }
      if (!store[id]) { store[id] = {}; }
      store[id].v = JSON.parse(JSON.stringify(v));
    }
  });
  const FakeDate = { now: function () { return clock.now; } };
  const fn = new Function(
    'globalThis', 'mp', 'Date', 'console', 'setInterval', 'clearInterval',
    'guard', 'notify', 'say', 'Math', 'Number', 'String', 'Object', 'isFinite',
    'var FOODS = { items: { "34c5e:Skyrim.esm": { k: "ale" } } }; function idOf(d) { return parseInt(d, 16); }\n' +
    'var WORLDSPACES = new Set(["cell:X.esm"]); // the load order\'s worldspaces (#7805)\n' +
    block + '\nreturn globalThis.__thornswoodNeeds;');
  const api = fn(
    g, Fake, FakeDate,
    { log: function () { logged.push(Array.prototype.join.call(arguments, ' ')); },
      error: function () { logged.push(Array.prototype.join.call(arguments, ' ')); } },
    function () { return 0; }, function () { },
    function (n, f) { return f; },
    function (id, line) { said.push(line); },
    function (id, line) { said.push(line); },
    Math, Number, String, Object, isFinite);
  api.g = g;
  api.clock = clock;
  api.said = said;
  api.logged = logged;
  api.online = online;
  api.refuse = refuse;
  api.stored = function (id) { return store[id] ? store[id].v : undefined; };
  api.seed = function (id) { Fake.set(id, 'x', api.fresh()); };
  g.__thornswoodHurt = { exposed: function () { return false; }, careChanged: function () { } };
  return api;
}

let smoke = null;
if (block !== null) {
  try { smoke = rig(); } catch (e) { console.log('  (' + e.message + ')'); }
}
yes('the needs block is in the gamemode and runs', !!smoke);

const MIN = 60000;

/* Somebody online with a saved record, whose next write the engine refuses. */
function refused() {
  const r = rig();
  r.online.push(ME);
  r.seed(ME);
  r.settle(ME);
  r.refuse[ME] = true;
  r.clock.now += MIN;
  r.logged.length = 0;
  r.said.length = 0;
  return r;
}

function threw(f) {
  try { f(); return null; } catch (e) { return e; }
}

function refusalLines(r) {
  return r.logged.filter(function (l) { return l.indexOf('were not saved') !== -1; });
}

if (smoke) {
  // ------------------------------------------------- the refusal is said
  {
    const r = refused();
    const e = threw(function () { r.settle(ME); });
    const lines = refusalLines(r);
    yes('R1 a needs write the engine refuses is said in the log',
        lines.length === 1 && lines[0].indexOf('[thornswood needs]') === 0);
    yes('R1 with whose needs and the engine\'s own reason',
        lines.length === 1 && lines[0].indexOf(ME.toString(16)) !== -1 &&
        lines[0].indexOf("Form with id 0x" + ME.toString(16) + " doesn't exist") !== -1);
    yes('R1 and settle does not carry on: it throws the refusal, marked notSaved',
        !!e && e.notSaved === true && String(e.message).indexOf("doesn't exist") !== -1);
  }

  // ------------------------------------------- a swing of work is not counted
  {
    const r = refused();
    const before = r.stored(ME).rest;
    const e = threw(function () { r.worked(ME, 'mine'); });
    yes('R2 worked() throws when its rest could not be saved, so the work gate counts nothing',
        !!e && e.notSaved === true);
    yes('R2 and the saved rest is what it was', r.stored(ME).rest === before);
  }
  {
    // Refused on worked's own write, after its settle saved.
    const r = refused();
    r.refuse[ME] = false;
    r.settle(ME);
    r.refuse[ME] = true;
    const e = threw(function () { r.worked(ME, 'mine'); });
    yes('R2 the same when settle saved and worked\'s own write is the one refused',
        !!e && e.notSaved === true && refusalLines(r).length === 1);
  }

  // -------------------------------------------- a meal is not said to go down
  {
    const r = refused();
    r.refuse[ME] = false; r.settle(ME); r.refuse[ME] = true;
    const before = r.stored(ME).food;
    let line = 'none';
    const e = threw(function () { line = r.eaten(ME, BREAD); });
    yes('R3 a meal whose hunger could not be saved throws and answers no line',
        !!e && e.notSaved === true && line === 'none');
    yes('R3 and the saved hunger is what it was', r.stored(ME).food === before);
  }
  {
    const r = refused();
    r.refuse[ME] = false; r.settle(ME); r.refuse[ME] = true;
    let line = 'none';
    const e = threw(function () { line = r.eaten(ME, ALE); });
    yes('R3 an ale the same: no "It goes well" for a drink that was not counted',
        !!e && e.notSaved === true && line === 'none' &&
        r.said.join(' ').indexOf('It goes well') === -1);
  }

  // ------------------------------------------------------- staff's setneeds
  {
    const r = refused();
    const out = r.setForTesting(ME, 'food', 40);
    yes('R4 /setneeds answers that nothing changed when the write is refused',
        !!out && out.ok === false && /could not save/.test(out.why || ''));
  }

  // ------------------------------------------- one refusal, not everybody's tick
  {
    const r = refused();
    r.online.push(OTHER);
    r.seed(OTHER);
    r.clock.now += MIN;
    const otherAt = r.stored(OTHER).at;
    let e = null;
    try { r.tick(); } catch (err) { e = err; }
    yes('R5 the tick goes on to the next person after one refused write',
        !e && r.stored(OTHER).at > otherAt);
    const lines = refusalLines(r);
    yes('R5 the refusal is said once, by write(), and not again by the tick',
        lines.length === 1 && r.logged.filter(function (l) { return l.indexOf('needs tick for') !== -1; }).length === 0);
  }
}

// --------------------------------------------------------- the source itself
{
  const needs = read('game', 'gamemode', 'needs.ts');
  const w = needs.indexOf('  function write(actorId, n) {');
  const wEnd = w < 0 ? -1 : needs.indexOf('\n  }\n', w);
  const writeBody = (w >= 0 && wEnd >= 0) ? needs.slice(w, wEnd) : '';
  yes('R6 write() no longer answers false for a refusal',
      writeBody !== '' && writeBody.indexOf('return false') === -1 && writeBody.indexOf('throw') !== -1);
  yes('R6 and no caller tests a write\'s answer any more',
      !/!write\(/.test(needs));

  const mh = needs.indexOf('  function mealHelped(');
  const mhEnd = mh < 0 ? -1 : needs.indexOf('\n  }\n', mh);
  const mhBody = (mh >= 0 && mhEnd >= 0) ? needs.slice(mh, mhEnd) : '';
  yes('R7 a meal\'s help is saved before the injury block\'s guard is changed',
      mhBody !== '' && mhBody.indexOf('write(actorId, n);') !== -1 &&
      mhBody.indexOf('write(actorId, n);') < mhBody.indexOf('H.guarded(') &&
      mhBody.indexOf('write(actorId, n);') < mhBody.indexOf('H.unguarded('));

  const st = needs.indexOf('  function settle(actorId, now) {');
  const stEnd = st < 0 ? -1 : needs.indexOf('\n  }\n', st);
  const stBody = (st >= 0 && stEnd >= 0) ? needs.slice(st, stEnd) : '';
  const tail = stBody.slice(stBody.indexOf('var projected = projectNeeds('));
  yes('R7 settle banks the clothes only after the time they were worn is saved',
      tail.indexOf('write(actorId, projected.needs)') !== -1 &&
      tail.indexOf('write(actorId, projected.needs)') < tail.indexOf('counted(actorId)'));

  const property = read('game', 'gamemode', 'property.ts');
  yes('R8 the beds\' book takes a new rest rate only once the needs record has it',
      property.indexOf('try { needs.resting(actorId, kind); e.kind = kind; }') !== -1 &&
      property.indexOf('try { needs.resting(actorId, kind); } catch (err) { }') === -1);
  const teleport = read('game', 'gamemode', 'teleport.ts');
  const pl = teleport.indexOf("if (word === '/place') {");
  const plBody = pl < 0 ? '' : teleport.slice(pl, teleport.indexOf('return true;', pl));
  yes('R8 a failed /place is logged, not swallowed',
      plBody !== '' && plBody.indexOf('} catch (e) { }') === -1 && plBody.indexOf("log('/place failed:'") !== -1);
}

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
