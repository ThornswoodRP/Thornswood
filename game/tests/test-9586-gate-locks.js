'use strict';
/*
  test-9586-gate-locks.js

  Scenario: systems/property.md, "Locks and keys".

  Patrick, 27 December 2026 (#9586), on city gates: "They should all be
  lockable". scripts/dev/claim_sites.py had marked every gate it added as a way
  out, and a lock never turns on a way out, so a Steward who claimed one had
  nothing to lock. The WHOLE of game/gamemode.js over the stand-in server
  (tests/stand-in-server.js), with the content build's tables.

  Brill is Windhelm's Steward, Nenya Whiterun's. Hulda and Brenuin hold no office.

    A  Windhelm's gate: locked, nobody comes in from outside, and whoever is
       inside still leaves. Its other gate stays as it was.
    B  A gate that swings on open ground: one standing open is swung shut and
       locked, for both sides; it opens again unlocked.
    C  A building's own gate: its lock is apart from the building's doors, and
       only the holder is offered it.
    D  The claim ends: the building's doors and its gate are all unlocked.
    E  Guard buildings, the hold's working buildings and guild homes are
       offered to the Steward alone; a tomb is nobody's.
    Z  No handler threw and no missing server method was called.

  Read only, apart from its temp folder, which it removes.

      node game/tests/test-9586-gate-locks.js
*/
const standIn = require('../../tests/stand-in-server.js');
const t = standIn.checks();
const yes = t.yes;
const BY_DOOR = require('../gamemode-tables/BUILDING_BY_DOOR.json');
const WAY_OUT = require('../gamemode-tables/WAY_OUT.json');

const TAMRIEL = '3c:Skyrim.esm', WINDHELM = '1691d:Skyrim.esm', DOOR_BASE = '1a6f4:Skyrim.esm';
const CITY_GATE = '55fca:Skyrim.esm', CITY_OUT = '55fcb:Skyrim.esm', OTHER_IN = 'a17d3:Skyrim.esm', OTHER_OUT = 'a17d2:Skyrim.esm';
const HOLD_GATE = '7207d:Skyrim.esm', STABLES = '165a0:Skyrim.esm', STABLES_GATE = '10c00f:Skyrim.esm';
const BARRACKS = '580a2:Skyrim.esm', LIGHTHOUSE = '16a00:Skyrim.esm', JORRVASKR = '165b5:Skyrim.esm', TOMB = '1f288:Dragonborn.esm';
const doorInto = b => Object.keys(BY_DOOR).sort().filter(d => BY_DOOR[d] === b && !WAY_OUT[d])[0];

const w = standIn.world({ name: 'gate-locks', files: { 'private/allowed.json': {
  profiles: [1000, 2000, 3000, 4000],
  accounts: { 1000: 'acct-hulda', 2000: 'acct-brill', 3000: 'acct-nenya', 4000: 'acct-brenuin' },
  offices: { 2000: { steward: ['windhelm'] }, 3000: { steward: ['whiterun'] }, 4000: { steward: ['solitude'] } }
} } });
w.record(DOOR_BASE, 'DOOR');
w.record('15493:Thornswood-Content.esp', 'BOOK');
w.record('154e0:Thornswood-Content.esp', 'KEYM');
w.record('15494:Thornswood-Content.esp', 'KEYM');
w.record('15495:Thornswood-Content.esp', 'MISC');
const at = (desc, cell, pos, to) => w.ref(w.idOf(desc), { base: DOOR_BASE, cell, pos, teleport: to });
const pair = (out, inside, x) => {
  const o = at(out, TAMRIEL, [x, 0, 0], { door: w.idOf(inside), cell: WINDHELM, pos: [x, 100, 0] });
  return { out: o, in: at(inside, WINDHELM, [x, 0, 0], { door: o, cell: TAMRIEL, pos: [x, 100, 0] }) };
};
const city = pair(CITY_OUT, CITY_GATE, 10000), other = pair(OTHER_OUT, OTHER_IN, 20000);
const holdGate = at(HOLD_GATE, TAMRIEL, [30000, 0, 0]);
const stables = at(doorInto(STABLES), TAMRIEL, [40000, 0, 0]), stablesGate = at(STABLES_GATE, TAMRIEL, [40800, 0, 0]);
// Every other door of the stables stands somewhere too: a lock turns on all of them or says it did not.
Object.keys(BY_DOOR).filter(d => BY_DOOR[d] === STABLES && ![doorInto(STABLES), STABLES_GATE].includes(d))
  .forEach((d, i) => at(d, TAMRIEL, [41000 + i * 10, 500, 0]));
const sites = [BARRACKS, LIGHTHOUSE, JORRVASKR, TOMB].map((b, i) => at(doorInto(b), TAMRIEL, [50000 + i * 9000, 0, 0]));

const person = (id, profileId, name, town) => w.person(id, { profileId, name, town, cell: TAMRIEL, pos: [-9000, 0, 0] });
const HULDA = person(0xff000801, 1000, 'Hulda', 'whiterun'), BRILL = person(0xff000802, 2000, 'Brill', 'windhelm');
const NENYA = person(0xff000803, 3000, 'Nenya', 'whiterun'), BRENUIN = person(0xff000804, 4000, 'Brenuin', 'whiterun');
yes('P0 the whole gamemode loads over the stand-in', w.boot());
if (!w.loaded()) { console.log(w.loadError()); t.done(w); return; }
[HULDA, BRILL, NENYA, BRENUIN].forEach(w.arrive);
w.run(30000);
w.say(BRILL, '/office hold steward windhelm');
w.say(NENYA, '/office hold steward whiterun');
w.say(BRENUIN, '/office hold steward solitude');
const P = () => w.box().__thornswoodProperty;
const last = a => { const h = w.heard(a); return h.length ? h[h.length - 1] : ''; };
const holder = b => (P().holderOf(b) || {}).by;
const say = (a, line) => { w.say(a, line); return last(a); };
function lookAt(a, id) {
  const r = w.row(id);
  w.moveTo(a, r.worldOrCellDesc, r.pos);
  w.say(a, '/doorlook ' + (id >>> 0).toString(16));
  return w.row(a).thornswoodDoorLine;
}
const at2 = (a, id, line) => { lookAt(a, id); return say(a, line); };
const press = (a, id) => { const r = w.row(id); w.moveTo(a, r.worldOrCellDesc, r.pos); return w.activate(id, a); };
const locked = id => w.row(id).isLocked === true;

