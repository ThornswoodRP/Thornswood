'use strict';
/*
  test-10246-place-names.js

      node game/tests/test-10246-place-names.js

  #10246. Patrick, 23 December 2026: "the locations are always off and it says
  tamriel when I am clearly in Whitrun maybe that will also help with the
  respawns so we respawn in the right place". The name of a place and the hold
  a death there wakes in are both read from groundOf now, by the square of
  ground, out of the PLACES table scripts/dev/Build-PlaceTable.py builds.

    B   the builder's cases pass (tests/place-table-cases.py)
    N   a place in words, by the character roster block's own function
    W   the hold a death wakes in, by resolveArrival
    C   everything that says where somebody or something stands gives the
        position with the worldspace, for without it nobody can tell

  The functions are sliced out of game/gamemode.js and run on small tables made
  here, so the check needs no built tables. The game's own ground is held to
  the real table in test-1909-own-worlds.js. GAMEMODE=<path> runs it against
  another copy, which is how it was shown to fail on main.

  Read only.
*/
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const ROOT = path.join(__dirname, '..', '..');
const gm = fs.readFileSync(process.env.GAMEMODE || path.join(ROOT, 'game', 'gamemode.js'), 'utf8').split('\r').join('');

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}
function is(what, got, want) { yes(what + ' (' + JSON.stringify(got) + ')', got === want); }

function python(args) {
  for (const exe of ['python', 'py', 'python3']) {
    const p = spawnSync(exe, args, { encoding: 'utf8', maxBuffer: 1 << 24 });
    if (!p.error) { return p; }
  }
  return null;
}
const run = python([path.join(ROOT, 'tests', 'place-table-cases.py')]);
yes('B the place table cases pass (python tests/place-table-cases.py)', !!run && run.status === 0);
if (run) { console.log(run.stdout + run.stderr); } else { console.log('no python here'); }

function slice(from, to) {
  const a = gm.indexOf(from), b = a < 0 ? -1 : gm.indexOf(to, a);
  return a < 0 || b < 0 ? '' : gm.slice(a, b);
}
const arrival = slice('\nfunction dist2(', '\nfunction ensureProperties(');
const naming = slice('\n  var buildingNames = null;', '\n  /*\n    Into a file beside it');
yes('the respawn functions and the place names are sliced out of gamemode.js', !!arrival && !!naming);

const TAMRIEL = '3c:Skyrim.esm', SOLSTHEIM = '800:Dragonborn.esm', WHITERUN_WORLD = '1a26f:Skyrim.esm', CAIRN = '1408:Dawnguard.esm';
const slot = (cell) => ({ temple: { cell: cell, desc: cell, pos: [0, 0, 0], rot: [0, 0, 0] } });
const DATA = {
  holds: {}, holdToDestination: { WhiterunHoldLocation: 'whiterun', RiftHoldLocation: 'riften' },
  cellToHold: { 'mare:Skyrim.esm': 'WhiterunHoldLocation' },
  // Where the game has them: Morthal is nearer to Rorikstead than Whiterun is.
  capitals: { WhiterunHoldLocation: { town: 'Whiterun', pos: [23280, -3368] }, RiftHoldLocation: { town: 'Riften', pos: [173000, -95000] },
              HjaalmarchHoldLocation: { town: 'Morthal', pos: [-40000, 68000] } },
  destinations: { whiterun: slot('whiterun-temple'), riften: slot('riften-temple') },
  ownWorlds: { [SOLSTHEIM]: [], [CAIRN]: [] }
};
const HOLDS = ['DLC2SolstheimLocation', 'RiftHoldLocation', 'WhiterunHoldLocation', 'WinterholdHoldLocation'];
const NAMES = ['Whiterun', 'Rorikstead', 'Raven Rock', 'Solstheim', 'Soul Cairn', 'Winterhold', 'Shrine of Azura', 'Dayspring Cave', 'The Old Name'];
const PLACES = {
  names: NAMES, holds: HOLDS,
  grounds: {
    [TAMRIEL]: { name: '', at: null, squares: {
      '4,-3': [0, 2], '5,-4': [0, 2], '-20,1': [1, 2], '1,1': [-1, 2], '42,-24': [-1, 1], '27,27': [5, 3], '30,30': [6, -1] } },
    [WHITERUN_WORLD]: { name: 'Whiterun', at: [0, 2], squares: {} },
    [SOLSTHEIM]: { name: 'Solstheim', at: [3, 0], squares: { '7,9': [2, 0] } },
    [CAIRN]: { name: 'Soul Cairn', at: [4, -1], squares: {} }
  },
  rooms: { 'mare:Skyrim.esm': [8, 2], '5678:Dawnguard.esm': [7, 1] }
};
const parts = new Function('DATA', 'PLACES', 'WORLDSPACES', 'PREFER_SLOT', 'FALLBACK_DESTINATION', 'BUILDING_NAME',
  arrival + '\n' + naming + '\nreturn { placeName: placeName, resolveArrival: resolveArrival, nextCameIn: nextCameIn };')(
  DATA, PLACES, new Set([TAMRIEL, WHITERUN_WORLD, SOLSTHEIM, CAIRN]), 'temple', 'whiterun', { 'mare:Skyrim.esm': 'The Bannered Mare' });
