'use strict';
/*
  test-10484-staff-dungeons.js

  #10484. Patrick, 27 Dec 2026, on the staff page of every dungeon: "it should
  still be openable and closable. also we need options like close all, open
  all, and SHut Down which will cose that one until we reopen it." And: "Add a
  Shut Down all too."

  The WHOLE of game/gamemode.js over the stand-in server
  (tests/stand-in-server.js), with the placed cast of the real catalogue and
  the real tier table, and two dungeons made in it with the Dungeon Builder's
  own lines: one over Redbelly Mine, one in a house that is no dungeon.

    A  Both are on the list by a name, built, and open; what they are made of
       is not on it twice.
    B  Close Now on a built one with somebody inside: its enemies go, its
       chest is empty and shut, its door asks nothing, and it opens again by
       itself after its own cooldown. Open Now opens it before that.
    C  The one over a place closes and opens in each of its tiers, and what
       Skyrim put there goes and comes back with it.
    D  Shut Down, a mine: closed, its door asks nothing, and six hours of turns
       does not open it. Its hold's share goes to another place.
    E  Shut Down on a Legend, on a built one, and over a restart: closed yet.
       The Legend's place among the ten goes to the first that waits.
    F  Guild work and rumours send nobody to a place that is shut down.
    G  Open All: every place but the shut ones, over the number. For its hour
       no turn closes one; then it is back to the number.
    H  Close All: every place, and none opens for the length of a rest; then
       the turns fill the number again.
    I  Open Now ends a shut down, and only that. What cannot be done is said
       in words.
    J  A file from before there was a shut down reads.
    L  Shut Down All: every one, built ones too, one turned on after it, and
       over a restart that comes while they close. Open Now opens one of them.
       Reopen All ends it, but not for one that was shut down by itself.
    M  The staff page asks for each of these by its own button's line, says
       what came of it, and shows a custom dungeon as open, shut down or
       stopped by a fault; Teleport puts staff at it.
    Z  Nothing threw.

  Read only, apart from its temp folders, which it removes.

      node game\tests\test-10484-staff-dungeons.js
*/
const standIn = require('../../tests/stand-in-server.js');
const table = require('../data/dungeon-tiers.json');
const t = standIn.checks();
const yes = t.yes;
const SEC = 1000, MIN = 60 * SEC;
const NUMBER = table.rest.activeAtOnce;
const OUTSIDE = '3c:Skyrim.esm';
const lower = function (s) { return String(s).toLowerCase(); };
const place = function (name) { return table.places.find(function (p) { return p.name === name; }); };
const MINE = place('Redbelly Mine').cells[0], MINE2 = place('Redbelly Mine').copies['2'].cells[MINE], DOOR = '60c5f:Skyrim.esm';
const HOUSE = '165a3:Skyrim.esm';     // a house in Whiterun: no tier, nothing that fights
const keep = require('../gamemode-tables/NPC_POPULATION_DATA.json').keep;

const w = standIn.world({ name: 'staff-dungeons', settings: { thornswoodAdmins: [1101] },
  files: { 'private/dungeon-rest.json': { version: 1, places: { '1382e:skyrim.esm': { active: true, left: 50 * MIN, until: 0, visited: false, lastOut: 0 } } } } });
const DOOR_REF = w.ref(w.idOf(DOOR), { base: '31897:Skyrim.esm', cell: OUTSIDE, pos: [5000, 5000, 0] });
// The pedestals of the claws a gate waits for (#8492), which a place's waking sets back.
const CLAWS = require('fs').readFileSync(require('path').join(__dirname, '..', 'gamemode', 'scripted-activators.ts'), 'utf8')
  .match(/const DRAGON_CLAWS = (\{[\s\S]*?\n\});/)[1];
