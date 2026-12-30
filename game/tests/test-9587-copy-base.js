// test-9587-copy-base.js
//
// A faction's base in a tier copy (#9587). Patrick, 23 Dec 2026, "Both" on
// the page: a place the designer gives tiers that is also a faction's Legend
// keeps the designer's tiers, open to everybody, and the Legend is its tier 5
// copy (Dustman's Cairn). The copy has no door of its own, so:
//   A. the legends block names the copy's rooms as the table writes them,
//      and the place behind the lower tiers' rooms (baseBehind);
//   B. the property block takes the copy's rooms as the base's buildings,
//      calls them by the Legend, and keeps their lock in the register, so
//      the lock key at the place's one door claims and locks the base and
//      the public dungeon's door stays unlocked;
//   C. the door panel asks the base's lock before tier 5 lets anybody in,
//      and lets in whoever may pass it.
// The real functions, lifted out of the built gamemode, run against a small
// table. Read only.
//
//     node game/tests/test-9587-copy-base.js

const REPO_DIR = require('path').join(__dirname, '..', '..');
const fs = require('fs');
const path = require('path');
const standInEngine = require('../../tests/stand-in-engine');
const SRC = process.env.GM || path.join(REPO_DIR, 'game', 'gamemode.js');
const src = require('../../tests/gamemode-tables.js').joined(fs.readFileSync(SRC, 'utf8')).replace(/\r/g, '');

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}
function slice(start, end) {
  const a = src.indexOf(start);
  const b = a < 0 ? -1 : src.indexOf(end, a);
  return (a >= 0 && b > a) ? src.slice(a, b + end.length) : null;
}
function liftFn(name) {
  const a = src.indexOf('  function ' + name + '(');
  if (a < 0) { return null; }
  const b = src.indexOf('\n  }\n', a);
  return b > 0 ? src.slice(a, b + 4) : null;
}

const CAIRN = '1528c:Skyrim.esm', CAIRN2 = '2a03a:Skyrim.esm';
const BASE = '328000:Thornswood-Content.esp', BASE2 = '328001:Thornswood-Content.esp';
const PLACES = [
  { name: 'Volkihar Ruins', hold: 'Haafingar', tiers: [5], cells: ['285a:Dawnguard.esm'], factions: ['Volkihar Clan', 'Dawnguard'], copies: {} },
  { name: "Dustman's Cairn", hold: 'Whiterun', tiers: [1, 2, 3, 5], cells: [CAIRN, CAIRN2], factions: ['Companions', 'Silver Hand'],
    copies: { 2: { first: '258000', cells: { [CAIRN]: '258000:Thornswood-Content.esp', [CAIRN2]: '258001:Thornswood-Content.esp' } },
              5: { first: '328000', cells: { [CAIRN]: BASE, [CAIRN2]: BASE2 } } } }
];

// ============================================================= A. the legends block
const LEGENDS = slice('// ==== thornswood legends ====', '// ==== end thornswood legends ====');
yes('A: the legends block is in the built gamemode', !!LEGENDS);
let L = null;
if (LEGENDS) {
  const priv = fs.mkdtempSync(path.join(require('os').tmpdir(), 'copy-base-'));
  const mp = standInEngine({
    makeProperty() { },
    getServerSettings() { return { privDir: priv, dataDir: path.join(priv, 'data') }; },
    getIdFromDesc(desc) { return parseInt(String(desc).split(':')[0], 16); },
    get(id, key) { if (id === 0 && key === 'onlinePlayers') return []; throw new Error('no such form'); },
    set() { }
  });
  const g = { __thornswoodDungeonLoot: { TIER_PLACES: PLACES }, __thornswoodFactionsOf: () => [] };
  new Function('globalThis', 'mp', 'NPC_POPULATION_DATA', 'say', 'console', 'require', LEGENDS)(
    g, mp, { keep: [] }, () => { }, { log: () => { } }, require);
  L = g.__thornswoodLegends;
  yes('A: the base\'s rooms are its tier 5 copy\'s, as the table writes them', JSON.stringify(L.roomsOf("Dustman's Cairn")) === JSON.stringify([BASE, BASE2]));
  yes('A: a copy\'s room is the faction\'s Legend, whatever its case', L.factionPlace(BASE.toLowerCase()) === "Dustman's Cairn" && L.factionPlace(BASE) === "Dustman's Cairn");
  yes('A: the lower tiers\' rooms are not: they are the public dungeon', L.factionPlace(CAIRN) === '' && L.placeOfRoom(CAIRN) === '');
  yes('A: and the base stands behind them', L.baseBehind(CAIRN) === "Dustman's Cairn" && L.baseBehind(CAIRN2.toLowerCase()) === "Dustman's Cairn");
  yes('A: a Legend that is its own rooms has nothing behind its door', L.baseBehind('285a:Dawnguard.esm') === '' &&
      L.factionPlace('285a:dawnguard.esm') === 'Volkihar Ruins');
  yes('A: a tier 2 copy is no part of the base', L.factionPlace('258000:Thornswood-Content.esp') === '');
}

