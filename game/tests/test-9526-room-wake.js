// test-9526-room-wake.js
//
//     node game/tests/test-9526-room-wake.js
//
// #9526: a death in a room DATA.cellToHold does not map woke in Whiterun's
// temple whatever hold it was in. resolveArrival measured the room's own
// numbers against the nine capitals, and a room's numbers sit near the middle
// of the map, nearest Whiterun's. Such a room is now in the hold the person
// was last in (the door they came in by wrote it, lastHold).
//
// resolveArrival and its helpers are sliced out of game/gamemode.js and run on
// a small DATA made here, so the check needs no built tables. GAMEMODE=<path>
// runs it against another copy, which is how it was shown to fail on main.
//
// Read only.
'use strict';
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..', '..');
const GM = process.env.GAMEMODE || path.join(ROOT, 'game', 'gamemode.js');
const gm = fs.readFileSync(GM, 'utf8').split(String.fromCharCode(13)).join('');

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}

const a = gm.indexOf('\nfunction dist2(');
const b = a < 0 ? -1 : gm.indexOf('\nfunction ensureProperties(', a);
yes('resolveArrival and the helpers it calls are sliced out of gamemode.js', a >= 0 && b > a);
// Nothing more can run without the slice; the check above has already failed.
if (a >= 0 && b > a) {
const src = gm.slice(a, b);

// The capitals and doors where the game has them (game/data/data.json), two
// holds of the nine, a mapped room, and the temples the wakes land at.
const TAMRIEL = '3c:Skyrim.esm';
const slot = function (cell) { return { temple: { cell: cell, desc: cell, pos: [0, 0, 0], rot: [0, 0, 0] } }; };
const DATA = {
  holds: { WhiterunHoldLocation: { crimeFaction: 'w' }, RiftHoldLocation: { crimeFaction: 'r' } },
  holdToDestination: { WhiterunHoldLocation: 'whiterun', RiftHoldLocation: 'riften' },
  cellToHold: { '165a7:Skyrim.esm': 'WhiterunHoldLocation' },
  capitals: {
    WhiterunHoldLocation: { town: 'Whiterun', pos: [23280, -3368] },
    RiftHoldLocation: { town: 'Riften', pos: [173000, -95000] }
  },
  destinations: { whiterun: slot('whiterun-temple'), riften: slot('riften-temple') },
  ownWorlds: {}
};
// One square of ground in each hold, and a Dawnguard room with a hold of its
// own (#10246): the rest of the ground is the wild.
const HOLDS = ['RiftHoldLocation', 'WhiterunHoldLocation'];
const PLACES = {
  names: ['Riften', 'Rorikstead', 'Dayspring Cave'], holds: HOLDS,
  grounds: { [TAMRIEL]: { name: '', at: null, squares: { '41,-23': [0, 0], '-20,6': [1, 1] } } },
  rooms: { '5678:Dawnguard.esm': [2, 0] }
};
const resolveArrival = new Function('DATA', 'PLACES', 'WORLDSPACES', 'PREFER_SLOT', 'FALLBACK_DESTINATION',
  src + '\nreturn resolveArrival;')(DATA, PLACES, new Set([TAMRIEL]), 'temple', 'whiterun');

// A cave of Dawnguard.esm off Riften's road: a room no table maps, at its own numbers.
const CAVE = '1234:Dawnguard.esm';
const inRift = { lastHold: 'RiftHoldLocation', world: '', hold: null, door: '' };
const w1 = resolveArrival({ desc: CAVE, pos: [512, -1024, 0], cameIn: inRift });
yes('a death in a room no table maps, come into from the Rift, wakes at Riften\'s temple (' +
    w1.cell + ', ' + w1.hold + ', ' + w1.via + ')',
    w1.destination === 'riften' && w1.hold === 'RiftHoldLocation' && w1.via === 'last-hold');

const w2 = resolveArrival({ desc: CAVE, pos: [512, -1024, 0], cameIn: null });
yes('with no hold written down it is the fallback temple, and no hold is made up from the room\'s numbers (' +
    w2.via + ', ' + w2.reason + ', ' + w2.hold + ')',
    w2.via === 'unmapped-interior' && w2.destination === 'whiterun' && w2.reason === 'fallback' && w2.hold === null);

const w5 = resolveArrival({ desc: '5678:Dawnguard.esm', pos: [512, -1024, 0], cameIn: { lastHold: 'WhiterunHoldLocation' } });
yes('a room of another plugin is in the hold its own location names, whatever was last written (' + w5.hold + ', ' + w5.via + ')',
    w5.hold === 'RiftHoldLocation' && w5.via === 'cell' && w5.destination === 'riften');

const w3 = resolveArrival({ desc: '165a7:Skyrim.esm', pos: [1056, 254, 63], cameIn: inRift });
yes('a room the table maps is still its own hold, whatever was last written (' + w3.hold + ', ' + w3.via + ')',
    w3.hold === 'WhiterunHoldLocation' && w3.via === 'cell');

const w4 = resolveArrival({ desc: TAMRIEL, pos: [172000, -94000, 0], cameIn: { lastHold: 'WhiterunHoldLocation' } });
yes('out of doors it is the hold whose ground they fell on, not the hold last written (' +
    w4.hold + ', ' + w4.via + ')', w4.hold === 'RiftHoldLocation' && w4.via === 'location');

yes('the death log line names the door record for a room woken by the last hold',
    /\^\(came-in-by\|own-world-no-\|last-hold\)/.test(gm));

}

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
