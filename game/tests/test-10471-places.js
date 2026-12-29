'use strict';
/*
  test-10471-places.js

  Scenario: systems/property.md, "Dungeons and camps that may be claimed", and
  systems/factions.md, "Places".

  How a faction a party founded holds a camp or a fort (#10471, #9586): the
  WHOLE of game/gamemode.js over the stand-in server (tests/stand-in-server.js)
  with the content build's tables. What staff press is a /group-v1 line.

  Ada's Red Lantern Band is a bandit gang of six, Vex's Black Reeds one of
  three, Ora's Dusk Circle a Daedric cult of three and Quill's Road Wardens
  another kind of three. Sam is a Gamemaster, and so is Rook of the Band.

    A  A bandit camp nobody holds: refused to a cult, to a party of two gangs
       and to two of one gang. Three of one gang claim it at once, with no
       request, and it is held for the gang, by its owner.
    B  Held: its people pass its doors and read its name; anybody else reads
       "a bandit gang". One of its own is told it is theirs.
    C  A fort nobody holds sends staff a request. One place is asked for once.
       A refusal says why and ends the request. Rook does not answer for the
       Band. Approved, the fort is theirs.
    D  Taking a held camp: not from outside, not with a holder in it, not by a
       faction its rule does not count. The holders are told at once. A
       holder who comes in stops the clock, too few of them in it ends it.
    E  Kept for thirty minutes it goes to staff and stays its holders'. A
       holder on staff does not answer it. Approved, it is the Reeds', the
       Band is told, and what fights there stays off.
    F  Given up or lapsed meanwhile, there is nobody to take it from.
    G  A place somebody else holds by now is not approved.
    H  Handed on, its places are the new owner's. Disbanded, they are nobody's
       the same moment, and so are its requests.
    R  A restart keeps the places and the requests, and ends a taking.
    I  Riverside Bandit Camp is one person's of a gang alone: theirs at once and
       not the gang's, and another gang can't take it.
    Z  Nothing threw.

  Read only, apart from its temp folders, which it removes.

      node game/tests/test-10471-places.js
*/
const standIn = require('../../tests/stand-in-server.js');
const t = standIn.checks();
const yes = t.yes;
const RULES = require('../data/dungeon-claims.json').places;
const BY_DOOR = require('../gamemode-tables/BUILDING_BY_DOOR.json');
const WAY_OUT = require('../gamemode-tables/WAY_OUT.json');
const TAMRIEL = '3c:Skyrim.esm', HALTED = '43fab:Skyrim.esm', DUNSTAD = '15282:Skyrim.esm', DOOR_BASE = '1a6f4:Skyrim.esm', CHEST_BASE = '10fde4:Skyrim.esm';
const MINUTE = 60000;
const doorInto = function (b) { return Object.keys(BY_DOOR).sort().filter(function (d) { return BY_DOOR[d] === b && !WAY_OUT[d]; })[0]; };

