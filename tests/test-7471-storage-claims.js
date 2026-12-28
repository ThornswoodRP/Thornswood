'use strict';
/*
  test-7471-storage-claims.js

      node tests/test-7471-storage-claims.js

  Claiming storage, and giving up storage, a building or a farm (#7471).

  Patrick, 28 Nov: "We need to add a feature to claim stoarges, for people
  to unclaimed storage, properties, and farms, staff to be able to unclaim
  people's storages properties and farms". Buttons, not commands, for what
  people do; staff's stays a command.

  The real property block runs over a pretend engine: Breezehome held by
  Alice, a chest in Riverwood's inn nobody holds, a chest inside
  Breezehome, a chest in a dungeon and a chest the server set down. The
  chest inside Breezehome opens for Alice and whoever has its key (#9507). Bob
  claims the inn's chest with the lock key's line, Alice is refused it,
  Bob gives it up on K, Alice gives up Breezehome and her farm, and staff
  list and end Bob's claims with /unclaim. It also checks that everything
  is read back after a restart, the property page's Give it up, the front
  plugin's line at a container, and the press at a chest.

  Since #9062 a claimed chest is locked on the server, the same for
  everybody, its holder too (Patrick, 14 Dec: "if it's locked it should be
  locked for everyone"). The holder unlocks and locks it with the lock key;
  anybody else has to pick the lock, and a pick opens it for everybody. The
  pretend engine keeps isLocked on the reference, over a restart, and
  refuses nothing itself: the engine's refusal of a locked press is
  LockTest's and test-lock-sync.js's.
*/
const REPO_DIR = require('path').join(__dirname, '..');
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');
const standInEngine = require('./stand-in-engine');
const CR = String.fromCharCode(13);
const read = function (p) { return fs.readFileSync(p, 'utf8').split(CR).join(''); };
const gm = require('./gamemode-tables.js').joined(read(process.env.GM || path.join(REPO_DIR, 'game', 'gamemode.js')));
const front = read(path.join(REPO_DIR, 'game', 'plugins', 'thornswood-front.js'));
let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); } else { fail++; console.log('FAIL  ' + what); }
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
function liftFrom(src, first, indent) {
  const from = '\n' + indent + first;
  const a = src.indexOf(from);
  if (a < 0 || src.indexOf(from, a + 1) >= 0) { return null; }
  const end = '\n' + indent + '}\n';
  const b = src.indexOf(end, a + 1);
  return b < 0 ? null : src.slice(a + 1, b + end.length);
}
const propBlock = slice(gm, '// ==== thornswood property ====', '// ==== end thornswood property ====');
yes('the property block is in the gamemode', !!propBlock);
if (!propBlock) { done(); return; }

const DAY = 86400000;
const T0 = Date.UTC(2026, 10, 30, 18, 0, 0);
const clock = { t: T0 };
class FakeDate extends Date {
  constructor() { if (arguments.length) { super(...arguments); } else { super(clock.t); } }
  static now() { return clock.t; }
}
const HOUSE = '133c6:Skyrim.esm';      // Breezehome, held by Alice
const INN = '133c7:Skyrim.esm';        // the Sleeping Giant, held by nobody
const DOOR = 'a1b2:Skyrim.esm';
const STREET = '3c:Skyrim.esm';
const CAVE = '15268:skyrim.esm';       // Haemar's Cavern now has a Tier 1 loot row.
const CHEST_BASE = 'c0de:Skyrim.esm';
const BARREL_BASE = 'c0df:Skyrim.esm';
const ROCK_BASE = 'c0e0:Skyrim.esm';
const INN_CHEST = 0x00101001;
const HOUSE_CHEST = 0x00101002;
const CAVE_CHEST = 0x0005183b;         // Treasure chest claimed on Dev before the tier was assigned.
const SET_DOWN = 0xff000777;           // a chest the server set down
const INN_BARREL = 0x00101004;
const ROCK = 0x00101005;
// A dungeon room with no loot tier and nobody in it (#8614): the population
// build lists it in dungeonCells, and no storage is claimed there.
const EMPTY_ROOM = '2b0f1:Skyrim.esm';
const EMPTY_ROOM_CHEST = 0x00101006;
// The Tribune is shared beyond the tier-five door and has no loot tier.
const TRIBUNE = '21edb:Skyrim.esm';
const GATE = '101010:Skyrim.esm';
const TRIBUNE_CHEST = 0x00101007;

