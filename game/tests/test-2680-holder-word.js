'use strict';
/*
  test-2680-holder-word.js

  #2680, split from #507 at Patrick's decision 6B: a holder is told, in the
  world, when somebody picks their door's lock or presents their deed, and
  it decides nothing. The design is on the issue.

  The REAL property block is booted over a stand-in server (the shape
  test-507-property-restart.js uses), in a temp folder with its own
  server-settings.json, and reads the real game/data/property-word.json:

    K  a pick that counts: the engine's onLockOpened, the word written for
       the holder, not handed over before it is due, handed over once when
       it is, naming nobody, and waiting for a holder who is away.
    X  every opened lock that must not count: a key, no door of a building,
       a way out, an unheld building, somebody with a key, the holder, and
       a cell door. Whether they stood at it with a lockpick is the
       engine's (#9062), which opens a lock for nobody else.
    L  the limits: the same picker, a second picker added to a word not yet
       gone out, a day's cap, a full queue, and turning picks off.
    D  a deed presented at the door: word for the old holder, never held
       back, and the claim still moves exactly as before.
    S  the register: a restart keeps a word that has not gone out, a row that
       is not a word is dropped, and a word is dropped after keepDays and
       pruned after it has gone out.
    U  the staff data: the real file, a file with wrong keys, and no file.
    C  no client half: the front plugin reports no pick, and no /tspicked
       is a word the server takes (#9062).

  Read only, apart from its own temp folders, which it removes.

      node game\tests\test-2680-holder-word.js
*/
const REPO_DIR = require('path').join(__dirname, '..', '..');
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');
const standInEngine = require('../../tests/stand-in-engine');
const writeWhole = require('../../tests/fixtures/write-whole');
const CR = String.fromCharCode(13);
const gm = require('../../tests/gamemode-tables.js').joined(fs.readFileSync(process.env.GM || path.join(REPO_DIR, 'game', 'gamemode.js'), 'utf8')).split(CR).join('');
const front = fs.readFileSync(path.join(REPO_DIR, 'game', 'plugins', 'thornswood-front.js'), 'utf8').split(CR).join('');
const RULES_FILE = path.join(REPO_DIR, 'game', 'data', 'property-word.json');

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}
const START = process.cwd();
const dirs = [];
function done() {
  process.chdir(START);
  dirs.forEach(function (d) { try { fs.rmSync(d, { recursive: true, force: true }); } catch (e) { } });
  console.log('');
  console.log(pass + ' passed, ' + fail + ' failed');
  process.exitCode = fail ? 1 : 0;
}