const NAMES = { 1001: 'Ada', 1002: 'Bor', 1003: 'Cid', 1004: 'Dag', 1005: 'Eir', 1006: 'Rook', 1011: 'Vex', 1012: 'Wil', 1013: 'Xan', 1021: 'Ora', 1022: 'Pim', 1023: 'Rue', 1031: 'Quill', 1032: 'Sage', 1033: 'Tarn', 1040: 'Sam' };
const accounts = {};
Object.keys(NAMES).forEach(function (p) { accounts[p] = 'acct-' + p; });
const T0 = Date.UTC(2026, 9, 26, 11, 0, 0);
function gang(id, name, kind, pids) {
  return { id: id, kind: 'faction', name: name, account: accounts[pids[0]], owner: pids[0], founded: kind, seen: T0, roles: [{ name: 'Member', perms: ['Read', 'Speak'] }],
           members: pids.map(function (p) { return { pid: p, name: NAMES[p], role: 'Member' }; }), prices: [], chat: [] };
}
const BAND = 'book:band', REEDS = 'book:reeds', CIRCLE = 'book:circle';
const w = standIn.world({ name: 'founded-places', files: {
  'private/allowed.json': { profiles: Object.keys(NAMES).map(Number), accounts: accounts, staffRoleProfiles: [1006, 1040],
    people: Object.keys(NAMES).map(function (p) { return { id: accounts[p], name: NAMES[p].toLowerCase(), profiles: [Number(p)], roles: p === '1040' || p === '1006' ? ['Gamemaster'] : [] }; }) },
  'private/books.json': { books: [gang('band', 'The Red Lantern Band', 'bandits', [1001, 1002, 1003, 1004, 1005, 1006]), gang('reeds', 'The Black Reeds', 'bandits', [1011, 1012, 1013]),
    gang('circle', 'The Dusk Circle', 'cult', [1021, 1022, 1023]), gang('wardens', 'The Road Wardens', 'other', [1031, 1032, 1033])], ledgers: {} }
} });
[[DOOR_BASE, 'DOOR'], [CHEST_BASE, 'CONT'], ['15493:Thornswood-Content.esp', 'BOOK'], ['15494:Thornswood-Content.esp', 'KEYM'], ['15495:Thornswood-Content.esp', 'MISC']].forEach(function (r) { w.record(r[0], r[1]); });
const area = function (name) { return RULES.find(function (r) { return r.name === name; }).area.at; };
const camp = area('Halted Stream Camp'), fort = area('Fort Dunstad');
const D = { halted: w.ref(w.idOf(doorInto(HALTED)), { base: DOOR_BASE, cell: TAMRIEL, pos: [camp[0], camp[1], 0] }),
            dunstad: w.ref(w.idOf(doorInto(DUNSTAD)), { base: DOOR_BASE, cell: TAMRIEL, pos: [fort[0], fort[1], 0] }) };
// The people the content plugin puts in the two camps (#10368, #9587), whom the stand-in does not place.
const RIVER = 'camp:riverside-bandit-camp', river = area('Riverside Bandit Camp');
require('../gamemode-tables/NPC_POPULATION_DATA.json').keep.filter(function (r) { return r[2] === HALTED && !w.row(w.idOf(r[0])); }).forEach(function (r) {
  w.ref(w.idOf(r[0]), { type: 'NPC_', base: r[1], cell: r[2], pos: r[3], isDead: false, isDisabled: false });
});
// The chest at the end of the outdoor camp, which its claim unlocks.
const riverside = require('../data/dungeon-camps.json').camps.find(function (c) { return c.id === 'riverside-bandit-camp'; });
const box = w.ref(w.idOf(Object.keys(riverside.chests).find(function (r) { return riverside.chests[r] === 'end'; })), { base: CHEST_BASE, cell: TAMRIEL, pos: [river[0] + 100, river[1], 0], inventory: { entries: [] } });
const A = {};
Object.keys(NAMES).forEach(function (p, i) { A[p] = w.person(0xff000a00 + i, { profileId: Number(p), name: NAMES[p], cell: TAMRIEL, pos: [500000, 0, 0] }); });
const ADA = A[1001], BOR = A[1002], CID = A[1003], ROOK = A[1006], VEX = A[1011], WIL = A[1012], XAN = A[1013], ORA = A[1021], QUILL = A[1031], SAM = A[1040];

