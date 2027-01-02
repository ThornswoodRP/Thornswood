'use strict';
/*
  test-dungeon-omens.js

  Patrick, 27 Dec 2026, on the page (q-dun-weekly-omen, "A+B"): each Sunday
  one active dungeon in each hold gets a change for a week, its end chest pays
  a little more and the traders talk about it; and staff can put a change on
  any dungeon.

  The WHOLE of game/gamemode.js over the stand-in server
  (tests/stand-in-server.js), with the placed cast of the real catalogue and
  the real tier table.

    A  Every hold draws one place, once a week, one that is active, no
       Legend, and with nothing made for stealth or for one person; what it
       gets fits it.
    B  Twice as many: each ordinary enemy of each tier has a second one like
       it, at its tier and its place, with 60% health like the first; they go
       as the place rests and come back as it opens.
    C  A tier is not cleared while a second one stands, and its body holds
       something, lies as long as the first one's and is not in the file.
    D  Two bosses: the end chest waits for both, and then pays more.
    E  No light: everybody's game is told the rooms, and the game's own part
       puts out the lights and fires of that room alone, and lights them again.
    F  Staff: what does not fit, a place with somebody inside and a stranger
       are refused.
    G  The door, the traders and the board say it.
    K  A clear toward a claim counts the second ones, and a claimed place has
       no omen.
    H  A restart keeps the omens and makes the second ones again.
    W  Each Sunday each hold draws anew, once; what staff put up stays.
    Z  Nothing threw.

  Read only, apart from its temp folders, which it removes.

      node game\tests\test-dungeon-omens.js
*/
const standIn = require('../../tests/stand-in-server.js');
const table = require('../data/dungeon-tiers.json');
const t = standIn.checks();
const yes = t.yes;
const MIN = 60 * 1000, DAY = 24 * 60 * MIN;
const OUTSIDE = '3c:Skyrim.esm';
const lower = function (s) { return String(s).toLowerCase(); };
const place = function (name) { return table.places.find(function (p) { return p.name === name; }); };
const keep = require('../gamemode-tables/NPC_POPULATION_DATA.json').keep;

const w = standIn.world({ name: 'dungeon-omens', omens: true, settings: { thornswoodAdmins: [1101] } });
const BOB = w.person(0xff001600, { profileId: 1100, name: 'Bob', cell: OUTSIDE, pos: [5040, 5000, 0], inventory: { entries: [] } });
const ADA = w.person(0xff001601, { profileId: 1101, name: 'Ada', cell: OUTSIDE, pos: [5040, 5200, 0], inventory: { entries: [] } });
yes('0 the whole gamemode loads over the stand-in', w.boot());
if (!w.loaded()) { t.done(w); }
w.arrive(BOB); w.arrive(ADA);

const O = function () { return w.box().__thornswoodDungeonOmens; };
const R = function () { return w.box().__thornswoodDungeonRest; };
const L = function () { return w.box().__thornswoodDungeonLoot; };
const rows = function () { return R().staffRows().rows; };
const over = function () { return rows().filter(function (r) { return r.omen; }); };
const keyOf = function (cell) { return R().placeFor(cell).key; };
const rowOf = function (cell) { const k = keyOf(cell); return rows().find(function (r) { return r.key === k; }); };
const throwsWith = function (fn) { try { fn(); return ''; } catch (e) { return String(e.message); } };
/* What fights in a room, as the catalogue keeps it. */
const inRoom = function (cell) { return keep.filter(function (r) { return (r[6] === 'enemy' || r[6] === 'animal') && lower(r[2]) === lower(cell); }); };
const extras = function () { return w.box().__thornswoodOmenExtras.made; };
const extraIn = function (cell) { return Object.keys(extras()).map(Number).filter(function (id) { return extras()[id].room === lower(cell); }); };
function call(who, what) { w.say(who, '/staffworld dungeons omen ' + encodeURIComponent(JSON.stringify(what))); }
function takeOff() { over().forEach(function (r) { O().staffSet(r.key, '', r.name); }); }
function open(cell) { if (!rowOf(cell).active) { R().staffTurn(keyOf(cell), true); } }

// ----------------------------------------------------------------- A --
for (let m = 0; m < 60 && R().staffRows().finding; m++) { w.run(MIN); }
w.run(5 * MIN);
const first = over(), holds = {};
rows().forEach(function (r) { holds[r.hold] = 0; });
first.forEach(function (r) { holds[r.hold]++; });
yes('A1 every hold has one omen (' + first.map(function (r) { return r.name + ': ' + r.omen.what; }).join('; ') + ')',
    first.length === 10 && Object.keys(holds).every(function (h) { return holds[h] === 1; }));
