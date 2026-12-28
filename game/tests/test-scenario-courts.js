'use strict';
/*
  test-scenario-courts.js

  Scenario: systems/offices.md

  Whiterun's court end to end: the WHOLE of game/gamemode.js over the stand-in
  server (tests/stand-in-server.js), every step a message the engine sends. A
  button on the pages is a /group-v1 line, and the pages are what the server
  writes into thornswoodOfficeView. The site is a list of who holds which
  Discord role, and its /api/office changes that list the way the real one
  changes the roles.

  Balgruuf is Jarl of Whiterun. Proventus, Irileth, Farengar and Hrothmar hold
  nothing yet. Nazeem holds Belethor's General Goods and is in no court. Sam
  is staff.

    P  A server from before this: the fares and fees in a drop box are the
       court's now, once.
    A  The seats: the Jarl names a Steward, a Housecarl and a Court wizard, and
       each role follows in Discord. A seat given to somebody else takes it from
       who had it. One title a person. Thanes are several, and no role. Nobody
       but the Jarl and staff names anybody.
    B  The guards: added with a rank, on shift by their own button, counted, and
       off shift when they leave the world. Online says who is on shift.
    C  Gold with no chest yet: a notice's fee, a fare and the pages show it
       waiting, and nothing is lost.
    D  The coffer: only a chest of the Jarl's hall. What waited goes in, once,
       and the Steward pays it out there.
    E  Taxes: nothing until the Jarl sets one, inside what staff allow. Only the
       Jarl sets them. Limits staff change bring a rate inside.
    F  A week of a claimed building adds up as owed, is paid at the drop box
       and lands in the coffer. Not paid, it stays owed.
    G  Fares set by the Steward, and put back.
    H  A proclamation on the hold's board, up for 7 days, and one taken down.
       The court's own notes, and its board in the hall.
    I  A restart: seats, ranks, taxes, gold and what is owed are as they were,
       and the coffer is not filled twice. The shift ended.
    J  Somebody outside is sent no court, and staff are sent all of them.
       An event of the court's: who makes one, who pays and who is told whose it is.
    K  The register cannot be saved: nothing changes and it says so.
    L  A deleted character's title and rank go with them, and the rest stay.
    Z  No handler threw, no engine call the engine does not have was made, and
       no timer threw.

  Read only, apart from its temp folders, which it removes.

      node game\tests\test-scenario-courts.js
*/
const standIn = require('../../tests/stand-in-server.js');
const { attachScenarioReservation } = require('../../tests/fixtures/pack-first');
const t = standIn.checks();
const yes = t.yes;

