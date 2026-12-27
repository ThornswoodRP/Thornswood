// test-3144-season-yields.js
//
// #3144. Patrick, 22 Oct, A: seasons are mild, yields up or down a quarter,
// winter cold a quarter faster. This runs the real season block out of
// game/gamemode.js for the share and its rounding, then the real harvest()
// and a fish trap taken up over a stand-in for mp with that season behind them, and lifts
// the cooling share out of the needs block. The crop bring-in is measured in
// test-farming.js, which already runs the farming block.
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const vm = require('vm');
const standInEngine = require('../../tests/stand-in-engine');

const ROOT = path.join(__dirname, '..', '..');
const src = require('../../tests/gamemode-tables.js').joined(fs.readFileSync(process.env.GM || path.join(ROOT, 'game', 'gamemode.js'), 'utf8'))
  .split(String.fromCharCode(13)).join('');

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}
function between(from, to) {
  const a = src.indexOf(from);
  const b = src.indexOf(to, a + from.length);
  return (a < 0 || b < 0) ? null : src.slice(a, b);
}
function liftFn(name) {
  const a = src.indexOf('function ' + name + '(');
  if (a < 0) { return null; }
  const open = src.indexOf('{', a);
  let depth = 0;
  for (let i = open; i < src.length; i++) {
    if (src[i] === '{') { depth++; }
    else if (src[i] === '}') { depth--; if (!depth) { return src.slice(a, i + 1); } }
  }
  return null;
}
function topFn(name) {
  const m = src.match(new RegExp('^function ' + name + '\\([^\\n]*\\)[\\s\\S]*?^\\}', 'm'));
  if (!m) { throw new Error('no function ' + name + ' in gamemode.js'); }
  return m[0];
}
function table(name) {
  const m = src.match(new RegExp('^(?:var|const) ' + name + ' = (?:\\{[^\\n]*\\};$|\\{[\\s\\S]*?^\\};)', 'm'));
  if (!m) { throw new Error('no table ' + name + ' in gamemode.js'); }
  return m[0];
}

// ---- the season block --------------------------------------------------------
const seasonSrc = between('// ==== thornswood season ====', '// ==== end thornswood season ====');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'thornswood-3144-'));
const startedIn = process.cwd();
process.chdir(tmp);
process.on('exit', function () {
  try { process.chdir(startedIn); } catch (e) { }
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (e) { }
});
global.mp = standInEngine({ makeProperty: function () { }, get: function () { return ''; }, set: function () { } });
eval(seasonSrc);
const S = global.__thornswoodSeason;
const WEEK = S.WEEK;
function season(name) {
  const at = { spring: 0, summer: 1, autumn: 2, winter: 3 }[name];
  S.setEpoch(Date.now() - at * WEEK - 1000);
}
function units(list) {
  const q = list.slice();
  global.__thornswoodSeasonUnit = function () { return q.length ? q.shift() : 0; };
}

yes('a quarter up in summer, a quarter down in winter, spring and autumn as written',
  S.YIELD.spring === 1 && S.YIELD.summer === 1.25 && S.YIELD.autumn === 1 && S.YIELD.winter === 0.75);
yes('winter cools a quarter faster, and no other season changes the cooling',
  S.COOLING.winter === 1.25 && S.COOLING.spring === 1 && S.COOLING.summer === 1 && S.COOLING.autumn === 1);

season('spring');
units([0]);
yes('spring gives what the rank gives, and says nothing', S.seasonYield(3) === 3 && S.yieldWord() === '');
season('autumn');
units([0]);
yes('autumn gives what the rank gives, and says nothing', S.seasonYield(2) === 2 && S.yieldWord() === '');

season('summer');
units([]);
yes('summer: 4 is 5, whole, with no roll', S.seasonYield(4) === 5);
units([0.49]);
const up2 = S.seasonYield(2);
units([0.5]);
const stay2 = S.seasonYield(2);
yes('summer: 2 is 3 half the time and 2 the other half', up2 === 3 && stay2 === 2);
units([0.24]);
const up1 = S.seasonYield(1);
units([0.25]);
yes('summer: 1 is 2 a quarter of the time', up1 === 2 && S.seasonYield(1) === 1);
yes('summer says so', S.yieldWord() === 'Summer gives more.');

season('winter');
units([]);
yes('winter: 4 is 3, whole, with no roll', S.seasonYield(4) === 3);
units([0.74]);
const kept1 = S.seasonYield(1);
units([0.75]);
yes('winter: 1 is 1 three times in four and nothing once', kept1 === 1 && S.seasonYield(1) === 0);
units([0.49]);
const w2 = S.seasonYield(2);
units([0.5]);
yes('winter: 2 is 2 half the time and 1 the other half, never nothing', w2 === 2 && S.seasonYield(2) === 1);
yes('winter says so', S.yieldWord() === 'Winter gives less.');
yes('nothing in is nothing out, in any season', S.seasonYield(0) === 0 && S.seasonYield(-2) === 0);

