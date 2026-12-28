'use strict';
/*
  test-10367-active-dungeons.js

  #10367. Patrick, 23 Dec 2026: only a certain number of dungeons is active
  at once; a cleared one goes inactive, with no popup, no enemies and no loot,
  and they come back when it is active again. That day on Dev he cleared
  Redbelly Mine, walked out, and its door still asked (dev log, 11:39 PM).

  The WHOLE of game/gamemode.js over the stand-in server
  (tests/stand-in-server.js), with the placed cast of the real catalogue and
  the real tier table and door table.

    A  The number is a setting. Once every place is found no more than that
       number is active, every hold has one at least, and a place with
       nothing that fights is never active.
    B  Redbelly Mine, where only skeevers and spiders live: inactive, its
       door does not ask and its skeevers are off; active, they are on.
    C  Its skeevers dead (its tier 2 spiders alive), Bob walks out: its door
       does not ask from that moment, and it is inactive. Another place of
       its hold takes its turn, and the number stays.
    D  Ada in its tier 2 as Bob clears tier 1 and leaves: it waits for her,
       and goes inactive as she leaves.
    E  Bob's connection is lost with it cleared: it stays for him, and goes
       inactive 5 minutes on.
    F  Kilkreath, whose end chest stands outside on the balcony: cleared, and
       Bob outside to open it, it stays active for him.
    G  Six hours with nobody in them: never more than the number active, and
       every place has its turn.
    H  A Legend cleared for good: what fell in it does not stand up when the
       rest of its place is active again.
    I  A restart carries on. What a release brought into a place that rests
       is off too once the server is up: Redbelly's skeevers stood in it,
       with no mark, when animals began to count.
    J  Guild work that names an inactive dungeon may be taken, says that it
       waits, and has no last day to miss.
    Z  Nothing threw.

  Read only, apart from its temp folders, which it removes.

      node game\tests\test-10367-active-dungeons.js
*/
const standIn = require('../../tests/stand-in-server.js');
const backRooms = require('../../tests/dungeon-back-rooms.js');
const table = require('../data/dungeon-tiers.json');
const t = standIn.checks();
const yes = t.yes;
const MIN = 60 * 1000;
const NUMBER = table.rest.activeAtOnce;
const OUTSIDE = '3c:Skyrim.esm';
const DOOR = '60c5f:Skyrim.esm';

const place = function (name) { return table.places.find(function (p) { return p.name === name; }); };
const mine = place('Redbelly Mine');
const MINE = mine.cells[0], MINE2 = mine.copies['2'].cells[MINE];
const keep = require('../gamemode-tables/NPC_POPULATION_DATA.json').keep;

const w = standIn.world({ name: 'active-dungeons', settings: { thornswoodAdmins: [1101] },
  // What the server kept before #10367 still reads: it says whether an end chest had paid.
  files: { 'private/dungeon-rest.json': { version: 1, places: { '1382e:skyrim.esm': { active: true, left: 50 * MIN, until: 0, visited: false, lastOut: 0, endPaid: false } } } } });
const DOOR_REF = w.ref(w.idOf(DOOR), { base: '31897:Skyrim.esm', cell: OUTSIDE, pos: [5000, 5000, 0] });
// The pedestals of the claws a gate waits for (#8492), which a place's waking sets back.
const CLAWS = require('fs').readFileSync(require('path').join(__dirname, '..', 'gamemode', 'scripted-activators.ts'), 'utf8')
  .match(/const DRAGON_CLAWS = (\{[\s\S]*?\n\});/)[1];
const GATED = Object.values(new Function('return ' + CLAWS)()).filter(function (c) { return !!c.gate; });
GATED.forEach(function (c) {
  w.ref(w.idOf(c.pedestal), { base: '31897:Skyrim.esm', cell: c.cell, pos: c.pos });
  w.record(c.pedestal, 'REFR', { fields: [{ type: 'NAME', data: { ref: '31897:Skyrim.esm' } }] });
});
const BOB = w.person(0xff001600, { profileId: 1100, name: 'Bob', cell: OUTSIDE, pos: [5040, 5000, 0], inventory: { entries: [] } });
const ADA = w.person(0xff001601, { profileId: 1101, name: 'Ada', cell: OUTSIDE, pos: [5040, 5200, 0], inventory: { entries: [] } });