const ALICE = { a: 0xff000303, pid: 303, name: 'Alice' };
const BOB = { a: 0xff000404, pid: 404, name: 'Bob' };
const STAFF = { a: 0xff000505, pid: 505, name: 'Sven' };
const PEOPLE = [ALICE, BOB, STAFF];

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ts-7471-storage-'));
fs.writeFileSync(path.join(dir, 'server-settings.json'), JSON.stringify({ dataDir: 'data', privDir: 'private' }));
fs.mkdirSync(path.join(dir, 'private'));
fs.writeFileSync(path.join(dir, 'private', 'law.json'), JSON.stringify({ cells: {}, held: {} }));
fs.writeFileSync(path.join(dir, 'private', 'property.json'), JSON.stringify({
  claims: { [HOUSE]: { by: ALICE.pid, name: 'Alice', at: T0, touched: T0,
                       rent: { amount: 50, everyDays: 7, owed: 0, since: T0 } } },
  funds: {}, notices: {}, steps: { jailRule: T0 }
}));
function inDir(f) {
  const was = process.cwd();
  process.chdir(dir);
  try { return f(); } finally { process.chdir(was); }
}

const ids = {};
let nextId = 0x05000000;
function idOf(desc) {
  desc = String(desc || '');
  if (!desc) { return 0; }
  if (!ids[desc]) {
    const m = /^([0-9a-f]+):Skyrim\.esm$/i.exec(desc);
    ids[desc] = m ? parseInt(m[1], 16) : (nextId++);
  }
  return ids[desc];
}
const refs = {};
refs[idOf(GATE)] = { worldOrCellDesc: TRIBUNE };
refs[TRIBUNE_CHEST] = { baseDesc: CHEST_BASE, worldOrCellDesc: TRIBUNE, pos: [100, 0, 0] };
PEOPLE.forEach(function (p) {
  refs[p.a] = { profileId: p.pid, appearance: { name: p.name }, worldOrCellDesc: INN,
                pos: [0, 0, 0], inventory: { entries: [] } };
});
refs[INN_CHEST] = { baseDesc: CHEST_BASE, worldOrCellDesc: INN, pos: [100, 0, 0] };
refs[INN_BARREL] = { baseDesc: BARREL_BASE, worldOrCellDesc: INN, pos: [0, 100, 0] };
refs[HOUSE_CHEST] = { baseDesc: CHEST_BASE, worldOrCellDesc: HOUSE, pos: [100, 0, 0] };
refs[CAVE_CHEST] = { baseDesc: CHEST_BASE, worldOrCellDesc: CAVE, pos: [100, 0, 0] };
refs[SET_DOWN] = { baseDesc: CHEST_BASE, worldOrCellDesc: INN, pos: [100, 0, 0] };
refs[ROCK] = { baseDesc: ROCK_BASE, worldOrCellDesc: INN, pos: [100, 0, 0] };
refs[EMPTY_ROOM_CHEST] = { baseDesc: CHEST_BASE, worldOrCellDesc: EMPTY_ROOM, pos: [100, 0, 0] };
// Breezehome's front door, locked by Alice (the server's lock, #9062).
refs[idOf(DOOR)] = { baseDesc: 'door:Skyrim.esm', worldOrCellDesc: STREET, pos: [0, 0, 0], isLocked: true };
function locked(ref) { return !!refs[ref] && refs[ref].isLocked === true; }
const told = [];
const farm = { held: { [ALICE.pid]: true }, saves: true };
function makeMp() {
  return standInEngine({
    makeProperty: function () { },
    get: function (id, key) {
      if (id === 0 && key === 'onlinePlayers') { return PEOPLE.map(function (p) { return p.a; }); }
      if (!refs[id]) { throw new Error('no reference ' + id); }
      const v = refs[id][key];
      return (v && typeof v === 'object') ? JSON.parse(JSON.stringify(v)) : v;
    },
    set: function (id, key, v) {
      if (!refs[id]) { refs[id] = {}; }
      refs[id][key] = JSON.parse(JSON.stringify(v));
    },
    getDescFromId: function (id) { return id >= 0xff000000 ? (id - 0xff000000).toString(16) : id.toString(16) + ':Skyrim.esm'; },
    lookupEspmRecordById: function () { return null; },
    getNeighborsByPosition: function () { return []; }
  });
}
let box = null;
function makeBlock() {
  box = {
    console: { log: function () { } },
    require: require, mp: require('./fixtures/pack-first').receipts(makeMp()), Date: FakeDate,
    BUILDING_BY_DOOR: { [DOOR]: HOUSE, [GATE]: GATE }, BUILDING_CODE: {}, BUILDING_NAME: { [HOUSE]: 'Breezehome', [INN]: 'The Sleeping Giant' },
    WAY_OUT: {}, BENCH_BY_BASE: {},
    NPC_POPULATION_DATA: { keep: [], dungeonCells: [EMPTY_ROOM] },
    ITEM_NAMES: {}, idOf: idOf,
    kindIsContainer: function (base) { return base === CHEST_BASE || base === BARREL_BASE; },
    clientHexOfDesc: function () { return 'function (sp, d) { return ""; }'; },
    clientIdOfDesc: function () { return 'function (sp, d) { return 0; }'; },
    notify: function (id, line) { told.push({ id: id, line: line }); }, say: function () { },
    guard: function (n, f) { return f; },
    setInterval: function () { return 1; }, clearInterval: function () { },
    log: function () { },
    __thornswoodDungeonClaims: require('./no-claim-rules'),
    __thornswoodOffices: function () { return { jarl: [], court: [], steward: [], guard: [] }; },
    __thornswoodIsStaff: function (pid) { return pid === STAFF.pid; },
    __thornswoodToProfile: function (pid, line) { told.push({ pid: pid, line: line }); },
    __thornswoodCharacter: { stateOf: function () { return {}; }, writeState: function () { } },
    __thornswoodDungeonLoot: { tierOf: function (cell) { return String(cell).toLowerCase() === CAVE ? 1 : 0; } },
    __thornswoodPlaceName: function (cell) { return cell === STREET ? 'Riverwood, Whiterun Hold' : ''; },
    __thornswoodFarming: {
      farmOf: function (pid) { return farm.held[pid] ? { days: 14, reach: 1500 } : null; },
      giveUp: function (pid) {
        if (!farm.held[pid]) { return { had: false, saved: true }; }
        if (!farm.saves) { return { had: true, saved: false }; }
        delete farm.held[pid];
        return { had: true, saved: true };
      }
    }
  };
  box.__thornswoodMerchantTrade = { withQuestInventoryMutation: box.mp.admitPackDebit };
  box.globalThis = box;
  inDir(function () { vm.runInNewContext(propBlock, box, { filename: 'gamemode.js property' }); });
  return box.__thornswoodProperty;
}
let W = makeBlock();
yes('the property block runs, with storage in it', !!W && typeof W.storageOf === 'function' &&
    typeof W.storageOpened === 'function' && typeof W.unclaimFor === 'function');
