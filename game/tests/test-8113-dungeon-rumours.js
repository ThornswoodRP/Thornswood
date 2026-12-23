// test-8113-dungeon-rumours.js
//
// Clues and rumours (#8113): a guild trader's panel tells of a place with a
// pick of tiers, the chest that counts a tier 1 run holds a clue to a place
// that goes to tier 3 or deeper, and each says where the place is. Runs the
// dungeon rumours block of game/gamemode.js over the real tier table, door
// table, guild towns and trader catalogue, with the outside doors where the
// masters put them (measured on One, 7 Dec 2026, read only: Ops
// issues/8113.md). Every check fails on the gamemode before the change,
// which had no such block.
//
//   node game/tests/test-8113-dungeon-rumours.js
'use strict';
const fs = require('fs');
const path = require('path');
const standInEngine = require('../../tests/stand-in-engine');

const REPO = path.join(__dirname, '..', '..');
let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}
const json = function (rel) { return JSON.parse(fs.readFileSync(path.join(REPO, rel), 'utf8').replace(/^\uFEFF/, '')); };
const GM = require('../../tests/gamemode-tables.js').joined(fs.readFileSync(path.join(REPO, 'game', 'gamemode.js'), 'utf8'));
const START = GM.indexOf('// ==== thornswood dungeon rumours ====');
const END = GM.indexOf('// ==== end thornswood dungeon rumours ====');
const block = START >= 0 && END > START ? GM.slice(START, END) : '';
yes('the gamemode has the dungeon rumours block', !!block);

const TIERS = json('game/data/dungeon-tiers.json');
const TABLES = {
  MERCHANT_GUILD_SITES: json('game/gamemode-tables/MERCHANT_GUILD_SITES.json'),
  MERCHANT_TRADERS: json('game/gamemode-tables/MERCHANT_TRADERS.json')
};
const BUILDING_BY_DOOR = json('game/gamemode-tables/BUILDING_BY_DOOR.json');
// Each place's door outside, in Tamriel, as the masters place it.
const OUTSIDE = {
  '60c5f:Skyrim.esm': [160123, -60755], '15e65:Skyrim.esm': [-9182, -76567], '15dc9:Skyrim.esm': [-48066, 92207],
  '15d7d:Skyrim.esm': [-102212, 59098], '15e01:Skyrim.esm': [-137261, 55311], '54b68:Skyrim.esm': [-99552, -8248],
  '52537:Skyrim.esm': [55231, -82412], '15de7:Skyrim.esm': [90230, -64493], '465a1:Skyrim.esm': [-87741, 101298],
  '15da5:Skyrim.esm': [-3043, -43338], '354cd:Skyrim.esm': [-23574, 40679], '197f0:Skyrim.esm': [94966, 120769]
};

function world(hidden) {
  const ids = {}, byId = {};
  let next = 0x100;
  function idOf(desc) {
    if (!ids[desc]) { ids[desc] = next++; byId[ids[desc]] = desc; }
    return ids[desc];
  }
  const mp = standInEngine({
    get: function (id, key) {
      const desc = byId[id];
      const out = Object.keys(OUTSIDE).find(function (d) { return d.toLowerCase() === String(desc).toLowerCase(); });
      if (key === 'worldOrCellDesc') return out && !(hidden || []).includes(out) ? '3c:Skyrim.esm' : String(BUILDING_BY_DOOR[desc] || '');
      if (key === 'pos') return out ? [OUTSIDE[out][0], OUTSIDE[out][1], 0] : [0, 0, 0];
      return undefined;
    }
  });
  // The Legends as the legends block stands them on a new server (#8112):
  // the first ten tier 5 places of the table open, the rest wait sealed.
  const line = TIERS.places.filter(function (p) { return (p.tiers || [])[0] === 5; }).map(function (p) { return p.name; });
  const g = { __thornswoodDungeonLoot: { TIER_PLACES: TIERS.places },
    __thornswoodLegends: { standing: function (name) {
      const i = line.indexOf(name);
      return { state: i < 0 ? '' : (i < 10 ? 'open' : 'waiting') };
    } } };
  const run = new Function('globalThis', 'mp', 'idOf', 'table', 'BUILDING_BY_DOOR', 'console',
    block + '\nreturn globalThis.__thornswoodDungeonRumours;');
  return run(g, mp, idOf, function (name) { return JSON.parse(JSON.stringify(TABLES[name])); }, BUILDING_BY_DOOR, { log: function () { } });
}

