'use strict';
/*
  test-502-jail-cells.js

  #502. Patrick, 11 October: "jail cells should be usable by guards and guards
  should have jail cell access ... only wiithin their own hold", and "guards
  will be players no NPC guards".

  The real property block runs over a pretend engine with the real door,
  building and jail tables out of the gamemode, a guard of Whiterun and a
  guard of Riften (each by their Discord role since #2551, which the door
  hands the block as __thornswoodOffices), and a law register written before
  #2551, still carrying guards and a Jarl's seat. It checks:
    - the jail table: ten holds, every jail door a door of its jail building
      and a way out of it, and game/data/jails.json saying the same;
    - the register is read, a row that is not a cell dropped, and the old
      guards and seat neither read nor written back;
    - at a cell door the lock key offers the cell to a guard of that hold and
      to nobody else, and only a guard of that hold turns it;
    - a cell's lock is the one the server keeps for everybody (#9062): a
      guard turns the engine's isLocked, it is locked for the guards too
      until one unlocks it, a guard turns it from outside the cell by
      looking at it, a pick opens it for everybody, and it has no latch;
    - a claim on the jail building never turns a cell;
    - the people at the door hear it, and the server log records who did it;
    - onActivate refuses nothing itself: the engine does;
    - all of it survives a restart;
    - a cell with a loose grate is one cell (#10363): its gate and its grate
      turn together from either of them and from the Office, and the Office
      lists it once;
    - a cell a guard locks is an Apprentice lock (#10364), set before it is
      locked.
*/
const REPO_DIR = require('path').join(__dirname, '..', '..');
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');
const standInEngine = require('../../tests/stand-in-engine');
const writeWhole = require('../../tests/fixtures/write-whole');
const CR = String.fromCharCode(13);
const read = function (p) { return fs.readFileSync(p, 'utf8').split(CR).join(''); };
const gm = require('../../tests/gamemode-tables.js').joined(read(process.env.GM || path.join(REPO_DIR, 'game', 'gamemode.js')));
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
function table(kind, name) {
  const head = '\n' + kind + ' ' + name + ' = ';
  const a = gm.indexOf(head);
  if (a < 0) { return null; }
  const b = gm.indexOf(';\n', a + head.length);
  try { return JSON.parse(gm.slice(a + head.length, b)); } catch (e) { return null; }
}

