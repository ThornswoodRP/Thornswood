// test-4644-bows-and-staff-blanks.js
//
//     node tests/test-4644-bows-and-staff-blanks.js
//
// #4644: nothing made Skyrim's hunting bow, its long bow or its three
// unenchanted staves; #9760 adds the Illusion and Alteration ones, which
// Odin's staves (#9616) ask for. The bows drop from the dungeon tables and the long bow
// is a Hunter's first bow; every staff the Bladebinder keeps asks for an
// unenchanted staff of its school, so none of them could be made (13 when
// this was measured on 7 Dec 2026, 52 on 22 Dec, Dragonborn's and Odin's).
// Skyrim has no recipe for any of the five, and the only rows naming the
// bows are its tempers, which are cut. Thornswood-Content.esp now has the
// Woodwright make all seven at the woodworking bench.
//
//   B  scripts/mods/Add-ContentRecords.py writes the seven recipes, from its
//      topic scripts/mods/content_records/bows_and_staff_blanks.py: Skyrim's
//      own records out, at the woodworking bench, one at a time, no
//      condition hiding them, from firewood and leather strips (and an iron
//      ingot for a staff's cap), each under a form id of the plugin's own.
//   D  the plugin's description still names every record it writes, inside
//      its 512 bytes.
//   W  none of the seven has a file in scripts/dev/makers-waiting any more.
//   T  the recipe table, built on the box from that plugin, has each as a
//      novice Woodwright recipe at the woodworking bench, in the open book,
//      and every staff the Bladebinder keeps that asks for one of the three
//      blanks now has a maker for it (a content check: it reads
//      game/data/recipes.json).
//
// Read only.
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

const FIREWOOD = 0x0006F993, LEATHER_STRIPS = 0x000800E4, IRON_INGOT = 0x0005ACE4;
const WOODWORKING = 0x050154E1;
const MADE = [
  { edid: 'ThornswoodRecipeBowHunting', out: 0x00013985, name: 'Hunting Bow', inputs: [[FIREWOOD, 2], [LEATHER_STRIPS, 2]] },
  { edid: 'ThornswoodRecipeBowLong', out: 0x0003B562, name: 'Long Bow', inputs: [[FIREWOOD, 2], [LEATHER_STRIPS, 1]] },
  { edid: 'ThornswoodRecipeStaffConjuration', out: 0x0007E647, name: 'Unenchanted Conjuration Staff',
    inputs: [[FIREWOOD, 2], [IRON_INGOT, 1], [LEATHER_STRIPS, 1]] },
  { edid: 'ThornswoodRecipeStaffDestruction', out: 0x000BE11F, name: 'Unenchanted Destruction Staff',
    inputs: [[FIREWOOD, 2], [IRON_INGOT, 1], [LEATHER_STRIPS, 1]] },
  { edid: 'ThornswoodRecipeStaffRestoration', out: 0x00051B0C, name: 'Unenchanted Restoration Staff',
    inputs: [[FIREWOOD, 2], [IRON_INGOT, 1], [LEATHER_STRIPS, 1]] },
  { edid: 'ThornswoodRecipeStaffIllusion', out: 0x0007A91B, name: 'Unenchanted Illusion Staff',
    inputs: [[FIREWOOD, 2], [IRON_INGOT, 1], [LEATHER_STRIPS, 1]] },
  { edid: 'ThornswoodRecipeStaffAlteration', out: 0x0007E646, name: 'Unenchanted Alteration Staff',
    inputs: [[FIREWOOD, 2], [IRON_INGOT, 1], [LEATHER_STRIPS, 1]] }
];
const desc = (id) => (id & 0xFFFFFF).toString(16) + ':Skyrim.esm';

// ------------------------------------------------------------------ B, D
// The writer's own records, read out by the writer's own reader.
const READ = [
  'import importlib.util, json, sys',
  "spec = importlib.util.spec_from_file_location('content', sys.argv[1])",
  'c = importlib.util.module_from_spec(spec); spec.loader.exec_module(c)',
  'records = c.thornswood_records(c.clam01(), []) + c.seasonal_records() + c.topic_records()',
  'names = set(json.loads(sys.argv[2]))',
  'mine = {}',
  'for r in records:',
  '    if r.editor_id() in names:',
  '        raw = r.bytes()',
  "        mine.setdefault(r.editor_id(), []).append({'tag': raw[:4].decode(), 'fid': r.fid,",
  "            'sub': [[t.decode(), b.hex()] for t, b in c.subrecords(raw[24:])]})",
  "description, unnamed = c.description_of([r.tag.decode() + ' ' + r.editor_id() for r in records])",
  "print(json.dumps({'mine': mine, 'ids': len({r.fid for r in records}), 'count': len(records),",
  "                  'description': len(description) + 1, 'most': c.DESCRIPTION_MOST, 'unnamed': unnamed}))"
].join('\n');
const p = python(['-B', '-c', READ, path.join(ROOT, 'scripts', 'mods', 'Add-ContentRecords.py'),
  JSON.stringify(MADE.map((m) => m.edid))]);
