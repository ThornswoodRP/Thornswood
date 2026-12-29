'use strict';
/*
  test-scenario-office.js

  Scenario: systems/factions.md

  What every group on the Office pages shares (game/gamemode/office.ts), end
  to end: the WHOLE of game/gamemode.js over the stand-in server
  (tests/stand-in-server.js), every step a message the engine sends. A button
  on the pages is a /group-v1 line, and the pages are what the server writes
  into thornswoodOfficeView. The register on disk is private/office.json.

  Ysolda owns The Bee. Vilkas is a Member, Aela is on Clerk, which may take
  gold and open the storage. Kodlak is in no group. Kodlak also leads the
  Companions later on.

    A  Choosing the chest: not a chest nobody claimed, not one somebody else
       claimed, not by a member. Her own storage becomes the coffer, locked,
       and is no longer her own storage. The chest line says so to a member
       who may open it and nothing to anybody else.
    B  Pay in, Take out and Pay out move real gold, only at the chest, only by
       a role that may, and never more than there is. The history and the
       seven days follow.
    C  By hand, with the chest open: gold put in is written down under the
       member's name; a member whose role may not take gold is refused.
    D  A robbery: the lock is picked, the gold goes, and the history says gold
       is missing and not who took it.
    E  The board: a note by a role that may, on the hall's board unless it says
       not; taken down by its writer or a role that may.
    K  The board in the hall: put up only in the hall, by a role that may pin;
       somebody in no group presses it and reads the notes marked for the hall
       and nothing about whose they are; a note pinned while they read reaches
       them; it moves without a second one; it stands after a restart; and it
       comes down by its button, with the building, and with the group.
    F  Who sees what: somebody in no group is sent no group; a member whose
       role may not see the coffer is sent no balance and no history.
    G  A restart: everything is as it was.
    J  An event: a role that may make them makes one for the group alone,
       staff approve it, members sign up, and nobody outside sees it. One for
       everybody is by its maker to somebody outside the group.
    H  The register cannot be saved: nothing is pinned, and the balance is the
       chest's own all the same.
    I  Disbanding: the gold stays in the chest and the chest is hers again.
    Z  No handler threw, no engine call the engine does not have was made,
       and no timer threw.

  Read only, apart from its temp folders, which it removes.

      node game\tests\test-scenario-office.js
*/
const standIn = require('../../tests/stand-in-server.js');
const t = standIn.checks();
const yes = t.yes;

const HALL = '115c21:WindhelmSSE.esp', START = Date.UTC(2026, 9, 26);
const w = standIn.world({ name: 'office', settings: { thornswoodDevs: [1009] }, files: { 'private/allowed.json': {
  profiles: [1000, 1001, 1002, 1003, 1009],
  accounts: { 1000: 'acct-ysolda', 1001: 'acct-kodlak', 1002: 'acct-vilkas', 1003: 'acct-aela', 1009: 'acct-sam' },
  businessOwnerProfiles: [1000], factionLeaderProfiles: { 'Companions Leader': [1001] }, staffRoleProfiles: [1009],
  people: [{ id: 'acct-sam', name: 'Sam', profiles: [1009], roles: ['Gamemaster'] }]
}, 'private/property.json': { claims: { [HALL]: { by: 1000, name: 'Ysolda', at: START - 86400000, touched: START - 86400000, locked: false } } } } });
const CITY = '1a26f:Skyrim.esm', GOLD = 0xf, HONEY = w.idOf('10394d:Skyrim.esm');
const CHEST_BASE = '1a6f3:Skyrim.esm';
function at(dx, dy) { return [20000 + dx, -8000 + (dy || 0), -3500]; }
w.record(CHEST_BASE, 'CONT');
const CHEST_DESC = 'f3a01:Skyrim.esm', OTHER_DESC = 'f3a02:Skyrim.esm', FREE_DESC = 'f3a03:Skyrim.esm';
[CHEST_DESC, OTHER_DESC, FREE_DESC].forEach(function (d) { w.record(d, 'REFR'); });
const CHEST = w.ref(w.idOf(CHEST_DESC), { base: CHEST_BASE, cell: CITY, pos: at(0) });
const OTHER = w.ref(w.idOf(OTHER_DESC), { base: CHEST_BASE, cell: CITY, pos: at(2000) });
w.ref(w.idOf(FREE_DESC), { base: CHEST_BASE, cell: CITY, pos: at(4000) });
const purse = function (n) { return { inventory: { entries: [{ baseId: GOLD, count: n }] } }; };
const YSOLDA = w.person(0xff001600, Object.assign({ profileId: 1000, name: 'Ysolda', cell: CITY, pos: at(60) }, purse(500)));
const KODLAK = w.person(0xff001601, Object.assign({ profileId: 1001, name: 'Kodlak', cell: CITY, pos: at(2060) }, purse(10)));
const VILKAS = w.person(0xff001602, Object.assign({ profileId: 1002, name: 'Vilkas', cell: CITY, pos: at(120) }, purse(50)));
const AELA = w.person(0xff001603, Object.assign({ profileId: 1003, name: 'Aela', cell: CITY, pos: at(0, 90) }, purse(0)));
const SAM = w.person(0xff001604, Object.assign({ profileId: 1009, name: 'Sam', cell: CITY, pos: at(9000) }, purse(0)));
const ALL = [YSOLDA, KODLAK, VILKAS, AELA, SAM];
ALL.forEach(function (a) { w.row(a).thornswoodNeeds = { food: 90, drink: 90, rest: 90, temp: 50, at: w.now() }; });

