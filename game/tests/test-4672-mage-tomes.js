// test-4672-mage-tomes.js
//
// Issue #4672. None of the 76 college tomes the dungeon loot hands out had a
// maker. Patrick, 26 October, A on #4672: a Mage writes tomes of their own
// school at a writing desk from paper, ink and a soul gem, up to their rank in
// that school, and nobody else does.
//
// This proves:
//
//   1. the content builder writes a writing desk bench under Thornswood's own
//      keyword, on Skyrim's writing chair (its mesh, bounds, writing keyword
//      and the sides it is sat in from, read on the box on 22 December: the
//      standing writing table's mesh is an editor marker), and one recipe at it for
//      each of the loot's 76 tomes, each a Roll of Paper, an Inkwell and the
//      soul gem of its rank, and the plugin's description still names every
//      record and fits its 512 bytes;
//   2. records/recipe-owners.json names every tome row the Mage's, its half
//      the spell's school and its rank the spell's rank in the College's book
//      (SPELLS), which lists every tome's spell since #8430 (Detect Undead
//      teaches Detect Dead), and the recipe builder gives the Mage
//      its five schools as halves and the desk as its bench;
//   3. the craft gate lets a Mage write a tome of their own school up to their
//      rank, and refuses a higher one, another school's, anybody who is not a
//      Mage, and somebody a Master mage taught the school;
//   4. the makers waiting list no longer waits on #4672, nor on #8423 for
//      paper and ink, which a Haberdasher and a Woodcutter make since then,
//      nor on #4673 for the soul gems, which the Wardweaver makes.
//
// Read only.
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { spawnSync } = require('child_process');
const standInEngine = require('../../tests/stand-in-engine');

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
  'for r in c.writing_desk_records():',
  '    f = {}',
  '    for t, b in c.subrecords(r.bytes()[24:]): f.setdefault(t.decode(), []).append(b.hex())',
  '    out.append({"tag": r.tag.decode(), "fid": r.fid, "edid": r.editor_id(), "f": f})',
  'keys = [r["tag"] + " " + r["edid"] for r in out]',
  'print(json.dumps({"records": out, "unnamed": c.description_of(keys)[1], "widest": len(c.longest_description()),',
  '                  "most": c.DESCRIPTION_MOST, "tomes": [[t[0], t[1], t[2], t[3]] for t in c.TOME_RECIPES],',
  '                  "gems": c.TOME_SOUL_GEM, "paper": c.PAPER, "ink": c.INKWELL, "kw": c.WRITING_DESK_KEYWORD,',
  '                  "desk": c.WRITING_DESK, "stations": {str(k): v for k, v in c.STATION_NAMES.items()},',
  '                  "special": c.FURNITURE_SPECIAL, "scale": c.RACE_TO_SCALE, "writing": c.IS_WRITING_CHAIR}))'
].join('\n'), path.join(REPO, 'scripts', 'mods', 'Add-ContentRecords.py')]);
let C = null;
try { C = JSON.parse(dump.stdout); } catch (e) { C = null; }
yes('the content builder loads and writes the writing desk records', !!C);
if (!C) { console.log(dump.stderr); done(); return; }

function u32s(hex) {
  const b = Buffer.from(hex, 'hex');
  const out = [];
  for (let i = 0; i + 4 <= b.length; i += 4) out.push(b.readUInt32LE(i));
  return out;
}
function zstr(hex) { return Buffer.from(hex, 'hex').toString('latin1').replace(/\0+$/, ''); }
const kw = C.records.filter(function (r) { return r.tag === 'KYWD'; });
const furn = C.records.filter(function (r) { return r.tag === 'FURN'; });
const cobj = C.records.filter(function (r) { return r.tag === 'COBJ'; });
yes('1 one keyword, one bench and 76 recipes', kw.length === 1 && furn.length === 1 && cobj.length === 76 &&
    C.records.length === 78);
yes('1 the keyword is ThornswoodCraftingWritingDesk at its form id',
    kw[0].edid === 'ThornswoodCraftingWritingDesk' && kw[0].fid === C.kw);
const desk = furn[0];
const deskKws = u32s(desk.f.KWDA[0]);
yes('1 the bench is the Writing Desk on Skyrim\'s writing chair, at its bounds',
    desk.fid === C.desk && zstr(desk.f.FULL[0]) === 'Writing Desk' &&
    zstr(desk.f.MODL[0]) === 'Furniture\\Common\\CommonChair01.nif' && desk.f.OBND[0] === 'c2ffecff00003e0040006200');