const name = parts.placeName;

// Where Patrick's character stood on 23 December, in the Dev server's log.
is('N1 at Whiterun\'s stables it says Whiterun', name(TAMRIEL, [18768, -12107, -4000]), 'Whiterun, Whiterun Hold');
is('N2 inside its walls, a worldspace of its own, the same', name(WHITERUN_WORLD, [18768, -7000, 0]), 'Whiterun, Whiterun Hold');
is('N3 ground that is only the hold\'s is the hold', name(TAMRIEL, [5000, 5000, 0]), 'Whiterun Hold');
is('N4 the wild is the hold of the nearest place', name(TAMRIEL, [160000, -90000, 0]), 'The Rift');
is('N5 a town that shares its hold\'s name is said once', name(TAMRIEL, [27 * 4096 + 5, 27 * 4096 + 5, 0]), 'Winterhold');
is('N6 a place the game gives to no hold is in the nearest one\'s', name(TAMRIEL, [30 * 4096 + 5, 30 * 4096 + 5, 0]), 'Shrine of Azura, Winterhold');
is('N7 Raven Rock is on Solstheim', name(SOLSTHEIM, [7 * 4096 + 5, 9 * 4096 + 5, 0]), 'Raven Rock, Solstheim');
is('N8 and open ground there is Solstheim', name(SOLSTHEIM, [0, 0, 0]), 'Solstheim');
is('N9 a world in no hold is its own name, with no hold of Skyrim\'s', name(CAIRN, [18768, -12107, 0]), 'Soul Cairn');
is('N10 a building that can be claimed goes by the name on its claim', name('mare:Skyrim.esm', [0, 0, 0]), 'The Bannered Mare, Whiterun Hold');
is('N11 any other room by its own', name('5678:Dawnguard.esm', [0, 0, 0]), 'Dayspring Cave, The Rift');
is('N12 with no position nothing is made up', name(TAMRIEL), '');

const wake = (desc, pos, cameIn) => parts.resolveArrival({ desc: desc, pos: pos, cameIn: cameIn });
let w = wake(TAMRIEL, [20935, -13906, 0]);
yes('W1 a death where Patrick died outside Whiterun wakes in Whiterun (' + w.cell + ', ' + w.via + ')', w.cell === 'whiterun-temple' && w.via === 'location');
w = wake(TAMRIEL, [-20 * 4096 + 5, 4096 + 5, 0]);
yes('W2 a death at Rorikstead, nearer Morthal, wakes in Whiterun (' + w.hold + ', ' + w.via + ')', w.hold === 'WhiterunHoldLocation' && w.cell === 'whiterun-temple');
w = wake(TAMRIEL, [160000, -90000, 0]);
yes('W3 a death in the wild wakes by the nearest place\'s hold, and the log says so (' + w.hold + ', ' + w.via + ')', w.hold === 'RiftHoldLocation' && w.via === 'nearest-place');
is('W4 the hold somebody was last in is the ground\'s too', parts.nextCameIn(null, 'door', { desc: TAMRIEL, pos: [-20 * 4096 + 5, 4096 + 5, 0] }).lastHold, 'WhiterunHoldLocation');

// Every call of the naming function, by the name it is held under in its block.
const calls = gm.split('\n').filter((l) => /__thornswoodPlaceName\(/.test(l) || /\bf\(mp\.get\(\w+, 'worldOrCellDesc'\)/.test(l));
const bare = calls.filter((l) => !/__thornswoodPlaceName\((cell, ?pos|c)\)/.test(l) && !/'worldOrCellDesc'\), mp\.get\(\w+, 'pos'\)\)/.test(l));
yes('C1 every place named for a person carries where they stand (' + calls.length + ' calls)' + bare.map((l) => '\n      ' + l.trim()).join(''),
  calls.length >= 4 && bare.length === 0);
const storage = gm.split('\n').filter((l) => /[^n] storagePlace\(/.test(l) && !/function storagePlace/.test(l));
yes('C2 and every place a chest or a board is named by carries where it stands (' + storage.length + ')',
  storage.length >= 5 && storage.every((l) => /storagePlace\([^;]*, (at\.pos|containerPos\(\w+\)|boards\[\w+\]\.pos|mp\.get\(actorId, 'pos'\))\)/.test(l)));

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