const GATED = Object.values(new Function('return ' + CLAWS)()).filter(function (c) { return !!c.gate; });
GATED.forEach(function (c) {
  w.ref(w.idOf(c.pedestal), { base: '31897:Skyrim.esm', cell: c.cell, pos: c.pos });
  w.record(c.pedestal, 'REFR', { fields: [{ type: 'NAME', data: { ref: '31897:Skyrim.esm' } }] });
});
const BASE = '20671:Skyrim.esm';
w.record(BASE, 'CONT', { editorId: 'TreasDraugrChest', fields: [{ type: 'EDID', data: Array.from(Buffer.from('TreasDraugrChest\0', 'latin1')) }] });
// The spider a cave draws, which no other table declares.
w.record('41fb5:Skyrim.esm', 'NPC_', {});
const refs = require('../gamemode-tables/DUNGEON_COPY_REFS.json');
const BOB = w.person(0xff001600, { profileId: 1100, name: 'Bob', cell: OUTSIDE, pos: [5040, 5000, 0], inventory: { entries: [] } });
const ADA = w.person(0xff001601, { profileId: 1101, name: 'Ada', cell: OUTSIDE, pos: [5040, 5200, 0], inventory: { entries: [] } });

yes('0 the whole gamemode loads over the stand-in', w.boot());
if (!w.loaded()) { t.done(w); }
w.arrive(BOB); w.arrive(ADA);
const R = function () { return w.box().__thornswoodDungeonRest; };
const D = function () { return w.box().__thornswoodDungeons; };
const E = function () { return w.box().__thornswoodDungeonEntry; };
const row = function (key) { return R().staffRows().rows.find(function (r) { return r.key === key; }); };
const keyOf = function (cell) { return R().placeFor(cell).key; };
const rows = function () { return R().staffRows().rows; };
const fighters = function (rooms) {
  return keep.filter(function (r) { return (r[6] === 'enemy' || r[6] === 'animal') && rooms.map(lower).indexOf(lower(r[2])) >= 0; }).map(function (r) { return w.idOf(r[0]); });
};
const off = function (ids) { return ids.every(function (id) { return w.row(id).isDisabled === true; }); };
const on = function (ids) { return ids.every(function (id) { return w.row(id).isDisabled !== true && !w.row(id).isDead; }); };
const refused = function (fn) { try { fn(); return ''; } catch (e) { return String(e && e.message || e); } };
function out(who) { w.moveTo(who, OUTSIDE, [5040, 5000, 0]); }
const legendOnly = function (r) { return r.tiers.every(function (n) { return n === 5; }); };

for (let m = 0; m < 60 && R().staffRows().finding; m++) { w.run(MIN); }
w.run(5 * MIN);

/* What the builder's own game says to a walk that asks it about points and chests: there is room for each (#10574). */
let heard = 0;
function gameAnswers() {
  const asked = w.did.slice(heard).filter(function (s) { return s[1] === BOB && s[2] === 'packet' && /dungeonProbeChallenge/.test(s[4]); });
  heard = w.did.length;
  asked.forEach(function (s) {
    const c = JSON.parse(s[4]);
    w.box().__thornswoodCustomPackets.ownerPanelDungeonProbeResult(w.box().mp.getUserByActor(BOB), 'ownerPanelDungeonProbeResult', { token: c.token,
      results: c.probes.map(function (p) { return p.kind === 'chest' ? { id: p.id, status: 'valid', reason: 'reachable_chest' } : { id: p.id, status: 'valid', reason: 'checked', groundZ: p.pos[2] }; }) });
  });
}