let got = null;
try { got = JSON.parse(p.stdout); } catch (e) { console.log('      ' + (p ? p.stderr.trim() : 'no python here')); }
const u32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32LE(n >>> 0); return b.toString('hex'); };
const u16 = (n) => { const b = Buffer.alloc(2); b.writeUInt16LE(n); return b.toString('hex'); };

const fids = [];
for (const m of MADE) {
  const recs = got ? (got.mine[m.edid] || []) : [];
  const one = recs.length === 1 ? recs[0] : null;
  const sub = (tag) => (one ? one.sub.filter((s) => s[0] === tag).map((s) => s[1]) : null);
  if (one) { fids.push(one.fid); }
  yes('B1 the writer writes one ' + m.edid + ', a COBJ', !!one && one.tag === 'COBJ');
  yes('B2 it makes Skyrim\'s own ' + m.name + ' (' + desc(m.out) + ') at the woodworking bench, one at a time',
    JSON.stringify(sub('CNAM')) === JSON.stringify([u32(m.out)]) &&
    JSON.stringify(sub('BNAM')) === JSON.stringify([u32(WOODWORKING)]) &&
    JSON.stringify(sub('NAM1')) === JSON.stringify([u16(1)]));
  yes('B3 from ' + m.inputs.map(([id, n]) => n + ' of ' + id.toString(16)).join(', ') + ', and no condition hides it',
    JSON.stringify(sub('COCT')) === JSON.stringify([u32(m.inputs.length)]) &&
    JSON.stringify(sub('CNTO')) === JSON.stringify(m.inputs.map(([id, n]) => u32(id) + u32(n))) &&
    (sub('CTDA') || [1]).length === 0);
}
// The five of #4644 kept the ids they had before topics had files of their
// own; the two of #9760 take theirs from their editor ids (content_ids.py).
const ownIds = python(['-B', path.join(ROOT, 'scripts', 'mods', 'content_ids.py')].concat(MADE.slice(5).map((m) => m.edid)));
const later = ownIds ? ownIds.stdout.trim().split(/\r?\n/).map((l) => parseInt(l.trim().split(/\s+/)[1], 16)) : [];
yes('B4 the seven recipes are the plugin\'s own form ids, the first five from 0x501B000 on and the two of #9760 their editor ids\' own, and every record keeps its own',
  fids.length === MADE.length && fids.slice(0, 5).every((f) => f >= 0x0501B000 && f <= 0x0501BFFF) &&
  JSON.stringify(fids.slice(5)) === JSON.stringify(later) &&
  new Set(fids).size === fids.length && !!got && got.ids === got.count);
yes('D1 the plugin\'s description names every record and stays inside its bytes (' + (got ? got.description + ' of ' + got.most : '?') + ')',
  !!got && got.unnamed.length === 0 && got.description <= got.most);

// ------------------------------------------------------------------ W
const waiting = require('../scripts/dev/Check-Makers.js').waitingList(ROOT).items;
for (const m of MADE) {
  yes('W1 ' + m.name + ' no longer waits for a maker',
    !waiting.some((r) => r.desc === desc(m.out)));
}

// ------------------------------------------------------------------ T
const table = JSON.parse(fs.readFileSync(path.join(ROOT, 'game', 'data', 'recipes.json'), 'utf8'));
const rows = table.recipes || {};
for (let i = 0; i < MADE.length; i++) {
  const m = MADE[i];
  const key = fids[i] !== undefined ? (fids[i] & 0xFFFFFF).toString(16) + ':Thornswood-Content.esp' : '';
  const row = rows[key];
  yes('T1 the recipe table has ' + m.edid + ' as a novice Woodwright recipe at the woodworking bench, in the open book, making ' + m.name,
    !!row && row.editorId === m.edid && row.plugin === 'Thornswood-Content.esp' && row.type === 'WEAP' &&
    row.out === desc(m.out) && row.makes === 1 && !row.movedFrom &&
    row.benchName === 'ThornswoodCraftingWoodworking' && row.owner === 'Woodworker' && row.half === 'Woodwright' &&
    row.rank === 'novice' && row.book !== 'cut' && row.fires === true && row.inputsWithNoProducer === 0 &&
    JSON.stringify((row.inputItems || []).map((x) => [x.item, x.count]).sort()) ===
      JSON.stringify(m.inputs.map(([id, n]) => [desc(id), n]).sort()));
}
const blanks = MADE.filter((m) => /Staff/.test(m.edid)).map((m) => desc(m.out));
const kept = Object.keys(rows).filter((k) => rows[k].half === 'Bladebinder' && rows[k].book !== 'cut' &&
  (rows[k].inputItems || []).some((x) => blanks.indexOf(x.item) >= 0));
yes('T2 the staves the Bladebinder keeps that ask for a blank are found (' + kept.length + ')', kept.length > 0);
// suppliedBy, not producedBy: a blank is made at a bench, and producedBy names
// only what is gathered.
const stuck = kept.filter((k) => rows[k].inputItems.some((x) => blanks.indexOf(x.item) >= 0 && x.suppliedBy !== 'woodworker'));
yes('T3 and each has a maker for its blank, the woodworker (' + (stuck.map((k) => rows[k].name).join(', ') || 'all') + ')',
  kept.length > 0 && stuck.length === 0);

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