const DAY = 24 * 60 * 60 * 1000;
const START = Date.UTC(2026, 11, 22, 18, 0, 0);
const ROLE = { jarl: 'Jarl of Whiterun', court: 'Whiterun Court', steward: 'Steward of Whiterun', guard: 'Guard of Whiterun' };
const PEOPLE = {
  1001: { name: 'Balgruuf', offices: { jarl: ['whiterun'] } }, 1002: { name: 'Proventus' }, 1003: { name: 'Irileth' },
  1004: { name: 'Farengar' }, 1005: { name: 'Hrothmar' }, 1006: { name: 'Nazeem' }, 1009: { name: 'Sam' },
  1010: { name: 'Lleril', offices: { jarl: ['ravenrock'] } }
};
let asked = [], down = false;
function site(where, body) {
  if (down) { return null; }
  if (where === '/api/allowed') { return allowed(); }
  if (where === '/api/office') {
    asked.push((body.give ? '+' : '-') + body.office + ' ' + body.who);
    const o = PEOPLE[body.who].offices || (PEOPLE[body.who].offices = {});
    o[body.office] = (o[body.office] || []).filter(function (h) { return h !== body.hold; }).concat(body.give ? [body.hold] : []);
    return { ok: true, said: PEOPLE[body.who].name + (body.give ? ' holds ' : ' no longer holds ') + ROLE[body.office] + '.' };
  }
  return { ok: false, said: 'no such route' };
}
function allowed() {
  const offices = {}, accounts = {};
  Object.keys(PEOPLE).forEach(function (p) {
    accounts[p] = 'acct-' + PEOPLE[p].name;
    const o = PEOPLE[p].offices || {}, held = {};
    ['jarl', 'court', 'steward', 'guard'].forEach(function (k) { if ((o[k] || []).length) { held[k] = o[k].slice(); } });
    if (Object.keys(held).length) { offices[p] = held; }
  });
  return { profiles: Object.keys(PEOPLE).map(Number), people: Object.keys(PEOPLE).map(function (p) {
    return { id: 'acct-' + PEOPLE[p].name, name: PEOPLE[p].name, profiles: [Number(p)], slots: 3, roles: p === '1009' ? ['Gamemaster'] : [], roleCheckedAt: w.now() };
  }), bans: [], accounts: accounts, offices: offices, staffRoleProfiles: [1009] };
}
const SHOP = '165b3:Skyrim.esm';                 // Belethor's General Goods
const w = standIn.world({ name: 'courts', start: START, site: site, settings: { thornswoodAdmins: [1009] }, files: {
  'private/property.json': { claims: { [SHOP]: { by: 1006, name: 'Nazeem', at: START - 3 * DAY, touched: START - DAY, locked: false } },
    // What a box held before the coffers, and somebody's own gold beside it.
    dropbox: { riften: { items: [
      { n: 1, kind: 'fare', baseId: 0xf, count: 14, what: 'Gold', by: 0, name: 'Carriage and ferry fares', at: START - DAY },
      { n: 2, kind: 'board-fee', baseId: 0xf, count: 10, what: 'Gold', by: 0, name: 'Board fees', at: START - DAY },
      { n: 3, kind: 'gold', baseId: 0xf, count: 5, what: 'Gold', by: 1006, name: 'Nazeem', at: START - DAY }], log: [] } } },
  'private/ride-rules.json': { fares: { within: 10, between: 20, ferry: 9, crossing: 40 },
    shares: { within: [33, 33, 34], between: [33, 33, 34], ferry: [33, 33, 34], crossing: [33, 33, 34] }, holds: { riften: [11, 21] }, stopped: {} }
} });
w.writePrivate('allowed.json', allowed());

const HALL = '165a3:Skyrim.esm', CITY = '1a26f:Skyrim.esm', GOLD = 0xf;
const CHEST_BASE = '1a6f3:Skyrim.esm', CHEST_DESC = 'f3a01:Skyrim.esm', STREET_DESC = 'f3a02:Skyrim.esm';
w.record(CHEST_BASE, 'CONT');
[CHEST_DESC, STREET_DESC].forEach(function (d) { w.record(d, 'REFR'); });
// Whiterun's board, with the chopping block it stands by (BOARD_SITES).
w.record('593b:Thornswood-Content.esp', 'ACTI');
w.record('154d0:Thornswood-Content.esp', 'CONT');
w.ref(w.idOf('cdd7a:Skyrim.esm'), { base: '1a2b3:Skyrim.esm', cell: CITY, pos: [23689, -7891, -3494] });
const CHEST = w.ref(w.idOf(CHEST_DESC), { base: CHEST_BASE, cell: HALL, pos: [0, 0, 0] });
w.ref(w.idOf(STREET_DESC), { base: CHEST_BASE, cell: CITY, pos: [9000, 0, 0] });
const purse = function (n) { return { inventory: { entries: [{ baseId: GOLD, count: n }] } }; };
const ids = {};
Object.keys(PEOPLE).forEach(function (p, i) {
  ids[PEOPLE[p].name] = w.person(0xff001700 + i, Object.assign({ profileId: Number(p), name: PEOPLE[p].name, cell: HALL, pos: [60 + 20 * i, 0, 0] }, purse(500)));
});
const { Balgruuf: JARL, Proventus: PRO, Irileth: IRI, Farengar: FAR, Hrothmar: HRO, Nazeem: NAZ, Sam: SAM } = ids;
let ALL = Object.values(ids);
function fed() { ALL.forEach(function (a) { w.row(a).thornswoodNeeds = { food: 90, drink: 90, rest: 90, temp: 50, at: w.now() }; }); }
fed();
yes('P0 the whole gamemode loads over the stand-in', w.boot());
if (!w.loaded()) { t.done(w); }
attachScenarioReservation(w);
ALL.forEach(w.arrive);
w.run(30000);

