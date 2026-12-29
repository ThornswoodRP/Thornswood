'use strict';
/*
  test-9586-steward-gives.js

  Scenario: systems/property.md, "Stewards and rent".

  Patrick, 27 December 2026 (#9586): temples and Halls of the Dead "will be
  like the palace and gates and stuff tho so only stewards can claim and than
  give them", and a Steward "should be able to give any place to someone else,
  evict someone and take it back, etc". The WHOLE of game/gamemode.js over the
  stand-in server (tests/stand-in-server.js), with the content build's tables.

  Brill is Whiterun's Steward, Erikur Solitude's. Hulda, Brenuin and Olfina
  hold no office.

    A  The list under Office has every place of Brill's hold and none of
       Solitude's, with who holds each and what may be done with it.
    B  Brill gives a place nobody holds, picked from the list and away from
       its door: it is Hulda's, with the deed and the master key.
    C  Brill gives it to Brenuin while Hulda holds it: Hulda is told, the old
       deed no longer works, the rent goes on, and what Hulda owed stays owed.
    D  Evict and Take back. A palace nobody holds is taken in one press; a
       house nobody holds is not, which would be a way round the one property
       a character claims of their own.
       Dragonsreach is taken at its door and nowhere else.
    E  Somebody away when they lose a place is told by a runner once they are
       back, also after a restart.
    F  Refused: another hold's Steward, a Jarl for a palace, no office, a
       person who is not in the world, a room of a held building, a dungeon
       with a claim rule.
    G  The Steward changes: what the last one held for the office stays
       theirs until the new one takes it back.
    H  Only somebody near the Steward is listed to be given a place, and the
       server refuses anybody else; a place is taken back from anywhere.
    Z  No handler threw and no missing server method was called.

  Read only, apart from its temp folder, which it removes.

      node game/tests/test-9586-steward-gives.js
*/
const standIn = require('../../tests/stand-in-server.js');
const t = standIn.checks();
const yes = t.yes;
const BY_DOOR = require('../gamemode-tables/BUILDING_BY_DOOR.json');
const WAY_OUT = require('../gamemode-tables/WAY_OUT.json');

const DRAGONSREACH = '165a3:Skyrim.esm', KYNARETH = '165a7:Skyrim.esm', BREEZEHOME = '165a8:Skyrim.esm';
const MARE = '1605e:Skyrim.esm', BLUE = '16a01:Skyrim.esm', DIVINES = '16a02:Skyrim.esm';
const TAMRIEL = '3c:Skyrim.esm', DOOR_BASE = '1a6f4:Skyrim.esm', DEED_FORM = '15493:Thornswood-Content.esp', KEY_FORM = '154e0:Thornswood-Content.esp', FELLGLOW = '3ff10:Skyrim.esm';
const doorInto = b => Object.keys(BY_DOOR).sort().filter(d => BY_DOOR[d] === b && !WAY_OUT[d])[0];

