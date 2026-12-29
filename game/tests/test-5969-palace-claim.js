'use strict';
/*
  test-5969-palace-claim.js

  Scenario: systems/property.md, "City entrances, palaces and jails".

  #5969. Patrick, 7 December 2026: "make the palace exteriors and interiors
  claimable by a steward only in the same manner as the City entrances and
  exits". scripts/dev/Build-PalaceTable.py writes each hold's palace
  buildings into the PALACE_BUILDING table, and the claim asks it as it asks
  for a city entrance. The WHOLE of game/gamemode.js over the stand-in server
  (tests/stand-in-server.js), with the content build's tables.

  Hulda holds nothing. Brill is Steward of Whiterun, Erikur Steward of
  Solitude, Balgruuf Jarl of Whiterun.

    T  The table names each hold's seat, Dragonsreach, the Blue Palace,
       Mistveil Keep, the Palace of the Kings, Understone Keep, the Jarl's
       Longhouses of Falkreath and Winterhold, Highmoon Hall and the White
       Hall, and Raven Rock none; and gives every palace building the hold
       the BUILDING_HOLD table gives it.
    A  At a door of every palace building, Hulda is offered no Claim and her
       /claim is refused, naming a palace, and nothing is held.
    B  At Dragonsreach, Solitude's Steward and Whiterun's Jarl are offered no
       Claim and refused.
    C  Whiterun's Steward is offered Claim from inside and out, the Office
       page offers no Grant, and a grant is refused; Brill claims
       Dragonsreach, and its Jarl's Quarters as well.
    D  A palace is not Brill's own property: Brill still claims Breezehome.
    E  Brill hands the Dragonsreach deed to Hulda, who holds no office, and
       she holds Dragonsreach when she opens its door.
    Z  No handler threw and no missing server method was called.

  Read only, apart from its temp folders, which it removes.

      node game\tests\test-5969-palace-claim.js
*/
const standIn = require('../../tests/stand-in-server.js');
const t = standIn.checks();
const yes = t.yes;

const PALACE = require('../gamemode-tables/PALACE_BUILDING.json');
const HOLD = require('../gamemode-tables/BUILDING_HOLD.json');
const BY_DOOR = require('../gamemode-tables/BUILDING_BY_DOOR.json');

// ------------------------------------------------------------ T. the table --
const SEATS = {
  '165a3:Skyrim.esm': 'whiterun', // Dragonsreach
  '16a04:Skyrim.esm': 'solitude', // the Blue Palace
  '16bd2:Skyrim.esm': 'riften', // Mistveil Keep
  '1677c:Skyrim.esm': 'windhelm', // the Palace of the Kings
  '16df2:Skyrim.esm': 'markarth', // Understone Keep
  '13a79:Skyrim.esm': 'falkreath', // Falkreath's Jarl's Longhouse
  '138cc:Skyrim.esm': 'morthal', // Highmoon Hall
  '13a80:Skyrim.esm': 'dawnstar', // the White Hall
  '13818:Skyrim.esm': 'winterhold' // Winterhold's Jarl's Longhouse
};
yes('T1 each hold\'s seat is its palace', Object.keys(SEATS).every(b => PALACE[b] === SEATS[b]));
yes('T2 Raven Rock has none', Object.keys(PALACE).every(b => PALACE[b] !== 'ravenrock'));
const otherHold = Object.keys(PALACE).filter(b => HOLD[b] !== PALACE[b]);
yes('T3 every palace building\'s hold is the one BUILDING_HOLD gives it (' + otherHold.join(', ') + ')', otherHold.length === 0);
yes('T4 Dragonsreach Dungeon, Castle Dour and the hold\'s houses are no palace',
    !PALACE['3a8d1:Skyrim.esm'] && !PALACE['165a8:Skyrim.esm'] && !PALACE['16a06:Skyrim.esm'] &&
    Object.keys(PALACE).length >= Object.keys(SEATS).length);

