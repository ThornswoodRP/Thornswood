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
//      them, and the plate no longer waits for a maker.
//   P  the warrior page says what a Dwemer machine leaves.
//   A  the Miner's half: tests/dwemer-wreckage-cases.py (the content
//      plugin's wreckage vein and Build-LastPlugin.py step 10e's hold on
//      each row) passes; the wreckage's ore is ranked expert by RANK_BY_ORE;
//      step 10e reads game/data/dwemer-wreckage.json, places each row as the
//      plugin's own record and lists it in the manifest; the measure and the
//      builder keep the same ids; the committed table keeps to them and to
//      the ruins (none of Markarth's halls); the content plugin's description
//      names the wreckage; and the miner page says who breaks it and where.
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { spawnSync } = require('child_process');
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
    if (/^(DLC\d)?Dwarven/i.test(race) || /^DLC\d(LD_)?Forgemaster/i.test(race)) { machines[race] = row[1]; }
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
  // A creature staff made with /spawn pays nothing (#4776), spoils included.
  const branch = ev.indexOf("if (st && st.prof === 'warrior' && st.half && !staffSpawned) {", at);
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
  const waiting = require('../scripts/dev/Check-Makers.js').waitingList(ROOT);
  yes('M3 the plate no longer waits for a maker',
    !waiting.items.some(function (r) { return r.desc === PLATE; }));
}

// ------------------------------------------------------------------ P --
{
  const page = read('docs/systems/professions/warrior.md');
  const part = slice(page, '## What a Dwemer machine leaves you', '\n## ');
  yes('P1 the warrior page says what a Dwemer machine leaves, plate counts and all',
    !!part && /A dwarven spider: 1 plate/.test(part) && /dwarven ballista: 2 plates/.test(part) &&
    /A dwarven centurion: 4 plates/.test(part));
}

