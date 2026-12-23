// test-8082-cooked-restore.js
//
// #8082, Patrick, 5 December 2026: only properly cooked food restores health
// and stamina. Basic food and a burnt meal still count as food and restore
// neither; a plain or fine dish off a Cook's pot or oven does; potions still
// work.
//
// Cause: since #2682 every food group's own magic is taken away
// (FOOD_GROUPS.strip) and nothing in the server put any health or stamina
// back, so a cooked dish restored exactly what bread did: nothing. A fine
// dish is a record of its own that carries none of its plain dish's magic, so
// giving the dishes their vanilla magic back could not reach it; the restore
// is the needs block's, by the meal's group (NEEDS.foodGroup[...].restore).
//
// Runs the REAL needs block over a stand-in mp that holds each actor's bars
// and checks, without the game:
//   1. the rows: cooked, soup and feast restore; raw, ingredient, prepared and
//      drugs do not; the strip is unchanged, so no dish's own magic is back;
//   2. a plain dish, a soup and a fine dish restore a tenth of health and of
//      stamina, a feast a fifth, never past full, and magicka is untouched;
//   3. raw meat, bread, a cabbage, cheese, an apple, skooma and the Burnt Meal
//      restore nothing, and the Burnt Meal still slows stamina;
//   4. a meal inside the 8 seconds or on a full stomach restores nothing;
//   5. nobody down or dead is touched, and bars the server cannot read are
//      left alone;
//   6. potions: the potion window still lands the first potion whole.
// Read only.
'use strict';
const fs = require('fs');
const path = require('path');
const standInEngine = require('../../tests/stand-in-engine');
const ROOT = path.join(__dirname, '..', '..');
const CR = String.fromCharCode(13);
const TABLES = require('../../tests/gamemode-tables.js');
const gm = fs.readFileSync(path.join(ROOT, 'game', 'gamemode.js'), 'utf8').split(CR).join('');

let pass = 0, fail = 0;
function yes(what, ok) {
  if (ok) { pass++; console.log('PASS  ' + what); } else { fail++; console.log('FAIL  ' + what); }
}
// A table as the gamemode declares it: its file when it says table('NAME'),
// the line when the constant is written in it (#5191).
function table(name) {
  try { return TABLES.inGamemode(gm, name); } catch (e) { return null; }
}
const a = gm.indexOf('// ==== thornswood needs: hunger, thirst and exhaustion ====');
const b = gm.indexOf('// ==== end thornswood needs ====');
const needsBlock = (a >= 0 && b > a) ? gm.slice(a, b) : null;
const FOODS = table('FOODS');
const GROUPS = table('FOOD_GROUPS');

const DISHES = require('../data/cooked-dishes.json');
const COOKED = Object.fromEntries(Object.entries(DISHES).map(([desc,id]) => [desc,id.toString(16)+':Thornswood-Content.esp']));

const ids = {}; let next = 0x100;
[FOODS, GROUPS].forEach(function (t) { if (t) { for (const d in t.items) { if (!ids[d]) { ids[d] = next++; } } } });
Object.values(COOKED).forEach(desc => { if (!ids[desc]) { ids[desc]=next++; } });
const BURNT = GROUPS && GROUPS.quality && GROUPS.quality.burnt;
if (BURNT && !ids[BURNT]) { ids[BURNT] = next++; }
function idOf(d) { return ids[d] || 0; }

// The records this test eats.
const STEW = 'f431d:Skyrim.esm';        // Venison Stew, soup
const CHOP = '722bd:Skyrim.esm';        // Venison Chop, cooked
const FINE_CHOP = GROUPS && GROUPS.quality && GROUPS.quality.fine && GROUPS.quality.fine[CHOP];
const FEAST = '1a012:Thornswood-Content.esp';  // Harvest's End Roast
const RAW = '669a2:Skyrim.esm';         // Raw venison
const BREAD = '65c98:Skyrim.esm';
const CABBAGE = '64b3f:Skyrim.esm';
const CHEESE = '64b34:Skyrim.esm';     // Eidar Cheese Wheel, prepared
const APPLE = '64b2e:Skyrim.esm';      // Red Apple, ingredient
const SKOOMA = '57a7a:Skyrim.esm';
const POTION = '3eadd:Skyrim.esm';     // Potion of Minor Healing

