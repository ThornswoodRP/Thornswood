'use strict';
/*
  test-9570-dungeon-rest.js

  #9570. Patrick, 20 Dec 2026: a dungeon is active for a while, then rests
  as a plain cave: no enemies, empty chests and no door panel. The clock to
  resting stands still while people are inside; it rests once cleared, or a
  few minutes after the last one leaves with things left behind; its enemies
  and loot come back when it turns active again.

  The WHOLE of game/gamemode.js over the stand-in server
  (tests/stand-in-server.js), with the placed cast of the real catalogue. The
  room is a tier 4 room of Dragonborn.esm with twenty draugr the catalogue
  keeps; its door is one of the real door table's.

    A  The block loads with the staff settings (60, 30 and 5 minutes) and
       finds the room's place within a tick; it starts active, with no more
       than its 60 minutes on the clock, and its door asks.
    B  Bob inside for three hours: it stays active and its clock stands still.
       A chest there pays him, and the ledger says the room.
    C  Bob leaves: it rests once its clock runs out or 5 minutes pass,
       whichever is first, and not before. Every
       enemy the catalogue keeps there is off, each marked with how it was.
    D  Resting: the door opens as any door (no panel), a chest pays nothing.
    E  Resting with Bob inside past its 30 minutes, it waits; once he is out
       it is active again: every enemy as it was before, a dead one alive
       where the catalogue puts it, the marks gone, the chest's record gone
       so it pays again, and the door asks. He leaves again: with a full
       clock it rests 5 minutes later, and is active 30 minutes on.
    F  Cleared: every enemy dead and the end chest paid, it rests at once.
       Bob, inside when it was cleared, keeps the other chests and the dead
       until he leaves; to Una, who comes after, it is a resting dungeon.
    G  A restart: it is still resting, and wakes on its clock.
    H  Nobody goes: every place found rests when its own clock runs out, not
       all at once, and is active again 30 minutes on.
    Y  Yngol Barrow's quest goes back as it opens again, and Yngol's fall
       opens the way out once each time (#10116).
    S  Staff, Content, Dungeons: an admin sees every place found with its
       name, tiers, state and who is inside, starts one's cooldown and opens
       it, and is told when it stands so already; a person who is not staff
       changes nothing. Teleport puts staff outside, in front of its door.
       A custom dungeon's row is test-10484-staff-dungeons.js's.
    Z  Nothing threw.

  How many are active at once is #10367's, and test-10367-active-dungeons.js
  checks it. Here the number is set above how many there are, so each place
  is on its own clock alone.

  Read only, apart from its temp folders, which it removes.

      node game\tests\test-9570-dungeon-rest.js
*/
const fs = require('fs');
const os = require('os');
const path = require('path');
const standIn = require('../../tests/stand-in-server.js');
const backRooms = require('../../tests/dungeon-back-rooms.js');
const t = standIn.checks();
const yes = t.yes;

const own = fs.mkdtempSync(path.join(os.tmpdir(), 'dungeon-rest-gm-'));
process.on('exit', function () { fs.rmSync(own, { recursive: true, force: true }); });
const NUMBER = /"activeAtOnce": \d+/g;
const GM = path.resolve(process.env.GM || path.join(__dirname, '..', 'gamemode.js'));
const whole = fs.readFileSync(GM, 'utf8');
fs.cpSync(path.join(path.dirname(GM), 'gamemode-tables'), path.join(own, 'gamemode-tables'), { recursive: true });
yes('0 the number active at once is one setting in the gamemode', (whole.match(NUMBER) || []).length === 1);
fs.writeFileSync(path.join(own, 'gamemode.js'), whole.replace(NUMBER, '"activeAtOnce": 1000'));

const w = standIn.world({ name: 'dungeon-rest', gm: path.join(own, 'gamemode.js'), settings: { thornswoodAdmins: [1101] } });
const MIN = 60 * 1000;

function cont(desc, edid) {
  w.record(desc, 'CONT', { editorId: edid, fields: [{ type: 'EDID', data: Array.from(Buffer.from(edid + '\0', 'latin1')) }] });
  return desc;
}
const CHEST = cont('20671:Skyrim.esm', 'TreasDraugrChest');
const BOSS = cont('3ac15:Skyrim.esm', 'TreasDraugrBossChest');

