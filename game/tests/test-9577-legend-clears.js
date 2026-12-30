// test-9577-legend-clears.js
//
//     node game/tests/test-9577-legend-clears.js
//
// #9577. Patrick, 27 Dec 2026, his answer B on the page: Sleeping Tree Camp
// takes three clears, 24 hours apart, and is then closed for good. A Legend's
// row says so under legend: clears, hours, and the title its champions get.
//
// A. The legends block from game/gamemode.js, with one Legend of three clears
//    and eleven of one:
//    - a first clear makes champions with the row's own title, is told and
//      written down, opens no other Legend and gives no faction a base;
//    - while it rests nothing stands up, its chests stay empty and a death
//      clears nothing, after a restart too;
//    - it fills only once its hours are over with nobody inside, once: its
//      fighters stand where the catalogue puts them, its chests fill, and it
//      can be cleared again;
//    - a fighter the dungeon's own rest switched off is stood up here while
//      the place is active, and left to that rest while it is not;
//    - whoever clears it twice keeps one title and 1 renown;
//    - the third clear closes it for good, gives its faction the base and
//      opens the next Legend.
// B. The door: shut while it rests, with the hours left; how many clears are
//    left while it is open; Enter refused while it rests. A chest says it is
//    empty until the Legend fills again.
// C. The words: no em dash, never the banned word.
//
// Read only (A writes in a temporary folder of its own).
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');
const standInEngine = require('../../tests/stand-in-engine');
const writeWhole = require('../../tests/fixtures/write-whole');
const REPO_DIR = path.join(__dirname, '..', '..');
const gm = fs.readFileSync(path.join(REPO_DIR, 'game', 'gamemode.js'), 'utf8').replace(/\r/g, '');

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); } else { fail++; console.log('FAIL  ' + what); }
}
function done() { console.log('\n' + pass + ' passed, ' + fail + ' failed'); process.exitCode = fail ? 1 : 0; }
function slice(start, end) {
  const a = gm.indexOf(start), b = a < 0 ? -1 : gm.indexOf(end, a);
  return b > a && a >= 0 ? gm.slice(a, b + end.length) : null;
}
const LEGENDS = slice('// ==== thornswood legends ====', '// ==== end thornswood legends ====');
const ENTRY = slice('// ==== thornswood dungeon entry ====', '// ==== end thornswood dungeon entry ====');
yes('the legends and dungeon entry blocks are in the built gamemode', !!LEGENDS && !!ENTRY);
if (!LEGENDS || !ENTRY) { done(); return; }

const HOUR = 3600000;
const CAMP = 'Sleeping Tree Camp';
const CAVE = '334000:thornswood-content.esp', ROAD = '3c:Skyrim.esm';
const NAMES = [CAMP].concat(Array.from({ length: 11 }, (_, i) => 'Barrow ' + (i + 1)));
const room = i => i ? (0xa0 + i).toString(16) + ':skyrim.esm' : CAVE;
const PLACES = NAMES.map((name, i) => i
  ? { name, hold: 'Hold ' + i, tiers: [5], cells: [room(i)], copies: {} }
  : { name, hold: 'Whiterun', tiers: [2, 5], cells: ['1520a:Skyrim.esm'], copies: { 5: { cells: { '1520a:Skyrim.esm': CAVE } } },
      factions: ['Companions', 'Thieves Guild'], legend: { clears: 3, hours: 24, title: 'Shadowbane' } });
const KEEP = [['100:x.esp', 'x', CAVE, [1, 2, 3], 0, 120, 'enemy'], ['101:x.esp', 'x', CAVE, [4, 5, 6], 0, 120, 'enemy']]
  .concat(NAMES.slice(1).map((_, i) => [(0x200 + i).toString(16) + ':x.esp', 'x', room(i + 1), [0, 0, 0], 0, 120, 'enemy']));