yes('1 it is sat in from the left and right, its front switched off, as Skyrim\'s writing chair is',
    desk.f.FNPR[0] === '01000d00' && desk.f.ENAM[0] === '00000000' && desk.f.NAM0[0] === '00000100' &&
    desk.f.MNAM[0] === '01000040');
yes('1 it carries the writing chair\'s keywords and ours, ours last, which is the one the bench table reads',
    deskKws.length === 4 && deskKws.indexOf(C.special) >= 0 && deskKws.indexOf(C.writing) >= 0 &&
    deskKws.indexOf(C.scale) >= 0 && deskKws[3] === C.kw);
yes('1 it is a bench that makes things from a recipe list (workbench type 1)',
    Buffer.from(desk.f.WBDT[0], 'hex')[0] === 1);
yes('1 the writing desk is a station the plugin may place', C.stations[String(C.desk)] === 'writing desks');

const loot = read('game/gamemode/dungeon-loot.ts');
const tomesAt = loot.indexOf('var TOMES = {');
const tomesEnd = loot.indexOf('\n  };', tomesAt);
const lootTomes = {};
let m;
const re = /\{ desc: '([0-9a-f]+):Skyrim\.esm', name: '([^']+)' \}/g;
const block = loot.slice(tomesAt, tomesEnd);
while ((m = re.exec(block))) lootTomes[parseInt(m[1], 16)] = m[2];
yes('1 the loot hands out 76 tomes', Object.keys(lootTomes).length === 76);
const made = {};
let shapeOk = true;
cobj.forEach(function (r) {
  const cnto = (r.f.CNTO || []).map(function (h) { return u32s(h); });
  const out = u32s(r.f.CNAM[0])[0];
  const bench = u32s(r.f.BNAM[0])[0];
  const row = C.tomes.filter(function (t) { return t[0] === r.fid; })[0];
  const gem = row ? C.gems[row[3]] : -1;
  const ins = cnto.map(function (c) { return c[0] + 'x' + c[1]; }).sort().join(',');
  const want = [C.paper + 'x1', C.ink + 'x1', gem + 'x1'].sort().join(',');
  if (!row || row[1] !== r.edid || row[2] !== out || bench !== C.kw || ins !== want || u32s(r.f.COCT[0])[0] !== 3) {
    shapeOk = false;
    console.log('  odd recipe ' + r.edid);
  }
  made[out] = row ? row[3] : '';
});
yes('1 each recipe is a Roll of Paper, an Inkwell and its rank\'s soul gem, at the writing desk', shapeOk);
yes('1 the recipes make exactly the 76 tomes the loot hands out',
    Object.keys(made).length === 76 && Object.keys(lootTomes).every(function (d) { return made.hasOwnProperty(d); }));
yes('1 the soul gem is a size up with the rank: Petty, Lesser, Greater, Grand',
    C.gems.novice === 0x2E4E2 && C.gems.advanced === 0x2E4E4 && C.gems.expert === 0x2E4F4 && C.gems.master === 0x2E4FC);
yes('1 every record is named in the plugin\'s description', C.unnamed.length === 0);
yes('1 the description with every row\'s words still fits its 512 bytes (' + C.widest + ')', C.widest < C.most);

// --------------------------------------- 2. owners, ranks and the builder
const owners = JSON.parse(read('records/recipe-owners.json'));
const prog = read('game/gamemode/progression.ts');
const book = new Function('return ' + prog.slice(prog.indexOf('var SPELLS = {') + 'var SPELLS = '.length,
  prog.indexOf('\n  };', prog.indexOf('var SPELLS = {')) + 4))();
