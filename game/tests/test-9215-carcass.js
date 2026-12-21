'use strict';
/*
  test-9215-carcass.js

  #9215. Hunterborn's way of working a body, rebuilt in the server (Patrick's
  answers on the page, 20 Dec 2026): a Hunter's E on an animal body opens
  the carcass panel, Field dress first, then Skin, Harvest and Butcher, each
  a few seconds by the animal's size and the Hunter's rank. The block
  (createCarcassWork in game/gamemode/carcass.ts) is read out of the built
  gamemode and run with a stand-in for everything it is handed.

    A  Every race with a row in the hunt table has a size, and the sizes
       Hunterborn names are its own.
    B  A step's seconds: 2 and 1 a size, a share off by rank.
    C  Which part is whose: food is Butcher's, a hide (Skyrim's
       VendorItemAnimalHide keyword) Skin's, the rest Harvest's.
    D  A step runs: busy, then paid when its time is up; Close, walking off
       or the body standing back up ends it unpaid; a reload finishes it.
    E  The wiring: the build order, /carcass, the page in the front
       plugin, the commands page and the body's 15 minutes.
    F  Hunterborn's parts: on a body the hunt table joins to one of its
       animals, Skin gives one pelt and Harvest one tier of parts, by the
       rank and the best hunting knife in the pack, and Butcher adds its
       bones. A knife's tier is its third of Hunterborn's list.
    G  The hunting knife is the Hunter's tool (TOOLS.hunter): no knife, no
       panel, no step started and none paid; one use off it a body, at Field
       dress; the best knife is the one that wears; the class pick hands the
       iron one.

  Read only.

      node game\tests\test-9215-carcass.js
*/
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const ROOT = path.join(__dirname, '..', '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const gm = read('game/gamemode.js');

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}

const begin = gm.indexOf('// CARCASS WORK BEGIN'), end = gm.indexOf('// CARCASS WORK END');
yes('the carcass block is in the built gamemode', begin >= 0 && end > begin);
const box = { JSON, Math, Number, Object, String, Array };
vm.createContext(box);
vm.runInContext(gm.slice(begin, end), box);
const create = box.createCarcassWork;

// The Hunter's tool, as the tool block lists it: the knives the panel is handed.
const toolRow = /\n  hunter: \{\s*give: '([^']+)',\s*accept: \[([^\]]+)\],\s*wears: 'best',/.exec(gm);
const KNIVES = toolRow ? toolRow[2].split(',').map((d) => d.trim().replace(/^'|'$/g, '')) : [];

const HIDE = '914ea:Skyrim.esm';
const IDS = { '914ea:Skyrim.esm': 0x914ea, '3ad74:Skyrim.esm': 0x3ad74, '669a2:Skyrim.esm': 0x669a2, '3ad72:Skyrim.esm': 0x3ad72,
  'p0:Hunterborn.esp': 0x5000001, 'p2:Hunterborn.esp': 0x5000002, 'p3:Hunterborn.esp': 0x5000003,
  'tooth:Hunterborn.esp': 0x5000010, 'claw:Hunterborn.esp': 0x5000011, 'heart:Hunterborn.esp': 0x5000012, 'bone:Hunterborn.esp': 0x5000013 };
const WOLF = { name: 'Wolf', gives: [{ item: '3ad74:Skyrim.esm', name: 'Wolf Pelt' }, { item: '669a2:Skyrim.esm', name: 'Venison' }, { item: '3ad72:Skyrim.esm', name: 'Troll Fat' }] };