delete global.__thornswoodSeasonUnit;
let total = 0;
for (let i = 0; i < 40000; i++) { total += S.seasonYield(2); }
const winterMean = total / 40000;
season('summer');
total = 0;
for (let i = 0; i < 40000; i++) { total += S.seasonYield(2); }
const summerMean = total / 40000;
yes('over many harvests the quarter holds: winter ' + winterMean.toFixed(3) + ' of 1.5, summer ' + summerMean.toFixed(3) + ' of 2.5',
  Math.abs(winterMean - 1.5) < 0.02 && Math.abs(summerMean - 2.5) < 0.02);

// ---- the cooling share in the needs block -----------------------------------
const needsSrc = between('// ==== thornswood needs: hunger, thirst and exhaustion ====', '// ==== end thornswood needs ====');
const underSrc = liftFn('underSeason'), coolSrc = liftFn('outdoorCooling');
const outdoorCooling = (underSrc && coolSrc)
  ? new Function('g', underSrc + '\n' + coolSrc + '\nreturn outdoorCooling;')(global) : null;
const needsClock = 1800000000000;
const needsAPI = new Function('globalThis','mp','Date','setInterval','clearInterval','guard','notify','say',
  'var WORLDSPACES = new Set([]); // the load order\'s worldspaces (#7805)\n' + needsSrc + '\nreturn globalThis.__thornswoodNeeds;')({}, standInEngine({makeProperty() {}}), {now: () => needsClock},
  () => 0, () => {}, (_, fn) => fn, () => {}, () => {});
function projectedTemperature(temp, target, cooling) {
  const n = needsAPI.fresh(); n.temp = temp; n.at = needsClock - 60000;
  return needsAPI.project(n, needsClock, false, {restingGain: () => 0,
    warmthTarget: () => target, outdoorCooling: cooling}).needs.temp;
}
const coolValue = projectedTemperature(80,20,() => 1.25);
const warmValue = projectedTemperature(20,80,() => {throw new Error('warming must not read the cooling share');});
const coolingExpected = 80 + (20-80)*(1-Math.pow(0.5,1/(needsAPI.NEEDS.settleMinutes/1.25)));
const warmingExpected = 20 + (80-20)*(1-Math.pow(0.5,1/(needsAPI.NEEDS.settleWarmMinutes || needsAPI.NEEDS.settleMinutes)));
yes('the needs block cuts the cooling half life by the season share, and leaves warming alone',
  Math.abs(coolValue-coolingExpected) < 1e-9 && Math.abs(warmValue-warmingExpected) < 1e-9);
season('winter');
yes('winter out under the sky cools a quarter faster: 90 seconds is 72',
  !!outdoorCooling && outdoorCooling(1, { place: 'outdoors' }) === 1.25 &&
  outdoorCooling(1, { place: 'snow' }) === 1.25 && outdoorCooling(1, { place: 'water' }) === 1.25 &&
  Math.round(90 / outdoorCooling(1, { place: 'rain' })) === 72);
yes('a roof, indoors and an unknown place ignore the winter',
  !!outdoorCooling && outdoorCooling(1, { place: 'indoors' }) === 1 &&
  outdoorCooling(1, { place: 'outdoors', roof: true }) === 1 && outdoorCooling(1, { place: 'fire' }) === 1);
season('summer');
yes('summer outdoors cools at the written speed', !!outdoorCooling && outdoorCooling(1, { place: 'outdoors' }) === 1);

// ---- a plant picked, run -------------------------------------------------------
const given = [], work = [], stamped = [], counted = [];
const plantCtx = {
  Date: { now: () => 5000000000 }, globalThis: null, RANK_LADDER: ['novice', 'advanced', 'expert', 'master'],
  HARVEST_COOLDOWN_MS: 600000, lastUse: new Map(),
  isCrop: () => false,
  plantAt: () => ({ name: 'Blue Mountain Flower', produce: '77e1:Skyrim.esm', rank: 'novice' }),
  classGate: () => null, rankStep: () => 0, rankWord: (r) => r,
  addItem: (id, desc, n) => { given.push(n); return true; },
  stampCooldown: (who, ref) => { stamped.push(ref); plantCtx.lastUse.set(who + ':' + ref, 5000000000); },
  creditWork: (id, verb) => { work.push(verb); return null; },
  // The hold economy's count (#3164) is what the season let the pick give.
  economyGathered: (id, desc, n) => { counted.push(n); },
  harvestCrimson: () => 'crimson',
  withinResourceReach: () => true,
  // No seasonal herb here (#3152): every plant is in season, so only the
  // quarter decides what a pick gives.
  FOOD_GROUPS: { inSeason: {} }
};
plantCtx.globalThis = { __thornswoodSeason: S };
vm.createContext(plantCtx);
vm.runInContext(topFn('harvest') + '\n' + topFn('outOfSeason'), plantCtx);
function pick(ref) { given.length = 0; work.length = 0; stamped.length = 0; counted.length = 0; return plantCtx.harvest(1, ref, 'x'); }

