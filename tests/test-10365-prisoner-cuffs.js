// test-10365-prisoner-cuffs.js
//
//     node tests/test-10365-prisoner-cuffs.js
//
// #10365: guards were handed Prisoner's Cuffs for nothing, and no recipe made
// a pair. The server gives none now (game/tests/test-2573-cuffs.js), and a
// smith forges them. Held here, from the writer itself (Python, no game, no
// network):
//
//   1. scripts/mods/content_records/prisoner_cuffs.py writes one recipe: two
//      iron ingots and a leather strip in, one pair of the very cuffs the
//      cuffs block binds with out, at the forge, no condition hiding it.
//   2. Its form id is its editor id's own (content_ids.py), and every record
//      keeps its own.
//   3. records/recipe-owners.json gives it to the Smith's Edgewright half.
'use strict';
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const ROOT = path.join(__dirname, '..');
const NAME = 'ThornswoodRecipePrisonerCuffs';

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

const READ = [
  'import importlib.util, json, sys',
  "spec = importlib.util.spec_from_file_location('content', sys.argv[1])",
  'c = importlib.util.module_from_spec(spec); spec.loader.exec_module(c)',
  'records = c.thornswood_records(c.clam01(), []) + c.seasonal_records() + c.topic_records()',
  'mine = []',
  'for r in records:',
  '    if r.editor_id() == sys.argv[2]:',
  '        raw = r.bytes()',
  "        mine.append({'tag': raw[:4].decode(), 'fid': r.fid, 'sub': [[t.decode(), b.hex()] for t, b in c.subrecords(raw[24:])]})",
  "print(json.dumps({'mine': mine, 'own': c.own_id(sys.argv[2]), 'ids': len({r.fid for r in records}), 'count': len(records)}))"
].join('\n');
const p = python(['-B', '-c', READ, path.join(ROOT, 'scripts', 'mods', 'Add-ContentRecords.py'), NAME]);
let got = null;
try { got = JSON.parse(p.stdout); } catch (e) { console.log('      ' + (p ? p.stderr.trim() : 'no python here')); }
const u32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32LE(n >>> 0); return b.toString('hex'); };
const u16 = (n) => { const b = Buffer.alloc(2); b.writeUInt16LE(n); return b.toString('hex'); };
const one = got && got.mine.length === 1 ? got.mine[0] : null;
const sub = (tag) => (one ? one.sub.filter((s) => s[0] === tag).map((s) => s[1]) : null);

const block = fs.readFileSync(path.join(ROOT, 'game', 'gamemode', 'cuffs.ts'), 'utf8');
const used = (/CUFFS_DESC = '([0-9a-f]+):Skyrim\.esm'/.exec(block) || [])[1];
yes('1 the writer writes one ' + NAME + ', a COBJ', !!one && one.tag === 'COBJ');
yes('1 it makes one pair of the cuffs the server binds with (' + used + ':Skyrim.esm) at the forge',
  !!used && JSON.stringify(sub('CNAM')) === JSON.stringify([u32(parseInt(used, 16))]) &&
  JSON.stringify(sub('BNAM')) === JSON.stringify([u32(0x00088105)]) && JSON.stringify(sub('NAM1')) === JSON.stringify([u16(1)]));
yes('1 from two iron ingots and a leather strip, and no condition hides it',
  JSON.stringify(sub('COCT')) === JSON.stringify([u32(2)]) &&
  JSON.stringify(sub('CNTO')) === JSON.stringify([u32(0x0005ACE4) + u32(2), u32(0x000800E4) + u32(1)]) && sub('CTDA').length === 0);
yes('2 its form id is its editor id\'s own, and every record keeps its own', !!one && one.fid === got.own && got.ids === got.count);
const owner = JSON.parse(fs.readFileSync(path.join(ROOT, 'records', 'recipe-owners.json'), 'utf8')).owner[NAME];
yes('3 records/recipe-owners.json gives it to the Smith\'s Edgewright half', !!owner && owner.Owner === 'Smith' && owner.Half === 'Edgewright' && !!owner.Why);

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
