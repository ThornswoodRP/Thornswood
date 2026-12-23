// test-4675-bone-meal-oil.js
//
//     node tests/test-4675-bone-meal-oil.js
//
// #4675: six Bonemold recipes and the Riekling bone club ask for bone meal,
// and the Hearthcook's Dwemer Fire Paste asks for dwarven oil, and nothing
// made either. Patrick, 26 Oct 2026, A: a Hunter grinds bone meal at the
// grain mill, and a Smith draws dwarven oil at the smelter. A Hunter is a
// class, not a profession, so the recipe table learned a class's own row
// (classWork) and the craft gate asks the class for it. Held here, with no
// game and no network:
//
//   R  scripts/mods/Add-ContentRecords.py writes both recipes: one Sabre Cat
//      Tooth into BONE_MEAL_MADE bone meal at the grain mill, one Large Dwemer
//      Plate Metal into one dwarven oil at the smelter, no condition hiding
//      either, each with a form id of its own, and the plugin's description
//      still names every record inside its 512 bytes.
//   O  records/recipe-owners.json gives the oil to the Smith's Platewright at
//      novice and the bone meal to the hunter class at novice, and
//      Build-RecipeTable.ps1 reads that "class" map into classWork and into
//      RECIPES_BY_ID rows that carry "cls".
//   W  Check-Makers.waiting.json no longer lists bone meal or dwarven oil as
//      waiting for a maker, nor the Dwemer scrap, which a Warrior and a
//      Miner gather since #8415.
//   G  craftAnswer in game/gamemode.js, on a class row: a Hunter makes it and
//      the work counts on the hunter ladder; a Hunter with no profession yet
//      makes it; a Miner who is a master Smith does not; a rank above the
//      Hunter's is refused with the rank.
//   B  benchGate: a mill that holds a class row opens for a Hunter with no
//      profession, and a mill without one still says the no-profession line.
//   T  scripts/dev/Build-BenchTable.py puts a classWork row on its bench and
//      the class in that bench's halves, and refuses a class row it cannot
//      read.
//   S  Build-ItemSources.js and Check-Makers.js read classWork, so bone meal
//      is crafted by the Hunter and its tooth is asked for by the Hunter.
'use strict';
const fs = require('fs');
const os = require('os');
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
function python(args) {
  for (const [exe, first] of [['python', []], ['py', ['-3']], ['python3', []]]) {
    const p = spawnSync(exe, first.concat(args), { encoding: 'utf8', maxBuffer: 1 << 26, cwd: ROOT, timeout: 120000 });
    if (!p.error) { return p; }
  }
  return null;
}
function slice(src, start, end) {
  const a = src.indexOf(start);
  if (a < 0) { return null; }
  const b = src.indexOf(end, a + start.length);
  return b < 0 ? null : src.slice(a, b + end.length);
}

// ---------------------------------------------------------------- R. records
const READ = [
  'import importlib.util, json, sys',
  "spec = importlib.util.spec_from_file_location('content', sys.argv[1])",
  'c = importlib.util.module_from_spec(spec); spec.loader.exec_module(c)',
  'records = c.thornswood_records(c.clam01(), []) + c.seasonal_records()',
  'out = {}',
  "for name in ('ThornswoodRecipeBoneMeal', 'ThornswoodRecipeDwarvenOil'):",
  '    mine = [r for r in records if r.editor_id() == name]',
  "    out[name] = [{'tag': r.bytes()[:4].decode(), 'fid': r.fid,",
  "                  'sub': [[t.decode(), b.hex()] for t, b in c.subrecords(r.bytes()[24:])]} for r in mine]",
  "description, unnamed = c.description_of([r.tag.decode() + ' ' + r.editor_id() for r in records])",
  "print(json.dumps({'mine': out, 'made': c.BONE_MEAL_MADE, 'ids': len({r.fid for r in records}), 'count': len(records),",
  "                  'description': len(description) + 1, 'most': c.DESCRIPTION_MOST, 'unnamed': unnamed}))"
].join('\n');
const p = python(['-B', '-c', READ, path.join(ROOT, 'scripts', 'mods', 'Add-ContentRecords.py')]);
let got = null;
try { got = JSON.parse(p.stdout); } catch (e) { console.log('      ' + (p ? p.stderr.trim() : 'no python here')); }
const u32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32LE(n >>> 0); return b.toString('hex'); };
const u16 = (n) => { const b = Buffer.alloc(2); b.writeUInt16LE(n); return b.toString('hex'); };
function sub(name, tag) {
  const mine = got && got.mine[name];
  return mine && mine.length === 1 ? mine[0].sub.filter((s) => s[0] === tag).map((s) => s[1]) : null;
}
function same(a, b) { return JSON.stringify(a) === JSON.stringify(b); }

