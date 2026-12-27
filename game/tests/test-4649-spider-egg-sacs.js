// test-4649-spider-egg-sacs.js
//
//     node game/tests/test-4649-spider-egg-sacs.js
//
// #4649. Recipes ask for Spider Egg and nothing on the server handed one out.
// No animal's death item holds one; the eggs are in two containers in
// spiders' lairs, TreasSpiderEggSac01 (3fa7d) and TreasSpiderWebSac (2066a),
// and a container in the world holds nothing the world put there. Patrick's
// answer A on the page (22 December 2026): the sacs are a Hunter's gathering
// spot. This proves, against the real text of game/gamemode.js:
//
//   A  both sacs are racks in RACKS_BY_HAND, the hunter's, at novice, each
//      naming Spider Egg (9151b:Skyrim.esm) as its one item
//   B  a novice Hunter takes a Spider Egg off a sac, through the hunter's
//      gate and ladder, counted as hunting, and the sentence names the sac
//   C  the sac then waits the hanging game's novice ten minutes for everybody
//   D  somebody who is not a Hunter is told so and handed nothing; somebody
//      too far off is told to come closer to the sac, not to a rack
//   E  the item sources table reads the sacs, so Spider Egg has a source
//
// Read only.
'use strict';

const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..', '..');
const SRC = process.env.GM || path.join(ROOT, 'game', 'gamemode.js');
const CR = String.fromCharCode(13);
const src = require('../../tests/gamemode-tables.js').joined(fs.readFileSync(SRC, 'utf8')).split(CR).join('');

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}

function liftFn(name) {
  const a = src.indexOf('\nfunction ' + name + '(');
  if (a < 0) { return null; }
  const open = src.indexOf('{', a);
  let depth = 0;
  for (let i = open; i < src.length; i++) {
    if (src[i] === '{') { depth++; }
    else if (src[i] === '}') { depth--; if (!depth) { return src.slice(a + 1, i + 1); } }
  }
  return null;
}
function table(name) {
  const m = new RegExp('^(?:var|const) ' + name + ' = (?:\\{[^\\n]*\\};$|\\{[\\s\\S]*?^\\};)', 'm').exec(src);
  return m ? m[0] : null;
}

const EGG = '9151b:Skyrim.esm';
const SACS = { '3fa7d:Skyrim.esm': 'spider egg sac', '2066a:Skyrim.esm': 'web sac' };

// ---- A. the rows -------------------------------------------------------------
let racks = null;
try { racks = new Function(table('RACKS_BY_HAND') + '\nreturn RACKS_BY_HAND;')(); } catch (e) { racks = null; }
yes('A0 RACKS_BY_HAND reads', !!racks);
for (const base of Object.keys(SACS)) {
  const r = racks && racks[base];
  yes('A1 the ' + SACS[base] + ' (' + base + ') is the hunter\'s at novice and gives Spider Egg',
    !!r && r.owner === 'hunter' && r.rank === 'novice' && r.produce === EGG && r.name === 'Spider Egg' &&
    r.from === SACS[base] && !r.list);
}

// ---- B, C, D. a press --------------------------------------------------------
const parts = ['FISH_TUNING', 'GAME_BY_BASE', 'GAME_TUNING', 'RACKS_BY_HAND', 'RACK_OWNERS'].map(table)
  .concat(['isGame', 'rackOf', 'game'].map(liftFn));
yes('the rack tables and game(), rackOf() and isGame() are in the gamemode', parts.every(Boolean));
const rec = { gates: [], ladders: [], given: [], credited: [] };
let near = true;
const stock = {
  readyAt: {},
  left: function (ref) { return Math.max(0, (this.readyAt[ref] || 0) - 1000); },
  take: function (ref, span, grant) {
    if (this.left(ref) > 0) { return { ok: false }; }
    const was = this.readyAt[ref];
    this.readyAt[ref] = 1000 + span;
    if (grant() === false) { this.readyAt[ref] = was; return { ok: false }; }
    return { ok: true };
  }
};
let api = null;
try {
  api = new Function('globalThis', 'withinResourceReach', 'classGate', 'rankStep', 'rankWord',
    'RANK_LADDER', 'randInt', 'addItemsAtomic', 'creditWork', 'waitWord', 'listItems',
    "'use strict';\n" + 'function economyGathered() { }\n' + parts.join('\n') + '\nreturn { game: game, isGame: isGame };')(
    { __thornswoodResourceStock: stock }, function () { return near; },
    function (a, verb) { rec.gates.push(verb); return a === 0x99 ? 'Only a hunter can take anything off a carcass.' : null; },
    function (a, ladder) { rec.ladders.push(ladder); return 0; },
    function (r) { return 'a ' + r; },
    ['novice', 'advanced', 'expert', 'master'],
    function (lo) { return lo; },
    function (a, goods) { rec.given.push(goods[0]); return true; },
    function (a, key) { rec.credited.push(key); return null; },
    function (s) { return Math.round(s / 60) + ' minutes'; },
    function () { return []; });
} catch (e) { console.log('      would not build: ' + e.message); }
if (api) {
  yes('B0 both sacs are presses the chain answers (isGame)', Object.keys(SACS).every(api.isGame));
  const said = api.game(0x14, 0x501, '3fa7d:Skyrim.esm');
  yes('B1 a novice Hunter takes a Spider Egg off the egg sac: "' + said + '"',
    said === 'You take 1 Spider Egg off the spider egg sac.' && rec.given.length === 1 &&
    rec.given[0].item === EGG && rec.given[0].count === 1);
  yes('B2 through the hunter\'s gate and ladder, counted as hunting',
    rec.gates[0] === 'loot' && rec.ladders[0] === 'hunter' && rec.credited.join() === 'loot');
  const web = api.game(0x14, 0x502, '2066a:Skyrim.esm');
  yes('B3 and off the web sac: "' + web + '"', web === 'You take 1 Spider Egg off the web sac.' && rec.given.length === 2);
  yes('C1 the same sac again waits the novice ten minutes, for everybody: "' + api.game(0x15, 0x501, '3fa7d:Skyrim.esm') + '"',
    api.game(0x15, 0x501, '3fa7d:Skyrim.esm') === 'This one is picked clean for now. 10 minutes to go.' && rec.given.length === 2);
  yes('D1 somebody who is not a Hunter is told so and handed nothing',
    api.game(0x99, 0x503, '3fa7d:Skyrim.esm') === 'Only a hunter can take anything off a carcass.' && rec.given.length === 2);
  near = false;
  yes('D2 too far off is told to come closer to the sac', api.game(0x14, 0x504, '3fa7d:Skyrim.esm') === 'Come closer to this egg sac.');
  yes('D3 a rack still says rack', api.game(0x14, 0x505, '38a83:Dragonborn.esm') === 'Come closer to this rack.');
}

// ---- E. the item sources -----------------------------------------------------
const sources = fs.readFileSync(path.join(ROOT, 'scripts', 'dev', 'Build-ItemSources.js'), 'utf8');
yes('E1 the item sources table reads RACKS_BY_HAND\'s one-item rows as gathered by their owner',
  /literalAfter\('var RACKS_BY_HAND = '\)/.test(sources) && /kind: 'gathered', by: r\.owner/.test(sources));

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
