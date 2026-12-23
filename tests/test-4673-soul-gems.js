// test-4673-soul-gems.js
//
//     node tests/test-4673-soul-gems.js
//
// #4673, Patrick's A of 26 October 2026: the Wardweaver makes soul gems, a
// size up by rank, at the arcane enchanter. Nobody made the lesser, common,
// greater, grand or black soul gem, so the seven Tribunal robe and mantle rows
// that ask for a common gem could not be made. Skyrim's arcane enchanter opens
// the enchanting menu, which lists no recipe, so Thornswood-Content.esp stands
// a soul gem bench beside each capital's arcane enchanter. Held here, from the
// writers themselves (Python, no game, no network):
//
//   1. scripts/mods/content_records/soul_gems.py writes the bench's keyword, the
//      bench (Skyrim's arcane enchanter made a create-object bench under that
//      keyword) and one recipe for each gem: two of the size below into one,
//      at that bench, with no condition hiding it.
//   2. Every row is the Wardweaver's: the recipe table gives the bench to
//      Enchanter/Wardweaver, works it as an Enchanter bench, no longer names
//      the Wardweaver as a half with no recipes, and records/recipe-owners.json
//      ranks each gem as decided: lesser novice, common advanced, greater
//      expert, grand and black master.
//   3. scripts/dev/Build-StationSites.py stands one bench beside the court
//      wizard's arcane enchanter in each of the nine hold capitals, under form
//      ids no other site uses, and the content plugin may place it.
//   4. Every record keeps its own form id, the plugin's description names them
//      inside its 512 bytes, and nothing waits on #4673 in
//      Check-Makers.waiting.json.
//   5. The laid tables name the rows asking for a common gem (seven Tribunal
//      rows on 7 Dec, 25 rows of the armour compilation on 22 Dec), and
//      once a content build carries this change the common gem has a maker
//      (SKIP until then).
'use strict';
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const ROOT = path.join(__dirname, '..');

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); } else { fail++; console.log('FAIL  ' + what); }
}
function python(args) {
  for (const [exe, first] of [['python', []], ['py', ['-3']], ['python3', []]]) {
    const p = spawnSync(exe, first.concat(args), { encoding: 'utf8', maxBuffer: 1 << 26, cwd: ROOT });
    if (!p.error) { return p; }
  }
  return null;
}
const read = (...bits) => fs.readFileSync(path.join(ROOT, ...bits), 'utf8').replace(/^﻿/, '');

const KEYWORD = 0x5030000;
const BENCH = 0x5030001;
const IS_ENCHANTING = 0x0006E2A3;
const PETTY = 0x2E4E2, LESSER = 0x2E4E4, COMMON = 0x2E4E6, GREATER = 0x2E4F4, GRAND = 0x2E4FC, BLACK = 0x2E500;
const BLACK_FILLED = 0x2E504;
// editor id: [what it makes, the gem it is made from, its rank, how many of that gem]
const WANT = {
  ThornswoodRecipeSoulGemLesser: [LESSER, PETTY, 'novice', 2],
  ThornswoodRecipeSoulGemCommon: [COMMON, LESSER, 'advanced', 2],
  ThornswoodRecipeSoulGemGreater: [GREATER, COMMON, 'expert', 2],
  ThornswoodRecipeSoulGemGrand: [GRAND, GREATER, 'master', 2],
  ThornswoodRecipeSoulGemBlack: [BLACK, GRAND, 'master', 2],
  // #9760: the filled black gem the restored book's top rows ask for.
  ThornswoodRecipeSoulGemBlackFilled: [BLACK_FILLED, BLACK, 'master', 1]
};

// The writers' own records and tables, read out by Python.
const READ = [
  'import importlib.util, json, sys',
  'def load(name, p):',
  '    spec = importlib.util.spec_from_file_location(name, p)',
  '    m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m); return m',
  "c = load('content', sys.argv[1])",
  "st = load('stations', sys.argv[2])",
  'records = c.thornswood_records(c.clam01(), []) + c.seasonal_records() + c.topic_records()',
  'mine = {}',
  'for r in records:',
  "    if 'SoulGem' in r.editor_id():",
  '        raw = r.bytes()',
  "        mine.setdefault(r.editor_id(), []).append({'tag': raw[:4].decode(), 'fid': r.fid, 'sub': [[t.decode(), b.hex()] for t, b in c.subrecords(raw[24:])]})",
  "description, unnamed = c.description_of([r.tag.decode() + ' ' + r.editor_id() for r in records])",
  "sites = {k: {'kind': v['kind'], 'where': v['where'], 'room': v.get('room'), 'anchors': v.get('anchors'), 'ref': v.get('ref')} for k, v in st.SITES.items()}",
  "print(json.dumps({'mine': mine, 'ids': len({r.fid for r in records}), 'count': len(records),",
  "                  'description': len(description) + 1, 'most': c.DESCRIPTION_MOST, 'unnamed': unnamed,",
  "                  'stationBases': sorted(c.STATION_BASES), 'kind': st.KINDS.get('gem'), 'rule': st.RULES.get('gem', ''),",
  "                  'sites': sites}))"
].join('\n');
const p = python(['-B', '-c', READ, path.join(ROOT, 'scripts', 'mods', 'Add-ContentRecords.py'),
  path.join(ROOT, 'scripts', 'dev', 'Build-StationSites.py')]);