/* Everything the block is handed, as plain values a check can turn. */
function world(opts) {
  opts = opts || {};
  const w = { time: 1000, timers: [], said: [], views: {}, logs: [], given: {}, credits: 0, rank: opts.rank || 0,
    race: opts.race === undefined ? 'WolfRace' : opts.race, near: true, dead: true, stockState: { dressed: false, steps: [] } };
  w.body = opts.body || WOLF;
  w.inv = opts.inv || [];
  w.knife = opts.knife === undefined ? true : opts.knife;
  w.wears = 0;
  w.mp = {
    makeProperty() {}, set(id, key, v) { if (key === 'thornswoodCarcassView') w.views[id] = v; },
    get(id, key) { if (key === 'inventory') return { entries: w.inv }; throw new Error('no ' + key); },
    lookupEspmRecordById(id) {
      if (id !== 0x3ad74) return {};
      return { record: { type: 'MISC', fields: [{ type: 'KWDA', data: [0xea, 0x14, 0x09, 0x00] }] }, toGlobalRecordId: (x) => x };
    }
  };
  w.stock = {
    steps() { return JSON.parse(JSON.stringify(w.stockState)); },
    dress(ref, grant) { if (!w.dead || w.stockState.dressed) return { ok: false }; w.stockState.dressed = true; grant(); return { ok: true }; },
    part(ref, name, grant) {
      if (!w.dead || !w.stockState.dressed || w.stockState.steps.indexOf(name) >= 0) return { ok: false };
      if (grant() === false) return { ok: false };
      w.stockState.steps.push(name); return { ok: true };
    }
  };
  w.state = opts.state || { asked: {}, busy: {}, shownAt: 0 };
  w.env = {
    mp: w.mp, now: () => w.time, setTimeout(fn, ms) { w.timers.push({ at: w.time + ms, fn }); }, state: w.state,
    stock: () => w.stock, hunts: { 'wolf:Skyrim.esm': WOLF }, foods: { '669a2:Skyrim.esm': { k: 'food' } },
    gate() { if (!w.dead) return null; return w.near ? { body: w.body, pair: [1, 1] } : { refusal: 'Come closer to this carcass.' }; },
    idOf: (d) => IDS[d] || 0,
    give(actorId, goods) { goods.forEach((g) => { w.given[g.item] = (w.given[g.item] || 0) + g.count; }); return true; },
    gathered() {}, credit() { w.credits++; return ''; }, activity() {}, rankStep: () => w.rank,
    raceOf: () => w.race, randInt: (a) => a, saidInOrder: (p) => p.join(' and '),
    say(actorId, text) { w.said.push(text); }, log(...a) { w.logs.push(a.join(' ')); },
    knives: KNIVES,
    toolGate() { return w.knife ? null : 'You need a hunting knife in your pack for that.'; },
    wearTool() { w.wears++; return w.wearSays || null; }
  };
  w.work = create(w.env);
  w.run = function (ms) {
    const until = w.time + ms;
    for (;;) {
      w.timers.sort((a, b) => a.at - b.at);
      if (!w.timers.length || w.timers[0].at > until) break;
      const t = w.timers.shift(); w.time = Math.max(w.time, t.at); t.fn();
    }
    w.time = until;
  };
  w.cmd = (what) => w.work.command(['/carcass', what], 7, 7, (pid, line) => w.said.push(line));
  w.row = (step) => (w.views[7].steps || []).filter((r) => r.step === step)[0] || {};
  return w;
}

// ------------------------------------------------------------- A. sizes --
const sizes = world().work.SIZE_BY_RACE;
let hunts = null;
try { hunts = JSON.parse(read('game/data/hunts.json')); } catch (e) { hunts = null; }
yes('the hunt table is laid (game/data/hunts.json)', !!hunts);
if (hunts) {
  const races = {};
  Object.keys(hunts.hunts).forEach((b) => { const d = hunts.detail[b]; if (d && d.race) races[d.race] = true; });
  const missing = Object.keys(races).filter((r) => !Object.prototype.hasOwnProperty.call(sizes, r));
  yes('A1 every race with a row in the hunt table has a size (' + Object.keys(races).length + ' races' +
    (missing.length ? '; none for ' + missing.join(', ') : '') + ')', missing.length === 0);
}
const HUNTERBORN = { ChickenRace: 1, HareRace: 1, SkeeverRace: 1, MudcrabRace: 1, SlaughterfishRace: 1, DeerRace: 2, WolfRace: 2,
  FoxRace: 2, GoatRace: 2, DogRace: 2, BearBrownRace: 3, HorseRace: 3, SabreCatRace: 3, ChaurusRace: 3, CowRace: 4,
  BearBlackRace: 5, BearSnowRace: 5, HorkerRace: 5, TrollRace: 5, MammothRace: 7 };
const off = Object.keys(HUNTERBORN).filter((r) => sizes[r] !== HUNTERBORN[r]);
yes('A2 the animals Hunterborn sizes have its sizes' + (off.length ? ' (not ' + off.join(', ') + ')' : ''), off.length === 0);
yes('A3 every size is 1 to 7', Object.keys(sizes).every((r) => Number.isInteger(sizes[r]) && sizes[r] >= 1 && sizes[r] <= 7));
const unknown = world({ race: 'SomeNewRace' });
unknown.work.sizeOf(1); unknown.work.sizeOf(1);
yes('A4 a race nobody placed is worked as size 2, and the log says so once (' + unknown.logs.join(' | ') + ')',
  unknown.work.sizeOf(1) === 2 && unknown.logs.length === 1 && /SomeNewRace/.test(unknown.logs[0]));

