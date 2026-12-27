'use strict';
/*
  test-scenario-faction-roles.js

  Scenario: systems/factions.md

  Who is in a faction is settled in the game, and the Discord role follows
  (U6 of the 21 Dec 2026 picks): the WHOLE of game/gamemode.js over the
  stand-in server, with a site that keeps each account's Discord roles, hands
  the door its list from them and changes them when the game asks.

  Kodlak holds Companions Leader. Vilkas, Farkas and Aela hold nothing; Farkas
  is Vilkas's second character, on the same account. Torvar was given the
  Companions role by hand before any of this and is in no book.

    A  Founding the faction gives its Leader the member role; a business
       gives nobody one.
    B  Joining gives the role, a role in the book with Officer gives the
       Officer role too, and taking Officer off the role takes it back.
    C  The site is down when Aela joins: the book has them, and they get the
       role with the next list the site hands over. Nobody else is asked for.
    D  Two characters of one account: the role stays until the last has left.
    E  Somebody who left the Discord and came back has the role again.
    F  A restart asks for nothing twice, and Torvar's role is not touched.
    G  Disbanding takes every role the book gave, and still not Torvar's.
    Z  No handler threw, no engine call the engine does not have was made,
       and no timer threw.

  Read only, apart from its temp folders, which it removes.

      node game\tests\test-scenario-faction-roles.js
*/
const standIn = require('../../tests/stand-in-server.js');
const t = standIn.checks();
const yes = t.yes;

const HOLDS = {
  kodlak: { name: 'Kodlak', profiles: [1001], roles: ['Companions Leader'] },
  vilkas: { name: 'Vilkas', profiles: [1002, 1004], roles: [] },
  aela: { name: 'Aela', profiles: [1003], roles: [] },
  torvar: { name: 'Torvar', profiles: [1005], roles: ['Companions'] },
  ysolda: { name: 'Ysolda', profiles: [1000], roles: ['Business Owner'] }
};
const gone = {};
let down = false, asked = [];
function site(where, body) {
  if (down) { return null; }
  if (where === '/api/allowed') {
    const people = Object.keys(HOLDS).filter(function (id) { return !gone[id]; }).map(function (id) {
      return { id: id, name: HOLDS[id].name, profiles: HOLDS[id].profiles, slots: 3, roles: HOLDS[id].roles.slice(), roleCheckedAt: w.now() };
    });
    return { profiles: [].concat.apply([], people.map(function (p) { return p.profiles; })), people: people, bans: [],
             businessOwnerProfiles: [1000], factionLeaderProfiles: { 'Companions Leader': [1001] }, staffRoleProfiles: [] };
  }
  if (where === '/api/faction') {
    asked.push(body);
    const id = Object.keys(HOLDS).filter(function (k) { return HOLDS[k].profiles.indexOf(body.who) >= 0; })[0];
    const name = body.leader.slice(0, -' Leader'.length);
    HOLDS[id].roles = HOLDS[id].roles.filter(function (r) { return r !== name && r !== name + ' Officer'; })
      .concat(body.rank ? [name] : [], body.rank === 'officer' ? [name + ' Officer'] : []);
    return { ok: true, said: 'done' };
  }
  return { ok: false, said: 'no such route' };
}
const w = standIn.world({ name: 'faction-roles', site: site, files: {
  'private/allowed.json': { profiles: [1000, 1001, 1002, 1003, 1004, 1005],
    accounts: {}, businessOwnerProfiles: [1000], factionLeaderProfiles: { 'Companions Leader': [1001] } }
} });
const CITY = '1a26f:Skyrim.esm';
function at(n) { return [20000 + 60 * n, -8000, -3500]; }
const YSOLDA = w.person(0xff001600, { profileId: 1000, name: 'Ysolda', cell: CITY, pos: at(0) });
const KODLAK = w.person(0xff001601, { profileId: 1001, name: 'Kodlak', cell: CITY, pos: at(1) });
const VILKAS = w.person(0xff001602, { profileId: 1002, name: 'Vilkas', cell: CITY, pos: at(2) });
const AELA = w.person(0xff001603, { profileId: 1003, name: 'Aela', cell: CITY, pos: at(3) });
const FARKAS = w.person(0xff001604, { profileId: 1004, name: 'Farkas', cell: CITY, pos: at(4) });
const ALL = [YSOLDA, KODLAK, VILKAS, AELA, FARKAS];
ALL.forEach(function (a) { w.row(a).thornswoodNeeds = { food: 90, drink: 90, rest: 90, temp: 50, at: w.now() }; });

yes('P0 the whole gamemode loads over the stand-in', w.boot());
if (!w.loaded()) { t.done(w); }
ALL.forEach(w.arrive);
w.run(30000);

