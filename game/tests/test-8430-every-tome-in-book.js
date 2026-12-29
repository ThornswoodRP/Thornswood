// test-8430-every-tome-in-book.js
//
// Issue #8430. The dungeon loot handed out four spell tomes whose spell was
// not in the College's book: Fire Rune, Frost Rune, Lightning Rune and Turn
// Lesser Undead. Reading one was refused as off the book and the tome was
// kept, and since #4672 a Mage could write them at the writing desk too, so
// paper, ink and a soul gem went into a tome nobody could learn. All four are
// Apprentice spells in Skyrim (their records' half cost perks), so Advanced
// here; the book had them missing because it was copied by hand, three times
// over, and nothing held the copies to each other or to the loot.
//
// This proves:
//
//   1. the server's book (SPELLS, game/gamemode/progression.ts) and the K
//      panel's book (DATA.spells.schools, game/ui/thornswood-skills.js, which
//      scripts/dev/Build-SpellTable.ps1 builds SPELL_IDS from) are the same
//      lists, school by school and rank by rank, and the three runes sit in
//      Destruction and Turn Lesser Undead in Restoration, all Advanced;
//   2. every tome the dungeon loot hands out teaches a spell in that book
//      (Spell Tome: Detect Undead teaches Detect Dead), so no tome the world
//      hands out, or a Mage writes, is refused as off the book;
//   3. scripts/dev/Write-SystemLists.js keeps no copy of its own: it reads the
//      menu's book, and the content chain names that file among its uses;
//   4. the rules teach a rune and Turn Lesser Undead from their tomes to a
//      Mage of the school at Advanced with a point, and refuse a Mage still
//      Novice there.
//
// Read only.
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const REPO = path.join(__dirname, '..', '..');
const CR = String.fromCharCode(13);
function read(rel) { return fs.readFileSync(path.join(REPO, rel), 'utf8').split(CR).join(''); }

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}
function done() {
  console.log('');
  console.log(pass + ' passed, ' + fail + ' failed');
  process.exitCode = fail ? 1 : 0;
}

const FOUR = { 'Fire Rune': 'destruction', 'Frost Rune': 'destruction', 'Lightning Rune': 'destruction',
               'Turn Lesser Undead': 'restoration' };

// ------------------------------------------------- 1. one book, two copies
const prog = read('game/gamemode/progression.ts');
const at = prog.indexOf('var SPELLS = {');
const server = new Function('return ' + prog.slice(at + 'var SPELLS = '.length, prog.indexOf('\n  };', at) + 4))();

const ui = read('game/ui/thornswood-skills.js');
const uat = ui.indexOf('    spells: {');
const ufrom = ui.indexOf('schools: {', uat);
const uto = ui.indexOf('\n    }', ufrom);
let panel = null;
try { panel = new Function('return ' + ui.slice(ufrom + 'schools: '.length, uto))(); } catch (e) { console.log('  ' + e.message); }
yes('1 the menu\'s book reads', !!panel);
if (!panel) { done(); return; }
yes('1 the server\'s book and the menu\'s book are the same lists, in the same order',
    JSON.stringify(server) === JSON.stringify(panel));
yes('1 the three runes are Advanced Destruction and Turn Lesser Undead Advanced Restoration, in both',
    Object.keys(FOUR).every(function (n) {
      return server[FOUR[n]].advanced.indexOf(n) >= 0 && panel[FOUR[n]].advanced.indexOf(n) >= 0;
    }));
const all = [];
Object.keys(server).forEach(function (s) { Object.keys(server[s]).forEach(function (r) { server[s][r].forEach(function (n) { all.push(n); }); }); });
yes('1 no spell is in the book twice', all.length === new Set(all).size);

// ------------------------------------------------ 2. every tome teaches one
const loot = read('game/gamemode/dungeon-loot.ts');
const tomes = [];
loot.replace(/name: 'Spell Tome: ((?:[^'\\]|\\.)+)'/g, function (m, n) { tomes.push(n.replace(/\\(.)/g, '$1')); return m; });
const TEACHES = { 'Detect Undead': 'Detect Dead', 'Call To Arms': 'Call to Arms' };
const offBook = tomes.filter(function (n) { return all.indexOf(TEACHES[n] || n) < 0; });
// The 76 college tomes, and Odin's 111 since Patrick's page of 20 December 2026 (#9612), less
// the 18 that moved to the faction lists on 23 December (q-9569-tradition-spells), and the
// two of those that are lost spells since 27 December (#10544): 95.
yes('2 the loot hands out the 76 college tomes and Odin\'s 95 (' + tomes.length + ')', tomes.length === 171);
yes('2 every one of them teaches a spell in the book' + (offBook.length ? ' (not: ' + offBook.join(', ') + ')' : ''),
    offBook.length === 0);