season('winter');
units([0.8]);
let line = pick(11);
yes('a bare winter plant gives nothing and says why: "' + line + '"',
  line === 'The Blue Mountain Flower has nothing to pick this time. Winter gives less.' &&
  given.length === 0 && work.length === 0 && counted.length === 0);
yes('and it still waits its ten minutes, so a second press cannot take the quarter back',
  stamped[0] === 11 && pick(11) === 'This one has already been picked.' && given.length === 0);
units([0.1]);
line = pick(12);
yes('a winter plant that gives, gives its one: "' + line + '"',
  line === 'You pick the Blue Mountain Flower.' && given[0] === 1 && work[0] === 'harvest');
season('summer');
units([0.1]);
line = pick(13);
yes('a summer plant gives a second a quarter of the time: "' + line + '"',
  line === 'You pick 2 Blue Mountain Flower. Summer gives more.' && given[0] === 2 && work.length === 1);
yes('  and the hold economy counts the two it gave', counted.length === 1 && counted[0] === 2);
season('spring');
line = pick(14);
yes('a spring plant gives its one', line === 'You pick the Blue Mountain Flower.' && given[0] === 1);

// ---- a fish trap taken up, run --------------------------------------------------
// A pole's catch is one fish from a fishing spot, whose count the season moves
// (test-package-fishing.js B23). The waters' own yields come up in a trap.
const TRAP = '1549b:Thornswood-Content.esp', SALMON = '108e35:Skyrim.esm', MEAT = '65c9f:Skyrim.esm', WATER = 0x51;
const trapFrom = src.indexOf('const FISH_TRAP_DESC = ITEMS.fishTrap;');
const trapTo = src.indexOf('\nfunction fish(actorId, refrId, baseDesc) {', trapFrom);
let time = 1000000000, credited = 0;
const kept = new Map(), pack = {};
const trapCtx = {
  Math, Date: { now: () => time }, Number, Object, Array, String, JSON, log() {},
  mp: standInEngine({
    makeProperty() {},
    get(id, name) {
      return name === 'baseDesc' ? SALMON : name === 'inventory' ? { entries: [{ baseId: TRAP, count: 1 }] } : kept.get(id + ':' + name);
    },
    set(id, name, value) { kept.set(id + ':' + name, JSON.parse(JSON.stringify(value))); },
    getDescFromId(id) { return Number(id).toString(16) + ':Skyrim.esm'; }
  }),
  ITEMS: { fishTrap: TRAP }, FISH_TRAP_MAX: 3, RANK_LADDER: ['novice', 'advanced', 'expert', 'master'],
  FISH_BY_BASE: { [SALMON]: { produce: MEAT, name: 'Salmon Meat', from: 'Salmon', rank: 'novice' } },
  isFish: d => d === SALMON, idOf: d => d, classGate: () => null, rankStep: () => 0, rankWord: r => 'a ' + r,
  toolGate: () => null, withinResourceReach: () => true, randInt: lo => lo, waitWord: String,
  creditWork() { credited++; return null; }, economyGathered() {}, takeItem: () => true,
  addItemsAtomic(id, goods) { goods.forEach(g => { pack[g.item] = (pack[g.item] || 0) + g.count; }); return true; }
};
trapCtx.addItem = (id, item, count) => trapCtx.addItemsAtomic(id, [{ item, count }]);
vm.createContext(trapCtx);
vm.runInContext(require('../../tests/fixtures/form-desc-helpers') + '\n' + table('FISH_TUNING') + '\n' +
  src.slice(trapFrom, trapTo), trapCtx);
trapCtx.__thornswoodSeason = S;
/** Sets a trap, waits out the water and takes it up: the line, and how many fish came. */
function haul() {
  trapCtx.placeFishTrap(1, WATER, SALMON);
  time += 600000;
  const before = pack[MEAT] || 0, worked = credited;
  const took = trapCtx.collectFishTrap(1, WATER);
  return { line: took.line, fish: (pack[MEAT] || 0) - before, work: credited - worked };
}

season('winter');
units([0.9]);
let h = haul();
yes('a winter trap that comes to nothing says so: "' + h.line + '"',
  h.line === 'You take up your fish trap. Nothing is in it this time. Winter gives less.' && h.fish === 0);
units([0.2]);
h = haul();
yes('a winter trap that gives: "' + h.line + '"', /with 1 Salmon Meat in it\. Winter gives less\.$/.test(h.line) && h.fish === 1);
season('summer');
units([0.1]);
h = haul();
yes('a summer trap takes a second a quarter of the time: "' + h.line + '"',
  /with 2 Salmon Meat in it\. Summer gives more\.$/.test(h.line) && h.fish === 2);
season('spring');
h = haul();
yes('a spring trap is the rank\'s and says nothing more: "' + h.line + '"',
  h.line === 'You take up your fish trap with 1 Salmon Meat in it.' && h.fish === 1);

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
