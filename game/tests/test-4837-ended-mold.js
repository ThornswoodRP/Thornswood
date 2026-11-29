// test-4837-ended-mold.js
//
// #4837. A key mold kept after its claim ended went on cutting keys to the
// house: cutting a key checked only which building the mold named, so the old
// holder could cut keys to the next holder's house, and a fresh mold did not
// stop it. Decided with the wipe on 29 Nov 2026 (Patrick, the wipe page, the
// keys and deeds item): a mold from an ended claim stops cutting keys. Keys
// already cut still open, as designed.
//
// Runs the REAL property block over a stand-in server, as test-2254 does: a
// mold pressed at the door for the holder, a key cut from it at a forge, the
// deed presented at the door by somebody else, a lapse and the next holder's
// claim, a second mold that replaces the first, and a restart.
//
// Read only, apart from its own temp folder.
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');
const ROOT = path.join(__dirname, '..', '..');
const CR = String.fromCharCode(13);
const gm = require('../../tests/gamemode-tables.js').joined(fs.readFileSync(path.join(ROOT, 'game', 'gamemode.js'), 'utf8')).split(CR).join('');

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}
function done() {
  if (typeof HOME === 'string') {
    process.chdir(HOME);
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { }
  }
  console.log('');
  console.log(pass + ' passed, ' + fail + ' failed');
  process.exitCode = fail ? 1 : 0;
}