const KEY = 'court:whiterun';
const P = () => w.box().__thornswoodProperty;
const riften = function () { return [P().courtMoney('riften').waiting, ((P().dropbox().riften || {}).items || []).map(function (x) { return x.kind; }).join()]; };
yes('P1 the fares and fees in Riften\'s box are its court\'s now, and Nazeem\'s gold is still his (' + JSON.stringify(riften()) + ')',
    JSON.stringify(riften()) === '[24,"gold"]' && w.readPrivate('property.json').courtBook.holds.riften.total === 24);
yes('P2 a hold\'s own fares from before have the ferry fare it paid',
    JSON.stringify(w.box().__thornswoodCarriages.holdFares('riften').fares) === '[11,21,9]');
let LAST = '';
function send(a) {
  const before = w.heard(a).length;
  w.say(a, '/group-v1 ' + JSON.stringify(Array.prototype.slice.call(arguments, 1)));
  w.run(100);
  return (LAST = w.heardSince(a, before).join(' '));
}
/* Puts what this person carries down there (#10727), and what they were told. */
function putDown(a, pos, angle) {
  const before = w.heard(a).length, thing = w.prop(a, 'thornswoodPlacing');
  w.say(a, '/place-v1 put ' + (thing && thing.id) + ' ' + pos.join(' ') + ' ' + angle);
  w.run(100);
  return w.heardSince(a, before).join(' ');
}
function view(a) { w.run(6000); return w.prop(a, 'thornswoodOfficeView') || { rows: [], can: {} }; }
function row(a, staff) { return view(a).rows.find(function (r) { return r.key === KEY && !!r.staff === !!staff; }) || {}; }
function gold(id) { return w.count(id, GOLD); }
function seat(r, name) { return ((r.seats || []).find(function (s) { return s.seat === name; }) || { held: [] }).held.map(function (h) { return h.name; }).join(', '); }
function roles(p) { const o = PEOPLE[p].offices || {}; return Object.keys(o).filter(function (k) { return o[k].length; }).join(' '); }
function court() { return w.readPrivate('courts.json') || { holds: {}, shifts: {} }; }

// ------------------------------------------------------------ A. seats --
w.say(JARL, '/office hold jarl whiterun');
let r = row(JARL);
yes('A0 the Jarl has the court (' + r.name + ', ' + r.kind + ', ' + r.town + ', ' + r.role + ')',
    r.name === 'Whiterun Court' && r.kind === 'hold' && r.town === 'Dragonsreach' && r.role === 'Jarl' && seat(r, 'jarl') === 'Balgruuf' && r.names === true);
yes('A0 and nobody else yet', !row(PRO).key && r.seats.map(function (s) { return s.seat; }).join() === 'jarl,steward,housecarl,wizard,thane');
w.say(ids.Lleril, '/office hold jarl ravenrock');
const rock = view(ids.Lleril).rows.find(function (x) { return x.key === 'court:ravenrock'; }) || {};
yes('A0 Raven Rock\'s court has a Councilor and no Jarl (' + rock.role + ')', rock.role === 'Councilor' &&
    (rock.seats || []).filter(function (s) { return s.seat === 'jarl'; }).map(function (s) { return s.label + ' ' + s.held.map(function (h) { return h.name; }).join(); }).join() === 'Councilor Lleril');
send(JARL, 'seat', KEY, 'steward', 1002);
yes('A1 Proventus is Steward, and the role follows (' + LAST + ')', seat(row(JARL), 'steward') === 'Proventus' && roles(1002) === 'steward' && P().isStewardOf(1002, 'whiterun'));
send(JARL, 'seat', KEY, 'steward', 1004);
yes('A2 the seat given to Farengar is taken from Proventus (' + asked.join(', ') + ')',
    seat(row(JARL), 'steward') === 'Farengar' && roles(1002) === '' && roles(1004) === 'steward' && !P().isStewardOf(1002, 'whiterun'));
send(JARL, 'seat', KEY, 'steward', 1002);
send(JARL, 'seat', KEY, 'housecarl', 1003);
send(JARL, 'seat', KEY, 'wizard', 1004);
r = row(JARL);
yes('A3 a Housecarl and a Court wizard, both with the Court role (' + seat(r, 'housecarl') + ', ' + seat(r, 'wizard') + ')',
    seat(r, 'steward') === 'Proventus' && seat(r, 'housecarl') === 'Irileth' && seat(r, 'wizard') === 'Farengar' && roles(1003) === 'court' && roles(1004) === 'court');
