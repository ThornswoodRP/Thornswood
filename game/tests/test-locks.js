// test-locks.js
//
// A lock is the same for everybody, and it keeps people out without ever
// shutting them in (#9062, and entry 330 before it).
//
// Patrick, 14 Dec 2026: "if it's locked it should be locked for everyone",
// and "if it gets picked or unlocked it should be unlocked for everyone".
// Until then each person's game was told which doors were shut to them alone
// (shutFor, the lock script on a four second heartbeat, and a refusal in
// onActivate for a client whose script had not run), so a lock one person
// picked stayed locked for the next. Now the server keeps one lock per door
// (the engine's isLocked) and the property block turns it: this runs the real
// waysIn, buildingLocked, lockBuilding, claimEnded and mayPass against a
// small house whose front and back doors are each one lock for both halves,
// the way the game keeps a teleport door's lock, and checks that the
// per-person half is gone. Then it checks the generated WAY_OUT table against
// doors.json.
//
// Read only.
const REPO_DIR = require('path').join(__dirname, '..', '..'); // this harness is in game\tests\, the repository is two folders up
const fs = require('fs');
const path = require('path');
const standInEngine = require('../../tests/stand-in-engine');
const SRC = process.env.GM || path.join(REPO_DIR, 'game', 'gamemode.js');
const CR = String.fromCharCode(13);
const src = require('../../tests/gamemode-tables.js').joined(fs.readFileSync(SRC, 'utf8')).split(CR).join('');

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}

function liftFn(name) {
  const a = src.indexOf('  function ' + name + '(');
  if (a < 0) { return null; }
  const b = src.indexOf('\n  }\n', a);
  return b > 0 ? src.slice(a, b + 4) : null;
}