function rig() {
  const needs = {}, bars = {}, down = {}, dead = {}, writes = [];
  const mp = standInEngine({
    makeProperty: function () { },
    get: function (id, key) {
      if (id === 0 && key === 'onlinePlayers') { return []; }
      if (key === 'worldOrCellDesc' || key === 'pos') { return null; }
      if (key === 'percentages') { return bars[id] ? JSON.parse(JSON.stringify(bars[id])) : undefined; }
      if (key === 'isDead') { return !!dead[id]; }
      return needs[id];
    },
    set: function (id, key, v) {
      if (key === 'percentages') { writes.push(id); bars[id] = JSON.parse(JSON.stringify(v)); return; }
      needs[id] = JSON.parse(JSON.stringify(v));
    }
  });
  const hurt = {
    exposed: function () { return false; },
    read: function (id) { return { down: down[id] ? { at: 1, until: 2 } : null }; }
  };
  const g = { __thornswoodHurt: hurt };
  const N = new Function('globalThis', 'mp', 'console', 'setInterval', 'clearInterval',
    'guard', 'notify', 'say', 'idOf', 'FOODS', 'FOOD_GROUPS', 'COOKED_DISHES', needsBlock + '\nreturn globalThis.__thornswoodNeeds;')(
    g, mp, { log: function () { } }, function () { return 0; }, function () { },
    function (n, f) { return f; }, function () { }, function () { }, idOf, FOODS, GROUPS, DISHES);
  return { N: N, needs: needs, bars: bars, down: down, dead: dead, writes: writes };
}

// ------------------------------------------------------------ 1. the rows --
yes('1 the needs block and the food table are in the built gamemode', !!needsBlock && !!GROUPS && !!FOODS);
let r = null;
try { r = needsBlock ? rig() : null; } catch (e) { console.log('rig threw: ' + e.message); }
const ok = !!r && !!r.N && !!r.N.NEEDS && typeof r.N.consumed === 'function';
yes('1 the needs block answers consumed and NEEDS', ok);
if (ok) {
  const rows = r.N.NEEDS.foodGroup;
  const same = function (x, h, s) { return !!x && x.health === h && x.stamina === s && Object.keys(x).length === 2; };
  yes('1 a cooked dish and a soup restore a tenth of health and stamina',
    same(rows.cooked.restore, 0.1, 0.1) && same(rows.soup.restore, 0.1, 0.1));
  yes('1 a feast restores twice as much', same(rows.feast.restore, 0.2, 0.2));
  yes('1 raw food, ingredients, prepared food and the drugs restore nothing',
    ['raw', 'ingredient', 'prepared', 'drugs'].every(function (k) { return !rows[k].restore; }));
  yes('1 hunger and thirst are unchanged: 8, 25, 25 and 10, 15, 15, 15, 40',
    rows.raw.food === 8 && rows.cooked.food === 25 && rows.soup.food === 25 && rows.soup.drink === 10 &&
    rows.ingredient.food === 15 && rows.prepared.food === 15 && rows.drugs.food === 15 && rows.feast.food === 40);
  yes('1 the Burnt Meal is no group, so no row reaches it', !!BURNT && !GROUPS.items[BURNT]);
  yes('1 the dishes\' own magic stays taken away (the six stripped groups)',
    JSON.stringify((GROUPS.strip.groups || []).slice().sort()) ===
    JSON.stringify(['cooked', 'drink', 'ingredient', 'prepared', 'raw', 'soup']) &&
    r.N.effectScale(1, idOf(STEW)) === 0 && r.N.effectScale(1, idOf(CHOP)) === 0 && r.N.effectScale(1, idOf(BREAD)) === 0);
}

let who = 1;
function person(food, health, stamina) {
  const id = who++;
  const n = r.N.fresh(); n.at = Date.now(); n.food = (typeof food === 'number') ? food : 30; n.drink = 30;
  r.needs[id] = n;
  r.bars[id] = { health: health === undefined ? 0.5 : health, magicka: 0.3, stamina: stamina === undefined ? 0.4 : stamina };
  return id;
}
function near(x, y) { return Math.abs(x - y) < 1e-9; }
function ate(desc, h, s, food) {
  const id = person(food, h, s);
  const line = r.N.consumed(id, idOf(desc));
  return { id: id, bars: r.bars[id], line: line, needs: r.needs[id] };
}