yes('A3 the Housecarl\'s pages say so', row(IRI).role === 'Housecarl' && Array.isArray(row(IRI).seats) && !row(IRI).names);
send(JARL, 'seat', KEY, 'housecarl', 1004);
r = row(JARL);
yes('A4 one title a person: Farengar as Housecarl leaves the wizard\'s seat empty and Irileth out (' + seat(r, 'housecarl') + '; ' + seat(r, 'wizard') + ')',
    seat(r, 'housecarl') === 'Farengar' && seat(r, 'wizard') === '' && roles(1003) === '');
send(JARL, 'seat', KEY, 'housecarl', 1003);
send(JARL, 'seat', KEY, 'wizard', 1004);
send(JARL, 'seat', KEY, 'thane', 1006); send(JARL, 'seat', KEY, 'thane', 1002);
r = row(JARL);
yes('A5 two Thanes, with no role and no place in the court (' + seat(r, 'thane') + ')', seat(r, 'thane') === 'Nazeem, Proventus' && roles(1006) === '' && !row(NAZ).key);
send(JARL, 'unseat', KEY, 'thane', 1002);
yes('A6 one of them is taken back (' + LAST + ')', seat(row(JARL), 'thane') === 'Nazeem' && LAST === 'Proventus is no longer Thane of Whiterun.');
yes('A7 the Housecarl names nobody (' + send(IRI, 'seat', KEY, 'thane', 1005) + ')', LAST === 'Only the Jarl or staff name the court.');
yes('A7 nor does somebody in no court (' + send(NAZ, 'seat', KEY, 'steward', 1006) + ')', LAST === 'You are not in that group.');
send(SAM, 'seat', KEY, 'thane', 1005);
yes('A8 staff do (' + LAST + ')', seat(row(JARL), 'thane') === 'Nazeem, Hrothmar');
send(SAM, 'unseat', KEY, 'thane', 1005);
yes('A9 somebody not in the world is named to nothing', send(JARL, 'seat', KEY, 'steward', 4242) === 'They are not in the world.');

// ----------------------------------------------------------- B. guards --
send(JARL, 'guard', KEY, 1005);
r = row(JARL);
yes('B1 Hrothmar is a guard, a Recruit first (' + JSON.stringify(r.guards) + ')', r.guards.length === 1 && r.guards[0].rank === 'Recruit' && r.guards[0].since === 0 && roles(1005) === 'guard');
send(JARL, 'rank', KEY, 1005, 'Captain');
yes('B2 and a Captain now', row(JARL).guards[0].rank === 'Captain');
yes('B2 which is the Jarl\'s to say', send(HRO, 'rank', KEY, 1005, 'Guard') === 'Only the Jarl or staff set a guard\'s rank.' && row(JARL).guards[0].rank === 'Captain');
yes('B3 the Steward is no guard and goes on no shift', send(PRO, 'shift', KEY, true) === 'Only a guard of this hold goes on shift.');
send(HRO, 'shift', KEY, true);
r = row(HRO);
yes('B4 Hrothmar is on shift', r.onGuard === true && r.guards[0].since > 0);
const online = w.box().__thornswoodCourts;
yes('B4 and the server says for which hold', online.onShift(1005) === 'whiterun' && online.onShift(1002) === '');
w.run(3600000 + 60000); fed();
yes('B5 an hour later it says 1 h', row(JARL).guards[0].hours === 1);
w.leave(HRO); w.run(10000);
r = row(JARL);
yes('B6 leaving the world ends the shift, and the hours stay', r.guards.length === 1 && r.guards[0].since === 0 && r.guards[0].hours === 1 && online.onShift(1005) === '');
w.arrive(HRO); w.run(6000);
send(HRO, 'shift', KEY, true); send(HRO, 'shift', KEY, false);
yes('B7 End shift ends it', row(HRO).guards[0].since === 0);
r = row(HRO);
yes('B8 a guard sees the seats and guards, and no gold, taxes or notes', Array.isArray(r.seats) && !r.taxes && !r.coffer && !r.income && !r.proclaims);