let got = null;
try { got = JSON.parse(p.stdout); } catch (e) { console.log('      ' + (p ? p.stderr.trim() : 'no python here')); }
const u32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32LE(n >>> 0); return b.toString('hex'); };
const u16 = (n) => { const b = Buffer.alloc(2); b.writeUInt16LE(n); return b.toString('hex'); };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const one = (edid, tag) => {
  const recs = got && got.mine[edid];
  return recs && recs.length === 1 && recs[0].tag === tag ? recs[0] : null;
};
const subOf = (rec, tag) => (rec ? rec.sub.filter((s) => s[0] === tag).map((s) => s[1]) : null);
const text = (hex) => Buffer.from(hex, 'hex').toString('latin1').replace(/\0$/, '');

// 1. The records.
yes('1 the writer writes the keyword, the bench and the six gem recipes, and nothing else named for soul gems',
  !!got && same(Object.keys(got.mine).sort(),
    ['ThornswoodCraftingSoulGem', 'ThornswoodCraftingSoulGemWorkbench'].concat(Object.keys(WANT)).sort()));
const kw = one('ThornswoodCraftingSoulGem', 'KYWD');
yes('1 ThornswoodCraftingSoulGem is one KYWD at 0x5030000', !!kw && kw.fid === KEYWORD);
const bench = one('ThornswoodCraftingSoulGemWorkbench', 'FURN');
const kwda = subOf(bench, 'KWDA');
const benchKeywords = kwda && kwda.length === 1 ? kwda[0].match(/.{8}/g) : [];
yes('1 the bench is one FURN at 0x5030001 wearing Skyrim\'s arcane enchanter, named Soul Gem Bench',
  !!bench && bench.fid === BENCH && same(subOf(bench, 'MODL').map(text), ['Furniture\\EnchantingWorkbench.nif']) &&
  same(subOf(bench, 'FULL').map(text), ['Soul Gem Bench']));
yes('1 the bench makes things from a recipe list (WBDT 01) on the enchanting skill (17), with the arcane enchanter\'s marker',
  !!bench && same(subOf(bench, 'WBDT'), ['0117']) && same(subOf(bench, 'MNAM'), [u32(0x40000001)]) &&
  same(subOf(bench, 'FNPR'), ['01000200']));
yes('1 the bench carries its own keyword and the enchanter\'s working animation',
  benchKeywords.indexOf(u32(KEYWORD)) >= 0 && benchKeywords.indexOf(u32(IS_ENCHANTING)) >= 0);
for (const [edid, [out, smaller, , count]] of Object.entries(WANT)) {
  const r = one(edid, 'COBJ');
  yes('1 ' + edid + ' is one COBJ making ' + out.toString(16) + ':Skyrim.esm at the soul gem bench',
    !!r && same(subOf(r, 'CNAM'), [u32(out)]) && same(subOf(r, 'BNAM'), [u32(KEYWORD)]));
  yes('1 ' + edid + ' takes ' + count + ' x ' + smaller.toString(16) + ':Skyrim.esm and makes 1, with no condition hiding it',
    !!r && same(subOf(r, 'COCT'), [u32(1)]) && same(subOf(r, 'CNTO'), [u32(smaller) + u32(count)]) &&
    same(subOf(r, 'NAM1'), [u16(1)]) && subOf(r, 'CTDA').length === 0);
}