yes('A2 each fits its place, none is a Legend only, and none is made for stealth or for one person', first.every(function (r) {
  const p = table.places.find(function (q) { return q.name === r.name; });
  return r.omens.indexOf(r.omen.what) >= 0 && r.tiers.some(function (n) { return n < 5; }) && !(p && (p.quiet || p.solo));
}));
w.run(MIN);
yes('A3 a minute later they are the same', JSON.stringify(over().map(function (r) { return [r.key, r.omen]; })) === JSON.stringify(first.map(function (r) { return [r.key, r.omen]; })));
takeOff();
w.run(2 * MIN);
yes('A4 staff take them off, and no hold draws twice a week', over().length === 0 && Object.keys(extras()).length === 0);

// ----------------------------------------------------------------- B --
const HAEMAR = place("Haemar's Shame");
const room = HAEMAR.cells.find(function (c) { return inRoom(c).some(function (r) { return !(r[11] & 4); }); });
open(room);
O().staffSet(keyOf(room), 'swarm', "Haemar's Shame");
w.run(MIN);
const ordinary = inRoom(room).filter(function (r) { return !((r[11] || 0) & 7); });
const seconds = extraIn(room);
yes('B1 each of the ' + ordinary.length + ' ordinary ones there has a second', ordinary.length > 0 && seconds.length === ordinary.length);
yes('B2 at its place, its tier and its record', seconds.every(function (id) {
  const of = keep.find(function (r) { return r[0] === extras()[id].of; }), it = w.row(id);
  return w.idOf(it.baseDesc) === w.idOf(of[1]) && lower(it.worldOrCellDesc) === lower(of[2]) && it.difficultyTier === L().tierOf(room);
}));
yes('B3 all of them, the first ones too, have 60% health, and the boss his own', seconds.concat(ordinary.map(function (r) { return w.idOf(r[0]); })).every(function (id) {
  return w.row(id).npcCombatStats && w.row(id).npcCombatStats.healthMultiplier === 0.6;
}) && keep.filter(function (r) { return HAEMAR.cells.map(lower).includes(lower(r[2])) && r[11] & 4; }).every(function (r) { return !w.row(w.idOf(r[0])).npcCombatStats; }));
yes('B4 so do its other tiers', extraIn(Object.values(HAEMAR.copies['2'].cells)[HAEMAR.cells.indexOf(room)]).length > 0);
R().staffTurn(keyOf(room), false);
w.run(5000);
yes('B5 as it rests they are gone', Object.keys(extras()).length === 0 && seconds.every(function (id) { return !w.row(id); }));
R().staffTurn(keyOf(room), true);
w.run(MIN);
yes('B6 and as it opens they are there again', extraIn(room).length === ordinary.length);

// ----------------------------------------------------------------- C --
const part = {};
HAEMAR.cells.forEach(function (c) { part[lower(c)] = true; });
w.moveTo(BOB, room, [40, 0, 0]);
w.run(MIN);
const mine = [].concat.apply([], HAEMAR.cells.map(inRoom)).map(function (r) { return w.idOf(r[0]); });
mine.forEach(function (id) { if (!w.row(id).isDead && !w.row(id).isDisabled) { w.die(id, BOB, null); } });
yes('C1 the first ones are down and the second ones stand', O().standing(part) === true);
w.moveTo(BOB, OUTSIDE, [5040, 5000, 0]);
w.run(MIN);
yes('C2 so Bob walking out does not clear it', rowOf(room).active === true);
w.moveTo(BOB, room, [40, 0, 0]);
w.run(MIN);
const left = [].concat.apply([], HAEMAR.cells.map(extraIn));
const body = left[0], minutes = extras()[body].minutes;
left.forEach(function (id) { w.die(id, BOB, null); });
yes('C3 a second one\'s body lies as long as the first one\'s (' + minutes + ' minutes)', w.row(body).spawnDelay === minutes * 60);
w.moveTo(BOB, w.row(body).worldOrCellDesc, w.row(body).pos);
yes('C4 and holds something', L().onBody(BOB, body) === '');
yes('C4 Gonar\'s Greed empties it for whoever killed it', /^Greed draws/.test(L().greed(BOB)) && L().onBody(BOB, body) === null);
yes('C5 none stands now', O().standing(part) === false);
w.moveTo(BOB, OUTSIDE, [5040, 5000, 0]);
w.run(MIN);
yes('C6 and once he walks out it is cleared', rowOf(room).active === false && Object.keys(extras()).length === 0);
O().staffSet(keyOf(room), '', "Haemar's Shame");
yes('C7 the omen gone, the first ones have their own health', ordinary.every(function (r) { return !w.row(w.idOf(r[0])).npcCombatStats; }));