const A = 0xff000001, B = 0xff000002, C = 0xff000003;
const priv = fs.mkdtempSync(path.join(os.tmpdir(), 'legend-clears-'));
let now = Date.UTC(2026, 11, 28, 1), restActive = true, restShut = false;
const actors = { [A]: { cell: CAVE, profileId: 1 }, [B]: { cell: CAVE, profileId: 2 }, [C]: { cell: ROAD, profileId: 3 } };
KEEP.forEach(row => { actors[parseInt(row[0], 16)] = { cell: row[2], isDead: false, isDisabled: false }; });
let props = {}, said = [], forgot = [], based = [], timers = 0;
const mp = standInEngine({
  writeFileWhole: writeWhole,
  makeProperty() { },
  getServerSettings() { return { privDir: priv, dataDir: path.join(priv, 'data') }; },
  getIdFromDesc(desc) { return parseInt(String(desc).split(':')[0], 16); },
  getNpcAIState(id) { const a = actors[id]; return a ? { isDead: !!a.isDead, isDisabled: !!a.isDisabled, profileId: 0 } : null; },
  get(id, key) {
    if (id === 0 && key === 'onlinePlayers') return [A, B, C];
    const a = actors[id];
    if (!a) throw new Error('no such form');
    if (key === 'worldOrCellDesc') return a.cell;
    if (key === 'profileId') return a.profileId || 0;
    if (key === 'isDead' || key === 'isDisabled' || key === 'locationalData') return a[key];
    const v = (props[id] || {})[key];
    return v === undefined ? undefined : JSON.parse(JSON.stringify(v));
  },
  set(id, key, v) {
    // Standing up asks the dungeon rest (event-handlers.ts), which lets a Legend's dead up only as it fills.
    if (key === 'isDead' && !v && actors[id].isDead && !g.__thornswoodLegends.isFilling(actors[id].cell)) return;
    if (key === 'isDead' || key === 'isDisabled' || key === 'locationalData') { actors[id][key] = v; return; }
    (props[id] = props[id] || {})[key] = JSON.parse(JSON.stringify(v));
  }
});
const g = {
  __thornswoodDungeonLoot: { TIER_PLACES: PLACES, opened: rooms => forgot.push(Object.keys(rooms)) },
  __thornswoodDungeonRest: { MARK: 'mark', isActive: () => restActive, isShut: () => restShut },
  __thornswoodFactionsOf: pid => pid === 1 ? ['Companions'] : [],
  __thornswoodProperty: { grantFaction: (rooms, faction, pid) => { based.push([rooms.join(), faction, pid]); return rooms.length; } }
};
class Clock extends Date { static now() { return now; } }
function load() {
  new Function('globalThis', 'mp', 'NPC_POPULATION_DATA', 'say', 'console', 'require', 'Date', 'setInterval', 'clearInterval', LEGENDS)(
    g, mp, { keep: KEEP }, (id, line) => said.push({ id, line }), { log() { } }, require, Clock, () => ++timers, () => { timers--; });
  return g.__thornswoodLegends;
}
const kill = id => { actors[id].isDead = true; return g.__thornswoodLegends.onDeath(id); };
const record = () => JSON.parse(fs.readFileSync(path.join(priv, 'legends.json'), 'utf8'));
const up = id => !actors[id].isDead && !actors[id].isDisabled;
const words = [];
function heard() { const out = said.map(s => s.line); words.push(...out); said = []; return out; }

// ===================================================================== A
let L = load();
yes('A: one clock looks at the places that rest, and a second load keeps one', timers === 1 && (L = load()) && timers === 1);
yes('A: ten are open, the camp among them, and two wait', L.isOpen(CAMP) && NAMES.filter(n => L.isOpen(n)).length === 10);
yes('A: its door hears how many clears are left', L.standing(CAMP).left === '3 more times before it closes for good' && L.standing('Barrow 1').left === '');
kill(0x100);
yes('A: the last one down is the first clear', kill(0x101) === CAMP && record().runs[CAMP].count === 1 && !record().cleared[CAMP]);
let lines = heard();
yes('A: its champions get its own title and 1 renown', L.fameOf(A) === 'Shadowbane. Renown 1' && L.fameOf(B) === 'Shadowbane. Renown 1' &&
  lines.includes(CAMP + ' is cleared. You are Shadowbane, and your renown is 1.'));
yes('A: the world hears which clear it was', lines.includes('Word spreads: ' + CAMP +
  ', in Whiterun, was cleared by a party of 2, who became its champions. That is clear 1 of 3, and it will fill again.'));
