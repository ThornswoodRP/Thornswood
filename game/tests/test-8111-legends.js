// test-8111-legends.js
//
// #8111. Patrick's dungeon design, 6 Dec 2026: tier 5 makes adventurers into
// legends "with champion's titles, reputation", and "Once a tier 5 dungeon is
// completed by a group, the location is cleared". Titles were only offices
// and there was no reputation.
//
// A. The legends block from game/gamemode.js, in a box with a tier 5 place of
//    two rooms, its fighters and four people:
//    - a death with a fighter still on its feet clears nothing;
//    - a switched-off fighter is not standing;
//    - the last one down clears it: everybody in its rooms, down too, gets
//      Champion of the place and renown, is told, and nobody outside does;
//    - the world's record names the place and nobody;
//    - a place is cleared once, across a restart too;
//    - no person in the rooms, no clear;
//    - a record that cannot be read clears nothing and is left as it is;
//    - two places make two titles and two renown, on one line.
// B. Where it is asked: event-handlers at an NPC's death, after the body
//    roll, and the block loads after the dungeon loot block it reads.
// C. The real tier table: Labyrinthian and Ysgramor's Tomb are the places.
// D. Others see it: the social tick hands a stranger the fame, and the look
//    prompt and Near you draw it with no markup.
// E. The words: no em dash, never the banned word.
// F. What it costs: a death that is not a legend place's fighter asks the
//    engine nothing, a person's fame is read once and then held, a clear
//    changes what is held, and only this block sets the property.
//
// Read only (A writes in a temporary folder of its own).
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const standInEngine = require('../../tests/stand-in-engine');
const writeWhole = require('../../tests/fixtures/write-whole');
const REPO_DIR = path.join(__dirname, '..', '..');
function read(p) { return fs.readFileSync(path.join(REPO_DIR, p), 'utf8').replace(/\r/g, ''); }

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}
function done() {
  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  process.exitCode = fail ? 1 : 0;
}
function slice(src, start, end) {
  const a = src.indexOf(start);
  const b = a < 0 ? -1 : src.indexOf(end, a);
  return (a >= 0 && b > a) ? src.slice(a, b + end.length) : null;
}

const gm = read('game/gamemode.js');
const BLOCK = slice(gm, '// ==== thornswood legends ====', '// ==== end thornswood legends ====');
yes('the legends block is in the built gamemode', !!BLOCK);
if (!BLOCK) { done(); return; }

// ===================================================================== A. the block
const HALL = 'a1:Skyrim.esm', CRYPT = 'a2:Skyrim.esm', ROAD = '3c:Skyrim.esm';
const TOMB = 'b1:Skyrim.esm';
const PLACES = [
  { name: 'Labyrinthian', tiers: [5], cells: [HALL, CRYPT], copies: {} },
  { name: "Ysgramor's Tomb", tiers: [5], cells: [TOMB], copies: {} },
  // A tier 1 and 2 place: never a legend.
  { name: 'Redbelly Mine', tiers: [1, 2], cells: ['c1:Skyrim.esm'], copies: { 2: { cells: { 'c1:Skyrim.esm': '200000:Thornswood-Content.esp' } } } }
];
// [ref, base, room, pos, leash, return, role, ...]
const KEEP = [
  ['11:Skyrim.esm', 'x', HALL, [0, 0, 0], 0, 120, 'enemy'],
  ['12:Skyrim.esm', 'x', CRYPT, [0, 0, 0], 0, 120, 'enemy'],
  ['13:Skyrim.esm', 'x', CRYPT, [0, 0, 0], 0, 120, 'animal'],
  ['14:Skyrim.esm', 'x', CRYPT, [0, 0, 0], 0, 120, 'enemy'],   // switched off
  ['21:Skyrim.esm', 'x', TOMB, [0, 0, 0], 0, 120, 'animal'],
  ['31:Skyrim.esm', 'x', 'c1:Skyrim.esm', [0, 0, 0], 0, 30, 'enemy']
];
const A = 0xff000001, B = 0xff000002, C = 0xff000003, D = 0xff000004;

