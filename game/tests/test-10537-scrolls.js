// test-10537-scrolls.js
//
// Scrolls a Mage writes and anybody reads (#10537), and the ten lost spells
// (#10544). Patrick, 27 December 2026, on his page.
//
// This proves:
//   1. the list of scrolls (game/data/scrolls.json) agrees with the College's
//      book, the owners file, the kept list and the gamemode's own map, and
//      the content builder writes a shell for each;
//   2. Thornswood-Last gives each shell three scrolls for paper, ink and the
//      soul gem of its rank, at the writing desk;
//   3. a Mage writes a scroll of their own school up to their rank, and nobody
//      else does;
//   4. anybody reads a Novice or an Advanced scroll, and only a Mage an Expert
//      or a Master one;
//   5. the ten lost spells are out of the book and off the staffs, a tome
//      teaches one, and only a Mage who knows it writes it down.
//
// What becomes of the lost tomes in the chests is test-dungeon-loot.js.
//
// Read only.
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const { spawnSync } = require('child_process');
const standInEngine = require('../../tests/stand-in-engine');
const ROOT = path.join(__dirname, '..', '..');
const read = rel => fs.readFileSync(path.join(ROOT, rel), 'utf8').replace(/\r/g, '');
const json = rel => JSON.parse(read(rel));
let pass = 0, fail = 0;
function yes(what, ok) { if (ok) { pass++; console.log('PASS  ' + what); } else { fail++; console.log('FAIL  ' + what); } }
const gm = read('game/gamemode.js');
const part = name => gm.split('// ==== thornswood ' + name + ' ====')[1].split('// ==== end thornswood ' + name + ' ====')[0];
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);

// ------------------------------------------------------------- the world --
const DESCS = [], idOf = d => { if (DESCS.indexOf(d) < 0) { DESCS.push(d); } return 0x1000 + DESCS.indexOf(d); };
const people = {}, said = [], held = {};
const mp = standInEngine({ get: (id, key) => key === 'onlinePlayers' ? [] : (held[id] || {})[key], set() {}, makeProperty() {},
  getDescFromId: id => DESCS[id - 0x1000] || '', getIdFromDesc: idOf, lookupEspmRecordById: () => null });
const ctx = { JSON, Object, Array, String, Number, Math, Date, isFinite, parseInt, setInterval() {}, clearInterval() {}, console: { log() {}, error() {} }, mp, idOf,
  say: (id, line) => said.push(line), table: n => n === 'SPELL_IDS' ? json('game/gamemode-tables/SPELL_IDS.json') : {} };
ctx.globalThis = ctx;
vm.createContext(ctx);
vm.runInContext(part('progression'), ctx);
ctx.__thornswoodCharacter = { PROPERTY: 'c', stateOf: id => people[id], nameOf: cap, masterFor: () => null };
const tomeOf = {};
json('game/data/mod-tomes.json').tomes.forEach(t => { tomeOf[t.tome] = t.spell; });
ctx.__thornswoodTomes = { tomeSpell: id => tomeOf[DESCS[id - 0x1000]] ? { name: tomeOf[DESCS[id - 0x1000]] } : null, record: { lookup: () => null } };
vm.runInContext(part('scrolls'), ctx);
const P = ctx.__thornswoodProgression, S = ctx.__thornswoodScrolls;

// ----------------------------------------------------------- 1. the list --
const list = json('game/data/scrolls.json'), rows = list.scrolls, owners = json('records/recipe-owners.json');
const kept = new Set(json('game/data/cut-kept.json').ids), cut = new Set(json('game/data/cut-items.json').items.map(r => r.id));
yes('1 there are 134 scrolls, each once, and one writing makes 3', rows.length === 134 && list.makes === 3 &&
  ['recipe', 'editorId', 'scroll', 'spell'].every(k => new Set(rows.map(r => r[k])).size === 134));