if (!W || typeof W.storageOf !== 'function') { done(); return; }

function say(p, text) {
  const said = [];
  const parts = text.trim().split(/\s+/);
  inDir(function () {
    W.command(parts[0], parts, p.a, p.pid, function (pid, m) { if (pid === p.pid) { said.push(m); } },
              { proven: true, profileId: p.pid, text: text });
  });
  return said.join(' ');
}
function lineFor(p, ref) {
  say(p, '/storagelook ' + ref.toString(16));
  return refs[p.a].thornswoodStorageLine || {};
}
function opened(p, ref) {
  let no = null;
  inDir(function () { no = W.storageOpened(p.a, ref); });
  return no;
}
function onDisk() { return JSON.parse(fs.readFileSync(path.join(dir, 'private', 'property.json'), 'utf8')); }
const lines = [];
function heard(s) { lines.push(s); return s; }
const INN_DESC = INN_CHEST.toString(16) + ':Skyrim.esm';

// ------------------------------------------------- A. the line at a chest, and what may be claimed
const beforePublicTier = onDisk();
const caveDesc = CAVE_CHEST.toString(16) + ':Skyrim.esm';
const oldCaveClaim = { by: ALICE.pid, name: ALICE.name, at: T0, touched: T0, cell: CAVE, label: 'Storage in Haemar’s Cavern' };
beforePublicTier.storage = { [caveDesc]: oldCaveClaim };
fs.writeFileSync(path.join(dir, 'private', 'property.json'), JSON.stringify(beforePublicTier));
W = makeBlock();
opened(BOB, CAVE_CHEST);
yes('A0 a visitor can open the Cavern chest even when an old private claim is on disk: nothing locks it', !locked(CAVE_CHEST));
opened(ALICE, CAVE_CHEST);
yes('A0 opening ignores the stale Cavern claim and leaves the saved row intact',
    !locked(CAVE_CHEST) && JSON.stringify(onDisk().storage[caveDesc]) === JSON.stringify(oldCaveClaim));
