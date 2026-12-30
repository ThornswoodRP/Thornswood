// test-8110-faction-legends.js
//
//     node game/tests/test-8110-faction-legends.js
//
// #8110. Patrick's dungeon design, 6 Dec 2026: some tier 5 dungeons, the
// Legends, are only for certain factions ("Sky Haven: Blades or Forsworn"),
// and the winner takes the place as its base. The faction a person is in is
// their account's member, Officer or Leader role in Discord, which the site
// sends the game; the base is held the way a claim is held.
//
// A. The legends block, in a box with a faction's Legend and an open one:
//    - only its factions' people may fight for it, anybody for the other;
//    - the clear goes to the faction with the most of its people among the
//      champions: the record and the timeline say so, the words say who took
//      it, and its rooms go to the property block for that faction, held by
//      its Leader's character as the faction's book says;
//    - a tie gives it to nobody, and the log says so;
//    - with no book, the first champion of the faction holds it;
//    - after a restart the record still names the faction.
// B. The door (the dungeon entry block): somebody of neither faction sees it
//    shut with the words and is refused at Enter; a member sees who takes
//    it; a cleared one says whose base it is.
// C. The whole gamemode over the stand-in server: the site's answer names
//    each account's factions and the door reads them; nobody claims a room
//    of a faction's Legend before it is cleared; once cleared a Leader of one
//    of its factions claims it for the faction, with no deed; its people
//    pass its locked door and others do not; a new Leader opening the door
//    takes the holding over; it is nobody's one property; it lapses like a
//    claim; a restart keeps it.
// D. The site: an account's factions are read from its roles by the shape of
//    the Leader roles, and /api/allowed sends them, dropping the dead and the
//    banned.
// E. The table: the faction rows name the factions by their member roles,
//    and the rumours tell nobody of a Legend that waits sealed.
//
// Read only, apart from its temp folders.
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');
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
const LEGENDS = slice(gm, '// ==== thornswood legends ====', '// ==== end thornswood legends ====');
const ENTRY = slice(gm, '// ==== thornswood dungeon entry ====', '// ==== end thornswood dungeon entry ====');
const RUMOURS = slice(gm, '// ==== thornswood dungeon rumours ====', '// ==== end thornswood dungeon rumours ====');
yes('the legends, dungeon entry and rumours blocks are in the built gamemode', !!LEGENDS && !!ENTRY && !!RUMOURS);

// ===================================================================== A. the clear
const RUINS = '285a:dawnguard.esm', LAB = '83559:skyrim.esm', ROAD = '3c:Skyrim.esm';
const A = 0xff000001, B = 0xff000002, C = 0xff000003;
const KEEP = [['101:Dawnguard.esm', 'x', RUINS, [0, 0, 0], 0, 120, 'enemy'], ['102:Skyrim.esm', 'x', LAB, [0, 0, 0], 0, 120, 'enemy']];
function box(priv, opts) {
  const actors = { [A]: { cell: RUINS, profileId: 11 }, [B]: { cell: RUINS, profileId: 12 }, [C]: { cell: RUINS, profileId: 13 },
    0x101: { cell: RUINS }, 0x102: { cell: LAB } };
  const said = [], logs = [], grants = [];
  const mp = standInEngine({
    writeFileWhole: writeWhole,
    makeProperty() { },
    getServerSettings() { return { privDir: priv, dataDir: path.join(priv, 'data') }; },
    getIdFromDesc(desc) { return parseInt(String(desc).split(':')[0], 16); },
    getNpcAIState(id) { const a = actors[id]; return a ? { isDead: !!a.dead, isDisabled: false } : null; },
    get(id, key) {
      if (id === 0 && key === 'onlinePlayers') return [A, B, C].filter(x => actors[x].profileId);
      const a = actors[id];
      if (!a) throw new Error('no such form');
      if (key === 'worldOrCellDesc') return a.cell;
      if (key === 'profileId') return a.profileId || 0;
      return undefined;
    },
    set() { }
  });
  const g = {
    __thornswoodDungeonLoot: { TIER_PLACES: [
      { name: 'Labyrinthian', hold: 'Hjaalmarch', tiers: [5], cells: ['83559:Skyrim.esm'], copies: {} },
      { name: 'Volkihar Ruins', hold: 'Haafingar', tiers: [5], cells: ['285a:Dawnguard.esm'], factions: ['Volkihar Clan', 'Dawnguard'], copies: {} }
    ] },
    __thornswoodFactionsOf: pid => (opts.factions[pid] || []).slice(),
    __thornswoodBooks: { books: () => opts.books || [] },
    __thornswoodProperty: { grantFaction: (rooms, faction, pid) => { grants.push({ rooms, faction, pid }); return rooms.length; } }
  };
  function load() {
    new Function('globalThis', 'mp', 'NPC_POPULATION_DATA', 'say', 'console', 'require', LEGENDS)(
      g, mp, { keep: KEEP }, (id, line) => said.push({ id, line }), { log: l => logs.push(String(l)) }, require);
    return g.__thornswoodLegends;
  }
  function kill(id) { actors[id].dead = true; return g.__thornswoodLegends.onDeath(id); }
  return { actors, said, logs, grants, g, load, kill };
}
function tmp() { return fs.mkdtempSync(path.join(os.tmpdir(), 'faction-legends-')); }
const DAWN = { kind: 'faction', name: 'The Dawnguard', leader: 'Dawnguard Leader', owner: 77, members: [{ pid: 77, name: 'Isran', role: 'Member' }] };