// ----------------------------------------------------------- B. seconds --
function ms(race, rank) { const w = world({ race: race, rank: rank }); return w.work.stepMs(1, rank); }
yes('B1 a hare takes a novice 3 seconds a step (' + ms('HareRace', 0) + ' ms)', ms('HareRace', 0) === 3000);
yes('B2 a mammoth takes a novice 9 seconds and a master about 5 (' + ms('MammothRace', 0) + ', ' + ms('MammothRace', 3) + ' ms)',
  ms('MammothRace', 0) === 9000 && ms('MammothRace', 3) === 4950);
yes('B3 each rank is quicker than the one before it on the same body',
  ms('WolfRace', 0) > ms('WolfRace', 1) && ms('WolfRace', 1) > ms('WolfRace', 2) && ms('WolfRace', 2) > ms('WolfRace', 3));

// ------------------------------------------------------------- C. parts --
const parts = world().work;
yes('C1 a pelt with Skyrim\'s hide keyword (' + HIDE + ') is Skin\'s', parts.stepOf('3ad74:Skyrim.esm') === 'skin');
yes('C2 food is Butcher\'s', parts.stepOf('669a2:Skyrim.esm') === 'butcher');
yes('C3 anything else is Harvest\'s', parts.stepOf('3ad72:Skyrim.esm') === 'harvest');

// ------------------------------------------------------------- D. a step --
let w = world();
w.work.open(7, 99, 'wolf:Skyrim.esm');
yes('D1 the panel opens with Field dress the only step that can be pressed',
  w.views[7].open === true && w.row('dress').can === true && w.row('skin').can === false && w.row('butcher').can === false);
w.cmd('skin');
yes('D2 a part before Field dress is refused (' + w.views[7].note + ')', w.views[7].note === 'Field dress the Wolf first.' && !w.timers.length);
w.cmd('dress');
yes('D3 Field dress runs for its seconds (wolf, novice: ' + w.row('dress').of + ' ms)', w.row('dress').busy === true && w.row('dress').of === 4000);
w.cmd('skin');
yes('D4 one step at a time', w.timers.length === 1);
w.run(3999);
yes('D5 nothing is done before the time is up', w.stockState.dressed === false);
w.run(1);
yes('D6 then the body is field dressed and it is Hunter work (' + w.said.slice(-1)[0] + ')',
  w.stockState.dressed === true && w.credits === 1 && /^You field dress the Wolf\./.test(w.said.slice(-1)[0]));
w.cmd('skin'); w.run(4000);
yes('D7 Skin takes the pelt (' + w.said.slice(-1)[0] + ')', w.given['3ad74:Skyrim.esm'] === 1 && w.row('skin').done === true);
w.cmd('harvest'); w.near = false; w.run(4000);
yes('D8 walking off ends the step and takes nothing (' + w.said.slice(-1)[0] + ')',
  !w.given['3ad72:Skyrim.esm'] && w.row('harvest').done === false && w.said.slice(-1)[0] === 'Come closer to this carcass.');
w.near = true; w.cmd('harvest'); const saidBefore = w.said.length; w.cmd('close'); w.run(4000);
yes('D9 Close ends a step under way: nothing taken and nothing said', !w.given['3ad72:Skyrim.esm'] && w.views[7].open === false && w.said.length === saidBefore);
w.work.open(7, 99, 'wolf:Skyrim.esm'); w.cmd('butcher'); w.dead = false; w.run(4000);
yes('D10 a body that stood back up before the step ended gives nothing (' + w.said.slice(-1)[0] + ')',
  !w.given['669a2:Skyrim.esm'] && w.said.slice(-1)[0] === 'The Wolf stood back up before you finished.');
const kept = { asked: {}, busy: {}, shownAt: 0 };
const before = world({ state: kept });
before.work.open(7, 99, 'wolf:Skyrim.esm'); before.cmd('dress');
const after = world({ state: kept });
after.time = before.time; after.run(4000);
yes('D11 a reload finishes a step under way, once', after.stockState.dressed === true && after.credits === 1 && Object.keys(kept.busy).length === 0);