// One door of each building, by BUILDING_BY_DOOR.
const DOOR_OF = {};
Object.keys(BY_DOOR).sort().forEach(d => { if (!DOOR_OF[BY_DOOR[d]]) { DOOR_OF[BY_DOOR[d]] = d; } });
const DRAGONSREACH = '165a3:Skyrim.esm';
const QUARTERS = '80c6a:Skyrim.esm';
const BREEZEHOME = '165a8:Skyrim.esm';

const w = standIn.world({
  name: 'palace-claim',
  files: {
    'private/allowed.json': {
      profiles: [1000, 2000, 3000, 4000],
      accounts: { 1000: 'acct-hulda', 2000: 'acct-brill', 3000: 'acct-erikur', 4000: 'acct-balgruuf' },
      offices: { 2000: { steward: ['whiterun'] }, 3000: { steward: ['solitude'] }, 4000: { jarl: ['whiterun'] } }
    }
  }
});
const CELL = '3c:Skyrim.esm';
const DOOR_BASE = '1a6f4:Skyrim.esm';
const DEED_FORM = '15493:Thornswood-Content.esp';
w.record(DOOR_BASE, 'DOOR');
w.record(DEED_FORM, 'BOOK');
w.record('15494:Thornswood-Content.esp', 'KEYM');
w.record('15495:Thornswood-Content.esp', 'MISC');
const DEED = w.idOf(DEED_FORM);
// The doors stand further apart than a farm reaches (claimRadius, 1200).
const APART = 5000;
const placed = {};
Object.keys(PALACE).concat([BREEZEHOME]).forEach((b, i) => {
  const id = w.idOf(DOOR_OF[b]);
  placed[b] = id;
  w.ref(id, { base: DOOR_BASE, cell: CELL, pos: [i * APART, 0, 0] });
});
// Dragonsreach from inside too: a door of it that stands in the Jarl's Quarters.
const INSIDE = Object.keys(BY_DOOR).filter(d => BY_DOOR[d] === DRAGONSREACH && d !== DOOR_OF[DRAGONSREACH])[0];
w.ref(w.idOf(INSIDE), { base: DOOR_BASE, cell: CELL, pos: [0, APART, 0] });

const HULDA = w.person(0xff000801, { profileId: 1000, name: 'Hulda', town: 'whiterun', cell: CELL, pos: [40, 0, 0] });
const BRILL = w.person(0xff000802, { profileId: 2000, name: 'Brill', town: 'whiterun', cell: CELL, pos: [40, 40, 0] });
const ERIKUR = w.person(0xff000803, { profileId: 3000, name: 'Erikur', town: 'solitude', cell: CELL, pos: [80, 0, 0] });
const BALGRUUF = w.person(0xff000804, { profileId: 4000, name: 'Balgruuf', town: 'whiterun', cell: CELL, pos: [80, 40, 0] });

yes('P0 the whole gamemode loads over the stand-in', w.boot());
if (!w.loaded()) { t.done(w); }
[HULDA, BRILL, ERIKUR, BALGRUUF].forEach(w.arrive);
w.run(30000);
w.say(BRILL, '/office hold steward whiterun');
w.say(ERIKUR, '/office hold steward solitude');
w.say(BALGRUUF, '/office hold jarl whiterun');
const P = () => w.box().__thornswoodProperty;
function last(a) { const h = w.heard(a); return h.length ? h[h.length - 1] : ''; }
yes('P1 the gamemode knows the palaces', Object.keys(PALACE).every(b => P().isPalace(b)) && !P().isPalace(BREEZEHOME));

// ------------------------------------------------------ A. not for Hulda --
const offered = [], taken = [], words = [];
Object.keys(PALACE).forEach(b => {
  w.activate(placed[b], HULDA);
  if (w.row(HULDA).thornswoodDoorLine.x !== '') { offered.push(b); }
  w.say(HULDA, '/claim');
  if (P().holderOf(b)) { taken.push(b); P().unclaimFor(1000, 'property'); }
  if (last(HULDA) !== 'Only the steward of this hold can claim a palace.') { words.push(b + ': ' + last(HULDA)); }
});
yes('A1 no palace building offers Hulda a Claim (' + offered.join(', ') + ')', offered.length === 0);
yes('A2 her claim is refused at every one (' + taken.join(', ') + ')', taken.length === 0);
yes('A3 and the refusal names a palace (' + words.slice(0, 2).join(' | ') + ')', words.length === 0);