// ===================================================== A. the property block
function slice(start, end) {
  const a = gm.indexOf(start);
  if (a < 0) { return null; }
  const b = gm.indexOf(end, a + start.length);
  return b < 0 ? null : gm.slice(a, b + end.length);
}
const propBlock = slice('// ==== thornswood property ====', '// ==== end thornswood property ====');
yes('A0 the property block is in the gamemode', !!propBlock);
if (!propBlock) { done(); } else {

const HOUR = 3600000, DAY = 24 * HOUR;
const clock = { t: Date.UTC(2026, 9, 12, 20, 0, 0) };
class FakeDate extends Date { static now() { return clock.t; } }

const ids = {};
let nextId = 0x05100000;
function idOf(desc) {
  desc = String(desc || '');
  if (!desc) { return 0; }
  if (!ids[desc]) {
    const m = /^([0-9a-f]+):Skyrim\.esm$/i.exec(desc);
    ids[desc] = m ? parseInt(m[1], 16) : (nextId++);
  }
  return ids[desc];
}
const descOf = {};
function descFromId(id) {
  for (const d in ids) { if (ids[d] === id) { return d; } }
  return descOf[id] || '';
}

const HOUSE = 'house:Test.esp';
const DOOR = '1001:Skyrim.esm';         // its front door, from the street
const STREET = '3c:Skyrim.esm';         // Tamriel
const BUILDING_BY_DOOR = { [DOOR]: HOUSE };
const BUILDING_NAME = { [HOUSE]: 'Honeyside' };
const FORGE_BASE = '1a2ad:Skyrim.esm';
const FORGE_REF = 0x00a00010;
const BED = 'b001:Skyrim.esm';
const HOUSE_BED = 0x00a00020;
const INGOT = '5ace4:Skyrim.esm';
const MASTER_DESC = '154e0:Thornswood-Content.esp';
const DEED_DESC = '15493:Thornswood-Content.esp';
const MOLD_DESC = '15495:Thornswood-Content.esp';
const KEY_DESC = '15494:Thornswood-Content.esp';

const HULDA = { a: 0xff000101, pid: 101, name: 'Hulda' };     // claims it
const ADRIAN = { a: 0xff000202, pid: 202, name: 'Adrian' };   // a smith
const CAROL = { a: 0xff000303, pid: 303, name: 'Carol' };     // Hulda's partner
const EVE = { a: 0xff000404, pid: 404, name: 'Eve' };         // a thief
const PEOPLE = [HULDA, ADRIAN, CAROL, EVE];

const w = { masterRecord: true };
let refs = {};
let online = [];
function world() {
  refs = {};
  refs[idOf(DOOR)] = { baseDesc: 'door:Test.esp', worldOrCellDesc: STREET, pos: [0, 0, 0] };
  refs[FORGE_REF] = { baseDesc: FORGE_BASE, worldOrCellDesc: STREET, pos: [100, 0, 0] };
  refs[HOUSE_BED] = { baseDesc: BED, worldOrCellDesc: HOUSE, pos: [0, 0, 0] };
  PEOPLE.forEach(function (p) {
    refs[p.a] = { profileId: p.pid, appearance: { name: p.name }, worldOrCellDesc: STREET,
                  pos: [50, 0, 0], inventory: { entries: [] } };
  });
  online = PEOPLE.map(function (p) { return p.a; });
}
world();

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ts-4837-mold-'));
fs.writeFileSync(path.join(dir, 'server-settings.json'), JSON.stringify({ dataDir: 'data', privDir: 'private' }));
fs.mkdirSync(path.join(dir, 'private'));
// Every read of a claim can lapse it and write the register, wherever it is
// asked from, so the whole run stands in the temp folder (and leaves it at
// the end, see done).
var HOME = process.cwd();
process.chdir(dir);
const told = [];
const logged = [];

function inv(p) { return refs[p.a].inventory.entries; }
function count(p, desc) {
  const id = idOf(desc);
  return inv(p).filter(function (e) { return e.baseId === id; })
               .reduce(function (n, e) { return n + e.count; }, 0);
}
function masters(p) {
  const id = idOf(MASTER_DESC);
  return inv(p).filter(function (e) { return e.baseId === id; }).map(function (e) { return String(e.name || ''); });
}
function give(p, desc, n, name) {
  const e = { baseId: idOf(desc), count: n };
  if (name) { e.name = name; }
  inv(p).push(e);
}
function drop(p, name) {
  refs[p.a].inventory.entries = inv(p).filter(function (e) { return String(e.name || '') !== name; });
}

function boot() {
  const mp = {
    makeProperty: function () { },
    get: function (id, key) {
      if (id === 0 && key === 'onlinePlayers') { return online.slice(); }
      if (!refs[id]) { throw new Error('no reference ' + id); }
      const v = refs[id][key];
      return (v && typeof v === 'object') ? JSON.parse(JSON.stringify(v)) : v;
    },
    set: function (id, key, v) {
      if (!refs[id]) { refs[id] = {}; }
      refs[id][key] = JSON.parse(JSON.stringify(v));
    },
    getDescFromId: function (id) { return descFromId(id) || (id.toString(16) + ':Skyrim.esm'); },
    getNeighborsByPosition: function (cell) {
      return online.filter(function (a) { return refs[a] && refs[a].worldOrCellDesc === cell; });
    },
    lookupEspmRecordById: function (id) {
      if (id === idOf(MASTER_DESC)) { return w.masterRecord ? { record: { type: 'MISC' } } : null; }
      return null;
    }
  };
  function takeItem(actorId, desc, n) {
    const baseId = idOf(desc);
    const entries = refs[actorId].inventory.entries;
    for (let i = 0; i < entries.length; i++) {
      if (entries[i].baseId !== baseId) { continue; }
      if (entries[i].count < n) { return false; }
      entries[i].count -= n;
      if (entries[i].count <= 0) { entries.splice(i, 1); }
      return true;
    }
    return false;
  }
  function addItem(actorId, desc, n) { refs[actorId].inventory.entries.push({ baseId: idOf(desc), count: n }); }
  const box = {
    console: { log: function () { logged.push([].slice.call(arguments).join(' ')); } },
    require: require, mp: mp, Date: FakeDate,
    BUILDING_BY_DOOR: BUILDING_BY_DOOR, BUILDING_NAME: BUILDING_NAME, WAY_OUT: {},
    BENCH_BY_BASE: { [FORGE_BASE]: '88105:Skyrim.esm' },
    idOf: idOf, takeItem: takeItem, addItem: addItem,
    unfitToMake: function () { return ''; },
    // The smith holds a hammer (#3162); game/tests/test-3162-bench-tools.js asks the refusal.
    toolGate: function () { return null; }, wearTool: function () { return null; },
    notify: function (a, line) { told.push({ a: a, line: line }); },
    say: function (a, line) { told.push({ a: a, line: line }); },
    guard: function (n, f) { return f; },
    setInterval: function () { return 0; }, clearInterval: function () { },
    log: function () { },
    __thornswoodCharacter: {
      stateOf: function (a) { return { v: 1, prof: a === ADRIAN.a ? 'smith' : 'farmer' }; },
      writeState: function () { }
    }
  };
  box.globalThis = box;
  const was = process.cwd();
  process.chdir(dir);
  try { vm.runInNewContext(propBlock, box, { filename: 'gamemode.js property' }); }
  finally { process.chdir(was); }
  return box;
}
function inDir(f) {
  const was = process.cwd();
  process.chdir(dir);
  try { return f(); } finally { process.chdir(was); }
}
let box = inDir(boot);
let W = box.__thornswoodProperty;
yes('A0 the property block publishes the live mold', !!W && typeof W.liveMold === 'function');
if (!W || !W.liveMold) { done(); } else {

function linesTo(p, since) {
  return told.slice(since || 0).filter(function (t) { return t.a === p.pid || t.a === p.a; }).map(function (t) { return t.line; });
}
function to(pid, line) { told.push({ a: pid, line: line }); }
function atDoor(p) { inDir(function () { W.touched(p.a, DOOR); }); }
function claim(p) { atDoor(p); return inDir(function () { return W.claim(p.a, p.pid, to); }); }
function lock(p, on) { atDoor(p); const s = told.length; inDir(function () { W.setLock(p.a, p.pid, to, on); }); return linesTo(p, s).join(' '); }
function shut(p) { return inDir(function () { return W.shutFor(p.a, p.pid).shut.indexOf(idOf(DOOR)) !== -1; }); }
function cut(p) {
  const s = told.length;
  inDir(function () { W.cutKey(p.a, p.pid, to, ['/key', FORGE_REF.toString(16), 'master']); });
  return linesTo(p, s).join(' ');
}
function label(no) { return 'Master key to Honeyside, no. ' + no; }
function claimed() { return W.claims()[HOUSE]; }
// A mold pressed for the claim as it stands (#4837): the claim names it, and its name carries the number.
function pressedMold(p, no) {
  const c = claimed();
  c.mold = { for: c.by, no: no };
  give(p, MOLD_DESC, 1, W.moldLabel(HOUSE, no));
}


function cutKey(p) {
  const s = told.length;
  inDir(function () { W.cutKey(p.a, p.pid, to, ['/key', FORGE_REF.toString(16)]); });
  return linesTo(p, s).join(' ');
}
function press(smith) {
  const s = told.length;
  atDoor(smith);
  inDir(function () { W.mold(smith.a, smith.pid, to); });
  return linesTo(smith, s).join(' ');
}
function molds(p) {
  const id = idOf(MOLD_DESC);
  return inv(p).filter(function (e) { return e.baseId === id; }).map(function (e) { return String(e.name || ''); });
}
function keys(p) { return count(p, KEY_DESC); }
function moldOf(p) { return molds(p)[0] || ''; }
function handOver(from, toP, name) { drop(from, name); give(toP, MOLD_DESC, 1, name); }

// ------------------------------------------------- a mold for the holder
let first = '';
{
  claim(HULDA);
  const s = press(ADRIAN);
  first = moldOf(HULDA);
  yes('M1 the mold pressed at the door goes to the holder, with a number: "' + first + '"',
      first === W.moldLabel(HOUSE, 1) && /You cut a mold for Honeyside/.test(s));
  yes('M1 and the claim names that mold and who it was pressed for',
      claimed().mold && claimed().mold.no === 1 && claimed().mold.for === HULDA.pid);
  handOver(HULDA, ADRIAN, first);
  give(ADRIAN, INGOT, 5);
  const c = cutKey(ADRIAN);
  yes('M2 a smith with it cuts a key to the house: "' + c + '"',
      keys(ADRIAN) === 1 && /You cut a key to Honeyside/.test(c));
}

// ------------------------------- the deed presented at the door: a new holder
{
  lock(HULDA, false);
  const deed = W.deedLabel(HOUSE, claimed().deed);
  drop(HULDA, deed);
  give(EVE, DEED_DESC, 1, deed);
  atDoor(EVE);
  yes('T1 the deed takes the house', claimed().by === EVE.pid && !claimed().mold);
  const c = cutKey(ADRIAN);
  yes('T2 Hulda\'s old mold cuts no key to Eve\'s house: "' + c + '"',
      keys(ADRIAN) === 1 && /pressed for a claim that has ended/.test(c));
  yes('T2 and takes no ingot for it', count(ADRIAN, INGOT) === 4);
  yes('T3 it is no mold for the house any more', W.holdsMold(ADRIAN.a, HOUSE) === false && W.liveMold(HOUSE) === null);
  yes('T4 the key cut before still opens, as designed', W.holdsKey(ADRIAN.a, HOUSE) === true);
}

// ---------------------------------- a new mold for the new holder replaces it
{
  const s = press(ADRIAN);
  const second = moldOf(EVE);
  yes('N1 the old mold does not stop a new one for Eve: "' + s + '"', second === W.moldLabel(HOUSE, 2));
  yes('N1 and the claim names the new one, for Eve', claimed().mold.no === 2 && claimed().mold.for === EVE.pid);
  const c = cutKey(ADRIAN);
  yes('N2 the old one still cuts nothing', keys(ADRIAN) === 1 && /has ended or been replaced/.test(c));
  handOver(EVE, CAROL, second);
  const again = press(ADRIAN);
  yes('N3 with the live mold out of her pack, Eve has another pressed: "' + again + '"',
      moldOf(EVE) === W.moldLabel(HOUSE, 3) && claimed().mold.no === 3);
  handOver(CAROL, ADRIAN, second);
  drop(ADRIAN, first);
  const c2 = cutKey(ADRIAN);
  yes('N4 the mold it replaced cuts nothing now: "' + c2 + '"', keys(ADRIAN) === 1 && /has ended or been replaced/.test(c2));
  handOver(EVE, ADRIAN, W.moldLabel(HOUSE, 3));
  drop(ADRIAN, second);
  const c3 = cutKey(ADRIAN);
  yes('N5 and the one the claim names does: "' + c3 + '"', keys(ADRIAN) === 2);
}

// ------------------------------------------------------- a restart keeps it
{
  box = inDir(boot);
  W = box.__thornswoodProperty;
  yes('S1 after a restart the claim still names mold no. 3 for Eve',
      claimed().mold.no === 3 && claimed().mold.for === EVE.pid && W.holdsMold(ADRIAN.a, HOUSE));
  const reg = JSON.parse(fs.readFileSync(path.join(dir, 'private', 'property.json'), 'utf8'));
  yes('S1 and the counter is in the register', reg.molds === 3);
}

// --------------------------------------------------- a lapse ends it as well
{
  clock.t += 15 * DAY;
  const c = cutKey(ADRIAN);
  yes('L1 when the claim lapses, its mold cuts nothing: "' + c + '"',
      !W.claims()[HOUSE] && keys(ADRIAN) === 2 && /has ended or been replaced/.test(c));
  claim(CAROL);
  yes('L2 the next holder\'s claim names no mold', !claimed().mold);
  const c2 = cutKey(ADRIAN);
  yes('L2 and the lapsed holder\'s mold cuts no key to Carol\'s house', keys(ADRIAN) === 2 && /has ended/.test(c2));
  press(ADRIAN);
  yes('L3 Carol\'s own mold never reuses a number', moldOf(CAROL) === W.moldLabel(HOUSE, 4) && claimed().mold.no === 4);
}

done();
}}