yes('A0 the stale Cavern claim no longer takes a storage slot or appears on the property panel', W.storageOf(ALICE.pid).length === 0);

const legacyCellUnknown = onDisk();
legacyCellUnknown.storage[caveDesc].cell = '';
fs.writeFileSync(path.join(dir, 'private', 'property.json'), JSON.stringify(legacyCellUnknown));
W = makeBlock();
opened(BOB, CAVE_CHEST);
yes('A0 the live Cavern cell is authoritative even when the saved claim has no cell',
    !locked(CAVE_CHEST));
const restored = onDisk();
delete restored.storage[caveDesc];
fs.writeFileSync(path.join(dir, 'private', 'property.json'), JSON.stringify(restored));
W = makeBlock();

refs[BOB.a].worldOrCellDesc = TRIBUNE;
refs[BOB.a].thornswoodDoor = { door: GATE, at: clock.t };
W.doorLine(BOB.a, BOB.pid);
yes('the Tribune gate offers no claim', refs[BOB.a].thornswoodDoorLine.x === '');
yes('a direct gate claim is refused in the Tribune', /dungeon/.test(say(BOB, '/claim')) && !W.claims()[GATE]);
yes('a Tribune chest offers no claim', !lineFor(BOB, TRIBUNE_CHEST).x);
yes('a direct Tribune storage claim is refused', /dungeon/.test(say(BOB, '/storage claim ' + TRIBUNE_CHEST.toString(16))) && !Object.keys(W.storage()).length);
refs[BOB.a].worldOrCellDesc = INN;
delete refs[BOB.a].thornswoodDoor;
let l = lineFor(BOB, INN_CHEST);
yes('A1 at a chest nobody holds in a building nobody holds, the line offers the claim (' + JSON.stringify(l) + ')',
    l.x === 'Claim this as your storage' && l.ref === INN_DESC);
l = lineFor(BOB, HOUSE_CHEST);
yes('A2 a chest in a building somebody holds offers nothing', !l.x);
l = lineFor(BOB, CAVE_CHEST);
yes('A3 a chest in a dungeon offers nothing', !l.x);
l = lineFor(BOB, EMPTY_ROOM_CHEST);
yes('A3 nor does a chest in a dungeon room with no tier and nobody in it (#8614)', !l.x);
l = lineFor(BOB, SET_DOWN);
yes('A4 a chest the server set down offers nothing', !l.x);
l = lineFor(BOB, ROCK);
yes('A5 something that is not a container writes a line with no words', !l.x && !l.t);
refs[BOB.a].pos = [2000, 0, 0];
l = lineFor(BOB, INN_CHEST);
yes('A6 from across the room it offers nothing', !l.x);
heard(say(BOB, '/storage claim ' + INN_CHEST.toString(16)));
yes('A7 and the key from there claims nothing', !W.storageHolder(INN_DESC));
refs[BOB.a].pos = [0, 0, 0];
refs[BOB.a].worldOrCellDesc = CAVE;
yes('A8 the key at a dungeon chest is refused, and says why (' + heard(say(BOB, '/storage claim ' + CAVE_CHEST.toString(16))) + ')',
    /dungeon/.test(lines[lines.length - 1]) && Object.keys(W.storage()).length === 0);