if (LEGENDS) {
  const priv = tmp();
  const w = box(priv, { factions: { 11: ['Dawnguard'], 12: ['Dawnguard', 'Companions'], 13: ['Volkihar Clan'], 77: ['Dawnguard'] }, books: [DAWN] });
  const L = w.load();
  yes('A: only the factions\' people may fight for a faction\'s Legend', L.mayFight('Volkihar Ruins', 11) && L.mayFight('Volkihar Ruins', 13) && !L.mayFight('Volkihar Ruins', 99));
  yes('A: and anybody for a Legend of no faction', L.mayFight('Labyrinthian', 99));
  yes('A: its standing names its factions', JSON.stringify(L.standing('Volkihar Ruins').factions) === '["Volkihar Clan","Dawnguard"]' && L.standing('Volkihar Ruins').state === 'open');
  const place = w.kill(0x101);
  yes('A: the clear goes to the faction with the most of its people among the champions', place === 'Volkihar Ruins' && L.cleared()['Volkihar Ruins'].faction === 'Dawnguard');
  const rec = JSON.parse(fs.readFileSync(path.join(priv, 'legends.json'), 'utf8'));
  const last = rec.timeline[rec.timeline.length - 1];
  yes('A: the record and the timeline name the faction', rec.cleared['Volkihar Ruins'].faction === 'Dawnguard' && last.what === 'cleared' && last.faction === 'Dawnguard' && last.people === 3);
  yes('A: the words say who took it', L.entryLine(last) === 'Volkihar Ruins, in Haafingar, was cleared by a party of 3 of the Dawnguard, who took it as their base.');
  const lore = JSON.parse(fs.readFileSync(path.join(priv, 'data', 'lore-timeline.json'), 'utf8'));
  yes('A: and so does the lore timeline', lore.entries[lore.entries.length - 1].line === 'Volkihar Ruins, in Haafingar, was cleared by a party of 3 of the Dawnguard, who took it as their base.');
  yes('A: everybody hears it', w.said.filter(s => /^Word spreads: Volkihar Ruins, in Haafingar, was cleared by a party of 3 of the Dawnguard, who took it as their base\./.test(s.line)).length === 3);
  // The rooms as the table writes them, so a room no door's table names keeps its own form (#9587).
  yes('A: its rooms go to the faction, held by its Leader\'s character as its book says',
    w.grants.length === 1 && w.grants[0].faction === 'Dawnguard' && w.grants[0].pid === 77 && JSON.stringify(w.grants[0].rooms) === JSON.stringify(['285a:Dawnguard.esm']));
  yes('A: its standing says whose it is', L.standing('Volkihar Ruins').state === 'cleared' && L.standing('Volkihar Ruins').faction === 'Dawnguard');
  const w2 = box(priv, { factions: {}, books: [] });
  const L2 = w2.load();
  yes('A: after a restart the record still names the faction', L2.standing('Volkihar Ruins').faction === 'Dawnguard' && w2.grants.length === 0);
}
if (LEGENDS) {
  const w = box(tmp(), { factions: { 11: ['Dawnguard'], 13: ['Volkihar Clan'] }, books: [DAWN] });
  w.actors[B].profileId = 0;
  const L = w.load();
  yes('A: a tie clears the place for nobody\'s base', w.kill(0x101) === 'Volkihar Ruins' && !L.cleared()['Volkihar Ruins'].faction && w.grants.length === 0);
  yes('A: and the log says so', w.logs.some(l => /Volkihar Ruins went to no faction/.test(l)));
  yes('A: and the champions are told as for any Legend', w.said.some(s => /was cleared by a party of 2, who became its champions\./.test(s.line)));
}
if (LEGENDS) {
  const w = box(tmp(), { factions: { 11: ['Companions'], 12: ['Volkihar Clan'], 13: ['Volkihar Clan'] }, books: [DAWN] });
  w.load();
  w.kill(0x101);
  yes('A: with no book of its own, the first champion of the faction holds it', w.grants.length === 1 && w.grants[0].faction === 'Volkihar Clan' && w.grants[0].pid === 12);
}

