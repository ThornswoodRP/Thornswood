// test-8112-legend-world.js
//
// #8112. Patrick's dungeon design, 6 Dec 2026: "There are only ever like 10
// active tier 5 dungeons in the world", a tier 5 can "Permanently change the
// status of a location", "Whatever happens in these dungeons is added to the
// lore timeline", and "Once a tier 5 dungeon is completed by a group, the
// location is cleared. Another tier 5 dungeon opens up."
//
// A. The legends block from game/gamemode.js, in a box with twelve tier 5
//    places in a line:
//    - the first ten in the line open at the first start, each on the
//      timeline, and the eleventh and twelfth wait;
//    - a death in a place that waits clears nothing;
//    - the clear of an open place opens the next in line in the same write,
//      puts both on the timeline, and everybody in the world hears of it;
//    - the timeline file the site reads has the date by the game's calendar
//      and names nobody;
//    - after a restart the place is still cleared, the same ten are open and
//      nothing opens twice;
//    - a place added to the front of the line later waits: it never pushes
//      out an open one;
//    - what fights in a cleared place stays down, a person never does, and
//      a place still open is not held;
//    - a record from before the line keeps its cleared places;
//    - the game's date in words.
// B. The door (the dungeon entry block): a waiting Legend is sealed with no
//    Enter and refuses Enter, a cleared one says so and lets people in, and
//    an open one is as before. The real panel draws a sealed one with no
//    Enter.
// C. Where it is asked: the respawn refuses for a cleared Legend, and a
//    chest there that paid after the clear stays empty.
// D. The words: no em dash, never the banned word.
//
// Read only (A writes in temporary folders of its own).
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');
const standInEngine = require('../../tests/stand-in-engine');
const writeWhole = require('../../tests/fixtures/write-whole');
const REPO_DIR = path.join(__dirname, '..', '..');
const makePage = require('../../tests/fixtures/panel-page');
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
const EM = String.fromCharCode(0x2014);
const BANNED = new RegExp('pla' + 'yer', 'i');
function clean(s) { return String(s).indexOf(EM) < 0 && !BANNED.test(String(s)); }

const gm = read('game/gamemode.js');
const LEGENDS = slice(gm, '// ==== thornswood legends ====', '// ==== end thornswood legends ====');
const ENTRY = slice(gm, '// ==== thornswood dungeon entry ====', '// ==== end thornswood dungeon entry ====');
yes('the legends and dungeon entry blocks are in the built gamemode', !!LEGENDS && !!ENTRY);
if (!LEGENDS || !ENTRY) { done(); return; }

// ===================================================================== A. the line
// Twelve tier 5 places, one room each, one fighter each; P1 has two rooms.
const NAMES = ['Labyrinthian', "Ysgramor's Tomb", 'Forelhost', 'Volskygge', 'Skuldafn Gate', 'Ironbind Barrow',
  'Dead Crone Rock', 'Bthardamz', 'Alftand', 'Mzinchaleft', 'Raldbthar', 'Nchuand-Zel'];
function room(i) { return (0xa0 + i).toString(16) + ':Skyrim.esm'; }
const ROAD = '3c:Skyrim.esm';
const HALL2 = 'af:Skyrim.esm';
function places(extraFront) {
  const out = NAMES.map((name, i) => ({ name: name, hold: 'Hold ' + i, tiers: [5], cells: i === 0 ? [room(0), HALL2] : [room(i)], copies: {} }));
  // A tier 1 and 2 place: never in the line.
  out.splice(3, 0, { name: 'Redbelly Mine', hold: 'the Rift', tiers: [1, 2], cells: ['c1:Skyrim.esm'], copies: { 2: { cells: { 'c1:Skyrim.esm': '200000:Thornswood-Content.esp' } } } });
  if (extraFront) out.unshift({ name: 'Volunruud', hold: 'Eastmarch', tiers: [5], cells: ['d0:Skyrim.esm'], copies: {} });
  return out;
}
// [ref, base, room, pos, leash, return, role]
const KEEP = NAMES.map((n, i) => [(0x100 + i).toString(16) + ':Skyrim.esm', 'x', room(i), [0, 0, 0], 0, 120, 'enemy'])
  .concat([['1ff:Skyrim.esm', 'x', HALL2, [0, 0, 0], 0, 120, 'animal'], ['2d0:Skyrim.esm', 'x', 'd0:Skyrim.esm', [0, 0, 0], 0, 120, 'enemy']]);