const w = standIn.world({ name: 'steward-gives', files: { 'private/allowed.json': {
  profiles: [1000, 2000, 3000, 4000, 5000, 6000, 7000],
  accounts: { 1000: 'acct-hulda', 2000: 'acct-brill', 3000: 'acct-erikur', 4000: 'acct-brenuin', 5000: 'acct-olfina', 6000: 'acct-balgruuf', 7000: 'acct-proventus' },
  offices: { 2000: { steward: ['whiterun'] }, 3000: { steward: ['solitude'] }, 6000: { jarl: ['whiterun'] }, 7000: { steward: ['whiterun'] } }
} } });
w.record(DOOR_BASE, 'DOOR');
w.record(DEED_FORM, 'BOOK');
w.record(KEY_FORM, 'KEYM');
w.record('15494:Thornswood-Content.esp', 'KEYM');
w.record('15495:Thornswood-Content.esp', 'MISC');
const door = {};
[DRAGONSREACH, KYNARETH, BREEZEHOME, MARE, DIVINES].forEach((b, i) => {
  door[b] = w.ref(w.idOf(doorInto(b)), { base: DOOR_BASE, cell: TAMRIEL, pos: [i * 9000, 0, 0] });
});
const person = (id, profileId, name, town) => w.person(id, { profileId, name, town, cell: TAMRIEL, pos: [-9000, 0, 0] });
const HULDA = person(0xff000801, 1000, 'Hulda', 'whiterun'), BRILL = person(0xff000802, 2000, 'Brill', 'whiterun');
const ERIKUR = person(0xff000803, 3000, 'Erikur', 'solitude'), BRENUIN = person(0xff000804, 4000, 'Brenuin', 'whiterun');
const OLFINA = person(0xff000805, 5000, 'Olfina', 'whiterun'), BALGRUUF = person(0xff000806, 6000, 'Balgruuf', 'whiterun');
const PROVENTUS = person(0xff000807, 7000, 'Proventus', 'whiterun');
yes('P0 the whole gamemode loads over the stand-in', w.boot());
if (!w.loaded()) { console.log(w.loadError()); t.done(w); return; }
const ALL = [HULDA, BRILL, ERIKUR, BRENUIN, OLFINA, BALGRUUF, PROVENTUS];
ALL.forEach(w.arrive);
w.run(30000);
w.say(BRILL, '/office hold steward whiterun');
w.say(ERIKUR, '/office hold steward solitude');
w.say(BALGRUUF, '/office hold jarl whiterun');
const P = () => w.box().__thornswoodProperty;
const last = a => { const h = w.heard(a); return h.length ? h[h.length - 1] : ''; };
const holder = b => (P().holderOf(b) || {}).by;
const say = (a, line) => { w.say(a, line); return last(a); };
const row = (a, pid, b) => ((P().officeView(a, pid) || {}).buildings || []).find(x => x.id === b);
const named = (a, form, name) => w.row(a).inventory.entries.filter(e => e.baseId === w.idOf(form) && String(e.name || '').indexOf(name) >= 0);

// ------------------------------------------------------------- A. the list --
const list = P().officeView(BRILL, 2000).buildings;
yes('A1 Brill\'s list has Whiterun\'s places and no other hold\'s (' + list.length + ')', list.length > 50 &&
    list.every(b => b.hold === 'whiterun') && !row(BRILL, 2000, DIVINES) && !!row(ERIKUR, 3000, DIVINES));
const kinds = {};
list.forEach(b => { kinds[b.kind] = (kinds[b.kind] || 0) + 1; });
yes('A2 with its palace, jail, gates, temple and Hall of the Dead among the buildings (' + JSON.stringify(kinds) + ')',
    ['palace', 'jail', 'gate', 'temple', 'hall', 'building'].every(k => kinds[k] > 0));
yes('A3 no two gates have the same name', new Set(list.filter(b => b.kind === 'gate').map(b => b.name)).size === kinds.gate);
const free = row(BRILL, 2000, BREEZEHOME), palace = row(BRILL, 2000, DRAGONSREACH);
yes('A4 a house nobody holds is Brill\'s to give and not to take; the palace is both', free.give && !free.take && palace.give && palace.take);

// --------------------------------------------------- B. a place nobody holds --
const given = say(BRILL, '/office grant 1000 ' + BREEZEHOME);
yes('B1 Brill gives Breezehome to Hulda from the list (' + given + ')', holder(BREEZEHOME) === 1000 && P().claims()[BREEZEHOME].granted.by === 2000);
yes('B2 the deed and the master key are in Hulda\'s pack', named(HULDA, DEED_FORM, 'Breezehome').length === 1 && named(HULDA, KEY_FORM, 'Breezehome').length === 1);
yes('B3 Hulda is told who gave it (' + last(HULDA) + ')', /^Brill grants you Breezehome\./.test(last(HULDA)));
say(BRILL, '/office grant 1000 ' + KYNARETH);
yes('B4 a temple nobody holds is given in one press too', holder(KYNARETH) === 1000);

