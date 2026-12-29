'use strict';
/*
  test-516-woodworking-benches.js

      node game/tests/test-516-woodworking-benches.js

  #516. Since #2529 the bows, arrows, bolts, our three fishing poles and the
  fish trap are made at Thornswood-Content.esp's woodworking bench, and no
  plugin places that bench. The server stands one beside the public forge of
  each town in game/data/woodworking-benches.json, which
  scripts/dev/Build-WoodworkingBenches.py works out of the plugins. This
  holds all of it together:

    T  the table: every site names a forge, a worldspace, a point and an
       angle, and what was measured there (the ground under it, the nearest
       solid thing); every town of the placement brief is either a site or
       skipped with its reason; no bench stands near a charcoal kiln
    G  the gamemode's WOODWORKING_BENCHES table is the table, row for row, and
       its STATIONS_THE_SERVER_STANDS the station table's rows the server
       stands (#6893)
    P  the bench is furniture in the repository's content plugin, carrying
       the woodworking keyword
    B  the table was built against the collection's own bytes and the
       repository's own plugins, so a new revision or a content change
       without a rebuild turns this red
    R  the 26 recipes #2529 moved are at the woodworking bench in
       game/data/recipes.json with every Woodworker row the forge carried
       (#3120, #6194), and the bench tables open it for the Woodwright
    S  the real property block over a pretend engine: at start every bench
       stands at its point next to its forge, turned before it is moved, so
       a game near it is sent the right angle; standing them again does
       nothing; a bench that is gone is stood again, once; after a restart
       the same references are used; a forge the server does not have in
       its worldspace places nothing and says so; there is no timer

  On a machine with the game (C:\Thornswood\Game\Data, or THORNSWOOD_DATA)
  holding the collection's bytes it also runs the builder with --check: the
  plugins give the committed table and block.
*/
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');
const zlib = require('zlib');
const { spawnSync } = require('child_process');
const standInEngine = require('../../tests/stand-in-engine');
const writeWhole = require('../../tests/fixtures/write-whole');
const ROOT = path.join(__dirname, '..', '..');
const CR = String.fromCharCode(13);
const read = (p) => fs.readFileSync(p, 'utf8').split(CR).join('');
const TABLE = path.join(ROOT, 'game', 'data', 'woodworking-benches.json');
const RECIPES = path.join(ROOT, 'game', 'data', 'recipes.json');
const CONTENT = path.join(ROOT, 'game', 'content', 'Thornswood-Content.esp');
const COLLECTION = path.join(ROOT, 'records', 'collection-plugins.json');
const TOOL = path.join(ROOT, 'scripts', 'dev', 'Build-WoodworkingBenches.py');
const GT = require('../../tests/gamemode-tables.js');
const source = read(path.join(ROOT, 'game', 'gamemode.js'));
const gm = GT.joined(source);
const BENCH = '154e2:Thornswood-Content.esp';
const KEYWORD = '154e1:Thornswood-Content.esp';
const OURS = ['Thornswood-Content.esp', 'Thornswood-Last.esp'];

let pass = 0, fail = 0;
function yes(w, c) { if (c) { pass++; console.log('PASS  ' + w); } else { fail++; console.log('FAIL  ' + w); } }
function done() {
  console.log('');
  console.log(pass + ' passed, ' + fail + ' failed');
  process.exitCode = fail ? 1 : 0;
}
function slice(src, start, end) {
  const a = src.indexOf(start);
  if (a < 0) { return null; }
  const b = src.indexOf(end, a + start.length);
  return b < 0 ? null : src.slice(a, b + end.length);
}
function near(a, b, eps) { return !!a && !!b && a.every((v, i) => Math.abs(v - b[i]) < (eps || 0.01)); }

const table = JSON.parse(fs.readFileSync(TABLE, 'utf8'));
const sites = table.benches || {};
const names = Object.keys(sites);
const order = JSON.parse(read(path.join(ROOT, 'records', 'load-order.json'))).loadOrder;

// ---------------------------------------------------------------- T
yes('T1 the table is the builder\'s and names the bench ' + BENCH,
    table.builtBy === 'scripts/dev/Build-WoodworkingBenches.py' && table.bench === BENCH && table.keyword === KEYWORD);
yes('T2 every site names its forge, worldspace, point and angle (' + names.length + ')', names.length > 0 &&
    names.every((s) => {
      const r = sites[s];
      return /^[0-9a-f]+:.+\.(esm|esp|esl)$/.test(r.forge) && /^[0-9a-f]+:.+\.(esm|esp)$/.test(r.cell) &&
        order.includes(r.forge.split(':')[1]) && order.includes(r.cell.split(':')[1]) &&
        Array.isArray(r.pos) && r.pos.length === 3 && r.pos.every(Number.isFinite) &&
        Number.isFinite(r.angle) && r.angle >= 0 && r.angle < 360 && typeof r.where === 'string' && r.where;
    }));