function box(priv) {
  const actors = {
    0x11: { cell: HALL, dead: false }, 0x12: { cell: CRYPT, dead: false },
    0x13: { cell: CRYPT, dead: false }, 0x14: { cell: CRYPT, dead: false, off: true },
    0x21: { cell: TOMB, dead: false }, 0x31: { cell: 'c1:Skyrim.esm', dead: false },
    [A]: { cell: HALL, profileId: 1 }, [B]: { cell: CRYPT, profileId: 2, down: true },
    [C]: { cell: ROAD, profileId: 3 }, [D]: { cell: ROAD, profileId: 4 }
  };
  const props = {}, said = [], logs = [];
  const mp = standInEngine({
    writeFileWhole: writeWhole,
    makeProperty() { },
    getServerSettings() { return { privDir: priv, dataDir: priv }; },
    getIdFromDesc(desc) { return parseInt(String(desc).split(':')[0], 16); },
    getNpcAIState(id) {
      const a = actors[id];
      return a ? { isDead: !!a.dead, isDisabled: !!a.off, profileId: a.profileId || 0 } : null;
    },
    get(id, key) {
      if (id === 0 && key === 'onlinePlayers') return [A, B, C, D].filter(x => actors[x].here !== false);
      const a = actors[id];
      if (!a) throw new Error('no such form');
      if (key === 'worldOrCellDesc') return a.cell;
      if (key === 'profileId') return a.profileId || 0;
      const v = (props[id] || {})[key];
      return v === undefined ? undefined : JSON.parse(JSON.stringify(v));
    },
    set(id, key, v) { (props[id] = props[id] || {})[key] = JSON.parse(JSON.stringify(v)); }
  });
  const g = { __thornswoodDungeonLoot: { TIER_PLACES: PLACES } };
  function load() {
    new Function('globalThis', 'mp', 'NPC_POPULATION_DATA', 'say', 'console', 'require', BLOCK)(
      g, mp, { keep: KEEP }, (id, line) => said.push({ id, line }), { log: l => logs.push(String(l)) }, require);
    return g.__thornswoodLegends;
  }
  function kill(id) { actors[id].dead = true; return g.__thornswoodLegends.onDeath(id); }
  return { actors, props, said, logs, g, load, kill, mp };
}
function tmp() { return fs.mkdtempSync(path.join(os.tmpdir(), 'legends-')); }

