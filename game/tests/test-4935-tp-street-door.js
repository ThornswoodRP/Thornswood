'use strict';
/*
  test-4935-tp-street-door.js

      node game/tests/test-4935-tp-street-door.js

  #4935. /tp to a building tried only the first six doors listed for it and
  fell back to a door inside when none of those six stood on the street. For
  26 buildings with more doors, Hjerim among them, that landed inside; a room
  reached only from inside another building (the Bannered Mare Cellar) landed
  inside the building around it. A lock only works at the doors, so a locked
  house could be entered that way with no key.

    D  a building whose first six doors stand inside still lands at its street
       door, the seventh or later
    R  a room reached only from inside another building lands at that
       building's street door, and says so
    L  a building with no street door anywhere lands inside only for somebody
       who may pass its doors: refused with why when locked to them, let in
       when it is not, and when no property block runs no door is locked
    S  staff moving somebody else ask about the person moved, not themselves

  The real /tp lookup block, out of the built game/gamemode.js, over a small
  made-up world. Read only.
*/
const fs = require('fs');
const path = require('path');

let pass = 0, fail = 0;
function yes(what, ok) { if (ok) { pass++; console.log('PASS  ' + what); } else { fail++; console.log('FAIL  ' + what); } }

const src = fs.readFileSync(path.join(__dirname, '..', '..', 'game', 'gamemode.js'), 'utf8').replace(/\r\n/g, '\n');
const STREET = '3c:Skyrim.esm';
const HJERIM = '1a01:Y.esp', MARE = '1a02:Y.esp', CELLAR = '1a03:Y.esp', VAULT = '1a04:Y.esp';
const NAME = {};
NAME[HJERIM] = 'Hjerim'; NAME[MARE] = 'The Bannered Mare'; NAME[CELLAR] = 'Bannered Mare Cellar'; NAME[VAULT] = 'Sealed Vault';

// door descriptor -> [the building it leads into, the cell it stands in]
const DOORS = {};
let n = 0x100;
function door(into, standsIn) { const d = (n++).toString(16) + ':Y.esp'; DOORS[d] = [into, standsIn]; return d; }
for (let i = 0; i < 7; i++) { door(HJERIM, HJERIM); }   // seven inside first
const HJERIM_STREET = door(HJERIM, STREET);               // the eighth is the street door
door(MARE, MARE); const MARE_STREET = door(MARE, STREET);
door(CELLAR, CELLAR); door(CELLAR, MARE);                 // the cellar is only reached from inside the Mare
door(VAULT, VAULT); door(VAULT, VAULT);                   // no street anywhere
const BYDOOR = {};
const IDS = {};
Object.keys(DOORS).forEach(function (d, i) { BYDOOR[d] = DOORS[d][0]; IDS[d] = 0xff100000 + i; });
const BY_ID = {};
Object.keys(IDS).forEach(function (d) { BY_ID[IDS[d]] = d; });
// The spot in front of a door, out of the teleport of the door it pairs with
// (#8306), and where its mesh stands, which /tp must never land on.
function posOf(d) { return [Number(parseInt(d, 16)), 1, 2]; }
function meshOf(d) { return [Number(parseInt(d, 16)), 900, 900]; }
// Every door pairs with a door on its far side, whose teleport leads back to it.
const PAIR = 0x8000;
const RECORDS = {};
function xtel(to, pos) {
  const v = new DataView(new ArrayBuffer(32));
  v.setUint32(0, to, true);
  for (let i = 0; i < 3; i++) { v.setFloat32(4 + 4 * i, pos[i], true); }
  return { type: 'REFR', fields: [{ type: 'XTEL', data: new Uint8Array(v.buffer) }] };
}
Object.keys(IDS).forEach(function (d) {
  RECORDS[IDS[d]] = xtel(IDS[d] + PAIR, [0, 0, 0]);
  RECORDS[IDS[d] + PAIR] = xtel(IDS[d], posOf(d));
});