// ------------------------------------------------ C. a place somebody holds --
P().claims()[BREEZEHOME].rent = { amount: 50, everyDays: 7, owed: 30, since: Date.now() };
const swapped = say(BRILL, '/office grant 4000 ' + BREEZEHOME);
yes('C1 Brill gives it to Brenuin while Hulda holds it (' + swapped + ')', holder(BREEZEHOME) === 4000 && /Hulda no longer holds it\./.test(swapped));
yes('C2 Hulda is told (' + last(HULDA) + ')', /The Steward ends your claim on Breezehome\. Your deed and master key no longer work for it\./.test(last(HULDA)));
yes('C3 the rent goes on, with nothing owed by Brenuin and Hulda\'s 30 still owed', P().claims()[BREEZEHOME].rent.amount === 50 &&
    P().claims()[BREEZEHOME].rent.owed === 0 && JSON.stringify(P().arrears()[BREEZEHOME] || []).indexOf('30') >= 0);
w.activate(door[BREEZEHOME], HULDA);
yes('C4 Hulda\'s old deed takes nothing back at the door', holder(BREEZEHOME) === 4000);

// ----------------------------------------------- D. evict, and take back --
yes('D1 Brill evicts Brenuin (' + say(BRILL, '/evict ' + BREEZEHOME) + ')', !holder(BREEZEHOME) && /The Steward ends your claim on Breezehome/.test(last(BRENUIN)));
yes('D2 a house nobody holds is not taken (' + say(BRILL, '/office take ' + BREEZEHOME) + ')', !holder(BREEZEHOME));
yes('D3 a palace nobody holds is on the list, and not claimed from afar (' + say(BRILL, '/office take ' + DRAGONSREACH) + ')',
    row(BRILL, 2000, DRAGONSREACH).take && !row(BRILL, 2000, DRAGONSREACH).near && !holder(DRAGONSREACH) &&
    last(BRILL) === 'Stand at a door of Dragonsreach to claim it.');
w.moveTo(BRILL, TAMRIEL, [300, 0, 0]);
yes('D3 at its door it is offered', row(BRILL, 2000, DRAGONSREACH).near === true);
yes('D3 and claimed in one press (' + say(BRILL, '/office take ' + DRAGONSREACH) + ')',
    holder(DRAGONSREACH) === 2000 && named(BRILL, DEED_FORM, 'Dragonsreach').length === 1);
yes('D4 and the temple is taken back from Hulda (' + say(BRILL, '/office take ' + KYNARETH) + ')',
    holder(KYNARETH) === 2000 && /ends your claim on Temple of Kynareth/.test(last(HULDA)));
yes('D5 taken again, Brill is told they hold it (' + say(BRILL, '/office take ' + KYNARETH) + ')', /You hold Temple of Kynareth already/.test(last(BRILL)));
w.moveTo(BRILL, TAMRIEL, [18000, 0, 0]);
w.activate(door[BREEZEHOME], BRILL);
yes('D6 with both, Brill still claims a home of their own (' + say(BRILL, '/claim') + ')', holder(BREEZEHOME) === 2000);
say(BRILL, '/evict ' + BREEZEHOME);
w.moveTo(BRILL, TAMRIEL, [-9000, 0, 0]);

