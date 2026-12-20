// test-4648-staples.js
//
//     node tests/test-4648-staples.js
//
// #4648: the loot handed out plain bread, cheese wedges and ale, and the
// fondue rows asked for White Wine, the cheese wheels and the Mammoth Cheese
// Bowl, and the Honey Nut Treat for Honey, but no recipe made any of them.
// Thornswood-Content.esp now carries a recipe for each, at a cook's bench,
// making Skyrim's own record. Held here, from the writer itself (Python, no
// game, no network):
//
//   1. scripts/mods/Add-ContentRecords.py writes one recipe for each of the
//      eleven: what it makes, at which bench, from what, how many, and no
//      condition hiding it.
//   2. Every input is something a class gathers or another of these makes,
//      so none of them waits on a second gap.
//   3. Every record keeps its own form id, and the plugin's description still
//      names every record it writes, inside its 512 bytes.
//   4. Check-Makers.waiting.json no longer lists anything under #4648, since
//      the cook makes it all once the box builds this.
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

const COOKPOT = 0x000A5CB3;     // CraftingCookpot
const OVEN = 0x030117F7;        // BYOHCraftingOven, HearthFires.esm
const MILK = 0x03003534;        // Jug of Milk, a farmer's at novice
const SALT = 0x00034CDF;        // Salt Pile, a miner's at novice
const FLOUR = 0x03003538;       // Sack of Flour, the Hearthcook's at the mill
const HONEYCOMB = 0x000B08C5;   // a farmer's at novice
const WHEAT = 0x0004B0BA;       // a farmer's and a gatherer's at advanced
const JAZBAY = 0x0006AC4A;      // a gatherer's at novice
const CHEESE = [[MILK, 2], [SALT, 1]];
// editor id: [what it makes, the bench, its inputs, how many]
const WANT = {
  ThornswoodRecipeStapleGoatCheeseWheel: [0x64B33, COOKPOT, CHEESE, 1],
  ThornswoodRecipeStapleSlicedGoatCheeseWheel: [0x64B35, COOKPOT, CHEESE, 1],
  ThornswoodRecipeStapleGoatCheeseWedge: [0x64B31, COOKPOT, [[0x64B33, 1]], 4],
  ThornswoodRecipeStapleEidarCheeseWheel: [0x64B34, COOKPOT, CHEESE, 1],
  ThornswoodRecipeStapleSlicedEidarCheeseWheel: [0x64B36, COOKPOT, CHEESE, 1],
  ThornswoodRecipeStapleEidarCheeseWedge: [0x64B32, COOKPOT, [[0x64B34, 1]], 4],
  ThornswoodRecipeStapleMammothCheeseBowl: [0x669A3, COOKPOT, CHEESE, 1],
  ThornswoodRecipeStapleBread: [0x65C98, OVEN, [[FLOUR, 1], [SALT, 1]], 2],
  ThornswoodRecipeStapleHoney: [0x10394D, COOKPOT, [[HONEYCOMB, 2]], 1],
  ThornswoodRecipeStapleAle: [0x34C5E, COOKPOT, [[WHEAT, 2]], 1],
  ThornswoodRecipeStapleWhiteWine: [0x3133C, COOKPOT, [[JAZBAY, 2]], 1]
};
// Inputs a class gathers (game/data/item-sources.json, read 7 Dec 2026) or
// that the mill makes; the wheels are made here.
const GATHERED_OR_MADE = new Set([MILK, SALT, FLOUR, HONEYCOMB, WHEAT, JAZBAY, 0x64B33, 0x64B34]);