// ----------------------------------------------- B. not another office --
[ERIKUR, BALGRUUF].forEach(a => {
  const who = w.row(a).profileId === 3000 ? 'Solitude\'s Steward' : 'Whiterun\'s Jarl';
  w.activate(placed[DRAGONSREACH], a);
  yes('B ' + who + ' is offered no Claim at Dragonsreach', w.row(a).thornswoodDoorLine.x === '');
  w.say(a, '/claim');
  yes('B ' + who + '\'s claim is refused (' + last(a) + ')', !P().holderOf(DRAGONSREACH));
  if (P().holderOf(DRAGONSREACH)) { P().unclaimFor(w.row(a).profileId, 'property'); }
});

// ------------------------------------------------- C. the hold's Steward --
w.activate(placed[DRAGONSREACH], BRILL);
yes('C1 Whiterun\'s Steward is offered Claim from outside', w.row(BRILL).thornswoodDoorLine.x === 'claim');
w.activate(w.idOf(INSIDE), BRILL);
yes('C2 and from inside', w.row(BRILL).thornswoodDoorLine.x === 'claim');
w.activate(placed[DRAGONSREACH], BALGRUUF);
w.say(BALGRUUF, '/office grant 1000');
yes('C3 the Jarl gives the palace to nobody (' + last(BALGRUUF) + ')',
    !P().holderOf(DRAGONSREACH) && /Only the Steward of Whiterun gives a palace\./.test(last(BALGRUUF)));
w.activate(placed[QUARTERS], BRILL);
w.say(BRILL, '/office grant 1000');
yes('C4 the Steward gives the unheld Jarl\'s Quarters to Hulda in one press (#9586) (' + last(BRILL) + ')',
    (P().holderOf(QUARTERS) || {}).by === 1000);
w.say(BRILL, '/evict');
yes('C4 and evicts them again (' + last(BRILL) + ')', !P().holderOf(QUARTERS));
w.activate(placed[DRAGONSREACH], BRILL);
w.say(BRILL, '/claim');
yes('C5 Brill claims Dragonsreach (' + last(BRILL) + ')', (P().holderOf(DRAGONSREACH) || {}).by === 2000);
w.activate(placed[QUARTERS], BRILL);
w.say(BRILL, '/claim');
yes('C6 and its Jarl\'s Quarters (' + last(BRILL) + ')', (P().holderOf(QUARTERS) || {}).by === 2000);

// ---------------------------------------------------- D. not her own one --
w.activate(placed[BREEZEHOME], BRILL);
yes('D1 holding the palace, Brill is still offered Claim at Breezehome', w.row(BRILL).thornswoodDoorLine.x === 'claim');
w.say(BRILL, '/claim');
yes('D2 and claims it as her own (' + last(BRILL) + ')', (P().holderOf(BREEZEHOME) || {}).by === 2000);

// ------------------------------------------------------- E. by the deed --
const pack = w.row(BRILL).inventory.entries;
const at = pack.findIndex(e => e.baseId === DEED && e.name && e.name.indexOf(P().nameOf(DRAGONSREACH)) >= 0 &&
                               e.name.indexOf('Quarters') < 0);
yes('E1 Dragonsreach has a numbered deed in Brill\'s pack', at >= 0);
if (at >= 0) {
  const [entry] = pack.splice(at, 1);
  w.give(HULDA, DEED, 1, { name: entry.name });
  w.activate(placed[DRAGONSREACH], HULDA);
  yes('E2 Hulda, with no office, holds Dragonsreach once she opens its door with the deed',
      (P().holderOf(DRAGONSREACH) || {}).by === 1000);
}

yes('Z the gamemode stayed loaded without missing server methods', w.loaded() && Object.keys(w.missing).length === 0);
yes('Z no handler threw and nothing the engine would refuse was done (' + w.faults.slice(0, 3).join(' | ') + ')', w.faults.length === 0);
t.done(w);