// ----------------------------------------------------------------- D --
const CHILL = place('Harmugstahl'), hall = CHILL.copies['2'].cells[CHILL.cells[0]];
const boss = keep.find(function (r) { return (r[11] & 4) && Object.values(CHILL.copies['2'].cells).map(lower).includes(lower(r[2])); });
open(hall);
O().staffSet(keyOf(hall), 'bosses', 'Harmugstahl');
w.run(MIN);
const second = Object.keys(extras()).map(Number).filter(function (id) { return extras()[id].of === boss[0]; });
yes('D1 the boss of tier 2 has a second one, whole', second.length === 1 && O().bossOf(second[0]) && !O().bossOf(w.idOf(boss[0])) && !w.row(second[0]).npcCombatStats);
w.die(w.idOf(boss[0]), BOB, null);
yes('D2 the first down, the second still guards its room', O().bossStanding(boss[2]) === true);
w.die(second[0], BOB, null);
yes('D3 both down, nobody does', O().bossStanding(boss[2]) === false);
O().staffSet(keyOf(hall), '', 'Harmugstahl');

// ----------------------------------------------------------------- E --
O().staffSet(keyOf(hall), 'dark', 'Harmugstahl');
w.run(2000);
const sent = w.row(BOB).thornswoodDungeonDark;
yes('E1 everybody\'s game is told its rooms', sent.rooms.some(function (d) { return d.toLowerCase() === hall.toLowerCase(); }) && sent.rooms.every(function (d) { return /^[0-9a-f]+:[A-Z]/.test(d); }) && sent.rooms.length === CHILL.cells.length * 2 && O().isDark(hall) && !O().isDark(room));
const code = w.propertyDefinition('thornswoodDungeonDark').updateOwner;
const lamp = function (id, base) { return { id: id, base: base, off: false, getFormID: function () { return id; }, isDisabled: function () { return this.off; },
  getBaseObject: function () { return { getWorldModelPath: function () { return base; } }; }, disableNoWait: function () { this.off = true; }, enableNoWait: function () { this.off = false; } }; };
const world = { 31: [], 36: [lamp(500, 'Effects\\FXfireWithEmbers01.nif'), lamp(501, 'Clutter\\WoodFires\\SpitPotOpen01.nif')] };
for (let n = 0; n < 30; n++) { world[31].push(lamp(100 + n, '')); }
world[31][3].off = true;
const things = world[31].concat(world[36]);
let at = w.idOf(hall);
const sp = { storage: {}, Game: { getModByName: function (f) { return w.idOf('1:' + f) >>> 24; }, getLightModByName: function () { return 0xffff; },  getPlayer: function () { return { getParentCell: function () { return { getFormID: function () { return at; },
  getNumRefs: function (k) { return world[k].length; }, getNthRef: function (i, k) { return world[k][i]; } }; } }; }, getFormEx: function (id) { return things.find(function (x) { return x.id === id; }); } },
  ObjectReference: { from: function (x) { return x; } } };
const ctx = { value: sent, sp: sp, state: {} };
const pass = function (n) { for (let i = 0; i < n; i++) { new Function('ctx', code)(ctx); } };
pass(20);
yes('E2 in that room the lights and the fire are out, and what is no fire stands', world[31].every(function (x) { return x.off; }) && world[36][0].off && !world[36][1].off);
at = 1; ctx.value = { rooms: [] }; pass(5);
yes('E3 elsewhere nothing is lit again', world[31].every(function (x) { return x.off; }));
at = w.idOf(hall); pass(5);
yes('E4 back there with the omen gone they burn, but one that was out before', world[31].filter(function (x) { return x.off; }).length === 1 && world[31][3].off && !world[36][0].off);

// ----------------------------------------------------------------- F --
w.moveTo(BOB, hall, [40, 0, 0]);
yes('F1 nothing changes with somebody inside', /Somebody is inside/.test(throwsWith(function () { O().staffSet(keyOf(hall), '', 'Harmugstahl'); })));
w.moveTo(BOB, OUTSIDE, [5040, 5000, 0]);
const TOMB = place("Ysgramor's Tomb").cells[0];
yes('F2 a Legend takes no second boss, but its light can go out', /does not fit/.test(throwsWith(function () { O().staffSet(keyOf(TOMB), 'bosses', 'it'); })) &&
    O().fits(R().placeFor(TOMB)).join() === 'dark');
call(BOB, [keyOf(hall), '']);
yes('F3 somebody who is not staff changes nothing', rowOf(hall).omen.what === 'dark');
call(ADA, [keyOf(hall), '']);
yes('F4 an admin does, on the staff page', rowOf(hall).omen === null);

