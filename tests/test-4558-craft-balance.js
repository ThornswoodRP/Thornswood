// test-4558-craft-balance.js
//
// The crafting comparison (#4558): scripts/dev/CraftBalance.js sets each race,
// company and faction item beside the crafted goods of its kind by what it
// takes to make and by its stats, never gold (Patrick, 22 Oct 2026), and every
// outlier is changed or has its reason in game/data/craft-balance.json.
//
// WHY. Without a check, a new recipe or a moved record makes a race or faction
// piece stronger than anything a crafter makes at its rank and nobody sees it.
// This holds:
//   A  the rule, on small tables: stronger, weaker and cheaper are each found;
//      clothing is weighed only by what it takes; an item of a kind nobody
//      crafts has nothing to be weighed against; a reason explains its
//      outlier and a reason for an item that is not one is named;
//   B  the content build's own tables: every outlier has its reason, and
//      no reason is left for an item that is no longer an outlier;
//   C  Write-SystemLists.js writes the page and lists it, and reads the
//      stats table as its chain step says.
//
// Part B reads the tables the content build writes (game/data/item-sources.json,
// item-stats.json, recipes.json), so it fails on a checkout without them,
// like every check that reads that build.
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const CraftBalance = require(path.join(ROOT, 'scripts', 'dev', 'CraftBalance.js'));
let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); } else { fail++; console.log('FAIL  ' + what); }
}