refs[BOB.a].worldOrCellDesc = EMPTY_ROOM;
yes('A8 the key at a chest in an untiered dungeon room is refused too (' + heard(say(BOB, '/storage claim ' + EMPTY_ROOM_CHEST.toString(16))) + ')',
    /dungeon/.test(lines[lines.length - 1]) && Object.keys(W.storage()).length === 0);
refs[BOB.a].worldOrCellDesc = HOUSE;
refs[ALICE.a].worldOrCellDesc = HOUSE;
yes('A9 the key at a chest in somebody\'s house is refused (' + heard(say(BOB, '/storage claim ' + HOUSE_CHEST.toString(16))) + ')',
    /which somebody holds/.test(lines[lines.length - 1]) && Object.keys(W.storage()).length === 0);
yes('A10 and Alice is told it is hers already (' + heard(say(ALICE, '/storage claim ' + HOUSE_CHEST.toString(16))) + ')',
    /which you hold/.test(lines[lines.length - 1]));
refs[BOB.a].worldOrCellDesc = INN;
refs[ALICE.a].worldOrCellDesc = INN;

// ------------------------------------------------- B. Bob claims the inn's chest
let said = heard(say(BOB, '/storage claim ' + INN_CHEST.toString(16)));
let held = W.storageHolder(INN_DESC);
yes('B1 the lock key claims it (' + said + ')', !!held && held.by === BOB.pid && /You claim this as your storage/.test(said));
yes('B2 it goes by its place', held && held.label === 'Storage in The Sleeping Giant, Whiterun');
yes('B3 and it is in the register on disk, by its plugin', onDisk().storage && onDisk().storage[INN_DESC] &&
    onDisk().storage[INN_DESC].by === BOB.pid);
yes('B4 claiming it locks it on the server, for everybody, and says so', locked(INN_CHEST) &&
    /It is locked for everyone now: you unlock it and lock it again with the lock key/.test(said));
l = refs[BOB.a].thornswoodStorageLine;
yes('B4 the line after the press says it is his, locked, and offers Unlock (' + JSON.stringify(l) + ')',
    l && l.x === 'Unlock your storage' && l.v === 'unlock' && /Your storage, locked for everyone/.test(l.t));
l = lineFor(ALICE, INN_CHEST);
yes('B5 to anybody else it says it is claimed and locked, and offers nothing', !l.x && !l.v && l.t === 'Claimed storage, locked.');
yes('B6 a second press is refused (' + heard(say(ALICE, '/storage claim ' + INN_CHEST.toString(16))) + ')',
    /claimed this already/.test(lines[lines.length - 1]) && W.storageHolder(INN_DESC).by === BOB.pid);
l = lineFor(BOB, INN_BARREL);
yes('B7 one storage a character: the barrel beside it is not offered to Bob (' + l.t + ')',
    !l.x && /Give it up on the property page of K/.test(l.t));
said = heard(say(BOB, '/storage claim ' + INN_BARREL.toString(16)));
yes('B8 and the key there is refused (' + said + ')', /one storage/.test(said) && !W.storageHolder(INN_BARREL.toString(16) + ':Skyrim.esm'));

// ------------------------------------------------- C. opening it
said = heard(say(ALICE, '/storage unlock ' + INN_CHEST.toString(16)));
yes('C1 Alice cannot unlock Bob\'s storage, and is not told whose it is (' + said + ')',
    /Only whoever claimed this storage locks and unlocks it/.test(said) && said.indexOf('Bob') < 0 && locked(INN_CHEST));
said = heard(say(BOB, '/storage unlock ' + INN_CHEST.toString(16)));
yes('C2 Bob unlocks it with the lock key, for everybody (' + said + ')',
    !locked(INN_CHEST) && /You unlock your storage\. Anybody can open it until you lock it again\./.test(said));
