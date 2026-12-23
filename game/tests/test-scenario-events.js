'use strict';
/*
  test-scenario-events.js

  Scenario: systems/events.md

  #9852. Events and the gold they give, end to end: the WHOLE of
  game/gamemode.js over the stand-in server (tests/stand-in-server.js). Every
  line is the one the Events page of the Esc menu sends. Ysolda owns the
  business The Bee, Vilkas and Aela sign up, Sam is a Gamemaster.

    A  Vilkas leads no group and cannot put one on. Ysolda can: the gold for
       every place leaves her pack, her Purse page says so, and Vilkas sees
       nothing until Sam approves it.
    B  Two sign up for the two places. Aela leaves the server, Sam starts the
       event and gives the reward to both. Vilkas is paid at once.
    C  The server restarts. Aela is paid when she is back, and nobody is paid
       a second time.
    D  A second event is cancelled, and all of its gold comes back.
    E  An event of staff's own takes nothing from Sam and makes the gold.
    Z  No handler threw, no engine call the engine does not have was made,
       and no timer threw.

  Read only, apart from its temp folders, which it removes.

      node game\tests\test-scenario-events.js
*/
const standIn = require('../../tests/stand-in-server.js');
const t = standIn.checks(), yes = t.yes;
const GOLD = 0xf, HOUR = 3600000, CITY = '1a26f:Skyrim.esm';

const w = standIn.world({
  name: 'events',
  settings: { thornswoodDevs: [1009] },
  files: { 'private/allowed.json': {
    profiles: [1000, 1002, 1003, 1009],
    accounts: { 1000: 'acct-ysolda', 1002: 'acct-vilkas', 1003: 'acct-aela', 1009: 'acct-sam' },
    businessOwnerProfiles: [1000],
    staffRoleProfiles: [1009],
    people: [{ id: 'acct-sam', name: 'Sam', profiles: [1009], roles: ['Gamemaster'] }]
  } }
});
function person(n, pid, name) { return w.person(0xff001600 + n, { profileId: pid, name: name, cell: CITY, pos: [20000 + 60 * n, -8000, -3500] }); }
const YSOLDA = person(0, 1000, 'Ysolda'), VILKAS = person(1, 1002, 'Vilkas'), AELA = person(2, 1003, 'Aela'), SAM = person(3, 1009, 'Sam');
const ALL = [YSOLDA, VILKAS, AELA, SAM];
w.give(YSOLDA, GOLD, 1000);

yes('P0 the whole gamemode loads over the stand-in', w.boot());
if (!w.loaded()) { t.done(w); }
ALL.forEach(w.arrive);
w.run(30000);

function gold(a) { return w.count(a, GOLD); }
function total() { return ALL.reduce(function (n, a) { return n + gold(a); }, 0); }
function send(a, row) { w.say(a, '/event-v1 ' + JSON.stringify(row)); w.run(12000); }
function rows(a) { send(a, ['view']); return (w.prop(a, 'thornswoodEventsView') || {}).rows || []; }
function event(a, title) { return rows(a).find(function (e) { return e.title === title; }) || null; }
function press(a, verb, title, more) { const e = event(a, title); if (e) { send(a, [verb, e.id, e.revision].concat(more === undefined ? [] : [more])); } }
function heard(a, re) { return w.heard(a).filter(function (l) { return re.test(l); }).length; }
function form(title, extra) {
  return Object.assign({ title: title, place: 'The market', details: 'Bring a bow.', when: w.now() + 2 * HOUR, until: w.now() + 3 * HOUR, gold: 50, places: 2 }, extra);
}
w.say(YSOLDA, '/group-v1 ' + JSON.stringify(['found', 'business', 'The Bee']));
const BEE = 'book:' + ((w.readPrivate('books.json').books[0] || {}).id);

