// test-8415-dwemer-scrap.js
//
//     node tests/test-8415-dwemer-scrap.js
//
// #8415: every Dwarven Metal Ingot is smelted from Large Dwemer Plate Metal,
// and nothing handed the scrap out, so no recipe that asks for an ingot could
// be made; the makers check missed it because it followed only the inputs of
// rows somebody owns. Patrick, 7 Dec 2026, on his page, "A and B": a Miner
// breaks the scrap off wreckage in the Dwemer ruins at expert, and a Warrior
// who destroys a Dwemer machine is handed it as the kill's spoils. Held here,
// with no game and no network:
//
//   W  WARRIOR_SPOILS in game/gamemode.js: the plate, every Dwemer machine
//      race the kill lines name and no other, one plate for every two pieces
//      the kill is worth; warriorSpoilsFor hands them whole to the killer and
//      says so, hands nothing off any other body, and says what is wrong when
//      the load order lacks the plate.
//   D  mp.onDeath hands the spoils inside the Warrior's own branch, after the
//      kill's work, and says the rank and the spoils in one line.
//   S  scripts/dev/Build-ItemSources.js reads WARRIOR_SPOILS: the plate is
//      gathered by the Warrior, so the makers check sees a maker.
//   M  the makers check follows an open row's inputs: Build-RecipeTable.ps1
//      writes inputItems on every open row, Build-ItemSources.js asks for
//      them, and Check-Makers.waiting.json no longer holds the plate.
//   P  the warrior page says what a Dwemer machine leaves.
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const ROOT = path.join(__dirname, '..');
const CR = String.fromCharCode(13);

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); } else { fail++; console.log('FAIL  ' + what); }
}
function read(rel) { return fs.readFileSync(path.join(ROOT, rel), 'utf8').replace(/^﻿/, '').split(CR).join(''); }
function slice(src, start, end) {
  const a = src.indexOf(start);
  if (a < 0) { return null; }
  const b = src.indexOf(end, a + start.length);
  return b < 0 ? null : src.slice(a, b + end.length);
}

const gm = read('game/gamemode.js');
const PLATE = 'c8864:Skyrim.esm';

// ------------------------------------------------------------------ W --
const spoilsText = slice(gm, 'const WARRIOR_SPOILS = {', '\n};');
const killText = slice(gm, 'const WARRIOR_KILL = {', '\n};');
const spoilsFn = slice(gm, 'function warriorSpoils(raceEdid) {', '\n}\n');
const forFn = slice(gm, 'function warriorSpoilsFor(killerId, actorId) {', '\n}\n');
yes('W1 the gamemode carries WARRIOR_SPOILS, warriorSpoils and warriorSpoilsFor',
  !!spoilsText && !!killText && !!spoilsFn && !!forFn);
if (!(spoilsText && killText && spoilsFn && forFn)) {
  console.log('');
  console.log(pass + ' passed, ' + fail + ' failed');
  process.exitCode = 1;
  return;
}

function box(extra) {
  const b = Object.assign({ console: { log: function () {} } }, extra || {});
  vm.createContext(b);
  vm.runInContext(spoilsText + '\n' + killText + '\n' + spoilsFn + '\n' + forFn +
    '\nthis.WARRIOR_SPOILS = WARRIOR_SPOILS; this.WARRIOR_KILL = WARRIOR_KILL;' +
    ' this.warriorSpoils = warriorSpoils; this.warriorSpoilsFor = warriorSpoilsFor;', b);
  return b;
}
const B = box();
yes('W2 the spoils are Large Dwemer Plate Metal, the scrap the smelter takes',
  B.WARRIOR_SPOILS.item === PLATE && B.WARRIOR_SPOILS.name === 'Large Dwemer Plate Metal');

// The kill lines' Dwemer machines, read off WARRIOR_KILL itself.
const lines = B.WARRIOR_KILL.kinds.concat(B.WARRIOR_KILL.unnamed);
const machines = {};
lines.forEach(function (row) {
  row[2].forEach(function (race) {
    if (/^(DLC\d)?Dwarven|Forgemaster/i.test(race)) { machines[race] = row[1]; }
  });
});
const spoilRaces = Object.keys(B.WARRIOR_SPOILS.byRace);
yes('W3 every Dwemer machine on the kill lines gives scrap, and nothing else does (' + Object.keys(machines).sort().join(', ') + ')',
  Object.keys(machines).length >= 5 && Object.keys(machines).sort().join() === spoilRaces.slice().sort().join());
yes('W4 one plate for every two pieces the kill is worth',
  spoilRaces.every(function (r) { return B.WARRIOR_SPOILS.byRace[r] === machines[r] / 2; }));
yes('W5 a sphere gives 2, a centurion 4, a spider 1, whatever the case of the race id',
  B.warriorSpoils('DwarvenSphereRace') === 2 && B.warriorSpoils('dwarvencenturionrace') === 4 &&
  B.warriorSpoils('DwarvenSpiderRace') === 1);