yes('P0 the whole gamemode loads over the stand-in', w.boot());
if (!w.loaded()) { t.done(w); }
ALL.forEach(w.arrive);
w.run(30000);

let LAST = '', KEY = '';
function send(a) {
  const before = w.heard(a).length;
  w.say(a, '/group-v1 ' + JSON.stringify(Array.prototype.slice.call(arguments, 1)));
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
function row(a) { return view(a).rows.find(function (r) { return r.key === KEY; }) || {}; }
function gold(id) { return w.count(id, GOLD); }
function lineAt(a, ref) { w.say(a, '/storagelook ' + ref.toString(16)); return w.prop(a, w.box().__thornswoodProperty.STORAGE_LINE_PROPERTY) || {}; }
function locked() { return w.prop(CHEST, 'isLocked') === true; }

send(YSOLDA, 'found', 'business', 'The Bee');
KEY = 'book:' + w.readPrivate('books.json').books[0].id;
[VILKAS, AELA].forEach(function (a) { send(YSOLDA, 'invite', KEY, a.toString(16)); w.say(a, '/yes'); });
send(YSOLDA, 'newrole', KEY, 'Clerk');
send(YSOLDA, 'perms', KEY, 'Clerk', ['Read', 'Speak', 'Gold', 'Storage', 'Coffer', 'Board']);
send(YSOLDA, 'role', KEY, 1003, 'Clerk');
yes('P1 The Bee has its three (' + (row(YSOLDA).people || []).map(function (p) { return p.name + ' ' + p.role; }).join(', ') + ')', (row(YSOLDA).people || []).length === 3);

// --------------------------------------------------------- A. the chest --
const NOT_HERS = 'The coffer is a chest the group\'s owner has claimed, or one of the house\'s own chests in a building they hold.';
yes('A1 a chest nobody has claimed is not the coffer (' + send(YSOLDA, 'chest', KEY) + ')', LAST === NOT_HERS && !row(YSOLDA).coffer);
w.say(KODLAK, '/storage claim ' + OTHER.toString(16));
w.moveTo(YSOLDA, CITY, at(2060));
yes('A2 nor one somebody else claimed (' + send(YSOLDA, 'chest', KEY) + ')', LAST === NOT_HERS);
w.moveTo(YSOLDA, CITY, at(9000));
yes('A3 nor with no chest near (' + send(YSOLDA, 'chest', KEY) + ')', LAST === 'Stand at the chest you want as the coffer.');
w.moveTo(YSOLDA, CITY, at(60));
w.say(YSOLDA, '/storage claim ' + CHEST.toString(16));
yes('A4 she claims the chest as her storage', (w.box().__thornswoodProperty.storageHolder(CHEST_DESC) || {}).by === 1000 && locked());
yes('A5 a member does not choose it (' + send(VILKAS, 'chest', KEY) + ')', LAST === 'You do not choose this coffer.');
yes('A6 the owner does (' + send(YSOLDA, 'chest', KEY) + ')', /^The coffer is a chest in /.test(LAST) && w.readPrivate('office.json').groups[KEY].coffer.desc === CHEST_DESC);
yes('A7 it is locked and no longer her own storage, so she may claim another', locked() && !w.box().__thornswoodProperty.storageHolder(CHEST_DESC));
yes('A8 its line offers the lock to a role that may open the storage (' + lineAt(AELA, CHEST).t + ')',
    lineAt(AELA, CHEST).t === 'The coffer of The Bee, locked.' && lineAt(AELA, CHEST).v === 'unlock');
w.moveTo(KODLAK, CITY, at(60, 60));
yes('A9 and says nothing about it to anybody else', !/coffer|Bee/i.test(JSON.stringify([lineAt(VILKAS, CHEST), lineAt(KODLAK, CHEST)])) &&
    !lineAt(KODLAK, CHEST).x && !lineAt(VILKAS, CHEST).x);
w.say(KODLAK, '/storage claim ' + CHEST.toString(16));
yes('A10 nobody claims it as their storage (' + w.heard(KODLAK).slice(-1)[0] + ')', !w.box().__thornswoodProperty.storageHolder(CHEST_DESC));

// ---------------------------------------------------- B. gold by button --
yes('B1 Ysolda pays 300 in (' + send(YSOLDA, 'payin', KEY, 300) + ')', LAST === '' && gold(CHEST) === 300 && gold(YSOLDA) === 200);
yes('B2 a member may pay in too', send(VILKAS, 'payin', KEY, 20) === '' && gold(CHEST) === 320 && gold(VILKAS) === 30);
yes('B3 but not take out (' + send(VILKAS, 'takeout', KEY, 5) + ')', LAST === 'Your role may not take gold from this coffer.' && gold(CHEST) === 320);
yes('B4 the Clerk may', send(AELA, 'takeout', KEY, 40) === '' && gold(CHEST) === 280 && gold(AELA) === 40);
yes('B5 not more than there is (' + send(AELA, 'takeout', KEY, 281) + ')', LAST === 'There is not that much gold.' && gold(CHEST) === 280 && gold(AELA) === 40);
yes('B6 nor more than they carry (' + send(VILKAS, 'payin', KEY, 31) + ')', LAST === 'There is not that much gold.' && gold(CHEST) === 280);
[0, -5, 1.5, '20', null].forEach(function (n) { send(AELA, 'takeout', KEY, n); send(AELA, 'payin', KEY, n); send(AELA, 'payout', KEY, 1002, n); });
yes('B7 an amount that is not a whole number of gold moves nothing (' + LAST + ')', LAST === 'Say how much gold.' && gold(CHEST) === 280 && gold(AELA) === 40);
yes('B8 the Clerk pays Vilkas 25, who stands there, and he is told', send(AELA, 'payout', KEY, 1002, 25) === '' && gold(CHEST) === 255 && gold(VILKAS) === 55 &&
    w.heard(VILKAS).slice(-1)[0] === 'You are paid 25 gold from The Bee\'s coffer.');
yes('B9 somebody who is not in the group is not paid (' + send(AELA, 'payout', KEY, 1001, 25) + ')', LAST === 'They are not at the coffer.' && gold(CHEST) === 255);
w.moveTo(AELA, CITY, at(9000));
yes('B10 away from the chest nothing moves (' + send(AELA, 'takeout', KEY, 5) + ')', LAST === 'Stand at the coffer.' && gold(CHEST) === 255);
let c = row(AELA).coffer;
yes('B11 and her pages still show the balance and the history, with no chest to press at (' + JSON.stringify(c).slice(0, 110) + ')',
    c.gold === 255 && c.here === false && c.near.length === 0 && c.into === 320 && c.out === 65 &&
    c.history.map(function (h) { return h.what + ' ' + h.who + ' ' + h.gold; }).join(', ') ===
      'Wages Vilkas -25, Taken out Aela -40, Paid in Vilkas 20, Paid in Ysolda 300');
w.moveTo(AELA, CITY, at(0, 90));
yes('B12 a line from somebody in no group moves nothing (' + send(KODLAK, 'takeout', KEY, 5) + ')', LAST === 'You are not in that group.' && gold(CHEST) === 255);

// ------------------------------------------------------ C. gold by hand --
w.say(AELA, '/storage unlock ' + CHEST.toString(16));
yes('C1 the Clerk unlocks it with the lock key (' + w.heard(AELA).slice(-1)[0] + ')', !locked());
w.activate(CHEST, VILKAS);
yes('C2 Vilkas opens it and puts 5 gold in', w.put(CHEST, VILKAS, GOLD, 5).moved && gold(CHEST) === 260);
const no = w.take(CHEST, VILKAS, GOLD, 100);
yes('C3 his role may not take gold, so the take is refused (' + w.heard(VILKAS).slice(-1)[0] + ')', no.sent && !no.allowed && gold(CHEST) === 260);
w.give(CHEST, HONEY, 3);
yes('C4 anything else in it he may take', w.take(CHEST, VILKAS, HONEY, 1).moved);
w.activate(CHEST, VILKAS);
w.activate(CHEST, AELA);
yes('C5 the Clerk takes 10 by hand', w.take(CHEST, AELA, GOLD, 10).moved);
w.activate(CHEST, AELA);
c = row(YSOLDA).coffer;
yes('C6 both are in the history under their names, and the pages count the other things in the chest',
    c.history[0].what === 'Taken out' && c.history[0].who === 'Aela' && c.history[0].gold === -10 &&
    c.history[1].what === 'Paid in' && c.history[1].who === 'Vilkas' && c.history[1].gold === 5 && c.gold === 250 && c.items === 2);
w.say(AELA, '/storage lock ' + CHEST.toString(16));

// --------------------------------------------------------- D. a robbery --
yes('D1 it is locked again, and Kodlak cannot open it', locked() && !w.activate(CHEST, KODLAK).opened);
yes('D2 he picks the lock and it opens', w.pick(CHEST, KODLAK) && w.activate(CHEST, KODLAK).opened);
// A picked lock does not give a member the Gold right, and the right
// to move the chest's other contents is separate from Gold (#9080).
const office = w.box().__thornswoodOffice;
const clerkRights = ['Read', 'Speak', 'Gold', 'Storage', 'Coffer', 'Board'];
send(YSOLDA, 'perms', KEY, 'Clerk', clerkRights.filter(p => p !== 'Gold'));
yes('D2a a storage clerk taking gold through the picked lock robs the group',
    office.robbed(CHEST, AELA, GOLD) === 'The Bee' && !office.robbed(CHEST, AELA, HONEY));
send(YSOLDA, 'perms', KEY, 'Clerk', clerkRights.filter(p => p !== 'Storage'));
yes('D2b a gold clerk can still take gold, not goods, through the picked lock',
    !office.robbed(CHEST, AELA, GOLD) && office.robbed(CHEST, AELA, HONEY) === 'The Bee');
send(YSOLDA, 'perms', KEY, 'Clerk', clerkRights);
yes('D3 he takes 200', w.take(CHEST, KODLAK, GOLD, 200).moved && gold(CHEST) === 50);
w.activate(CHEST, KODLAK);
c = row(YSOLDA).coffer;
yes('D4 the history says gold is missing, and nobody\'s name (' + JSON.stringify(c.history[0]) + ')',
    c.history[0].what === 'Gold missing' && c.history[0].who === '' && c.history[0].gold === -200 && c.gold === 50 &&
    !/Kodlak|1001/.test(JSON.stringify(w.readPrivate('office.json'))));
const thefts = w.logged(/theft: /);
yes('D4 staff\'s log says who robbed The Bee, once, and no member\'s own take is a theft (' + thefts.join(' | ') + ')',
    thefts.length === 1 && /Kodlak.* stole 200 .* from The Bee out of /.test(thefts[0]));
yes('D5 nor to him: his pages have no group in them', view(KODLAK).rows.length === 0);
w.say(AELA, '/storage lock ' + CHEST.toString(16));

// ----------------------------------------------------------- E. the board --
yes('E1 a role without Board pins nothing (' + send(VILKAS, 'pin', KEY, 'Hives', 'Full.', true) + ')', LAST === 'Your role may not pin notes.');
yes('E2 the Clerk pins two, one for members only', send(AELA, 'pin', KEY, 'Hives', 'The north hives are full.', true) === '' &&
    send(AELA, 'pin', KEY, 'Wages', 'Paid on Sundas.', false) === '');
yes('E3 a note needs a title and a text (' + send(AELA, 'pin', KEY, ' ', 'x', true) + ')', LAST === 'A note needs a title and a text.');
let notes = row(VILKAS).notes || [];
yes('E4 every member reads both, the newest first', notes.map(function (n) { return n.title; }).join() === 'Wages,Hives' && notes[0].name === 'Aela');
yes('E6 a member whose role may not pin does not take one down (' + send(VILKAS, 'unpin', KEY, notes[0].id) + ')', LAST === 'Your role may not take that down.');
yes('E7 the Clerk does', send(AELA, 'unpin', KEY, notes[0].id) === '' && (row(VILKAS).notes || []).length === 1);

// ----------------------------------------------- K. the board in the hall --
w.record('593b:Thornswood-Content.esp', 'ACTI');
function shown(a) { return w.prop(a, 'thornswoodHallBoard') || {}; }
function board() { return w.readPrivate('office.json').groups[KEY].board; }
function stands(ref) { return !!w.row(ref); }
const LOOK = { name: 'The Bee', short: '', motto: '', letter: 'B', sigil: 'leaf', colours: ['#d9b25f', '#8a6a34', '#1b1408'], taking: 'invite', hall: HALL };
yes('K1 with no hall picked there is nowhere for it (' + send(AELA, 'hang', KEY) + ')', LAST === 'Pick the hall on Overview first.');
yes('K2 the owner picks the hall (' + send(YSOLDA, 'look', KEY, LOOK) + ')', LAST === 'Saved.');
yes('K3 it goes up only in the hall (' + send(AELA, 'hang', KEY) + ')', LAST === 'Stand in the hall, where the board should be.' && !row(AELA).hallBoard.here);
[AELA, VILKAS, KODLAK].forEach(function (a) { w.moveTo(a, HALL, [100, 0, 0]); });
yes('K4 not by a role that may not pin (' + send(VILKAS, 'hang', KEY) + ')', LAST === 'Your role may not pin notes.' && !row(VILKAS).hallBoard);
yes('K5 the Clerk picks up a new one, and none is up yet (' + send(AELA, 'hang', KEY) + ')', LAST === '' && !!w.prop(AELA, 'thornswoodPlacing') && !row(AELA).hallBoard.up);
yes('K5 it goes up where she puts it down', putDown(AELA, [160, 20, 0], 90) === '' && !w.prop(AELA, 'thornswoodPlacing') && row(AELA).hallBoard.up && row(AELA).hallBoard.here);
const REF = board().ref;
yes('K6 it stands there (' + JSON.stringify([w.prop(REF, 'worldOrCellDesc'), w.prop(REF, 'pos')]) + ')', w.prop(REF, 'worldOrCellDesc') === HALL && w.prop(REF, 'pos')[0] === 160 && w.prop(REF, 'angle')[2] === 90);
w.activate(REF, KODLAK);
yes('K7 anybody who presses it reads the note marked for the hall (' + JSON.stringify(shown(KODLAK)) + ')',
    (shown(KODLAK).notes || []).map(function (n) { return n.title + ' ' + n.name; }).join() === 'Hives Aela');
yes('K8 and nothing about whose board it is', !/Bee|book:/.test(JSON.stringify(shown(KODLAK))));
send(AELA, 'pin', KEY, 'Mead', 'Sold here.', true);
yes('K9 a note pinned while they read reaches them', shown(KODLAK).live === true && shown(KODLAK).notes.map(function (n) { return n.title; }).join() === 'Mead,Hives');
const seen = shown(KODLAK).at;
w.moveTo(KODLAK, CITY, at(60, 60));
send(AELA, 'unpin', KEY, row(AELA).notes[0].id);
yes('K10 and none once they have left', shown(KODLAK).at === seen);
send(AELA, 'hang', KEY);
yes('K11 picked up again, it is the one that hangs, at the angle it has', w.prop(AELA, 'thornswoodPlacing').hide.join() === String(REF) && w.prop(AELA, 'thornswoodPlacing').angle === 90);
w.moveTo(AELA, CITY, at(120));
yes('K11 and it is not put down outside the hall (' + putDown(AELA, at(120), 0) + ')', !!w.prop(AELA, 'thornswoodPlacing') && w.prop(REF, 'pos')[0] === 160);
w.moveTo(AELA, HALL, [400, 0, 0]);
yes('K11 in the hall it moves, and there is one', putDown(AELA, [400, 0, 0], 0) === '' && board().ref === REF && w.prop(REF, 'pos')[0] === 400);
yes('K12 a role that may not pin does not take it down (' + send(VILKAS, 'unhang', KEY) + ')', LAST === 'Your role may not take that down.' && stands(REF));
yes('K13 the Clerk does', send(AELA, 'unhang', KEY) === '' && board() === null && !stands(REF) && !row(AELA).hallBoard.up);
send(AELA, 'hang', KEY); putDown(AELA, [400, 0, 0], 0);
[AELA, VILKAS].forEach(function (a) { w.moveTo(a, CITY, at(120)); });
w.moveTo(AELA, CITY, at(0, 90));

// ------------------------------------------------------- F. who sees what --
const vr = row(VILKAS);
yes('F1 a member whose role may not see the coffer is told where it is only as they stand at it, and never what is in it (' + JSON.stringify(vr.coffer) + ')',
    vr.sees === false && vr.coffer && vr.coffer.here === true && vr.coffer.gold === undefined && vr.coffer.history === undefined);
w.moveTo(VILKAS, CITY, at(9000));
yes('F2 and away from it nothing at all', row(VILKAS).coffer === null);
w.moveTo(VILKAS, CITY, at(120));
yes('F3 somebody in no group is sent none, by name or by key', !/Bee|book:/.test(JSON.stringify(view(KODLAK))));
yes('F4 the words are the same for a group that is not there (' + send(KODLAK, 'pin', 'book:none', 'a', 'b') + ')', LAST === 'You are not in that group.');

// ------------------------------------------------------------ G. restart --
const kept = JSON.stringify(w.readPrivate('office.json')), before = JSON.stringify(row(YSOLDA).coffer);
yes('G1 the server restarts', w.restart().loaded);
ALL.forEach(w.arrive);
w.run(30000);
yes('G2 the coffer, its history and the board are as they were', JSON.stringify(w.readPrivate('office.json')) === kept && JSON.stringify(row(YSOLDA).coffer) === before);

w.activate(board().ref, KODLAK);
yes('K14 the board stands and is read after the restart', stands(board().ref) && shown(KODLAK).notes.length === 1);

// ------------------------------------------------------------- J. events --
function event(a) { w.say(a, '/event-v1 ' + JSON.stringify(Array.prototype.slice.call(arguments, 1))); return (LAST = w.heard(a).slice(-1)[0]); }
function eventRows(a) { event(a, 'view'); return (w.prop(a, 'thornswoodEventsView') || { rows: [] }).rows; }
const later = w.now() + 86400000;
function put(a, title, place, details, only) { return event(a, 'create', { group: KEY, only: only, title: title, place: place, details: details, when: later, until: later + 7200000, gold: 0, places: 80 }); }
yes('J1 a role without Events makes none for the group (' + put(VILKAS, 'Honey fair', 'The square', 'Honey.', true) + ')', LAST === 'Your role may not make events for that group.');
yes('J2 the owner makes one for the group alone (' + put(YSOLDA, 'Tasting', 'The hall', 'Mead.', true) + ')', LAST === 'Your event is with staff for approval.');
let ev = eventRows(VILKAS)[0] || {};
yes('J3 a member sees it waiting, by the group (' + ev.host + ')', ev.group === KEY && ev.state === 'pending' && ev.host === 'The Bee' && !ev.mine);
yes('J4 Sam, a Gamemaster, approves it', event(SAM, 'approve', ev.id, ev.revision) === 'Approved.');
ev = eventRows(VILKAS)[0] || {};
yes('J5 the member signs up', event(VILKAS, 'signup', ev.id, ev.revision) === 'You are going to Tasting.');
yes('J6 Kodlak is not sent it, and cannot sign up by its number (' + event(KODLAK, 'signup', ev.id, ev.revision + 1) + ')', eventRows(KODLAK).length === 0 && !/are going/.test(w.heard(KODLAK).slice(-1)[0]));
put(YSOLDA, 'Honey fair', 'The square', 'Honey for all.', false);
ev = eventRows(SAM).find(function (e) { return e.title === 'Honey fair'; }) || {};
event(SAM, 'approve', ev.id, ev.revision);
const open = eventRows(KODLAK);
yes('J7 one for everybody reaches Kodlak, by Ysolda and with no group named (' + JSON.stringify(open[0]) + ')',
    open.length === 1 && open[0].host === 'Ysolda' && !/Bee|book:/.test(JSON.stringify(open)));

// --------------------------------------------------------- H. a bad save --
const whole = w.mp().writeFileWhole;
w.mp().writeFileWhole = function (f, text) { if (/office\.json$/.test(f)) { throw new Error('disk full'); } return whole(f, text); };
send(AELA, 'pin', KEY, 'Lost', 'Not saved.', true);
yes('H1 a note the server cannot save is not pinned (' + LAST + ')', LAST === 'The server could not save that. Nothing changed.' && row(AELA).notes.length === 1);
send(YSOLDA, 'payin', KEY, 1);
yes('H2 gold that moved is said to have moved (' + LAST + ')', LAST === 'The gold moved, but the history could not be saved.' && gold(CHEST) === 51 && row(YSOLDA).coffer.gold === 51);
w.mp().writeFileWhole = whole;

// ---------------------------------------------------------- I. disbanding --
const last = board().ref;
yes('I1 Ysolda disbands it (' + send(YSOLDA, 'disband', KEY) + ')', /^Disbanded The Bee/.test(LAST) && !w.readPrivate('office.json').groups[KEY]);
yes('I2 the gold is still in the chest, which is her storage again, locked', gold(CHEST) === 51 && locked() &&
    (w.box().__thornswoodProperty.storageHolder(CHEST_DESC) || {}).by === 1000);

yes('I3 its board in the hall came down with it', !stands(last));
send(YSOLDA, 'found', 'business', 'The Wasp');
KEY = 'book:' + w.readPrivate('books.json').books[0].id;
send(YSOLDA, 'look', KEY, Object.assign({}, LOOK, { name: 'The Wasp' }));
w.moveTo(YSOLDA, HALL, [0, 0, 0]);
send(YSOLDA, 'hang', KEY); putDown(YSOLDA, [0, 60, 0], 0);
const wasp = board().ref;
yes('K15 a board is up in another group\'s hall', stands(wasp));
w.say(YSOLDA, '/giveup property ' + HALL);
yes('K16 the building is given up, and the board comes down', !stands(wasp) && board() === null);

// ------------------------------------------------------------- Z. clean --
yes('Z no handler threw and nothing the engine would refuse was done (' + w.faults.slice(0, 3).join(' | ') + ')', w.faults.length === 0);
yes('Z no timer threw (' + w.threw.slice(0, 2).join(' | ') + ')', w.threw.length === 0);
yes('Z the gamemode logged no handler error (' + w.logged(/\] on[A-Z][A-Za-z]+ threw/).slice(0, 2).join(' | ') + ')',
    w.logged(/\] on[A-Z][A-Za-z]+ threw/).length === 0);
t.done(w);