yes('A: no other Legend opens, and no faction gets a base', L.isOpen(CAMP) && NAMES.filter(n => L.isOpen(n)).length === 10 && !L.isOpen('Barrow 10') && !based.length);
yes('A: it rests: what fought there stays down and its chests stay empty', L.resting(CAMP) && L.standing(CAMP).state === 'resting' &&
  L.holdsDown(0x100) && L.clearedAt(CAVE) === now && !L.holdsDown(0x200));
yes('A: a death there while it rests clears nothing', kill(0x101) === '' && record().runs[CAMP].count === 1);
L = load();
yes('A: a restart changes nothing of that', L.resting(CAMP) && L.standing(CAMP).until === now + 24 * HOUR && L.holdsDown(0x101));
actors[A].cell = actors[B].cell = ROAD;
now += 24 * HOUR - 1;
yes('A: it does not fill before its 24 hours are over', !L.fill(now).length && actors[0x100].isDead);
now += 1;
actors[C].cell = CAVE;
yes('A: nor while somebody is in it', !L.fill(now).length && L.resting(CAMP));
actors[C].cell = ROAD;
// The dungeon's own rest switched one off, and one was off by itself before.
actors[0x100].isDisabled = true; props[0x100] = { mark: { off: false } };
heard();
restShut = true;
yes('A: nor while staff have it shut down', !L.fill(now).length && L.resting(CAMP));
restShut = false;
yes('A: it fills once the hours are over with nobody inside', L.fill(now).join() === CAMP && !L.resting(CAMP) && L.standing(CAMP).state === 'open');
yes('A: its fighters stand where the catalogue puts them', up(0x100) && up(0x101) && !props[0x100].mark &&
  JSON.stringify(actors[0x101].locationalData) === JSON.stringify({ cellOrWorldDesc: CAVE, pos: [4, 5, 6], rot: [0, 0, 0] }));
yes('A: its chests fill, and only its own', JSON.stringify(forgot) === JSON.stringify([[CAVE]]) && L.clearedAt(CAVE) === 0 && !L.holdsDown(0x100));
yes('A: the world hears it can be cleared twice more',
  heard()[0] === 'Word spreads: ' + CAMP + ', in Whiterun, has filled again. It can be cleared 2 more times before it closes for good.');
yes('A: and it fills once', !L.fill(now + HOUR).length && (L = load()) && !L.resting(CAMP));

actors[A].cell = CAVE;
kill(0x100);
yes('A: the second clear', kill(0x101) === CAMP && record().runs[CAMP].count === 2 && record().runs[CAMP].filled === false);
yes('A: whoever clears it twice keeps one title and 1 renown, and is told', L.fameOf(A) === 'Shadowbane. Renown 1' &&
  heard().includes(CAMP + ' is cleared again. You are Shadowbane already.'));
actors[A].cell = ROAD;
now += 24 * HOUR;
restActive = false;
actors[0x100].isDisabled = true; props[0x100] = { mark: { off: false } };
yes('A: while the dungeon rests as well, its fighters are left to that rest', L.fill(now).join() === CAMP && actors[0x100].isDead && !!props[0x100].mark);
restActive = true;
[0x100, 0x101].forEach(id => { actors[id].isDead = false; actors[id].isDisabled = false; props[id] = {}; });
yes('A: one clear is left', L.standing(CAMP).left === 'once more, and then it closes for good');
actors[A].cell = CAVE;
heard();
kill(0x100);
yes('A: the third clear closes it for good', kill(0x101) === CAMP && record().cleared[CAMP].at === now && !record().runs[CAMP] && L.standing(CAMP).state === 'cleared');
yes('A: its faction takes it as its base then', JSON.stringify(based) === JSON.stringify([[CAVE, 'Companions', 1]]) && record().cleared[CAMP].faction === 'Companions');
yes('A: and the next Legend opens then', L.isOpen('Barrow 10') && NAMES.filter(n => L.isOpen(n)).length === 10);
yes('A: it never fills again', !L.fill(now + 99 * 24 * HOUR).length && L.holdsDown(0x100) && kill(0x101) === '');
yes('A: the timeline has all three clears, by number', record().timeline.filter(t => t.place === CAMP && t.what === 'cleared').map(t => t.run + '/' + t.of).join() === '1/3,2/3,3/3');
L = load();
yes('A: and a restart keeps them', L.timeline().filter(t => t.run).length === 3 && L.standing(CAMP).state === 'cleared');
heard();
actors[C].cell = room(1);
yes('A: a Legend of one clear is as it was', kill(0x200) === 'Barrow 1' && L.fameOf(C) === 'Champion of Barrow 1. Renown 1' &&
  heard().some(l => l.startsWith('Word spreads: Barrow 1, in Hold 1, was cleared by one adventurer, who became its champions. Barrow 11')));
