#!/usr/bin/env node
'use strict';
/*
  Build-ProfessionGuides.js (#3165)

      node scripts/dev/Build-ProfessionGuides.js           write the guides file
      node scripts/dev/Build-ProfessionGuides.js --check   fail when it is stale

  The K panel's Profession guides page, one page per profession (Patrick's
  answer A on #3165, 22 Oct: "a page per profession on the K panel"). Each
  page says what the profession makes, where its materials come from and how
  it ranks up. Every fact on it is read here out of what the server itself
  runs on, so the page cannot say something the server does not do:

    game/data/recipes.json        the rows the recipe book counts (every row
                                  not marked book "cut", the same 643 rows
                                  the gamemode's RECIPES_BY_ID table carries
                                  with a half), their families and ranks, and
                                  what each one asks for, with the class that
                                  gathers it and the rung that class needs
    game/data/mine-buildings.json which mines hold which ore, by vein count
    game/data/hunts.json          which animals give which part
    game/gamemode-tables          BENCH_ACCESS (who each bench opens for, at
                                  which rank, #5191)
    game/gamemode                 MANEUVERS (a warrior's), and
                                  the numbers of the ladder: workPerRank, the
                                  rest a piece costs, CRAFT_REST, partyBonus,
                                  a mage's study work and TOOL_USES, read out
                                  of what the parts build, the file the server
                                  runs, made in memory (#5348)

  It writes a file of its own, game/ui/thornswood-profession-guides.js, which
  puts the facts on window.ThornswoodTables.PROFESSION_GUIDES. It is a step of
  the content chain (scripts/mods/content-tables.json, #6193): until then it
  spliced a line into the K panel's code, and nothing rebuilt it when the load
  order moved, so the guides kept the committed tables while dev ran the box's.

  The page is a browser drawn over a running Skyrim, and the server sends the
  panel on every write, so the guide rides in the page as an overlay file the
  front injects rather than on the character's property: it is the same for
  everybody, and a person's own rank and count on it come from the panel the
  server already sends.

  The sentences around these facts are the page's own (GUIDE_TEXT in
  thornswood-skills.js, which reads the facts with guidesNow() when it draws a
  page). game/tests/test-3165-profession-guides.js holds the two together and
  runs --check.
*/
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..', '..');
const OUT = path.join(ROOT, 'game', 'ui', 'thornswood-profession-guides.js');
const PREFIX = '(window.ThornswoodTables = window.ThornswoodTables || {}).PROFESSION_GUIDES = ';
const GAMEMODE = path.join(ROOT, 'game', 'gamemode');
// ONLY THESE PARTS of the gamemode (#11023): TOOL_USES, the ladder's
// workPerRank and study, MANEUVERS, the needs' work rest and CRAFT_REST, and
// partyBonus. content-tables.json names the same parts as this step's uses,
// and the content key takes no other part. A number that moves to another
// part is not found, and the step stops by name.
const GAMEMODE_READ = ['the-three-starting-tools.ts', 'progression.ts', 'warrior-maneuvers.ts', 'needs.ts', 'social.ts'];
const SOURCE = require('./gamemode-source.js');
const TABLES = require('./GamemodeTables.js');

const RANKS = ['novice', 'advanced', 'expert', 'master'];
// The profession keys of the K panel, in its order, and the halves of each.
const PROFESSIONS = ['warrior', 'mage', 'alchemist', 'cook', 'smith', 'enchanter', 'tailor', 'woodworker'];