yes('T3 and what was measured there: the ground under it within a few units, and the nearest solid thing',
    names.every((s) => {
      const r = sites[s];
      return Array.isArray(r.groundUnder) && r.groundUnder[1] - r.groundUnder[0] <= 16 && (!r.nearest || r.nearest.units >= 30) &&
        r.pos[2] >= r.groundUnder[0] && r.pos[2] <= r.groundUnder[1] && typeof r.why === 'string' && r.why.length > 20;
    }));
// Whiterun's is the furthest, 906 units (13 metres) from Warmaiden's forge,
// across the street: nothing nearer is off the street and clear (#9902).
yes('T4 each bench stands by its forge, not across the town (within 920 units)',
    names.every((s) => Math.hypot(sites[s].pos[0] - sites[s].forgeAt[0], sites[s].pos[1] - sites[s].forgeAt[1]) < 920));
const BRIEF = ['whiterun', 'solitude', 'windhelm', 'markarth', 'riften', 'falkreath', 'dawnstar', 'morthal',
  'winterhold', 'riverwood', 'rorikstead', 'ivarstead', 'dragonbridge'];
const skipped = table.skipped || {};
yes('T5 every town of the placement brief has a bench or is skipped with its reason',
    BRIEF.every((t) => (sites[t] && !skipped[t]) || (!sites[t] && typeof skipped[t] === 'string' && skipped[t].length > 20)));
const CAPITALS = ['whiterun', 'solitude', 'windhelm', 'markarth', 'riften', 'falkreath', 'dawnstar'];
yes('T6 the seven hold capitals with a public forge and Riverwood each have a bench',
    CAPITALS.concat('riverwood').every((t) => !!sites[t]));
yes('T7 Whiterun\'s is not at the Skyforge, Riften\'s is at the Scorched Hammer\'s forge',
    !!sites.whiterun && sites.whiterun.forgeEdid !== 'CraftingBlackSmithForgeSkyforge' &&
    sites.whiterun.cell === '1a26f:Skyrim.esm' && !!sites.riften && sites.riften.forge === '53481:Skyrim.esm');

// The charcoal kilns are Thornswood-Content.esp's own references (#2337): no bench near one.
function subs(d) {
  const out = [];
  let i = 0, big = null;
  while (i + 6 <= d.length) {
    const t = d.toString('latin1', i, i + 4);
    let n = d.readUInt16LE(i + 4);
    if (t === 'XXXX') { big = d.readUInt32LE(i + 6); i += 6 + n; continue; }
    if (big !== null) { n = big; big = null; }
    out.push({ t: t, b: d.subarray(i + 6, i + 6 + n) });
    i += 6 + n;
  }
  return out;
}
const esp = fs.readFileSync(CONTENT);
const hs = esp.readUInt32LE(4);
const masters = subs(esp.subarray(24, 24 + hs)).filter((s) => s.t === 'MAST').map((s) => s.b.toString('latin1').replace(/\0+$/, ''));
const own = masters.length;
const records = {};      // own form id -> { tag, subs }
const arrowOverrides = {};
const placed = [];       // { base (full id), pos, world (full id) }
(function walk(p, end, world) {
  while (p + 24 <= end) {
    const tag = esp.toString('latin1', p, p + 4);
    const size = esp.readUInt32LE(p + 4);
    if (tag === 'GRUP') {
      const gtype = esp.readInt32LE(p + 12);
      walk(p + 24, p + size, gtype === 1 ? esp.readUInt32LE(p + 8) : world);
      p += size;
      continue;
    }
    const flags = esp.readUInt32LE(p + 8);
    const fid = esp.readUInt32LE(p + 12);
    let body = esp.subarray(p + 24, p + 24 + size);
    if (flags & 0x40000) { body = zlib.inflateSync(body.subarray(4)); }
    const ss = subs(body);
    if (tag === 'COBJ' && masters[fid >>> 24] === 'Dragonborn.esm' && [0x3cf53, 0x3cf54].includes(fid & 0xffffff)) {
      arrowOverrides[fid & 0xffffff] = ss;
    }
    if (tag === 'REFR') {
      const name = ss.find((s) => s.t === 'NAME');
      const data = ss.find((s) => s.t === 'DATA');
      if (name && data) { placed.push({ base: name.b.readUInt32LE(0), pos: [0, 1, 2].map((i) => data.b.readFloatLE(i * 4)), world: world }); }
    } else if ((fid >>> 24) === own) {
      records[fid & 0xffffff] = { tag: tag, subs: ss };
    }
    p += 24 + size;
  }
})(24 + hs, esp.length, 0);
function edid(r) { const e = r && r.subs.find((s) => s.t === 'EDID'); return e ? e.b.toString('latin1').replace(/\0+$/, '') : ''; }
const kilnBases = Object.keys(records).filter((k) => /^ThornswoodCraftingCharcoalKiln/.test(edid(records[k]))).map(Number);
// Since #2553 a kiln stands in each bench town, the walled cities' own worldspaces included, so each
// bench is held against every kiln in its worldspace (the content plugin's masters start with Skyrim.esm,
// so a Skyrim.esm worldspace keeps its own id there).
const kilns = placed.filter((r) => (r.base >>> 24) === own && kilnBases.indexOf(r.base & 0xffffff) >= 0 && r.world);
const worldOf = (cell) => /:Skyrim\.esm$/i.test(cell) ? parseInt(cell, 16) : -1;
yes('T8 no bench stands within 1,000 units of a charcoal kiln in its worldspace (' + kilns.length + ' kilns read)',
    kilns.length > 0 && names.every((s) =>
      kilns.every((k) => k.world !== worldOf(sites[s].cell) || Math.hypot(k.pos[0] - sites[s].pos[0], k.pos[1] - sites[s].pos[1]) > 1000)));