// ------------------------------------------------------ C. gold waiting --
const b = P().boards().whiterun, boardAt = w.row(b.ref);
function toBoard(a) { w.moveTo(a, boardAt.worldOrCellDesc, [boardAt.pos[0] + 100, boardAt.pos[1], boardAt.pos[2]]); }
toBoard(NAZ);
let g0 = gold(NAZ);
w.say(NAZ, '/notice Lost cat::Grey, answers to Whiskers'); w.run(3000);
r = row(PRO);
yes('C1 a notice costs Nazeem 20 and the court\'s 10 wait for a chest (' + JSON.stringify(r.income) + ')',
    gold(NAZ) === g0 - 20 && !r.coffer && r.income.waiting === 10 && r.income.tiles[1][1] === 10 && r.income.rows[0].what === 'Notice on the Whiterun board');
yes('C1 and nothing of it is in the drop box', !((P().dropbox().whiterun || {}).items || []).length);

// ---------------------------------------------------------- D. coffer --
w.moveTo(PRO, CITY, [9060, 0, 0]);
yes('D1 a chest in the street is not the court\'s (' + send(PRO, 'chest', KEY) + ')', LAST === 'A court\'s coffer is one of the chests that belong to its hall.');
w.moveTo(PRO, HALL, [60, 0, 0]);
yes('D2 the Housecarl does not choose it (' + send(IRI, 'chest', KEY) + ')', LAST === 'You do not choose this coffer.');
yes('D3 the Steward does, in the hall (' + send(PRO, 'chest', KEY) + ')', /^The coffer is a chest in Dragonsreach/.test(LAST));
w.run(10000);
r = row(PRO);
yes('D4 the 10 gold is in the chest and on the page (' + gold(CHEST) + ', ' + JSON.stringify(r.coffer && r.coffer.history) + ')',
    gold(CHEST) === 10 && r.coffer.gold === 10 && r.income.waiting === 0 && r.coffer.history[0].what === 'Notice on the Whiterun board' && r.coffer.takes);
w.run(60000);
yes('D4 once', gold(CHEST) === 10);
send(PRO, 'payin', KEY, 100);
yes('D5 the Steward pays in, and pays a guard there', gold(CHEST) === 110 && send(PRO, 'payout', KEY, 1005, 30) === '' && gold(CHEST) === 80 && gold(HRO) === 530);
yes('D6 the Housecarl may not take gold (' + send(IRI, 'takeout', KEY, 5) + ')', gold(CHEST) === 80);
w.run(20000);
yes('D7 gold taken out is not put back', gold(CHEST) === 80);

// ----------------------------------------------------------- E. taxes --
r = row(JARL);
yes('E1 every tax starts at nothing, inside what staff allow (' + JSON.stringify(r.taxes.limits) + ')',
    Object.values(r.taxes.rates).join() === '0,0,0,0' && JSON.stringify(r.taxes.limits) === '{"stalls":[0,20],"guild":[0,10],"building":[0,50],"farm":[0,50]}' && r.taxes.set === true);
const SOUGHT = { stalls: 10, guild: 5, building: 25, farm: 0 };
yes('E2 the Steward does not set them (' + send(PRO, 'taxes', KEY, SOUGHT) + ')', LAST === 'Only the Jarl sets the taxes.' && row(PRO).taxes.set === false);
yes('E3 nor more than staff allow', send(JARL, 'taxes', KEY, Object.assign({}, SOUGHT, { stalls: 21 })) === 'A tax is a whole number inside the limits staff set.');
yes('E4 the Jarl does', send(JARL, 'taxes', KEY, SOUGHT) === 'The taxes are set.' && online.rate('whiterun', 'stalls') === 10 && online.rate('riften', 'stalls') === 0);
const limits = { stalls: [0, 8], guild: [0, 10], building: [0, 50] };
w.say(SAM, '/menustaff fees ' + encodeURIComponent(JSON.stringify(['taxes', online.limits(), limits]))); w.run(100);
yes('E5 staff bring the stalls down to 8 at most, and Whiterun\'s with it', online.rate('whiterun', 'stalls') === 8 && row(JARL).taxes.limits.stalls[1] === 8);
w.say(NAZ, '/menustaff fees ' + encodeURIComponent(JSON.stringify(['taxes', limits, { stalls: [0, 90], guild: [0, 10], building: [0, 50] }]))); w.run(100);
yes('E6 which nobody else does', online.limits().stalls[1] === 8);

