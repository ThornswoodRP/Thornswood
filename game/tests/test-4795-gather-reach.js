// test-4795-gather-reach.js
//
// #4795: every gather press is worked only from beside what was pressed.
//
// The engine refuses a press only when the presser and the thing are in
// different worldspaces (MpObjectReference::CheckInteractionAbility), so a
// changed client can press a seam across the map. The fish, the hanging game
// and the bodies asked withinResourceReach (same cell or worldspace, 400
// units, both read off the server); the salt and ore seams, the chopping
// block and its swings, the shrine, the crops, the plants, the world produce,
// the nests, churns, hives and cows did not.
//
// Each of those presses is run here, out of game/gamemode.js, with the real
// withinResourceReach and a server that holds the positions: at the thing it
// works, at exactly 400 units it works, at 401 units and from another cell at
// the same numbers it is refused with nothing handed over. A spell of mining
// and a spell of chopping end when the person walks off. And every handler on
// the gather chain asks the one check, so a new one that does not is caught.
//
// Read only. GM points it at another copy of the gamemode.
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const standInEngine = require('../../tests/stand-in-engine');
const ROOT = path.join(__dirname, '..', '..');
const SRC = process.env.GM || path.join(ROOT, 'game', 'gamemode.js');
const src = require('../../tests/gamemode-tables.js').joined(fs.readFileSync(SRC, 'utf8')).split('\r').join('');

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}

function topFn(name) {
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

// --------------------------------------------- every handler asks the check --
const ASKS = /withinResourceReach\(actorId, ?refrId\)/;
const HANDLERS = ['mineSalt', 'mineOre', 'chopWood', 'bless', 'farmActivate', 'fish', 'game',
  'collectEgg', 'churn', 'hive', 'harvest', 'worldProduce', 'milk', 'huntGate'];
// huntGate is loot()'s checks since #9215, asked again by the carcass panel
// when a step starts and when it ends.
for (const name of HANDLERS) {
  const body = topFn(name);
  yes(name + '() asks withinResourceReach', !!body && ASKS.test(body));
}
yes('the shrine choice retains the pressed shrine for the selected blessing',
    /offerPrayer\(casterRefrId, refrId, SHRINES\[baseDesc\]\.who, baseDesc(, [^)]*)?\)/.test(src) &&
    /bless\(actorId, draft\.shrine, draft\.baseDesc\)/.test(src));
