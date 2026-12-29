'use strict';
/*
  test-5969-jail-road.js

  #5969. Falkreath Barracks is the only way into Falkreath Jail, and anybody
  could claim it and lock it, so the hold's guards had no way to their own
  cells. A claim's lock shuts every way into a building; since #5969 the
  hold's guards pass their jail building and the road in to it (JAIL_ROAD,
  out of scripts/dev/Build-JailTable.py) whatever lock a claim put there.

  Since #9062 a lock is one lock on the server, the same for everybody, so
  "pass" means the hold's guards may UNLOCK it with the lock key, and then it
  is open for everyone, the way any unlocking is. A guard never locks it
  again: that stays the holder's, the key's and the deed's (mayLock).

  The real property block runs over a pretend engine with the real door,
  building and jail tables and game/data/doors.json, all out of the content
  build. Every jail building and every building on any jail's road that may
  be held (a sewer is a dungeon, #10371) is held by somebody else and locked on the server, and there is one guard of each
  of the ten holds and one person who is no guard. For each of the ten jails
  it walks the door table from open ground, door by door, through the doors
  the server keeps open and the ones that person may unlock, and checks:
    - the hold's own guard reaches the jail;
    - nobody else does, a guard of another hold and the person who is no
      guard: the locks still bite;
    - the road is what the door table says: every building on it has a door
      straight into the jail or into another road building, and a jail with
      no door of its own to open ground has a road;
  and that the claims and deeds are untouched: the holder still holds each,
  the guard is offered Unlock and never Lock at a road building's door, and
  unlocking it opens it for everybody.
*/
const REPO_DIR = require('path').join(__dirname, '..', '..');
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');
const standInEngine = require('../../tests/stand-in-engine');
const CR = String.fromCharCode(13);
const read = function (p) { return fs.readFileSync(p, 'utf8').split(CR).join(''); };
const T = require('../../tests/gamemode-tables.js');
const gm = T.joined(read(process.env.GM || path.join(REPO_DIR, 'game', 'gamemode.js')));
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

const HOLDS10 = ['whiterun', 'solitude', 'riften', 'markarth', 'windhelm',
                 'falkreath', 'morthal', 'dawnstar', 'winterhold', 'ravenrock'];
const BUILDING_BY_DOOR = T.table('BUILDING_BY_DOOR');
const BUILDING_NAME = T.table('BUILDING_NAME');
const WAY_OUT = T.table('WAY_OUT');
const JAIL_BUILDING = T.table('JAIL_BUILDING');
const JAIL_ROAD = T.table('JAIL_ROAD');
const DOORS = JSON.parse(read(path.join(REPO_DIR, 'game', 'data', 'doors.json')));
const propBlock = slice(gm, '// ==== thornswood property ====', '// ==== end thornswood property ====');
yes('the property block and the door, jail and road tables are there', !!propBlock && !!JAIL_ROAD &&
    Object.keys(JAIL_BUILDING).length === 10 && !!DOORS.doors && !!DOORS.cells);