l = lineFor(BOB, INN_CHEST);
yes('C2 and his line offers Lock now', l.x === 'Lock your storage' && l.v === 'lock' && /unlocked for anybody/.test(l.t));
l = lineFor(ALICE, INN_CHEST);
yes('C2 to Alice it says claimed, not locked', !l.x && l.t === 'Claimed storage.');
said = heard(say(BOB, '/storage unlock ' + INN_CHEST.toString(16)));
yes('C2 a second Unlock changes nothing and says so', /already unlocked/.test(said) && !locked(INN_CHEST));
refs[BOB.a].pos = [2000, 0, 0];
said = heard(say(BOB, '/storage lock ' + INN_CHEST.toString(16)));
yes('C3 from across the room his key locks nothing (' + said + ')', /Stand at your storage/.test(said) && !locked(INN_CHEST));
refs[BOB.a].pos = [0, 0, 0];
said = heard(say(BOB, '/storage lock ' + INN_CHEST.toString(16)));
yes('C3 at it, he locks it again, for everybody (' + said + ')', locked(INN_CHEST) && /You lock your storage, for everyone/.test(said));
yes('C3 a chest nobody claimed is not locked by any of it', !locked(INN_BARREL));
clock.t = T0 + 10 * DAY;
opened(BOB, INN_CHEST);
yes('C4 opening it keeps it: its clock starts again', W.storageHolder(INN_DESC).touched === T0 + 10 * DAY);
yes('C4 claimed storage refuses nobody on the server: its lock is the server\'s (#9062)', opened(ALICE, INN_CHEST) === '');
W = makeBlock();
yes('C5 after a restart it is still Bob\'s, with the clock it had, and still locked', W.storageHolder(INN_DESC) &&
    W.storageHolder(INN_DESC).by === BOB.pid && W.storageHolder(INN_DESC).touched === T0 + 10 * DAY && locked(INN_CHEST));
let rows = W.storageOf(BOB.pid);
yes('C6 the property page row says what it is and the days left', rows.length === 1 && rows[0].s === INN_DESC &&
    rows[0].name === 'Storage in The Sleeping Giant, Whiterun' && rows[0].days === 14);

// ------------------------------------------------- C. what stands in a held building (#9507)
// Playtest 13: another person opened the storage inside a claimed house.
// Breezehome is Alice's; its chest needs no claim and opens for Alice and
// whoever has its key, and for nobody else, locked or not.
yes('C7 the holder opens a chest in her house', opened(ALICE, HOUSE_CHEST) === '');
said = opened(BOB, HOUSE_CHEST);
yes('C8 anybody else is refused it, and is not told whose it is (' + said + ')',
    !!said && /Breezehome, which somebody holds/.test(said) && said.indexOf('Alice') < 0);
lines.push(said);
refs[BOB.a].inventory = { entries: [{ baseId: idOf('15494:Thornswood-Content.esp'), count: 1, name: W.keyLabel(HOUSE) }] };
yes('C9 the key to the house opens it, the way it opens the door', opened(BOB, HOUSE_CHEST) === '');
refs[BOB.a].inventory = { entries: [{ baseId: idOf('15494:Thornswood-Content.esp'), count: 1, name: W.keyLabel(INN) }] };
yes('C10 a key to another building does not', !!opened(BOB, HOUSE_CHEST));
refs[BOB.a].inventory = { entries: [] };
const heldHouse = W.holderOf(HOUSE), wasLocked = heldHouse.locked;
heldHouse.locked = false;
yes('C11 a house left unlocked lets people in, not into its storage', !!opened(BOB, HOUSE_CHEST));
heldHouse.locked = wasLocked;
yes('C12 a chest in a building nobody holds still opens for anybody', opened(BOB, INN_BARREL) === '');

// ------------------------------------------------- D. giving storage up
said = heard(say(ALICE, '/giveup storage ' + INN_DESC));
yes('D1 Alice cannot give up Bob\'s storage (' + said + ')', /not your storage/.test(said) && W.storageHolder(INN_DESC).by === BOB.pid);
said = heard(say(BOB, '/giveup storage ' + INN_DESC));
yes('D2 Bob gives it up, and is told it opens for anybody with what is in it left in it (' + said + ')',
    /You give up Storage in The Sleeping Giant/.test(said) && !W.storageHolder(INN_DESC) && !onDisk().storage[INN_DESC]);