// ============================================================= B. the property block
const names = ['factionLegendOf', 'buildingKey', 'isCopyBase', 'keyBuilding', 'copyBaseRooms', 'shippedName',
               'buildingLocked', 'lockBuilding', 'lockCopyBase', 'doorsOf', 'buildingOf', 'waysIn', 'wayOut', 'lockedNow', 'turnLock',
               'latchWaysOut', 'isPublicDungeon', 'isDungeonPlace', 'mayPass'];
const parts = names.map(liftFn);
yes('B: the property block\'s functions are in the gamemode: ' + names.filter((n, i) => !parts[i]).join(', '), parts.every(Boolean));

function world(opts) {
  opts = opts || {};
  const claims = {};
  const doorLock = {};
  let saves = 0;
  const BY = { 'f5b80:Skyrim.esm': CAIRN, 'e1:Skyrim.esm': CAIRN, 'v1:Dawnguard.esm': '285a:Dawnguard.esm' };
  const OUT = { 'e1:Skyrim.esm': 1 };
  const NAME = { [CAIRN]: "Dustman's Cairn", [CAIRN2]: "Dustman's Cairn", '285a:Dawnguard.esm': 'Volkihar Ruins' };
  const ID = { 'f5b80:Skyrim.esm': 0xf5b80, 'e1:Skyrim.esm': 0xe1, 'v1:Dawnguard.esm': 0x2000001 };
  const mp = standInEngine({
    get(id, k) { if (k === 'isLocked') return !!doorLock[id]; return null; },
    set(id, k, v) { if (k === 'isLocked') doorLock[id] = v; }
  });
  const g = {
    __thornswoodLegends: L,
    __thornswoodDungeonClaims: require('../../tests/no-claim-rules'),
    __thornswoodDungeonLoot: { tierOf: d => /^1528c:|^2a03a:|^258000:|^328000:|^328001:|^285a:/i.test(String(d)) ? 1 : 0 }
  };
  const api = new Function('g', 'mp', 'BUILDING_NAME', 'BUILDING_BY_DOOR', 'WAY_OUT', 'claims', 'holderOf', 'save',
    'idOf', 'jailHoldOf', 'factionMember', 'holdsKey', 'holdsDeed', 'holdsMasterKey', 'nameOf', 'plog',
    'var DUNGEON_PLACE = {}; var doorIndex = null, buildingByLower = null;\nfunction guardsPass() { return false; }\nfunction collegeOpens() { return false; }\n' +
    'function cleared() { return g.__thornswoodDungeonClaims; }\n' + require('../../tests/no-hold-places')(src) + parts.filter(Boolean).join('\n') +
    '\nreturn { buildingKey: buildingKey, isCopyBase: isCopyBase, keyBuilding: keyBuilding, shippedName: shippedName,' +
    ' buildingLocked: buildingLocked, lockBuilding: lockBuilding, isPublicDungeon: isPublicDungeon, mayPass: mayPass };')(
    g, mp, NAME, BY, OUT, claims,
    b => claims[b] || null,
    () => { saves++; return !opts.noSave; },
    d => ID[d] || parseInt(String(d).split(':')[0], 16) || 0,
    () => null,
    (pid, f) => (opts.members || {})[pid] === f,
    (actorId, b) => actorId === 0x111 && b === BASE,
    () => false, () => false,
    b => NAME[b] || b, () => { });
  api.claims = claims; api.doorLock = doorLock; api.saves = () => saves;
  return api;
}