const propBlock = slice(gm, '// ==== thornswood property ====', '// ==== end thornswood property ====');
yes('the property block is in the gamemode', !!propBlock);
if (!propBlock) { done(); } else {

// ------------------------------------------------------------ the tables
const BUILDING_BY_DOOR = table('const', 'BUILDING_BY_DOOR');
const BUILDING_NAME = table('const', 'BUILDING_NAME');
const BUILDING_CODE = table('const', 'BUILDING_CODE');
const WAY_OUT = table('const', 'WAY_OUT');
const JAIL_DOOR = table('  var', 'JAIL_DOOR');
const JAIL_NAME = table('  var', 'JAIL_NAME');
yes('the door, building and jail tables are in the gamemode',
    !!BUILDING_BY_DOOR && !!BUILDING_NAME && !!WAY_OUT && !!JAIL_DOOR && !!JAIL_NAME);
if (!JAIL_DOOR || !BUILDING_BY_DOOR) { done(); } else {
const HOLDS10 = ['whiterun', 'solitude', 'riften', 'markarth', 'windhelm',
                 'falkreath', 'morthal', 'dawnstar', 'winterhold', 'ravenrock'];
yes('T1 every one of the ten holds has a jail, by name', HOLDS10.every(function (h) { return !!JAIL_NAME[h]; }) &&
    Object.keys(JAIL_NAME).length === 10);
yes('T2 and at least one door in it', HOLDS10.every(function (h) {
  return Object.keys(JAIL_DOOR).some(function (d) { return JAIL_DOOR[d] === h; });
}));
const notBuilding = Object.keys(JAIL_DOOR).filter(function (d) { return !BUILDING_BY_DOOR[d] || !WAY_OUT[d]; });
yes('T3 every jail door is a door of its jail building and a way out of it, which is why a claim never locked one' +
    (notBuilding.length ? ' (not: ' + notBuilding.join(', ') + ')' : ''), notBuilding.length === 0);
const oneBuilding = HOLDS10.every(function (h) {
  const bs = {};
  Object.keys(JAIL_DOOR).forEach(function (d) { if (JAIL_DOOR[d] === h) { bs[BUILDING_BY_DOOR[d]] = true; } });
  return Object.keys(bs).length === 1 && BUILDING_NAME[Object.keys(bs)[0]] === JAIL_NAME[h];
});
yes('T4 each hold\'s doors stand in one building, the jail of that name', oneBuilding);
yes('T5 the gamemode reads no list of the cells the game ships locked: the server reads those locks from the plugins (#9062)',
    table('  var', 'JAIL_SHUT') === null && !/JAIL_SHUT\[/.test(propBlock));
let jails = null;
try { jails = JSON.parse(fs.readFileSync(path.join(REPO_DIR, 'game', 'data', 'jails.json'), 'utf8')); } catch (e) { jails = null; }
const fromJson = {};
if (jails && jails.jails) {
  Object.keys(jails.jails).forEach(function (h) {
    Object.keys(jails.jails[h].doors || {}).forEach(function (d) { fromJson[d] = h; });
  });
}
yes('T6 game/data/jails.json is the script\'s, and names the same doors and holds',
    !!jails && jails.builtBy === 'scripts/dev/Build-JailTable.py' &&
    JSON.stringify(Object.keys(fromJson).sort()) === JSON.stringify(Object.keys(JAIL_DOOR).sort()) &&
    Object.keys(fromJson).every(function (d) { return fromJson[d] === JAIL_DOOR[d]; }));
yes('T7 scripts/dev/Build-JailTable.py is in the repo',
    fs.existsSync(path.join(REPO_DIR, 'scripts', 'dev', 'Build-JailTable.py')));

// Actual cell identities are independent of authored default locks. The broad
// unlock policy removes those defaults; active guard locks still work.
const W_CELLS = Object.keys(JAIL_DOOR).filter(function (d) { return JAIL_DOOR[d] === 'whiterun'; });
const R_CELL = Object.keys(JAIL_DOOR).filter(function (d) { return JAIL_DOOR[d] === 'riften'; })[0];
const CELL = W_CELLS[0], CELL2 = W_CELLS[1];
// As the content plugins place them, with the authored locks taken off
// (test-502-jail-rules.js T5).
const initialLocked = false, initialLocked2 = false;
yes('the test has two actual cells in Whiterun\'s jail and one in Riften\'s', !!CELL && !!CELL2 && !!R_CELL);
const JAIL = BUILDING_BY_DOOR[CELL];

// ============================================================== the server
const clock = { t: Date.UTC(2026, 9, 12, 7, 0, 0) };
class FakeDate extends Date { static now() { return clock.t; } }

const DUNGEON = JAIL;   // standing in the jail
function idOf(desc) {
  const m = /^([0-9a-f]+):(Skyrim\.esm|Dragonborn\.esm)$/i.exec(String(desc || ''));
  if (!m) { return 0; }
  return parseInt(m[1], 16) + (m[2].toLowerCase() === 'dragonborn.esm' ? 0x04000000 : 0);
}
function hex(desc) { return (idOf(desc) >>> 0).toString(16); }
function descOf(id) {
  if (id >= 0x04000000 && id < 0x05000000) { return (id - 0x04000000).toString(16) + ':Dragonborn.esm'; }
  return id.toString(16) + ':Skyrim.esm';
}

const GUARD_W = { a: 0xff000101, pid: 101, name: 'Hrongar' };   // a guard of Whiterun
const GUARD_R = { a: 0xff000202, pid: 202, name: 'Maul' };      // a guard of Riften
const PRISONER = { a: 0xff000303, pid: 303, name: 'Lucan' };
const FAR = { a: 0xff000404, pid: 404, name: 'Ysolda' };         // across the city
const PEOPLE = [GUARD_W, GUARD_R, PRISONER, FAR];

// The cell doors, as the server keeps them: the engine's isLocked, kept over a restart.
const doors = {};
[CELL, CELL2, R_CELL].forEach(function (d) {
  doors[idOf(d)] = { worldOrCellDesc: DUNGEON, pos: [120, 100, 0], isLocked: false };
});
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ts-502-cells-'));
fs.writeFileSync(path.join(dir, 'server-settings.json'), JSON.stringify({ dataDir: 'data', privDir: 'private' }));
fs.mkdirSync(path.join(dir, 'private'));
// Somebody holds the jail building and has locked it: a claim's lock never
// reaches a cell.
fs.writeFileSync(path.join(dir, 'private', 'property.json'), JSON.stringify({ claims: {
  [JAIL]: { by: 909, name: 'Somebody', at: clock.t, touched: clock.t, locked: true }
} }));
const bogusCell = '999999:Skyrim.esm';
// Written before #2551: guards and a Jarl's seat, which the roles replace.
fs.writeFileSync(path.join(dir, 'private', 'law.json'), JSON.stringify({
  guards: { '101': 'whiterun', '202': 'riften', '303': 'whiterun', 'x': 'whiterun' },
  jarls: { whiterun: { pid: 404, actor: 0xff000404, name: 'Ysolda', at: 1 } },
  cells: { [bogusCell]: true },
  // Which character holds each office (#2551): the two guards.
  held: { 'guard:whiterun': { 'p:101': { pid: 101, name: 'Hrongar' } }, 'guard:riften': { 'p:202': { pid: 202, name: 'Maul' } } }
}));
function inDir(f) {
  const was = process.cwd();
  process.chdir(dir);
  try { return f(); } finally { process.chdir(was); }
}

function boot() {
  const refs = {};
  PEOPLE.forEach(function (p) {
    refs[p.a] = { profileId: p.pid, appearance: { name: p.name }, worldOrCellDesc: DUNGEON,
                  pos: p === FAR ? [90000, 0, 0] : [100, 100, 0], inventory: { entries: [] } };
  });
  const online = PEOPLE.map(function (p) { return p.a; });
  const logged = [];
  const mp = standInEngine({
    writeFileWhole: writeWhole,
    makeProperty: function () { },
    get: function (id, key) {
      if (id === 0 && key === 'onlinePlayers') { return online.slice(); }
      if (doors[id]) { return doors[id][key]; }
      if (!refs[id]) { throw new Error('no reference ' + id); }
      const v = refs[id][key];
      return (v && typeof v === 'object') ? JSON.parse(JSON.stringify(v)) : v;
    },
    set: function (id, key, v) {
      if (doors[id]) {
        if (typeof v !== 'boolean') { throw new Error('newValue must be boolean'); }
        doors[id][key] = v;
        return;
      }
      if (!refs[id]) { refs[id] = {}; }
      refs[id][key] = JSON.parse(JSON.stringify(v));
    },
    callPapyrusFunction: function (kind, cls, name, self, args) {
      if (kind !== 'method' || cls !== 'ObjectReference' || name !== 'SetLockLevel') { throw new Error('not asked for here: ' + name); }
      const d = doors[idOf(self.desc)];
      d.level = args[0];
      d.levelBeforeLock = d.isLocked !== true;
    },
    getDescFromId: function (id) { return descOf(id); },
    lookupEspmRecordById: function () { return null; },
    getNeighborsByPosition: function () { return []; }
  });
  const box = {
    console: { log: function () { logged.push(Array.prototype.join.call(arguments, ' ')); } },
    require: require, mp: mp, Date: FakeDate,
    BUILDING_BY_DOOR: BUILDING_BY_DOOR, BUILDING_NAME: BUILDING_NAME, BUILDING_CODE: BUILDING_CODE, WAY_OUT: WAY_OUT,
    BENCH_BY_BASE: {}, idOf: idOf,
    notify: function () { }, say: function () { },
    guard: function (n, f) { return f; },
    setInterval: function () { return 1; }, clearInterval: function () { },
    log: function () { },
    __thornswoodDungeonClaims: require('../../tests/no-claim-rules'),
    __thornswoodCharacter: { stateOf: function () { return { prof: 'cook' }; }, writeState: function () { } },
    // The Guard of Whiterun and Guard of Riften roles (#2551).
    __thornswoodOffices: function (pid) {
      return { jarl: [], court: [], steward: [],
               guard: pid === GUARD_W.pid ? ['whiterun'] : (pid === GUARD_R.pid ? ['riften'] : []) };
    }
  };
  box.globalThis = box;
  inDir(function () { vm.runInNewContext(require('../../tests/fixtures/form-desc-helpers') + propBlock, box, { filename: 'gamemode.js property' }); });
  return { W: box.__thornswoodProperty, mp: mp, refs: refs, online: online, logged: logged };
}

let S = boot();
let W = S.W;
yes('the property block runs and publishes the guards and cells', !!W && typeof W.isGuard === 'function' &&
    typeof W.lockCell === 'function' && typeof W.jailHoldOf === 'function' && W.mayPassCell === undefined);
if (!W) { done(); } else {

// ------------------------------------------------------------ the register
yes('R1 the two guards are guards by their roles, each of their hold',
    W.guardHoldsOf(101).join() === 'whiterun' && W.guardHoldsOf(202).join() === 'riften');
yes('R2 a guard the old register names and no role does is nobody (#2551)',
    !W.isGuard(303, 'whiterun') && W.guardHoldsOf(303).length === 0);
yes('R3 and a cell that is not a jail door', W.cellLocked(bogusCell) === false && W.jailHoldOf(bogusCell) === null);
yes('R4 the log says what was read and what was dropped',
    S.logged.some(function (l) { return /law: dropped 1 row\(s\) that were not a cell door or a held office/.test(l); }) &&
    S.logged.some(function (l) { return /law: read 0 cell door\(s\) a guard has turned, and 2 office\(s\) held by a character/.test(l); }));
yes('R5 a guard is a guard of their own hold and no other',
    W.isGuard(101, 'whiterun') && !W.isGuard(101, 'riften') && !W.isGuard(303, 'whiterun') && !W.isGuard(0, 'whiterun'));

// ------------------------------------------------------------ at the door
function open(p, door) { inDir(function () { W.touched(p.a, door); }); }
function lineOf(p) { return S.refs[p.a].thornswoodDoorLine || null; }
function lockedHere(d) { return doors[idOf(d)].isLocked === true; }
function word(p, w, args) {
  const by = {};
  let handled = null;
  inDir(function () {
    handled = W.command(w, [w].concat(args || []), p.a, p.pid, function (pid, m) { (by[pid] = by[pid] || []).push(m); });
  });
  return { handled: handled, mine: (by[p.pid] || []).join(' '), by: by };
}

open(GUARD_W, CELL);
let ln = lineOf(GUARD_W);
yes('D1 a guard of Whiterun at a Dragonsreach cell gets the cell on the lock key: "' + (ln && ln.x) + ' ' + (ln && ln.n) + '"',
    !!ln && ln.x === (initialLocked ? 'unlock' : 'lock') && ln.n === 'the cell' && ln.d.length === 1 && ln.d[0] === CELL);
open(PRISONER, CELL);
ln = lineOf(PRISONER);
yes('D2 anybody else there is at a door of the jail building, not the cell', !!ln && ln.n !== 'the cell' &&
    ln.d.indexOf(CELL) === -1);
open(GUARD_R, CELL);
ln = lineOf(GUARD_R);
yes('D3 so is a guard of another hold', !!ln && ln.n !== 'the cell');

let r = word(GUARD_R, '/unlock', [hex(CELL)]);
yes('D4 a guard of Riften cannot turn a Whiterun cell: "' + r.mine + '"',
    r.handled === true && /That cell is in Dragonsreach Dungeon\. A guard keeps the cells of their own hold\./.test(r.mine) &&
    W.cellLocked(CELL) === initialLocked);
r = word(PRISONER, '/unlock', [hex(CELL)]);
yes('D5 nor can anybody who is not a guard: "' + r.mine + '"', /A cell is a guard's to lock\./.test(r.mine));
r = word(GUARD_W, initialLocked ? '/lock' : '/unlock', [hex(CELL)]);
yes('D6 repeating the authored default state is a no-op: "' + r.mine + '"',
    r.mine.includes(initialLocked ? 'already locked' : 'already unlocked') && W.cellLocked(CELL) === initialLocked);
r = word(GUARD_W, '/unlock', [hex(CELL2)]);
yes('D7 the key turns only the cell door they just opened', /Open the cell door you mean first\./.test(r.mine) &&
    W.cellLocked(CELL2) === initialLocked2);

// --------------------------------------------- the one lock, for everybody
yes('P1 no game is sent a list of its own: nobody is told the cells one by one',
    !S.refs[PRISONER.a].thornswoodLocks && !S.refs[GUARD_W.a].thornswoodLocks);
yes('P2 and a claim on the locked jail building turns no cell', !lockedHere(CELL) && !lockedHere(CELL2));

open(GUARD_W, CELL);
const explicitlyLocked = word(GUARD_W, '/lock', [hex(CELL)]);
yes('P6 the guard locks the cell on the server, for everyone, and the chat says nothing: "' + explicitlyLocked.mine + '"',
    W.cellLocked(CELL) && lockedHere(CELL) &&
    !explicitlyLocked.mine);
yes('P7 and it is no latch: a cell shuts people in', doors[idOf(CELL)].lockLatch === undefined);
yes('P8 /stuck in the jail now stays put for the prisoner, and not for the guard',
    W.lockedJailHere(PRISONER.a, PRISONER.pid) === JAIL_NAME.whiterun && W.lockedJailHere(GUARD_W.a, GUARD_W.pid) === null);
r = word(GUARD_W, '/unlock', [hex(CELL)]);
yes('U1 the guard unlocks the cell: "' + r.mine + '"', !r.mine &&
    W.cellLocked(CELL) === false && !lockedHere(CELL));
yes('U3 the line says Lock now', lineOf(GUARD_W).x === 'lock');
r = word(GUARD_W, '/lock', [hex(CELL)]);
yes('L1 the guard locks it again: "' + r.mine + '"',
    !r.mine && W.cellLocked(CELL) === true && lockedHere(CELL));
yes('L4 and nobody\'s chat says it, the people at the door included', Object.keys(r.by).length === 0);
yes('L5 the server log says which guard of which hold turned which cell', S.logged.some(function (l) {
  return l.indexOf('law: a guard of whiterun (Hrongar, profile 101) locked cell door ' + CELL + ' in Dragonsreach Dungeon') >= 0;
}));
yes('L6 the guard\'s line says Unlock: locked, it is locked for the guards too', lineOf(GUARD_W).x === 'unlock');

// A guard at a locked cell cannot open it to be at it, so a look does (#6980).
clock.t += 10 * 60000;
r = word(GUARD_W, '/doorlook', [hex(CELL)]);
ln = lineOf(GUARD_W);
yes('L7 a guard looking at a locked cell from outside it gets the cell on the lock key',
    !!ln && ln.x === 'unlock' && ln.n === 'the cell' && ln.d[0] === CELL);
r = word(GUARD_W, '/unlock', [hex(CELL)]);
yes('L8 and unlocks it from there', !lockedHere(CELL) && !r.mine);
word(GUARD_W, '/lock', [hex(CELL)]);

// A pick opens it for everybody (the engine's), and /stuck sees that.
doors[idOf(CELL)].isLocked = false;
reportPick(CELL);
yes('L9 a cell picked open frees /stuck and clears its record, even without a grate',
    W.lockedJailHere(PRISONER.a, PRISONER.pid) === null && !W.cellLocked(CELL) && savedOpen(CELL));
open(GUARD_W, CELL);
word(GUARD_W, '/lock', [hex(CELL)]);

// ----------------------------------------------------- the server half
yes('O1 onActivate refuses no cell itself: the engine refuses a locked one, for everybody',
    gm.indexOf('prop.mayPassCell(') === -1 && gm.indexOf('The cell is locked, and only a guard of this hold opens it.') === -1);

// ------------------------------------------------------------ a restart
S = boot();
W = S.W;
yes('S1 after a restart the cell is still locked and the guards are still guards',
    W.cellLocked(CELL) === true && W.cellLocked(CELL2) === initialLocked2 && W.isGuard(101, 'whiterun') && W.isGuard(202, 'riften'));
const saved = JSON.parse(fs.readFileSync(path.join(dir, 'private', 'law.json'), 'utf8'));
yes('S2 the register on disk is the one cell a guard turned and who holds the offices, and the old guards and seat are gone (#2551)',
    saved.cells[CELL] === true && Object.keys(saved.cells).length === 1 && !saved.guards && !saved.jarls &&
    Object.keys(saved).join() === 'cells,held,cellBy,cellIn' && saved.held['guard:whiterun']['p:101'].pid === 101);
S.refs[idOf(CELL)]={worldOrCellDesc:DUNGEON,pos:[100,100,0]};
let officeLock=word(GUARD_W,'/jailoffice',['unlock',hex(CELL)]);
yes('office lock control allows a nearby own-hold guard without opening the door first',officeLock.handled===true&&!W.cellLocked(CELL));
S.refs[GUARD_W.a].pos=[10000,10000,0];
yes('the same menu refuses a far guard',/Too far/.test(word(GUARD_W,'/jailoffice',['lock',hex(CELL)]).mine)&&!W.cellLocked(CELL));
/*
  THE JAIL LEDGER on the Office page: who locked a cell and who is in it. A
  lock has no time on it. The door stands square to the world, so the cell is behind it, away
  from the guard who locks it: here the guard stands south of it and Lucan north.
*/
const doorAt = idOf(CELL);
Object.assign(S.refs[doorAt], { angle: [0, 0, 0] });
doors[doorAt].pos = [100, 100, 0]; doors[doorAt].angle = [0, 0, 0];
doors[idOf(CELL2)].pos = [900, 100, 0]; doors[idOf(CELL2)].angle = [0, 0, 0];
S.refs[GUARD_W.a].pos = [100, 20, 0];
S.refs[PRISONER.a].pos = [120, 300, 0];
S.refs[GUARD_R.a].pos = [100, 10, 0];
const ledger = function () {
  return W.officeView(GUARD_W.a, GUARD_W.pid).jails[0].cells.filter(function (c) { return c.id === hex(CELL); })[0];
};
word(GUARD_W, '/jailoffice', ['lock', hex(CELL)]);
clock.t += 90 * 86400000;
let cell = ledger();
yes('J1 the ledger says who locked it and how far off the guard is, and no time (' + JSON.stringify(cell) + ')',
    cell.locked && cell.by === GUARD_W.name && !Object.keys(cell).some(function (k) { return /At$|time/i.test(k); }) && cell.metres === 1 && cell.canLock);
yes('J2 and who is behind the door, not who stands in front of it', cell.in.join() === PRISONER.name);
S.refs[PRISONER.a].pos = [120, 5000, 0];
yes('J3 somebody who got out is not in it', ledger().in.length === 0);
S.online.splice(S.online.indexOf(PRISONER.a), 1);
yes('J4 somebody who left the world from in there still is', ledger().in.join() === PRISONER.name);
S = boot();
W = S.W;
S.refs[GUARD_W.a].pos = [100, 20, 0];
S.online.splice(S.online.indexOf(PRISONER.a), 1);
yes('J5 and the ledger is the same after a restart, ninety days on (Patrick, 28 Dec: a lock stays until somebody opens it)', W.cellLocked(CELL) && ledger().locked && ledger().by === GUARD_W.name && ledger().in.join() === PRISONER.name);
word(GUARD_W, '/jailoffice', ['unlock', hex(CELL)]);
yes('J6 an open cell names nobody', !ledger().locked && ledger().by === '' && ledger().in.length === 0);
// ------------------------------------------------ the loose grates (#10363)
const GRATES = { 'a577d:Skyrim.esm': 'a7618:Skyrim.esm', '337d2:Dragonborn.esm': '19b09:Dragonborn.esm' };
yes('G1 each grate and its gate are doors of one jail', Object.keys(GRATES).every(function (d) {
  return JAIL_DOOR[d] && JAIL_DOOR[d] === JAIL_DOOR[GRATES[d]];
}));
const GRATE = 'a577d:Skyrim.esm', GATE = GRATES[GRATE];
// Where the plugins place them: the gate faces along X, the grate behind it.
doors[idOf(GATE)] = { worldOrCellDesc: DUNGEON, pos: [412, -512, -120], angle: [0, 0, 90], isLocked: false };
doors[idOf(GRATE)] = { worldOrCellDesc: DUNGEON, pos: [796, -516, -252], angle: [0, 0, 90], isLocked: false };
S.refs[GUARD_W.a].pos = [340, -512, -200];
S.refs[PRISONER.a].pos = [760, -516, -240];
S.online.push(PRISONER.a);
const both = function (on) { return lockedHere(GATE) === on && lockedHere(GRATE) === on; };
const row = function (d) {
  return W.officeView(GUARD_W.a, GUARD_W.pid).jails[0].cells.filter(function (c) { return c.id === hex(d); })[0];
};
open(GUARD_W, GATE);
r = word(GUARD_W, '/lock', [hex(GATE)]);
yes('G2 locking the gate locks the grate with it: "' + r.mine + '"', both(true) && !r.mine);
yes('G3 both are Apprentice locks, set before they were locked (#10364)', [GATE, GRATE].every(function (d) {
  return doors[idOf(d)].level === 25 && doors[idOf(d)].levelBeforeLock;
}));
yes('G4 the Office lists the cell once, by its gate, with who is in it, somebody at the grate too',
    row(GATE).locked && row(GATE).in.join() === PRISONER.name && !row(GRATE));
yes('G5 /stuck stays put in it', W.lockedJailHere(PRISONER.a, PRISONER.pid) === JAIL_NAME.whiterun);
// OpenLock turns the picked lock before it reports success (#11279).
function reportPick(d) {
  inDir(function () { S.mp.onLockOpened(idOf(d), PRISONER.a, 'lockpick'); });
}
function savedOpen(d) {
  const record = JSON.parse(fs.readFileSync(path.join(dir, 'private', 'law.json'), 'utf8'));
  return record.cells[d] === false && !record.cellBy[d] && !record.cellIn[d];
}
doors[idOf(GRATE)].isLocked = false;
reportPick(GRATE);
yes('G6 picking the grate frees both ways out and clears the guard and prisoner', both(false) &&
    savedOpen(GATE) && !row(GATE).locked && row(GATE).in.length === 0 && !row(GATE).by &&
    W.lockedJailHere(PRISONER.a, PRISONER.pid) === null);
yes('the guard still at the gate can lock it again without looking away', lineOf(GUARD_W).x === 'lock');
open(GUARD_W, GRATE);
yes('G7 at the open grate the lock key says Lock', lineOf(GUARD_W).x === 'lock' && lineOf(GUARD_W).n === 'the cell');
word(GUARD_W, '/lock', [hex(GRATE)]);
yes('G8 and locks the whole cell again, kept by its gate', both(true) && row(GATE).locked && row(GATE).in.join() === PRISONER.name);
reportPick(GRATE);
yes('a stale report cannot undo a guard locking the cell again', both(true) && row(GATE).locked);
doors[idOf(GATE)].isLocked = false;
reportPick(GATE);
yes('picking the gate releases the grate and updates the guard there too',
    both(false) && savedOpen(GATE) && lineOf(GUARD_W).x === 'lock');
S = boot();
W = S.W;
S.refs[GUARD_W.a].pos = [340, -512, -200];
S.refs[PRISONER.a].pos = [760, -516, -240];
yes('both exits stay unlocked after a restart', both(false) && !row(GATE).locked && !row(GATE).by);
open(GUARD_W, GRATE);
word(GUARD_W, '/lock', [hex(GRATE)]);
yes('a guard can lock both exits again after the restart', both(true) && row(GATE).locked);
word(GUARD_W, '/unlock', [hex(GRATE)]);
yes('G9 unlocking at the grate unlocks the gate too', both(false) && !row(GATE).locked);
word(GUARD_W, '/jailoffice', ['lock', hex(GATE)]);
yes('G10 the Office locks both', both(true));
word(GUARD_W, '/jailoffice', ['unlock', hex(GATE)]);
yes('G11 and unlocks both', both(false));
const kept = JSON.parse(fs.readFileSync(path.join(dir, 'private', 'law.json'), 'utf8'));
yes('G12 the register names the cell by its gate alone', GATE in kept.cells && !(GRATE in kept.cells));

// ------------------ the cells locked while their door stood open (#10717)
word(GUARD_W, '/jailoffice', ['lock', hex(GATE)]);
doors[idOf(CELL2)].isLocked = false;
const turned = [];
[GATE, GRATE, CELL2].forEach(function (d) {
  let shut = doors[idOf(d)].isLocked;
  doors[idOf(d)].isOpen = true;
  Object.defineProperty(doors[idOf(d)], 'isLocked', {
    get: function () { return shut; }, set: function (on) { turned.push(d + ' ' + on); shut = on; }
  });
});
doors[idOf(GRATE)].isOpen = false;
inDir(function () { W.shutCellsOnce(); });
yes('K1 a cell kept as open and locked is locked again, and no other door is turned (' + turned.join(', ') + ')',
    turned.join() === GATE + ' true');
inDir(function () { W.shutCellsOnce(); });
yes('K2 the step runs once', turned.length === 1 && W.steps().shutCells > 0);
yes('S3 property.json was not touched by any of it', !JSON.parse(fs.readFileSync(path.join(dir, 'private', 'property.json'), 'utf8')).guards);

done();
}}}