// ------------------------------------------------------- A. sending one in --
const had = { ysolda: gold(YSOLDA), vilkas: gold(VILKAS), aela: gold(AELA), all: total() };
send(VILKAS, ['create', form('Vilkas\'s fight', { group: BEE, only: false })]);
yes('A1 Vilkas leads no group and cannot put one on', heard(VILKAS, /^Your role may not make events for that group/) === 1 && gold(VILKAS) === had.vilkas);
send(YSOLDA, ['create', form('Archery at the Bee', { group: BEE, only: false })]);
yes('A2 Ysolda\'s own gold leaves her pack for both places (' + (gold(YSOLDA) - had.ysolda) + ')', gold(YSOLDA) === had.ysolda - 100);
yes('A2 it waits for staff, and she is told what is held', (event(YSOLDA, 'Archery at the Bee') || {}).state === 'pending' && heard(YSOLDA, /100 gold is held for it/) === 1);
const purse = w.box().__thornswoodPurse.view(YSOLDA)[0] || {};
yes('A3 her purse says what it was for (' + JSON.stringify(purse) + ')', purse.what === 'Event' && purse.with === 'Archery at the Bee' && purse.gold === -100);
yes('A4 Vilkas does not see it before it is approved', event(VILKAS, 'Archery at the Bee') === null);
press(YSOLDA, 'approve', 'Archery at the Bee');
yes('A5 Ysolda cannot approve her own', event(YSOLDA, 'Archery at the Bee').state === 'pending');
press(SAM, 'approve', 'Archery at the Bee');
yes('A5 Sam, a Gamemaster, can, and now Vilkas sees it', (event(VILKAS, 'Archery at the Bee') || {}).state === 'open');

// --------------------------------------------------------------- B. the pay --
press(VILKAS, 'signup', 'Archery at the Bee');
press(AELA, 'signup', 'Archery at the Bee');
yes('B1 both places are taken, and nobody but staff sees by whom', event(VILKAS, 'Archery at the Bee').count === 2 &&
    !event(VILKAS, 'Archery at the Bee').members && event(SAM, 'Archery at the Bee').members.length === 2);
w.leave(AELA);
w.run(3000);
press(SAM, 'start', 'Archery at the Bee');
press(SAM, 'reward', 'Archery at the Bee', [[1002, 1], [1003, 2]]);
yes('B2 Vilkas is paid at once (' + (gold(VILKAS) - had.vilkas) + ')', gold(VILKAS) === had.vilkas + 50 && heard(VILKAS, /^You have 50 gold from Archery at the Bee/) === 1);
yes('B2 Aela, who is away, is not yet', gold(AELA) === had.aela);

// -------------------------------------------------------------- C. restart --
yes('C1 the server restarts and the gamemode loads again', w.restart().loaded);
ALL.forEach(w.arrive);
w.run(30000);
yes('C2 Aela is paid when she is back (' + (gold(AELA) - had.aela) + ')', gold(AELA) === had.aela + 50);
yes('C2 and Vilkas not a second time', gold(VILKAS) === had.vilkas + 50);
yes('C3 every coin of it was Ysolda\'s (' + (total() - had.all) + ')', total() === had.all);
w.run(60000);
yes('C4 nothing more is paid a minute later', gold(AELA) === had.aela + 50 && gold(VILKAS) === had.vilkas + 50 && total() === had.all);

// ------------------------------------------------------------ D. cancelled --
send(YSOLDA, ['create', form('A quiet evening', { group: BEE, only: false, places: 4 })]);
yes('D1 the gold for four places is held (' + (gold(YSOLDA) - had.ysolda) + ')', gold(YSOLDA) === had.ysolda - 300);
press(YSOLDA, 'cancel', 'A quiet evening');
yes('D2 and all of it comes back when she cancels', gold(YSOLDA) === had.ysolda - 100 && heard(YSOLDA, /came back to you from A quiet evening/) === 1);

// ------------------------------------------------------------ E. staff's own --
const sam = gold(SAM);
send(SAM, ['create', form('The Jarl\'s hunt', { staff: true, gold: 30 })]);
yes('E1 an event of staff\'s own is up at once and takes nothing from Sam', (event(VILKAS, 'The Jarl\'s hunt') || {}).state === 'open' && gold(SAM) === sam);
press(VILKAS, 'signup', 'The Jarl\'s hunt');
press(SAM, 'start', 'The Jarl\'s hunt');
press(SAM, 'reward', 'The Jarl\'s hunt', [[1002, 0]]);
yes('E2 its gold is new, and only what was given (' + (total() - had.all) + ')', gold(VILKAS) === had.vilkas + 80 && total() === had.all + 30 && gold(SAM) === sam);

// ------------------------------------------------------------- Z. clean --
yes('Z no handler threw and nothing the engine would refuse was done (' + w.faults.slice(0, 3).join(' | ') + ')', w.faults.length === 0);
yes('Z no timer threw (' + w.threw.slice(0, 2).join(' | ') + ')', w.threw.length === 0);
t.done(w);