// ------------------------------------------------- F. Hunterborn's parts --
const g = (item, name, count) => ({ item: item, name: name, count: count || 1 });
const HB_WOLF = { name: 'Wolf', gives: WOLF.gives, hb: {
  animal: 'Wolf', carcass: 'c:Hunterborn.esp',
  pelts: [g('p0:Hunterborn.esp', 'Wolf Pelt (Poor)'), g('3ad74:Skyrim.esm', 'Wolf Pelt'), g('p2:Hunterborn.esp', 'Wolf Pelt (Fine)'),
    g('p3:Hunterborn.esp', 'Wolf Pelt (Flawless)')],
  parts: [[g('tooth:Hunterborn.esp', 'Canine Tooth')], [g('tooth:Hunterborn.esp', 'Canine Tooth'), g('claw:Hunterborn.esp', 'Wolf Claws')],
    [g('tooth:Hunterborn.esp', 'Canine Tooth', 2), g('claw:Hunterborn.esp', 'Wolf Claws', 2), g('heart:Hunterborn.esp', 'Wolf Heart')]],
  bones: [g('bone:Hunterborn.esp', 'Animal Bone, Small')] } };
const knives = world().work.HUNTING_KNIVES;
knives.forEach((d, i) => { IDS[d] = 0x6000000 + i; });
const holding = (i) => [{ baseId: 0x6000000 + i, count: 1 }];
function names(opts, step) {
  const v = world(Object.assign({ body: HB_WOLF }, opts));
  v.work.open(7, 99, 'wolf:Skyrim.esm');
  return v.row(step).parts.join(', ');
}
yes('F1 Hunterborn lists eleven knives, Stone first and Dragonbone last', knives.length === 11 &&
  knives[0] === '1b481:Hunterborn.esp' && knives[10] === '7992:Hunterborn.esp');
const tiers = [0, 3, 4, 7, 8, 10].map((i) => world({ inv: holding(i) }).work.knifeTier(7));
yes('F2 a knife\'s tier is its third of the list: Stone and Steel 0, Dwarven and Glass 1, Ebony and Dragonbone 2, none 0 (' +
  tiers.join(' ') + ')', tiers.join(' ') === '0 0 1 1 2 2' && world().work.knifeTier(7) === 0);
yes('F3 the best knife in the pack counts', world({ inv: holding(0).concat(holding(9)) }).work.knifeTier(7) === 2);
yes('F4 a novice with no knife skins the poorest pelt and harvests the first tier (' + names({}, 'skin') + '; ' + names({}, 'harvest') + ')',
  names({}, 'skin') === 'Wolf Pelt (Poor)' && names({}, 'harvest') === 'Canine Tooth');
yes('F5 an ebony knife lifts a novice one grade, to the game\'s own pelt (' + names({ inv: holding(8) }, 'skin') + ')',
  names({ inv: holding(8) }, 'skin') === 'Wolf Pelt' && names({ inv: holding(8) }, 'harvest') === 'Canine Tooth, Wolf Claws');
yes('F6 an advanced Hunter with a plain knife gets the same as that novice', names({ rank: 1, inv: holding(2) }, 'skin') === 'Wolf Pelt');
yes('F7 an expert with an ebony knife skins a flawless pelt; an expert with a plain one a fine one',
  names({ rank: 2, inv: holding(8) }, 'skin') === 'Wolf Pelt (Flawless)' && names({ rank: 2 }, 'skin') === 'Wolf Pelt (Fine)');
yes('F8 a master gets the best the animal has, the third tier of parts at most',
  names({ rank: 3 }, 'skin') === 'Wolf Pelt (Flawless)' && names({ rank: 3 }, 'harvest') === 'Canine Tooth, Wolf Claws, Wolf Heart');
yes('F9 Butcher gives the body\'s meat and its bones', names({}, 'butcher') === 'Venison, Animal Bone, Small');
w = world({ body: HB_WOLF, rank: 3 });
w.work.open(7, 99, 'wolf:Skyrim.esm');
w.cmd('dress'); w.run(20000); w.cmd('harvest'); w.run(20000);
yes('F10 Hunterborn\'s counts are given as listed, not rolled (' + JSON.stringify(w.given) + ')',
  w.given['tooth:Hunterborn.esp'] === 2 && w.given['claw:Hunterborn.esp'] === 2 && w.given['heart:Hunterborn.esp'] === 1 &&
  !w.given['3ad72:Skyrim.esm']);
w.cmd('skin'); w.run(20000);
yes('F11 Skin gives one pelt and not the body\'s own as well', w.given['p3:Hunterborn.esp'] === 1 && !w.given['3ad74:Skyrim.esm']);
const bare = world({ body: { name: 'Fox', gives: [g('3ad74:Skyrim.esm', 'Fox Pelt')] }, rank: 3, inv: holding(10) });
bare.work.open(7, 99, 'wolf:Skyrim.esm');
yes('F12 a body Hunterborn has no animal for gives its own parts, whatever the knife', bare.row('skin').parts.join() === 'Fox Pelt');