const MEAL = 'ThornswoodRecipeBoneMeal';
const OIL = 'ThornswoodRecipeDwarvenOil';
yes('R1 the writer writes one ' + MEAL + ' and one ' + OIL + ', both COBJ',
  !!got && [MEAL, OIL].every((n) => got.mine[n].length === 1 && got.mine[n][0].tag === 'COBJ'));
yes('R2 bone meal is Skyrim\'s own (34cdd), made at the grain mill (isGrainMill, 9c6de)',
  same(sub(MEAL, 'CNAM'), [u32(0x00034CDD)]) && same(sub(MEAL, 'BNAM'), [u32(0x0009C6DE)]));
yes('R2 from one Sabre Cat Tooth (6bc04) and nothing else',
  same(sub(MEAL, 'COCT'), [u32(1)]) && same(sub(MEAL, 'CNTO'), [u32(0x0006BC04) + u32(1)]));
yes('R2 several at a time (' + (got ? got.made : '?') + '), and no condition hides it',
  !!got && got.made > 1 && same(sub(MEAL, 'NAM1'), [u16(got.made)]) && (sub(MEAL, 'CTDA') || [1]).length === 0);
yes('R3 dwarven oil is Skyrim\'s own (f11c0), drawn at the smelter (CraftingSmelter, a5cce)',
  same(sub(OIL, 'CNAM'), [u32(0x000F11C0)]) && same(sub(OIL, 'BNAM'), [u32(0x000A5CCE)]));
yes('R3 from one Large Dwemer Plate Metal (c8864), the scrap the smelter already takes',
  same(sub(OIL, 'COCT'), [u32(1)]) && same(sub(OIL, 'CNTO'), [u32(0x000C8864) + u32(1)]) &&
  /DWARVEN_SCRAP_HIDDEN|0x000C8864/.test(read('scripts/mods/Add-ContentRecords.py')));
yes('R3 one oil a draw, and no condition hides it',
  same(sub(OIL, 'NAM1'), [u16(1)]) && (sub(OIL, 'CTDA') || [1]).length === 0);
yes('R4 every record keeps its own form id', !!got && got.ids === got.count);
yes('R4 the plugin\'s description names every record and stays inside its bytes (' +
    (got ? got.description + ' of ' + got.most : '?') + ')',
  !!got && got.unnamed.length === 0 && got.description <= got.most);

// ---------------------------------------------------------------- O. owners
const owners = JSON.parse(read('records/recipe-owners.json'));
yes('O1 the oil is the Smith\'s Platewright\'s, at novice',
  !!owners.owner[OIL] && owners.owner[OIL].Owner === 'Smith' && owners.owner[OIL].Half === 'Platewright' &&
  !!owners.rank[OIL] && owners.rank[OIL].Rank === 'novice');
yes('O2 bone meal is the hunter class\'s, at novice, and in no profession\'s map',
  !!owners.class && !!owners.class[MEAL] && owners.class[MEAL].Class === 'hunter' && owners.class[MEAL].Rank === 'novice' &&
  !owners.owner[MEAL] && !owners.rank[MEAL]);