yes('a spell of mining asks the same check on every swing, and no reach of its own',
    /if \(!withinResourceReach\(actorId, refrId\)\) \{\s*stopMining\(actorId\);/.test(topFn('mineOre') || '') &&
    !/\nfunction stillAt\(/.test(src) && !/\nconst MINE_AWAY\b/.test(src));
yes('the one check is the same cell or worldspace and 400 units, off the server',
    /cellOrWorldDesc===source\.cellOrWorldDesc/.test(topFn('withinResourceReach') || '') &&
    /<=400/.test(topFn('withinResourceReach') || ''));

// ------------------------------------------------------------ the world --
const ME = 0x14;
const CELL = '3c:Skyrim.esm';
const OTHER = '16bdf:Skyrim.esm';
const values = new Map();
const mp = standInEngine({
  get(id, name) { return values.has(id + ':' + name) ? JSON.parse(JSON.stringify(values.get(id + ':' + name))) : undefined; },
  set(id, name, v) {
    values.set(id + ':' + name, v);
    if (name === 'blessing') blessed++;
  }
});
const THING = [1000, 2000, -300];
function standAt(dx, cell) {
  values.set(ME + ':locationalData', { pos: [THING[0] + dx, THING[1], THING[2]], rot: [0, 0, 0], cellOrWorldDesc: cell });
}
function place(ref) {
  values.set(ref + ':locationalData', { pos: THING.slice(), rot: [0, 0, 0], cellOrWorldDesc: CELL });
}

const given = [];
const said = [];
const timers = [];
let stopped = 0, swingEnded = 0, farmed = 0, blessed = 0, clock = 5000000;
const ctx = {
  mp, Math, JSON, Number, String, Object, Array, Map,
  Date: { now: function () { return clock; } },
  log: function () {}, notify: function (a, m) { said.push(m); }, say: function () {},
  guard: function (n, fn) { return fn; },
  setTimeout: function (fn) { timers.push(fn); },
  ALLOW: { thornswoodAllow: true },
  ITEMS: { saltPile: 'salt:Test.esp', fireSalts: 'f:Test.esp', frostSalts: 'r:Test.esp', voidSalts: 'v:Test.esp',
           firewood: 'wood:Test.esp', butter: 'butter:Test.esp', chickenEgg: 'egg:Test.esp',
           honeycomb: 'comb:Test.esp', milk: 'milk:Test.esp' },
  addItem: function (a, item, n) { given.push(item); return true; },
  classGate: function () { return null; }, toolGate: function () { return null; },
  halfGate: function () { return null; },
  rankStep: function () { return 0; }, rankWord: function (r) { return r; },
  RANK_LADDER: ['novice', 'advanced', 'expert', 'master'],
  cooldownLeft: function () { return 0; }, stampCooldown: function () {},
  waitWord: function () { return ''; }, economyGathered: function () {},
  creditWork: function () { return ''; }, wearTool: function () { return ''; },
  randInt: function (a) { return a; },
  swinging: function () { return false; },
  swing: function (a, anim, done) { done(); }, SWING_MINE: 'mine', SWING_MS: 2500, SWING_LAND_MS: 900,
  swingEnd: function () { swingEnded++; },
  blockIsOff: function () { return null; },
  // The seam: a deposit that holds plenty, one ore a swing.
  ORES_BY_BASE: { 'vein:Test.esp': { name: 'Iron Ore', ore: 'iron:Test.esp', rank: 'novice', yield: [[1, 1]] } },
  ORE_ONE_PLACE: [],
  MINE_SESSION: {}, MINE_TOOL: {}, MINE_NEXT: {}, MINE_MOST: 60,
  mining: function (a) { return !!ctx.MINE_SESSION[a]; },
  stopMining: function (a) { stopped++; delete ctx.MINE_SESSION[a]; },
  miningGone: function () { return false; },
  toolIdIn: function () { return 1; },
  depositBackMs: function () { return 600000; }, takeFromDeposit: function () { return 3; },
  depositLeft: function () { return 3; }, depositBackIn: function () { return ''; },
  oreExtra: function () { return null; },
  // The shrine.
  SHRINES: { 'shrine:Test.esp': { spell: 'spell:Test.esp', who: 'Mara' } },
  SHRINE_BLESSING_PROPERTY: 'blessing', SHRINE_BLESSING_MS: 28800000,
  // The plants and world produce.
  isCrop: function () { return false; },
  plantAt: function (d) { return d === 'flower:Test.esp' ? { name: 'Lavender', produce: 'lav:Test.esp', rank: 'novice' } : null; },
  outOfSeason: function () { return ''; },
  lastUse: new Map(), HARVEST_COOLDOWN_MS: 600000,
  WORLD_PRODUCE_ANYBODY: { 'cheese:Test.esp': true }, WORLD_PRODUCE_NOBODY: {},
  unownedProduceSeen: {}, NOBODYS_PRODUCE: 'nobody',
  // The farmyard.
  CHICKEN_NESTS: { 'nest:Test.esp': "Chicken's Egg" }, CHURNS: { 'churn:Test.esp': 'Churn' },
  HIVES: { 'hive:Test.esp': 'Beehive' }, MILK_COWS: { 'cow:Test.esp': 'Cow' },
  CHOP_AT: {}, CHOP_WINDOW_MS: 120000, CHOP_MIN_MS: 1200
};
ctx.globalThis = {
  __thornswoodFarming: { activate: function () { farmed++; return 'You bring in the cabbage.'; } }
};
vm.createContext(ctx);
const code = ['withinResourceReach', 'mineSalt', 'isVein', 'mineOre', 'chopWood', 'choppedSwing', 'bless',
  'farmActivate', 'harvest', 'worldProduce', 'isChickenNest', 'collectEgg', 'isChurn', 'churn', 'isHive',
  'hive', 'isMilkCow', 'milk'].map(function (n) { return topFn(n) || ''; }).join('\n');
let built = true;
try { vm.runInContext(code, ctx); } catch (e) { built = false; console.log('      would not build: ' + e.message); }
yes('the gather presses and the one reach check run together', built);

/*
  Each press: what it is called with, the line a refusal gives, and how to
  tell it worked when the person is beside it. A press that worked is
  anything but its refusal, and it handed something over or did its work.
*/
const PRESSES = [
  { name: 'salt seam', ref: 0x101, run: r => ctx.mineSalt(ME, r), no: 'Come closer to this seam.' },
  { name: 'ore seam, first press', ref: 0x102, run: r => ctx.mineOre(ME, r, 'vein:Test.esp'), no: 'Come closer to this seam.' },
  { name: 'chopping block', ref: 0x103, run: r => ctx.chopWood(ME, r), no: 'Come closer to this chopping block.' },
  { name: 'shrine', ref: 0x104, run: r => ctx.bless(ME, r, 'shrine:Test.esp'), no: 'Come closer to this shrine.', did: () => blessed },
  { name: 'crop plot', ref: 0x105, run: r => ctx.farmActivate(ME, r, 'cabbage:Test.esp'), no: 'Come closer to this crop.', did: () => farmed },
  { name: 'plant', ref: 0x106, run: r => ctx.harvest(ME, r, 'flower:Test.esp'), no: 'Come closer to this plant.' },
  { name: 'world produce', ref: 0x107, run: r => ctx.worldProduce(ME, r, 'cheese:Test.esp'), no: 'Come closer to this plant.',
    did: () => 0, worked: line => line === ctx.ALLOW },
  { name: 'chicken nest', ref: 0x108, run: r => ctx.collectEgg(ME, r, 'nest:Test.esp'), no: 'Come closer to this nest.' },
  { name: 'butter churn', ref: 0x109, run: r => ctx.churn(ME, r, 'churn:Test.esp'), no: 'Come closer to this churn.' },
  { name: 'hive', ref: 0x10a, run: r => ctx.hive(ME, r, 'hive:Test.esp'), no: 'Come closer to this hive.' },
  { name: 'living cow', ref: 0x10b, run: r => ctx.milk(ME, r, 'cow:Test.esp'), no: 'Come closer to this cow.' }
];
values.set(0x10b + ':type', 'MpActor');
values.set(0x10b + ':isDead', false);

function fresh() {
  given.length = 0; said.length = 0; timers.length = 0;
  stopped = 0; swingEnded = 0; farmed = 0; blessed = 0;
  ctx.MINE_SESSION = {}; ctx.MINE_NEXT = {}; ctx.CHOP_AT = {}; ctx.lastUse = new Map();
}

if (built) {
  for (const p of PRESSES) {
    place(p.ref);
    const did = p.did || (() => given.length);
    const worked = p.worked || (line => did() > 0 && line !== p.no);
    const cases = [
      ['beside it', 50, CELL, true],
      ['at exactly 400 units', 400, CELL, true],
      ['from just past reach, 401 units', 401, CELL, false],
      ['from another cell at the same numbers', 10, OTHER, false]
    ];
    for (const [where, dx, cell, ok] of cases) {
      fresh();
      standAt(dx, cell);
      let line;
      try { line = p.run(p.ref); } catch (e) { line = 'threw: ' + e.message; }
      if (ok) {
        yes('a ' + p.name + ' pressed ' + where + ' works', worked(line) && (p.worked ? true : did() > 0));
      } else {
        yes('a ' + p.name + ' pressed ' + where + ' is refused and hands nothing over: "' + line + '"',
            line === p.no && given.length === 0 && farmed === 0 && blessed === 0 && timers.length === 0);
      }
    }
  }

  // A spell of mining ends when the miner walks off, and gives nothing more.
  fresh();
  place(0x102);
  standAt(50, CELL);
  ctx.mineOre(ME, 0x102, 'vein:Test.esp');
  const first = given.length;
  yes('a spell of mining starts beside the seam and gives its first ore', first === 1 && timers.length === 1);
  standAt(401, CELL);
  try { timers.shift()(); } catch (e) { console.log('      the swing threw: ' + e.message); }
  yes('the next swing from 401 units ends the spell and gives nothing', given.length === first && stopped === 1);
  fresh();
  standAt(50, CELL);
  ctx.mineOre(ME, 0x102, 'vein:Test.esp');
  standAt(10, OTHER);
  try { timers.shift()(); } catch (e) { console.log('      the swing threw: ' + e.message); }
  yes('the next swing from another cell ends it too', given.length === 1 && stopped === 1);

  // Stopping and starting again does not outrun the pick (#9512): a new
  // spell waits until the last strike has had its swing.
  fresh();
  standAt(50, CELL);
  ctx.mineOre(ME, 0x102, 'vein:Test.esp');
  const stop = ctx.mineOre(ME, 0x102, 'vein:Test.esp');
  const again = ctx.mineOre(ME, 0x102, 'vein:Test.esp');
  yes('a press to start again inside the last swing starts nothing (' + JSON.stringify([stop, again]) + ')',
      /pick down/.test(stop) && again === '' && given.length === 1 && !ctx.MINE_SESSION[ME]);
  clock += 2499;
  yes('nor a moment before the swing is over', ctx.mineOre(ME, 0x102, 'vein:Test.esp') === '' && given.length === 1);
  clock += 1;
  ctx.mineOre(ME, 0x102, 'vein:Test.esp');
  yes('once the swing is over, a press starts a new spell and its strike', given.length === 2 && !!ctx.MINE_SESSION[ME]);

  // A spell of chopping: the swings the client reports stop paying off the block.
  fresh();
  place(0x103);
  standAt(50, CELL);
  yes('a press beside the block starts the chopping', ctx.chopWood(ME, 0x103) === ctx.ALLOW && !!ctx.CHOP_AT[ME]);
  clock += 1500;
  ctx.choppedSwing(ME);
  yes('a swing beside it splits wood', given.length === 2);
  standAt(401, CELL);
  clock += 1500;
  const away = ctx.choppedSwing(ME);
  yes('a swing reported from 401 units splits nothing and ends the swinging',
      away === '' && given.length === 2 && swingEnded === 1);
  standAt(10, OTHER);
  clock += 1500;
  ctx.choppedSwing(ME);
  yes('nor from another cell', given.length === 2 && swingEnded === 2);

  // A thing whose place cannot be read is not in reach.
  fresh();
  values.delete(0x106 + ':locationalData');
  standAt(0, CELL);
  yes('a plant whose place the server cannot read is not picked',
      ctx.harvest(ME, 0x106, 'flower:Test.esp') === 'Come closer to this plant.' && given.length === 0);
}

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