yes('P0 the whole gamemode loads over the stand-in', w.boot());
if (!w.loaded()) { console.log(w.loadError()); t.done(w); }
Object.keys(A).forEach(function (p) { w.arrive(A[p]); });
w.run(30000);
yes('P1 the books load', !!w.box().__thornswoodBooks && w.box().__thornswoodBooks.books().length === 4);
const P = function () { return w.box().__thornswoodProperty; }, R = function () { return w.box().__thornswoodDungeonClaims; }, S = function () { return w.box().__thornswoodSocial; };
function party() { const p = [].slice.call(arguments); p.forEach(function (x) { S().leaveParty(x); }); p.slice(1).forEach(function (x) { S().joinParty(p[0], x); }); }
function go(a, id, by) { const r = w.row(id); w.moveTo(a, r.worldOrCellDesc, [r.pos[0] + (by || 0), r.pos[1], r.pos[2]]); }
function away(a) { w.moveTo(a, TAMRIEL, [500000, 0, 0]); }
/*
  What somebody heard since the step began: a claim, an answer to staff, or a
  stretch of time. Their needs speak in the same chat, and the weather, which is
  rolled by chance, sets how fast they thirst, so a needs line can come after
  the one a check is about (#11131). D11 and G2 each have one come after it.
*/
const from = {};
function step() { Object.keys(A).forEach(function (p) { from[A[p]] = w.heard(A[p]).length; }); }
function pass(ms) { step(); w.run(ms); }
function lines(a) { return w.heardSince(a, from[a]); }
function said(a) { return lines(a).join(' '); }
function heard(a, what) { return lines(a).some(function (s) { return typeof what === 'string' ? s === what : what.test(s); }); }
function needsLine(a, text) { w.said.push({ profileId: w.row(a).profileId, text: text }); }
function look(a, id) { w.say(a, '/doorlook ' + (id >>> 0).toString(16)); return w.row(a).thornswoodDoorLine; }
function claim(a, id) { go(a, id); look(a, id); step(); w.say(a, '/claim'); return said(a); }
function cleared(slug, times) { R().state()[slug] = { times: times, open: 0, down: {} }; }
function holder(b) { return P().holderOf(b); }
function send(a) { step(); w.say(a, '/group-v1 ' + JSON.stringify([].slice.call(arguments, 1))); return said(a); }
function asks() { w.run(6000); return (w.prop(SAM, 'thornswoodOfficeView') || {}).asks || []; }
function kept() { return w.readPrivate('books.json').asks || []; }

// ------------------------------------------------------ A. a free camp --
cleared('halted-stream-camp', 1);
party(1021, 1022, 1023);
[ORA, A[1022], A[1023]].forEach(function (a) { go(a, D.halted, 40); });
yes('A1 a cult is no bandit gang (' + claim(ORA, D.halted) + ')', heard(ORA, 'Halted Stream Camp is claimed by the leader of a party of 3 or more of one bandit gang, and you are not of one.') && !holder(HALTED));
party(1001, 1002, 1011, 1012);
[BOR, VEX, WIL].forEach(function (a) { go(a, D.halted, 40); });
yes('A2 two of one gang and two of another are not three of one (' + claim(ADA, D.halted) + ')', heard(ADA, /2 of you are here from The Red Lantern Band\.$/) && !holder(HALTED));
party(1002, 1001, 1003);
go(CID, D.halted, 40);
yes('A3 three of one gang claim it at once, whoever leads the party (' + claim(BOR, D.halted) + ')',
    heard(BOR, /^You claim Halted Stream Camp for The Red Lantern Band\./) && holder(HALTED).faction === BAND && kept().length === 0);
yes('A4 its owner holds it', holder(HALTED).by === 1001);

// ------------------------------------------------------------ B. held --
yes('B1 its people pass its doors, and nobody else', P().mayPass(A[1005], 1005, HALTED) && !P().mayPass(VEX, 1011, HALTED));
yes('B2 one of its own is told (' + claim(CID, D.halted) + ')', heard(CID, 'Halted Stream Camp is held by The Red Lantern Band, and you are one of them.'));
yes('B3 anybody else is not told whose it is (' + claim(ORA, D.halted) + ')', heard(ORA, 'Halted Stream Camp is held by a bandit gang. Take it up with them, or with the court.'));
yes('B4 nor is the name in what is saved', w.readPrivate('property.json').claims[HALTED].name === 'a bandit gang');
yes('B5 staff read it', P().factionHolder(holder(HALTED), 'staff') === 'The Red Lantern Band');