const builder = read('scripts/dev/Build-RecipeTable.ps1');
yes('O3 Build-RecipeTable.ps1 reads the "class" map before the bench rules and writes classWork and "cls" rows',
  /\$RECIPE_NAMES\.class\.PSObject\.Properties/.test(builder) &&
  builder.indexOf('$RECIPE_CLASS.Contains($r.Edid)') !== -1 &&
  builder.indexOf('$RECIPE_CLASS.Contains($r.Edid)') < builder.indexOf('# 4. A bench that settles the profession') &&
  builder.indexOf('"classWork": {') !== -1 && builder.indexOf('"open": true, "cls": ') !== -1);

// ---------------------------------------------------------------- W. waiting
const waiting = JSON.parse(read('scripts/dev/Check-Makers.waiting.json')).items;
yes('W1 bone meal and dwarven oil no longer wait for a maker',
  !waiting.some((r) => r.desc === '34cdd:Skyrim.esm' || r.desc === 'f11c0:Skyrim.esm'));
yes('W2 the Dwemer scrap no longer waits: a Warrior and a Miner gather it (#8415)',
  !waiting.some((r) => r.desc === 'c8864:Skyrim.esm'));

// ---------------------------------------------------------------- G. the gate
const gm = require('./gamemode-tables.js').joined(read('game/gamemode.js')).split(CR).join('');
function cut(head) { return slice(gm, head, '\n}\n'); }
const block = slice(gm, '// ==== thornswood progression ====', '// ==== end thornswood progression ====');
const pbox = { console: { log: function () {} } };
pbox.globalThis = pbox;
if (block) { vm.runInNewContext(block, pbox); }
const P = pbox.__thornswoodProgression;
const noProfM = /^const NO_PROFESSION_AT_A_BENCH = '([^']*)';$/m.exec(gm);
const NO_PROFESSION = noProfM ? noProfM[1] : null;
const fns = ['function rankWord(', 'function aWord(', 'function professionName(', 'function craftAnswer(',
  'function craftRow(', 'function benchToolKey(', 'function professionOfHalf(', 'function stationDoc(', 'function isStationRow(', 'function stationSmith(', 'function benchGate('].map(cut);
yes('G0 the progression rules and the gate pieces are in the gamemode',
  !!P && !!P.pickClass && !!NO_PROFESSION && fns.every((f) => !!f));

function nameOf(key) {
  const T = P.TABLE;
  if (P.has(T.classes, key)) { return T.classes[key].name; }
  for (const prof in T.professions) {
    if (P.has(T.professions[prof].halves, key)) { return T.professions[prof].halves[key]; }
  }
  if (P.has(T.professions, key)) { return T.professions[key].name; }
  return key;
}
const MEAL_ROW = { out: '34cdd:Skyrim.esm', name: 'Bone Meal', type: 'INGR', makes: 2, owner: '', half: '', race: '',
  rank: 'novice', family: 'Ingredients', open: true, cls: 'hunter' };
const FLOUR_ROW = { out: 'flour:Skyrim.esm', name: 'Sack of Flour', type: 'INGR', makes: 1, owner: 'Cook', half: 'Hearthcook',
  race: '', rank: 'advanced', family: 'Ingredients' };