// ===================================================================== B. the door
const WORLD = '3c:Skyrim.esm';
const OPEN_ROOM = 'e1:Skyrim.esm', DONE_ROOM = 'e3:Skyrim.esm';
const DOORS = { 'd1:Skyrim.esm': OPEN_ROOM, 'd3:Skyrim.esm': DONE_ROOM };
const ME = 0x14;
function doorWorld(pid, party) {
  const actors = { [ME]: { profileId: pid, cell: WORLD } };
  (party || []).forEach((p, i) => { actors[0x21 + i] = { profileId: p, cell: WORLD }; });
  const sets = [], calls = [];
  const byId = { 0xd1: 'd1:Skyrim.esm', 0xd3: 'd3:Skyrim.esm' };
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
    callPapyrusFunction(kind, cls, fn, self) { calls.push({ fn, self }); }
  });
  const F = ['Volkihar Clan', 'Dawnguard'];
  const stand = { [OPEN_ROOM]: ['Volkihar Ruins', { state: 'open', factions: F }],
    [DONE_ROOM]: ["Dustman's Cairn", { state: 'cleared', at: 1, date: '7th of Evening Star, 4E 205', factions: ['Companions', 'Silver Hand'], faction: 'Silver Hand' }] };
  const box = { mp, console, JSON, Object, Number, String, Math, Date, log() { }, BUILDING_BY_DOOR: DOORS,
    BUILDING_NAME: { [OPEN_ROOM]: 'Volkihar Ruins', [DONE_ROOM]: "Dustman's Cairn" } };
  box.globalThis = box;
  box.__thornswoodDungeonClaims = require('../../tests/no-claim-rules');
  box.__thornswoodDungeonLoot = { tierOf: d => ({ [OPEN_ROOM.toLowerCase()]: 5, [DONE_ROOM.toLowerCase()]: 5 })[d] || 0,
    TIER_PLACES: [], GOLD_SPAN: { 5: [100, 250] } };
  const find = r => Object.keys(stand).find(k => k.toLowerCase() === String(r).toLowerCase());
  box.__thornswoodLegends = {
    placeOfRoom: r => (find(r) ? stand[find(r)][0] : ''),
    standing: name => { const k = Object.keys(stand).find(x => stand[x][0] === name); return k ? JSON.parse(JSON.stringify(stand[k][1])) : { state: '' }; },
    mayFight: (name, p) => p >= 11 && p <= 14,
    theFaction: n => 'the ' + n,
    eitherFaction: ns => ns.map(n => 'the ' + n).join(' or ')
  };
  if (party) {
    box.__thornswoodSocial = { partyOf: () => ({ leader: pid, members: [pid].concat(party) }), actorForProfile: () => ME };
  }
  vm.createContext(box);
  vm.runInContext(ENTRY, box);
  return { api: box.__thornswoodDungeonEntry, sets, calls,
    view: () => { const v = sets.filter(s => s.name === 'thornswoodDungeonView'); return v.length ? v[v.length - 1].v : {}; } };
}
if (ENTRY) {
  const ONLY = 'Only the people of the Volkihar Clan or the Dawnguard go in: whichever clears it takes it as its base.';
  const W = doorWorld(99);
  W.api.pressed(ME, 0xd1, 'd1:Skyrim.esm');
  const v = W.view();
  yes('B: somebody of neither faction sees the faction\'s Legend shut, with the words and no Enter',
    v.status === 'This place is for its factions' && v.tier === 5 && v.canEnter === false && v.access === ONLY);
  const said = [];
  W.api.command(['/dungeon', 'enter', '5'], ME, 99, (p, line) => said.push(line));
  yes('B: and Enter is refused with the same words', !W.calls.length && said[0] === ONLY);
  const M = doorWorld(11);
  M.api.pressed(ME, 0xd1, 'd1:Skyrim.esm');
  const m = M.view();
  yes('B: a member sees it open, and who takes it',
    !m.status && m.canEnter !== false && /Whichever of the Volkihar Clan or the Dawnguard clears it takes it as its base\.$/.test(m.access));
  // The leader of a party of four at the door, everybody ready.
  const go = party => {
    const P = doorWorld(11, party), heard = [];
    [ME].concat(party.map((p, i) => 0x21 + i)).forEach(id => P.api.pressed(id, 0xd1, 'd1:Skyrim.esm'));
    party.forEach((p, i) => P.api.command(['/dungeon', 'ready'], 0x21 + i, p, () => { }));
    P.api.command(['/dungeon', 'enter'], ME, 11, (p, line) => heard.push(line));
    return { calls: P.calls, heard };
  };
  const mixed = go([12, 13, 99]), all = go([12, 13, 14]);
  yes('B: a party of four with one who may not go in is three of the four a Legend needs (' + mixed.heard[0] + ')',
    mixed.calls.length === 0 && /needs 4 or more people from your party going in together, and only 3 of you are/.test(mixed.heard[0] || ''));
  yes('B: and four of its people go in', all.calls.length === 4 && all.calls.every(c => c.self.desc === 'd1:Skyrim.esm'));
  W.api.pressed(ME, 0xd3, 'd3:Skyrim.esm');
  const c = W.view();
  yes('B: a cleared one says whose base it is, and lets anybody to the door (its locks are the claim\'s)',
    c.status === 'This place is cleared' && c.canEnter !== false &&
    c.access === 'It was cleared on the 7th of Evening Star, 4E 205. Nothing that fights is left in it. It is the base of the Silver Hand.');
}