// ---------------------------------------------------------------- P
const benchRec = records[0x154e2];
const kwRec = records[0x154e1];
const kwda = benchRec && benchRec.subs.find((s) => s.t === 'KWDA');
const kws = kwda ? Array.from({ length: kwda.b.length / 4 }, (_, i) => kwda.b.readUInt32LE(i * 4)) : [];
yes('P1 the bench is furniture in the repository\'s content plugin, ThornswoodCraftingWoodworkingWorkbench',
    !!benchRec && benchRec.tag === 'FURN' && edid(benchRec) === 'ThornswoodCraftingWoodworkingWorkbench');
yes('P2 carrying the keyword ThornswoodCraftingWoodworking', !!kwRec && kwRec.tag === 'KYWD' &&
    edid(kwRec) === 'ThornswoodCraftingWoodworking' && kws.indexOf(((own << 24) | 0x154e1) >>> 0) >= 0);

// ---------------------------------------------------------------- B
const built = table.builtAgainst || [];
const record = JSON.parse(fs.readFileSync(COLLECTION, 'utf8'));
const rec = {};
for (const r of record.plugins) { rec[r.name.toLowerCase()] = r; }
yes('B1 the table records the bytes of every plugin in the active order (' + built.length + ')',
    order.includes('Skyrim.esm') && JSON.stringify(built.map((r) => r.name)) === JSON.stringify(order) &&
    built.every((r) => /^[0-9a-f]{64}$/.test(r.sha256) && r.size > 0));
const other = built.filter((r) => OURS.indexOf(r.name) < 0 &&
  !(rec[r.name.toLowerCase()] && rec[r.name.toLowerCase()].sha256.toLowerCase() === r.sha256 && rec[r.name.toLowerCase()].size === r.size));
yes('B2 every plugin but ours is the collection\'s own bytes, revision ' + record.revision +
    (other.length ? ' (not: ' + other.slice(0, 4).map((r) => r.name).join(', ') + '; rebuild the table)' : ''), other.length === 0);
// Thornswood-Last.esp is in no repository since #2791 step 3: its bytes are
// the ones its manifest names, which its recipe makes.
const lastNamed = JSON.parse(fs.readFileSync(path.join(ROOT, 'game', 'data', 'last-plugin.json'), 'utf8')).plugin;
const stale = OURS.filter((n) => {
  const row = built.find((r) => r.name === n);
  if (n === lastNamed.name) { return !row || row.sha256 !== lastNamed.sha256 || row.size !== lastNamed.size; }
  const p = path.join(ROOT, 'game', 'content', n);
  return !row || !fs.existsSync(p) || row.sha256 !== crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
});
yes('B3 and ours are the repository\'s, Thornswood-Last.esp the one its manifest names (after a content change, run scripts/mods/Rebuild-ContentTables.ps1)' +
    (stale.length ? ' (not: ' + stale.join(', ') + ')' : ''), stale.length === 0);