yes('1 each is of a spell in the book, in its school at its rank', rows.every(r => { const at = P.spellAt(r.spell); return at && at.school === r.school && at.rank === r.rank && /^Scroll of /.test(r.name); }));
yes('1 each is the Mage\'s in the owners file, its half the school and its rank the spell\'s', rows.every(r => {
  const o = owners.owner[r.editorId], k = owners.rank[r.editorId];
  return o && o.Owner === 'Mage' && o.Half === cap(r.school) && k && k.Rank === r.rank;
}));
yes('1 each recipe is kept, and neither it nor its scroll is cut', rows.every(r => kept.has(r.recipe) && !cut.has(r.recipe) && !cut.has(r.scroll)));
yes('1 the gamemode knows each scroll\'s spell, and no other', Object.keys(S.SCROLLS).length === 134 && rows.every(r => S.SCROLLS[r.scroll] === r.spell));
yes('1 a scroll cast is told by its spell', S.spellOf(idOf(rows[0].scroll)) === rows[0].spell && S.spellOf(idOf('12eb7:Skyrim.esm')) === '');
yes('1 and by the spell\'s own id, for what a spell does here: Alter Body, a summons', rows.every(r => S.castId(idOf(r.scroll)) === idOf(P.spellDesc(r.spell))) && S.castId(idOf('12eb7:Skyrim.esm')) === idOf('12eb7:Skyrim.esm'));

const bookIs = (desc, name) => (S.bookSpell(desc) || { name: null }).name === name;
yes('1 and by its desc, for a wound a healing scroll closes and a body a raising scroll finds', rows.every(r => bookIs(r.scroll, r.spell) && bookIs(P.spellDesc(r.spell), r.spell)) && S.bookSpell('f:Skyrim.esm') === null);
{
  // The rule the injury block reads a healing spell by.
  const box = Object.assign({}, ctx, { __thornswoodScrolls: S, __thornswoodProgression: P });
  const lines = read('game/gamemode/injury-and-disease.ts'), from = lines.indexOf('  function spellRank(source) {'), to = lines.indexOf('  function personal(id) {', from);
  const HEALING = /var HEALING = (\{[\s\S]*?\n  \});/.exec(lines)[1];
  const spellRank = new Function('g', 'has', 'HEALING', lines.slice(from, to) + 'return spellRank;')(box, (o, k) => Object.prototype.hasOwnProperty.call(o, k), new Function('return ' + HEALING)());
  const scrollOf = name => rows.find(r => r.spell === name).scroll;
  yes('1 Scroll of Heal Other heals somebody else\'s wounds as an Advanced spell, and Scroll of Fast Healing your own', ['Heal Other', 'Fast Healing', 'Close Wounds'].every(n => {
    const sp = spellRank({ type: 'espm', desc: scrollOf(n) });
    return sp && sp.name === n && sp.rank === 'advanced' && sp.self === (n !== 'Heal Other');
  }) && spellRank({ type: 'espm', desc: scrollOf('Firebolt') }) === null);
}

function python(code, ...args) {
  for (const exe of ['python', 'py', 'python3']) {
    const p = spawnSync(exe, ['-I', '-c', code, ...args], { encoding: 'utf8', maxBuffer: 1 << 26 });
    if (!p.error) { return p; }
  }
  return { stdout: '', stderr: 'no python on this machine' };
}
const LOAD = ['import importlib.util, json, struct, sys', 'spec = importlib.util.spec_from_file_location("m", sys.argv[1])',
  'c = importlib.util.module_from_spec(spec); spec.loader.exec_module(c)'];
const built = python(LOAD.concat([
  'import content_records.scrolls as s', 'out = []',
  'for r in s.records(c):', '    out.append([r.tag.decode(), "%x" % (r.fid & 0xFFFFFF), r.editor_id(), [t.decode() for t, b in c.subrecords(r.bytes()[24:])]])',
  'print(json.dumps(out))']).join('\n').replace('import importlib.util', 'import os, sys; sys.path.insert(0, os.path.dirname(sys.argv[1]))\nimport importlib.util'), path.join(ROOT, 'scripts/mods/Add-ContentRecords.py'));
let shells = [];
try { shells = JSON.parse(built.stdout); } catch (e) { console.log(built.stderr); }
yes('1 the content builder writes a shell for each, at its id, with nothing in it', shells.length === 134 &&
  shells.every((r, i) => r[0] === 'COBJ' && r[1] + ':Thornswood-Content.esp' === rows[i].recipe && r[2] === rows[i].editorId && r[3].indexOf('CNTO') < 0 && r[3].indexOf('CTDA') >= 0));