backRooms.stand(w);
yes('0 the whole gamemode loads over the stand-in', w.boot());
if (!w.loaded()) { t.done(w); }
w.arrive(BOB); w.arrive(ADA);

const R = function () { return w.box().__thornswoodDungeonRest; };
const E = function () { return w.box().__thornswoodDungeonEntry; };
const lower = function (s) { return String(s).toLowerCase(); };
function fighters(rooms) {
  const at = {};
  rooms.forEach(function (c) { at[lower(c)] = true; });
  return keep.filter(function (r) { return (r[6] === 'enemy' || r[6] === 'animal') && at[lower(r[2])]; })
    .map(function (r) { return w.idOf(r[0]); });
}
const legendOnly = function (r) { return r.tiers.every(function (n) { return n === 5; }); };
const counted = function () { return R().staffRows().rows.filter(function (r) { return !legendOnly(r); }); };
const active = function () { return counted().filter(function (r) { return r.active; }); };
const row = function (cell) { const key = R().placeFor(cell).key; return R().staffRows().rows.find(function (r) { return r.key === key; }); };
function open(cell) { if (!row(cell).active) { R().staffTurn(R().placeFor(cell).key, true); } }
function go(who, cell) { w.moveTo(who, cell, [40, 0, 0]); }
function out(who) { w.moveTo(who, OUTSIDE, [5040, 5000, 0]); }
function kill(ids) { ids.forEach(function (id) { if (!w.row(id).isDead && !w.row(id).isDisabled) { w.die(id, BOB, null); } }); }
const off = function (ids) { return ids.every(function (id) { return w.row(id).isDisabled === true; }); };
const on = function (ids) { return ids.every(function (id) { return w.row(id).isDisabled !== true && !w.row(id).isDead; }); };
const skeevers = fighters([MINE]), spiders = fighters([MINE2]);

// ----------------------------------------------------------------- A --
yes('A1 the number is a setting (' + NUMBER + ')', R().SETTINGS.activeAtOnce === NUMBER);
for (let m = 0; m < 60 && R().staffRows().finding; m++) { w.run(MIN); }
w.run(5 * MIN);
const all = counted(), holds = {};
all.forEach(function (r) { holds[r.hold] = (holds[r.hold] || 0) + (r.active ? 1 : 0); });
yes('A2 of ' + all.length + ' places counted ' + active().length + ' are active, and never more than ' + NUMBER,
    all.length > NUMBER && active().length > NUMBER * 0.8 && active().length <= NUMBER);
yes('A3 every place has a hold, and every hold an active one (' + JSON.stringify(holds) + ')',
    Object.keys(holds).length === 10 && Object.keys(holds).every(function (h) { return h && holds[h] >= 1; }));
yes('A4 the staff page says both numbers', R().staffRows().active === active().length && R().staffRows().of === NUMBER);
yes('A5 what is inactive has everything that fights off',
    all.filter(function (r) { return !r.active; }).every(function (r) { return off(fighters(Object.keys(R().placeFor(r.key).rooms))); }));
const empty = w.box().__thornswoodDungeonLoot.tieredCells().filter(function (c) { return R().placeFor(c) && R().placeFor(c).plain; });
yes('A6 a place with nothing that fights is never active (' + empty.length + ' rooms), and is not on the page',
    empty.length > 0 && empty.every(function (c) { return !R().isActive(c); }) &&
    !R().staffRows().rows.some(function (r) { return R().placeFor(r.key).plain; }));

// Each hold's omen of the week falls on a place drawn by chance, and one with
// more enemies waits for them too (test-dungeon-omens.js). What follows kills
// the enemies the tables name, so staff take the omens off. A hold draws once a
// week, and this world's clock starts on a Monday and ends that week.
R().staffRows().rows.filter(function (r) { return r.omen; }).forEach(function (r) { w.box().__thornswoodDungeonOmens.staffSet(r.key, '', r.name); });
yes('A7 every hold has drawn its omen of the week, and staff take them off',
    w.logged(/\[dungeon omens\] .* for the week/).length === 10 && !R().staffRows().rows.some(function (r) { return r.omen; }));

// ----------------------------------------------------------------- B --
yes('B1 everything that lives in Redbelly Mine is an animal (' + skeevers.length + ' and ' + spiders.length + ')',
    skeevers.length > 0 && spiders.length > 0 && keep.filter(function (r) { return lower(r[2]) === lower(MINE); }).every(function (r) { return r[6] === 'animal'; }));