// ===================================================================== C. the whole gamemode
{
  const standIn = require('../../tests/stand-in-server.js');
  const now = Date.now();
  function allowed(dawnLeader) {
    return {
      profiles: [1000, 1001, 1002, 1003, 1004],
      accounts: { 1000: 'acct-isran', 1001: 'acct-celann', 1002: 'acct-stranger', 1003: 'acct-harkon', 1004: 'acct-durak' },
      factionLeaderProfiles: { 'Dawnguard Leader': [dawnLeader], 'Volkihar Clan Leader': [1003] },
      factionProfiles: { Dawnguard: [1000, 1001, 1004], 'Volkihar Clan': [1003] }
    };
  }
  const legends = { version: 1, cleared: { 'Volkihar Ruins': { at: now - 1000 } }, opened: { 'Volkihar Ruins': { at: now - 5000 } },
    timeline: [] };
  const w = standIn.world({ name: 'faction-legends', files: { 'private/allowed.json': allowed(1000), 'private/legends.json': legends } });
  const RUINS_DOOR = w.idOf('2922:Dawnguard.esm');
  const CAIRN_DOOR = w.idOf('f5b80:Skyrim.esm');
  const DOOR_BASE = '1a6f4:Skyrim.esm';
  w.record(DOOR_BASE, 'DOOR');
  const SPOT = [-80000, 90000, -10000];
  function at(dx) { return [SPOT[0] + dx, SPOT[1], SPOT[2]]; }
  w.ref(RUINS_DOOR, { base: DOOR_BASE, cell: ROAD, pos: at(0) });
  // Every other door of Volkihar Ruins, as the server holds them: locking a
  // building turns its ways in and latches its ways out (#9099), so a door
  // missing from this world would be a lock that did not turn.
  const BY_DOOR = JSON.parse(read('game/gamemode-tables/BUILDING_BY_DOOR.json'));
  Object.keys(BY_DOOR).forEach(d => {
    if (BY_DOOR[d] === '285a:Dawnguard.esm' && d !== '2922:Dawnguard.esm') {
      w.ref(w.idOf(d), { base: DOOR_BASE, cell: '285a:Dawnguard.esm', pos: [0, 0, 0] });
    }
  });
  w.ref(CAIRN_DOOR, { base: DOOR_BASE, cell: ROAD, pos: at(200) });
  const HOME_DOOR = w.idOf('16969:Skyrim.esm');
  w.ref(HOME_DOOR, { base: DOOR_BASE, cell: ROAD, pos: at(300) });
  const ISRAN = w.person(0xff002800, { profileId: 1000, name: 'Isran', cell: ROAD, pos: at(40) });
  const CELANN = w.person(0xff002801, { profileId: 1001, name: 'Celann', cell: ROAD, pos: at(60) });
  const STRANGER = w.person(0xff002802, { profileId: 1002, name: 'Stranger', cell: ROAD, pos: at(80) });
  const HARKON = w.person(0xff002803, { profileId: 1003, name: 'Harkon', cell: ROAD, pos: at(100) });
  const DURAK = w.person(0xff002804, { profileId: 1004, name: 'Durak', cell: ROAD, pos: at(120) });
  const ALL = [ISRAN, CELANN, STRANGER, HARKON, DURAK];
  ALL.forEach(a => { w.row(a).thornswoodNeeds = { food: 90, drink: 90, rest: 90, temp: 50, at: w.now() }; });
  yes('C0 the whole gamemode loads over the stand-in', w.boot());
  if (w.loaded()) {
    ALL.forEach(w.arrive);
    w.run(30000);
    const G = w.box();
    const P = G.__thornswoodProperty;
    const RUINS_B = '285a:Dawnguard.esm';
    function last(a) { const h = w.heard(a); return h.length ? h[h.length - 1] : ''; }
    function onDisk(b) { const r = w.readPrivate('property.json'); return r && r.claims ? r.claims[b] : null; }
    function locked(ref) { return w.prop(ref, 'isLocked') === true; }
    yes('C1 the door reads each account\'s factions from the site\'s answer',
      JSON.stringify(G.__thornswoodFactionsOf(1001)) === '["Dawnguard"]' && JSON.stringify(G.__thornswoodFactionsOf(1002)) === '[]' &&
      JSON.stringify(G.__thornswoodFactionsOf(1003)) === '["Volkihar Clan"]');
    w.activate(CAIRN_DOOR, STRANGER);
    w.say(STRANGER, '/claim');
    yes('C2 nobody claims a room of a faction\'s Legend before it is cleared (' + last(STRANGER) + ')',
      /^Dustman's Cairn is a Legend only the Companions or the Silver Hand may fight for, and whichever clears it takes it as its base\. Nobody claims it before then\.$/.test(last(STRANGER)) &&
      !onDisk('1528c:Skyrim.esm'));
    w.activate(RUINS_DOOR, CELANN);
    w.say(CELANN, '/claim');
    yes('C3 once cleared, a member who is no Leader does not claim it (' + last(CELANN) + ')',
      last(CELANN) === 'Only a Leader of the Volkihar Clan or the Dawnguard claims Volkihar Ruins, for their faction.' && !onDisk(RUINS_B));
    yes('C3 and the Claim line is not drawn for them', ((w.prop(CELANN, 'thornswoodDoorLine') || {}).x || '') === '');
    w.activate(RUINS_DOOR, ISRAN);
    yes('C4 the Dawnguard\'s Leader has the Claim line there', (w.prop(ISRAN, 'thornswoodDoorLine') || {}).x === 'claim');
    w.say(ISRAN, '/claim');
    const c = onDisk(RUINS_B);
    yes('C4 and claims it for the Dawnguard, held by his character, with no deed (' + JSON.stringify(c) + ')',
      !!c && c.by === 1000 && c.faction === 'Dawnguard' && c.name === 'the Dawnguard' && !c.deed &&
      /^You claim Volkihar Ruins for the Dawnguard\./.test(last(ISRAN)));
    w.activate(HOME_DOOR, ISRAN);
    yes('C4 it is not his one property of his own: at a house nobody holds he still has the Claim line',
      (w.prop(ISRAN, 'thornswoodDoorLine') || {}).x === 'claim');
    w.activate(RUINS_DOOR, ISRAN);
    w.say(ISRAN, '/lock');
    yes('C5 he locks it, and the server keeps its lock, for everyone',
      locked(RUINS_DOOR) && !Object.hasOwn(onDisk(RUINS_B), 'locked'));
    yes('C5 a stranger is refused at the locked door', !w.activate(RUINS_DOOR, STRANGER).allowed);
    yes('C5 the Dawnguard turn its lock, and a stranger and the Volkihar do not',
      P.mayPass(CELANN, 1001, RUINS_B) && P.mayLock(CELANN, 1001, RUINS_B) &&
      !P.mayPass(STRANGER, 1002, RUINS_B) && !P.mayPass(HARKON, 1003, RUINS_B) && !P.mayLock(HARKON, 1003, RUINS_B));
    // A member unlocks it with the lock key and going in keeps it.
    P.claims()[RUINS_B].touched = w.now() - 2 * 3600000;
    w.say(CELANN, '/doorlook ' + RUINS_DOOR.toString(16));
    w.say(CELANN, '/unlock');
    yes('C6 a Dawnguard member unlocks it with the lock key (' + last(CELANN) + ')', !locked(RUINS_DOOR));
    w.activate(RUINS_DOOR, CELANN);
    yes('C6 a member going in keeps it, as the holder going in keeps a house', w.now() - P.claims()[RUINS_B].touched < 60000);
    w.say(CELANN, '/lock');
    yes('C6 and locks it again behind them', locked(RUINS_DOOR));
    // The Leader role moves to Durak's account.
    w.writePrivate('allowed.json', allowed(1004));
    w.run(31000);
    w.say(DURAK, '/doorlook ' + RUINS_DOOR.toString(16));
    w.say(DURAK, '/unlock');
    w.activate(RUINS_DOOR, DURAK);
    yes('C7 the new Leader unlocks it and opening its door takes the holding over', onDisk(RUINS_B).by === 1004 && onDisk(RUINS_B).faction === 'Dawnguard');
    const before = JSON.stringify(onDisk(RUINS_B));
    const r = w.restart();
    yes('C8 a restart keeps the faction\'s base as it was', r.loaded && JSON.stringify(onDisk(RUINS_B)) === before &&
      w.box().__thornswoodProperty.holderOf(RUINS_B).faction === 'Dawnguard');
    ALL.forEach(w.arrive);
    w.run(30000);
    const P2 = w.box().__thornswoodProperty;
    P2.claims()[RUINS_B].touched = w.now() - 15 * 86400000;
    yes('C9 it lapses like a claim with nobody of the faction going in', !P2.holderOf(RUINS_B));
    w.activate(RUINS_DOOR, HARKON);
    w.say(HARKON, '/claim');
    yes('C9 then the other faction\'s Leader claims it for theirs (' + last(HARKON) + ')',
      onDisk(RUINS_B).faction === 'Volkihar Clan' && onDisk(RUINS_B).by === 1003);
    yes('CZ no handler threw', !w.errors || !w.errors().length);
  }
  w.close && w.close();
}