function inBook(name) {
  for (const school in book) for (const rank in book[school]) {
    if (book[school][rank].indexOf(name) >= 0) return { school: school, rank: rank };
  }
  return null;
}
// The one tome whose spell is not the one the tome is named for: read off
// Skyrim.esm (BOOK DATA's spell), the way game/gamemode/spell-tomes.ts reads
// a tome. Turn Lesser Undead and the three runes were off the book until
// #8430 put them in it.
const OFF = {
  'Spell Tome: Detect Undead': { school: 'alteration', rank: 'expert', spell: 'Detect Dead' }
};
let ownOk = true, rankOk = true, bookOk = true;
C.tomes.forEach(function (t) {
  const name = lootTomes[t[2]];
  const o = owners.owner[t[1]];
  const r = owners.rank[t[1]];
  const want = OFF[name] || inBook(String(name).replace('Spell Tome: ', '')) ||
    inBook(String(name).replace('Spell Tome: ', '').replace('Call To Arms', 'Call to Arms'));
  if (OFF[name] && OFF[name].spell && !inBook(OFF[name].spell)) bookOk = false;
  if (!want) { bookOk = false; console.log('  no school for ' + name); return; }
  const school = want.school.charAt(0).toUpperCase() + want.school.slice(1);
  if (!o || o.Owner !== 'Mage' || o.Half !== school) { ownOk = false; console.log('  owner of ' + t[1]); }
  if (!r || r.Rank !== want.rank || t[3] !== want.rank) { rankOk = false; console.log('  rank of ' + t[1]); }
});
yes('2 every tome teaches a spell in the College\'s book', bookOk);
yes('2 every tome row is the Mage\'s, its half the spell\'s school', ownOk);
yes('2 every tome row\'s rank is the spell\'s rank, in the owners file and the builder alike', rankOk);
yes('2 the four spells #8430 put in the book are Advanced, as their records say',
    ['Fire Rune', 'Frost Rune', 'Lightning Rune'].every(function (n) {
      const b = inBook(n); return b && b.school === 'destruction' && b.rank === 'advanced';
    }) && inBook('Turn Lesser Undead') && inBook('Turn Lesser Undead').school === 'restoration' &&
    inBook('Turn Lesser Undead').rank === 'advanced');

const rb = read('scripts/dev/Build-RecipeTable.ps1');
yes('2 the recipe builder gives the Mage its five schools as halves',
    /'Mage'\s+= @\('Destruction', 'Restoration', 'Alteration', 'Conjuration', 'Illusion'\)/.test(rb));