// ------------------------------------------------------ C. a free fort --
cleared('fort-dunstad', 1);
party(1001, 1002, 1003, 1004, 1005);
[BOR, CID, A[1004], A[1005]].forEach(function (a) { go(a, D.dunstad, 40); });
yes('C1 a fort goes to staff (' + claim(ADA, D.dunstad) + ')', heard(ADA, 'Your request for Fort Dunstad is with staff.') && !holder(DUNSTAD));
yes('C2 Sam hears of it (' + said(SAM) + ')', heard(SAM, 'Ada asks for Fort Dunstad for The Red Lantern Band. It is on Businesses and Factions, under Staff.'));
yes('C3 it is asked for once (' + claim(ADA, D.dunstad) + ')', heard(ADA, 'Your request for Fort Dunstad is with staff.') && kept().length === 1);
let ask = asks()[0];
yes('C4 the staff page has the place, the faction, its kind and what they did', ask.what === 'place' && ask.name === 'Fort Dunstad' && ask.was === 'The Red Lantern Band' && ask.kindName === 'Bandit Gang' &&
    ask.holder === '' && ask.about === 'They cleared it, and nobody holds it.' && ask.may === true && ask.stops === '');
yes('C5 a Gamemaster of the Band does not answer it (' + send(ROOK, 'approve', ask.id) + ')', heard(ROOK, /You are part of that request/) && !holder(DUNSTAD));
yes('C6 a refusal needs a reason, ends it and is told', (send(SAM, 'refuse', ask.id, ''), heard(SAM, 'Say why, so they can change it.')) && (send(SAM, 'refuse', ask.id, 'The Army is on its way.'), true) &&
    heard(ADA, 'Staff refused Fort Dunstad for The Red Lantern Band: The Army is on its way.') && kept().length === 0);
claim(ADA, D.dunstad);
yes('C7 its owner takes a request back on the faction\'s page', (function () {
  w.run(6000);
  const row = w.prop(ADA, 'thornswoodOfficeView').rows.find(function (r) { return r.key === BAND; });
  return row.places.length === 1 && row.places[0].name === 'Fort Dunstad' && (send(ADA, 'takeback', row.places[0].id), kept().length === 0);
})());
claim(ADA, D.dunstad);
ask = asks()[0];
yes('C8 approved, it is theirs (' + send(SAM, 'approve', ask.id) + ')', holder(DUNSTAD).faction === BAND && holder(DUNSTAD).by === 1001 && heard(A[1005], 'Staff approved it: Fort Dunstad is held for The Red Lantern Band.') && kept().length === 0);
yes('C9 and it has to be cleared anew before the next claim', !R().state()['fort-dunstad']);

// ---------------------------------------------------- D. taking a camp --
party(1011, 1012, 1013);
party(1031, 1032, 1033);
yes('D1 a faction of another kind does not take a bandit camp (' + claim(QUILL, D.halted) + ')', heard(QUILL, /^Halted Stream Camp is held by a bandit gang\. Take it up/));
[WIL, XAN].forEach(function (a) { go(a, D.halted, 40); });
away(VEX); look(VEX, D.halted);
yes('D2 a rival standing in it is offered it', (function () { go(VEX, D.halted); return look(VEX, D.halted).x === 'claim' && look(QUILL, D.halted).x === ''; })());
go(CID, D.halted, 60);
yes('D3 not while a holder is in it (' + claim(VEX, D.halted) + ')', heard(VEX, 'Its holders are in Halted Stream Camp.'));
[ADA, BOR, CID, A[1004], A[1005], ROOK].forEach(away);
away(XAN);
yes('D4 nor with too few (' + claim(VEX, D.halted) + ')', heard(VEX, /2 of you are here from The Black Reeds\.$/));
go(XAN, D.halted, 40);
yes('D5 with three it begins (' + claim(VEX, D.halted) + ')', heard(VEX, 'You are taking Halted Stream Camp. Keep 3 of you in it, and its holders out, for 30 minutes. Then it goes to staff.') && holder(HALTED).faction === BAND);
yes('D6 the holders are told at once, and not by whom (' + said(BOR) + ')', [ADA, BOR, CID].every(function (a) { return heard(a, 'Somebody is taking Halted Stream Camp from you. If they keep it for 30 minutes, they ask staff for it.'); }));
yes('D7 the others there are told too (' + said(XAN) + ')', heard(XAN, /^You are taking Halted Stream Camp\./));
w.run(10 * MINUTE + 5000);
yes('D8 ten minutes on (' + claim(VEX, D.halted) + ')', heard(VEX, 'You are taking Halted Stream Camp. 20 minutes left.'));
go(CID, D.halted, 500);
pass(MINUTE);
yes('D9 a holder in it stops the clock (' + said(VEX) + ')', heard(VEX, /^One of its holders is in Halted Stream Camp\. 20 minutes left once they are out\.$/));
w.run(40 * MINUTE);
yes('D10 however long', kept().length === 0 && holder(HALTED).faction === BAND);
away(CID);
pass(MINUTE);
needsLine(WIL, 'You are thirsty.');
yes('D11 it goes on when they are out (' + said(WIL) + ')', heard(WIL, 'Its holders are out of Halted Stream Camp. 20 minutes left.'));
w.row(XAN).isDead = true;
pass(10000);
yes('D12 one of the three falls, and it is over (' + said(VEX) + ')', heard(VEX, 'Fewer than 3 of you are in Halted Stream Camp, so you are not taking it any more.') && heard(ADA, 'Nobody is taking Halted Stream Camp from you any more.'));
w.row(XAN).isDead = false;