/*
  What a person calls each bench, by the keyword BENCH_ACCESS names it by.
  The same words as docs/systems/professions.md's bench table. A bench that
  opens for a half and is not named here stops the build, so a new bench is
  given a name rather than shown as a keyword.
*/
const BENCH_WORDS = {
  BYOHCraftingOven: 'Oven',
  CraftingCookpot: 'Cookpot',
  isGrainMill: 'Grain mill',
  ThornswoodCraftingCharcoalKiln: 'Charcoal kiln',
  ThornswoodCraftingWoodworking: 'Woodworking bench',
  ThornswoodCraftingAlchemy: 'Alchemy lab',
  'the alchemy lab': 'Alchemy lab',
  'the arcane enchanter': 'Arcane enchanter',
  DLC2StaffEnchanter: 'Staff enchanter',
  ThornswoodCraftingSoulGem: 'Soul gem bench',
  CraftingSmithingSkyforge: 'Skyforge',
  DLC1CraftingDawnguard: 'Dawnguard bench',
  CraftingSmithingForge: 'Forge',
  CraftingTanningRack: 'Tanning rack',
  MCE_CraftingLoom: 'Loom',
  CraftingSmelter: 'Smelter',
  ThornswoodCraftingWritingDesk: 'Writing desk'
};

// How many materials a page lists, how many places beside each, and how many
// things it names as a first piece of work for each half.
const MATERIALS = 10;
const PLACES = 3;
const FIRST_WORK = 4;

function readJson(...bits) {
  return JSON.parse(fs.readFileSync(path.join(ROOT, ...bits), 'utf8').replace(/^﻿/, ''));
}

/** The one match of re in text, or a stop that names what is missing. */
function one(text, re, what) {
  const all = text.match(new RegExp(re.source, 'g')) || [];
  if (all.length !== 1) { throw new Error('the gamemode needs exactly one ' + what + ', found ' + all.length); }
  return re.exec(text);
}