// ----------------------------------------------- 3. the lists keep no copy
const lists = read('scripts/dev/Write-SystemLists.js');
yes('3 the system lists keep no spell list of their own',
    !/advanced:\s*\['Firebolt'/.test(lists) && /const spellLists = bookSchools\(\);/.test(lists));
yes('3 they read the menu\'s book', /'game', 'ui', 'thornswood-skills\.js'/.test(lists));
const chain = JSON.parse(read('scripts/mods/content-tables.json'));
const step = (chain.steps || chain.chain || []).filter(function (x) { return x.tool === 'scripts/dev/Write-SystemLists.js'; })[0] ||
  (function () { for (const k in chain) { if (Array.isArray(chain[k])) { const f = chain[k].filter(function (x) { return x && x.tool === 'scripts/dev/Write-SystemLists.js'; })[0]; if (f) return f; } } return null; })();
yes('3 and the content chain names it among the step\'s uses',
    !!step && (step.uses || []).indexOf('game/ui/thornswood-skills.js') >= 0);

// ------------------------------------------------ 4. the rules teach them
const GM = process.env.GM || path.join(REPO, 'game', 'gamemode.js');
const src = fs.readFileSync(GM, 'utf8').split(CR).join('');
const a = src.indexOf('// ==== thornswood progression ====');
const b = src.indexOf('// ==== end thornswood progression ====');
yes('4 the rules are in the gamemode', a >= 0 && b > a);
if (a < 0 || b < a) { done(); return; }
const ctx = { JSON: JSON, Object: Object, Array: Array, String: String, Number: Number, Math: Math, Date: Date,
              isFinite: isFinite, parseInt: parseInt, console: { log: function () { }, error: function () { } },
              table: function () { return {}; } };
ctx.globalThis = ctx;
vm.createContext(ctx);
let ran = true;
try { vm.runInContext(src.slice(a, b), ctx, { filename: 'gamemode.js rules' }); } catch (e) { ran = false; console.log('  ' + e.message); }
const P = ctx.__thornswoodProgression;
yes('4 the rules run', ran && !!P && !!P.learnFromTome);
if (!P) { done(); return; }

function mage(schools, ranks) {
  let s = P.pickClass(P.fresh(), 'miner').state;
  s = P.pickProfession(s, 'mage', schools).state;
  for (const k in ranks || {}) s.ranks[k] = ranks[k];
  return s;
}
// Each needs a spell of its school one rank down: Flames and Healing.
function withNovice(s, name) {
  const r = P.pickSpell(s, name);
  return r && r.ok ? r.state : s;
}
let d = withNovice(mage(['destruction', 'restoration'], { destruction: 'advanced', restoration: 'advanced' }), 'Flames');
d = withNovice(d, 'Healing');
d.spells.points = 2;   // the Advanced award in each school, given here by hand like the ranks
let r = P.learnFromTome(d, { name: 'Fire Rune', school: 'destruction', rank: 'advanced' });
yes('4 an Advanced Destruction mage with a point learns Fire Rune from its tome (' + (r.why || 'ok') + ')',
    r.ok && P.knowsSpell(r.state, 'Fire Rune'));
const left = r.ok ? r.state : d;
r = P.learnFromTome(left, { name: 'Turn Lesser Undead', school: 'restoration', rank: 'advanced' });
yes('4 and an Advanced Restoration mage Turn Lesser Undead (' + (r.why || 'ok') + ')',
    r.ok && P.knowsSpell(r.state, 'Turn Lesser Undead'));
let n = withNovice(mage(['destruction', 'illusion']), 'Flames');
n.spells.points = 1;
r = P.learnFromTome(n, { name: 'Frost Rune', school: 'destruction', rank: 'advanced' });
yes('4 a Mage still Novice in Destruction is refused Frost Rune, and not as off the book (' + (r.why || 'ok') + ')',
    !r.ok && !r.offBook);

done();