// ---------------------------------------------------------------- G
// The gamemode reads both from game/gamemode-tables (#5191).
let base = null, inBlock = null;
try { base = GT.inGamemode(gm, 'WOODWORKING_BENCH_BASE'); inBlock = GT.inGamemode(gm, 'WOODWORKING_BENCHES'); } catch (e) { inBlock = null; }
yes('G1 the gamemode carries WOODWORKING_BENCH_BASE and WOODWORKING_BENCHES', base !== null && !!inBlock);
yes('G2 and it is the table, row for row', !!inBlock && base === BENCH &&
    JSON.stringify(Object.keys(inBlock).sort()) === JSON.stringify(names.slice().sort()) &&
    names.every((s) => inBlock[s].forge === sites[s].forge && inBlock[s].cell === sites[s].cell &&
      near(inBlock[s].pos, sites[s].pos) && inBlock[s].angle === sites[s].angle && inBlock[s].where === sites[s].where));
// #6893: the stations the server stands, the station table's rows that say
// standBy server, each beside the room's furniture its row names.
const stationRows = JSON.parse(fs.readFileSync(path.join(ROOT, 'game', 'data', 'station-sites.json'), 'utf8')).sites;
const stoodNames = Object.keys(stationRows).filter((n) => stationRows[n].standBy === 'server').sort();
let stood = null;
try { stood = GT.inGamemode(gm, 'STATIONS_THE_SERVER_STANDS'); } catch (e) { stood = null; }
yes('G3 the gamemode carries STATIONS_THE_SERVER_STANDS, the station table\'s rows the server stands (' + stoodNames.length + '), row for row',
    !!stood && JSON.stringify(Object.keys(stood).sort()) === JSON.stringify(stoodNames) &&
    stoodNames.every((n) => ['where', 'kind', 'base', 'beside', 'cell', 'angle'].every((f) => stood[n][f] === stationRows[n][f]) &&
      near(stood[n].pos, stationRows[n].pos)));

// ---------------------------------------------------------------- R
const recipes = JSON.parse(fs.readFileSync(RECIPES, 'utf8').replace(/^\uFEFF/, ''));
const atBench = Object.keys(recipes.recipes || {}).concat(Object.keys(recipes.unowned || {}), Object.keys(recipes.refused || {}))
  .map((k) => (recipes.recipes[k] || (recipes.unowned || {})[k] || (recipes.refused || {})[k]))
  .filter((r) => r && r.bench === KEYWORD);
for (const [id, rank, materials] of [
  [0x3cf53, 'advanced', ['5ace5:Skyrim.esm', '5ada0:Skyrim.esm', '6f993:Skyrim.esm']],
  [0x3cf54, 'master', ['2b06b:Dragonborn.esm', '6f993:Skyrim.esm']]
]) {
  const recipe = recipes.recipes[id.toString(16) + ':Dragonborn.esm'];
  const conditions = (arrowOverrides[id] || []).filter(s => s.t === 'CTDA');
  yes('R0 the ' + rank + ' arrows have only the perk condition stripped by the last plugin',
    conditions.length === 1 && conditions[0].b.readUInt16LE(8) === 448);
  yes('R0 the ' + rank + ' arrows keep their original Woodwright rank, materials and batch size',
    recipe && recipe.bench === KEYWORD && recipe.half === 'Woodwright' && recipe.rank === rank &&
    recipe.makes === 24 && recipe.book !== 'cut' && recipe.inputItems.every(row => row.count === 1) &&
    JSON.stringify(recipe.inputItems.map(row => row.item).sort()) === JSON.stringify(materials));
}
// And the furniture (#2679, #9255): one recipe for each row of
// game/data/furniture.json whose type is on and whose category is made here.
// The crafting stations are made at the forge, whoever's work they are.
const furnitureDoc = JSON.parse(fs.readFileSync(path.join(ROOT, 'game', 'data', 'furniture.json'), 'utf8').replace(/^\uFEFF/, ''));
const furnitureOn = furnitureDoc.pieces.filter((p) => furnitureDoc.limits.types[p.type]);
const furnitureStations = furnitureOn.filter((p) => furnitureDoc.categories[p.category].smith).map((p) => p.item + ':Thornswood-Content.esp');
const furnitureOuts = furnitureOn.filter((p) => furnitureDoc.categories[p.category].bench === 'woodworking')
  .map((p) => p.item + ':Thornswood-Content.esp');