// ----------------------------------------------------- F. a week's tax --
/* A week goes by for the claims: the server stops, and their clocks in its register are a week older. */
function weekLater() {
  const reg = w.readPrivate('property.json');
  Object.values(reg.courtBook.clocks).forEach(function (c) { c.since -= 7 * DAY; });
  w.writePrivate('property.json', reg);
}
function restart(change) {
  const res = w.restart(change);
  attachScenarioReservation(w);
  ALL.forEach(w.arrive);
  fed();
  w.run(65000);
  return res.loaded;
}
function owed() { return (row(JARL).taxes.owed[0] || {}).gold || 0; }
function skills(a) { return w.prop(a, 'thornswoodSkillsView') || {}; }
yes('F1 Nazeem owes nothing in the first week', owed() === 0 && P().taxesOf(1006).length === 0);
w.run(65000);
weekLater();
yes('F2 a week on, he owes 25 for his building (' + (restart(), owed()) + ')', owed() === 25 && JSON.stringify(P().taxesOf(1006)) === '[{"hold":"whiterun","where":"Whiterun","owed":25}]');
yes('F2 and nobody else does', row(JARL).taxes.owed.length === 1);
toBoard(NAZ);
g0 = gold(NAZ);
let c0 = gold(CHEST);
w.activate(P().boards().whiterun.boxRef, NAZ);
w.say(NAZ, '/dropbox gold 10'); w.run(10000);
yes('F3 he puts 10 in the drop box: 15 still owed, and the 10 is in the coffer (' + owed() + ', ' + (gold(CHEST) - c0) + ')',
    gold(NAZ) === g0 - 10 && owed() === 15 && gold(CHEST) === c0 + 10 && !((P().dropbox().whiterun || {}).items || []).length);
yes('F3 the history says whose (' + row(PRO).coffer.history[0].what + ')', row(PRO).coffer.history[0].what === 'Weekly tax, Nazeem' && row(PRO).income.tiles[2][1] === 10);
w.say(NAZ, '/dropbox gold 40'); w.run(10000);
const left = ((P().dropbox().whiterun || {}).items || []);
yes('F4 40 more pays the 15, and the other 25 is his gift in the box (' + JSON.stringify(left.map(function (x) { return [x.kind, x.count]; })) + ')',
    owed() === 0 && gold(CHEST) === c0 + 25 && left.length === 1 && left[0].count === 25);

// ------------------------------------------------------------ G. fares --
r = row(PRO);
yes('G1 the Steward sees the three fares and the staff default (' + JSON.stringify(r.taxes.fares) + ')',
    r.taxes.fares.set === true && r.taxes.fares.now.join() === r.taxes.fares.usual.join() && r.taxes.fares.now.length === 3);
yes('G2 and sets them', send(PRO, 'fares', KEY, [12, 30, 14]) === 'The fares are set.' && row(PRO).taxes.fares.now.join() === '12,30,14');
yes('G3 the Housecarl does not', send(IRI, 'fares', KEY, [1, 1, 1]) === 'Only the Jarl and the Steward set the fares.' && row(PRO).taxes.fares.now.join() === '12,30,14');
yes('G4 nothing, half a coin or a word is not a fare', [[0, 1, 1], [1.5, 1, 1], ['a', 1, 1], [1, 1]].every(function (f) {
  return send(PRO, 'fares', KEY, f) === 'A fare is a whole number of gold, 1 or more.'; }));

// ---------------------------------------------------- H. proclamations --
yes('H1 the Court wizard posts one for 7 days', send(FAR, 'proclaim', KEY, 'By order of the Jarl', 'No weapons drawn in the market.', 7) === 'The proclamation is on the board.');
send(JARL, 'proclaim', KEY, 'Tax', 'Stalls pay a share to the hold.', 0);
r = row(JARL);
yes('H2 both are on the Board page, the newest first (' + JSON.stringify(r.posts.map(function (p) { return [p.title, p.until ? Math.round((p.until - p.at) / DAY) : 0]; })) + ')',
    r.posts.length === 2 && r.posts[0].title === 'Tax' && r.posts[0].until === 0 && Math.round((r.posts[1].until - r.posts[1].at) / DAY) === 7);