const A = 0xff000001, B = 0xff000002, C = 0xff000003;

function box(priv, opts) {
  opts = opts || {};
  const actors = { [A]: { cell: room(0), profileId: 1 }, [B]: { cell: HALL2, profileId: 2 }, [C]: { cell: ROAD, profileId: 3 } };
  KEEP.forEach(row => { actors[parseInt(row[0], 16)] = { cell: row[2], dead: false }; });
  const props = {}, said = [], logs = [];
  const mp = standInEngine({
    writeFileWhole: writeWhole,
    makeProperty() { },
    getServerSettings() { return { privDir: priv, dataDir: path.join(priv, 'data') }; },
    getIdFromDesc(desc) { return parseInt(String(desc).split(':')[0], 16); },
    getNpcAIState(id) { const a = actors[id]; return a ? { isDead: !!a.dead, isDisabled: false, profileId: a.profileId || 0 } : null; },
    get(id, key) {
      if (id === 0 && key === 'onlinePlayers') return [A, B, C];
      const a = actors[id];
      if (!a) throw new Error('no such form');
      if (key === 'worldOrCellDesc') return a.cell;
      if (key === 'profileId') return a.profileId || 0;
      const v = (props[id] || {})[key];
      return v === undefined ? undefined : JSON.parse(JSON.stringify(v));
    },
    set(id, key, v) { (props[id] = props[id] || {})[key] = JSON.parse(JSON.stringify(v)); }
  });
  const g = { __thornswoodDungeonLoot: { TIER_PLACES: places(opts.extraFront) } };
  function load() {
    new Function('globalThis', 'mp', 'NPC_POPULATION_DATA', 'say', 'console', 'require', LEGENDS)(
      g, mp, { keep: KEEP }, (id, line) => said.push({ id, line }), { log: l => logs.push(String(l)) }, require);
    return g.__thornswoodLegends;
  }
  function kill(id) { actors[id].dead = true; return g.__thornswoodLegends.onDeath(id); }
  return { actors, props, said, logs, g, load, kill };
}
function tmp() { return fs.mkdtempSync(path.join(os.tmpdir(), 'legend-world-')); }
function record(priv) { return JSON.parse(fs.readFileSync(path.join(priv, 'legends.json'), 'utf8')); }
function lore(priv) { return JSON.parse(fs.readFileSync(path.join(priv, 'data', 'lore-timeline.json'), 'utf8')); }