const ROOM = '142ef:Dragonborn.esm';      // Vahlok's Tomb, tiers 1 and 2
const DOOR = '173b0:Dragonborn.esm';      // a door into it from outside, by the door table
const OUTSIDE = '3c:Skyrim.esm';
const C1 = w.ref(w.idOf('3a100:Skyrim.esm'), { base: CHEST, cell: ROOM, pos: [0, 0, 0] });
const END = w.ref(w.idOf('3a101:Skyrim.esm'), { base: BOSS, cell: ROOM, pos: [0, 60, 0] });
const DOOR_REF = w.ref(w.idOf(DOOR), { base: '31897:Skyrim.esm', cell: OUTSIDE, pos: [5000, 5000, 0] });
backRooms.stand(w);

// The two pedestals whose gates a claw opens (dragon-claws.ts): their rooms are put back here too.
for (const [desc, cell] of [['18328:Skyrim.esm', '1529d:Skyrim.esm'], ['93cde:Skyrim.esm', '22f52:Skyrim.esm']]) {
  w.record(desc, 'REFR', { fields: [{ type: 'NAME', data: [0x2b, 0x5d, 0x07, 0x00] }] });
  w.ref(w.idOf(desc), { base: '75d2b:Skyrim.esm', cell: cell, pos: [0, 0, 0] });
}
// The door's pair inside, and the spot the game puts whoever walks out of it: in front of the outside door.
const DOOR_IN = '171ec:Dragonborn.esm', FRONT = [5000, 5120, 16];
function pair(desc, to, floats) {
  const b = Buffer.alloc(32);
  floats.forEach(function (x, i) { b.writeFloatLE(x, 4 + i * 4); });
  w.record(desc, 'REFR', { fields: [{ type: 'XTEL', data: { bytes: Array.from(b), refs: { 0: to } } }] });
}
pair(DOOR, DOOR_IN, [0, 0, 0, 0, 0, 0]);
pair(DOOR_IN, DOOR, FRONT.concat(0, 0, Math.PI));

const BOB = w.person(0xff001600, { profileId: 1100, name: 'Bob', cell: OUTSIDE, pos: [5040, 5000, 0], inventory: { entries: [] } });
w.row(BOB).thornswoodNeeds = { food: 90, drink: 90, rest: 90, temp: 50, at: w.now() };

yes('A0 the whole gamemode loads over the stand-in', w.boot());
if (!w.loaded()) { t.done(w); }
w.arrive(BOB);
w.run(30000);

const R = () => w.box().__thornswoodDungeonRest;
const E = () => w.box().__thornswoodDungeonEntry;
const GOLD = w.idOf('f:Skyrim.esm');
function packSize(a) { return (w.row(a).inventory.entries || []).reduce(function (n, e) { return n + e.count; }, 0); }
function ledger() { return w.readPrivate('dungeon-rewards-ledger.json') || { entries: {} }; }
// #8989: a press shows the chest's list, and Take all moves it to the pack.
function open(ref, a) {
  if (w.row(ref).isOpen) { w.activate(ref, a); }
  const before = { gold: w.count(a, GOLD), size: packSize(a) };
  w.activate(ref, a);
  w.box().__thornswoodDungeonLoot.take(a, 'all', '');
  w.activate(ref, a);
  return { gold: w.count(a, GOLD) - before.gold, got: packSize(a) - before.size };
}
function inside() { w.moveTo(BOB, ROOM, [40, 0, 0]); }
function out() { w.moveTo(BOB, OUTSIDE, [5040, 5000, 0]); }
const state = () => R().state(ROOM);
const enemies = require('../gamemode-tables/NPC_POPULATION_DATA.json').keep
  .filter(function (r) { return r[6] === 'enemy' && r[2].toLowerCase() === ROOM.toLowerCase(); })
  .map(function (r) { return { id: w.idOf(r[0]), pos: r[3] }; });
const MARK = 'private.thornswoodDungeonRested';

// ----------------------------------------------------------------- A --
const S = R() && R().SETTINGS;
yes('A1 the rest block loaded with the staff settings: 60, 30 and 5 minutes',
    !!S && S.activeMs === 60 * MIN && S.restMs === 30 * MIN && S.leftMs === 5 * MIN);
yes('A2 the room is a place of its own here, named by its room', !!R().placeFor(ROOM) && R().placeFor(ROOM).key === ROOM.toLowerCase());
Object.keys(backRooms.ROOMS).forEach(function (name) {
  const front = R().placeFor(backRooms.ROOMS[name][0]);
  yes('A2 ' + name + ' and its back room open and rest as one', !!front && front === R().placeFor(backRooms.ROOMS[name][1]));
});
yes('A3 it starts active, with no more than its 60 minutes on the clock (' + JSON.stringify(state()) + ')',
    state().active === true && state().left > 0 && state().left <= 60 * MIN);