// ----------------------------------------------------- 2. what Last makes --
const last = python(LOAD.concat([
  'rows = json.load(open(sys.argv[2], encoding="utf-8"))', 'ids = {}',
  'class Rn:', '    def gid(self, g):', '        ids.setdefault(len(ids) + 1, None)', '        for k, v in ids.items():',
  '            if v == g: return k', '        k = max(ids); ids[k] = g; return k',
  'rn = Rn(); out = []',
  'for r in rows["scrolls"]:', '    p = c.scroll_pairs(dict(r, editorId=r["editorId"].encode(), makes=rows["makes"]), rn)', '    f = {}',
  '    for t, b in p: f.setdefault(t.decode(), []).append(b)',
  '    ref = lambda b: ids[struct.unpack("<I", b[:4])[0]]',
  '    out.append({"in": [["%x" % ref(b)[1], struct.unpack("<Ii", b)[1]] for b in f["CNTO"]], "out": "%x" % ref(f["CNAM"][0])[1], "bench": "%x" % ref(f["BNAM"][0])[1], "count": struct.unpack("<H", f["NAM1"][0])[0], "ctda": "CTDA" in f})',
  'print(json.dumps(out))']).join('\n').replace('import importlib.util', 'import os, sys; sys.path.insert(0, os.path.dirname(sys.argv[1]))\nimport importlib.util'),
path.join(ROOT, 'scripts/mods/Build-LastPlugin.py'), path.join(ROOT, 'game/data/scrolls.json'));
let made = [];
try { made = JSON.parse(last.stdout); } catch (e) { console.log(last.stderr); }
const GEM = { novice: '2e4e2', advanced: '2e4e4', expert: '2e4f4', master: '2e4fc' };
yes('2 each makes three of its scroll at the writing desk, with no condition', made.length === 134 &&
  made.every((m, i) => m.count === 3 && m.out + ':' === rows[i].scroll.split(':')[0] + ':' && m.bench === '24000' && !m.ctda));
yes('2 from a Roll of Paper, an Inkwell and the soul gem of its rank',
  made.length === 134 && made.every((m, i) => JSON.stringify(m.in) === JSON.stringify([['33761', 1], ['4c3c6', 1], [GEM[rows[i].rank], 1]])));

// ------------------------------------------------------ 3. who writes one --
function take(start, end) { const i = gm.indexOf(start), j = i < 0 ? -1 : gm.indexOf(end || '\n}\n', i); return gm.slice(i, j + (end || '\n}\n').length); }
const craftAnswer = new Function('globalThis', 'log', 'raceOf', 'NO_PROFESSION_AT_A_BENCH', ['function craftAnswer(actorId, row) {', 'function raceGate(actorId, row) {',
  'function professionName(prof) {', 'function aWord(name) {', 'function rankWord(rank) {'].map(s => take(s)).concat(take('var RACE_CALLED = {', '\n};\n')).join('\n') +
  '\nreturn craftAnswer;')(ctx, () => {}, () => '', 'no profession');
function person(id, prof, pick, ranks) {
  const s = P.pickProfession(P.pickClass(P.fresh(), 'miner').state, prof, pick).state;
  Object.assign(s.ranks, ranks || {});
  people[id] = s; held[id] = { c: Object.assign({ v: 1 }, s) };
  return s;
}
const scroll = spell => { const r = rows.filter(x => x.spell === spell)[0]; return { name: r.name, owner: 'Mage', half: cap(r.school), rank: r.rank, out: r.scroll, fires: true }; };
person(1, 'mage', ['destruction', 'illusion'], { destruction: 'advanced' });
person(2, 'smith', 'platewright');
let a = craftAnswer(1, scroll('Firebolt'));
yes('3 an Advanced Destruction mage writes Scrolls of Firebolt, and it is Destruction work', !a.refusal && a.credit === 'destruction');
a = craftAnswer(1, scroll('Incinerate'));
yes('3 not an Expert one (' + a.refusal + ')', /Expert Destruction work/.test(a.refusal));
a = craftAnswer(1, scroll('Fast Healing'));
yes('3 nor one of a school that is not theirs (' + a.refusal + ')', /writes only in their own schools\. Restoration is not one of yours/.test(a.refusal));
a = craftAnswer(2, scroll('Firebolt'));
yes('3 a Smith writes none (' + a.refusal + ')', /^Only a Mage writes/.test(a.refusal));