/* A dungeon as somebody builds one: a point, a chest, the walk, and on. */
function build(name, cell, chest) {
  const said = function () { return (w.row(BOB).thornswoodDungeonPanel || {}).said; };
  const def = function () { return Array.from(D().engine.definitions.values()).find(function (d) { return d.name === name; }); };
  w.moveTo(BOB, cell, [0, 0, 0]);
  w.say(BOB, '/dungeons create cave ' + name);
  if (!def()) { throw new Error(name + ' was not made: ' + JSON.stringify(said())); }
  const id = def().id;
  w.say(BOB, '/dungeons point ' + id + ' ' + def().revision + ' normal');
  w.say(BOB, '/dungeons chest ' + id + ' ' + def().revision);
  D().pressed(BOB, chest);
  w.say(BOB, '/dungeons validate ' + id + ' ' + def().revision);
  for (let i = 0; i < 8 && !def().verified; i++) { w.run(SEC); gameAnswers(); }
  out(BOB);
  w.say(BOB, '/dungeons enable ' + id + ' ' + def().revision);
  if (!def().enabled) { console.log('      ' + name + ': ' + said()); }
  return id;
}
/* A chest of the mine that has a tier 2 copy, so both tiers can be built on it. */
const MINE_CHEST = Object.keys(refs).find(function (r) {
  const id = w.idOf(r);
  return keep.every(function (k) { return lower(k[0]) !== r; }) && !w.row(id) && Object.keys(refs[r]).join() === '2';
});
const COPY_CHEST = refs[MINE_CHEST]['2'];
const C1 = w.ref(w.idOf(MINE_CHEST), { base: BASE, cell: MINE, pos: [50, 0, 0], inventory: { entries: [] } });
w.ref(w.idOf(COPY_CHEST), { base: BASE, cell: MINE2, pos: [50, 0, 0], inventory: { entries: [] } });
const C2 = w.ref(w.idOf('3a300:Skyrim.esm'), { base: BASE, cell: HOUSE, pos: [50, 0, 0], inventory: { entries: [] } });

// ----------------------------------------------------------------- A --
const total = rows().length;
const cellar = build('The Old Cellar', HOUSE, C2);
if (!row(keyOf(MINE)).active) { R().staffTurn(keyOf(MINE), true); }
const mineId = build('Bobs Mine', MINE, C1);
yes('A1 both are turned on', D().engine.definitions.get(cellar).enabled && D().engine.definitions.get(mineId).enabled);
yes('A2 the one in a house is on the list by its own name, built and open (' + JSON.stringify(row(cellar)) + ')',
    !!row(cellar) && row(cellar).name === 'The Old Cellar' && row(cellar).built && row(cellar).active && !row(cellar).shut);
yes('A3 the one over the mine is the mine\'s line, once', row(keyOf(MINE)).built && row(keyOf(MINE)).name === 'Redbelly Mine' && !row(mineId) && rows().length === total + 1);

// ----------------------------------------------------------------- B --
const run = function (id) { return D().engine.runs.get(id); };
w.moveTo(BOB, HOUSE, [0, 0, 0]);
w.run(5 * SEC);
const stood = run(cellar).slots[Object.keys(run(cellar).slots)[0]].actorId;
yes('B1 Bob inside: its run is on and its enemy stands', run(cellar).status === 'active' && !!stood && !!w.row(stood));
yes('B2 Close Now answers with its name', R().staffTurn(cellar, false) === 'The Old Cellar');
yes('B3 its enemy is gone at once with Bob inside, and its chest is empty and shut', w.logged(new RegExp('removeSpawned ' + stood.toString(16) + ' a temporary spawn is gone')).length === 1 &&
    w.row(C2).inventory.entries.length === 0 && D().pressed(BOB, C2) === 'held');
yes('B4 the list says it is closed and until when', !row(cellar).active && row(cellar).until > w.now() && row(cellar).until <= w.now() + 15 * MIN);
yes('B5 once more is refused in words', /cooldown already/.test(refused(function () { R().staffTurn(cellar, false); })));
yes('B6 its door asks nothing, and nobody starts it', D().entryState(HOUSE).status === 'cooldown' && !D().selectEntryTier(HOUSE, D().entryState(HOUSE).tier));
out(BOB);
w.run(16 * MIN);
yes('B7 it opens by itself after its own cooldown', row(cellar).active && !run(cellar));
R().staffTurn(cellar, false);
w.moveTo(BOB, HOUSE, [0, 0, 0]);
yes('B8 closed again with nobody in it, Bob walks in to nothing', (w.run(5 * SEC), run(cellar).status === 'cooldown' && Object.keys(run(cellar).slots).every(function (k) { return !run(cellar).slots[k].actorId; })));
R().staffTurn(cellar, true);
w.run(5 * SEC);
yes('B9 Open Now opens it before its time, with Bob inside: a new run, its enemy standing', row(cellar).active && run(cellar).status === 'active' &&
    !!run(cellar).slots[Object.keys(run(cellar).slots)[0]].actorId);