/** The numbers of the ladder, out of the gamemode's own tuning. */
function ladderOf(gm) {
  const per = one(gm, /workPerRank: \{ advanced: (\d+), expert: (\d+), master: (\d+) \}/, 'workPerRank');
  const rest = one(gm, /\n {4}work: \{ novice: ([\d.]+), advanced: ([\d.]+), expert: ([\d.]+), master: ([\d.]+) \},/, 'needs work rest line');
  const craftRest = one(gm, /var CRAFT_REST = (\d+);/, 'CRAFT_REST');
  const party = one(gm, /partyBonus: ([\d.]+),/, 'partyBonus');
  const study = one(gm, /study: \{ perSpell: (\d+), perRank: (\d+), /, 'study');
  const tool = one(gm, /\nconst TOOL_USES = (\d+);/, 'TOOL_USES');
  return {
    per: { advanced: Number(per[1]), expert: Number(per[2]), master: Number(per[3]) },
    rest: { novice: Number(rest[1]), advanced: Number(rest[2]), expert: Number(rest[3]), master: Number(rest[4]) },
    craftRest: Number(craftRest[1]),
    party: Math.round(Number(party[1]) * 100),
    perSpell: Number(study[1]),
    perRank: Number(study[2]),
    toolUses: Number(tool[1])
  };
}

/** Each half's benches, as [ words, the lowest rank it opens at ], lowest rank first. */
function benchesOf(gm) {
  // The gamemode reads BENCH_ACCESS from its table file (#5191); gm is kept
  // for the callers that still read the gamemode's own lines.
  const access = TABLES.read('BENCH_ACCESS');
  const out = {};
  for (const id of Object.keys(access).sort()) {
    const b = access[id];
    if (b.shut || !b.halves) { continue; }
    for (const half of Object.keys(b.halves)) {
      const words = BENCH_WORDS[b.name];
      if (!words) { throw new Error('bench ' + b.name + ' (' + id + ') opens for ' + half + ' and has no name in BENCH_WORDS'); }
      const rank = b.halves[half];
      const list = out[half] = out[half] || [];
      const had = list.find(function (x) { return x[0] === words; });
      if (had) { if (RANKS.indexOf(rank) < RANKS.indexOf(had[1])) { had[1] = rank; } }
      else { list.push([words, rank]); }
    }
  }
  for (const half of Object.keys(out)) {
    out[half].sort(function (a, b) { return RANKS.indexOf(a[1]) - RANKS.indexOf(b[1]) || (a[0] < b[0] ? -1 : 1); });
  }
  return out;
}

/** A warrior's maneuvers, by half, in rank order: [ name, rank, stamina, seconds of wait ]. */
function maneuversOf(gm) {
  const start = gm.indexOf('  var MANEUVERS = {');
  const stop = start < 0 ? -1 : gm.indexOf('\n  };', start);
  if (start < 0 || stop < 0) { throw new Error('the gamemode has no MANEUVERS table'); }
  const table = new Function('return ' + gm.slice(gm.indexOf('{', start), stop + 4))();
  const out = {};
  for (const key of Object.keys(table)) {
    const r = table[key];
    (out[r.half] = out[r.half] || []).push([r.name, r.rank, r.stamina, r.cooldown]);
  }
  for (const half of Object.keys(out)) {
    out[half].sort(function (a, b) { return RANKS.indexOf(a[1]) - RANKS.indexOf(b[1]); });
  }
  return out;
}

/** Every ore, by name, with the mines that hold it, most veins first. */
function minesByOre() {
  const m = readJson('game', 'data', 'mine-buildings.json');
  const out = {};
  // Several tiers can lead to the same named mine. Rank each destination
  // by its richest single visit, without adding mutually exclusive rooms.
  const byOre = new Map();
  for (const id of Object.keys(m.buildings)) {
    const b = m.buildings[id];
    for (const ore of Object.keys(b.ores || {})) {
      if (!byOre.has(ore)) byOre.set(ore, new Map());
      const sites = byOre.get(ore);
      sites.set(b.name, Math.max(sites.get(b.name) || 0, b.ores[ore]));
    }
  }
  for (const [ore, sites] of byOre) {
    out[ore] = Array.from(sites, ([name, veins]) => ({ name, veins }));
    out[ore].sort(function (a, b) { return b.veins - a.veins || (a.name < b.name ? -1 : 1); });
  }
  return out;
}

/*
  Every animal part, by name, with the animals that give it. An animal with a
  name of its own (a unique, one record) is left out where its kind is there:
  the page names kinds of animal, the ones a hunter meets more than once.
*/
function animalsByPart() {
  const h = readJson('game', 'data', 'hunts.json');
  const records = {};
  for (const id of Object.keys(h.hunts)) { records[h.hunts[id].name] = (records[h.hunts[id].name] || 0) + 1; }
  const out = {};
  for (const id of Object.keys(h.hunts)) {
    const a = h.hunts[id];
    for (const g of a.gives || []) {
      const list = out[g.name] = out[g.name] || [];
      if (list.indexOf(a.name) < 0) { list.push(a.name); }
    }
  }
  for (const part of Object.keys(out)) {
    out[part].sort(function (a, b) { return records[b] - records[a] || (a < b ? -1 : 1); });
  }
  return { out: out, records: records };
}

/** Every recipe of recipes.json by its editor id, owned, unowned and refused alike. */
function recipesByEditorId(recipes) {
  const out = {};
  for (const part of ['recipes', 'unowned', 'refused']) {
    for (const id of Object.keys(recipes[part] || {})) {
      const r = recipes[part][id];
      if (r && r.editorId && !out[r.editorId]) { out[r.editorId] = r; }
    }
  }
  return out;
}

function placesFor(item, who, mines, animals) {
  if (who === 'miner' && mines[item]) {
    return { list: mines[item].slice(0, PLACES).map(function (x) { return x.name; }), more: Math.max(0, mines[item].length - PLACES) };
  }
  if (who === 'hunter' && animals.out[item]) {
    // Kinds first: a unique stands in only where nothing else gives the part.
    const all = animals.out[item];
    const kinds = all.filter(function (n) { return animals.records[n] > 1; });
    const list = (kinds.length ? kinds : all);
    return { list: list.slice(0, PLACES), more: Math.max(0, list.length - PLACES) };
  }
  return null;
}

/*
  One material a profession's recipes ask for:
    [ name, recipes that ask for it, class, rank, bench it is made at or '',
      [ what that bench makes it out of ], [ where ], how many more places ]
  The class and rank are the ones the recipe table records: the class whose
  work the input rests on and the rung that class has to reach to gather it.
*/
function materialsOf(rows, byEditor, mines, animals) {
  const seen = {};
  for (const row of rows) {
    for (const inp of row.inputItems || []) {
      const m = seen[inp.name] = seen[inp.name] || { name: inp.name, uses: 0, inp: inp };
      m.uses++;
    }
  }
  const list = Object.keys(seen).map(function (k) { return seen[k]; });
  list.sort(function (a, b) { return b.uses - a.uses || (a.name < b.name ? -1 : 1); });
  return list.slice(0, MATERIALS).map(function (m) {
    const inp = m.inp;
    const who = inp.suppliedBy || inp.producedBy || '';
    const at = inp.suppliedAt || inp.producedAt || '';
    let bench = '', from = [], where = null;
    if (inp.hops >= 1 && inp.suppliedVia) {
      const via = byEditor[inp.suppliedVia];
      if (via && BENCH_WORDS[via.benchName]) { bench = BENCH_WORDS[via.benchName]; }
      const raw = (via && via.inputItems) || [];
      from = raw.map(function (x) { return x.name; });
      // Where the dearest of what it is made from is found: the one the rank
      // was set by, which is the one a person has to go furthest for.
      const dear = raw.slice().sort(function (a, b) {
        return RANKS.indexOf(b.suppliedAt || b.producedAt) - RANKS.indexOf(a.suppliedAt || a.producedAt);
      })[0];
      if (dear) { where = placesFor(dear.name, dear.suppliedBy || dear.producedBy, mines, animals); }
    } else {
      where = placesFor(inp.name, who, mines, animals);
    }
    return [m.name, m.uses, who, at, bench, from, where ? where.list : [], where ? where.more : 0];
  });
}

/*
  One half's recipes: [ family, novice, advanced, expert, master ] most rows
  first, the first things a novice can make, and how many rows ask for a race.
  The rows are the recipe book's: not cut, and not a roll's (the server's
  book counts neither), so the page and the book agree on every number.
*/
function halfOf(rows) {
  const fam = {};
  for (const r of rows) {
    const f = fam[r.family] = fam[r.family] || [r.family, 0, 0, 0, 0];
    f[1 + Math.max(0, RANKS.indexOf(r.rank))]++;
  }
  const families = Object.keys(fam).map(function (k) { return fam[k]; });
  families.sort(function (a, b) { return (b[1] + b[2] + b[3] + b[4]) - (a[1] + a[2] + a[3] + a[4]) || (a[0] < b[0] ? -1 : 1); });
  /*
    The first things a new novice can make: rows at novice that Skyrim lists
    with no perk, spell or item first (canBeMadeOnDayOne, the book's open) and
    no race. One from each family, the families with the most such rows
    first, so a Platewright reads a cuirass and a helmet rather than four
    ingots that happen to sort first.
  */
  const day1 = rows.filter(function (r) { return r.rank === 'novice' && r.canBeMadeOnDayOne === true && !r.race; });
  const byFam = {};
  for (const r of day1) { (byFam[r.family] = byFam[r.family] || []).push(r.name); }
  const first = Object.keys(byFam)
    .sort(function (a, b) { return byFam[b].length - byFam[a].length || (a < b ? -1 : 1); })
    .map(function (f) { return byFam[f].slice().sort()[0]; })
    .filter(function (n, i, all) { return all.indexOf(n) === i; })
    .slice(0, FIRST_WORK);
  return { count: rows.length, families: families, first: first,
           race: rows.filter(function (r) { return !!r.race; }).length };
}

/*
  The recipe book (the Esc menu's Spells and recipes): every recipe of the book by
  half, novice first, each one row:
    [ name, rank as 0 to 3, what it takes, what else it waits for, race ]
  What else is 0 for nothing, the desc of the spell a staff binds, or 1 for a
  condition Skyrim's own menu asks. The race is left off where none is asked.
*/
function recipeBook(book) {
  const out = {};
  for (const r of book) {
    const takes = (r.inputItems || []).map(function (i) { return i.name + (i.count > 1 ? ' x' + i.count : ''); }).join(', ');
    const spell = (r.needs || []).filter(function (n) { return n.ofType === 'SPEL' && n.ofDesc; })[0];
    const row = [r.name, Math.max(0, RANKS.indexOf(r.rank)), takes, spell ? spell.ofDesc : r.canBeMadeOnDayOne === true ? 0 : 1];
    if (r.race) { row.push(r.race); }
    (out[r.half.toLowerCase()] = out[r.half.toLowerCase()] || []).push(row);
  }
  for (const half of Object.keys(out)) {
    const seen = {};
    out[half] = out[half].filter(function (row) { const k = JSON.stringify(row); return seen[k] ? false : (seen[k] = true); })
      .sort(function (a, b) { return a[1] - b[1] || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0); });
  }
  return out;
}