yes('2 and says the Mage makes things by recipe', /'Mage'\s+= @\{ Crafts = \$true;/.test(rb));
yes('2 the writing desk is the Mage\'s bench, and the Mage\'s only bench',
    /'ThornswoodCraftingWritingDesk' = @\{ Owner = 'Mage';/.test(rb) &&
    /'Mage'\s+= @\{ Home = 'ThornswoodCraftingWritingDesk'; Benches = @\('ThornswoodCraftingWritingDesk'\) \}/.test(rb));
yes('2 the schools are the rules\' five, by the same names',
    /var SCHOOLS = \['destruction', 'restoration', 'alteration', 'conjuration', 'illusion'\]/.test(prog));

// ------------------------------------------------------- 3. the craft gate
const GM = process.env.GM || path.join(REPO, 'game', 'gamemode.js');
const src = fs.readFileSync(GM, 'utf8').split(CR).join('');
function between(a, b) {
  const i = src.indexOf(a);
  const j = i < 0 ? -1 : src.indexOf(b, i);
  return (i >= 0 && j >= 0) ? src.slice(i, j) : null;
}
function take(start, end) {
  const i = src.indexOf(start);
  const j = i < 0 ? -1 : src.indexOf(end || '\n}\n', i);
  return (i >= 0 && j >= 0) ? src.slice(i, j + (end || '\n}\n').length) : null;
}
const RULES = between('// ==== thornswood progression ====', '// ==== end thornswood progression ====');
const GATE = [
  take('function craftAnswer(actorId, row) {'),
  take('function raceGate(actorId, row) {'),
  take('var RACE_CALLED = {', '\n};\n'),
  take('function professionName(prof) {'),
  take('function aWord(name) {'),
  take('function rankWord(rank) {')
];
yes('3 the rules and the craft gate are in the gamemode', !!RULES && GATE.every(function (p) { return p !== null; }));
if (!RULES || GATE.some(function (p) { return p === null; })) { done(); return; }
const ctx = { JSON: JSON, Object: Object, Array: Array, String: String, Number: Number, Math: Math, Date: Date,
              isFinite: isFinite, parseInt: parseInt, console: { log: function () { }, error: function () { } },
              mp: standInEngine({ get: function () { }, set: function () { }, makeProperty: function () { } }),
              table: function (n) { return n === 'SPELL_IDS' ? JSON.parse(read('game/gamemode-tables/SPELL_IDS.json')) : {}; } };
ctx.globalThis = ctx;
vm.createContext(ctx);
let rulesRan = true;
try { vm.runInContext(RULES, ctx, { filename: 'gamemode.js rules' }); } catch (e) { rulesRan = false; console.log('  ' + e.message); }
const P = ctx.__thornswoodProgression;
yes('3 the rules run', rulesRan && !!P && !!P.pickProfession);
if (!P) { done(); return; }
const people = {};
ctx.__thornswoodCharacter = {
  stateOf: function (id) { return people[id]; },
  nameOf: function (k) { return String(k).charAt(0).toUpperCase() + String(k).slice(1); },
  masterFor: function () { return null; }
};
const craftAnswer = new Function('globalThis', 'log', 'raceOf', 'NO_PROFESSION_AT_A_BENCH',
  GATE.join('\n') + '\nreturn craftAnswer;')(ctx, function () { }, function () { return ''; }, 'no profession');

function mage(id, schools, ranks) {
  let s = P.pickClass(P.fresh(), 'miner').state;
  s = P.pickProfession(s, 'mage', schools).state;
  for (const k in ranks || {}) s.ranks[k] = ranks[k];
  people[id] = s;
}
function row(edid) {
  const t = C.tomes.filter(function (x) { return x[1] === edid; })[0];
  const o = owners.owner[edid];
  return { name: lootTomes[t[2]], owner: o.Owner, half: o.Half, rank: owners.rank[edid].Rank, fires: true };
}
mage(1, ['destruction', 'illusion'], { destruction: 'advanced' });
let a = craftAnswer(1, row('ThornswoodRecipeTomeFlames'));
yes('3 an Advanced Destruction mage writes Flames, a novice Destruction tome, and it is Destruction work',
    !a.refusal && a.credit === 'destruction');
a = craftAnswer(1, row('ThornswoodRecipeTomeFireball'));
yes('3 and Fireball, an advanced one, at their rank', !a.refusal && a.credit === 'destruction');
a = craftAnswer(1, row('ThornswoodRecipeTomeWallOfFlames'));
yes('3 but not an expert Destruction tome above their rank, and the line names both ranks (' + a.refusal + ')',
    !!a.refusal && /Expert Destruction work/.test(a.refusal) && /you are Advanced in Destruction/.test(a.refusal));
a = craftAnswer(1, row('ThornswoodRecipeTomeHealing'));
yes('3 nor a novice Restoration tome, a school that is not theirs (' + a.refusal + ')',
    !!a.refusal && /Restoration is not one of yours/.test(a.refusal));
a = craftAnswer(1, row('ThornswoodRecipeTomeCourage'));
yes('3 a novice Illusion tome, their other school at novice, is theirs', !a.refusal && a.credit === 'illusion');

let smith = P.pickClass(P.fresh(), 'miner').state;
smith = P.pickProfession(smith, 'smith', 'platewright').state;
people[2] = smith;
a = craftAnswer(2, row('ThornswoodRecipeTomeFlames'));
yes('3 a Smith writes no tome, and is told a Mage does (' + a.refusal + ')',
    !!a.refusal && /^Only a Mage writes Spell Tome: Flames\./.test(a.refusal) && /you are a Smith/.test(a.refusal));
const taught = JSON.parse(JSON.stringify(smith));
taught.ranks.destruction = 'novice';
taught.taught = ['destruction'];
people[3] = taught;
yes('3 somebody a Master mage taught Destruction stands at novice in it, which canWork alone would let through',
    P.canWork(taught, 'destruction', 'novice'));
a = craftAnswer(3, row('ThornswoodRecipeTomeFlames'));
yes('3 and still writes no tome, because they are not a Mage', !!a.refusal && /^Only a Mage writes/.test(a.refusal));
people[4] = P.fresh();
a = craftAnswer(4, row('ThornswoodRecipeTomeFlames'));
yes('3 nobody with no profession writes one', a.refusal === 'no profession');

// ----------------------------------------------------- 4. the makers list
const waiting = require('../../scripts/dev/Check-Makers.js').waitingList(path.join(__dirname, '..', '..'));
yes('4 nothing on the makers waiting list waits on #4672 any more',
    waiting.items.every(function (e) { return e.issue !== '#4672'; }));
function waits(desc) { return waiting.items.filter(function (e) { return e.desc === desc; })[0]; }
yes('4 the Roll of Paper and the Inkwell wait on nothing: a Haberdasher and a Woodcutter make them since #8423 and #9572',
    !waits('33761:Skyrim.esm') && !waits('4c3c6:Skyrim.esm'));
yes('4 the Lesser, Greater and Grand soul gems wait on nothing: the Wardweaver makes them since #4673',
    ['2e4e4:Skyrim.esm', '2e4f4:Skyrim.esm', '2e4fc:Skyrim.esm'].every(function (d) { return !waits(d); }));

done();