function slice(start, end) {
  const a = gm.indexOf(start);
  if (a < 0) { return null; }
  const b = gm.indexOf(end, a + start.length);
  return b < 0 ? null : gm.slice(a, b + end.length);
}
const propBlock = slice('// ==== thornswood property ====', '// ==== end thornswood property ====');
yes('P0 the property block is in the gamemode', !!propBlock);
if (!propBlock) { done(); } else {
function recordOf(name) {
  const m = new RegExp("var " + name + " = '([0-9a-f]+:Thornswood-Content\\.esp)';").exec(propBlock);
  return m ? m[1] : null;
}
const DEED_DESC = recordOf('DEED');
const KEY_DESC = recordOf('KEY');
const MASTER_DESC = recordOf('MASTER_KEY');
const HOUSE = '16778:Skyrim.esm';
const holdM = /"16778:Skyrim\.esm":"([a-z]+)"/.exec(propBlock);
const HOLD = holdM ? holdM[1] : null;
const townM = HOLD ? new RegExp(HOLD + ": '([A-Za-z ]+)'").exec(propBlock) : null;
const TOWN = townM ? townM[1] : null;
yes('P0 the records, the test house\'s hold and its town are read out of the block (' + HOLD + ', ' + TOWN + ')',
    !!DEED_DESC && !!KEY_DESC && !!MASTER_DESC && !!HOLD && !!TOWN);
if (!DEED_DESC || !KEY_DESC || !MASTER_DESC || !HOLD || !TOWN) { done(); } else {

// ================================================================ the server
const MIN = 60000, HOUR = 60 * MIN, DAY = 24 * HOUR;
const clock = { t: Date.UTC(2026, 9, 18, 18, 0, 0) };
class FakeDate extends Date { static now() { return clock.t; } }

const ids = {};
let nextId = 0x05200000;
function idOf(desc) {
  desc = String(desc || '');
  if (!desc) { return 0; }
  if (!ids[desc]) {
    const m = /^([0-9a-f]+):Skyrim\.esm$/i.exec(desc);
    ids[desc] = m ? parseInt(m[1], 16) : (nextId++);
  }
  return ids[desc];
}
function descFromId(id) {
  for (const d in ids) { if (ids[d] === id) { return d; } }
  return '';
}
function hex(desc) { return (idOf(desc) >>> 0).toString(16); }

const SHOP = 'shop:Test.esp';
const NOHOLD = 'nohold:Test.esp';
const DOOR = '1001:Skyrim.esm';        // Honeyside's front door, from the street
const DOOR_IN = '1004:Skyrim.esm';     // its inside door, a way out
const SHOP_DOOR = '1002:Skyrim.esm';
const NOHOLD_DOOR = '1003:Skyrim.esm';
const STREET = '3c:Skyrim.esm';
const LOCKPICK = 'a:Skyrim.esm';
const BUILDING_BY_DOOR = { [DOOR]: HOUSE, [DOOR_IN]: HOUSE, [SHOP_DOOR]: SHOP, [NOHOLD_DOOR]: NOHOLD };
const BUILDING_NAME = { [HOUSE]: 'Honeyside', [SHOP]: 'The Shop', [NOHOLD]: 'The Lonely Hut' };
const WAY_OUT = { [DOOR_IN]: true };

const HULDA = { a: 0xff000101, pid: 101, name: 'Hulda', race: 'NordRace', female: true };
const BOB = { a: 0xff000202, pid: 202, name: 'Bob', race: 'ImperialRace', female: false };
const CAROL = { a: 0xff000303, pid: 303, name: 'Carol', race: 'BretonRace', female: true };
const EVE = { a: 0xff000404, pid: 404, name: 'Eve', race: 'NordRace', female: true };
const DAN = { a: 0xff000505, pid: 505, name: 'Dan', race: 'OrcRaceVampire', female: false };
const FIN = { a: 0xff000606, pid: 606, name: 'Fin', race: 'KhajiitRace', female: false };
const GUS = { a: 0xff000707, pid: 707, name: 'Gus', race: 'DremoraRace', female: false };
const PEOPLE = [HULDA, BOB, CAROL, EVE, DAN, FIN, GUS];

const refs = {};
function resetWorld() {
  for (const k in refs) { delete refs[k]; }
  refs[idOf(DOOR)] = { baseDesc: 'door:Test.esp', worldOrCellDesc: STREET, pos: [0, 0, 0] };
  refs[idOf(DOOR_IN)] = { baseDesc: 'door:Test.esp', worldOrCellDesc: HOUSE, pos: [0, 0, 0] };
  refs[idOf(SHOP_DOOR)] = { baseDesc: 'door:Test.esp', worldOrCellDesc: STREET, pos: [300, 0, 0] };
  refs[idOf(NOHOLD_DOOR)] = { baseDesc: 'door:Test.esp', worldOrCellDesc: STREET, pos: [600, 0, 0] };
  PEOPLE.forEach(function (p) {
    refs[p.a] = { profileId: p.pid, appearance: { name: p.name, isFemale: p.female, raceId: p.pid },
                  worldOrCellDesc: STREET, pos: [50, 0, 0], inventory: { entries: [] } };
  });
}
resetWorld();
let online = PEOPLE.map(function (p) { return p.a; });

function newDir(tag, rulesText) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'ts-2680-' + tag + '-'));
  dirs.push(d);
  fs.writeFileSync(path.join(d, 'server-settings.json'), JSON.stringify({ dataDir: 'data', privDir: 'private' }));
  fs.mkdirSync(path.join(d, 'private'));
  fs.mkdirSync(path.join(d, 'game', 'data'), { recursive: true });
  if (rulesText !== null) {
    fs.writeFileSync(path.join(d, 'game', 'data', 'property-word.json'),
                     rulesText === undefined ? fs.readFileSync(RULES_FILE, 'utf8') : rulesText);
  }
  return d;
}
let dir = newDir('main');
function inDir(f) {
  const was = process.cwd();
  process.chdir(dir);
  try { return f(); } finally { process.chdir(was); }
}