yes('A4 the catalogue keeps enemies there (' + enemies.length + ')', enemies.length >= 10);

yes('A5 active, its door asks', E().pressed(BOB, DOOR_REF, DOOR) === 'asked');
w.run(30000);

// ----------------------------------------------------------------- B --
inside();
w.run(30000);
const leftIn = state().left;
w.run(3 * 60 * MIN);
yes('B1 three hours with Bob inside: still active, its clock where it was (' + leftIn + ', ' + state().left + ')',
    state().active === true && state().left === leftIn && state().visited === true);
w.dice(0.5);
w.moveTo(BOB, ROOM, [10, 0, 0]);
const b2 = open(C1, BOB);
yes('B2 a chest there pays him (' + b2.gold + ' gold)', b2.gold > 0);
const paid = ledger().entries['3a100:Skyrim.esm'];
yes('B3 the ledger says the chest\'s room', !!paid && paid.cell === ROOM.toLowerCase());
w.die(enemies[0].id, BOB, null);
yes('B4 one draugr killed: it is dead', w.row(enemies[0].id).isDead === true);

// ----------------------------------------------------------------- C --
// Whichever comes first: what is left on its clock, or 5 minutes.
const firstRest = Math.min(leftIn, 5 * MIN);
out();
w.run(firstRest - 20000);
yes('C1 just short of ' + Math.round(firstRest / 1000) + ' seconds after he left (its clock or 5 minutes, whichever is first): still active',
    state().active === true);
w.run(40000);
yes('C2 past it: it rests (' + JSON.stringify(state()) + ')', state().active === false);
yes('C3 every enemy kept there is off, and marked with how it was',
    enemies.every(function (e) { return w.row(e.id).isDisabled === true && w.row(e.id)[MARK] && w.row(e.id)[MARK].off === false; }));

const SAID = /^.*\[dungeon rest\] \S+ (?:rests:|is active)/;
yes('C4 the log says so once, with why', w.logged(SAID).length === 1 && w.logged(SAID)[0].indexOf(ROOM.toLowerCase() + ' rests:') >= 0);

// ----------------------------------------------------------------- D --
yes('D1 resting, its door opens as any door: no panel', E().pressed(BOB, DOOR_REF, DOOR) === '');
w.moveTo(BOB, ROOM, [10, 0, 0]);
const d2 = open(END, BOB);
yes('D2 resting, a chest pays nothing', d2.gold === 0 && d2.got === 0 && !ledger().entries['3a101:Skyrim.esm']);

// ----------------------------------------------------------------- E --
const putBack = () => w.did.filter((d) => d[2] === 'putRoomsBack' && d[4].indexOf(ROOM.toLowerCase()) >= 0).length;
yes('E0 its puzzles are not touched while it is active or rests', putBack() === 0);
w.run(40 * MIN);
yes('E1 past its 30 minutes with Bob inside, it waits', state().active === false);
out();
w.run(30000);
yes('E2 Bob out: it is active again with a full clock', state().active === true && state().left >= 59 * MIN);
yes('E2b its puzzles are put back, once, with nobody inside', putBack() === 1);
yes('E3 every enemy is on again and unmarked', enemies.every(function (e) { return w.row(e.id).isDisabled === false && !w.row(e.id)[MARK]; }));
const back = w.row(enemies[0].id);
yes('E4 the dead draugr stands again where the catalogue puts it',
    back.isDead === false && back.worldOrCellDesc === ROOM && back.pos.every(function (v, i) { return Math.abs(v - enemies[0].pos[i]) < 0.01; }));
yes('E5 the chest\'s record is gone', !ledger().entries['3a100:Skyrim.esm']);
yes('E6 the door asks again', E().pressed(BOB, DOOR_REF, DOOR) === 'asked');
w.moveTo(BOB, ROOM, [10, 0, 0]);
yes('E7 and the chest pays again', open(C1, BOB).gold > 0);
w.run(30000);
out();
w.run(4 * MIN);
yes('E8 with a full clock, four minutes after he left: still active', state().active === true);
w.run(90 * 1000);
yes('E9 past five it rests: things were left behind', state().active === false);
w.run(31 * MIN);
yes('E10 and is active again 30 minutes on', state().active === true);
w.moveTo(BOB, ROOM, [10, 0, 0]);
w.run(30000);