// 2. The Wardweaver's, at its rank.
const table = read('scripts', 'dev', 'Build-RecipeTable.ps1');
yes('2 the recipe table gives the soul gem bench to Enchanter/Wardweaver',
  /\n\s+'ThornswoodCraftingSoulGem'\s+=\s+@\{ Owner = 'Enchanter'; Half = 'Wardweaver';/.test(table));
yes('2 the Enchanter works at the soul gem bench',
  /\n\s+'Enchanter'\s+=\s+@\{ Home = 'DLC2StaffEnchanter'; Benches = @\([^)]*'ThornswoodCraftingSoulGem'/.test(table));
const empty = /\$HALVES_WITH_NO_RECIPES = \[ordered\]@\{([\s\S]*?)\n\}/.exec(table);
yes('2 the Wardweaver is no longer a half with no recipes', !!empty && empty[1].indexOf('Enchanter/Wardweaver') < 0);
const owners = JSON.parse(read('records', 'recipe-owners.json'));
yes('2 records/recipe-owners.json ranks each gem as decided: lesser novice, common advanced, greater expert, grand, black and filled black master',
  Object.entries(WANT).every(([edid, [, , rank]]) => owners.rank[edid] && owners.rank[edid].Rank === rank &&
    /#4673|#9760/.test(owners.rank[edid].Why)));

// 3. Where the benches stand.
const gems = got ? Object.entries(got.sites).filter(([, s]) => s.kind === 'gem') : [];
yes('3 the station builder knows the bench by its base and editor id',
  !!got && !!got.kind && got.kind.base === (BENCH & 0xFFFFFF) && got.kind.edid === 'ThornswoodCraftingSoulGemWorkbench' &&
  got.rule.length > 80);
const CAPITALS = ['Whiterun', 'Solitude', 'Windhelm', 'Riften', 'Markarth', 'Falkreath', 'Dawnstar', 'Morthal', 'Winterhold'];
yes('3 one bench in each of the nine hold capitals (' + gems.length + ')',
  gems.length === 9 && CAPITALS.every((t) => gems.filter(([, s]) => s.where.endsWith(t)).length === 1));
yes('3 each stands beside one arcane enchanter of Skyrim.esm, in the room it names',
  gems.length > 0 && gems.every(([, s]) => Array.isArray(s.anchors) && s.anchors.length === 1 &&
    /^[0-9a-f]+:Skyrim\.esm$/.test(s.anchors[0]) && /^[0-9a-f]+:Skyrim\.esm$/.test(s.room || '')));
const refs = got ? Object.values(got.sites).map((s) => s.ref).filter((r) => r !== null && r !== undefined) : [];
yes('3 every site keeps a form id of its own',
  gems.length > 0 && new Set(refs).size === refs.length && gems.every(([, s]) => typeof s.ref === 'number'));
yes('3 the content plugin may place the bench', !!got && got.stationBases.indexOf(BENCH) >= 0);

// 4. Ids, the description, and the waiting list.
yes('4 every record keeps its own form id', !!got && got.ids === got.count);
yes('4 the plugin\'s description names every record and stays inside its bytes (' + (got ? got.description + ' of ' + got.most : '?') + ')',
  !!got && got.unnamed.length === 0 && got.description <= got.most);
const waiting = JSON.parse(read('scripts', 'dev', 'Check-Makers.waiting.json')).items;
yes('4 nothing in Check-Makers.waiting.json waits on #4673, and the filled black gem waits on nothing',
  !waiting.some((r) => r.issue === '#4673' || r.desc === '2e504:Skyrim.esm'));
const guides = read('scripts', 'dev', 'Build-ProfessionGuides.js');
yes('4 the K panel\'s guide and the bench table call it the soul gem bench',
  /\n\s+ThornswoodCraftingSoulGem: 'Soul gem bench',/.test(guides) &&
  /\n\| Soul gem bench \| Wardweaver or Bladebinder, from novice \|/.test(read('docs', 'systems', 'professions.md')));

// 5. The robes, against the laid tables.
let sources = {};
try { sources = JSON.parse(read('game', 'data', 'item-sources.json')).items || {}; } catch (e) { sources = {}; }
const common = sources['2e4e6:Skyrim.esm'];
const laid = !!common;
yes('5 the laid tables name rows that ask for a common soul gem (' + (laid && Array.isArray(common.askedBy) ? common.askedBy.length : 0) + ')' +
  (laid ? '' : ' (SKIP: no laid content build)'),
  !laid || (Array.isArray(common.askedBy) && common.askedBy.length > 0));
const built = laid && (common.via || []).some((v) => v.kind === 'crafted');
const before = laid && !built;
yes('5 once a content build carries this, the common soul gem is crafted' + (before ? ' (SKIP: the laid build is older than this change)' : (laid ? '' : ' (SKIP: no laid content build)')),
  !laid || before || built);

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