if (L && parts.every(Boolean)) {
  const P = world({ members: { 21: 'Companions' } });
  yes('B: the copy\'s rooms are the base\'s buildings, in the table\'s form', P.buildingKey(BASE.toLowerCase()) === BASE && P.buildingKey(BASE2) === BASE2);
  yes('B: a room no door leads into and no Legend names is still nobody\'s building', P.buildingKey('258000:Thornswood-Content.esp') === '');
  yes('B: a building with doors is found as before', P.buildingKey(CAIRN.toLowerCase()) === CAIRN);
  yes('B: the base is called by its Legend', P.shippedName(BASE) === "Dustman's Cairn");
  yes('B: the base is no public dungeon; its lower tiers are', !P.isPublicDungeon(BASE) && P.isPublicDungeon(CAIRN));
  yes('B: it is a base in a tier copy; a Legend with its own door is not', P.isCopyBase(BASE) && !P.isCopyBase('285a:Dawnguard.esm') && !P.isCopyBase(CAIRN));
  yes('B: the lock key at the cairn\'s door acts on the base behind it', P.keyBuilding(CAIRN) === BASE);
  yes('B: and at a Legend\'s own door on that Legend', P.keyBuilding('285a:Dawnguard.esm') === '285a:Dawnguard.esm');
  P.claims[BASE] = { by: 77, name: 'the Companions', faction: 'Companions' };
  P.claims[BASE2] = { by: 77, name: 'the Companions', faction: 'Companions' };
  yes('B: a base nobody has locked reads unlocked', P.buildingLocked(BASE) === false);
  yes('B: locking it locks every room of it, in the register', P.lockBuilding(BASE, true) === true &&
      P.claims[BASE].locked === true && P.claims[BASE2].locked === true && P.buildingLocked(BASE2) && P.saves() === 1);
  yes('B: and leaves the cairn\'s own door unlocked for its lower tiers', !P.doorLock[0xf5b80] && !P.doorLock[0xe1]);
  yes('B: locked, its faction\'s people and a key pass it; a stranger does not',
      P.mayPass(0x200, 21, BASE) && P.mayPass(0x111, 99, BASE) && !P.mayPass(0x300, 99, BASE));
  yes('B: locking it again changes nothing and writes nothing', P.lockBuilding(BASE, true) === true && P.saves() === 1);
  yes('B: unlocking it unlocks every room', P.lockBuilding(BASE, false) === true && !P.claims[BASE].locked && !P.claims[BASE2].locked &&
      !P.buildingLocked(BASE));
  const Q = world({ noSave: true });
  Q.claims[BASE] = { by: 77, name: 'the Companions', faction: 'Companions' };
  yes('B: a lock the register could not save is not turned', Q.lockBuilding(BASE, true) === false && !Q.claims[BASE].locked && !Q.buildingLocked(BASE));
  const loader = (src.match(/if \(c\.locked === true\) \{ row\.locked = true; \}/g) || []).length;
  yes('B: the register reads a base\'s lock back after a restart, and only a faction\'s claim\'s', loader === 1 &&
      /row\.faction = c\.faction;\n\s+\/\/ A base in a tier copy[^\n]*\n[^\n]*\n\s+if \(c\.locked === true\)/.test(src));
  yes('B: the claim, the lock key, the door line and opening the door all act on the base behind the door',
      /function claim\(actorId, profileId, toProfile\) \{\n\s+var building = keyBuilding\(here\(actorId\)\);/.test(src) &&
      /function setLock\(actorId, profileId, toProfile, on\) \{\n\s+var building = keyBuilding\(here\(actorId\)\);/.test(src) &&
      /var keyed = keyBuilding\(building\);/.test(src) &&
      /push\(actorId, mine\);\n\n[^\n]*\n\s+building = keyBuilding\(building\);\n\s+var held = holderOf\(building\);/.test(src));
}

// ============================================================= C. the door panel
const ENTRY = slice('// ==== thornswood dungeon entry ====', '// ==== end thornswood dungeon entry ====');
const shutFn = (() => { const a = ENTRY ? ENTRY.indexOf('  function baseShut(') : -1; const b = a < 0 ? -1 : ENTRY.indexOf('\n  }\n', a); return b > 0 ? ENTRY.slice(a, b + 4) : null; })();
yes('C: the door panel asks the base\'s lock', !!shutFn);
if (L && shutFn) {
  let locked = true;
  const g = {
    __thornswoodLegends: L,
    __thornswoodProperty: {
      isCopyBase: b => b === BASE, buildingLocked: () => locked,
      mayPass: (actorId, pid) => pid === 21
    }
  };
  const mp = standInEngine({ get(id, k) { if (k === 'profileId') return id === 0x200 ? 21 : 99; return null; } });
  const baseShut = new Function('g', 'mp', shutFn + '\nreturn baseShut;')(g, mp);
  yes('C: locked, a stranger is kept out of tier 5', baseShut("Dustman's Cairn", 0x300) === true);
  yes('C: and its people go in', baseShut("Dustman's Cairn", 0x200) === false);
  locked = false;
  yes('C: unlocked, anybody goes in', baseShut("Dustman's Cairn", 0x300) === false);
  locked = true;
  yes('C: a Legend with its own door is left to its door\'s lock', baseShut('Volkihar Ruins', 0x300) === false);
  yes('C: Enter asks it for each person the party takes in, and the panel shows it',
      /function legendShut\(ask, actorId\) \{\n\s+var name = sealedName\(ask\)[\s\S]{0,700}?return baseShut\(name, actorId\) \? baseShutLine\(name\) : '';/.test(ENTRY) &&
      /var shut = tier === TOP_TIER && !at\.engine \? legendShut\(ask, actorId\) : '';/.test(ENTRY) &&
      /if \(baseShut\(legendHere, actorId\)\) \{/.test(ENTRY));
}

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