out(BOB);

// ----------------------------------------------------------------- C --
const lives = fighters([MINE, MINE2]);
yes('C1 the mine\'s own stand while it is open', on(fighters([MINE2])));
R().staffTurn(keyOf(MINE), false);
yes('C2 closed: every tier of it is on its cooldown and nothing fights there', D().entryState(MINE).offered.length === 2 &&
    D().entryState(MINE).offered.every(function (n) { return D().entryState(MINE).runs[n].status === 'cooldown'; }) && off(lives));
yes('C3 its door is a plain door', E().pressed(BOB, DOOR_REF, DOOR) === '');
R().staffTurn(keyOf(MINE), true);
w.run(5 * SEC);
yes('C4 opened: its door asks, and what Skyrim put there is back', row(keyOf(MINE)).active && !run(mineId) && !run(mineId + '@tier2') && on(lives) && E().pressed(BOB, DOOR_REF, DOOR) === 'asked');
R().staffTurn(keyOf(MINE), false);
w.run(20 * MIN);
yes('C5 closed and left alone, all of it opens together after its cooldown', row(keyOf(MINE)).active && on(lives) && R().isActive(MINE));

// ----------------------------------------------------------------- D --
const open = function () { return rows().filter(function (r) { return r.active && !r.built && !legendOnly(r); }); };
const WATCH = '151f9:Skyrim.esm', watch = keyOf(WATCH), hold = row(watch).hold;
if (!row(watch).active) { R().staffTurn(watch, true); }
yes('D1 Shut Down answers with its name', R().staffShut(watch) === row(watch).name);
yes('D2 it is closed and shut, with no time to open', !row(watch).active && row(watch).shut === true && row(watch).until === 0 && !row(watch).waiting && !R().isActive(WATCH));
let opened = 0, least = 99, most = 0;
for (let m = 0; m < 6 * 60; m++) { w.run(MIN); if (R().isActive(WATCH)) { opened++; } if (m > 10) { const n = open().length; least = Math.min(least, n); most = Math.max(most, n); } }
yes('D3 six hours of turns do not open it', opened === 0 && row(watch).shut);
yes('D4 its share goes to the others: ' + least + ' to ' + most + ' open of ' + NUMBER, most <= NUMBER && least >= NUMBER * 0.7 && open().some(function (r) { return r.hold === hold; }));

// ----------------------------------------------------------------- E --
const L = function () { return w.box().__thornswoodLegends; };
const legends = function () { return L().places().filter(function (n) { return L().standing(n).state === 'open'; }); };
const waiting = L().places().filter(function (n) { return L().standing(n).state === 'waiting'; });
const legend = rows().find(function (r) { return legendOnly(r) && !r.built && L().standing(r.name).state === 'open'; });
const tenBefore = legends();
R().staffShut(legend.key);
const added = legends().filter(function (n) { return tenBefore.indexOf(n) < 0; });
yes('E0 a Legend shut down gives its place among the ten to the first that waits (' + legend.name + ', ' + added.join() + ')',
    tenBefore.length === 10 && added.length === 1 && added[0] === waiting[0] && L().timeline().slice(-1)[0].place === waiting[0]);
R().staffShut(cellar);
R().staffShut(keyOf(MINE));
w.moveTo(BOB, HOUSE, [0, 0, 0]);
w.run(20 * MIN);
yes('E1 the built one stays shut past its cooldown, with Bob in it and nothing standing', row(cellar).shut && !row(cellar).active && run(cellar).status === 'cooldown');
yes('E2 its title counts down to nothing', (w.row(BOB)[D().ZONE_PROPERTY].payload || {}).cooldownRemainingSeconds === 0);
out(BOB);
yes('E3 the server restarts', w.restart().loaded);
w.run(60 * MIN);
yes('E4 the mine, the Legend and both built ones are shut yet', [watch, legend.key, cellar, keyOf(MINE)].every(function (k) { return row(k).shut && !row(k).active; }) &&
    off(fighters([WATCH])) && E().pressed(BOB, DOOR_REF, DOOR) === '');