// ------------------------------------------------------- E. it is kept --
claim(VEX, D.halted);
w.run(29 * MINUTE);
yes('E1 a minute short of thirty nothing is asked', kept().length === 0);
pass(MINUTE + 10000);
yes('E2 kept for thirty, it goes to staff (' + said(VEX) + ')', heard(VEX, 'You kept Halted Stream Camp for 30 minutes. Your request for Halted Stream Camp is with staff.') && kept().length === 1);
yes('E3 and is its holders\' until then (' + said(ADA) + ')', holder(HALTED).faction === BAND && heard(ADA, /It is yours until they answer\.$/));
yes('E4 it is not taken twice (' + claim(VEX, D.halted) + ')', heard(VEX, 'Your request for Halted Stream Camp is with staff.'));
ask = asks()[0];
yes('E5 staff see who holds it and who was there (' + ask.about + ')', ask.holder === 'The Red Lantern Band' && ask.was === 'The Black Reeds' && ask.about === 'They kept it for 30 minutes. 6 of its holders were in the world.');
yes('E6 a Gamemaster of the holders does not answer it (' + send(ROOK, 'refuse', ask.id, 'No.') + ')', heard(ROOK, /You are part of that request/));
yes('E7 approved, it is the Reeds\' (' + send(SAM, 'approve', ask.id) + ')', holder(HALTED).faction === REEDS && holder(HALTED).by === 1011 && !P().mayPass(CID, 1003, HALTED) && P().mayPass(XAN, 1013, HALTED));
yes('E8 the Band is told (' + said(CID) + ')', heard(CID, 'You do not hold Halted Stream Camp any more: staff approved it for whoever took it. What is inside stays inside.'));
w.run(10 * MINUTE);
const cast = require('../gamemode-tables/NPC_POPULATION_DATA.json').keep.filter(function (r) { return (r[6] === 'enemy' || r[6] === 'animal') && r[2] === HALTED; }).map(function (r) { return w.idOf(r[0]); });
yes('E9 and nothing fights there (' + cast.length + ')', cast.length > 0 && cast.every(function (id) { return w.row(id).isDisabled === true; }));

// ----------------------------------------------- F. nobody to take it from --
[WIL, XAN, VEX].forEach(away);
party(1001, 1002, 1003);
[BOR, CID].forEach(function (a) { go(a, D.halted, 40); });
claim(ADA, D.halted);
step();
w.say(VEX, '/giveup property ' + HALTED);
w.run(10000);
yes('F1 given up meanwhile (' + said(ADA) + ')', !holder(HALTED) && heard(ADA, 'Whoever held Halted Stream Camp does not any more, so there is nobody to take it from.'));