yes('A: and is never in the runs', JSON.stringify(record().runs) === '{}');
fs.writeFileSync(path.join(priv, 'legends.json'), JSON.stringify({ cleared: {}, runs: [] }));
yes('A: runs that do not read stop every clear, as any record that does not', load().isOpen(CAMP) === false);

// ===================================================================== B
{
  const DOOR = 'd1:Skyrim.esm', ME = 0x14, WORLD = '3c:Skyrim.esm';
  let legend = {};
  const sets = [], calls = [];
  const box = {
    console, JSON, Object, Number, String, Math, Date, log() { }, BUILDING_BY_DOOR: { [DOOR]: CAVE }, BUILDING_NAME: { [CAVE]: CAMP },
    mp: standInEngine({
      writeFileWhole: writeWhole,
      makeProperty() { }, set(id, name, v) { sets.push({ name, v }); },
      getIdFromDesc: d => parseInt(String(d).split(':')[0], 16), getDescFromId: id => Number(id).toString(16) + ':Skyrim.esm',
      get(id, what) {
        if (id === 0) return [ME];
        return { profileId: 100, worldOrCellDesc: WORLD, pos: [0, 0, 0] }[what];
      },
      callPapyrusFunction(kind, cls, fn, self) { calls.push(self.desc); }
    }),
    // No place here has a claim rule (#9586).
    __thornswoodDungeonClaims: require('../../tests/no-claim-rules'),
    __thornswoodDungeonLoot: { tierOf: d => d === CAVE ? 5 : 0, TIER_PLACES: [], GOLD_SPAN: { 5: [1, 2] } },
    __thornswoodLegends: { placeOfRoom: () => CAMP, standing: () => legend, mayFight: () => true, eitherFaction: n => n.join(' or ') }
  };
  box.globalThis = box;
  vm.createContext(box);
  vm.runInContext(ENTRY, box);
  const press = () => { box.__thornswoodDungeonEntry.pressed(ME, 0xd1, DOOR); return sets.filter(s => s.name === 'thornswoodDungeonView').pop().v; };
  legend = { state: 'resting', date: '28th of Evening Star, 4E 205', until: Date.now() + 5.5 * HOUR, left: '2 more times before it closes for good', factions: [] };
  let v = press();
  const shut = 'It was cleared on the 28th of Evening Star, 4E 205 and is shut while it fills again, for about 6 hours more. ' +
    'It can be cleared 2 more times before it closes for good.';
  words.push(v.access, v.status);
  yes('B: a door shows it resting, with the hours left and no Enter', v.canEnter === false && v.status === 'This place is resting' && v.access === shut);
  const said2 = [];
  box.__thornswoodDungeonEntry.command(['/dungeon', 'enter', '5'], ME, 100, (p, line) => said2.push(line));
  yes('B: and Enter is refused with the same words', !calls.length && said2[0] === shut);
  legend = { state: 'open', left: 'once more, and then it closes for good', factions: ['Companions', 'Thieves Guild'] };
  v = press();
  words.push(v.access);
  yes('B: an open one says how many clears are left, and who takes it', v.canEnter !== false &&
    v.access === 'Whichever of Companions or Thieves Guild clears it last takes it as its base. It can be cleared once more, and then it closes for good.');
  legend = { state: 'open', left: '', factions: [] };
  yes('B: one of a single clear says nothing of it', !press().access);
  yes('B: a chest there says when it fills', /legends\.resting\(legends\.placeOfRoom\(cell\)\) \? 'legend' : ''/.test(gm) &&
    /chest\.refills === 'legend' \? ' until this Legend fills again\.'/.test(gm));
}

// ===================================================================== C
yes('C: no em dash and never the banned word', words.length > 10 && words.every(w => w.indexOf(String.fromCharCode(0x2014)) < 0 && !new RegExp('pla' + 'yer', 'i').test(w)));
done();