// ----------------------------------------------------------------- F --
const TAILOR = w.idOf('1a684:Skyrim.esm');
w.record('e1672:Skyrim.esm', 'NPC_', { race: '1320a:Skyrim.esm' });
const work = function () { return w.box().__thornswoodQuests.describe(BOB, TAILOR).find(function (o) { return o.id === 'wolf'; }) || {}; };
yes('F1 the wolf work of White River Watch cannot be taken, and says why (' + work().state + ')', work().state === 'unavailable' && !work().canTake && /is closed for now, and nobody is sent there\.$/.test(work().check));
// Four weeks of the talk in one shop of the mine's hold.
const SHOPS = require('../gamemode-tables/MERCHANT_TRADERS.json').byRef;
const SHOP = Object.keys(SHOPS).find(function (ref) { return SHOPS[ref].hold === place('Redbelly Mine').hold; });
const told = function (name) {
  let n = 0;
  for (let day = 0; day < 28; day++) { if (w.box().__thornswoodDungeonRumours.rumour(SHOP, day * 24 * 60 * MIN).indexOf(name + ',') >= 0) { n++; } }
  return n;
};
const quiet = told('Redbelly Mine');

// ----------------------------------------------------------------- G --
const words = R().staffAll(true);
yes('G1 Open All says what it does (' + words + ')', /opening\. 4 stay shut down\. In 60 minutes the turns bring it back to 30\.$/.test(words));
w.run(40 * SEC);
const closed = rows().filter(function (r) { return !r.active; });
yes('G2 every place is open but the four shut ones (' + open().length + ' open)', closed.length === 4 && closed.every(function (r) { return r.shut; }) && open().length > NUMBER * 2);
yes('G3 once more is refused in words', /open already, apart from 4 shut down\.$/.test(refused(function () { R().staffAll(true); })));
w.run(55 * MIN);
yes('G4 most of an hour on no turn has closed one', open().length > NUMBER * 2);
w.run(15 * MIN);
yes('G5 its hour over, the turns bring it back to the number (' + open().length + ')', open().length <= NUMBER && open().length > NUMBER * 0.7);

// ----------------------------------------------------------------- H --
const down = R().staffAll(false);
yes('H1 Close All says what it does (' + down + ')', /closing\. They open again by their turns, from 30 minutes on\.$/.test(down));
w.run(40 * SEC);
yes('H2 every place is closed', rows().every(function (r) { return !r.active; }));
let early = 0;
for (let m = 0; m < 28; m++) { w.run(MIN); early += open().length; }
yes('H3 none opens while a rest lasts', early === 0);
w.run(5 * MIN);
yes('H4 then the turns fill the number again (' + open().length + ')', open().length <= NUMBER && open().length > NUMBER * 0.7);
yes('H5 and the shut ones stay shut', [watch, legend.key, cellar, keyOf(MINE)].every(function (k) { return row(k).shut; }));

// ----------------------------------------------------------------- I --
yes('I1 Close Now and Shut Down on a shut one say so', /is shut down already/.test(refused(function () { R().staffTurn(watch, false); })) && /is shut down already/.test(refused(function () { R().staffShut(watch); })));
R().staffTurn(watch, true);
R().staffTurn(keyOf(MINE), true);
R().staffTurn(cellar, true);
w.run(5 * SEC);
yes('I2 Open Now opens each and ends its shut down', [watch, keyOf(MINE), cellar].every(function (k) { return row(k).active && !row(k).shut; }) && row(legend.key).shut);
yes('I3 its work is on offer and its door asks', work().state === 'available' && E().pressed(BOB, DOOR_REF, DOOR) === 'asked');
yes('I3b no more Legends opened over the restart or by Open All (' + legends().length + ')', legends().length === 11);
R().staffTurn(legend.key, true);
R().staffShut(rows().find(function (r) { return r.name === added[0]; }).key);
yes('I3c opened again the first is an extra: with another shut, ten are left and none is added (' + legends().length + ')', legends().length === 11 && row(legend.key).active);
R().staffTurn(rows().find(function (r) { return r.name === added[0]; }).key, true);
R().staffShut(legend.key);
yes('I4 a rumour names Redbelly Mine again, and none did while it was shut (' + quiet + ', ' + told('Redbelly Mine') + ')', quiet === 0 && told('Redbelly Mine') > 0);
yes('I5 what is not on the list is refused in words', /not on the list/.test(refused(function () { R().staffShut('nowhere'); })));