function guides() {
  const gm = SOURCE.buildParts(GAMEMODE, GAMEMODE_READ);
  const recipes = readJson('game', 'data', 'recipes.json');
  const byEditor = recipesByEditorId(recipes);
  const mines = minesByOre();
  const animals = animalsByPart();
  const benches = benchesOf(gm);
  const maneuvers = maneuversOf(gm);
  const book = Object.keys(recipes.recipes).map(function (k) { return recipes.recipes[k]; })
    .filter(function (r) { return r.book !== 'cut' && !r.roll && r.half; });

  const out = { ladder: ladderOf(gm), professions: {}, recipes: recipeBook(book) };
  for (const key of PROFESSIONS) {
    const name = key.charAt(0).toUpperCase() + key.slice(1);
    const p = recipes.professions[name];
    if (!p) { throw new Error('game/data/recipes.json names no profession ' + name); }
    const page = { halves: {} };
    const mine = book.filter(function (r) { return r.owner === name; });
    for (const halfName of p.halves || []) {
      const half = halfName.toLowerCase();
      const rows = mine.filter(function (r) { return r.half === halfName; });
      const h = halfOf(rows);
      h.benches = benches[half] || [];
      if (maneuvers[half]) { h.maneuvers = maneuvers[half]; }
      page.halves[half] = h;
    }
    page.materials = materialsOf(mine, byEditor, mines, animals);
    out.professions[key] = page;
  }
  return out;
}