function pieces(state, recipes, access, byBase) {
  const g = {
    __thornswoodProgression: P,
    __thornswoodCharacter: { stateOf: function () { return state; }, nameOf: nameOf }
  };
  const fn = new Function('globalThis', 'log', 'raceGate', 'NO_PROFESSION_AT_A_BENCH', 'RECIPES_BY_ID', 'KEPT_SMELT',
    'BENCH_ACCESS', 'BENCH_BY_BASE', 'toolFor', 'toolGate',
    'var stationItems = null;\n' + fns.join('\n') + '\nreturn { craftAnswer: craftAnswer, benchGate: benchGate };');
  return fn(g, function () {}, function () { return null; }, NO_PROFESSION, recipes || {}, {},
    access || {}, byBase || {}, function () { return null; }, function () { return null; });
}
function pick(cls, prof, half, rank) {
  let s = P.fresh();
  if (cls) { s = P.pickClass(s, cls).state; }
  if (prof) {
    const r = P.pickProfession(s, prof, half);
    s = r.state;
    if (rank) { s.ranks[half] = rank; }
  }
  return s;
}
if (P && P.pickClass && fns.every((f) => !!f)) {
  const hunter = pick('hunter');
  const hunterCook = pick('hunter', 'cook', 'hearthcook');
  const minerSmith = pick('miner', 'smith', 'platewright', 'master');
  const nobody = P.fresh();
  const a1 = pieces(hunter).craftAnswer(1, MEAL_ROW);
  yes('G1 a Hunter with no profession grinds bone meal, and it counts on the hunter ladder',
    !a1.refusal && a1.credit === 'hunter');
  const a2 = pieces(hunterCook).craftAnswer(1, MEAL_ROW);
  yes('G2 a Hunter who is a Hearthcook grinds it too, and it still counts as Hunter work',
    !a2.refusal && a2.credit === 'hunter');
  const a3 = pieces(minerSmith).craftAnswer(1, MEAL_ROW);
  yes('G3 a Miner who is a master Smith is refused, and told it is Hunter work',
    !!a3.refusal && /Hunter/.test(a3.refusal) && !a3.credit);
  const a4 = pieces(nobody).craftAnswer(1, MEAL_ROW);
  yes('G4 somebody with no class yet is refused', !!a4.refusal && !a4.credit);
  const higher = Object.assign({}, MEAL_ROW, { rank: 'expert' });
  const a5 = pieces(hunter).craftAnswer(1, higher);
  yes('G5 a row above the Hunter\'s rank is refused with the rank', !!a5.refusal && /expert/i.test(a5.refusal));

  // ------------------------------------------------------------ B. the door
  const recipes = { 'meal:Thornswood-Content.esp': MEAL_ROW, 'flour:Skyrim.esm': FLOUR_ROW };
  const withMeal = { mill: { name: 'isGrainMill', halves: { hearthcook: 'advanced', hunter: 'novice' },
    rows: ['flour:Skyrim.esm', 'meal:Thornswood-Content.esp'] } };
  const flourOnly = { mill: { name: 'isGrainMill', halves: { hearthcook: 'advanced' }, rows: ['flour:Skyrim.esm'] } };
  const byBase = { 'base:Skyrim.esm': 'mill' };
  yes('B1 the mill opens for a Hunter with no profession, because the bone meal is theirs',
    pieces(hunter, recipes, withMeal, byBase).benchGate(1, 'base:Skyrim.esm') === null);
  yes('B2 a mill with no class row still gives somebody with no profession the profession line',
    pieces(hunter, recipes, flourOnly, byBase).benchGate(1, 'base:Skyrim.esm') === NO_PROFESSION);
  yes('B3 a Miner with no profession at the mill with the bone meal still gets the profession line',
    pieces(pick('miner'), recipes, withMeal, byBase).benchGate(1, 'base:Skyrim.esm') === NO_PROFESSION);
  const minerAtMill = pieces(minerSmith, recipes, withMeal, byBase).benchGate(1, 'base:Skyrim.esm');
  yes('B4 a master Smith who is a Miner is told whose bench the mill is: ' + minerAtMill,
    typeof minerAtMill === 'string' && /Hunter/.test(minerAtMill) && minerAtMill !== NO_PROFESSION);
}

