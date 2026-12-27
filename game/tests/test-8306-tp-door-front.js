'use strict';
/*
  test-8306-tp-door-front.js

      node game/tests/test-8306-tp-door-front.js

  #8306. /tp to a building put the person on the door reference's own
  position, the middle of its mesh, so they stood in the wall of the doorway
  (Arnleif and Sons in Markarth, on Dev on 29 Nov). The spot in front of a
  door is the one the game puts somebody on who walks out through its pair:
  the teleport (XTEL) carried by the door it leads to.

    F  a building lands on the spot its street door's pair carries, facing
       the way that teleport faces, in the street's cell, and never on the
       door's own position
    P  a door whose pair does not lead back to it is not stood at; another
       door that pairs is used, and with none the reply says why
    N  a door with no teleport, or whose record cannot be read, is never
       stood in: a place with only those is refused with why
    S  the /tp door lookup reads no door's position at all

  The real /tp lookup block, out of the built game/gamemode.js, over a small
  made-up world. Read only.
*/
const fs = require('fs');
const path = require('path');
const standInEngine = require('../../tests/stand-in-engine');

let pass = 0, fail = 0;
function yes(what, ok) { if (ok) { pass++; console.log('PASS  ' + what); } else { fail++; console.log('FAIL  ' + what); } }

const src = fs.readFileSync(path.join(__dirname, '..', '..', 'game', 'gamemode.js'), 'utf8').replace(/\r\n/g, '\n');
const STREET = '3c:Skyrim.esm';
const SHOP = '1b01:Y.esp', HOUSE = '1b02:Y.esp', SHED = '1b03:Y.esp', LOST = '1b04:Y.esp';
const NAME = {};
NAME[SHOP] = 'Arnleif and Sons Trading Company'; NAME[HOUSE] = 'Crooked House';
NAME[SHED] = 'Garden Shed'; NAME[LOST] = 'Lost Records Hall';

/*
  A door: its descriptor, its id, the cell it stands in, where its mesh is,
  and its record. A load door's record carries a teleport to its pair, and
  the pair's teleport carries the spot in front of it.
*/
const BYDOOR = {}, IDS = {}, CELL = {}, POS = {}, RECORDS = {};
let n = 0x200;
function xtel(to, pos, rotRadians) {
  const v = new DataView(new ArrayBuffer(32));
  v.setUint32(0, to, true);
  for (let i = 0; i < 3; i++) { v.setFloat32(4 + 4 * i, pos[i], true); }
  for (let i = 0; i < 3; i++) { v.setFloat32(16 + 4 * i, rotRadians[i], true); }
  return { type: 'REFR', fields: [{ type: 'EDID', data: new Uint8Array(1) }, { type: 'XTEL', data: new Uint8Array(v.buffer) }] };
}
function door(into, standsIn, pos) {
  const d = (n++).toString(16) + ':Y.esp';
  BYDOOR[d] = into; IDS[d] = 0xff200000 + n; CELL[d] = standsIn; POS[d] = pos;
  return d;
}
function pairUp(outer, inner, inFrontOfOuter, facing, inFrontOfInner) {
  RECORDS[IDS[outer]] = xtel(IDS[inner], inFrontOfInner || [0, -50, 0], [0, 0, 0]);
  RECORDS[IDS[inner]] = xtel(IDS[outer], inFrontOfOuter, [0, 0, facing]);
}

// The shop: its street door's mesh at (1000, 2000, 300); the game's spot
// 128 units out in front of it, facing away from the door.
const SHOP_STREET = door(SHOP, STREET, [1000, 2000, 300]);
const SHOP_IN = door(SHOP, SHOP, [0, 0, 0]);
pairUp(SHOP_STREET, SHOP_IN, [1000, 1872, 256], Math.PI);

// The house: its first street door's pair leads somewhere else, so it is
// not a door to stand at; its second pairs properly.
const HOUSE_BROKEN = door(HOUSE, STREET, [5000, 5000, 0]);
const HOUSE_BROKEN_IN = door(HOUSE, HOUSE, [0, 0, 0]);
RECORDS[IDS[HOUSE_BROKEN]] = xtel(IDS[HOUSE_BROKEN_IN], [0, 0, 0], [0, 0, 0]);
RECORDS[IDS[HOUSE_BROKEN_IN]] = xtel(IDS[SHOP_STREET], [9, 9, 9], [0, 0, 0]);
const HOUSE_STREET = door(HOUSE, STREET, [6000, 6000, 0]);
const HOUSE_IN = door(HOUSE, HOUSE, [0, 0, 0]);
pairUp(HOUSE_STREET, HOUSE_IN, [6000, 6100, 0], Math.PI / 2);