// ---------------------------------------------------------------- A
function recipe(rank, family, inputs) {
  return { rank: rank, family: family, owner: 'Smith', half: 'Platewright', inputItems: inputs.map(function (n) { return { name: 'Steel Ingot', count: n }; }) };
}
const recipes = { recipes: {
  r1: recipe('novice', 'Body armour', [4]), r2: recipe('novice', 'Body armour', [6]),
  r3: recipe('novice', 'Body armour', [5]), r4: recipe('novice', 'Body armour', [1]),
  r5: recipe('advanced', 'Helmets', [3]), r6: recipe('novice', 'Helmets', [2]),
  r7: recipe('novice', 'Robes and body wear', [4]), r8: recipe('novice', 'Robes and body wear', [1]),
  r9: recipe('master', 'Staves', [2]), r10: recipe('novice', 'Body armour', [5]),
  r11: recipe('master', 'Helmets', [3]),
  rc: Object.assign(recipe('novice', 'Body armour', [9]), { book: 'cut' })
} };
function src(kind, rec, extra) { return [Object.assign({ kind: kind, recipe: rec }, extra || {})]; }
const sources = { items: {
  'a:T.esp': { name: 'Crafted A', via: src('crafted', 'r1') },
  'b:T.esp': { name: 'Crafted B', via: src('crafted', 'r2') },
  'c:T.esp': { name: 'Strong Race Cuirass', via: src('race', 'r3', { race: 'nord' }) },
  'd:T.esp': { name: 'Cheap Faction Cuirass', via: src('faction', 'r4', { roll: 'embassy' }) },
  'e:T.esp': { name: 'Crafted Helm', via: src('crafted', 'r5') },
  'f:T.esp': { name: 'Weak Race Helm', via: src('race', 'r11', { race: 'nord' }) },
  'l:T.esp': { name: 'Plain Race Helm', via: src('race', 'r6', { race: 'nord' }) },
  'g:T.esp': { name: 'Crafted Robe', via: src('crafted', 'r7') },
  'h:T.esp': { name: 'Cheap Race Robe', via: src('race', 'r8', { race: 'nord' }) },
  'i:T.esp': { name: 'Lone Staff', via: src('faction', 'r9', { roll: 'remnant' }) },
  'j:T.esp': { name: 'Fair Company Cuirass', via: [{ kind: 'race', recipe: 'r10', race: 'riekling' }, { kind: 'company', recipe: 'r10' }] },
  'k:T.esp': { name: 'Cut Cuirass', via: src('race', 'rc', { race: 'nord' }) },
  'q:T.esp': { name: 'Quest Ore', sources: ['quest', 'found'], via: [{ kind: 'quest', quest: 'ebony', by: 'miner', rank: 'master' }, { kind: 'found' }] }
} };
const SL = 0x4;
const stats = { items: {
  'a:T.esp': { type: 'ARMO', armourType: 'heavy', slots: SL, rating: 20, weight: 30 },
  'b:T.esp': { type: 'ARMO', armourType: 'heavy', slots: SL, rating: 26, weight: 35 },
  'c:T.esp': { type: 'ARMO', armourType: 'heavy', slots: SL, rating: 40, weight: 30 },
  'd:T.esp': { type: 'ARMO', armourType: 'heavy', slots: SL, rating: 24, weight: 30 },
  'e:T.esp': { type: 'ARMO', armourType: 'heavy', slots: 0x1, rating: 17, weight: 5 },
  'f:T.esp': { type: 'ARMO', armourType: 'heavy', slots: 0x1, rating: 10, weight: 5 },
  'l:T.esp': { type: 'ARMO', armourType: 'heavy', slots: 0x1, rating: 12, weight: 5 },
  'g:T.esp': { type: 'ARMO', armourType: 'clothing', slots: SL, rating: 0, weight: 1 },
  'h:T.esp': { type: 'ARMO', armourType: 'clothing', slots: SL, rating: 0, weight: 1 },
  'i:T.esp': { type: 'WEAP', weaponType: 'staff', damage: 0, weight: 8 },
  'j:T.esp': { type: 'ARMO', armourType: 'heavy', slots: SL, rating: 24, weight: 30 },
  'k:T.esp': { type: 'ARMO', armourType: 'heavy', slots: SL, rating: 99, weight: 30 },
  'q:T.esp': { type: 'MISC', weight: 1 }
} };
const r = CraftBalance.compare(sources, stats, recipes, { items: { 'c:T.esp': 'the Nords forge it as their own', 'j:T.esp': 'no longer out of line' } });
function found(desc, how) { return r.outliers.some(function (o) { return o.desc === desc && o.how === how; }); }
yes('A1 a race piece over every crafted piece of its kind at its rank is stronger', found('c:T.esp', 'stronger'));
yes('A2 a piece under every crafted piece of its kind at a lower rank, with none at its own, is weaker', found('f:T.esp', 'weaker'));
yes('A2b and one under a crafted piece of a higher rank only is in line', !r.outliers.some(function (o) { return o.desc === 'l:T.esp'; }));
yes('A3 a faction piece asking under half the middle of its kind and rank, and no weaker, is cheaper', found('d:T.esp', 'cheaper'));
yes('A4 clothing is weighed by what it takes, never by a rating', found('h:T.esp', 'cheaper') && !found('h:T.esp', 'weaker') && !found('g:T.esp', 'stronger'));
yes('A5 a race craft the company also sells is one entry, in line with its kind', !r.outliers.some(function (o) { return o.desc === 'j:T.esp'; }));
yes('A6 a kind nobody crafts is listed alone, not as an outlier', r.alone.some(function (e) { return e.desc === 'i:T.esp'; }) && !r.outliers.some(function (o) { return o.desc === 'i:T.esp'; }));
yes('A7 a cut recipe is not weighed', !r.outliers.some(function (o) { return o.desc === 'k:T.esp'; }));
yes('A8 a reason explains its outlier, and the rest stay not explained',
  r.outliers.filter(function (o) { return o.desc === 'c:T.esp'; }).every(function (o) { return o.note; }) &&
  r.unexplained.some(function (o) { return o.desc === 'f:T.esp'; }) && !r.unexplained.some(function (o) { return o.desc === 'c:T.esp'; }));
yes('A9 a reason for an item that is not an outlier is named', JSON.stringify(r.staleNotes) === JSON.stringify(['j:T.esp']));
const text = CraftBalance.page(r, sources, stats);
yes('A10 the page names the not explained outliers, the reasons, the kinds and the quest items, with no gold',
  /Not explained/.test(text) && /Weak Race Helm/.test(text) && /the Nords forge it as their own/.test(text) &&
  /### Body, heavy/.test(text) && /Quest Ore .*ebony by a miner at master; otherwise found/.test(text) &&
  !/gold coin|\bvalue\b|septim/i.test(text.replace(/never gold/g, '')));