if (row(MINE).active) { R().staffTurn(R().placeFor(MINE).key, false); }
yes('B2 inactive, its door does not ask', E().pressed(BOB, DOOR_REF, DOOR) === '');
yes('B3 and its skeevers and spiders are off', off(skeevers) && off(spiders));
open(MINE);
yes('B4 active, they stand and its door asks', on(skeevers) && on(spiders) && E().pressed(BOB, DOOR_REF, DOOR) === 'asked');
w.run(MIN);
yes('B5 staff opening one leaves no more than the number active (' + active().length + ')', active().length <= NUMBER && row(MINE).active);

// ----------------------------------------------------------------- C --
go(BOB, MINE);
w.run(MIN);
kill(skeevers);
w.run(MIN);
yes('C1 its skeevers dead and Bob still inside: active, so he can open its chests', row(MINE).active === true);
const others = active().map(function (r) { return r.key; });
out(BOB);
yes('C2 he walks out: its door does not ask from that moment', E().pressed(BOB, DOOR_REF, DOOR) === '');
yes('C3 it is inactive, and the spiders of its tier 2 are off too', row(MINE).active === false && off(spiders));
w.run(30 * 1000);
const next = active().filter(function (r) { return others.indexOf(r.key) < 0; });
yes('C4 another of its hold takes its turn (' + next.map(function (r) { return r.name + ', ' + r.hold; }).join('; ') + ')',
    next.some(function (r) { return r.hold === row(MINE).hold; }) && active().length <= NUMBER);

// ----------------------------------------------------------------- D --
open(MINE);
go(BOB, MINE); go(ADA, MINE2);
w.run(MIN);
kill(skeevers);
out(BOB);
w.run(MIN);
yes('D1 tier 1 cleared with Ada in tier 2: it waits for her, her spiders standing', row(MINE).active === true && on(spiders));
out(ADA);
w.run(20 * 1000);
yes('D2 it goes inactive as she leaves', row(MINE).active === false);

// ----------------------------------------------------------------- E --
open(MINE);
go(BOB, MINE);
w.run(MIN);
kill(skeevers);
w.leave(BOB);
w.run(4 * MIN);
yes('E1 cleared, and Bob\'s connection lost: it stays for him', row(MINE).active === true);
w.run(90 * 1000);
yes('E2 and goes inactive 5 minutes on', row(MINE).active === false);
w.arrive(BOB);
out(BOB);
w.run(MIN);

// ----------------------------------------------------------------- F --
const KILKREATH = '15255:Skyrim.esm';
open(KILKREATH);
go(BOB, KILKREATH);
w.run(MIN);
kill(fighters(Object.keys(R().placeFor(KILKREATH).parts.find(function (p) { return p[lower(KILKREATH)]; }))));
out(BOB);
w.run(MIN);
yes('F1 Kilkreath cleared and Bob outside, where its end chest stands: active for him', row(KILKREATH).active === true);
R().notePaid(KILKREATH, true);
yes('F2 that chest paid: inactive at once', row(KILKREATH).active === false);

// ----------------------------------------------------------------- G --
const turned = {};
let most = 0;
for (let m = 0; m < 6 * 60; m++) {
  w.run(MIN);
  const now = active();
  most = Math.max(most, now.length);
  now.forEach(function (r) { turned[r.key] = true; });
}
yes('G1 six hours: never more than ' + NUMBER + ' active (most ' + most + ')', most > 0 && most <= NUMBER);
yes('G2 and every place had its turn (' + Object.keys(turned).length + ' of ' + counted().length + ')', Object.keys(turned).length === counted().length);

// ----------------------------------------------------------------- H --
const lab = place('Labyrinthian'), LAB5 = Object.keys(lab.copies['5'].cells).map(function (c) { return lab.copies['5'].cells[c]; });
const fell = fighters(LAB5), legends = w.box().__thornswoodLegends, wasCleared = legends.clearedAt;
open(lab.cells[0]);
kill(fell);
legends.clearedAt = function (room) { return LAB5.some(function (c) { return lower(c) === lower(room); }) ? w.now() : wasCleared(room); };
R().staffTurn(R().placeFor(lab.cells[0]).key, false);
R().staffTurn(R().placeFor(lab.cells[0]).key, true);
yes('H1 the Legend that was cleared stays down (' + fell.length + ')', fell.length > 0 && fell.every(function (id) { return w.row(id).isDead === true; }));
yes('H2 and its other tiers stand', on(fighters(lab.cells)));
legends.clearedAt = wasCleared;
w.respawn(fell[0]);
yes('H3 its dead stay down', w.row(fell[0]).isDead === true);
const wasFilling = legends.isFilling;
legends.isFilling = function (room) { return LAB5.some(function (c) { return lower(c) === lower(room); }); };
w.respawn(fell[0]);
yes('H4 but for a Legend that fills again after a clear, which stands them up', w.row(fell[0]).isDead !== true);
legends.isFilling = wasFilling;