yes('D3 and it is unlocked, so it opens for Alice now', !locked(INN_CHEST));
said = heard(say(BOB, '/storage claim ' + INN_CHEST.toString(16)));
yes('D4 claimed again (' + said + ')', W.storageHolder(INN_DESC) && W.storageHolder(INN_DESC).by === BOB.pid);
yes('D4 and locked again by the claim', locked(INN_CHEST));
clock.t = T0 + 25 * DAY;
yes('D5 storage nobody opens for 14 days goes back, and its lock with it',
    !inDir(function () { return W.storageHolder(INN_DESC); }) && !onDisk().storage[INN_DESC] && !locked(INN_CHEST));

// ------------------------------------------------- E. giving a building and a farm up
clock.t = T0 + 8 * DAY;
W = makeBlock();
said = heard(say(BOB, '/giveup property ' + HOUSE));
yes('E1 Bob cannot give up Alice\'s house (' + said + ')', /You do not hold Breezehome/.test(said) && W.holderOf(HOUSE).by === ALICE.pid);
said = heard(say(ALICE, '/giveup property ' + HOUSE));
yes('E2 Alice gives up Breezehome, and is told what that does (' + said + ')',
    /You give up Breezehome/.test(said) && /doors are unlocked/.test(said) && /rent you owed on it stays owed/.test(said) &&
    !W.holderOf(HOUSE));
const disk = onDisk();
yes('E3 the claim is gone from the register, and the rent she owed is kept as hers', !disk.claims[HOUSE] &&
    Array.isArray(disk.arrears[HOUSE]) && disk.arrears[HOUSE][0].by === ALICE.pid && disk.arrears[HOUSE][0].owed === 50);
yes('E4 her doors are unlocked, for anybody, now', !locked(idOf(DOOR)) && !W.buildingLocked(HOUSE));
farm.saves = false;
said = heard(say(ALICE, '/giveup farm'));
yes('E5 a farm that cannot be written is still hers, and she is told (' + said + ')', /still yours/.test(said) && farm.held[ALICE.pid]);
farm.saves = true;
said = heard(say(ALICE, '/giveup farm'));
yes('E6 she gives up her farm (' + said + ')', /You give up your farm/.test(said) && !farm.held[ALICE.pid]);
said = heard(say(ALICE, '/giveup farm'));
yes('E7 and with none, there is nothing to give up (' + said + ')', /hold no farm/.test(said));

// ------------------------------------------------- F. staff, with /unclaim
W.claims()[HOUSE] = { by: BOB.pid, name: 'Bob', at: clock.t, touched: clock.t };
farm.held[BOB.pid] = true;
heard(say(BOB, '/storage claim ' + INN_CHEST.toString(16)));
let got = W.unclaimFor(BOB.pid, '');
yes('F1 staff see what Bob holds (' + got.held.join('; ') + ')', got.held.length === 3 &&
    got.held.indexOf('Breezehome, Whiterun') >= 0 && got.held.indexOf('a farm') >= 0 && got.held.indexOf('Storage in The Sleeping Giant, Whiterun') >= 0 &&
    got.ended.length === 0 && W.holderOf(HOUSE));
told.length = 0;
inDir(function () { got = W.unclaimFor(BOB.pid, 'storage'); });
yes('F2 /unclaim storage ends his storage alone, and unlocks it', got.ended.length === 1 && !W.storageHolder(INN_DESC) && !locked(INN_CHEST) &&
    W.holderOf(HOUSE) && farm.held[BOB.pid]);
yes('F3 and he is told staff ended it', told.some(function (t) { return t.pid === BOB.pid && /Staff ended your claim on Storage/.test(t.line); }));
inDir(function () { got = W.unclaimFor(BOB.pid, 'all'); });
yes('F4 /unclaim all ends the house and the farm', got.ended.length === 2 && !W.holderOf(HOUSE) && !farm.held[BOB.pid]);
lines.push.apply(lines, told.map(function (t) { return t.line; }));