// ----------------------------------------------------------------- J --
w.run(6 * MIN);
const file = w.readPrivate('dungeon-rest.json');
yes('J1 the file keeps what is shut down, and one from before it had that list read (0)', JSON.stringify(file.shut) === JSON.stringify([legend.key]));

// ----------------------------------------------------------------- L --
const tenNow = legends().slice().sort().join();
w.moveTo(BOB, HOUSE, [0, 0, 0]);
w.run(5 * SEC);
const all = rows().length;
yes('L1 it is off, and Reopen All says so', R().staffRows().allShut === false && /not on/.test(refused(function () { R().staffShutAll(false); })));
const shutWords = R().staffShutAll(true);
yes('L2 Shut Down All says what it does (' + shutWords + ')', shutWords === (all - 1) + ' dungeons are shut down until Reopen All. 1 that was shut down by itself stays shut down after that.');
yes('L3 the list says so at once: every one shut, none with a time to open', R().staffRows().allShut === true && rows().every(function (r) { return r.shut && r.until === 0 && !r.waiting; }));
yes('L4 and no door asks from that moment', !R().isActive(WATCH) && E().pressed(BOB, DOOR_REF, DOOR) === '');
yes('L5 pressed again it is refused in words', /shut down already/.test(refused(function () { R().staffShutAll(true); })));
yes('L6 Open All opens none of them', /apart from \d+ shut down\.$/.test(refused(function () { R().staffAll(true); })));
w.run(2 * SEC);
const stillUp = function () { return Object.keys(w.readPrivate('dungeon-rest.json').places).filter(function (k) { return w.readPrivate('dungeon-rest.json').places[k].active; }).length; };
const midway = stillUp();
yes('L7 the server restarts with ' + midway + ' not closed yet', midway > 0 && w.restart().loaded);
w.run(60 * MIN);
yes('L8 an hour later every one is closed and shut', stillUp() === 0 && rows().length === all && rows().every(function (r) { return r.shut && !r.active; }) && R().staffRows().allShut === true);
yes('L9 nothing fights in the mine or the watch, and the built one\'s enemy is gone', off(fighters([WATCH, MINE, MINE2])) &&
    (!run(cellar) || Object.keys(run(cellar).slots).every(function (k) { return !run(cellar).slots[k].actorId; })));
yes('L10 its work and its rumours send nobody', work().state === 'unavailable' && told('Redbelly Mine') === 0);
w.arrive(BOB);
const late = build('The Late Cellar', '165a7:Skyrim.esm', w.ref(w.idOf('3a301:Skyrim.esm'), { base: BASE, cell: '165a7:Skyrim.esm', pos: [50, 0, 0], inventory: { entries: [] } }));
w.moveTo(BOB, '165a7:Skyrim.esm', [0, 0, 0]);
w.run(5 * MIN);
yes('L11 one built and turned on since is shut down with them', row(late).shut && !row(late).active && !run(late));
out(BOB);
R().staffTurn(watch, true);
w.run(5 * SEC);
yes('L12 Open Now opens one of them, and only that', row(watch).active && !row(watch).shut && R().isActive(WATCH) && rows().filter(function (r) { return !r.shut; }).length === 1);
yes('L13 and it is over a restart', w.restart().loaded && (w.run(60 * MIN), rows().filter(function (r) { return !r.shut; }).map(function (r) { return r.key; }).join() === watch));
R().staffTurn(watch, false);
R().staffShut(watch);
yes('L14 shut down again by itself', row(watch).shut);
const back = R().staffShutAll(false);
yes('L15 Reopen All says what it does (' + back + ')', back === 'Reopened: ' + (all - 1) + ' dungeons take their turns again. 2 that were shut down by themselves stay shut down.');
yes('L16 the list says so', R().staffRows().allShut === false && rows().filter(function (r) { return r.shut; }).map(function (r) { return r.key; }).sort().join() === [watch, legend.key].sort().join());
w.run(3 * MIN);
yes('L17 the turns open the number again within minutes (' + open().length + ')', open().length <= NUMBER && open().length > NUMBER * 0.7);
yes('L18 the same Legends are open as before, no more (' + legends().length + ')', legends().slice().sort().join() === tenNow);
w.run(16 * MIN);
yes('L19 the built ones are open again', row(cellar).active && row(late).active && row(keyOf(MINE)).active);