// The writer's own records, read out by the writer's own reader.
const READ = [
  'import importlib.util, json, struct, sys',
  "spec = importlib.util.spec_from_file_location('content', sys.argv[1])",
  'c = importlib.util.module_from_spec(spec); spec.loader.exec_module(c)',
  'records = c.thornswood_records(c.clam01(), []) + c.seasonal_records()',
  'mine = {}',
  'for r in records:',
  "    if r.editor_id().startswith('ThornswoodRecipeStaple'):",
  '        raw = r.bytes()',
  "        mine.setdefault(r.editor_id(), []).append({'tag': raw[:4].decode(), 'sub': [[t.decode(), b.hex()] for t, b in c.subrecords(raw[24:])]})",
  "description, unnamed = c.description_of([r.tag.decode() + ' ' + r.editor_id() for r in records])",
  "print(json.dumps({'mine': mine, 'ids': len({r.fid for r in records}), 'count': len(records),",
  "                  'description': len(description) + 1, 'most': c.DESCRIPTION_MOST, 'unnamed': unnamed}))"
].join('\n');
const p = python(['-B', '-c', READ, path.join(ROOT, 'scripts', 'mods', 'Add-ContentRecords.py')]);
let got = null;
try { got = JSON.parse(p.stdout); } catch (e) { console.log('      ' + (p ? p.stderr.trim() : 'no python here')); }
const u32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32LE(n >>> 0); return b.toString('hex'); };
const u16 = (n) => { const b = Buffer.alloc(2); b.writeUInt16LE(n); return b.toString('hex'); };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

yes('1 the writer writes exactly the eleven staple recipes',
  !!got && same(Object.keys(got.mine).sort(), Object.keys(WANT).sort()));
for (const [edid, [out, bench, inputs, makes]] of Object.entries(WANT)) {
  const recs = got && got.mine[edid];
  const one = recs && recs.length === 1 && recs[0].tag === 'COBJ' ? recs[0] : null;
  const sub = (tag) => (one ? one.sub.filter((s) => s[0] === tag).map((s) => s[1]) : null);
  yes('1 ' + edid + ' is one COBJ making ' + out.toString(16) + ':Skyrim.esm at ' + (bench === OVEN ? 'the oven' : 'the cookpot'),
    !!one && same(sub('CNAM'), [u32(out)]) && same(sub('BNAM'), [u32(bench)]));
  yes('1 ' + edid + ' takes ' + inputs.map(([f, n]) => n + ' x ' + f.toString(16)).join(', ') + ' and makes ' + makes,
    !!one && same(sub('COCT'), [u32(inputs.length)]) && same(sub('CNTO'), inputs.map(([f, n]) => u32(f) + u32(n))) &&
    same(sub('NAM1'), [u16(makes)]));
  yes('1 ' + edid + ' has no condition hiding it', !!one && sub('CTDA').length === 0);
}

yes('2 every input is gathered by a class, or made at the mill or by one of these',
  Object.values(WANT).every(([, , inputs]) => inputs.every(([f]) => GATHERED_OR_MADE.has(f))));
// item-sources.json comes with the laid content build, which a bare checkout lacks.
const SOURCES = path.join(ROOT, 'game', 'data', 'item-sources.json');
const sources = fs.existsSync(SOURCES) ? (JSON.parse(fs.readFileSync(SOURCES, 'utf8')).items || {}) : {};
const gatheredNow = (desc) => ((sources[desc] || {}).via || []).some((v) => v.kind === 'gathered' || v.kind === 'crafted');
const laid = Object.keys(sources).length > 0;
yes('2 the laid tables have a maker for milk, salt, flour, honeycomb, wheat and jazbay' + (laid ? '' : ' (SKIP: no laid content build)'),
  !laid || ['3534:HearthFires.esm', '34cdf:Skyrim.esm', '3538:HearthFires.esm', 'b08c5:Skyrim.esm', '4b0ba:Skyrim.esm', '6ac4a:Skyrim.esm']
    .every(gatheredNow));

yes('3 every record keeps its own form id', !!got && got.ids === got.count);
yes('3 the plugin\'s description names every record and stays inside its bytes (' + (got ? got.description + ' of ' + got.most : '?') + ')',
  !!got && got.unnamed.length === 0 && got.description <= got.most);

const waiting = JSON.parse(fs.readFileSync(path.join(ROOT, 'scripts', 'dev', 'Check-Makers.waiting.json'), 'utf8')).items;
yes('4 nothing in Check-Makers.waiting.json waits on #4648', !waiting.some((r) => r.issue === '#4648'));

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