if (ok) {
  // ------------------------------------------- 2. a properly cooked meal --
  yes('2 every Cook dish has a distinct ordinary output in its original group',
    Object.keys(GROUPS.quality.fine).every(base => COOKED[base] && COOKED[base] !== base &&
      COOKED[base] !== GROUPS.quality.fine[base] && r.N.plainDishOf(idOf(COOKED[base])) === idOf(base)));
  const chop = ate(COOKED[CHOP]);
  yes('2 a plain venison chop restores a tenth of health and of stamina (0.5 to 0.6, 0.4 to 0.5)',
    near(chop.bars.health, 0.6) && near(chop.bars.stamina, 0.5));
  yes('2 and leaves magicka alone', near(chop.bars.magicka, 0.3));
  yes('2 and is still 25 hunger', Math.round(chop.needs.food - 30) === 25);
  const stew = ate(COOKED[STEW]);
  yes('2 a venison stew restores the same, and still warms',
    near(stew.bars.health, 0.6) && near(stew.bars.stamina, 0.5) && stew.needs.mealHelp === 'warm');
  yes('2 the fine venison chop is a fine record in the cooked group', !!FINE_CHOP && GROUPS.items[FINE_CHOP] === 'cooked');
  const fine = ate(FINE_CHOP);
  yes('2 a fine chop restores what its plain chop does', near(fine.bars.health, 0.6) && near(fine.bars.stamina, 0.5));
  yes('2 Harvest\'s End Roast is a feast', GROUPS.items[FEAST] === 'feast');
  const feast = ate(COOKED[FEAST]);
  yes('2 a feast restores a fifth (0.5 to 0.7, 0.4 to 0.6)', near(feast.bars.health, 0.7) && near(feast.bars.stamina, 0.6));
  const top = ate(COOKED[CHOP], 0.95, 1);
  yes('2 never past full', top.bars.health === 1 && top.bars.stamina === 1);
  const writesBefore = r.writes.length;
  const full = ate(COOKED[CHOP], 1, 1);
  yes('2 full bars are not written again', r.writes.length === writesBefore && full.bars.health === 1);

  // ---------------------------------- 3. basic food and the burnt meal --
  for (const generic of [CHOP, STEW, FEAST]) {
    const e = ate(generic);
    yes('3 a copy from world stock (' + generic + ') feeds without restoring',
      e.bars.health === 0.5 && e.bars.stamina === 0.4 && e.needs.food > 30);
  }
  [[RAW, 'raw venison'], [BREAD, 'bread'], [CABBAGE, 'a cabbage'], [CHEESE, 'a cheese wheel'], [APPLE, 'an apple'], [SKOOMA, 'skooma']].forEach(function (pair) {
    const w = r.writes.length;
    const e = ate(pair[0]);
    yes('3 ' + pair[1] + ' restores no health or stamina, and still feeds',
      r.writes.length === w && e.bars.health === 0.5 && e.bars.stamina === 0.4 && e.needs.food > 30);
  });
  {
    const w = r.writes.length;
    const burnt = ate(BURNT);
    yes('3 the Burnt Meal restores no health or stamina', r.writes.length === w && burnt.bars.health === 0.5 && burnt.bars.stamina === 0.4);
    yes('3 and is still 8 hunger', Math.round(burnt.needs.food - 30) === 8);
    let slow = null;
    try { slow = r.N.effects(burnt.id, r.N.read(burnt.id)).staminaRateMult; } catch (e) { slow = null; }
    yes('3 and its slow stamina still lands (-10%)', slow === -10);
  }

  // -------------------------------------- 4. only a meal that went down --
  {
    const id = person();
    r.N.consumed(id, idOf(COOKED[CHOP]));
    const after1 = JSON.stringify(r.bars[id]);
    r.N.consumed(id, idOf(COOKED[STEW]));   // inside the 8 seconds
    yes('4 a dish inside the 8 seconds restores nothing', JSON.stringify(r.bars[id]) === after1);
    const stuffed = ate(COOKED[CHOP], 0.5, 0.4, 95);
    yes('4 a dish on a full stomach restores nothing', stuffed.bars.health === 0.5 && stuffed.bars.stamina === 0.4);
  }

  // ------------------------------------------------- 5. down, dead, unread --
  {
    const id = person(); r.down[id] = true;
    r.N.consumed(id, idOf(COOKED[CHOP]));
    yes('5 somebody down is not put back on their feet by a meal', r.bars[id].health === 0.5 && r.bars[id].stamina === 0.4);
    const d = person(); r.dead[d] = true;
    r.N.consumed(d, idOf(COOKED[CHOP]));
    yes('5 nor is the dead', r.bars[d].health === 0.5);
    const u = person(); delete r.bars[u];
    let threw = false;
    try { r.N.consumed(u, idOf(COOKED[CHOP])); } catch (e) { threw = true; }
    yes('5 bars the server cannot read are left alone, and the meal still lands',
      !threw && r.bars[u] === undefined && Math.round(r.needs[u].food - 30) === 25);
  }

  // ---------------------------------------------------------- 6. potions --
  yes('6 a healing potion is still a potion, the first one whole', r.N.effectScale(77, idOf(POTION)) === 1);
  yes('6 a brewed potion lands whole', r.N.effectScale(78, 0xff000123) === 1);
}

console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