// A piece assembled from other pieces takes what they take: a coif of one
// helmet and one hood asks for 2 things, but the helmet and the hood each ask
// for 4, so it takes 8 and is in line with the helmets of 8, not cheaper.
const asm = { recipes: {
  h1: recipe('novice', 'Helmets', [8]), h2: recipe('novice', 'Helmets', [8]),
  hh: Object.assign(recipe('novice', 'Helmets', [4]), { out: 'hh:T.esp' }),
  hd: Object.assign(recipe('novice', 'Helmets', [4]), { out: 'hd:T.esp' }),
  co: { rank: 'novice', family: 'Helmets', inputItems: [{ item: 'hh:T.esp', type: 'ARMO', count: 1 }, { item: 'hd:T.esp', type: 'ARMO', count: 1 }] },
  lp: { rank: 'novice', family: 'Helmets', out: 'lp:T.esp', inputItems: [{ item: 'lp:T.esp', type: 'ARMO', count: 1 }] }
} };
const asmSources = { items: {
  'x1:T.esp': { name: 'Helm One', via: src('crafted', 'h1') }, 'x2:T.esp': { name: 'Helm Two', via: src('crafted', 'h2') },
  'co:T.esp': { name: 'Race Coif', via: src('race', 'co', { race: 'woodelf' }) },
  'lp:T.esp': { name: 'Loop Helm', via: src('race', 'lp', { race: 'woodelf' }) }
} };
const asmStats = { items: {} };
['x1:T.esp', 'x2:T.esp', 'co:T.esp', 'lp:T.esp'].forEach(function (d) { asmStats.items[d] = { type: 'ARMO', armourType: 'heavy', slots: 0x1, rating: 15, weight: 5 }; });
const ra = CraftBalance.compare(asmSources, asmStats, asm, { items: {} });
const coif = ra.kinds.reduce(function (l, g) { return l.concat(g.special); }, []).filter(function (e) { return e.desc === 'co:T.esp'; })[0] || {};
yes('A11 a piece assembled from other pieces takes what they take, and a recipe that asks for its own output ends',
  coif.takes === 8 && !ra.outliers.some(function (o) { return o.desc === 'co:T.esp'; }) && ra.outliers.some(function (o) { return o.desc === 'lp:T.esp' && o.how === 'cheaper'; }));

// ---------------------------------------------------------------- B
const DATA = path.join(ROOT, 'game', 'data');
const need = ['item-sources.json', 'item-stats.json', 'recipes.json'].filter(function (f) { return !fs.existsSync(path.join(DATA, f)); });
yes('B0 the content build\'s tables are here' + (need.length ? ' (missing: ' + need.join(', ') + ')' : ''), need.length === 0);
if (!need.length) {
  const read = function (f) { return JSON.parse(fs.readFileSync(path.join(DATA, f), 'utf8')); };
  const real = CraftBalance.compare(read('item-sources.json'), read('item-stats.json'), read('recipes.json'), read('craft-balance.json'));
  yes('B1 every outlier of the build is changed or has its reason in game/data/craft-balance.json (' + real.outliers.length + ' outliers)' +
    (real.unexplained.length ? ' (not: ' + real.unexplained.slice(0, 5).map(function (o) { return o.name + ' ' + o.how; }).join('; ') + ')' : ''),
    real.unexplained.length === 0);
  yes('B2 no reason is kept for an item that is no longer an outlier' + (real.staleNotes.length ? ' (' + real.staleNotes.join(', ') + ')' : ''),
    real.staleNotes.length === 0);
}

// ---------------------------------------------------------------- C
const lists = fs.readFileSync(path.join(ROOT, 'scripts', 'dev', 'Write-SystemLists.js'), 'utf8');
yes('C1 Write-SystemLists.js writes craft-balance.md and lists it', /write\('craft-balance\.md'/.test(lists) && /\(craft-balance\.md\)/.test(lists));
const chain = JSON.parse(fs.readFileSync(path.join(ROOT, 'scripts', 'mods', 'content-tables.json'), 'utf8'));
const tools = chain.steps.map(function (s) { return s.tool; });
const step = chain.steps[tools.indexOf('scripts/dev/Write-SystemLists.js')] || {};
yes('C2 its chain step reads item-stats.json, after the step that writes it',
  (step.reads || []).indexOf('game/data/item-stats.json') >= 0 &&
  tools.indexOf('scripts/dev/Build-ItemStats.js') >= 0 && tools.indexOf('scripts/dev/Build-ItemStats.js') < tools.indexOf('scripts/dev/Write-SystemLists.js'));

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