let logged = [];
let told = [];
let timers = [];
let lastMp = null;
function boot() {
  logged = [];
  timers = [];
  const mp = lastMp = standInEngine({
    writeFileWhole: writeWhole,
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
    getDescFromId: function (id) {
      const d = descFromId(id);
      if (!d) { throw new Error('no form ' + id); }
      return d;
    },
    getNeighborsByPosition: function (cell) {
      return online.filter(function (a) { return refs[a] && refs[a].worldOrCellDesc === cell; });
    },
    lookupEspmRecordById: function (id) { return id === idOf(MASTER_DESC) ? { record: { type: 'MISC' } } : null; }
  });
  function takeItem() { return false; }
  function addItem(actorId, desc, n) { refs[actorId].inventory.entries.push({ baseId: idOf(desc), count: n }); }
  const box = {
    console: { log: function () { logged.push([].slice.call(arguments).join(' ')); } },
    require: require, mp: mp, Date: FakeDate,
    __dirname: path.join(dir, 'game'),
    BUILDING_BY_DOOR: BUILDING_BY_DOOR, BUILDING_CODE: {}, BUILDING_NAME: BUILDING_NAME, WAY_OUT: WAY_OUT,
    BENCH_BY_BASE: {},
    idOf: idOf, takeItem: takeItem, addItem: addItem,
    unfitToMake: function () { return ''; },
    notify: function (a, line) { told.push({ a: a, line: line, how: 'notify' }); },
    say: function (a, line) { told.push({ a: a, line: line, how: 'say' }); },
    guard: function (n, f) { return f; },
    setInterval: function (f, ms) { timers.push({ f: f, ms: ms }); return timers.length; },
    clearInterval: function () { },
    log: function () { },
    // The character's race editor id, the way the recipes read it.
    raceOf: function (actorId) {
      for (const p of PEOPLE) { if (p.a === actorId) { return p.race.toLowerCase(); } }
      return '';
    },
    __thornswoodDungeonClaims: require('../../tests/no-claim-rules'),
    __thornswoodCharacter: {
      stateOf: function () { return { v: 1, prof: 'farmer' }; },
      writeState: function () { }
    },
    __thornswoodFarming: { groundOf: function () { return null; } },
    __thornswoodOffices: function () { return { jarl: [], court: [], steward: [], guard: [] }; }
  };
  box.globalThis = box;
  inDir(function () { vm.runInNewContext(propBlock, box, { filename: 'gamemode.js property' }); });
  return box;
}

function to(pid, line) { told.push({ a: pid, line: line }); }
let box = boot();
let W = box.__thornswoodProperty;
yes('P1 the property block boots and publishes the word', !!W && typeof W.picked === 'function' &&
    typeof W.wordTick === 'function' && typeof W.wordBook === 'function');