// ------------------------------------------------------- 4. who reads one --
const may = (id, spell) => S.mayRead(id, idOf(rows.filter(x => x.spell === spell)[0].scroll));
yes('4 somebody who is no mage reads a Novice and an Advanced one', may(2, 'Candlelight') === undefined && may(2, 'Firebolt') === undefined);
yes('4 but not an Expert or a Master one, and is told why', may(2, 'Incinerate') === false && may(2, 'Blizzard') === false && /only a Mage reads Expert and Master scrolls/.test(said[0]));
yes('4 a Mage reads any, of any school', may(1, 'Blizzard') === undefined && may(1, 'Mass Haste') === undefined);
yes('4 a sword is not a scroll, and somebody with no character read yet is not refused', S.mayRead(2, idOf('12eb7:Skyrim.esm')) === undefined && may(99, 'Blizzard') === undefined);
yes('4 the gate on every hand asks it', /__thornswoodScrolls\.mayRead\(actorId, baseId\) === false\) \{ return false; \}/.test(part('strength weapons')));

// -------------------------------------------------------- 5. the lost ten --
const TEN = { 'Black Winter': 'destruction', 'Lightning Fury': 'destruction', 'Splendor': 'restoration', 'Purifying Dawn': 'restoration', 'Mass Paralysis': 'alteration',
  'Selyn\'s Mist Slippers': 'alteration', 'Dead Thrall': 'conjuration', 'Daedric Thrall': 'conjuration', 'Death Howl': 'illusion', 'Shadow Weave': 'illusion' };
yes('5 the lost spells are the ten Patrick picked, two of each school', JSON.stringify(Array.from(P.LOST).sort()) === JSON.stringify(Object.keys(TEN).sort()) && Array.from(P.LOST).every(n => P.spellAt(n).school === TEN[n]));
yes('5 nine are Master spells and Selyn\'s Mist Slippers is Expert', Array.from(P.LOST).every(n => P.spellAt(n).rank === (/^Selyn/.test(n) ? 'expert' : 'master')));
const ui = { window: {} };
ui.window = ui;
const shown = /lost: (\[[^\]]*\])/.exec(read('game/ui/thornswood-skills.js'));
yes('5 the Skills page has the same ten', !!shown && JSON.stringify(new Function('return ' + shown[1])()) === JSON.stringify(Array.from(P.LOST)));
yes('5 none of them is on a staff', !Array.from(P.LOST).some(n => new RegExp('name: \'' + n.replace(/'/g, '\\\\\'') + '\'').test(part('staff spells'))));
let master = person(3, 'mage', ['conjuration', 'illusion'], { conjuration: 'master', illusion: 'master' });
master.spells.points = 5;
master = people[3] = P.learnFromTome(master, P.spellAt('Expel Daedra')).state || P.learnFromTome(P.learnFromTome(P.learnFromTome(master, P.spellAt('Conjure Familiar')).state, P.spellAt('Conjure Flame Atronach')).state, P.spellAt('Expel Daedra')).state;
const no = P.pickSpell(master, 'Dead Thrall');
yes('5 a Master cannot learn one with a spell point (' + no.why + ')', !no.ok && /is a lost spell/.test(no.why));
a = craftAnswer(3, scroll('Dead Thrall'));
yes('5 nor write a scroll of one they do not know (' + a.refusal + ')', /only a Mage who knows it can write it down/.test(a.refusal));
const learnt = P.learnFromTome(JSON.parse(JSON.stringify(master)), P.spellAt('Dead Thrall'));
yes('5 its tome teaches it, by the rules of any tome', learnt && learnt.ok !== false && P.knowsSpell(learnt.state, 'Dead Thrall'));
if (learnt && learnt.state) { people[3] = learnt.state; }
yes('5 and then they write it', !craftAnswer(3, scroll('Dead Thrall')).refusal && !!craftAnswer(3, scroll('Shadow Weave')).refusal);
const daedric = json('game/data/mod-tomes.json').tomes.filter(t => t.spell === 'Daedric Thrall')[0];
a = craftAnswer(3, { name: daedric.name, owner: 'Mage', half: 'Conjuration', rank: 'master', out: daedric.tome, fires: true });
yes('5 a tome of another lost spell is refused the same way', /Daedric Thrall is a lost spell/.test(a.refusal));

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