// And the Woodwright's forge rows #3120 moved to its home bench (movedFrom
// keeps the forge their mod put them at), and the cook's wooden ladle
// (#3162), a woodwright's, written by Add-ContentRecords.py at the same bench.
// #3120 moves every Woodworker row its mod put at a smithing forge (the forge
// or the Skyforge), and #5885 (#5037) the cut ones with the rest, so neither
// keeps one. The three weapon conversions the Last plugin hides are refused
// before assignment to a trade (#4509). Patrick's picks of 20 December
// (#9603) put Immersive Weapons and More Craftable Equipment pieces back in
// the book, so 29 recipes moved from a forge are made: 23 of Immersive
// Weapons, 3 of More Craftable Equipment and the 3 Riekling spears (the
// content build of 21 Dec 2026 counted them). A temper at the sharpening
// wheel is never seen by the server and is not moved (Build-RecipeTable.ps1).
const FORGES = ['CraftingSmithingForge', 'CraftingSmithingSkyforge'];
const benchMoved = atBench.filter((r) => r.movedFrom).length;
const madeMoved = atBench.filter((r) => r.movedFrom && r.book !== 'cut').length;
const leftAtForge = Object.keys(recipes.recipes || {}).concat(Object.keys(recipes.unowned || {}), Object.keys(recipes.refused || {}))
  .map((k) => (recipes.recipes[k] || (recipes.unowned || {})[k] || (recipes.refused || {})[k]))
  .filter((r) => r && FORGES.indexOf(r.benchName) >= 0 && r.owner === 'Woodworker' && furnitureStations.indexOf(r.out) < 0);
const ladles = atBench.filter((r) => r.editorId === 'ThornswoodRecipeToolLadle');
// #5731 adds exactly three native MISC instruments and #7167 the war horn;
// all four are authored at the woodworking bench. The horn's horker tusk is an advanced hunter's,
// so by what its inputs cost the horn is advanced work.
const INSTRUMENTS = [
  { recipe: '1b008:Thornswood-Content.esp', editorId: 'ThornswoodRecipeInstrumentFlute', out: 'daba7:Skyrim.esm',
    inputs: [['6f993:Skyrim.esm', 1]] },
  { recipe: '1b009:Thornswood-Content.esp', editorId: 'ThornswoodRecipeInstrumentLute', out: 'dabab:Skyrim.esm',
    inputs: [['6f993:Skyrim.esm', 2], ['800e4:Skyrim.esm', 2]] },
  { recipe: '1b00a:Thornswood-Content.esp', editorId: 'ThornswoodRecipeInstrumentDrum', out: 'daba9:Skyrim.esm',
    inputs: [['6f993:Skyrim.esm', 2], ['db5d2:Skyrim.esm', 1], ['800e4:Skyrim.esm', 1]] },
  { recipe: '1b00c:Thornswood-Content.esp', editorId: 'ThornswoodRecipeInstrumentHorn', out: '200b6:Skyrim.esm',
    inputs: [['3ad68:Skyrim.esm', 1], ['800e4:Skyrim.esm', 1]], rank: 'advanced' }
];
const instruments = atBench.filter(r => INSTRUMENTS.some(x => x.editorId === r.editorId));
for (const expected of INSTRUMENTS) {
  const found = instruments.filter(r => r.editorId === expected.editorId);
  const row = found[0];
  yes('R0 ' + expected.editorId + ' is one owned ' + (expected.rank || 'novice') + ' Woodwright recipe for Skyrim MISC, with its exact materials',
    found.length === 1 && row === recipes.recipes[expected.recipe] && row.plugin === 'Thornswood-Content.esp' &&
    row.out === expected.out && row.type === 'MISC' && row.makes === 1 && row.owner === 'Woodworker' &&
    row.half === 'Woodwright' && row.rank === (expected.rank || 'novice') && row.book !== 'cut' && !row.movedFrom &&
    JSON.stringify(row.inputItems.map(x => [x.item, x.count]).sort()) === JSON.stringify(expected.inputs.slice().sort()));
}
// #4644 adds Skyrim's hunting bow, long bow and unenchanted staves (#9760
// the Illusion and Alteration ones), which nothing made, at the same bench. They are not among the rows #2529
// and #3120 moved, so R1 does not count them; tests/test-4644-bows-and-staff-blanks.js
// holds each row to its writer.
const BOWS_AND_BLANKS = ['ThornswoodRecipeBowHunting', 'ThornswoodRecipeBowLong', 'ThornswoodRecipeStaffConjuration',
  'ThornswoodRecipeStaffDestruction', 'ThornswoodRecipeStaffRestoration', 'ThornswoodRecipeStaffIllusion',
  'ThornswoodRecipeStaffAlteration'];