yes('H2 each says who wrote it (' + r.posts.map(function (p) { return p.by; }).join(', ') + ')', r.posts.every(function (p) { return p.by && p.by !== 'somebody'; }) && r.posts[0].by !== r.posts[1].by);
yes('H2 and on the hold\'s board in the court\'s name', P().notices().whiterun.filter(function (n) { return n.office && n.name === 'Whiterun Court' && !n.down; }).length === 2);
yes('H3 a guard posts none', send(HRO, 'proclaim', KEY, 'A', 'B', 0) === 'Only the court sets proclamations.');
send(IRI, 'takedown', KEY, r.posts[1].at);
yes('H4 the Housecarl takes the first down (' + LAST + ')', row(JARL).posts.length === 1 && row(JARL).posts[0].title === 'Tax');
send(PRO, 'pin', KEY, 'Watch', 'Two at the gate tonight.', false);
yes('H5 the court has its own notes too, which the guards do not read', row(JARL).notes.length === 1);
w.moveTo(PRO, CITY, [9060, 0, 0]);
const from = w.said.length;
w.say(PRO, '/f The Jarl sits at noon.');
const courtLines = w.said.slice(from).filter(function (l) { return l.channel === 'faction'; });
yes('H5 /f is the court\'s chat too, for those who read it (' + courtLines.map(function (l) { return l.profileId; }).sort().join() + ')',
    courtLines.some(function (l) { return l.profileId === 1001; }) && !courtLines.some(function (l) { return l.profileId === 1006; }) &&
    courtLines.every(function (l) { return / The Jarl sits at noon\.$/.test(l.text) && l.text.indexOf('[Whiterun Court] ') === 0; }) &&
    row(JARL).chat.pop().text === 'The Jarl sits at noon.');
yes('H6 its board in the hall goes up only in the hall (' + send(PRO, 'hang', KEY) + ')', LAST === 'Stand in the hall, where the board should be.');
w.moveTo(PRO, HALL, [60, 0, 0]);
yes('H6 and stands where it is put down (' + send(PRO, 'hang', KEY) + putDown(PRO, [90, 0, 0], 0) + ')', row(PRO).hallBoard.up);
yes('H7 a guard does not take it down (' + send(HRO, 'unhang', KEY) + ')', LAST === 'Your role may not take that down.' && row(PRO).hallBoard.up);
yes('H8 a court has no logo picture to send (' + send(JARL, 'logo', KEY) + ')', LAST === 'Your role may not change the name and look.' && !row(JARL).logo);

// ---------------------------------------------------------- I. restart --
send(HRO, 'shift', KEY, true);
c0 = gold(CHEST);
const was = row(JARL);
yes('I1 the server restarts', restart());
r = row(JARL);
yes('I2 the seats, the rank, the taxes and the fares are as they were', JSON.stringify([r.seats, r.guards[0].rank, r.taxes.rates, r.taxes.fares.now]) ===
    JSON.stringify([was.seats, 'Captain', was.taxes.rates, [12, 30, 14]]));
yes('I2 and Riften\'s 24 is still 24 (' + JSON.stringify(riften()) + ')', JSON.stringify(riften()) === '[24,"gold"]');
yes('I3 the shift ended with the server', r.guards[0].since === 0);
yes('I4 the coffer holds what it held (' + c0 + ', ' + gold(CHEST) + ')', gold(CHEST) === c0);

// ------------------------------------------------------------- J. who --
yes('J1 Nazeem, a Thane, is sent no court', !view(NAZ).rows.length);
const all = view(SAM).rows.filter(function (x) { return x.staff && /^court:/.test(x.key); });
yes('J2 staff are sent all ten (' + all.length + ')', all.length === Object.keys(P().HOLD_TOWN).length && all.every(function (x) { return x.names && Array.isArray(x.seats); }));
yes('J3 and take no gold', send(SAM, 'takeout', KEY, 1) === 'Your role may not take gold from this coffer.' && gold(CHEST) === c0);