// ===================================================================== D. the site
{
  const members = read('site/lib/members.js');
  const fn = slice(members, 'function factionsHeld(roles, names) {', '\n  return out;\n}');
  const factionsHeld = fn ? new Function(fn + '\nreturn factionsHeld;')() : null;
  const names = { 1: 'Dawnguard', 2: 'Dawnguard Leader', 3: 'Dawnguard Officer', 4: 'Companions', 5: 'Companions Leader', 6: 'Member', 7: 'Jarl of Whiterun', 8: 'Silver Hand Leader' };
  yes('D1 an account\'s factions are read from its roles by the shape of the Leader roles',
    !!factionsHeld && JSON.stringify(factionsHeld(['Member', 'Dawnguard', 'Jarl of Whiterun'], names)) === '["Dawnguard"]' &&
    JSON.stringify(factionsHeld(['Dawnguard Officer', 'Companions Leader', 'Dawnguard'], names)) === '["Dawnguard","Companions"]' &&
    JSON.stringify(factionsHeld(['Silver Hand Leader'], names)) === '["Silver Hand"]' &&
    JSON.stringify(factionsHeld(['Member'], names)) === '[]');
  yes('D1 standing() reads them in both its branches', (members.match(/out\.factions = factionsHeld\(out\.roles, names\);/g) || []).length === 2);
  const serve = read('site/lib/serve.js');
  yes('D2 /api/allowed sends the profiles of each faction', /factionProfiles: \{\}/.test(serve) &&
    /for \(const f of \(st\.factions \|\| \[\]\)\) \{\s*if \(!out\.factionProfiles\[f\]\) out\.factionProfiles\[f\] = \[\];/.test(serve));
  yes('D2 and drops the dead and the banned from them, and sends none when the door is shut',
    (serve.match(/out\.factionProfiles\[f\] = out\.factionProfiles\[f\]\.filter\(\(n\) => !(dead|barred)\.has\(Number\(n\)\)\);/g) || []).length === 2 &&
    /out\.factionLeaderProfiles = \{\};\s*out\.factionProfiles = \{\};/.test(serve));
}

// ===================================================================== E. the table
{
  const tiers = JSON.parse(read('game/data/dungeon-tiers.json'));
  const short = { 'Thalmor Remnant': 'Thalmor', 'The Companions': 'Companions' };
  const roles = JSON.parse(read('bot/factions.json')).map(n => short[n] || n);
  const withFactions = tiers.places.filter(p => p.factions);
  // A faction row offers its Legend as tier 5. It is that alone, or (since
  // Dustman's Cairn kept the designer's tiers, #9587) lower tiers open to
  // everybody with the Legend a tier 5 copy of its own, the base behind it.
  const legendOnly = p => JSON.stringify(p.tiers) === '[5]';
  const legendCopy = p => p.tiers[p.tiers.length - 1] === 5 && p.tiers.every(t => t >= 1 && t <= 5) && !!(p.copies && p.copies['5']);
  yes('E1 the faction rows offer the Legend as tier 5, alone or as a copy beside open tiers, and name factions by their member roles',
    withFactions.length >= 1 && withFactions.every(p => (legendOnly(p) || legendCopy(p)) && p.factions.length >= 2 && p.factions.every(f => roles.indexOf(f) >= 0)));
  yes('E1 Dustman\'s Cairn keeps tiers 1 to 3 open with its Legend a tier 5 copy',
    withFactions.some(p => p.name === "Dustman's Cairn" && JSON.stringify(p.tiers) === '[1,2,3,5]' && legendCopy(p)));
  yes('E1 the short names match the bot\'s', /FACTION_SHORT = \{'Thalmor Remnant': 'Thalmor', 'The Companions': 'Companions'\}/.test(read('bot/bot_tickets.py')));
  if (RUMOURS) {
    const places = [
      { name: 'Volkihar Ruins', hold: 'Haafingar', tiers: [5], cells: ['285a:Dawnguard.esm'] },
      { name: 'Korvanjund', hold: 'the Pale', tiers: [5], cells: ['152a1:Skyrim.esm'] }
    ];
    const g = { __thornswoodDungeonLoot: { TIER_PLACES: places },
      __thornswoodLegends: { standing: n => ({ state: n === 'Korvanjund' ? 'waiting' : 'open' }) } };
    const traders = { byRef: { 'aa:Skyrim.esm': { hold: 'the Pale' } } };
    const R = new Function('globalThis', 'mp', 'idOf', 'table', 'BUILDING_BY_DOOR', 'console', RUMOURS + '\nreturn globalThis.__thornswoodDungeonRumours;')(
      g, { get() { return undefined; } }, () => 0, n => (n === 'MERCHANT_TRADERS' ? traders : { sites: {} }), {}, { log() { } });
    const told = R.rumour('aa:Skyrim.esm', 0);
    yes('E2 the rumours tell nobody of a Legend that waits sealed (' + told + ')', /Volkihar Ruins/.test(told) && !/Korvanjund/.test(told));
  }
}

// ===================================================================== F. the words
{
  const EM = String.fromCharCode(0x2014);
  const BANNED = new RegExp('pla' + 'yer', 'i');
  const blocks = [LEGENDS, ENTRY, slice(gm, '// ==== thornswood property ====', '// ==== end thornswood property ====')];
  const words = [];
  blocks.forEach(b => (b || '').split('\n').filter(l => /8110/.test(l) || /faction/i.test(l)).forEach(l => words.push(l)));
  yes('F: no em dash and never the banned word in the new lines', words.length > 0 && words.every(l => l.indexOf(EM) < 0 && !BANNED.test(l)));
}

done();
