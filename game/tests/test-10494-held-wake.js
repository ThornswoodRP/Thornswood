// test-10494-held-wake.js
//
//     node game/tests/test-10494-held-wake.js
//
// #10494: nobody wakes in a city a world event holds. The wake after a death
// and the temple /stuck picks asked no event, so a death in Falkreath Hold
// woke in the Hall of the Dead of a town full of the undead that hold it.
//
// resolveArrival and its helpers, and the /stuck block's nearestTemple, are
// sliced out of game/gamemode.js and run on the real game/data/data.json, with
// a stand-in for the events block that holds what each check says is held.
// The towns come from game/data/world-events.json, so a new held town is
// checked without a line here. GAMEMODE=<path> runs it against another copy.
//
// Read only.
'use strict';
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..', '..');
const GM = process.env.GAMEMODE || path.join(ROOT, 'game', 'gamemode.js');
const gm = fs.readFileSync(GM, 'utf8').split('\r\n').join('\n');
const json = (f) => JSON.parse(fs.readFileSync(path.join(ROOT, 'game', 'data', f), 'utf8').replace(/^\uFEFF/, ''));

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}
function between(a, b) {
  const i = gm.indexOf(a), j = i < 0 ? -1 : gm.indexOf(b, i + a.length);
  return i < 0 || j < 0 ? '' : gm.slice(i, j);
}

const resolver = between('\nfunction dist2(', '\nfunction ensureProperties(');
const temples = between('\n  var TEMPLES = [', '\n  var FALLBACK = ') + "\n  var FALLBACK = 'whiterun';";
const nearest = between('\n  function templeByKey(', '\n  // -------------------------------------------------------------');
yes('the resolver and /stuck\'s temples are sliced out of gamemode.js', !!resolver && temples.startsWith('\n  var TEMPLES = [') && /function nearestTemple\(/.test(nearest));

const DATA = json('data.json');
DATA.ownWorlds = { 'cairn:Test.esm': [] };
const TAMRIEL = '3c:Skyrim.esm';
const PLACES = { names: [], holds: [], grounds: { [TAMRIEL]: { name: '', at: null, squares: {} } }, rooms: {} };
const held = new Set();
globalThis.__thornswoodWorldEvents = { heldBy: (town) => (held.has(town) ? 'held by a test' : null) };
const made = new Function('DATA', 'PLACES', 'WORLDSPACES', 'PREFER_SLOT', 'FALLBACK_DESTINATION',
  resolver + '\nreturn { resolveArrival: resolveArrival, nearest: (function () {' + temples + nearest + '\nreturn nearestTemple; })() };')(
  DATA, PLACES, new Set([TAMRIEL]), 'temple', 'whiterun');
function hold(...towns) { held.clear(); towns.forEach((t) => held.add(t)); }

const TOWNS = [...new Set(json('world-events.json').events.flatMap((e) => e.locks.holds))];
yes('the events hold towns (' + TOWNS.join(', ') + ')', TOWNS.length > 0 && TOWNS.includes('falkreath'));

// A room of each hold, so the hold is the room's own.
const HOLDS = Object.keys(DATA.holdToDestination).filter((h) => h !== 'DLC2SolstheimLocation');
const roomOf = (h) => Object.keys(DATA.cellToHold).find((c) => DATA.cellToHold[c] === h);
const wakeIn = (h) => made.resolveArrival({ desc: roomOf(h), pos: [0, 0, 0], cameIn: null });

hold();
for (const h of HOLDS.filter((x) => DATA.holdToDestination[x])) {
  const town = DATA.holdToDestination[h], w = wakeIn(h);
  yes('with ' + town + ' free, a death in its hold wakes there', w.destination === town && w.reason === 'own-ground');
}
for (const town of TOWNS) {
  hold(town);
  const inside = HOLDS.map(wakeIn).filter((w) => !w || w.destination === town);
  yes('with ' + town + ' held, no hold\'s death wakes there', inside.length === 0);
}
hold(...TOWNS);
yes('with every town of the events held at once, no hold\'s death wakes in one',
  HOLDS.map(wakeIn).every((w) => w && !held.has(w.destination)));

hold('falkreath');
const f = wakeIn('FalkreathHoldLocation');
yes('a death in Falkreath Hold keeps its hold and says held (' + f.destination + ', ' + f.reason + ')',
  f.hold === 'FalkreathHoldLocation' && f.reason === 'held');

// No hold known: the fallback at Whiterun, unless Whiterun is held.
const lost = { desc: 'unmapped:Test.esm', pos: [0, 0, 0], cameIn: null };
const lostCairn = { desc: 'cairn:Test.esm', pos: [0, 0, 0], cameIn: null };
hold();
yes('with no hold known the wake is the fallback at Whiterun',
  [lost, lostCairn].every((s) => { const w = made.resolveArrival(s); return w.destination === 'whiterun' && w.reason === 'fallback'; }));
hold('whiterun');
yes('and not while Whiterun is held',
  [lost, lostCairn].every((s) => { const w = made.resolveArrival(s); return w && w.destination !== 'whiterun' && w.reason === 'held'; }));

// /stuck's temple.
const falkreath = { frame: 'tamriel', x: DATA.capitals.FalkreathHoldLocation.pos[0], y: DATA.capitals.FalkreathHoldLocation.pos[1] };
hold();
yes('/stuck beside Falkreath goes to its Hall of the Dead', made.nearest(falkreath).key === 'falkreath');
hold(...TOWNS);
yes('and to a free town while it is held', !held.has(made.nearest(falkreath).key));
yes('/stuck with no spot on a map is Whiterun\'s, or a free town\'s while Whiterun is held',
  !held.has(made.nearest(null).key) && (hold(), made.nearest(null).key === 'whiterun'));

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