// ------------------------------------------- G. somebody else has it by now --
cleared('halted-stream-camp', 1);
claim(ADA, D.halted);
[ADA, BOR, CID].forEach(away);
[WIL, XAN].forEach(function (a) { go(a, D.halted, 40); });
claim(VEX, D.halted);
w.run(31 * MINUTE);
yes('G1 the Reeds ask for it again', kept().length === 1 && holder(HALTED).faction === BAND);
w.say(ADA, '/giveup property ' + HALTED);
cleared('halted-stream-camp', 1);
[BOR, CID].forEach(function (a) { go(a, D.halted, 40); });
claim(ADA, D.halted);
ask = asks()[0];
yes('G2 the Band gave it up and claimed it anew, so it is not approved (' + send(SAM, 'approve', ask.id) + ')', (needsLine(SAM, 'You are starving.'), heard(SAM, 'The Red Lantern Band holds it now.')) && ask.stops === 'The Red Lantern Band holds it now.' && holder(HALTED).faction === BAND);

// -------------------------------------------------- R. a restart --
[ADA, BOR, CID].forEach(away);
send(SAM, 'refuse', ask.id, 'They have it.');
[WIL, XAN].forEach(function (a) { go(a, D.halted, 40); });
claim(VEX, D.halted);
w.run(5 * MINUTE);
yes('R1 a restart', w.restart().loaded);
Object.keys(A).forEach(function (p) { w.arrive(A[p]); });
w.run(30000);
yes('R2 keeps the places', holder(HALTED).faction === BAND && holder(DUNSTAD).faction === BAND);
yes('R3 and ends the taking', !R().take(R().placeOf(HALTED), VEX, 1011).match(/minutes left/));

// ------------------------------------------------- I. one bandit's own camp --
function open(a) { go(a, box); w.say(a, '/storagelook ' + (box >>> 0).toString(16)); step(); w.say(a, '/storage claim ' + (box >>> 0).toString(16)); return said(a); }
cleared('riverside-bandit-camp', 1);
yes('I1 not a cult\'s (' + open(ORA) + ')', heard(ORA, 'Riverside Bandit Camp is claimed by anybody in a bandit gang, and you are in none.'));
yes('I2 one of a gang claims it alone, with no request (' + open(XAN) + ')', holder(RIVER).by === 1013 && !holder(RIVER).faction && heard(XAN, /^You claim Riverside Bandit Camp/) && kept().length === 0);
away(XAN);
party(1002, 1001, 1003);
[ADA, CID].forEach(function (a) { go(a, box, 40); });
yes('I3 and nobody takes it from them (' + open(BOR) + ')', holder(RIVER).by === 1013 && !heard(BOR, /taking/) && kept().length === 0);

// ------------------------------------------ H. handed on, and over --
yes('H1 staff hand the Band to Bor (' + send(SAM, 'hand', BAND, 1002) + ')', holder(HALTED).by === 1002 && holder(DUNSTAD).by === 1002);
cleared('fort-dunstad', 0);
yes('H2 the Band is over (' + send(BOR, 'disband', BAND) + ')', !w.box().__thornswoodProperty.claims()[HALTED] && !w.box().__thornswoodProperty.claims()[DUNSTAD]);
yes('H3 a deleted owner\'s places go the same way', (function () {
  cleared('halted-stream-camp', 1);
  party(1011, 1012, 1013);
  [WIL, XAN].forEach(function (a) { go(a, D.halted, 40); });
  claim(VEX, D.halted);
  const had = holder(HALTED).faction === REEDS;
  w.box().__thornswoodBooks.release({ profile: function (p) { return Number(p) === 1011; } });
  return had && !w.box().__thornswoodProperty.claims()[HALTED];
})());

yes('Z no handler threw (' + w.faults.slice(0, 3).join(' | ') + ')', w.faults.length === 0);
yes('Z no timer threw (' + w.threw.slice(0, 2).join(' | ') + ')', w.threw.length === 0);
t.done(w);
