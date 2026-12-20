// test-8423-paper-and-ink.js
//
// Issue #8423. A Mage writes a spell tome from a Roll of Paper, an Inkwell
// and a soul gem (#4672), and nothing in the world made either the paper or
// the ink: no recipe, no class's gathering, no chest. Patrick, 7 December,
// A on #8423: a Haberdasher makes a Roll of Paper from linen wrap at the loom,
// and a Charburner makes an Inkwell from charcoal at the charcoal kiln. The
// Charburner half became the Woodcutter class on 20 December (#9572), so the
// ink is a Woodcutter's class work at the kiln.
//
// This proves:
//
//   1. the content builder writes the two recipes: one linen wrap into one of
//      Skyrim's Rolls of Paper at the loom, one of Skyrim's Charcoal into one
//      of Skyrim's Inkwells at the charcoal kiln, each at its own form id, and
//      the plugin's description names both and still fits its 512 bytes;
//   2. records/recipe-owners.json gives the paper to the Haberdasher and the
//      ink to the Woodcutter class, both novice;
//   3. the makers waiting list no longer waits on #8423;
//   4. the Haberdasher, Woodcutter and Mage pages say who makes them.
//
// Read only.
'use strict';
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const REPO = path.join(__dirname, '..', '..');
const CR = String.fromCharCode(13);
function read(rel) { return fs.readFileSync(path.join(REPO, rel), 'utf8').split(CR).join(''); }

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}
function done() {
  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  process.exitCode = fail ? 1 : 0;
}

// ------------------------------------------------- 1. the content records
function python(args) {
  for (const exe of ['python', 'py', 'python3']) {
    const p = spawnSync(exe, args, { encoding: 'utf8' });
    if (!p.error) { return p; }
  }
  return { stdout: '', stderr: 'no python on this machine' };
}
const dump = python(['-I', '-c', [
  'import importlib.util, json, struct, sys',
  'spec = importlib.util.spec_from_file_location("content", sys.argv[1])',
  'c = importlib.util.module_from_spec(spec); spec.loader.exec_module(c)',
  'out = []',
  'for r in c.paper_and_ink_records():',
  '    f = {}',
  '    for t, b in c.subrecords(r.bytes()[24:]): f.setdefault(t.decode(), []).append(b.hex())',
  '    out.append({"tag": r.tag.decode(), "fid": r.fid, "edid": r.editor_id(), "f": f})',
  'keys = [r["tag"] + " " + r["edid"] for r in out]',
  'own = [w for _, who, w in c.CONTENTS if who == "own" and w]',
  'theirs = [w for _, who, w in c.CONTENTS if who == "bethesda"]',
  'widest = c.DESCRIPTION_LEAD + ", ".join(own[:-1]) + ", and " + own[-1] + "." + c.DESCRIPTION_BETHESDA + "; ".join(theirs) + "."',
  'src = open(sys.argv[1], encoding="utf-8").read()',
  'print(json.dumps({"records": out, "unnamed": c.description_of(keys)[1], "widest": len(widest.encode("ascii")),',
  '                  "most": c.DESCRIPTION_MOST, "paper": c.PAPER, "ink": c.INKWELL, "linen": c.LINEN_WRAP,',
  '                  "charcoal": c.SKYRIM_CHARCOAL, "loom": c.LOOM_KEYWORD, "kiln": c.KILN_KEYWORD,',
  '                  "inThePlugin": "out += paper_and_ink_records()" in src,',
  '                  "once": src.count("0x5024050") == 1 and src.count("0x5024051") == 1}))'
].join('\n'), path.join(REPO, 'scripts', 'mods', 'Add-ContentRecords.py')]);
let C = null;
try { C = JSON.parse(dump.stdout); } catch (e) { C = null; }
yes('the content builder loads and writes the paper and ink records', !!C);
if (!C) { console.log(dump.stderr); done(); return; }

function u32(hex, at) { return Buffer.from(hex, 'hex').readUInt32LE(at || 0); }
function recipe(edid) { return C.records.filter(function (r) { return r.tag === 'COBJ' && r.edid === edid; })[0]; }
function shape(r) {
  if (!r) return null;
  return { inputs: (r.f.CNTO || []).map(function (h) { return [u32(h, 0), u32(h, 4)]; }),
           out: u32(r.f.CNAM[0]), bench: u32(r.f.BNAM[0]), makes: Buffer.from(r.f.NAM1[0], 'hex').readUInt16LE(0) };
}
const paper = shape(recipe('ThornswoodRecipeRollOfPaper'));
const ink = shape(recipe('ThornswoodRecipeInkwell'));
yes('1 two recipes, nothing else', C.records.length === 2 && !!paper && !!ink);
yes('1 one linen wrap makes one Roll of Paper at the loom',
    !!paper && JSON.stringify(paper.inputs) === JSON.stringify([[C.linen, 1]]) && paper.out === C.paper &&
    paper.bench === C.loom && paper.makes === 1);
yes('1 one Charcoal makes one Inkwell at the charcoal kiln',
    !!ink && JSON.stringify(ink.inputs) === JSON.stringify([[C.charcoal, 1]]) && ink.out === C.ink &&
    ink.bench === C.kiln && ink.makes === 1);
yes('1 they are Skyrim\'s own Roll of Paper and Inkwell, which the tomes ask for',
    C.paper === 0x00033761 && C.ink === 0x0004C3C6);
yes('1 their form ids follow the tomes\' and the builder names each once',
    recipe('ThornswoodRecipeRollOfPaper').fid === 0x5024050 && recipe('ThornswoodRecipeInkwell').fid === 0x5024051 &&
    C.once);
yes('1 the plugin writes them', C.inThePlugin);
yes('1 the plugin\'s description names both', C.unnamed.length === 0);
yes('1 the description with every row\'s words still fits its 512 bytes (' + C.widest + ')', C.widest < C.most);

// --------------------------------------------- 2. who makes them, and when
const owners = JSON.parse(read('records/recipe-owners.json'));
const po = owners.owner.ThornswoodRecipeRollOfPaper || {};
const io = owners.class.ThornswoodRecipeInkwell || {};
yes('2 the paper is the Haberdasher\'s', po.Owner === 'Tailor' && po.Half === 'Haberdasher');
yes('2 the ink is the Woodcutter\'s', io.Class === 'woodcutter');
yes('2 both are novice work',
    (owners.rank.ThornswoodRecipeRollOfPaper || {}).Rank === 'novice' &&
    io.Rank === 'novice');
yes('2 both name Patrick\'s answer', /#8423/.test(po.Why || '') && /#8423/.test(io.Why || ''));

// ----------------------------------------------------- 3. the makers list
const waiting = JSON.parse(read('scripts/dev/Check-Makers.waiting.json'));
yes('3 nothing on the makers waiting list waits on #8423',
    waiting.items.every(function (e) { return e.issue !== '#8423'; }));

// --------------------------------------------------------------- 4. pages
const char = read('docs/systems/classes/woodcutter.md');
const hab = read('docs/systems/professions/tailor/haberdasher.md');
const mage = read('docs/systems/professions/mage.md');
yes('4 the Woodcutter page lists the Inkwell, novice, from one charcoal',
    /^\| Inkwell \| Novice \| 1 charcoal \| 1 \|$/m.test(char));
yes('4 the Haberdasher page says the paper is novice work at the loom from linen wrap',
    /Roll of Paper is rag paper, novice work at the loom from one\s+linen wrap/.test(hab));
yes('4 the Mage page no longer says nothing makes paper or ink',
    !/nothing makes paper or ink/.test(mage) && /Haberdasher makes the paper/.test(mage));

done();