// ------------------------------------------------------- E. word by runner --
say(BRILL, '/office grant 5000 ' + MARE);
yes('E0 Olfina holds the Bannered Mare', holder(MARE) === 5000);
w.leave(OLFINA);
const before = w.heard(OLFINA).length;
say(BRILL, '/evict ' + MARE);
yes('E1 Olfina is away when it ends, and hears nothing yet', !holder(MARE) && w.heard(OLFINA).length === before);
yes('E2 the server restarts', w.restart().loaded);
ALL.forEach(w.arrive);
w.run(10 * 60000);
yes('E3 back in the world, a runner tells them (' + last(OLFINA) + ')',
    w.heard(OLFINA).some(l => /A runner from the steward's office of Whiterun finds you with word: your claim on The Bannered Mare was ended/.test(l)));

// ------------------------------------------------------------- F. refused --
yes('F1 Solitude\'s Steward gives nothing of Whiterun\'s (' + say(ERIKUR, '/office grant 1000 ' + BREEZEHOME) + ')', !holder(BREEZEHOME));
say(ERIKUR, '/office take ' + DRAGONSREACH);
yes('F2 nor takes its palace', holder(DRAGONSREACH) === 2000);
yes('F3 the Jarl gives a house (' + say(BALGRUUF, '/office grant 1000 ' + BREEZEHOME) + ')', holder(BREEZEHOME) === 1000);
yes('F4 and not a palace (' + say(BALGRUUF, '/office grant 1000 ' + DRAGONSREACH) + ')', holder(DRAGONSREACH) === 2000);
yes('F5 somebody with no office gives nothing (' + say(HULDA, '/office grant 4000 ' + BREEZEHOME) + ')', holder(BREEZEHOME) === 1000);
w.leave(OLFINA);
yes('F6 nothing is given to somebody who is not in the world (' + say(BRILL, '/office grant 5000 ' + MARE) + ')', !holder(MARE));
yes('F7 a dungeon with a claim rule is nobody\'s to give (' + say(BRILL, '/office grant 1000 ' + FELLGLOW) + ')', !holder(FELLGLOW));

// ------------------------------------------------- G. the Steward changes --
const files = w.readPrivate('allowed.json');
delete files.offices[2000];
w.writePrivate('allowed.json', files);
yes('G0 the server restarts with Proventus as Steward and Brill as nobody', w.restart().loaded);
ALL.forEach(w.arrive);
w.run(30000);
w.say(PROVENTUS, '/office hold steward whiterun');
w.moveTo(BRILL, TAMRIEL, [90000, 0, 0]);
yes('G1 Dragonsreach is still Brill\'s', holder(DRAGONSREACH) === 2000);
yes('G2 Proventus takes it back (' + say(PROVENTUS, '/office take ' + DRAGONSREACH) + ')', holder(DRAGONSREACH) === 7000 &&
    /ends your claim on Dragonsreach/.test(last(BRILL)));
yes('G3 and Brill gives nothing any more (' + say(BRILL, '/office grant 1000 ' + KYNARETH) + ')', holder(KYNARETH) === 2000);

// ------------------------------------------------ H. who has to be where --
const listed = () => P().officeView(PROVENTUS, 7000).grant.map(p => p.name);
w.moveTo(HULDA, TAMRIEL, [-9000 + 2500, 0, 0]);
w.moveTo(BRENUIN, TAMRIEL, [-9000 + 2700, 0, 0]);
yes('H1 only who is near is listed (' + listed().join(', ') + ')', listed().includes('Hulda') && !listed().includes('Brenuin') && !listed().includes('Brill'));
yes('H2 the server refuses anybody else (' + say(PROVENTUS, '/office grant 4000 ' + MARE) + ')', !holder(MARE) &&
    last(PROVENTUS) === 'Brenuin is not near you. Whoever you give a place to has to be there with you.');
yes('H3 and gives it to who is there (' + say(PROVENTUS, '/office grant 1000 ' + MARE) + ')', holder(MARE) === 1000);
w.leave(HULDA);
yes('H4 it is taken back from somebody who is not in the world (' + say(PROVENTUS, '/office take ' + MARE) + ')', holder(MARE) === 7000);

// ------------------------------------------- I. a city that has fallen --
// Kynareth's temple is Brill's from G3. The event's own locks are test-9721's; here is what the office does with one.
const events = w.box().__thornswoodWorldEvents, refusal = events.claimRefusal;
events.claimRefusal = b => b === KYNARETH ? 'Whiterun has fallen: nobody can claim this until it is over.' : refusal(b);
yes('I1 the Steward takes back nothing a world event holds (' + say(PROVENTUS, '/office take ' + KYNARETH) + ')',
    holder(KYNARETH) === 2000 && last(PROVENTUS) === 'Whiterun has fallen: nobody can claim this until it is over.');
events.claimRefusal = refusal;
yes('I2 and takes it once the event is over (' + say(PROVENTUS, '/office take ' + KYNARETH) + ')', holder(KYNARETH) === 7000);

yes('Z0 the gamemode stayed loaded without missing server methods (' + Object.keys(w.missing).join(', ') + ')', w.loaded() && !Object.keys(w.missing).length);
yes('Z1 no handler threw (' + w.faults.concat(w.threw).slice(0, 3).join(' | ') + ')', w.faults.length === 0 && w.threw.length === 0);
t.done(w);