const LIST = 5 * 60 * 1000 + 1000;     // the door asks the site for its list every five minutes
function sent(a, words) {
  const before = w.heard(a).length;
  w.say(a, '/group-v1 ' + JSON.stringify(words));
  return w.heardSince(a, before).join(' ');
}
function told() { return JSON.stringify(w.readPrivate('books.json').told); }
function roles(id) { return HOLDS[id].roles.slice().sort().join(', '); }
function since(fn) { const n = asked.length; fn(); return asked.slice(n); }
function join(a) { sent(KODLAK, ['invite', COMP, a.toString(16)]); w.say(a, '/yes'); }

// ---------------------------------------------------------- A. founding --
let new_ = since(function () { sent(YSOLDA, ['found', 'business', 'The Bee']); });
yes('A1 a business gives nobody a role', new_.length === 0 && roles('ysolda') === 'Business Owner');
new_ = since(function () { sent(KODLAK, ['found', 'faction', 'The Companions']); });
const COMP = 'book:' + w.readPrivate('books.json').books.filter(function (b) { return b.kind === 'faction'; })[0].id;
yes('A2 founding the faction gives its Leader the member role (' + JSON.stringify(new_) + ')',
    new_.length === 1 && new_[0].who === 1001 && new_[0].whoName === 'Kodlak' && roles('kodlak') === 'Companions, Companions Leader');

// ------------------------------------------------------- B. joining, rank --
new_ = since(function () { join(VILKAS); });
yes('B1 joining gives the role, and only the one who joined is asked for (' + JSON.stringify(new_) + ')',
    new_.length === 1 && new_[0].rank === 'member' && roles('vilkas') === 'Companions');
sent(KODLAK, ['newrole', COMP, 'Circle']);
sent(KODLAK, ['perms', COMP, 'Circle', ['Read', 'Officer']]);
yes('B2 a role in the book with Officer gives the Officer role (' + sent(KODLAK, ['role', COMP, 1002, 'Circle']) + ')',
    roles('vilkas') === 'Companions, Companions Officer');
sent(KODLAK, ['perms', COMP, 'Circle', ['Read']]);
yes('B3 and taking Officer off that role takes it back, and leaves the member role', roles('vilkas') === 'Companions');

// ----------------------------------------------------- C. the site is down --
down = true;
join(AELA);
yes('C1 with the site down Aela is in the book and has no role yet', roles('aela') === '' && !/1003/.test(told()));
down = false;
new_ = since(function () { w.run(LIST); });
yes('C2 with the next list the site hands over they get it, and nobody else is asked for (' + JSON.stringify(new_) + ')',
    new_.length === 1 && new_[0].who === 1003 && roles('aela') === 'Companions');

// -------------------------------------------- D. two characters, one account --
new_ = since(function () { join(FARKAS); });
yes('D1 a second character of an account that holds the role asks for nothing', new_.length === 0);
new_ = since(function () { sent(VILKAS, ['leave', COMP]); });
yes('D2 one of the two leaves, and the role stays', new_.length === 0 && roles('vilkas') === 'Companions');
new_ = since(function () { sent(FARKAS, ['leave', COMP]); });
yes('D3 the last of them leaves, and the role goes', new_.length === 1 && new_[0].rank === '' && roles('vilkas') === '');

// ----------------------------------------------------- E. gone and back --
gone.aela = true; HOLDS.aela.roles = [];
new_ = since(function () { w.run(2 * LIST); });
yes('E1 somebody off the list is not asked for', new_.length === 0);
delete gone.aela;
w.run(LIST);
yes('E2 and back on it without the role, they have it again', roles('aela') === 'Companions');

// --------------------------------------------------------- F. a restart --
new_ = since(function () { w.restart(); ALL.forEach(w.arrive); w.run(2 * LIST); });
yes('F1 a restart asks for nothing twice (' + JSON.stringify(new_) + ')', new_.length === 0 && /1003/.test(told()));
yes('F2 a role somebody was given by hand is not touched', roles('torvar') === 'Companions');

// ------------------------------------------------------- G. disbanding --
sent(KODLAK, ['disband', COMP]);
yes('G1 disbanding takes every role the book gave (' + told() + ')',
    roles('kodlak') === 'Companions Leader' && roles('aela') === '' && told() === '{}');
yes('G2 and not one it did not give', roles('torvar') === 'Companions');

// ------------------------------------------------------------- Z. clean --
yes('Z no handler threw and nothing the engine would refuse was done (' + w.faults.slice(0, 3).join(' | ') + ')', w.faults.length === 0);
yes('Z no timer threw (' + w.threw.slice(0, 2).join(' | ') + ')', w.threw.length === 0);
yes('Z the gamemode logged no handler error', w.logged(/\] on[A-Z][A-Za-z]+ threw/).length === 0);
t.done(w);