// ------------------------------------------------------------------ A --
{
  let run = null;
  for (const exe of ['python', 'py', 'python3']) {
    const p = spawnSync(exe, [path.join(ROOT, 'tests', 'dwemer-wreckage-cases.py')], { encoding: 'utf8', maxBuffer: 1 << 24 });
    if (!p.error) { run = p; break; }
  }
  yes('A1 the wreckage vein and step 10e\'s cases pass (python tests/dwemer-wreckage-cases.py)', !!run && run.status === 0);
  if (!run || run.status !== 0) { console.log(run ? run.stdout + run.stderr : 'no python here'); }

  const ore = read('scripts/dev/Build-OreTable.ps1');
  const ranks = slice(ore, '$RANK_BY_ORE = [ordered]@{', '\n}');
  yes('A2 RANK_BY_ORE ranks Large Dwemer Plate Metal expert, with Patrick\'s answer as its reason',
    !!ranks && /'DwarvenPlateMetalLarge' = @\{ Rank = 'expert'; Why = 'Patrick, 7 Dec 2026, A on #8415/.test(ranks));

  const last = read('scripts/mods/Build-LastPlugin.py');
  const build = slice(last, 'def build(data_dir, tables_dir=None):', '\ndef ');
  yes('A3 step 10e reads the table, holds each row to its scrap, places it as the plugin\'s own record and lists it',
    !!build && /wreckage = wreckage_places\(wreck_table, plugins, win, blocked\)/.test(build) &&
    /for row, cg, scrap in wreckage:\n\s+pairs = \[\(b'NAME', struct\.pack\('<I', rn\.gid\(DWEMER_WRECKAGE_BASE\)\)\)/.test(build) &&
    /out\['new'\]\.append\(\(rn\.own\(row\['id'\]\), 0, pack_subrecords\(pairs\), scrap, cg\)\)/.test(build) &&
    /manifest\['dwemerWreckage'\] = \{/.test(build) && /manifest\['counts'\]\['dwemerWreckage'\] = len\(wreckage\)/.test(build));
  yes('A4 the wreckage\'s cells are copied, and a hold\'s cell is not counted twice',
    !!build && /wreckage_cells = set\(cells\) - had/.test(build) && /wreckage_cells -= set\(hold_cells\)/.test(build));

  const measure = read('scripts/dev/Measure-DwemerWreckage.js');
  const first = /const FIRST_ID = (0x[0-9A-F]+);/i.exec(measure);
  const lastId = /const LAST_ID = (0x[0-9A-F]+);/i.exec(measure);
  const ids = /DWEMER_WRECKAGE_IDS = \(\((0x[0-9A-F]+), (0x[0-9A-F]+)\), \((0x[0-9A-F]+), (0x[0-9A-F]+)\)\)/i.exec(last);
  const more = /const MORE_FIRST_ID = (0x[0-9A-F]+);[^\n]*\nconst MORE_LAST_ID = (0x[0-9A-F]+);/i.exec(measure);
  yes('A5 the measure and the builder give the wreckage the same ids, 0xE00 to 0xEFF and then the same ones past those (#10186)',
    !!first && !!lastId && !!ids && !!more && ids[3] === more[1] && ids[4] === more[2] && Number(first[1]) === 0xE00 && Number(lastId[1]) === 0xEFF &&
    Number(ids[1]) === 0xE00 && Number(ids[2]) === 0xEFF);

  const table = JSON.parse(read('game/data/dwemer-wreckage.json'));
  const rows = table.wreckage || [];
  const markarth = ['16df2:skyrim.esm', '30313:skyrim.esm', '36a72:skyrim.esm', '547f0:skyrim.esm'];
  const seen = {};
  yes('A6 the committed table keeps to those ids, each once, with every field the builder reads (' + rows.length + ' rows)',
    rows.every(function (r) {
      const ok = Number.isInteger(r.id) && ((r.id >= 0xE00 && r.id <= 0xEFF) || (r.id >= 0x200000 && r.id <= 0x2FFFFF)) && !seen[r.id] &&
        ['cell', 'from', 'fromBase'].every(function (k) { return typeof r[k] === 'string' && /^[0-9a-f]+:/i.test(r[k]); }) &&
        ['fromAt', 'pos', 'rot'].every(function (k) { return Array.isArray(r[k]) && r[k].length === 3; });
      seen[r.id] = true;
      return ok;
    }));
  yes('A7 and none of it stands in Markarth\'s halls',
    !rows.some(function (r) { return markarth.indexOf(r.cell.toLowerCase()) >= 0; }));

  const content = read('scripts/mods/Add-ContentRecords.py');
  yes('A8 the content plugin writes the wreckage, and its description has words for it',
    /^    \('ACTI', 'things to use'\),$/m.test(content) &&
    content.indexOf('out.append(dwemer_wreckage_record())') >= 0);

  const page = read('docs/systems/classes/miner.md');
  const part = slice(page, '## Dwemer wreckage', '\n## ');
  yes('A9 the miner page says an expert breaks the plate off the wreckage in the ruins, and none in Markarth',
    !!part && /at expert or above/.test(part) && /Large Dwemer Plate Metal/.test(part) && /Markarth/.test(part) &&
    /Below expert it gives nothing/.test(part));
  yes('A10 the leveled spots\' own NPCs never take an id the wreckage table names',
    !!last && /taken \|= \{row\['id'\] for row in wreck_table\.get\('wreckage', \[\]\)\}/.test(last) &&
    last.indexOf("taken |= {row['id'] for row in wreck_table") < last.indexOf('head_ids_left = spot_head_ids(head_keys, taken)'));
  yes('A11 the miner page\'s rank table has the plate at expert, with the table\'s ' + rows.length + ' heaps',
    page.indexOf('| Large Dwemer plate | Expert | ' + rows.length + ' | 1, and a chance of one more |') >= 0 &&
    !!part && part.indexOf('There are ' + rows.length + ' heaps') >= 0);
}

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
if (fail) { process.exitCode = 1; }