// A court makes events like any group, and pays for them (docs/systems/events.md).
function event(a) { w.say(a, '/event-v1 ' + JSON.stringify(Array.prototype.slice.call(arguments, 1))); return (LAST = w.heard(a).slice(-1)[0]); }
function events(a) { event(a, 'view'); return (w.prop(a, 'thornswoodEventsView') || { rows: [] }).rows; }
function feast(a, title, only) {
  return event(a, 'create', { group: KEY, only: only, title: title, place: 'Dragonsreach', details: 'Meat and mead.', when: w.now() + 7200000, until: w.now() + 14400000, gold: only ? 0 : 10, places: only ? 80 : 3 });
}
yes('J4 a guard and a Thane make no event for the court', feast(HRO, 'Drill', true) === 'Your role may not make events for that group.' && feast(NAZ, 'Drill', true) === LAST);
g0 = gold(PRO);
feast(PRO, 'War council', true); feast(PRO, 'Harvest feast', false); w.run(3000);
yes('J5 the Steward makes two, and pays the 30 gold of the one with a reward (' + LAST + ', ' + (g0 - gold(PRO)) + ')', g0 - gold(PRO) === 30 && gold(CHEST) === c0);
events(SAM).filter(function (e) { return e.state === 'pending'; }).forEach(function (e) { event(SAM, 'approve', e.id, e.revision); });
const named = function (a) { return events(a).map(function (e) { return e.title + ' by ' + e.host; }).sort().join(', '); };
yes('J6 a guard has both, by the court (' + named(HRO) + ')', named(HRO) === 'Harvest feast by Whiterun Court, War council by Whiterun Court');
yes('J6 and somebody outside it has the open one, by the one who sent it in (' + named(NAZ) + ')', named(NAZ) === 'Harvest feast by Proventus');
const feastRow = events(PRO).find(function (e) { return e.title === 'Harvest feast'; });
event(JARL, 'cancel', feastRow.id, feastRow.revision); w.run(3000);
yes('J7 the Jarl calls it off, and the Steward has the 30 gold back (' + LAST + ')', LAST === 'Cancelled.' && gold(PRO) === g0);

// ----------------------------------------------------- K. cannot save --
const mp = w.mp(), write = mp.writeFileWhole;
mp.writeFileWhole = function (file) { if (/courts\.json$/.test(String(file))) { throw new Error('the disk is full'); } return write.apply(mp, arguments); };
yes('K1 the register cannot be saved: the rank stays, and it says so (' + send(JARL, 'rank', KEY, 1005, 'Recruit') + ')',
    LAST === 'The server could not save that. Nothing changed.' && row(JARL).guards[0].rank === 'Captain');
mp.writeFileWhole = write;
yes('K2 and once it can, it does', send(JARL, 'rank', KEY, 1005, 'Recruit') !== LAST + 'x' && row(JARL).guards[0].rank === 'Recruit');

// ------------------------------------------- L. a deleted character --
const kept = function () { const b = w.readPrivate('courts.json').holds.whiterun; return [Object.keys(b.titles).map(function (t) { return b.titles[t].pid; }), Object.keys(b.ranks).map(Number)]; };
const before = kept();
w.writePrivate('deleted-characters.json', { profiles: [1004, 1005], actors: [], done: {} });
// The two are taken out of the world at this start, so they don't come in.
const gone = ALL.filter(function (a) { return [1004, 1005].indexOf(w.prop(a, 'profileId')) >= 0; });
ALL = ALL.filter(function (a) { return gone.indexOf(a) < 0; });
restart();
yes('L0 the two deleted are out of the world, with every part of the release done', gone.length === 2 &&
    gone.every(function (a) { return !w.mp().hasForm(a); }) && w.logged(/release: every part is done/).length === 1);
yes('L1 the title and the rank go with the two deleted, and the Housecarl stays (' + JSON.stringify([before, kept()]) + ')',
    before[0].indexOf(1004) >= 0 && before[0].indexOf(1003) >= 0 && before[1].indexOf(1005) >= 0 &&
    kept()[0].indexOf(1004) < 0 && kept()[0].indexOf(1003) >= 0 && kept()[1].indexOf(1005) < 0);

yes('Z1 no handler threw (' + JSON.stringify(w.threw.slice(0, 3)) + ')', w.threw.length === 0);
t.done(w);