// ----------------------------------------------------------------- F --
// What a mage inside cast there is work once the last of them falls (#10541).
const CHAR = w.box().__thornswoodCharacter, RULES = w.box().__thornswoodProgression;
CHAR.writeState(BOB, RULES.pickProfession(RULES.fresh(), 'mage', ['destruction', 'illusion']).state);
const castFlames = function () { w.box().mp.onSpellCast(BOB, w.idOf('12fcd:Skyrim.esm'), 1); };
const workIn = function (school) { return Number((CHAR.stateOf(BOB).work || {})[school]) || 0; };
castFlames();
const standing = enemies.filter(function (e) { return !w.row(e.id).isDead; });
standing.slice(1).forEach(function (e) { w.die(e.id, BOB, null); });
yes('F0a casting there, with one draugr still standing, is not work yet', workIn('destruction') === 0);
w.die(standing[0].id, BOB, null);
yes('F0b the last one down: 3 work in the school cast in, and none in the other', workIn('destruction') === 3 && workIn('illusion') === 0);
castFlames();
w.row(standing[0].id).isDead = false;
w.die(standing[0].id, BOB, null);
yes('F0c one raised and beaten again there counts for nothing more', workIn('destruction') === 3);
yes('F1 every draugr dead and the end chest not opened: still active', state().active === true);
const f2 = open(END, BOB);
yes('F2 the end chest pays', f2.gold > 0);
yes('F3 and the place rests at once, Bob still inside', state().active === false);
const UNA = w.person(0xff001602, { profileId: 1102, name: 'Una', cell: ROOM, pos: [10, 0, 0], inventory: { entries: [] } });
w.row(UNA).thornswoodNeeds = { food: 90, drink: 90, rest: 90, temp: 50, at: w.now() };
w.arrive(UNA);
const f4 = open(C1, UNA);
yes('F4 the other chest pays Una nothing, and Bob all of it', f4.gold === 0 && f4.got === 0 && open(C1, BOB).gold > 0);
yes('F5 every draugr lies where it fell', enemies.every(function (e) { return w.row(e.id).isDisabled !== true && w.row(e.id).isDead; }));
w.moveTo(BOB, ROOM, w.row(enemies[1].id).pos); w.moveTo(UNA, ROOM, w.row(enemies[1].id).pos);
yes('F6 Bob may search one, Una may not', w.box().__thornswoodDungeonLoot.onBody(UNA, enemies[1].id) === null &&
    w.box().__thornswoodDungeonLoot.onBody(BOB, enemies[1].id) === '');
yes('F7 none of them stands up while he is there', R().holdsDown(enemies[1].id) === true);
w.run(30000);
const f8 = w.row(enemies[2].id).isDisabled !== true;
out();
w.run(30000);
yes('F8 Bob out, Una still in: the dead are gone', f8 && enemies.every(function (e) { return w.row(e.id).isDisabled === true; }));
w.moveTo(UNA, OUTSIDE, [9000, 9000, 0]);

// ----------------------------------------------------------------- G --
const until = state().until;
const r = w.restart();
yes('G1 the server restarts', r.loaded);
w.arrive(BOB);
out();
w.run(30000);
yes('G2 it is still resting, on the same clock', state().active === false && state().until === until);
w.run(31 * MIN);
yes('G3 and is active again when its rest is over', state().active === true);

// ----------------------------------------------------------------- H --
const found = Object.keys(w.readPrivate('dungeon-rest.json').places);
yes('H1 the places with a tier are found a few a tick (' + found.length + ' so far)', found.length >= 20);
const restedAt = {};
for (let m = 0; m < 70; m++) {
  w.run(MIN);
  const places = w.readPrivate('dungeon-rest.json').places;
  Object.keys(places).forEach(function (k) { if (!places[k].active && !restedAt[k]) restedAt[k] = m + 1; });
}
const minutes = Object.keys(restedAt).map(function (k) { return restedAt[k]; });
yes('H2 within its 60 minutes each place nobody visits rests on its own clock (' + minutes.length + ' rested)',
    minutes.length >= found.length - 2);
yes('H2b and the log names none of them: nobody was there (#10742)',
    minutes.length > 0 && !w.logged(SAID).some(function (l) { return l.indexOf(ROOM.toLowerCase()) < 0; }));