yes('W6 a wolf, a draugr and no race at all give nothing',
  B.warriorSpoils('WolfRace') === 0 && B.warriorSpoils('DraugrRace') === 0 && B.warriorSpoils('') === 0);

function hand(race, gives) {
  const got = [], noted = [];
  const b = box({
    raceEdidOf: function () { return race; },
    addItemsAtomic: function (id, goods) { got.push({ id: id, goods: goods }); return gives; },
    economyGathered: function (id, item, n) { noted.push([id, item, n]); }
  });
  return { said: b.warriorSpoilsFor(0x14, 0xff000201), got: got, noted: noted };
}
{
  const s = hand('DwarvenSphereRace', true);
  yes('W7 a sphere hands its Warrior 2 plates in one write, counted in the hold economy, and says so',
    s.got.length === 1 && s.got[0].id === 0x14 && JSON.stringify(s.got[0].goods) === JSON.stringify([{ item: PLATE, count: 2 }]) &&
    JSON.stringify(s.noted) === JSON.stringify([[0x14, PLATE, 2]]) &&
    s.said === 'You pull 2 Large Dwemer Plate Metal out of the wreck.');
  const w = hand('WolfRace', true);
  yes('W8 a wolf hands nothing, writes no pack and says nothing', w.got.length === 0 && w.noted.length === 0 && w.said === '');
  const m = hand('DwarvenSpiderRace', false);
  yes('W9 a load order without the plate counts nothing and says to tell staff',
    m.noted.length === 0 && /nothing in this load order/.test(m.said) && /\/helpme/.test(m.said));
}

// ------------------------------------------------------------------ D --
{
  const ev = read('game/gamemode/event-handlers.ts');
  const at = ev.indexOf("mp.onDeath = guard('onDeath'");
  const branch = ev.indexOf("if (st && st.prof === 'warrior' && st.half) {", at);
  const credit = ev.indexOf('creditWork(kid, st.half, killPieces(actorId))', branch);
  const spoils = ev.indexOf('warriorSpoilsFor(kid, actorId)', branch);
  const close = ev.indexOf('\n        }\n', branch);
  yes('D1 the spoils are handed in the Warrior\'s own branch of mp.onDeath, after the kill\'s work',
    at >= 0 && branch > at && credit > branch && spoils > credit && spoils < close);
  yes('D2 warriorSpoilsFor is called nowhere else', ev.split('warriorSpoilsFor(').length === 3);
  const after = ev.slice(spoils, close);
  yes('D3 the rank and the spoils are said together, once', /\[raised, took\]/.test(after) &&
    after.split('notify(kid').length === 2 && after.split('say(kid').length === 2);
}

// ------------------------------------------------------------------ S --
{
  const src = read('scripts/dev/Build-ItemSources.js');
  yes('S1 Build-ItemSources.js reads WARRIOR_SPOILS out of the gamemode',
    src.indexOf("literalAfter('const WARRIOR_SPOILS = ')") >= 0);
  yes('S2 and gives its item a gathered source by the Warrior',
    /add\(spoils\.item, \{ kind: 'gathered', by: 'warrior'/.test(src));
}

// ------------------------------------------------------------------ M --
{
  const rt = read('scripts/dev/Build-RecipeTable.ps1');
  const open = slice(rt, "$doc.Add('  \"unowned\": {')", "$doc.Add('  },')");
  yes('M1 Build-RecipeTable.ps1 writes every open row\'s inputs, as it writes an owned row\'s',
    !!open && open.indexOf('"inputItems": \' + (InputsJson $recipes[$desc])') >= 0);
  const src = read('scripts/dev/Build-ItemSources.js');
  const loop = slice(src, '// Recipes nobody owns', 'id); });');
  yes('M2 Build-ItemSources.js asks for each input of a live open row',
    !!loop && /\(r\.inputItems \|\| \[\]\)\.forEach\(function \(it\) \{ asked\(/.test(loop));
  const waiting = JSON.parse(read('scripts/dev/Check-Makers.waiting.json'));
  yes('M3 Check-Makers.waiting.json no longer holds the plate',
    !(waiting.items || []).some(function (r) { return r.desc === PLATE; }));
}

// ------------------------------------------------------------------ P --
{
  const page = read('docs/systems/professions/warrior.md');
  const part = slice(page, '## What a Dwemer machine leaves you', '\n## ');
  yes('P1 the warrior page says what a Dwemer machine leaves, plate counts and all',
    !!part && /A dwarven spider: 1 plate/.test(part) && /dwarven ballista: 2 plates/.test(part) &&
    /A dwarven centurion: 4 plates/.test(part));
}

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
if (fail) { process.exitCode = 1; }