// ------------------------------------------- the per-person lock is gone
{
  yes('no lock script is sent to each game any more', liftFn('lockScript') === null &&
      !/var LOCK_EVERY_MS = /.test(src) && !/thornswoodLocks/.test(src));
  yes('and no per-person list of shut doors is worked out', liftFn('shutFor') === null &&
      liftFn('cellLists') === null && liftFn('mayPassCell') === null && liftFn('holdLocks') === null);
  yes('onActivate refuses no locked door itself: the server does, for everybody',
      src.indexOf('const shutTo = prop.buildingOf(doorDesc);') < 0 && !/prop\.mayPassCell\(/.test(src) &&
      /A LOCKED DOOR IS THE SERVER'S TO REFUSE \(#9062\)/.test(src));
  // What the storage block still refuses is a held building's chest, which
  // is its holder's locked or not (#9507), never claimed storage for its lock.
  const opened = liftFn('storageOpened') || '';
  yes('nor claimed storage: its lock is the server\'s too',
      !/only they open it/.test(src) && /return heldBuildingStorage\(actorId, refrId\);/.test(opened) &&
      (opened.match(/return '[^']+'/g) || []).length === 0);
  yes('the gamemode never tells the server to leave a lock to it', !/lockHeldByGamemode/.test(src));
  yes('a lock is read and turned through the server\'s isLocked',
      /mp\.get\(id, 'isLocked'\) === true/.test(src) && /mp\.set\(id, 'isLocked', !!on\)/.test(src));
}

/*
  ============================== A LOCK KEEPS PEOPLE OUT AND NEVER SHUTS THEM IN

  Entry 330, step 1, measured against doors.json on 24 September: 3,326 of
  the 4,891 doors stand inside their own building, in 812 of the 852
  buildings, and 124 more stand in a room, a cellar or a lodging, whose only
  road to open ground is through the building. A lock turns the ways in; the
  game keeps one lock for both halves of a teleport door, so the inside half
  locks with it, and the latch in setLock lets anybody at a way out unlock it.
*/
{
  // One house. Its front and back doors each have a half on the street and a
  // half in the hall, there is a bedroom door inside, and a cellar whose only
  // way out is the door up into the hall.
  const HOUSE = 'h:Test.esp', CELLAR = 'c:Test.esp';
  const BY = {
    'f0:Test.esp': HOUSE,   // front door, the half on the street
    'f1:Test.esp': HOUSE,   // front door, the half in the hall
    'b0:Test.esp': HOUSE,   // back door, the half in the yard
    'b1:Test.esp': HOUSE,   // back door, the half in the kitchen
    'r1:Test.esp': HOUSE,   // the bedroom door, inside
    'c0:Test.esp': CELLAR,  // down into the cellar, standing in the hall
    'c1:Test.esp': HOUSE    // up out of the cellar into the hall
  };
  const OUT = { 'f1:Test.esp': 1, 'b1:Test.esp': 1, 'r1:Test.esp': 1, 'c1:Test.esp': 1 };
  const ID = { 'f0:Test.esp': 0xf0, 'f1:Test.esp': 0xf1, 'b0:Test.esp': 0xb0,
               'b1:Test.esp': 0xb1, 'r1:Test.esp': 0x71, 'c0:Test.esp': 0xc0,
               'c1:Test.esp': 0xc1 };
  // The two halves of a teleport door are one lock (the engine's LockHolder).
  const PAIR = { 0xf0: 0xf0, 0xf1: 0xf0, 0xb0: 0xb0, 0xb1: 0xb0 };
  const HOLDER = 7, STRANGER = 9;

  const names = ['wayOut', 'mayPass', 'mayLock', 'collegeOpens', 'doorsOf', 'buildingOf', 'lockedNow', 'turnLock', 'waysIn',
                 'buildingLocked', 'lockBuilding', 'latchWaysOut', 'claimEnded'];
  const parts = names.map(liftFn);
  yes('the lock and access policy functions are in the gamemode: ' + names.filter((n, i) => !parts[i]).join(', '),
      parts.every(Boolean));

  function town(opts) {
    opts = opts || {};
    const claims = {};
    claims[HOUSE] = { by: HOLDER, name: 'Holder' };
    const lock = {};
    const latch = {};
    const said = [];
    const mp = standInEngine({
      get: function (id, k) {
        if (k !== 'isLocked') { return null; }
        return !!lock[PAIR[id] || id];
      },
      set: function (id, k, v) {
        if (typeof v !== 'boolean') { throw new Error('newValue must be boolean'); }
        if (opts.refuse === id) { throw new Error('refused'); }
        // The latch is the half's own (MpObjectReference::SetLockLatch); the lock the pair's.
        if (k === 'lockLatch') { latch[id] = v; return; }
        if (k !== 'isLocked') { throw new Error('no such property ' + k); }
        lock[PAIR[id] || id] = v;
      }
    });
    const api = new Function('mp', 'BUILDING_BY_DOOR', 'WAY_OUT', 'claims', 'holderOf', 'holdsKey',
      'holdsDeed', 'idOf', 'jailHoldOf', 'holdsMasterKey', 'nameOf', 'plog', 'noClaimRules', 'g',
      // No jail and no road to one in this town, so no guard passes (#5969):
      // game/tests/test-5969-jail-road.js holds that.
      // No faction's base in a tier copy here (#9587): test-8110-faction-legends.js holds that.
      // Nor any place with a claim rule (#9586).
      require('../../tests/no-hold-places')(src) + 'function cleared() { return noClaimRules; }\nvar doorIndex = null;\nfunction guardsPass() { return false; }\nfunction hallMoved() { }\nfunction isCopyBase() { return false; }\n' + parts.filter(Boolean).join('\n') +
      '\nreturn { mayPass: mayPass, mayLock: mayLock, waysIn: waysIn, buildingLocked: buildingLocked,' +
      ' lockBuilding: lockBuilding, claimEnded: claimEnded, lockedNow: lockedNow };')(
      mp, BY, OUT, claims,
      function (b) { return claims[b] || null; },
      function (actorId, b) { return actorId === 0x111 && b === HOUSE; },
      function () { return false; },
      function (d) { return ID[d] || 0; },
      function (d) { return opts.cell === d ? 'Whiterun' : null; },
      // 0x113 carries the house's working master key (#2254).
      function (actorId, b) { return actorId === 0x113 && b === HOUSE; },
      function () { return 'the house'; },
      function () { said.push([].slice.call(arguments).join(' ')); }, require('../../tests/no-claim-rules'), opts.g || {});
    api.lock = lock; api.latch = latch; api.said = said;
    return api;
  }
  function same(list, want) { return list.slice().sort().join(',') === want.slice().sort().join(','); }

  if (parts.every(Boolean)) {
    const T = town();
    yes('its ways in are the two doors in from outside, and only those',
        same(T.waysIn(HOUSE), ['f0:Test.esp', 'b0:Test.esp']));
    yes('the cellar door, which is its own building nobody holds, is not one of them',
        T.waysIn(HOUSE).indexOf('c0:Test.esp') === -1);
    yes('a house nobody has locked reads unlocked', T.buildingLocked(HOUSE) === false);
    yes('locking it turns both ways in, for everybody', T.lockBuilding(HOUSE, true) === true &&
        T.lockedNow('f0:Test.esp') && T.lockedNow('b0:Test.esp') && T.buildingLocked(HOUSE));
    yes('and the inside halves of those doors read locked with them, one lock each',
        T.lockedNow('f1:Test.esp') && T.lockedNow('b1:Test.esp'));
    yes('the bedroom door and the door up out of the cellar are never turned',
        !T.lockedNow('r1:Test.esp') && !T.lockedNow('c1:Test.esp'));
    yes('every way out is latched as it locks, so anybody inside walks out and it stays locked',
        Object.keys(T.latch).map(Number).sort().join(',') === [0xb1, 0xc1, 0xf1, 0x71].sort().join(',') &&
        Object.values(T.latch).every(Boolean) && !T.latch[0xf0] && !T.latch[0xb0]);
    yes('the holder, a key and a master key turn it; a stranger does not',
        T.mayPass(0x107, HOLDER, HOUSE) && T.mayPass(0x111, 11, HOUSE) && T.mayPass(0x113, 13, HOUSE) &&
        !T.mayPass(0x109, STRANGER, HOUSE));
    // The College's halls open to its members while the Archmage holds them (#10546).
    const M = town({ g: { __thornswoodCollegeOffice: { opens: function (pid, b, by) { return pid === 21 && b === HOUSE && by === HOLDER; } } } });
    yes('the College says who else may open and lock one of its halls, and nobody else does',
        M.mayPass(0x121, 21, HOUSE) && M.mayLock(0x121, 21, HOUSE) && !M.mayPass(0x109, STRANGER, HOUSE) &&
        !M.mayLock(0x109, STRANGER, HOUSE) && !T.mayPass(0x121, 21, HOUSE));
    yes('nobody turns the lock of a building nobody holds', !T.mayPass(0x107, HOLDER, 'x:Test.esp'));
    T.claimEnded(HOUSE);
    yes('a claim that ends unlocks its ways in', !T.buildingLocked(HOUSE) && !T.lockedNow('f1:Test.esp'));

    const R = town({ refuse: 0xb0 });
    yes('a lock the server will not turn says so', R.lockBuilding(HOUSE, true) === false);

    const J = town({ cell: 'f0:Test.esp' });
    yes('a cell door is never one of a building\'s ways in: a guard turns it (#502)',
        same(J.waysIn(HOUSE), ['b0:Test.esp']));
    const C = town({ cell: 'f1:Test.esp' });
    C.lockBuilding(HOUSE, true);
    yes('and a cell door is never latched: a cell shuts people in', !C.latch[0xf1] && C.latch[0xb1] === true);
  }

  // Nobody unlocks a building from inside without a key (Patrick, 14 Dec).
  const setLock = liftFn('setLock') || '';
  // Who may turn it is mayTurn: mayPass to unlock, mayLock (no jail-road guard) to lock.
  yes('setLock turns the lock only for somebody who may (mayTurn), from inside or out',
      /if \(!mayTurn\(actorId, profileId, building, on\)\)/.test(setLock) && !/latch|atWayOut/.test(setLock) &&
      liftFn('atWayOut') === null);
  const mayTurn = liftFn('mayTurn') || '';
  yes('and mayTurn is mayLock to lock and mayPass to unlock',
      /return on \? mayLock\(actorId, profileId, building\) : mayPass\(actorId, profileId, building\);/.test(mayTurn));

  // ------------------------------------------------ the table the server carries
  const wayM = /const WAY_OUT = (\{.*\});/.exec(src);
  const byM = /const BUILDING_BY_DOOR = (\{.*\});/.exec(src);
  const nameM = /const BUILDING_NAME = (\{.*\});/.exec(src);
  // The gamemode reads it from game/gamemode-tables (#5191).
  yes('WAY_OUT is generated into game/gamemode-tables and the gamemode reads it',
      !!wayM && fs.existsSync(require('../../tests/gamemode-tables.js').file('WAY_OUT')));
  let doorsJson = null;
  try { doorsJson = JSON.parse(fs.readFileSync(path.join(REPO_DIR, 'game', 'data', 'doors.json'), 'utf8')); }
  catch (e) { doorsJson = null; }
  yes('doors.json is readable', !!doorsJson);
  if (wayM && byM && nameM && doorsJson) {
    const WAY = JSON.parse(wayM[1]), ALL = JSON.parse(byM[1]), NAME = JSON.parse(nameM[1]);
    const placed = doorsJson.doors, cells = doorsJson.cells;
    let stray = 0;
    for (const d in WAY) { if (!Object.prototype.hasOwnProperty.call(ALL, d)) { stray++; } }
    yes('every way out is a door of a building the server knows', stray === 0);

    let inside = 0, insideMissed = 0, street = 0, streetOut = 0;
    const streetDoors = [];
    for (const d in ALL) {
      const r = placed[d];
      if (!r) { continue; }
      if (r.cell === ALL[d]) { inside++; if (!WAY[d]) { insideMissed++; } }
      const c = cells[r.cell];
      if (c && !c.interior) { street++; streetDoors.push(d); if (WAY[d]) { streetOut++; } }
    }
    yes('every door standing inside its own building is a way out (' + inside + ' of them)',
        inside > 3000 && insideMissed === 0);
    if (!Object.hasOwn(doorsJson, 'sites')) {
      yes('and not one of the ' + street + ' doors on open ground is, so a lock still keeps people out',
          street > 900 && streetOut === 0);
    } else {
      const sites = doorsJson.sites || {};
      // These established paired gates retain their exact entry/exit sides.
      const townSides = {
        '1b1f1:Skyrim.esm': ['gate:whiterun-main', false],
        '1b1f3:Skyrim.esm': ['gate:whiterun-main', true],
        '42283:Skyrim.esm': ['gate:riften-main', true],
        '42284:Skyrim.esm': ['gate:riften-main', false],
        '42285:Skyrim.esm': ['gate:riften-main', true],
        '42286:Skyrim.esm': ['gate:riften-main', false],
      };
      const gates = { count: 0, shut: 0 }, inner = { count: 0, missed: 0 };
      const OPEN = ['3c:Skyrim.esm', '800:Dragonborn.esm'];
      let ingress = 0, ingressOut = 0;
      for (const d of streetDoors) {
        const site = sites[ALL[d]], town = townSides[d];
        if (town && ALL[d] === town[0]) { continue; }
        if (!site || (site.kind !== 'exterior-gateway' && site.kind !== 'standalone')) {
          ingress++;
          if (WAY[d]) { ingressOut++; }
          continue;
        }
        // The leaf of a gate inside a city's walls is a way out, and every other leaf locks (#9586).
        const far = placed[placed[d].to], at = r => cells[r.cell].world;
        if (site.kind === 'exterior-gateway' && !OPEN.includes(at(placed[d])) && OPEN.includes(at(far))) {
          inner.count++;
          if (!WAY[d]) { inner.missed++; }
        } else {
          gates.count++;
          if (WAY[d]) { gates.shut++; }
        }
      }
      yes('established exterior ingress keeps its locks (' + ingress + ' doors)', ingress > 900 && ingressOut === 0);
      yes('a gate locks, whoever holds it (' + gates.count + ' leaves)', gates.count > 400 && gates.shut === 0);
      yes('and its leaf inside a city is a way out (' + inner.count + ')', inner.count >= 10 && inner.missed === 0);
      yes('all six established town-gate leaves keep their exact entry/exit sides',
          Object.entries(townSides).every(([d, side]) => streetDoors.includes(d) && ALL[d] === side[0] &&
            sites[side[0]]?.kind === 'established-gateway' && !!WAY[d] === side[1]));
    }

    // A Hearthfire cellar, where a guest is most likely to be when the holder
    // locks up, and the Winking Skeever's lower cellar, two rooms down.
    function cellNamed(n) {
      for (const c in cells) { if (cells[c].name === n) { return c; } }
      return null;
    }
    function upOutOf(room, into) {
      for (const d in ALL) {
        if (placed[d] && placed[d].cell === room && NAME[ALL[d]] === into) { return d; }
      }
      return null;
    }
    const windstad = upOutOf(cellNamed('Windstad Manor, Cellar'), 'Windstad Manor');
    yes('the door up out of Windstad Manor\'s cellar is a way out', !!windstad && !!WAY[windstad]);
    const lower = upOutOf(cellNamed('Winking Skeever Lower Cellar'), 'Winking Skeever Cellar');
    const upper = upOutOf(cellNamed('Winking Skeever Cellar'), 'The Winking Skeever');
    yes('and both doors up out of the Winking Skeever\'s cellars',
        !!lower && !!WAY[lower] && !!upper && !!WAY[upper]);
  }
}

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