// ----------------------------------------------------------------- M --
let answer = {};
const wire = function (v) { return encodeURIComponent(JSON.stringify(v)); };
const page = function () { return (w.row(ADA).thornswoodStaffWorld || {}).dungeons; };
function ask(line) {
  answer = {};
  w.say(ADA, '/staffworld dungeons ' + line);
  for (let i = 0; i < 6; i++) { w.run(50); const v = w.row(ADA).thornswoodStaffWorld; if (v && v.said) { answer = v; } }
  return answer.said || '';
}
const shown = function () { w.run(5 * SEC); ask('query ' + wire(['The Old Cellar', 0])); return page().rows[0]; };
w.arrive(ADA);
w.run(SEC);
if (!row(cellar).active) { R().staffTurn(cellar, true); w.run(5 * SEC); }
yes('M1 the custom dungeon is on the page, open, with no fault and a way to it (' + JSON.stringify(shown()) + ')',
    shown().key === cellar && shown().built && shown().active && shown().fault === false && shown().go === true);
yes('M2 Close Now (' + ask('cooldown ' + wire(cellar)) + ')', answer.ok && answer.said === 'The Old Cellar is on its cooldown.' && !shown().active && shown().until > w.now());
yes('M3 Shut Down (' + ask('shut ' + wire(cellar)) + ')', answer.ok && answer.said === 'The Old Cellar is shut down.' && shown().shut && !shown().active);
yes('M4 Open Now (' + ask('open ' + wire(cellar)) + ')', answer.ok && answer.said === 'The Old Cellar is open.' && !shown().shut && shown().active);
yes('M5 Teleport puts staff in the room it was built in (' + ask('goto ' + wire(cellar)) + ')', answer.ok && lower(w.row(ADA).worldOrCellDesc) === lower(HOUSE));
yes('M6 Close All (' + ask('closeall ' + wire('')) + ')', answer.ok && (w.run(30 * SEC), rows().every(function (r) { return !r.active; })));
yes('M7 Open All (' + ask('openall ' + wire('')) + ')', answer.ok && (w.run(30 * SEC), rows().every(function (r) { return r.active !== r.shut; })));
const lone = watch;
R().staffTurn(lone, true); R().staffShut(lone);
yes('M8 Shut Down All (' + ask('shutall ' + wire('')) + ')', answer.ok && page().allShut === true && (w.run(30 * SEC), rows().every(function (r) { return r.shut && !r.active; })) && shown().shut);
yes('M9 Reopen All (' + ask('reopenall ' + wire('')) + ')', answer.ok && page().allShut === false && !row(cellar).shut && row(lone).shut);
ask('open ' + wire(cellar));
w.run(5 * SEC);
D().engine.runs.get(cellar).status = 'faulted';
yes('M10 one that a fault stopped says so', shown().fault === true);

// ----------------------------------------------------------------- Z --
yes('Z no handler threw (' + w.faults.slice(0, 3).join(' | ') + ')', w.faults.length === 0);
yes('Z no timer threw (' + w.threw.slice(0, 2).join(' | ') + ')', w.threw.length === 0);
yes('Z the rest block and the director logged no fault', w.logged(/\[dungeon rest\] (could not|tick threw|.*refused)|\[dungeons?\].*(tick threw|paused after|director stopped)/).length === 0);
t.done(w);