function rig(globals) {
  // The teleport block's places() is the last one before its round1(v): the
  // dungeon rumours (#8113) have a places() of their own earlier in the file.
  const b = src.indexOf('\n  function round1(v)');
  const a = b >= 0 ? src.lastIndexOf('  function places() {', b) : -1;
  if (a < 0 || b < 0) { return null; }
  const fn = new Function(
    'PASSAGES', 'HALL', 'BUILDING_BY_DOOR', 'BUILDING_NAME', 'BUILDING_CODE', 'DATA', 'g', 'idOf', 'mp', 'log', 'Object', 'String',
    src.slice(a, b) + '\nreturn { findPlace: findPlace };');
  return fn({}, { desc: 'hall:Y.esp', pos: [0, 0, 0], rot: [0, 0, 0] }, BYDOOR, NAME, {}, { cellToHold: {}, capitals: {} },
    globals || {}, function (d) { return IDS[d] || 0; },
    { lookupEspmRecordById: function (id) {
        const rec = RECORDS[id];
        if (!rec) { throw new Error('no record'); }
        return { record: rec, toGlobalRecordId: function (x) { return x; } };
      },
      get: function (id, key) {
        const d = BY_ID[id];
        if (!d) { throw new Error('no reference'); }
        if (key === 'pos') { return meshOf(d); }
        if (key === 'worldOrCellDesc') { return DOORS[d][1]; }
        return undefined;
      } },
    function () { }, Object, String);
}

const ALICE = 0xff000a01, ALICE_PID = 5001;
try {
  const api = rig();
  yes('the /tp lookup block runs over the made-up world', !!api);

  // ================================================================== D
  const h = api.findPlace('hjerim', ALICE, ALICE_PID);
  yes('D1 Hjerim, whose first seven doors stand inside, lands at its street door (' + JSON.stringify(h.where || h.why) + ')',
      !!h.where && h.where.desc === STREET && JSON.stringify(h.where.pos) === JSON.stringify(posOf(HJERIM_STREET)) && h.where.town === 'Hjerim');

  // ================================================================== R
  const c = api.findPlace('bannered mare cellar', ALICE, ALICE_PID);
  yes('R1 the cellar, reached only from inside the Mare, lands at the Mare\'s street door (' + JSON.stringify(c.where || c.why) + ')',
      !!c.where && c.where.desc === STREET && JSON.stringify(c.where.pos) === JSON.stringify(posOf(MARE_STREET)));
  yes('R2 and says it is the door of the building around it',
      !!c.where && c.where.town === 'Bannered Mare Cellar, at the door of The Bannered Mare');

  // ================================================================== L
  const asked = [];
  const lockedTo = rig({ __thornswoodProperty: { mayPass: function (actor, pid, building) { asked.push([actor, pid, building]); return false; } } });
  const v = lockedTo.findPlace('sealed vault', ALICE, ALICE_PID);
  yes('L1 a building with no street door, locked to them, is refused with why (' + JSON.stringify(v) + ')',
      !v.where && /no door to the street the server can find, and it is locked to you/.test(v.why || ''));
  yes('L2 and the lock was asked about that person and that building',
      asked.length > 0 && asked.every(function (q) { return q[0] === ALICE && q[1] === ALICE_PID && q[2] === VAULT; }));
  const open = rig({ __thornswoodProperty: { mayPass: function () { return true; } } }).findPlace('sealed vault', ALICE, ALICE_PID);
  yes('L3 somebody who may pass its doors lands inside it', !!open.where && open.where.desc === VAULT);
  const none = api.findPlace('sealed vault', ALICE, ALICE_PID);
  yes('L4 with no property block running no door is locked, so it lands inside', !!none.where && none.where.desc === VAULT);
  const throwing = rig({ __thornswoodProperty: { mayPass: function () { throw new Error('unreadable'); } } }).findPlace('sealed vault', ALICE, ALICE_PID);
  yes('L5 a lock that cannot be read is not walked past', !throwing.where && !!throwing.why);
  const street = rig({ __thornswoodProperty: { mayPass: function () { return false; } } }).findPlace('hjerim', ALICE, ALICE_PID);
  yes('L6 a street door is used whatever the lock, since the lock is at that door', !!street.where && street.where.desc === STREET);

  // ================================================================== S
  const staff = src.slice(src.indexOf('// tp: another person first'), src.indexOf("record('tp', pid"));
  yes('S1 staff moving somebody ask about the person moved',
      /look\.findPlace\(lower\(a\.to\), them\.actorId, them\.pid\)/.test(staff));
  const own = src.slice(src.indexOf("word === '/tp'"), src.indexOf("log('command: /tp'"));
  yes('S2 and /tp asks about the person typing it', /findPlace\(wanted, actorId, profileId\)/.test(own));
} catch (e) {
  yes('the harness ran to the end: ' + (e && e.stack || e), false);
}
console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