// ----------------------------------------------------------------- I --
const before = active().map(function (r) { return r.key; }).sort();
w.run(6 * MIN);
const saved = active().map(function (r) { return r.key; }).sort();
yes('I1 the server restarts', w.restart().loaded);
w.run(20 * 1000);
const kept = saved.filter(function (key) { return R().state(key).active; }).length;
yes('I2 what was active is (' + kept + ' of ' + saved.length + ')', before.length > 0 && kept >= saved.length - 2);
for (let m = 0; m < 60 && R().staffRows().finding; m++) { w.run(MIN); }
if (row(MINE).active) { R().staffTurn(R().placeFor(MINE).key, false); }
skeevers.forEach(function (id) { w.row(id)[R().MARK] = null; w.row(id).isDisabled = false; w.row(id).isDead = false; });
w.run(6 * MIN);
yes('I3 it restarts with Redbelly Mine inactive and its skeevers standing', w.restart().loaded && !row(MINE).active && on(skeevers));
for (let m = 0; m < 10 && !off(skeevers); m++) { w.run(20 * 1000); }
yes('I4 they are off once it is found, and it is still inactive', off(skeevers) && !row(MINE).active);
open(MINE);
yes('I5 and they stand again when its turn comes', on(skeevers));

// ----------------------------------------------------------------- J --
// The wolf of White River Watch (kill-contracts.js), which the Whiterun Tailor asks for.
const WATCH = '151f9:Skyrim.esm', TAILOR = w.idOf('1a684:Skyrim.esm');
w.record('e1672:Skyrim.esm', 'NPC_', { race: '1320a:Skyrim.esm' });
const work = function () { return w.box().__thornswoodQuests.describe(BOB, TAILOR).find(function (o) { return o.id === 'wolf'; }) || {}; };
const QUIET = /White River Watch is quiet now, .* waits until it is dangerous again\.$/;
open(WATCH);
yes('J1 White River Watch active: its wolf is on offer, with no word of waiting (' + work().state + ')', work().state === 'available' && !QUIET.test(work().check));
R().staffTurn(R().placeFor(WATCH).key, false);
yes('J2 inactive, it is on offer all the same and says it waits (' + work().state + ')', work().state === 'available' && QUIET.test(work().check));
w.row(w.idOf('86a88:Skyrim.esm'))[R().MARK] = null;
yes('J3 a wolf that is off for good is not on offer (' + work().state + ')', work().state === 'unavailable');

// ----------------------------------------------------------------- K --
// Patrick, 27 Dec 2026: chests and enemies come back when the dungeon opens again, and not before.
w.arrive(BOB);
open(MINE);
go(BOB, MINE);
w.run(MIN);
const FELL = skeevers[0];
w.die(FELL, BOB, null);
w.run(3 * 60 * MIN);
yes('K1 three hours with Bob inside: the mine is still active and the skeever he killed is still dead',
    row(MINE).active === true && w.row(FELL).isDead === true);
w.respawn(FELL);
yes('K2 the engine asking to stand it up is refused', w.row(FELL).isDead === true && w.logged(/refused: it comes back when its dungeon opens again/).length > 0);
out(BOB);
R().staffTurn(R().placeFor(MINE).key, false);
yes('K3 the mine rests, and it is off with the others', off(skeevers));
open(MINE);
yes('K4 the mine opens again, and it stands with the others', on(skeevers));

// ----------------------------------------------------------------- Z --
yes('Z no handler threw (' + w.faults.slice(0, 3).join(' | ') + ')', w.faults.length === 0);
yes('Z no timer threw (' + w.threw.slice(0, 2).join(' | ') + ')', w.threw.length === 0);
yes('Z the rest block logged no fault', w.logged(/\[dungeon rest\] (could not|tick threw)/).length === 0);
t.done(w);