// The shed: one door with no teleport at all.
const SHED_DOOR = door(SHED, STREET, [7000, 7000, 0]);
RECORDS[IDS[SHED_DOOR]] = { type: 'REFR', fields: [{ type: 'EDID', data: new Uint8Array(1) }] };

// The hall: a door whose record the server cannot read.
door(LOST, STREET, [8000, 8000, 0]);

const BY_ID = {};
Object.keys(IDS).forEach(function (d) { BY_ID[IDS[d]] = d; });

const posReads = [];
function rig() {
  // The teleport block's lookup: its places() is the last one before its
  // round1(). Other blocks have a places() of their own (the dungeon
  // rumours, #8113), so the first one in the file is not always teleport's.
  const b = src.indexOf('\n  function round1(v)');
  const a = b >= 0 ? src.lastIndexOf('  function places() {', b) : -1;
  if (a < 0 || b < 0) { return null; }
  const fn = new Function(
    'PASSAGES', 'HALL', 'BUILDING_BY_DOOR', 'BUILDING_NAME', 'BUILDING_CODE', 'DATA', 'g', 'idOf', 'mp', 'log', 'Object', 'String',
    src.slice(a, b) + '\nreturn { findPlace: findPlace };');
  // No site in this fixture has a code (#8931), so none goes after a name.
  return fn({}, { desc: 'hall:Y.esp', pos: [0, 0, 0], rot: [0, 0, 0] }, BYDOOR, NAME, {}, { cellToHold: {}, capitals: {} },
    {}, function (d) { return IDS[d] || 0; },
    standInEngine({
      lookupEspmRecordById: function (id) {
        const rec = RECORDS[id];
        if (!rec) { throw new Error('no record'); }
        return { record: rec, toGlobalRecordId: function (x) { return x; } };
      },
      get: function (id, key) {
        const d = BY_ID[id];
        if (!d) { throw new Error('no reference'); }
        if (key === 'pos') { posReads.push(d); return POS[d].slice(); }
        if (key === 'worldOrCellDesc') { return CELL[d]; }
        return undefined;
      }
    }),
    function () { }, Object, String);
}

function near(a, b) { return Array.isArray(a) && a.length === 3 && a.every(function (v, i) { return Math.abs(v - b[i]) < 0.01; }); }

try {
  const api = rig();
  yes('the /tp lookup block runs over the made-up world', !!api);

  // ================================================================== F
  const s = api.findPlace('arnleif and sons trading company', 1, 1);
  yes('F1 the shop lands on the spot its street door\'s pair carries (' + JSON.stringify(s.where || s.why) + ')',
      !!s.where && near(s.where.pos, [1000, 1872, 256]));
  yes('F2 not on the door\'s own position', !!s.where && !near(s.where.pos, POS[SHOP_STREET]));
  yes('F3 facing the way the game faces somebody walking out (180 degrees)',
      !!s.where && Math.abs(s.where.rot[2] - 180) < 0.01);
  yes('F4 in the street\'s cell, under the shop\'s name',
      !!s.where && s.where.desc === STREET && s.where.town === NAME[SHOP]);

  // ================================================================== P
  const h = api.findPlace('crooked house', 1, 1);
  yes('P1 a door whose pair leads elsewhere is passed over for one that pairs (' + JSON.stringify(h.where || h.why) + ')',
      !!h.where && near(h.where.pos, [6000, 6100, 0]) && Math.abs(h.where.rot[2] - 90) < 0.01);
  yes('P2 and the broken pair\'s spot is never used', !!h.where && !near(h.where.pos, [9, 9, 9]));

  // ================================================================== N
  const shed = api.findPlace('garden shed', 1, 1);
  yes('N1 a place whose only door has no teleport is refused, not stood in (' + JSON.stringify(shed) + ')',
      !shed.where && /no door the game walks anybody through/.test(shed.why || ''));
  const lost = api.findPlace('lost records hall', 1, 1);
  yes('N2 a door whose record cannot be read is not stood in (' + JSON.stringify(lost) + ')',
      !lost.where && !!lost.why);

  // ================================================================== S
  yes('S1 no door\'s position was read to place anybody (' + posReads.join(', ') + ')', posReads.length === 0);
  const a = src.indexOf('  function doorAt(doorDesc) {');
  const body = a >= 0 ? src.slice(a, src.indexOf('\n  }\n', a)) : '';
  yes('S2 the door lookup in the built gamemode reads no position', !!body && body.indexOf("'pos'") === -1);
} catch (e) {
  yes('the harness ran to the end: ' + (e && e.stack || e), false);
}
console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