// ----------------------------------------------------------------- K --
const MINE = place('Embershard Mine'), pit = MINE.cells[0], CLAIMS = w.box().__thornswoodDungeonClaims;
const clears = function () { return (CLAIMS.state()['embershard-mine'] || { times: 0 }).times; };
takeOff();
open(pit);
O().staffSet(keyOf(pit), 'swarm', 'Embershard Mine');
w.run(MIN);
const miners = inRoom(pit).map(function (r) { return w.idOf(r[0]); }), more = extraIn(pit);
miners.forEach(function (id) { w.die(id, BOB, null); });
const half = clears();
more.slice(1).forEach(function (id) { w.die(id, BOB, null); });
yes('K1 a clear toward a claim waits for the second ones too (' + miners.length + ' and ' + more.length + ')', more.length > 1 && half === 0 && clears() === 0);
w.die(more[0], BOB, null);
yes('K2 and the last of them to fall is the clear', clears() === 1);
O().staffSet(keyOf(pit), 'dark', 'Embershard Mine');
const register = w.box().__thornswoodProperty.claims();
register[pit] = { by: 1100, name: 'Bob', at: w.now(), touched: w.now() };
w.run(MIN);
yes('K3 once somebody claims the place its omen is over, and its light is back', rowOf(pit).held === true && rowOf(pit).omen === null && !O().isDark(pit));
yes('K4 and staff put none there while it is held', rowOf(pit).omens.length === 0 && /Somebody holds Embershard Mine/.test(throwsWith(function () { O().staffSet(keyOf(pit), 'dark', 'Embershard Mine'); })));
delete register[pit];

// ----------------------------------------------------------------- G --
const RUM = w.box().__thornswoodDungeonRumours;
takeOff();
open(room);
O().staffSet(keyOf(room), 'swarm', "Haemar's Shame");
const paper = RUM.trouble('falkreath').find(function (r) { return r.name === "Haemar's Shame"; });
yes('G1 the board of its hold says it', !!paper && /twice as many/.test(paper.omen));
const traders = require('../gamemode-tables/MERCHANT_TRADERS.json').byRef;
const trader = Object.keys(traders).find(function (r) { return traders[r].hold === 'Falkreath'; });
yes('G2 so does every trader there', /People speak of an omen over .*twice as many walk it, each of them weaker\.$/.test(RUM.rumour(trader, w.now())));

// ----------------------------------------------------------------- H --
w.run(MIN);
const before = extraIn(room).length;
yes('H0 the server restarts', w.restart().loaded);
w.arrive(BOB); w.arrive(ADA);
for (let m = 0; m < 60 && (!R() || R().staffRows().finding); m++) { w.run(MIN); }
w.run(MIN);
yes('H1 a restart keeps the omen', !!rowOf(room).omen && rowOf(room).omen.what === 'swarm');
yes('H2 and ' + before + ' second ones stand there again, no more', before > 0 && extraIn(room).length === (rowOf(room).active ? before : 0));

// ----------------------------------------------------------------- W --
/* A Sunday later, by the omens' own clock: a week of the whole gamemode is hours to run. */
takeOff();
const week = O().weekOf(w.now());
O().tick(w.now() + 7 * DAY);
const drawnFirst = over();
yes('W1 the next week every hold draws again (' + drawnFirst.length + ')', drawnFirst.length === 10 && drawnFirst.every(function (r) { return r.omen.week === week + 1; }));
takeOff();
O().tick(w.now() + 7 * DAY + 2 * MIN);
yes('W2 and once', over().length === 0);
O().tick(w.now() + 14 * DAY);
const drawnThen = over(), names = drawnFirst.map(function (r) { return r.key; });
yes('W3 the week after, another place wherever a hold has one', drawnThen.length === 10 && drawnThen.filter(function (r) { return names.indexOf(r.key) < 0; }).length >= 8);
const kept = rows().find(function (r) { return r.active && !r.omen && r.omens.length; });
O().staffSet(kept.key, 'dark', kept.name);
const busy = drawnThen[0], going = Object.keys(R().placeFor(busy.key).rooms)[0];
w.moveTo(BOB, going, [40, 0, 0]);
O().tick(w.now() + 21 * DAY);
yes('W4 what staff put up stays', rows().find(function (r) { return r.key === kept.key; }).omen.week === 0);
yes('W5 and so does the week\'s with somebody inside, until they are out', rows().find(function (r) { return r.key === busy.key; }).omen.week === week + 2);
w.moveTo(BOB, OUTSIDE, [5040, 5000, 0]);
O().tick(w.now() + 21 * DAY + 2 * MIN);
yes('W6 then it goes', (rows().find(function (r) { return r.key === busy.key; }).omen || { week: 0 }).week !== week + 2);

t.done(w);