// The staff block routes /unclaim through the staff gate and writes the staff log.
const staffBlock = slice(gm, '// ==== thornswood staff ====', '// ==== end thornswood staff ====') || '';
yes('F5 /unclaim is a staff word, gated with the others', /var WORDS_STAFF = \[[^\]]*'\/unclaim'/.test(staffBlock));
yes('F6 it asks the property block and writes one staff log line for each claim it ends',
    /propU\.unclaimFor\(whoU\.pid, kindU\)/.test(staffBlock) && /record\('unclaim', pid, me, whoU\.pid, whoU\.name, gotU\.ended\[ui\], 0\)/.test(staffBlock));
yes('F7 the chat knows the words, so none of them says "unknown command"',
    ['/storagelook', '/storage', '/giveup', '/unclaim'].every(function (w) { return gm.indexOf("'" + w + "'") >= 0; }));

// ------------------------------------------------- G. the press, the bench, the release
yes('G1 a press on a container asks the storage block, and is refused only on its word: a held building\'s chest (#9507)',
    /storageNo = prop\.storageOpened\(casterRefrId, refrId\) \|\| '';/.test(gm) && /if \(storageNo\) \{[\s\S]{0,160}return false;/.test(gm));
yes('G2 a bench does not draw from storage somebody else claimed, nor from a group\'s coffer (#9838)',
    /\(claimedBy && claimedBy\.by !== pid\) \|\| cofferOf\(containerDesc\(id\)\)\) \{ continue; \}/.test(propBlock));
heard(say(BOB, '/storage claim ' + INN_CHEST.toString(16)));
let rel = null;
inDir(function () { rel = W.release({ profile: function (n) { return n === BOB.pid; } }); });
yes('G3 a deleted character\'s storage opens for anybody', rel && rel.counts.storage === 1 && !W.storageHolder(INN_DESC) &&
    !locked(INN_CHEST));

// ------------------------------------------------- H. the property page and the front plugin
{
  const m = require('./fixtures/esc-pages')();
  const giveUp = function (row) {
    m.show('skill-property', { property: [Object.assign({ mine: true, sleep: [] }, row)] });
    const had = m.lines.length;
    const there = m.press('Give it up'), asked = m.box();
    const early = m.lines.length > had;
    if (asked) { m.answer(); }
    return { there: there, asked: asked, early: early, sent: m.lines.slice(had) };
  };
  const house = giveUp({ name: 'Breezehome', b: HOUSE });
  yes('H1 Claims has Give it up on what you hold', house.there);
  yes('H3 which asks first and sends nothing', /Give up Breezehome\?/.test(house.asked) && !house.early);
  yes('H4 the yes sends the line for that building', house.sent.join('|') === '/giveup property ' + HOUSE);
  yes('H4 a storage and a farm send their own', giveUp({ name: 'Chest', storage: true, s: 'abc' }).sent.join('|') === '/giveup storage abc' &&
      giveUp({ name: 'Your farm', farm: true }).sent.join('|') === '/giveup farm');
}
const charBlock = slice(gm, '// ==== thornswood character ====', '// ==== end thornswood character ====') || '';
yes('H5 the property page is sent the storage rows', /W\.storageOf\(profileId\)/.test(charBlock) &&
    /storage: true \}, stores\[si\]\)/.test(charBlock));
yes('H6 the front plugin asks about a container under the crosshair and the lock key claims it',
    /const CONTAINER_TYPE = 28;/.test(front) && /tellServer\('\/storagelook ' \+ hex\)/.test(front) &&
    /verb: st\.x \? 'storage ' \+ \(st\.v \|\| 'claim'\) : ''/.test(front) && /globalThis\.thornswoodStorageLine/.test(front));

// ------------------------------------------------- I. the writing
lines.push.apply(lines, told.map(function (t) { return t.line; }));
const bad = lines.filter(function (s) { return s.indexOf(String.fromCharCode(0x2014)) !== -1 || /\bplayers?\b/i.test(s); });
yes('I1 nothing said uses an em dash or the word for a person at the keyboard', bad.length === 0);

done();