yes('H3 not all at once (' + new Set(minutes).size + ' different minutes)', new Set(minutes).size >= 10);
w.run(35 * MIN);
const after = w.readPrivate('dungeon-rest.json').places;
const firstRested = Object.keys(restedAt).filter(function (k) { return restedAt[k] <= 30; });
yes('H4 and each is active again once its 30 minutes are over (' + firstRested.length + ' checked)',
    firstRested.length > 0 && firstRested.every(function (k) { return after[k].active === true || after[k].until > w.now(); }));

// ----------------------------------------------------------------- Y --
// #10116: Yngol Barrow's way out opens once, and the barrow's quest says that
// it did (stage 50), so the quest goes back with the barrow's levers.
const YNGOL = '434a3:skyrim.esm', BARROW = '151f5:skyrim.esm';
const back10116 = w.did.filter((d) => d[2] === 'questPutBack' || d[2] === 'putRoomsBack');
const withBarrow = back10116.findIndex((d) => d[2] === 'putRoomsBack' && d[4].indexOf(BARROW) >= 0);
yes('Y1 as Yngol Barrow opens again, its quest goes back with its rooms',
    withBarrow >= 0 && back10116[withBarrow + 1][2] === 'questPutBack' && back10116[withBarrow + 1][4] === YNGOL);
const quests = require('../data/dungeon-quests.json').quests;
yes('Y2 a room with no quest of its own puts none back', R().questsOf([ROOM.toLowerCase()]).length === 0);
const many = quests.filter((q) => /^dun(Gauldurson|RebelsCairn|SkillBooks|Master)QST$/.test(q.name));
yes('Y3 a quest many places share goes back with none of them', many.length === 4 &&
    many.every((q) => q.rooms.every((c) => { const at = R().placeFor(c); return !at || R().questsOf(Object.keys(at.rooms)).indexOf(q.quest) < 0; })));
const named = quests.every((q) => /^[0-9a-f]+:[a-z]+\.esm$/.test(q.quest) && q.rooms.length > 0 && q.rooms.every((c) => /^[0-9a-f]+:[a-z]+\.esm$/.test(c)));
yes('Y4 the table names every quest and room as the engine takes them (' + quests.length + ')', named && quests.length >= 50);

// Yngol's fall pulls the lever behind the wall, as the helmet did, once until the quest goes back.
const FALLS = w.idOf('b797e:Skyrim.esm'), LEVER = w.idOf('4350d:Skyrim.esm');
if (!w.row(LEVER)) { w.ref(LEVER, { base: '6fd68:Skyrim.esm', cell: '151f5:Skyrim.esm', pos: [7603, -2873, -438] }); }
const pulls = () => w.did.filter((d) => d[2] === 'pressedByScript' && d[1] === LEVER);
const fell = () => { w.row(FALLS).isDead = false; w.die(FALLS, BOB, null); return pulls().length; };
yes('Y5 Yngol falls, and the way out opens', w.row(FALLS).worldOrCellDesc.toLowerCase() === BARROW && pulls().length === 0 && fell() === 1 && pulls()[0][4] === LEVER);
yes('Y6 falling again before the barrow opens again does not shut it', fell() === 1);
w.box().mp.putRoomsBack([BARROW], R().questsOf([BARROW]));
yes('Y7 and once the barrow has opened again, it opens for the next group', fell() === 2);

// ----------------------------------------------------------------- S --
const ADA = w.person(0xff001601, { profileId: 1101, name: 'Ada', cell: OUTSIDE, pos: [5040, 5200, 0], inventory: { entries: [] } });
w.arrive(ADA);
w.run(1000);
const page = function () { return (w.row(ADA).thornswoodStaffWorld || {}).dungeons; };
// The answer to a line, with its words: read as it is sent, since the page is sent again without them when something on it changes.
let answer = {};
const told = function () { return answer; };
const sends = w.box().mp, send = sends.set;
sends.set = function (id, key, value) { if (key === 'thornswoodStaffWorld' && id === ADA && value && value.said) { answer = value; } return send.apply(sends, arguments); };
function ask(who, line) {
  answer = {};
  w.say(who, line);
  w.run(300);
}
const wire = function (v) { return encodeURIComponent(JSON.stringify(v)); };
const key = R().placeFor(ROOM).key;
const all = R().staffRows().rows, mine = function () { return R().staffRows().rows.find(function (x) { return x.key === key; }); };
if (!state().active) { R().staffTurn(key, true); }
w.moveTo(BOB, ROOM, [40, 0, 0]);
ask(ADA, '/staffworld dungeons view');
yes('S1 the page has twenty of the places found, and how many there are (' + (page() && page().places) + ')',
    !!page() && page().rows.length === 20 && page().places === all.length && page().total === all.length && page().restMinutes === 30);