// ------------------------------------------------- G. the hunting knife --
const NO_KNIFE = 'You need a hunting knife in your pack for that.';
w = world({ knife: false });
yes('G1 no knife: the press says so and no panel opens', w.work.open(7, 99, 'wolf:Skyrim.esm') === NO_KNIFE && !w.views[7] && !w.state.asked[7]);
w = world();
w.work.open(7, 99, 'wolf:Skyrim.esm');
w.knife = false; w.cmd('dress');
yes('G2 a knife put down with the panel open: the step does not start, and the panel says why',
  !w.state.busy[99] && w.views[7].note === NO_KNIFE);
w.knife = true; w.cmd('dress'); w.knife = false; w.run(20000);
yes('G3 a knife put down while a step runs: it is not paid and nothing wears',
  !w.stockState.dressed && w.wears === 0 && w.said.indexOf(NO_KNIFE) >= 0);
w = world({ rank: 3 });
w.wearSays = 'Your hunting knife is worn thin. It has a little work left in it.';
w.work.open(7, 99, 'wolf:Skyrim.esm');
w.cmd('dress'); w.run(20000);
const dressedLine = w.said[w.said.length - 1];
w.cmd('skin'); w.run(20000); w.cmd('harvest'); w.run(20000); w.cmd('butcher'); w.run(20000);
yes('G4 one use a body, at Field dress, and its warning is said with the line (' + w.wears + ' uses; "' + dressedLine + '")',
  w.wears === 1 && /^You field dress the Wolf\. Your hunting knife is worn thin\./.test(dressedLine));
yes('G5 the tool block lists the eleven knives worst to best, hands the iron one and wears the best',
  KNIVES.length === 11 && KNIVES[0] === '1b481:Hunterborn.esp' && KNIVES[10] === '7992:Hunterborn.esp' &&
  toolRow[1] === '6956:Hunterborn.esp' && KNIVES[2] === toolRow[1]);
yes('G6 the panel is handed that list, the Hunter\'s gate and the Hunter\'s wear',
  /knives: TOOLS\.hunter\.accept,\s*toolGate: function \(actorId\) \{ return toolGate\(actorId, 'hunter'\); \},\s*wearTool: function \(actorId\) \{ return wearTool\(actorId, 'hunter'\); \}/.test(gm));

// ------------------------------------------------------------ E. wiring --
const order = JSON.parse(read('game/gamemode/order.json')).parts;
yes('E1 the block is built right after the scripted activators, whose huntGate it is handed',
  order.indexOf('carcass.ts') === order.indexOf('scripted-activators.ts') + 1);
yes('E2 the press opens the panel: loot() hands a Hunter\'s press to it after huntGate',
  /const check = huntGate\(actorId, refrId, baseDesc\);[\s\S]{0,400}work\.open\(actorId, refrId, baseDesc\)/.test(gm));
yes('E3 /carcass goes to the block', /if \(word === '\/carcass'\) \{[\s\S]{0,300}carcassWork\.command\(parts, actorId, profileId, toProfile\)/.test(gm));
const front = read('game/plugins/thornswood-front.js');
yes('E4 the front plugin loads the page and holds the keyboard while it is open',
  /const OVERLAYS = \[[^\]]*'thornswood-carcass\.js'/.test(front) && /carcass: 'thornswoodCarcass'/.test(front) &&
  /what === 'carcass:opened'\) \{ T\.claimFocus\('carcass', true\)/.test(front) && /what === 'carcass:closed'\) \{ T\.claimFocus\('carcass', false\)/.test(front));
const page = read('game/ui/thornswood-carcass.js');
yes('E5 the page sends /carcass <step> and /carcass close, and nothing else',
  /net\('\/carcass ' \+ button\.getAttribute\('data-step'\)\)/.test(page) && /net\('\/carcass close'\)/.test(page) &&
  (page.match(/net\('/g) || []).length === 2);
yes('E6 the commands page has the line, never typed', /\| `\/carcass dress`, `skin`, `harvest`, `butcher`, `\/carcass close` \|[^\n]*Never typed/.test(read('docs/systems/commands.md')));
yes('E7 the body lies 15 minutes', /const HUNT_TUNING = \{\s*bodySeconds: 900\s*\};/.test(gm));
yes('E8 the hunter page says so', /lies for 15 minutes/.test(read('docs/systems/classes/hunter.md')) &&
  /## The carcass panel/.test(read('docs/systems/classes/hunter.md')));

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