// ------------------------------------------------------- A. a city's gate --
yes('A1 Brill claims Windhelm\'s gate (' + at2(BRILL, city.out, '/claim') + ')', holder(BY_DOOR[CITY_GATE]) === 2000);
yes('A2 and is offered its lock', lookAt(BRILL, city.out).x === 'lock');
yes('A3 which turns (' + say(BRILL, '/lock') + ')', locked(city.out) && w.row(city.in).lockLatch === true);
yes('A4 nobody comes in from outside', press(HULDA, city.out).locked === true && w.row(HULDA).worldOrCellDesc === TAMRIEL);
const left = press(BRENUIN, city.in);
yes('A5 and whoever is inside still leaves', left.opened === true && w.row(BRENUIN).worldOrCellDesc === TAMRIEL && locked(city.out));
yes('A6 the city\'s other gate is as it was', !locked(other.out) && press(HULDA, other.out).opened === true);

// --------------------------------------------------- B. a gate that swings --
yes('B1 Nenya claims a gate of Whiterun\'s walls (' + at2(NENYA, holdGate, '/claim') + ')', holder(HOLD_GATE) === 3000);
w.row(holdGate).isOpen = true;
yes('B2 standing open, it is swung shut and locked (' + at2(NENYA, holdGate, '/lock') + ')', !w.row(holdGate).isOpen && locked(holdGate));
yes('B3 and opens for nobody', press(HULDA, holdGate).locked === true);
yes('B4 Hulda is offered no lock', lookAt(HULDA, holdGate).x === '');
yes('B5 unlocked, it opens (' + at2(NENYA, holdGate, '/unlock') + ')', !locked(holdGate) && press(HULDA, holdGate).opened === true);

// ------------------------------------------------ C. a building's own gate --
yes('C1 Hulda claims the stables (' + at2(HULDA, stables, '/claim') + ')', holder(STABLES) === 1000);
const line = lookAt(HULDA, stablesGate);
yes('C2 at its gate the lock offered is the gate\'s (' + line.n + ')', line.x === 'lock' && /'s gate$/.test(line.n) && line.d.length === 1);
yes('C3 it turns that one alone (' + say(HULDA, '/lock') + ')', locked(stablesGate) && !locked(stables));
yes('C4 at the door the lock offered is the building\'s, still open', lookAt(HULDA, stables).x === 'lock');
yes('C5 and it turns on its own (' + say(HULDA, '/lock') + ')', locked(stables) && locked(stablesGate));
yes('C6 the gate opens again and the door stays shut (' + at2(HULDA, stablesGate, '/unlock') + ')', !locked(stablesGate) && locked(stables));
yes('C7 Brenuin is offered neither', lookAt(BRENUIN, stables).x === '' && lookAt(BRENUIN, stablesGate).x === '');

// --------------------------------------------------- D. the claim ends --
at2(HULDA, stablesGate, '/lock');
yes('D0 both are locked', locked(stables) && locked(stablesGate));
yes('D1 the Steward ends the claim, and both are unlocked (' + say(NENYA, '/evict ' + STABLES) + ')',
    !holder(STABLES) && !locked(stables) && !locked(stablesGate));

// ------------------------------------------------- E. whose each kind is --
[['a guard building', 0, NENYA, BARRACKS, 'a guard building'], ['a building of the hold\'s own', 1, BRENUIN, LIGHTHOUSE, 'a building of the hold\'s own'],
  ['a guild\'s home', 2, NENYA, JORRVASKR, 'the home of a guild or an order']].forEach(row => {
  yes('E1 ' + row[0] + ' is offered to its Steward alone', lookAt(HULDA, sites[row[1]]).x === '' && lookAt(row[2], sites[row[1]]).x === 'claim');
  yes('E1 and refused to anybody else (' + at2(HULDA, sites[row[1]], '/claim') + ')',
      last(HULDA) === 'Only the steward of this hold can claim ' + row[4] + '.' && !holder(row[3]));
});
yes('E2 Jorrvaskr is claimed, and given (' + at2(NENYA, sites[2], '/claim') + ')', holder(JORRVASKR) === 3000 &&
    (w.moveTo(BRENUIN, TAMRIEL, w.row(NENYA).pos), say(NENYA, '/office grant 4000 ' + JORRVASKR), holder(JORRVASKR) === 4000));
yes('E3 a tomb is nobody\'s, a Steward\'s neither (' + at2(BRILL, sites[3], '/claim') + ')', !holder(TOMB) &&
    last(BRILL) === 'Nobody can claim a tomb, a sewer or holy ground.');

yes('Z0 the gamemode stayed loaded without missing server methods (' + Object.keys(w.missing).join(', ') + ')', w.loaded() && !Object.keys(w.missing).length);
yes('Z1 no handler threw (' + w.faults.concat(w.threw).slice(0, 3).join(' | ') + ')', w.faults.length === 0 && w.threw.length === 0);
t.done(w);