const priv = tmp();
{
  const w = box(priv);
  const L = w.load();
  yes('A: ten Legends are open at once', L.LEGEND_OPEN === 10);
  const opened = Object.keys(L.opened());
  yes('A: the first ten tier 5 places in the line open at the first start',
    opened.length === 10 && NAMES.slice(0, 10).every(n => L.isOpen(n)));
  yes('A: the eleventh and twelfth wait', L.standing('Raldbthar').state === 'waiting' && L.standing('Nchuand-Zel').state === 'waiting');
  yes('A: a tier 1 and 2 place is never in the line', L.standing('Redbelly Mine').state === '');
  let r = record(priv);
  yes('A: the record keeps when each opened, and the timeline has each opening',
    Object.keys(r.opened).length === 10 && r.timeline.length === 10 && r.timeline.every(t => t.what === 'opened'));
  let t = lore(priv);
  yes('A: the timeline file is written for the site from the first start',
    t.entries.length === 10 && t.entries[0].line === 'Labyrinthian, in Hold 0, opened as a Legend.' && /^\d+(st|nd|rd|th) of [A-Za-z' ]+, 4E \d+$/.test(t.entries[0].date));

  // A death in a place that waits clears nothing.
  w.actors[C].cell = room(10);
  yes('A: a death in a place that waits clears nothing', w.kill(0x10a) === '' && !L.cleared().Raldbthar);
  w.actors[C].cell = ROAD;

  // The clear of Labyrinthian.
  w.said.length = 0;
  yes('A: one fighter still up in the other room: no clear', w.kill(0x100) === '');
  yes('A: the last one down clears it', w.kill(0x1ff) === 'Labyrinthian');
  r = record(priv);
  yes('A: the next in line opens in the same write', !!r.opened.Raldbthar && !r.opened['Nchuand-Zel'] && r.opened.Raldbthar.at === r.cleared.Labyrinthian.at);
  yes('A: ten are open again', NAMES.filter(n => L.isOpen(n)).length === 10 && !L.isOpen('Labyrinthian') && L.isOpen('Raldbthar'));
  const last2 = r.timeline.slice(-2);
  yes('A: the timeline has the clear, with how many and nobody named, then the opening',
    last2[0].what === 'cleared' && last2[0].place === 'Labyrinthian' && last2[0].people === 2 &&
    Object.keys(last2[0]).sort().join() === 'at,hold,people,place,what' && last2[1].what === 'opened' && last2[1].place === 'Raldbthar');
  t = lore(priv);
  const clearLine = t.entries[t.entries.length - 2];
  yes('A: the site\'s timeline says it in words', clearLine.line === 'Labyrinthian, in Hold 0, was cleared by a party of 2, who became its champions.' &&
    t.entries[t.entries.length - 1].line === 'Raldbthar, in Hold 10, opened as a Legend.');
  yes('A: and names nobody', JSON.stringify(t).indexOf('ff00000') < 0 && JSON.stringify(record(priv)).indexOf('ff00000') < 0);
  const word = w.said.filter(s => /^Word spreads: /.test(s.line));
  yes('A: everybody in the world hears of it, the one on the road too',
    word.length === 3 && word.some(s => s.id === C) &&
    word[0].line === 'Word spreads: Labyrinthian, in Hold 0, was cleared by a party of 2, who became its champions. Raldbthar in Hold 10 has opened as a Legend.');
  yes('A: the door hears it cleared, with the date', L.standing('Labyrinthian').state === 'cleared' &&
    L.standing('Labyrinthian').date === L.gameDate(r.cleared.Labyrinthian.at));

  // Stays cleared.
  yes('A: what fought in the cleared place stays down', L.holdsDown(0x100) && L.holdsDown(0x1ff));
  yes('A: a person there never is held', !L.holdsDown(A));
  yes('A: and a fighter in an open place is not held', !L.holdsDown(0x101));
  yes('A: its rooms say when it was cleared, to the chests', L.clearedAt(room(0)) === r.cleared.Labyrinthian.at &&
    L.clearedAt(HALL2.toUpperCase()) === r.cleared.Labyrinthian.at && L.clearedAt(room(1)) === 0 && L.clearedAt(ROAD) === 0);
  w.actors[0x100].dead = false; w.actors[0x1ff].dead = false;
  yes('A: a later run there clears nothing again', w.kill(0x100) === '' && w.kill(0x1ff) === '');

  // A restart.
  const n = record(priv).timeline.length;
  const L2 = w.load();
  yes('A: after a restart it is still cleared and the same ten are open',
    L2.standing('Labyrinthian').state === 'cleared' && NAMES.slice(1, 11).every(x => L2.isOpen(x)) && L2.standing('Nchuand-Zel').state === 'waiting');
  yes('A: and nothing opens twice', record(priv).timeline.length === n);
  yes('A: and what fought there still stays down', L2.holdsDown(0x100));
}
{
  // A place added to the front of the line later.
  const w = box(priv, { extraFront: true });
  const L = w.load();
  yes('A: a place added to the front of the line later waits, and pushes out no open one',
    L.standing('Volunruud').state === 'waiting' && NAMES.slice(1, 11).every(x => L.isOpen(x)));
  // The next clear opens the first in line that never opened: the new one.
  w.actors[C].cell = room(1);
  yes('A: the next clear opens the first in line that never opened', w.kill(0x101) === "Ysgramor's Tomb" && L.isOpen('Volunruud') && !L.isOpen('Nchuand-Zel'));
}
{
  // A record from before the line.
  const p2 = tmp();
  fs.writeFileSync(path.join(p2, 'legends.json'), JSON.stringify({ version: 1, cleared: { Labyrinthian: { at: 1765000000000 } } }));
  const w = box(p2);
  const L = w.load();
  yes('A: a record from before the line keeps its cleared place and fills ten slots after it',
    L.standing('Labyrinthian').state === 'cleared' && NAMES.slice(1, 11).every(x => L.isOpen(x)) && L.standing('Nchuand-Zel').state === 'waiting');
}
{
  // A record that cannot be read opens nothing.
  const p3 = tmp();
  fs.writeFileSync(path.join(p3, 'legends.json'), '{"cleared":{},"opened":[]}');
  const w = box(p3);
  const L = w.load();
  yes('A: a record that cannot be read opens nothing and is left as it is',
    !L.isOpen('Labyrinthian') && fs.readFileSync(path.join(p3, 'legends.json'), 'utf8') === '{"cleared":{},"opened":[]}' && w.logs.some(l => /not readable/.test(l)));
}
{
  const L = box(tmp()).load();
  yes('A: the game\'s date: 7 Dec 2026 is the 7th of Evening Star, 4E 205', L.gameDate(Date.UTC(2026, 11, 7, 13)) === '7th of Evening Star, 4E 205');
  yes('A: and 1st, 2nd, 3rd, 11th, 12th, 13th, 21st, 22nd',
    L.gameDate(Date.UTC(2026, 0, 1)) === '1st of Morning Star, 4E 205' && L.gameDate(Date.UTC(2026, 1, 2)) === "2nd of Sun's Dawn, 4E 205" &&
    L.gameDate(Date.UTC(2027, 2, 3)) === '3rd of First Seed, 4E 206' && L.gameDate(Date.UTC(2026, 3, 11)) === "11th of Rain's Hand, 4E 205" &&
    L.gameDate(Date.UTC(2026, 4, 12)) === '12th of Second Seed, 4E 205' && L.gameDate(Date.UTC(2026, 5, 13)) === '13th of Midyear, 4E 205' &&
    L.gameDate(Date.UTC(2026, 9, 21)) === '21st of Frostfall, 4E 205' && L.gameDate(Date.UTC(2026, 11, 22)) === '22nd of Evening Star, 4E 205');
}

// ===================================================================== B. the door
const WORLD = '3c:Skyrim.esm';
const OPEN_ROOM = 'e1:Skyrim.esm', WAIT_ROOM = 'e2:Skyrim.esm', DONE_ROOM = 'e3:Skyrim.esm';
const DOORS = { 'd1:Skyrim.esm': OPEN_ROOM, 'd2:Skyrim.esm': WAIT_ROOM, 'd3:Skyrim.esm': DONE_ROOM };
const ME = 0x14;
function doorWorld() {
  const actors = { [ME]: { profileId: 100, cell: WORLD, pos: [0, 0, 0] } };
  // Four more, on the road until a check sends them in.
  [0x21, 0x22, 0x23, 0x24].forEach((id, i) => { actors[id] = { profileId: 200 + i, cell: WORLD }; });
  const sets = [], calls = [];
  const byId = { 0xd1: 'd1:Skyrim.esm', 0xd2: 'd2:Skyrim.esm', 0xd3: 'd3:Skyrim.esm' };
  const mp = standInEngine({
    writeFileWhole: writeWhole,
    makeProperty() { },
    set(id, name, v) { sets.push({ id, name, v }); },
    getIdFromDesc(d) { return parseInt(String(d).split(':')[0], 16); },
    getDescFromId(id) { return byId[id] || (Number(id).toString(16) + ':Skyrim.esm'); },
    get(id, what) {
      if (id === 0 && what === 'onlinePlayers') return Object.keys(actors).map(Number);
      if (what === 'isDead') return false;
      if (actors[id]) { if (what === 'profileId') return actors[id].profileId; if (what === 'worldOrCellDesc') return actors[id].cell; if (what === 'pos') return [0, 0, 0]; }
      if (byId[id]) { if (what === 'worldOrCellDesc') return WORLD; if (what === 'pos') return [10, 0, 0]; }
      throw new Error('no ' + what);
    },
    callPapyrusFunction(kind, cls, fn, self, args) { calls.push({ fn, self }); }
  });
  const stand = { [OPEN_ROOM]: ['Forelhost', { state: 'open' }], [WAIT_ROOM]: ['Volskygge', { state: 'waiting' }],
    [DONE_ROOM]: ['Labyrinthian', { state: 'cleared', at: 1, date: '7th of Evening Star, 4E 205' }] };
  const box = {
    mp, console, JSON, Object, Number, String, Math, Date, log() { },
    BUILDING_BY_DOOR: DOORS,
    BUILDING_NAME: { [OPEN_ROOM]: 'Forelhost', [WAIT_ROOM]: 'Volskygge', [DONE_ROOM]: 'Labyrinthian' }
  };
  box.globalThis = box;
  box.__thornswoodDungeonClaims = require('../../tests/no-claim-rules');
  box.__thornswoodDungeonLoot = {
    tierOf: d => ({ [OPEN_ROOM.toLowerCase()]: 5, [WAIT_ROOM.toLowerCase()]: 5, [DONE_ROOM.toLowerCase()]: 5 })[d] || 0,
    TIER_PLACES: [], GOLD_SPAN: { 5: [100, 250] }
  };
  box.__thornswoodLegends = {
    placeOfRoom: r => (Object.keys(stand).find(k => k.toLowerCase() === String(r).toLowerCase()) ? stand[Object.keys(stand).find(k => k.toLowerCase() === String(r).toLowerCase())][0] : ''),
    standing: name => { const k = Object.keys(stand).find(x => stand[x][0] === name); return k ? stand[k][1] : { state: '' }; }
  };
  vm.createContext(box);
  vm.runInContext(ENTRY, box);
  return { api: box.__thornswoodDungeonEntry, sets, calls, actors,
    view: () => { const v = sets.filter(s => s.name === 'thornswoodDungeonView'); return v.length ? v[v.length - 1].v : {}; } };
}
let sealedView = null;
{
  const W = doorWorld();
  W.api.pressed(ME, 0xd2, 'd2:Skyrim.esm');
  const v = W.view();
  sealedView = v;
  yes('B: a waiting Legend\'s door says it is sealed, with no Enter', v.open === true && v.status === 'This place is sealed' &&
    v.tier === 5 && v.canEnter === false && v.access === 'Its way in is sealed. It opens as a Legend when one of the open Legends is cleared.');
  const said = [];
  W.api.command(['/dungeon', 'enter', '5'], ME, 100, (p, line) => said.push(line));
  yes('B: and Enter there is refused, with the same words', !W.calls.length && said[0] === 'Its way in is sealed. It opens as a Legend when one of the open Legends is cleared.');

  W.api.pressed(ME, 0xd3, 'd3:Skyrim.esm');
  const c = W.view();
  yes('B: a cleared Legend says so, with the date, and that its chests do not fill again', c.status === 'This place is cleared' &&
    c.access === 'It was cleared on the 7th of Evening Star, 4E 205. Nothing that fights is left in it.' &&
    !('chests' in c) && c.canEnter !== false);
  W.api.command(['/dungeon', 'enter'], ME, 100, () => { });
  yes('B: and lets people in', W.calls.length === 1 && W.calls[0].self.desc === 'd3:Skyrim.esm');

  W.api.pressed(ME, 0xd1, 'd1:Skyrim.esm');
  const o = W.view();
  yes('B: an open Legend is as before', !o.status && o.canEnter !== false &&
    !('enemies' in o));
  yes('B: and says it needs four of a party', o.group === 'It needs 4 or more people from your party going in together. You are on your own here now.');
  yes('B: which a cleared or a waiting one does not', c.group === '' && v.group === '');
  said.length = 0;
  W.api.command(['/dungeon', 'enter'], ME, 100, (p, line) => said.push(line));
  yes('B: somebody on their own is refused', W.calls.length === 1 && /^Tier 5 needs 4 or more people from your party going in together, and you are on your own\./.test(said[0] || ''));
  [0x21, 0x22, 0x23, 0x24].forEach(id => { W.actors[id].cell = OPEN_ROOM; });
  W.api.pressed(ME, 0xd1, 'd1:Skyrim.esm');
  W.api.command(['/dungeon', 'enter'], ME, 100, () => { });
  yes('B: and with four fighting in there its Enter goes in', W.calls.length === 2 && W.calls[1].self.desc === 'd1:Skyrim.esm');
}
{
  const p = makePage();
  p.run('bridge', read('game/ui/thornswood-bridge.js'));
  p.run('dungeon', read('game/ui/thornswood-dungeon.js'));
  p.win.thornswoodDungeon.setData(Object.assign({ at: 1 }, sealedView));
  const root = p.doc.getElementById('ts-dungeon');
  const all = root ? root.innerHTML : '';
  const enterButton = root ? root.querySelector('[data-do="enter"]') : null;
  yes('B: the real panel draws a sealed Legend with its words and its Enter shut',
    /This place is sealed/.test(all) && /Its way in is sealed/.test(all) && !!enterButton && enterButton.disabled === true);
}

// ===================================================================== the real line
{
  const tiers = JSON.parse(read('game/data/dungeon-tiers.json'));
  // A Legend is every place with a tier 5, in the table's order, as the
  // legends block reads them: the place as it stands when tier 5 is all it
  // offers, or its own tier 5 copy when it offers lower tiers too
  // (Labyrinthian, Dead Men's Respite and Dimhollow Crypt: the designer's
  // tiers, #9587).
  const legendRooms = function (p) {
    if ((p.tiers || [])[0] === 5) return p.cells;
    const copy = (p.copies || {})['5'];
    return copy ? Object.keys(copy.cells).map(k => copy.cells[k]) : [];
  };
  const line = tiers.places.filter(p => legendRooms(p).length).map(p => p.name);
  yes('the real line: sixteen Legends, the ten picked open first, three waiting (page card q-8112-legend-line), then the three the hold lists add (#9584, #9585)',
    JSON.stringify(line) === JSON.stringify(['Labyrinthian', "Ysgramor's Tomb", 'Snow Veil Sanctum', 'Raldbthar', 'Mzinchaleft',
      "Dead Men's Respite", 'Dimhollow Crypt', 'Nightcaller Temple', 'Volkihar Ruins', "Dustman's Cairn",
      'Morvunskar', "Hob's Fall Cave", 'Korvanjund', 'Shrine of Mehrunes Dagon', 'Dawnstar Sanctuary', 'Ancestor Glade']));
  yes('the real line: a Legend is its tier 5 rooms alone, tier 5 is its last tier, and no room is two places\' or two tiers\'',
    tiers.places.filter(p => legendRooms(p).length).every(p => p.tiers[p.tiers.length - 1] === 5 &&
      ((p.tiers.length === 1 && !Object.keys(p.copies || {}).length) || legendRooms(p).every(c => p.cells.indexOf(c) < 0))) &&
    (function () {
      const all = [];
      tiers.places.forEach(p => {
        p.cells.forEach(c => all.push(c.toLowerCase()));
        Object.keys(p.copies || {}).forEach(t => Object.keys(p.copies[t].cells).forEach(k => all.push(p.copies[t].cells[k].toLowerCase())));
      });
      return new Set(all).size === all.length;
    })());
}

// ===================================================================== C. where it is asked
const EV = read('game/gamemode/event-handlers.ts');
const respawn = slice(EV, 'mp.onRespawn = guard(', '\n});');
const held = respawn ? respawn.indexOf('legendsHold.holdsDown(actorId)') : -1;
yes('C: the respawn asks the legends block, after a temporary spawn is taken away and before anything stands up',
  held > respawn.indexOf('if (temporary) {') && held < respawn.indexOf("mp.get(actorId, 'spawnPoint')") &&
  /holdsDown\(actorId\)\) \{\s*log\([^)]*\);\s*return false;/.test(respawn));
const LOOT = read('game/gamemode/dungeon-loot.ts');
const leg = LOOT.indexOf('legends.clearedAt(cell)');
// What the chest does is driven in test-dungeon-loot.js (#8112 checks); here, where it is asked.
yes('C: an emptied chest in a cleared Legend says it will not fill again',
  leg > 0 && /it will not fill again: this Legend was cleared/.test(LOOT.slice(leg)));

// ===================================================================== D. the words
// The engine's own property name onlinePlayers is not a word anybody reads.
const words = (LEGENDS.match(/'[^'\n]*'/g) || []).concat(ENTRY.match(/'[^'\n]*'/g) || [])
  .filter(w => w !== "'onlinePlayers'").join(' ');
yes('D: no em dash and never the banned word in what is said', clean(words));

done();