// ---------------------------------------------------------------- T. bench table
function rec(tag, fid, subs) {
  const body = Buffer.concat(subs);
  const h = Buffer.alloc(24);
  h.write(tag, 0, 'ascii'); h.writeUInt32LE(body.length, 4); h.writeUInt32LE(fid, 12);
  return Buffer.concat([h, body]);
}
function sr(tag, data) { const h = Buffer.alloc(6); h.write(tag, 0, 'ascii'); h.writeUInt16LE(data.length, 4); return Buffer.concat([h, data]); }
function grup(label, recs) {
  const body = Buffer.concat(recs);
  const h = Buffer.alloc(24);
  h.write('GRUP', 0, 'ascii'); h.writeUInt32LE(body.length + 24, 4); h.write(label, 8, 'ascii');
  return Buffer.concat([h, body]);
}
function z(s) { return Buffer.from(s + '\0', 'ascii'); }
function u32b(n) { const b = Buffer.alloc(4); b.writeUInt32LE(n, 0); return b; }
function header() { const hedr = Buffer.alloc(12); hedr.writeFloatLE(1.7, 0); return rec('TES4', 0, [sr('HEDR', hedr)]); }
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tw-4675-'));
try {
  const data = path.join(tmp, 'Data');
  fs.mkdirSync(data);
  fs.writeFileSync(path.join(data, 'Skyrim.esm'), Buffer.concat([header(),
    grup('KYWD', [rec('KYWD', 0x800, [sr('EDID', z('isGrainMill'))])]),
    grup('FURN', [rec('FURN', 0x900, [sr('EDID', z('Mill01')), sr('KWDA', u32b(0x800))])])]));
  ['Update.esm', 'Dawnguard.esm', 'HearthFires.esm', 'Dragonborn.esm'].forEach((m) => fs.writeFileSync(path.join(data, m), header()));
  const pluginsTxt = path.join(tmp, 'plugins.txt');
  fs.writeFileSync(pluginsTxt, '# Automatically generated by Vortex\r\n');
  function build(table) {
    const file = path.join(tmp, 'recipes.json');
    fs.writeFileSync(file, JSON.stringify(table));
    const tables = fs.mkdtempSync(path.join(tmp, 'tables-'));
    const r = python([path.join(ROOT, 'scripts', 'dev', 'Build-BenchTable.py'), '--data', data, '--plugins', pluginsTxt,
      '--recipes', file, '--tables', tables]);
    let A = null;
    try { A = JSON.parse(fs.readFileSync(path.join(tables, 'BENCH_ACCESS.json'), 'utf8')); } catch (e) { A = null; }
    return { code: r ? r.status : null, out: r ? String(r.stdout) + String(r.stderr) : 'no python', A: A };
  }
  const good = build({
    recipes: { 'a1:Skyrim.esm': { bench: '800:Skyrim.esm', benchName: 'isGrainMill', half: 'Hearthcook', rank: 'advanced' } },
    unowned: {},
    classWork: { '1b012:Thornswood-Content.esp': { bench: '800:Skyrim.esm', benchName: 'isGrainMill', cls: 'hunter', rank: 'novice' } }
  });
  const mill = good.A && good.A['800:Skyrim.esm'];
  yes('T1 the class row is one of the mill\'s rows, and the hunter stands in its halves at novice (exit ' + good.code + ')',
    good.code === 0 && !!mill && same((mill.rows || []).slice().sort(), ['1b012:Thornswood-Content.esp', 'a1:Skyrim.esm']) &&
    same(mill.halves, { hearthcook: 'advanced', hunter: 'novice' }));
  const bad = build({ recipes: {}, unowned: {},
    classWork: { '1b012:Thornswood-Content.esp': { bench: '800:Skyrim.esm', benchName: 'isGrainMill', cls: '', rank: 'novice' } } });
  yes('T2 a class row with no class stops the build and names the row', bad.code !== 0 && /1b012:Thornswood-Content\.esp/.test(bad.out));
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}

// ---------------------------------------------------------------- S. the readers
const sources = read('scripts/dev/Build-ItemSources.js');
yes('S1 Build-ItemSources.js lists a classWork row as crafted by its class, and asks for its inputs',
  /Object\.keys\(recipes\.classWork \|\| \{\}\)/.test(sources) &&
  /kind: 'crafted', by: cls\.charAt\(0\)\.toUpperCase\(\) \+ cls\.slice\(1\)/.test(sources) &&
  /\(recipes\.classWork \|\| \{\}\)\[c\.id\]/.test(sources));
const makers = read('scripts/dev/Check-Makers.js');
yes('S2 Check-Makers.js names a class row\'s asker by its class',
  /const cls = \(rec\.classWork \|\| \{\}\)\[by\];/.test(makers));

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