{
  const priv = tmp();
  const w = box(priv);
  const L = w.load();
  yes('A: the block hands out onDeath and fameOf', !!(L && L.onDeath && L.fameOf));
  yes('A: the tier 5 places are the legends, and a tier 1 and 2 place is not',
    JSON.stringify(L.places().sort()) === JSON.stringify(['Labyrinthian', "Ysgramor's Tomb"]));
  yes('A: a death with fighters still standing clears nothing', w.kill(0x11) === '' && !w.said.length);
  yes('A: and a death in another room of the place, with one still up, clears nothing', w.kill(0x12) === '');
  const place = w.kill(0x13);
  yes('A: the last one down clears the place (the switched-off one is not standing)', place === 'Labyrinthian');
  const a = w.props[A] && w.props[A][L.LEGEND_PROPERTY], b = w.props[B] && w.props[B][L.LEGEND_PROPERTY];
  yes('A: the person in the hall is its champion with renown',
    !!a && a.titles.length === 1 && a.titles[0].place === 'Labyrinthian' && L.fameOf(A) === 'Champion of Labyrinthian. Renown ' + L.RENOWN_PER_LEGEND);
  yes('A: and the one down in the crypt is too', !!b && b.titles.length === 1 && L.fameOf(B) === 'Champion of Labyrinthian. Renown 1');
  yes('A: nobody outside the place is', !(w.props[C] && w.props[C][L.LEGEND_PROPERTY]) && !(w.props[D] && w.props[D][L.LEGEND_PROPERTY]));
  // Everybody in the world also hears of it (#8112, test-8112-legend-world.js): these are the champions' own lines.
  const own = () => w.said.filter(s => /^[^:]+ is cleared\. You are Champion of /.test(s.line));
  yes('A: each champion is told, once',
    own().length === 2 && own().every(s => s.line === 'Labyrinthian is cleared. You are Champion of Labyrinthian, and your renown is 1.'));
  yes('A: the clear is logged with who cleared it', w.logs.some(l => /Labyrinthian cleared by 2 people/.test(l)));
  const file = JSON.parse(fs.readFileSync(path.join(priv, 'legends.json'), 'utf8'));
  yes('A: the world keeps the place as cleared, and names nobody',
    file.version === 1 && Object.keys(file.cleared).join() === 'Labyrinthian' && Number.isSafeInteger(file.cleared.Labyrinthian.at) &&
    Object.keys(file.cleared.Labyrinthian).join() === 'at');
  yes('A: others see the title and the renown', L.fameOf(A) === 'Champion of Labyrinthian. Renown 1' && L.fameOf(C) === '');

  // Cleared once.
  w.actors[0x11].dead = false; w.actors[0x12].dead = false; w.actors[0x13].dead = false;
  w.actors[C].cell = HALL;
  w.kill(0x11); w.kill(0x12);
  yes('A: a later run in a cleared place makes nobody a champion', w.kill(0x13) === '' && !(w.props[C] && w.props[C][L.LEGEND_PROPERTY]) && own().length === 2);
  const L2 = w.load();
  w.actors[0x13].dead = false;
  yes('A: and after a restart it is still cleared', L2.cleared().Labyrinthian && w.kill(0x13) === '' && own().length === 2);

  // No person in the rooms.
  w.actors[A].cell = ROAD; w.actors[B].cell = ROAD; w.actors[C].cell = ROAD;
  yes('A: a death with no person in the place is no clear', w.kill(0x21) === '' && !L2.cleared()["Ysgramor's Tomb"]);
  // Two places.
  w.actors[0x21].dead = false; w.actors[A].cell = TOMB;
  yes('A: the tomb cleared by one', w.kill(0x21) === "Ysgramor's Tomb" && w.logs.some(l => /Ysgramor's Tomb cleared by 1 person:/.test(l)));
  yes('A: two places are two titles and two renown, on one line',
    L2.fameOf(A) === "Champion of Labyrinthian, Champion of Ysgramor's Tomb. Renown 2");
  // A person's own death is not a clear.
  yes('A: a person dying is never the clear', L2.onDeath(D) === '');
}
{
  const priv = tmp();
  fs.writeFileSync(path.join(priv, 'legends.json'), '{not json');
  const w = box(priv);
  const L = w.load();
  w.kill(0x11); w.kill(0x12);
  yes('A: a record that cannot be read clears nothing', w.kill(0x13) === '' && !(w.props[A] && w.props[A][L.LEGEND_PROPERTY]));
  yes('A: says so, and is left as it is',
    w.logs.some(l => /not readable/.test(l)) && fs.readFileSync(path.join(priv, 'legends.json'), 'utf8') === '{not json');
}

{
  // Renown for other deeds, and the timeline's lines about a thing there is one of.
  const priv = tmp();
  const w = box(priv);
  let L = w.load();
  yes('A: a deed gives renown without a title', L.addRenown(C, 2) === 2 && L.fameOf(C) === 'Renown 2' && L.addRenown(C, 0) === 0);
  w.kill(0x11); w.kill(0x12); w.kill(0x13);
  yes('A: and adds to what a Legend gave', L.addRenown(A, 2) === 2 + L.RENOWN_PER_LEGEND && L.fameOf(A) === 'Champion of Labyrinthian. Renown 3');
  w.props[B][L.LEGEND_PROPERTY].renown = 9;
  L = w.load();
  w.g.__thornswoodLegends = L;
  yes('A: renown is counted from the titles and the deeds, never from a kept sum', L.addRenown(B, 1) === 2);
  w.said.length = 0;
  yes('A: a lost thing and a relic brought back are lines on the timeline',
    L.note({ what: 'lost', item: 'Wuuthrad', place: "Ysgramor's Tomb" }) && L.note({ what: 'returned', item: 'Wuuthrad', place: "Ysgramor's Tomb", faction: 'Companions' }));
  yes('A: everybody is told', w.said.filter(s => s.id === D).map(s => s.line).join('|') ===
    "Word spreads: Wuuthrad is lost again. It was first found in Ysgramor's Tomb.|Word spreads: Wuuthrad was brought back to the Companions.");
  yes('A: a line without its thing is refused', !L.note({ what: 'lost', place: 'x' }) && !L.note({ what: 'opened', item: 'x', place: 'x' }) && !L.note({ what: 'returned', item: 'x', place: 'x' }));
  const back = w.load().timeline().slice(-2);
  yes('A: and both are kept through a restart', back[0].what === 'lost' && back[0].item === 'Wuuthrad' && back[1].faction === 'Companions');
}

// ===================================================================== B. where it is asked
const EV = read('game/gamemode/event-handlers.ts');
const bodyAt = EV.indexOf('bodyLoot.onDeath(actorId, killerId)'), legendAt = EV.indexOf('legends.onDeath(actorId)');
yes('B: an NPC death asks the legends block, after the body roll', bodyAt > 0 && legendAt > bodyAt &&
  EV.lastIndexOf('if (npcDeath) {', legendAt) > EV.lastIndexOf('}', bodyAt - 200));
yes('B: the legends block loads after the dungeon loot block it reads',
  gm.indexOf('// ==== thornswood legends ====') > gm.indexOf('// ==== end thornswood dungeon loot ===='));

// ===================================================================== C. the real tier table
{
  const tiers = JSON.parse(read('game/data/dungeon-tiers.json'));
  const w = box(tmp());
  w.g.__thornswoodDungeonLoot.TIER_PLACES = tiers.places;
  const L = w.load();
  const names = L.places();
  yes('C: Labyrinthian and Ysgramor\'s Tomb are the real table\'s legends',
    names.indexOf('Labyrinthian') >= 0 && names.indexOf("Ysgramor's Tomb") >= 0);
  const fives = tiers.places.filter(p => (p.tiers || []).indexOf(5) >= 0 || (p.copies && p.copies[5])).map(p => p.name).sort();
  yes('C: every place with a tier 5, and nothing else', JSON.stringify(names.slice().sort()) === JSON.stringify(fives));
}

// ===================================================================== D. others see it
{
  const SOCIAL = slice(gm, '// ==== thornswood social:', '// ==== end thornswood social ====');
  yes('D: the social block is where this reads it', !!SOCIAL);
  const store = {};
  const mp = standInEngine({
    writeFileWhole: writeWhole,
    makeProperty() { },
    get(id, key) {
      if (id === 0 && key === 'onlinePlayers') return [A, B].filter(x => store[x]);
      const row = store[id];
      if (!row) return undefined;
      const v = row[key];
      return (v && typeof v === 'object') ? JSON.parse(JSON.stringify(v)) : v;
    },
    set(id, key, v) { (store[id] = store[id] || {})[key] = v; }
  });
  store[A] = { profileId: 1, appearance: { name: 'Aela' }, worldOrCellDesc: 'town:X.esm', pos: [0, 0, 0] };
  store[B] = { profileId: 2, appearance: { name: 'Brynjolf' }, worldOrCellDesc: 'town:X.esm', pos: [50, 0, 0] };
  const g = { __thornswoodLegends: { fameOf(id) { return id === A ? 'Champion of Labyrinthian. Renown 1' : ''; } } };
  let clock = 1700000000000;
  new Function('globalThis', 'mp', 'Date', 'console', 'setInterval', 'clearInterval', 'guard', 'say', 'notify', SOCIAL)(
    g, mp, { now() { return clock; } }, { log() { } }, () => 1, () => { }, (n, f) => f, () => { }, () => { });
  const S = g.__thornswoodSocial;
  S.tick();
  const seen = ((store[B].thornswoodNear || {}).w || {})[A.toString(16)];
  yes('D: a stranger is shown the champion\'s fame, and the name stays Stranger',
    !!seen && seen.fm === 'Champion of Labyrinthian. Renown 1' && seen.n === 'Stranger');
  const back = ((store[A].thornswoodNear || {}).w || {})[B.toString(16)];
  yes('D: somebody with no fame carries none', !!back && back.fm === undefined);
  const SOC = read('game/gamemode/social.ts');
  yes('D: Near you on P carries it', /fame: String\(nr\.fm \|\| ''\),/.test(SOC));
  const FRONT = read('game/plugins/thornswood-front.js');
  yes('D: the look prompt draws it with no markup let through',
    /\(row\.fm \? '<div[^\n]*\n[^\n]*String\(row\.fm\)\.replace\(\/\[<>&"\]\/g, ''\)/.test(FRONT));
  yes('D: and redraws when it changes', /'\|' \+ \(row\.fm \|\| ''\)\) : '';/.test(FRONT));
  const PARTY = read('game/ui/thornswood-party.js');
  yes('D: the Online page shows it on somebody near', /if \(p\.near && p\.near\.fame\) name\.push\(K\.dot\('gold', p\.near\.fame\)\);/.test(read('game/ui/thornswood-menu-online.js')));
  yes('D: Near you draws it escaped', /\(nr\.fame \? '<span class="tag">' \+ esc\(nr\.fame\) \+ '<\/span>' : ''\)/.test(PARTY));
}

// ===================================================================== E. the words
{
  const EM = String.fromCharCode(0x2014);
  const BANNED = new RegExp('pla' + 'yer', 'i');
  // The engine's own property name for who is online is not ours to word.
  const words = [read('game/gamemode/legends.ts').split("'online" + "Players'").join(''), slice(read('docs/systems/dungeon-loot.md'), '## Champions', '## Spell tomes')];
  yes('E: no em dash and never the banned word', words.every(t => !!t && t.indexOf(EM) < 0 && !BANNED.test(t)));
}

// ===================================================================== F. what it costs
{
  const priv = tmp();
  const w = box(priv);
  const L = w.load();
  const counted = {};
  const real = { get: w.mp.get, getNpcAIState: w.mp.getNpcAIState, getIdFromDesc: w.mp.getIdFromDesc };
  Object.keys(real).forEach(k => { w.mp[k] = function () { counted[k] = (counted[k] || 0) + 1; return real[k].apply(this, arguments); }; });
  const asked = () => Object.keys(counted).reduce((n, k) => n + counted[k], 0);
  const reset = () => Object.keys(counted).forEach(k => delete counted[k]);
  w.actors[0x31].dead = true;
  // The first death works out who fights where, once.
  L.onDeath(0x31); reset();
  yes('F: a death outside the legend places asks the engine nothing', L.onDeath(0x31) === '' && asked() === 0);
  yes('F: and a person dying asks nothing either', L.onDeath(D) === '' && asked() === 0);
  reset();
  L.fameOf(C); L.fameOf(C); L.fameOf(C);
  yes('F: a person\'s fame is read once and then held (' + (counted.get || 0) + ')', counted.get === 1);
  w.kill(0x11); w.kill(0x12);
  reset();
  L.fameOf(A);
  const firstA = counted.get || 0;
  w.kill(0x13);
  reset();
  yes('F: a clear changes what is held, with no read back', L.fameOf(A) === 'Champion of Labyrinthian. Renown 1' && !counted.get && firstA === 1);
  const sets = [];
  fs.readdirSync(path.join(REPO_DIR, 'game', 'gamemode')).forEach(function (f) {
    if (!/\.ts$/.test(f)) { return; }
    const text = read('game/gamemode/' + f);
    const re = /mp\.set\([^;]*?(LEGEND_PROPERTY|'thornswoodLegend')\s*,/g;
    let m;
    while ((m = re.exec(text))) { sets.push(f); }
  });
  yes('F: only legends.ts sets the property, so what is held stays right (' + sets.join(', ') + ')',
    sets.length > 0 && sets.every(function (f) { return f === 'legends.ts'; }));
}

done();