if (block) {
  const R = world();
  const place = function (name) { return TIERS.places.find(function (p) { return p.name === name; }); };
  yes('W1 a place is told by the way from its hold\'s guild town and how far: Bleak Falls Barrow is north-east of Falkreath',
    R.whereIs(place('Bleak Falls Barrow')) === 'north-east of Falkreath');
  yes('W2 a near one is a short way: Kilkreath Ruins, a short way west of Solitude',
    R.whereIs(place('Kilkreath Ruins')) === 'a short way west of Solitude');
  yes('W3 and a far one is far: Serpent\'s Bluff Redoubt, at the hold\'s western edge, is far to the west of Whiterun',
    R.whereIs(place('Serpent\'s Bluff Redoubt')) === 'far to the west of Whiterun');
  yes('W4 Labyrinthian is read from its door in Tamriel, not the doors in its own worldspaces',
    /of Morthal$/.test(R.whereIs(place('Labyrinthian'))));
  const blind = world(['60c5f:Skyrim.esm']);
  yes('W5 a place whose outside door the server cannot read is said to be in its hold',
    blind.whereIs(place('Redbelly Mine')) === 'somewhere in the Rift');

  const traders = TABLES.MERCHANT_TRADERS.byRef;
  const refIn = function (hold) { return Object.keys(traders).find(function (r) { return traders[r].hold === hold; }); };
  const DAY = 24 * 60 * 60 * 1000;
  const whiterun = R.rumour(refIn('Whiterun'), 10 * DAY);
  yes('R1 a guild trader tells a rumour that names a place in its own hold, and where it is',
    /^Talk in the shop is of Serpent's Bluff Redoubt, .* of Whiterun\. Its door offers tiers 1 and 2\.$/.test(whiterun));
  const falkreath = {};
  for (let d = 0; d < 6; d++) falkreath[R.rumour(refIn('Falkreath'), d * DAY).split(',')[0]] = true;
  yes('R2 a hold with more than one place tells of each in turn, day by day',
    Object.keys(falkreath).length === 3 && falkreath['Talk in the shop is of Bleak Falls Barrow'] &&
    falkreath['Talk in the shop is of Pinewatch'] && falkreath['Talk in the shop is of Haemar\'s Shame']);
  const eastmarch = {};
  for (let d = 0; d < 6; d++) eastmarch[R.rumour(refIn('Eastmarch'), d * DAY).split(',')[0]] = true;
  yes('R3 a hold with none tells of the two nearest its town', Object.keys(eastmarch).length === 2 &&
    eastmarch['Talk in the shop is of Ysgramor\'s Tomb'] && eastmarch['Talk in the shop is of Redbelly Mine']);
  yes('R4 Solstheim, over the sea and in no hold, tells of its own place (#9928)',
    R.rumour(refIn('Solstheim'), 0) === 'Talk in the shop is of Kolbjorn Barrow, somewhere on Solstheim. Its door offers tier 4 only.');
  yes('R5 the traders of one hold do not all tell the same on the same day', (function () {
    const told = {};
    Object.keys(traders).filter(function (r) { return traders[r].hold === 'Falkreath'; })
      .forEach(function (r) { told[R.rumour(r, 3 * DAY)] = true; });
    return Object.keys(told).length > 1;
  })());
  yes('R6 a reference that is no guild trader tells nothing', R.rumour('1:Skyrim.esm', 0) === '');
  yes('R7 a tier 5 place says it offers tier 5 only', /tier 5 only\.$/.test(R.rumour(refIn('Winterhold'), 0)));

  const first = R.clue('1382e:Skyrim.esm', 1);
  yes('C1 the chest that counts a tier 1 run holds a clue naming the nearest place that goes to tier 3 or deeper',
    /^Tucked in it is a torn page of an expedition report\. It names Geirmund's Hall, .* of Riften, and says its halls go down to tier 3\.$/.test(first));
  const named = {};
  for (let run = 1; run <= 3; run++) named[R.clue('1382e:Skyrim.esm', run)] = true;
  yes('C2 each run of the three names a different place', Object.keys(named).length === 3);
  const deep = TIERS.places.filter(function (p) { return Math.max.apply(null, p.tiers) >= 3; }).map(function (p) { return p.name; });
  yes('C3 every clue from every tier 1 room names a place that goes to tier 3 or deeper, never its own',
    TIERS.places.every(function (p) {
      return p.tiers[0] !== 1 || p.cells.every(function (c) {
        return [1, 2, 3].every(function (run) {
          const line = R.clue(c, run), hit = deep.find(function (n) { return line.indexOf('names ' + n + ',') >= 0; });
          return !!hit && hit !== p.name;
        });
      });
    }));
  const bf = place('Bleak Falls Barrow');
  yes('C4 a tier copy\'s room is its place\'s', R.clue(bf.copies['2'].cells['371dd:Skyrim.esm'], 1).indexOf('names Bleak Falls Barrow') < 0 &&
    R.clue(bf.copies['2'].cells['371dd:Skyrim.esm'], 1) !== '');
  yes('C5 a room of no tiered place holds no clue', R.clue('165a7:Skyrim.esm', 1) === '');
}

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