const nameless = all.filter(function (x) { return !x.name; });
yes('S2 every place has a tier and a name (' + all.length + ' places, without a name: ' + (nameless.map(function (x) { return x.key; }).join(', ') || 'none') + ')',
    all.length > 100 && all.every(function (x) { return x.tiers.length > 0; }) && nameless.length === 0);
yes('S3 this one is open with one person inside', !!mine() && mine().active === true && mine().inside === 1 && mine().tiers.join() === '1,2');
ask(ADA, '/staffworld dungeons query ' + wire(['', 20]));
yes('S4 the next page starts at 21', page().offset === 20);
w.box().__thornswoodDungeonEntry.refused = function () { return [{ at: w.now(), pid: 1102, who: 'Bob', place: 'Kilkreath Ruins', tier: 4, why: 'Too few.', times: 1 }]; };
ask(ADA, '/staffworld dungeons query ' + wire(['bob', 0]));
yes('S4b who was turned away at a door is on it, found by name', page().refused.length === 1 && page().refused[0].why === 'Too few.');
ask(ADA, '/staffworld dungeons query ' + wire(['bleak', 0]));
yes('S4c and by the place', page().refused.length === 0);
ask(ADA, '/staffworld dungeons cooldown ' + wire(key));
yes('S5 an admin starts its cooldown: it rests and its draugr are off (' + told().said + ')', told().ok && state().active === false &&
    enemies.every(function (e) { return w.row(e.id).isDisabled === true; }) && state().until > w.now());
ask(ADA, '/staffworld dungeons cooldown ' + wire(key));
yes('S6 once more is refused in words', !told().ok && /cooldown already/.test(told().said));
ask(BOB, '/staffworld dungeons open ' + wire(key));
yes('S7 a person who is not staff opens nothing', state().active === false);
ask(ADA, '/staffworld dungeons open ' + wire(key));
yes('S8 an admin opens it: its draugr are back (' + told().said + ')', told().ok && state().active === true &&
    enemies.every(function (e) { return w.row(e.id).isDisabled === false && !w.row(e.id).isDead; }));
const backBefore = putBack();
w.run(30000);
yes('S8b opened with Bob inside, its puzzles stay as they are', putBack() === backBefore);
out();
w.run(30000);
yes('S8c and are put back once he is out', putBack() === backBefore + 1);
ask(ADA, '/staffworld dungeons open ' + wire('nowhere'));
yes('S9 a place that is not on the list is refused', !told().ok && /not on the list/.test(told().said));
w.run(5000);
ask(ADA, '/staffworld dungeons query ' + wire([mine().name, 0]));
yes('S10 the page says there is a door to go to', page().rows.length > 0 && page().rows[0].key === key && page().rows[0].go === true);
const was = Object.assign({}, w.row(BOB));
ask(BOB, '/staffworld dungeons goto ' + wire(key));
yes('S11 a person who is not staff goes nowhere', w.row(BOB).worldOrCellDesc === was.worldOrCellDesc && String(w.row(BOB).pos) === String(was.pos));
ask(ADA, '/staffworld dungeons goto ' + wire(key));
yes('S12 staff stand outside, in front of its door and facing away from it (' + told().said + ', ' + w.row(ADA).worldOrCellDesc + ' ' + w.row(ADA).pos + ')', told().ok &&
    w.row(ADA).worldOrCellDesc === OUTSIDE && FRONT.every(function (v, i) { return Math.abs(w.row(ADA).pos[i] - v) < 0.01; }));
w.run(5000);
ask(ADA, '/staffworld dungeons goto ' + wire('nowhere'));
yes('S13 nobody is sent to a place that is not on the list', !told().ok && /no door/.test(told().said));

// ----------------------------------------------------------------- Z --
yes('Z no handler threw (' + w.faults.slice(0, 3).join(' | ') + ')', w.faults.length === 0);
yes('Z no timer threw (' + w.threw.slice(0, 2).join(' | ') + ')', w.threw.length === 0);
const restFaults = w.logged(/\[dungeon rest\] (could not|tick threw)/);
yes('Z the rest block logged no fault (' + restFaults.slice(0, 2).join(' | ') + ')', restFaults.length === 0);
t.done(w);