if (!W || typeof W.picked !== 'function') { done(); } else {
yes('P2 the word is ticked on a timer of everySeconds', timers.some(function (t) { return t.ms === 30000; }));

function open(p, door) { inDir(function () { W.touched(p.a, door); }); }
function word(p, w, args) {
  inDir(function () { W.command(w, [w].concat(args || []), p.a, p.pid, to, w + ' ' + (args || []).join(' ')); });
}
function inv(p) { return refs[p.a].inventory.entries; }
function give(p, desc, name, n) { const e = { baseId: idOf(desc), count: n || 1 }; if (name) { e.name = name; } inv(p).push(e); }
function held(b) { return inDir(function () { return W.holderOf(b); }); }
// The engine opened a lock: (the reference, who, 'key', 'lockpick' or 'spell'), as onLockOpened hands it.
function pick(p, door, how) {
  return inDir(function () { return W.picked(idOf(door === undefined ? DOOR : door), p.a, how || 'lockpick'); });
}
function lockedNow(door) { return !!(refs[idOf(door)] && refs[idOf(door)].isLocked === true); }
function tick() { inDir(function () { W.wordTick(); }); }
function book() { return W.wordBook().list; }
function toldTo(p) { return told.filter(function (t) { return t.a === p.a; }); }
function at(p, cell, pos) { refs[p.a].worldOrCellDesc = cell; refs[p.a].pos = pos; }
function register() { return JSON.parse(fs.readFileSync(path.join(dir, 'private', 'property.json'), 'utf8')); }

// Hulda claims Honeyside and locks it. Bob claims the shop and leaves it open.
open(HULDA, DOOR); word(HULDA, '/claim', [hex(DOOR)]);
open(HULDA, DOOR); word(HULDA, '/lock', [hex(DOOR)]);
open(BOB, SHOP_DOOR); word(BOB, '/claim', [hex(SHOP_DOOR)]);
yes('P3 Hulda holds Honeyside, locked on the server, and Bob his shop, open',
    held(HOUSE) && held(HOUSE).by === HULDA.pid && lockedNow(DOOR) &&
    held(SHOP) && held(SHOP).by === BOB.pid && !lockedNow(SHOP_DOOR));
yes('P4 the engine\'s onLockOpened is the property block\'s', typeof lastMp.onLockOpened === 'function');
give(EVE, LOCKPICK, null, 3);
give(DAN, LOCKPICK, null, 1);
give(FIN, LOCKPICK, null, 1);
give(GUS, LOCKPICK, null, 1);
give(CAROL, LOCKPICK, null, 1);
give(CAROL, KEY_DESC, W.keyLabel(HOUSE));
give(HULDA, LOCKPICK, null, 1);

// ============================================================ K. a pick
told = [];
const PICKED_AT = clock.t;
inDir(function () { lastMp.onLockOpened(idOf(DOOR), EVE.a, 'lockpick'); });
let r = book().length === 1 ? 'new' : 'nothing';
yes('K1 Eve, with no key, picks it, and the engine says so: "' + r + '"', r === 'new');
let w = book()[0];
yes('K2 one word, for Hulda, about Honeyside, due 20 minutes later',
    book().length === 1 && w.kind === 'pick' && w.holder === HULDA.pid && w.building === HOUSE &&
    w.due === PICKED_AT + 20 * MIN && w.count === 1 && w.sent === 0);
yes('K3 what a neighbour saw is written, a Nord woman, and who did it is kept for the log only',
    JSON.stringify(w.looks) === JSON.stringify(['a Nord woman']) && JSON.stringify(w.by) === JSON.stringify([EVE.pid]));
yes('K4 the log names her, for staff and the court',
    logged.some(function (l) { return /\[property\] word: Eve \(profile 404\) picked the lock of Honeyside held by Hulda/.test(l); }));
yes('K5 nobody is told anything at the moment it happens', told.length === 0);
yes('K6 the word is written in the register at once', register().word && register().word.list.length === 1);
yes('K7 and nothing about the claim changed', held(HOUSE).by === HULDA.pid);

clock.t += 10 * MIN;
tick();
yes('K8 ten minutes on, the runner has not arrived', toldTo(HULDA).length === 0);
clock.t += 11 * MIN;
tick();
const huldaHeard = toldTo(HULDA);
const line = huldaHeard.length ? huldaHeard[0].line : '';
yes('K9 21 minutes on, Hulda is handed the word, on the screen and in chat: "' + line + '"',
    huldaHeard.length === 2 && huldaHeard.some(function (t) { return t.how === 'notify'; }) &&
    huldaHeard.some(function (t) { return t.how === 'say'; }));
yes('K10 from the steward\'s office of ' + TOWN + ', about Honeyside, roughly when',
    line.indexOf('A runner from the steward\'s office of ' + TOWN + ' finds you with word') === 0 &&
    /working the lock on the door of Honeyside within the hour\./.test(line));
yes('K11 with what she looked like, and the court for a grievance',
    /Whoever it was looked like a Nord woman\./.test(line) && /The office takes no side\. A grievance is for the court\./.test(line));
yes('K12 and never her name or her number', line.indexOf('Eve') === -1 && line.indexOf('404') === -1);
told = [];
tick();
yes('K13 the word is handed over once', toldTo(HULDA).length === 0 && book()[0].sent > 0);

// A holder who is away.
told = [];
clock.t += 7 * HOUR;
online = online.filter(function (a) { return a !== HULDA.a; });
r = pick(EVE);
yes('K14 a pick after the same picker\'s window counts again: "' + r + '"', r === 'new');
clock.t += 30 * MIN;
tick();
yes('K15 Hulda is away, so the word waits', toldTo(HULDA).length === 0 && book().filter(function (x) { return !x.sent; }).length === 1);
clock.t += 3 * HOUR;
online.push(HULDA.a);
tick();
const later = toldTo(HULDA).length ? toldTo(HULDA)[0].line : '';
yes('K16 and reaches her when she is back, saying how long ago: "' + later + '"',
    toldTo(HULDA).length === 2 && /about 4 hours ago\./.test(later));

// ======================================================= X. not counted
told = [];
const before = JSON.stringify(book());
function refused(what, got, pattern) {
  yes(what + ': "' + got + '"', pattern.test(got) && JSON.stringify(book()) === before);
}
clock.t += 7 * HOUR;
refused('X1 a lock opened with a key is no pick', pick(CAROL, DOOR, 'key'), /not a pick/);
refused('X2 nor a lock that is not a door of a building', pick(EVE, '7777:Skyrim.esm'), /not a door of a building/);
refused('X15 a lock a spell opened is a pick like a lockpick\'s, and goes on to be asked like one',
        pick(EVE, '7777:Skyrim.esm', 'spell'), /not a door of a building/);
refused('X3 nor the inside door, a way out', pick(EVE, DOOR_IN), /way out/);
refused('X5 nor a building nobody holds', pick(EVE, NOHOLD_DOOR), /held by nobody/);
refused('X6 nor somebody carrying its key', pick(CAROL), /may turn/);
refused('X7 nor its holder', pick(HULDA), /may turn/);
yes('X11 and the log says why for each, naming who picked it',
    logged.filter(function (l) { return /word: a pick by .* did not count:/.test(l); }).length >= 4);
yes('X12 a cell door is refused before anything else is asked',
    /if \(jailHoldOf\(desc\)\) \{ return no\('that is a cell door'\); \}/.test(propBlock));
yes('X13 the block asks no lockpick and no distance of its own: the engine opened it for somebody at it with one',
    !/holdsLockpick|atPickedDoor|needLockpick/.test(propBlock));

r = pick(DAN);
yes('X14 Dan picks it too: "' + r + '"', r === 'new');

// ============================================================ L. limits
told = [];
r = pick(DAN);
yes('L1 the same person at the same building inside 6 hours counts once: "' + r + '"', r === 'same');
at(FIN, STREET, [30, 20, 0]);
r = pick(FIN);
w = book().filter(function (x) { return !x.sent; })[0];
yes('L2 a second person before the word has gone out is added to it: "' + r + '"',
    r === 'bundled' && w.count === 2 && w.by.join(',') === DAN.pid + ',' + FIN.pid &&
    w.looks.join(' / ') === 'an Orc man / a Khajiit man' && book().filter(function (x) { return !x.sent; }).length === 1);
at(GUS, STREET, [30, -20, 0]);
r = pick(GUS);
w = book().filter(function (x) { return !x.sent; })[0];
yes('L3 a race that is not one of the ten playable is no description at all: "' + r + '"',
    r === 'bundled' && w.count === 3 && w.looks.length === 2);
clock.t += 25 * MIN;
told = [];
tick();
const many = toldTo(HULDA).length ? toldTo(HULDA)[0].line : '';
yes('L4 the word says more than once, and who was seen: "' + many + '"',
    /more than once, the last time within the hour\./.test(many) &&
    /Those seen looked like an Orc man and a Khajiit man\./.test(many) &&
    many.indexOf('Dan') === -1 && many.indexOf('Fin') === -1 && many.indexOf('Gus') === -1);

// The day's cap and the queue, with bundling off so each pick is a word.
const rules = W.wordRules();
rules.bundle = false;
rules.pick.samePickerMinutes = 0;
let today = book().filter(function (x) { return x.kind === 'pick' && clock.t - x.at < DAY; }).length;
const results = [];
while (today < rules.perHolderPerDay) { results.push(pick(EVE)); today++; }
r = pick(EVE);
yes('L5 picks are held to ' + rules.perHolderPerDay + ' words a day for a holder: "' + r + '"',
    results.every(function (x) { return x === 'new'; }) && r === 'day');
const pendingNow = book().filter(function (x) { return !x.sent && x.holder === HULDA.pid; }).length;
rules.perHolderPerDay = 0;
rules.maxPending = pendingNow;
r = pick(EVE);
yes('L6 a perHolderPerDay of 0 is no limit, and maxPending still holds: "' + r + '"', r === 'full');
rules.maxPending = 20;
rules.pick.on = false;
r = pick(EVE);
yes('L7 with picks off, a pick is no word: "' + r + '"', r === 'off');
rules.pick.on = true;
rules.bundle = true;
rules.perHolderPerDay = 6;
rules.pick.samePickerMinutes = 360;
clock.t += 25 * MIN;
tick();

// ============================================================ D. a deed
told = [];
online = online.filter(function (a) { return a !== HULDA.a; });
inv(EVE).push({ baseId: idOf(DEED_DESC), count: 1, name: W.deedLabel(HOUSE, W.claims()[HOUSE].deed) });
const sentBefore = book().length;
const PRESENTED = clock.t;
open(EVE, DOOR);
yes('D1 Eve presents the stolen deed at the door, and Honeyside is hers, exactly as before',
    held(HOUSE).by === EVE.pid && toldTo(EVE).some(function (t) { return /You present the deed at Honeyside/.test(t.line); }));
const dw = book().filter(function (x) { return x.kind === 'deed'; })[0];
yes('D2 a word for Hulda, the old holder, due 10 minutes later',
    book().length === sentBefore + 1 && !!dw && dw.holder === HULDA.pid && dw.building === HOUSE &&
    dw.due === PRESENTED + 10 * MIN && JSON.stringify(dw.by) === JSON.stringify([EVE.pid]));
yes('D3 and the log keeps who presented it, for whom',
    logged.some(function (l) { return /word: the deed to Honeyside presented by Eve \(profile 404\), for Hulda \(profile 101\): word goes to the holder/.test(l); }));
yes('D4 Hulda is not told at the moment', toldTo(HULDA).length === 0);
clock.t += 11 * MIN;
tick();
yes('D5 she is away, so it waits', toldTo(HULDA).length === 0 && !dw.sent);
online.push(HULDA.a);
clock.t += 2 * HOUR;
tick();
const deedLine = toldTo(HULDA).length ? toldTo(HULDA)[0].line : '';
yes('D6 and reaches her when she is back: "' + deedLine + '"',
    /the deed to Honeyside was presented at its door about 2 hours ago, and the register named somebody else as its holder\./.test(deedLine) &&
    /Whoever it was looked like a Nord woman\./.test(deedLine) && deedLine.indexOf('Eve') === -1);
yes('D7 the word decided nothing: Eve still holds it', held(HOUSE).by === EVE.pid);
// The deed is never capped by the day's limit.
rules.perHolderPerDay = 1;
inv(HULDA).push({ baseId: idOf(DEED_DESC), count: 1, name: W.deedLabel(HOUSE, W.claims()[HOUSE].deed) });
open(HULDA, DOOR);
const toEve = book().filter(function (x) { return x.kind === 'deed' && x.holder === EVE.pid; });
yes('D8 a deed is never held back by the day\'s cap: Hulda takes it back and Eve is sent word',
    held(HOUSE).by === HULDA.pid && toEve.length === 1);
rules.perHolderPerDay = 6;
// The holder presenting their own deed is no word.
const n0 = book().length;
open(HULDA, DOOR);
yes('D9 the holder carrying her own deed through her door sends nobody word', book().length === n0);
// A building no hold covers: word from a neighbour.
const hut = W.wordText({ kind: 'pick', building: NOHOLD, holder: 1, by: [], at: clock.t - 2 * DAY,
                         last: clock.t - 2 * DAY, count: 1, due: 1, looks: [], sent: 0 }, clock.t);
yes('D10 a building no hold covers sends word by a neighbour: "' + hut + '"',
    hut.indexOf('A neighbour finds you with word: ') === 0 && /2 days ago\./.test(hut) &&
    /Nobody here takes a side\. A grievance is for the court\./.test(hut));
yes('D11 the rough times read the way people say them',
    W.wordWhen(5 * MIN) === 'only a few minutes ago' && W.wordWhen(40 * MIN) === 'within the hour' &&
    W.wordWhen(70 * MIN) === 'about an hour ago' && W.wordWhen(5 * HOUR) === 'about 5 hours ago' &&
    W.wordWhen(30 * HOUR) === 'yesterday' && W.wordWhen(4 * DAY) === '4 days ago');

// ========================================================= S. the register
// One word waiting for somebody away, and rows that are not words.
online = online.filter(function (a) { return a !== EVE.a; });
clock.t += 1 * HOUR;
const waiting = JSON.parse(JSON.stringify(book().filter(function (x) { return !x.sent; })));
yes('S0 a word is waiting for Eve, who is away', waiting.length === 1 && waiting[0].holder === EVE.pid);
const reg = register();
yes('S1 the register on disk carries the word beside the claims', JSON.stringify(reg.word.list) === JSON.stringify(book()));
reg.word.list.push({ kind: 'shout', building: HOUSE, holder: 1, at: 1, due: 1 });
reg.word.list.push({ kind: 'pick', building: '__proto__', holder: 1, at: 1, due: 1 });
reg.word.list.push({ kind: 'pick', building: HOUSE, holder: 0, at: 1, due: 1 });
reg.word.list.push('not a word');
fs.writeFileSync(path.join(dir, 'private', 'property.json'), JSON.stringify(reg, null, 1));
box = boot();
W = box.__thornswoodProperty;
yes('S2 after a restart the waiting word is exactly as it was',
    JSON.stringify(W.wordBook().list.filter(function (x) { return !x.sent; })) === JSON.stringify(waiting));
yes('S3 the rows that are not words are dropped, and said so',
    W.wordBook().list.length === reg.word.list.length - 4 &&
    logged.some(function (l) { return /word: dropped 4 row\(s\) of the holders' word that were not words/.test(l); }));
yes('S4 and the claims came back with it, and the lock is still the server\'s', held(HOUSE).by === HULDA.pid && lockedNow(DOOR));
// Words that have gone out are pruned once the limits stop counting them.
clock.t += 7 * HOUR;
tick();
yes('S5 words that went out more than a day and 6 hours ago are pruned',
    W.wordBook().list.every(function (x) { return !x.sent || clock.t - x.sent < DAY; }));
clock.t += 15 * DAY;
tick();
yes('S6 a word that could not reach its holder in 14 days is dropped, and said so',
    W.wordBook().list.length === 0 &&
    logged.some(function (l) { return /word: the deed word about Honeyside for profile 404 did not reach them in 14 days and is dropped/.test(l); }));
yes('S7 and the register is written without them', register().word.list.length === 0);

// ======================================================= U. the staff data
const file = JSON.parse(fs.readFileSync(RULES_FILE, 'utf8'));
const R0 = W.wordRules();
yes('U1 the rules are the real game/data/property-word.json',
    R0.pick.delayMinutes === file.pick.delayMinutes && R0.deed.delayMinutes === file.deed.delayMinutes &&
    R0.perHolderPerDay === file.perHolderPerDay && R0.maxPending === file.maxPending &&
    R0.keepDays === file.keepDays && R0.everySeconds === file.everySeconds &&
    R0.pick.samePickerMinutes === file.pick.samePickerMinutes && !('reach' in R0) && !('needLockpick' in R0));
yes('U2 and the file says the same as the defaults the block falls back on',
    JSON.stringify(W.WORD_DEFAULTS.pick) === JSON.stringify(file.pick) &&
    JSON.stringify(W.WORD_DEFAULTS.deed) === JSON.stringify(file.deed) &&
    ['bundle', 'perHolderPerDay', 'maxPending', 'keepDays', 'everySeconds']
      .every(function (k) { return W.WORD_DEFAULTS[k] === file[k]; }));
dir = newDir('bad', JSON.stringify({ pick: { delayMinutes: -1, on: 'yes' }, deed: 5, everySeconds: 'often', keepDays: 3 }));
box = boot();
W = box.__thornswoodProperty;
const RB = W.wordRules();
yes('U3 wrong keys keep the defaults and the right ones are used',
    RB.pick.delayMinutes === 20 && RB.pick.on === true && RB.deed.delayMinutes === 10 && RB.everySeconds === 30 && RB.keepDays === 3);
yes('U4 and the log says which were wrong',
    logged.some(function (l) { return /word: property-word\.json has pick\.on, pick\.delayMinutes, deed, everySeconds wrong/.test(l); }));
dir = newDir('none', null);
box = boot();
W = box.__thornswoodProperty;
yes('U5 with no file, the defaults, and the log says so',
    JSON.stringify(W.wordRules()) === JSON.stringify(W.WORD_DEFAULTS) &&
    logged.some(function (l) { return /word: game\/data\/property-word\.json would not read, so the limits are the defaults/.test(l); }));

// ============================================ the engine, not the client
yes('W1 the property block takes the engine\'s onLockOpened and hands it to picked',
    /mp\.onLockOpened = guard\('onLockOpened', function \(refrId, actorId, how\) \{\n\s+picked\(refrId, actorId, how\);/.test(propBlock));
yes('W2 /tspicked is no word the server takes, and no moment held for later', gm.indexOf('/tspicked') === -1);
yes('W3 commands.md lists no /tspicked',
    fs.readFileSync(path.join(REPO_DIR, 'docs', 'systems', 'commands.md'), 'utf8').indexOf('/tspicked') === -1);
yes('C1 the front plugin reports no pick and keeps no list of shut doors',
    front.indexOf('/tspicked') === -1 && front.indexOf('__thornswoodPropertyShut') === -1);

done();
}}}