const bowsAndBlanks = atBench.filter(r => BOWS_AND_BLANKS.indexOf(r.editorId) >= 0);
const movedAt = atBench.length - furnitureOuts.length - benchMoved - ladles.length - instruments.length - bowsAndBlanks.length;
yes('R1 game/data/recipes.json has the 26 rows #2529 moved at the woodworking bench, every Woodworker row #3120 moved off the forges (29 people can make, the rest cut), one for each piece of furniture, the ladle and four instruments, not counting the bows and staff blanks of #4644 (' +
    atBench.length + ', ' + benchMoved + ' moved off the forges, ' + madeMoved + ' not cut, ' + leftAtForge.length + ' Woodworker rows left at them, ' + furnitureOuts.length + ' of them furniture, ' + ladles.length + ' ladle)',
    movedAt === 26 && madeMoved === 29 && leftAtForge.length === 0 && ladles.length === 1 && instruments.length === INSTRUMENTS.length &&
    atBench.filter((r) => r.movedFrom).every((r) => FORGES.indexOf(r.movedFromName) >= 0 && r.owner === 'Woodworker') &&
    furnitureOuts.every((o) => atBench.some((r) => r.out === o)) &&
    atBench.every((r) => r.benchName === 'ThornswoodCraftingWoodworking'));
const bbb = /const BENCH_BY_BASE = (\{.*\});/.exec(gm);
const bac = /const BENCH_ACCESS = (\{.*\});/.exec(gm);
const byBase = bbb ? JSON.parse(bbb[1]) : {};
const access = bac ? JSON.parse(bac[1]) : {};
yes('R2 the bench tables know the bench: its furniture is the woodworking keyword, and the Woodwright may open it',
    byBase[BENCH] === KEYWORD && !!access[KEYWORD] && access[KEYWORD].name === 'ThornswoodCraftingWoodworking' &&
    !!access[KEYWORD].halves.woodwright);