/** The guides file, LF, one line of facts. */
function text() {
  return '/* Built by scripts/dev/Build-ProfessionGuides.js out of game/data, game/gamemode-tables and game/gamemode. Do not hand edit.\n' +
    '   The Profession guides (#3165), read by game/ui/thornswood-skills.js, and the recipe book, by thornswood-menu-spells.js. */\n' +
    PREFIX + JSON.stringify(guides()) + ';\n';
}

/** The facts the file holds, read back without running it, or null. */
function read(file) {
  let t;
  try { t = fs.readFileSync(file || OUT, 'utf8').split('\r\n').join('\n'); } catch (e) { return null; }
  const a = t.indexOf('\n' + PREFIX);
  if (a < 0 || !t.endsWith(';\n')) { return null; }
  try { return JSON.parse(t.slice(a + 1 + PREFIX.length, -2)); } catch (e) { return null; }
}

if (require.main === module) {
  const code = cli();
  if (code !== undefined) process.exitCode = code;
}
// Run as a program. A function, so a stop is a return and not node's exit
// function, which can hang on Node 24 (#6036).
function cli() {
  const next = text();
  let now = null;
  try { now = fs.readFileSync(OUT, 'utf8'); } catch (e) { now = null; }
  if (process.argv.includes('--check')) {
    if (next !== now) {
      console.log('game/ui/thornswood-profession-guides.js is stale: run node scripts/dev/Build-ProfessionGuides.js');
      return 1;
    }
    console.log('PASS the profession guides match game/data, the gamemode tables and the gamemode');
    return 0;
  }
  if (next === now) { console.log('the profession guides are already up to date'); return 0; }
  fs.writeFileSync(OUT, next, 'utf8');
  console.log('wrote game/ui/thornswood-profession-guides.js');
}

module.exports = { text, read, guides, BENCH_WORDS, OUT, PREFIX };