if (!propBlock) { done(); } else {

const JAIL_OF = {};
Object.keys(JAIL_BUILDING).forEach(function (b) { JAIL_OF[JAIL_BUILDING[b]] = b; });
yes('T1 each of the ten holds has one jail building', HOLDS10.every(function (h) { return !!JAIL_OF[h]; }));

// The door table as steps: a door stands in one cell and leads into the
// building it belongs to. Open ground is any cell that is not an interior.
function interior(c) { return !!(DOORS.cells[c] && DOORS.cells[c].interior); }
const INTO = {};   // building -> [{door, from}]
Object.keys(BUILDING_BY_DOOR).forEach(function (d) {
  const b = BUILDING_BY_DOOR[d];
  const at = DOORS.doors[d] && DOORS.doors[d].cell;
  if (!at || !interior(b) || at === b) { return; }
  (INTO[b] = INTO[b] || []).push({ door: d, from: at });
});
function ownGround(b) { return (INTO[b] || []).some(function (s) { return !interior(s.from); }); }

// The road the table holds, checked against the door table.
const roadOf = {};
Object.keys(JAIL_ROAD).forEach(function (b) {
  (JAIL_ROAD[b] || []).forEach(function (h) { (roadOf[h] = roadOf[h] || []).push(b); });
});
yes('T2 every road building is a building of the door table, on the road to a jail of one of the ten holds',
    Object.keys(JAIL_ROAD).every(function (b) {
      return !!BUILDING_NAME[b] && Array.isArray(JAIL_ROAD[b]) && JAIL_ROAD[b].length > 0 &&
        JAIL_ROAD[b].every(function (h) { return HOLDS10.indexOf(h) !== -1; });
    }));
HOLDS10.forEach(function (h) {
  const jail = JAIL_OF[h];
  const road = roadOf[h] || [];
  const leads = road.every(function (b) {
    return (INTO[jail] || []).some(function (s) { return s.from === b; }) ||
      road.some(function (o) { return (INTO[o] || []).some(function (s) { return s.from === b; }); });
  });
  yes('T3 ' + h + ': ' + BUILDING_NAME[jail] + (ownGround(jail) ? ' has a door of its own to open ground' :
      ' is reached through ' + road.map(function (b) { return BUILDING_NAME[b]; }).join(' and ')) +
      ', and every road building leads into it',
      leads && (ownGround(jail) ? road.length === 0 : road.length > 0));
});
yes('T4 Falkreath Jail is reached through Falkreath Barracks, the case the issue measured',
    (roadOf.falkreath || []).map(function (b) { return BUILDING_NAME[b]; }).join() === 'Falkreath Barracks');

// ============================================================== the server
const clock = { t: Date.UTC(2026, 11, 7, 7, 0, 0) };
class FakeDate extends Date { static now() { return clock.t; } }
// Every plugin its own load order slot, so a door of SkyrimSewers.esp is a
// door the pretend engine knows as well as one of Skyrim.esm.
const SLOTS = [];
function idOf(desc) {
  const m = /^([0-9a-f]+):(.+)$/i.exec(String(desc || ''));
  if (!m) { return 0; }
  let i = SLOTS.indexOf(m[2].toLowerCase());
  if (i === -1) { SLOTS.push(m[2].toLowerCase()); i = SLOTS.length - 1; }
  return (i * 0x01000000 + parseInt(m[1], 16)) >>> 0;
}
function descOf(id) {
  const i = Math.floor(id / 0x01000000);
  return (id % 0x01000000).toString(16) + ':' + (SLOTS[i] || 'skyrim.esm');
}
const HOLDER = 909;
const GUARDS = HOLDS10.map(function (h, i) { return { a: 0xff000100 + i, pid: 100 + i, name: 'Guard of ' + h, hold: h }; });
const NOBODY = { a: 0xff000300, pid: 300, name: 'Lucan', hold: null };
const PEOPLE = GUARDS.concat([NOBODY]);

// Held by somebody else: every jail and every road building. Locked below,
// on the server, once the block runs (#9062: a claim keeps no lock of its own).
const held = {};
// A sewer or a ruin on the road is a dungeon, which nobody holds or locks (#10371).
const DUNGEON_PLACE = T.table('DUNGEON_PLACE');
Object.keys(JAIL_BUILDING).concat(Object.keys(JAIL_ROAD)).filter(function (b) { return !DUNGEON_PLACE[b]; }).forEach(function (b) {
  held[b] = { by: HOLDER, name: 'Somebody', at: clock.t, touched: clock.t };
});
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ts-5969-road-'));
fs.writeFileSync(path.join(dir, 'server-settings.json'), JSON.stringify({ dataDir: 'data', privDir: 'private' }));
fs.mkdirSync(path.join(dir, 'private'));
fs.writeFileSync(path.join(dir, 'private', 'property.json'), JSON.stringify({ claims: held }));
const heldRows = {};
GUARDS.forEach(function (g) {
  heldRows['guard:' + g.hold] = { ['p:' + g.pid]: { pid: g.pid, name: g.name } };
});
fs.writeFileSync(path.join(dir, 'private', 'law.json'), JSON.stringify({ cells: {}, held: heldRows }));
function inDir(f) {
  const was = process.cwd();
  process.chdir(dir);
  try { return f(); } finally { process.chdir(was); }
}

const refs = {};
PEOPLE.forEach(function (p) {
  refs[p.a] = { profileId: p.pid, appearance: { name: p.name }, worldOrCellDesc: '1a270:Skyrim.esm',
                pos: [0, 0, 0], inventory: { entries: [] } };
});
// The engine's own lock, one per door, as the server keeps it (#9062).
const locks = {};
const latches = {};
const online = PEOPLE.map(function (p) { return p.a; });
const logged = [];
const mp = standInEngine({
  makeProperty: function () { },
  get: function (id, key) {
    if (id === 0 && key === 'onlinePlayers') { return online.slice(); }
    if (key === 'isLocked') { return locks[id] === true; }
    if (key === 'lockLatch') { return latches[id] === true; }
    if (key === 'isOpen') { return false; }
    if (!refs[id]) { throw new Error('no reference ' + id); }
    const v = refs[id][key];
    return (v && typeof v === 'object') ? JSON.parse(JSON.stringify(v)) : v;
  },
  set: function (id, key, v) {
    if (key === 'isLocked') { locks[id] = v === true; return; }
    if (key === 'lockLatch') { latches[id] = v === true; return; }
    if (!refs[id]) { refs[id] = {}; }
    refs[id][key] = JSON.parse(JSON.stringify(v));
  },
  getDescFromId: function (id) { return descOf(id); },
  lookupEspmRecordById: function () { return null; },
  getNeighborsByPosition: function () { return []; }
});
const box = {
  console: { log: function () { logged.push(Array.prototype.join.call(arguments, ' ')); } },
  require: require, mp: mp, Date: FakeDate,
  BUILDING_BY_DOOR: BUILDING_BY_DOOR, BUILDING_NAME: BUILDING_NAME, BUILDING_CODE: T.table('BUILDING_CODE'), WAY_OUT: WAY_OUT,
  BENCH_BY_BASE: {}, idOf: idOf,
  notify: function () { }, say: function () { },
  guard: function (n, f) { return f; },
  setInterval: function () { return 1; }, clearInterval: function () { },
  log: function () { },
  __thornswoodDungeonClaims: require('../../tests/no-claim-rules'),
  __thornswoodCharacter: { stateOf: function () { return { prof: 'cook' }; }, writeState: function () { } },
  // Each guard holds their hold's "Guard of <Hold>" role (#2551).
  __thornswoodOffices: function (pid) {
    const g = GUARDS.filter(function (x) { return x.pid === pid; })[0];
    return { jarl: [], court: [], steward: [], guard: g ? [g.hold] : [] };
  }
};
box.globalThis = box;
inDir(function () { vm.runInNewContext(require('../../tests/fixtures/form-desc-helpers') + propBlock, box, { filename: 'gamemode.js property' }); });
const W = box.__thornswoodProperty;
yes('the property block runs', !!W && typeof W.lockBuilding === 'function' && typeof W.mayLock === 'function');
if (!W) { done(); } else {

const lockedAll = Object.keys(held).every(function (b) { return W.lockBuilding(b, true); });
yes('S1 every jail and road building is held by somebody else and locked on the server', lockedAll &&
    Object.keys(held).every(function (b) {
      const c = W.holderOf(b);
      return !!c && c.by === HOLDER && W.buildingLocked(b);
    }));

// Walk in from open ground: through a door the server keeps open, or one of
// a building this person may unlock (they would, for everyone).
function passes(p, door) {
  if (!W.lockedNow(door)) { return true; }
  const b = BUILDING_BY_DOOR[door];
  return !!b && W.mayPass(p.a, p.pid, b);
}
function reaches(p, jail) {
  const got = new Set();
  let grew = true;
  while (grew) {
    grew = false;
    Object.keys(INTO).forEach(function (b) {
      if (got.has(b)) { return; }
      const ok = INTO[b].some(function (s) {
        return passes(p, s.door) && (!interior(s.from) || got.has(s.from));
      });
      if (ok) { got.add(b); grew = true; }
    });
  }
  return got.has(jail);
}

HOLDS10.forEach(function (h, i) {
  const jail = JAIL_OF[h];
  const own = GUARDS[i];
  const other = GUARDS[(i + 1) % GUARDS.length];
  yes('W ' + h + ': with ' + BUILDING_NAME[jail] + ' and its road locked, a guard of ' + h + ' walks in from open ground',
      reaches(own, jail));
  yes('W ' + h + ': a guard of ' + other.hold + ' does not, nor does somebody who is no guard',
      !reaches(other, jail) && !reaches(NOBODY, jail));
});

const falk = roadOf.falkreath && roadOf.falkreath[0];
const gF = GUARDS[HOLDS10.indexOf('falkreath')];
const gW = GUARDS[HOLDS10.indexOf('whiterun')];
yes('M1 mayPass: a guard of Falkreath may unlock Falkreath Barracks and Falkreath Jail, a guard of Whiterun neither, the person who is no guard neither',
    !!falk && W.mayPass(gF.a, gF.pid, falk) && W.mayPass(gF.a, gF.pid, JAIL_OF.falkreath) &&
    !W.mayPass(gW.a, gW.pid, falk) && !W.mayPass(gW.a, gW.pid, JAIL_OF.falkreath) &&
    !W.mayPass(NOBODY.a, NOBODY.pid, falk));
yes('M2 mayLock: but not even the guard of Falkreath may lock them: that is the holder\'s',
    !!falk && !W.mayLock(gF.a, gF.pid, falk) && !W.mayLock(gF.a, gF.pid, JAIL_OF.falkreath));
yes('M3 jailRoadHolds names Falkreath for the barracks and the jail, and nothing for a house',
    !!falk && W.jailRoadHolds(falk).join() === 'falkreath' && W.jailRoadHolds(JAIL_OF.falkreath).join() === 'falkreath' &&
    W.jailRoadHolds('165b5:Skyrim.esm').length === 0);

// At the barracks door: the guard unlocks it, for everyone, and the claim stays.
const intoFalk = (INTO[falk] || []).filter(function (s) { return !interior(s.from); })[0];
function lineAt(p) {
  inDir(function () { W.touched(p.a, intoFalk && intoFalk.door); });
  return refs[p.a].thornswoodDoorLine || {};
}
const said = [];
function toProfile(pid, text) { said.push(pid + ': ' + text); }
yes('C1 at the locked barracks door the Whiterun guard and the person who is no guard are offered nothing',
    !!intoFalk && !lineAt(gW).x && !lineAt(NOBODY).x);
let line = lineAt(gF);
yes('C2 the Falkreath guard is offered Unlock, never Claim ("' + line.x + '")', !!intoFalk && line.x === 'unlock');
inDir(function () { W.setLock(gF.a, gF.pid, toProfile, false); });
yes('C3 the lock key unlocks the barracks for everybody', !!falk && !W.buildingLocked(falk) &&
    W.waysIn(falk).every(function (d) { return !W.lockedNow(d); }));
yes('C4 and now the person who is no guard walks into the barracks too, but the jail stays locked to them',
    !!intoFalk && passes(NOBODY, intoFalk.door) && W.buildingLocked(JAIL_OF.falkreath) &&
    !reaches(NOBODY, JAIL_OF.falkreath));
line = lineAt(gF);
yes('C5 the guard is offered no Lock on the open barracks ("' + line.x + '")', !line.x);
said.length = 0;
inDir(function () { W.setLock(gF.a, gF.pid, toProfile, true); });
yes('C6 and a Lock the guard asks for anyway is refused, the barracks left open',
    !!falk && !W.buildingLocked(falk) && /Its lock is turned by its holder/.test(said.join('\n')));
yes('C7 the barracks is still held by its holder', !!falk && W.holderOf(falk).by === HOLDER);
yes('C8 property.json still holds every claim as it was written', (function () {
  const saved = JSON.parse(fs.readFileSync(path.join(dir, 'private', 'property.json'), 'utf8')).claims;
  return Object.keys(held).every(function (b) { return saved[b] && saved[b].by === HOLDER; });
})());

fs.rmSync(dir, { recursive: true, force: true });
done();
}
}