// ---------------------------------------------------------------- S
const propBlock = slice(source, '// ==== thornswood property ====', '// ==== end thornswood property ====');
yes('S0 the property block is in the gamemode', !!propBlock);
if (!propBlock || !inBlock || !stood) { done(); } else {

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ts-516-'));
fs.writeFileSync(path.join(dir, 'server-settings.json'), JSON.stringify({ dataDir: 'data', privDir: 'private' }));
fs.mkdirSync(path.join(dir, 'private'));
fs.writeFileSync(path.join(dir, 'private', 'property.json'), JSON.stringify({
  claims: {}, stewards: [], boxes: {}, funds: {}, notices: {}, boards: {}
}));
function inDir(f) {
  const was = process.cwd();
  process.chdir(dir);
  try { return f(); } finally { process.chdir(was); }
}

const world = {};
const ids = {};          // desc (lower case) -> id
let next = 0xff00f000;
let placedRefs = [];
let calls = [];
let nextRecord = 0x00100000;
function idOfDesc(desc) { return ids[String(desc).toLowerCase()] || 0; }
names.forEach((s) => {
  // Each forge where the server would have it: in its worldspace, somewhere other than the table's
  // own reading, so a bench that lands on its point was moved by the difference.
  const id = nextRecord++;
  ids[sites[s].forge.toLowerCase()] = id;
  world[id] = { baseDesc: 'forge', worldOrCellDesc: sites[s].cell, angle: [0, 0, 0],
                pos: [sites[s].forgeAt[0] + 3, sites[s].forgeAt[1] - 2, sites[s].forgeAt[2] + 1] };
});
const BENCH_ID = 0x0b0154e2;
// Exercise the real server rows and an inn outside the content plugin's masters.
// The active order need not have a server-placed pot (#10781).
const testPot = { kind: 'cook', where: 'test inn', base: '1010b3:Skyrim.esm', beside: '810:TestInn.esp',
  cell: '800:TestInn.esp', pos: [10, 20, 30], angle: 45 };
const stations = Object.assign({}, stood, { 'test-pot': testPot });
const stationNames = Object.keys(stations);
const stationBases = new Map();
const stationRefs = new Set();
let stationCalls = 0;
for (const s of Object.values(stations)) {
  if (!idOfDesc(s.base)) { ids[s.base.toLowerCase()] = nextRecord++; }
  stationBases.set(idOfDesc(s.base), s.base);
  if (!idOfDesc(s.beside)) {
    const id = nextRecord++;
    ids[s.beside.toLowerCase()] = id;
    world[id] = { baseDesc: 'furniture', worldOrCellDesc: s.cell, angle: [0, 0, 0],
      pos: [s.pos[0] + 2, s.pos[1] - 2, s.pos[2]] };
  }
}
const mp = standInEngine({
  writeFileWhole: writeWhole,
  makeProperty: function () { },
  hasForm: function (id) { return !!world[id]; },
  get: function (id, key) {
    if (id === 0 && key === 'onlinePlayers') { return []; }
    if (!world[id]) { throw new Error('no reference ' + id.toString(16)); }
    const v = world[id][key];
    return (v && typeof v === 'object') ? JSON.parse(JSON.stringify(v)) : v;
  },
  set: function (id, key, v) { if (!world[id]) { world[id] = {}; } world[id][key] = JSON.parse(JSON.stringify(v)); },
  getDescFromId: function (id) {
    for (const d in ids) { if (ids[d] === id) { return d; } }
    return (id >>> 0).toString(16);
  },
  getIdFromDesc: function (desc) {
    const d = String(desc).toLowerCase();
    if (d === BENCH.toLowerCase()) { return BENCH_ID; }
    if (d === '593b:thornswood-content.esp') { return 0x0b00593b; }
    if (d === '154d0:thornswood-content.esp') { return 0x0b0154d0; }
    return idOfDesc(d);
  },
  lookupEspmRecordById: function (id) { return id === BENCH_ID || stationBases.has(id) ? { record: { type: 'FURN' } } : {}; },
  getNeighborsByPosition: function () { return []; },
  place: function (b) {
    const id = next++;
    ids[(id >>> 0).toString(16)] = id;
    world[id] = { baseDesc: stationBases.get(b) || (b === BENCH_ID ? BENCH : 'board'), worldOrCellDesc: '3c:Skyrim.esm',
                  pos: [0, 0, 0], angle: [0, 0, 0], sent: null };
    if (b === BENCH_ID) { placedRefs.push(id); }
    if (stationBases.has(b)) { stationRefs.add(id); }
    return id;
  },
  callPapyrusFunction: function (kind, cls, fn, self, args) {
    const id = idOfDesc(self.desc);
    const me = world[id];
    if (!me) { throw new Error('no self ' + self.desc); }
    if (me.baseDesc === BENCH) { calls.push([fn, id]); }
    if (stationRefs.has(id)) { stationCalls++; }
    if (fn === 'MoveTo') {
      const target = world[idOfDesc(args[0].desc)];
      if (!target) { throw new Error('MoveTo - target object reference was nullptr'); }
      me.worldOrCellDesc = target.worldOrCellDesc;
      me.pos = [target.pos[0] + args[1], target.pos[1] + args[2], target.pos[2] + args[3]];
      if (args[4]) { me.angle = target.angle.slice(); }
      me.sent = me.angle.slice();
      return null;
    }
    if (fn === 'SetAngle') { me.angle = [args[0], args[1], args[2]]; return null; }
    throw new Error('unexpected Papyrus ' + fn);
  }
});
const logged = [];
function makeBlock() {
  const box = {
    console: { log: function () { logged.push(Array.prototype.slice.call(arguments).join(' ')); } },
    require: require, mp: mp, Date: Date,
    table: function (name) {
      const rows = GT.table(name);
      if (name === 'STATIONS_THE_SERVER_STANDS') { rows['test-pot'] = testPot; }
      return rows;
    },
    BUILDING_BY_DOOR: {}, BUILDING_NAME: {}, WAY_OUT: {}, BENCH_BY_BASE: {},
    idOf: function () { return 0; }, notify: function () { }, say: function () { },
    guard: function (n, f) { return f; },
    setInterval: function () { return 1; }, clearInterval: function () { },
    log: function () { },
    __thornswoodCharacter: { stateOf: function () { return {}; }, writeState: function () { } }
  };
  box.globalThis = box;
  inDir(function () { vm.runInNewContext(propBlock, box, { filename: 'gamemode.js property' }); });
  return box.__thornswoodProperty;
}

let W = makeBlock();
yes('S1 the property block runs, with the benches in it', !!W && typeof W.standBenches === 'function' && typeof W.standBench === 'function');
if (!W) { done(); } else {
const refs = W.benchRefs();
yes('S2 at start every bench stands, with nobody online, in its forge\'s worldspace at its point (' + placedRefs.length + ')',
    placedRefs.length === names.length && names.every((s) => {
      const b = world[refs[s]];
      return !!b && b.baseDesc === BENCH && b.worldOrCellDesc === sites[s].cell && near(b.pos, sites[s].pos);
    }));
yes('  turned to its angle, and every game near it is sent that angle, because it was turned before the move',
    names.every((s) => near(world[refs[s]].angle, [0, 0, sites[s].angle]) && near(world[refs[s]].sent, [0, 0, sites[s].angle])));
yes('  each one turned, then moved', calls.map((c) => c[0]).join(',') === names.map(() => 'SetAngle,MoveTo').join(','));
yes('each server station and the test inn pot land once at the right point and angle',
    stationRefs.size === stationNames.length && stationNames.every((name) => {
      const s = stations[name], placed = world[refs[name]];
      return stationRefs.has(refs[name]) && placed.baseDesc === s.base && placed.worldOrCellDesc === s.cell &&
        near(placed.pos, s.pos) && near(placed.sent, [0, 0, s.angle]);
    }));
yes('  and the server log says where each stood', names.every((s) => logged.some((l) =>
  l.indexOf('benches: stood ' + s + '\'s woodworking bench') >= 0 && l.indexOf(sites[s].cell) >= 0)));

calls = [];
stationCalls = 0;
inDir(() => W.standBenches());
yes('S3 standing them again places nothing and moves nothing', placedRefs.length === names.length && calls.length === 0 &&
    stationRefs.size === stationNames.length && stationCalls === 0);

const first = names[0];
world[refs[first]].pos = [1, 2, 3];
inDir(() => W.standBenches());
yes('S4 a bench found away from its point is moved back, not placed again', near(world[refs[first]].pos, sites[first].pos) &&
    placedRefs.length === names.length);
delete world[refs[first]];
inDir(() => W.standBenches());
const again = W.benchRefs()[first];
yes('S5 a bench that is gone is stood again, once', again !== refs[first] && !!world[again] &&
    near(world[again].pos, sites[first].pos) && placedRefs.length === names.length + 1);

calls = [];
const kept = JSON.stringify(W.benchRefs());
W = makeBlock();
yes('S6 after a restart the same references stand, none is placed and none moved',
    JSON.stringify(W.benchRefs()) === kept && placedRefs.length === names.length + 1 && calls.length === 0 &&
    stationRefs.size === stationNames.length && stationCalls === 0);

// A forge the server does not have in the table's worldspace: nothing is placed in Tamriel's middle.
const second = names[1] || names[0];
fs.writeFileSync(path.join(dir, 'private', 'benches.json'), '{}');
world[ids[sites[second].forge.toLowerCase()]].worldOrCellDesc = 'abcde:Skyrim.esm';
for (const s of Object.values(stations)) { world[idOfDesc(s.beside)].worldOrCellDesc = 'abcde:Skyrim.esm'; }
logged.length = 0;
const before = placedRefs.length;
W = makeBlock();
yes('S7 a forge the server has elsewhere stands no bench there, and the log says why',
    !W.benchRefs()[second] && placedRefs.length === before + names.length - 1 &&
    logged.some((l) => l.indexOf('benches: nothing to stand ' + second + '\'s woodworking bench') >= 0));

yes('each server station and the test inn pot are skipped when the furniture is in the wrong cell',
    stationRefs.size === stationNames.length && stationCalls === 0 && stationNames.every((name) =>
      !W.benchRefs()[name] && logged.some((line) => line.includes('stations: nothing to stand ' + name + "'s"))));

const code = slice(gm, '  function standBench(site) {', '\n  }\n') || '';
const stand = slice(gm, '  function standBenches() {', '\n  }\n') || '';
yes('S8 there is no timer: the benches are stood once, at start, after the boards',
    code.length > 0 && stand.length > 0 && !/setInterval|setTimeout/.test(code + stand) &&
    /standBoards\(\);\s*\/\/[^\n]*\n\s*standBenches\(\);/.test(gm));

// ---------------------------------------------------------------- rebuild
function python(args) {
  for (const exe of ['python', 'py', 'python3']) {
    const p = spawnSync(exe, args, { encoding: 'utf8', maxBuffer: 1 << 26 });
    if (!p.error) { return p; }
  }
  return null;
}
const data = process.env.THORNSWOOD_DATA || 'C:\\Thornswood\\Game\\Data';
if (fs.existsSync(path.join(data, 'Skyrim.esm'))) {
  const run = python([TOOL, '--check', '--data', data]);
  const said = run ? run.stdout + run.stderr : '';
  if (run && run.status === 2) {
    console.log('SKIP  R3: the game at ' + data + ' is not the collection\'s load order:');
    console.log(said.split('\n').filter((l) => /STOP/.test(l)).join('\n'));
  } else {
    yes('R3 read again from the plugins at ' + data + ', every spot is clear and gives the committed table and block',
        !!run && run.status === 0);
    if (!run || run.status !== 0) { console.log(said); }
  }
} else {
  console.log('SKIP  R3: no game at ' + data + ' (a machine with the game reads the plugins again)');
}
done();
}}
