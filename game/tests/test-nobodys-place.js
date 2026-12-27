'use strict';
/*
  test-nobodys-place.js

  Scenario: systems/property.md, "What nobody may hold".

  Patrick, 23 December 2026: "Nobody should be able to claim the creation
  hall." The door table lists every door the plugins place, the nine doors of
  the creation cellar among them, so the cellar was offered and claimed like
  any building. The rule against it named the old hall's cell, in
  last-plugin-policy.json, and stayed there when creation moved. The WHOLE of
  game/gamemode.js over the stand-in server (tests/stand-in-server.js), with
  the content build's tables and chargen.json.

  Hulda holds nothing. Sven is staff.

    A  At each of the cellar's nine doors, looked at as the game asks, Hulda
       is offered no Claim, and her /claim is refused in words of its own.
    B  Staff cannot grant the cellar, and their Office page offers no Grant.
    C  A chest in the cellar is offered to nobody as storage, and the claim is
       refused.
    D  A gate standing inside a dungeon that is a world of its own is the
       dungeon's: Labyrinthian's and every tier copy's are offered to nobody
       and refused as the dungeon is.
    E  Everything else is as it was: Hulda is offered Breezehome and claims
       it, and a chest in an inn is offered to her as storage.
    Z  No handler threw and no missing server method was called.

  Read only, apart from its temp folders, which it removes.

      node game/tests/test-nobodys-place.js
*/
const standIn = require('../../tests/stand-in-server.js');
const t = standIn.checks();
const yes = t.yes;

const CHARGEN = require('../data/chargen.json');
const TIERS = require('../data/dungeon-tiers.json');
const BY_DOOR = require('../gamemode-tables/BUILDING_BY_DOOR.json');

const HALL = CHARGEN.hall.desc;
const HALL_DOORS = Object.keys(CHARGEN.hallDoors).map(k => CHARGEN.hallDoors[k]);
const LABYRINTHIAN = TIERS.places.filter(p => p.name === 'Labyrinthian')[0];
// The gate that stands in the maze's world, and its copy in each tier's: each
// is a site named after the door itself.
const WORLD = '1cdd9:Skyrim.esm';
const GATES = [['1e41f:Skyrim.esm', WORLD], ['2ec144:Thornswood-Content.esp', LABYRINTHIAN.copies[2].cells[WORLD]],
  ['2f0144:Thornswood-Content.esp', LABYRINTHIAN.copies[3].cells[WORLD]],
  ['2f4144:Thornswood-Content.esp', LABYRINTHIAN.copies[4].cells[WORLD]],
  ['2f8144:Thornswood-Content.esp', LABYRINTHIAN.copies[5].cells[WORLD]]];
yes('T1 the cellar has nine doors and Labyrinthian a world and four copies of it',
    HALL_DOORS.length === 9 && LABYRINTHIAN.cells.indexOf(WORLD) >= 0 && GATES.every(g => !!g[1]));
yes('T2 the door table gives each gate a site of its own', GATES.every(g => BY_DOOR[g[0]] === g[0]));

const STREET = '3c:Skyrim.esm', INN = '1605e:Skyrim.esm';
const BREEZEHOME = '165a8:Skyrim.esm';
const DOOR_BASE = '1a6f4:Skyrim.esm', CHEST_BASE = '10fde4:Skyrim.esm';
const DEED_FORM = '15493:Thornswood-Content.esp';
const w = standIn.world({
  name: 'nobodys-place',
  settings: { thornswoodDevs: [9000] },
  files: { 'private/allowed.json': { profiles: [1000, 9000], accounts: { 1000: 'acct-hulda', 9000: 'acct-sven' },
                                     devProfiles: [9000], staffRoleProfiles: [9000] } }
});
w.record(DOOR_BASE, 'DOOR');
w.record(CHEST_BASE, 'CONT');
w.record(DEED_FORM, 'BOOK');
w.record('15494:Thornswood-Content.esp', 'KEYM');
w.record('15495:Thornswood-Content.esp', 'MISC');
HALL_DOORS.forEach(d => {
  w.record(d.base, 'DOOR');
  w.record(d.ref, 'REFR');
  w.ref(w.idOf(d.ref), { base: d.base, cell: HALL, pos: d.pos });
});
GATES.forEach(g => w.ref(w.idOf(g[0]), { base: DOOR_BASE, cell: g[1], pos: [0, 0, 0] }));
const HOUSE_DOOR = w.idOf(Object.keys(BY_DOOR).sort().filter(d => BY_DOOR[d] === BREEZEHOME)[0]);
w.ref(HOUSE_DOOR, { base: DOOR_BASE, cell: STREET, pos: [0, 0, 0] });
const HALL_CHEST = w.idOf('2a1f0:Thornswood-Content.esp'), INN_CHEST = w.idOf('1ffff1:Skyrim.esm');
w.ref(HALL_CHEST, { base: CHEST_BASE, cell: HALL, pos: CHARGEN.hall.pos });
w.ref(INN_CHEST, { base: CHEST_BASE, cell: INN, pos: [0, 0, 0] });

const HULDA = w.person(0xff000801, { profileId: 1000, name: 'Hulda', town: 'whiterun', cell: STREET, pos: [40, 0, 0] });
const SVEN = w.person(0xff000802, { profileId: 9000, name: 'Sven', town: 'whiterun', cell: STREET, pos: [40, 40, 0] });
yes('P0 the whole gamemode loads over the stand-in', w.boot());
if (!w.loaded()) { t.done(w); }
[HULDA, SVEN].forEach(w.arrive);
w.run(30000);
const P = () => w.box().__thornswoodProperty;
const last = a => { const h = w.heard(a); return h.length ? h[h.length - 1] : ''; };
// Stand at a thing in its cell and look at it, the way the front plugin asks.
function lookAt(actor, ask, id) {
  const at = w.row(id), me = w.row(actor);
  me.worldOrCellDesc = at.worldOrCellDesc;
  me.pos = at.pos.slice();
  w.say(actor, ask + ' ' + (id >>> 0).toString(16));
  return ask === '/doorlook' ? w.row(actor).thornswoodDoorLine : w.row(actor).thornswoodStorageLine;
}
const NOT_HERE = 'This is where new characters are made, so nobody can claim it.';
const DUNGEON = 'This dungeon is open to visitors and cannot be claimed.';

// ------------------------------------------------------------ A. the doors --
HALL_DOORS.forEach(d => {
  const line = lookAt(HULDA, '/doorlook', w.idOf(d.ref));
  w.say(HULDA, '/claim');
  yes('A ' + d.ref + ' offers no Claim, and one sent anyway is refused (' + line.x + ' | ' + last(HULDA) + ')',
      line.x === '' && last(HULDA) === NOT_HERE && !P().holderOf(HALL));
});

// ------------------------------------------------------------ B. the staff --
lookAt(SVEN, '/doorlook', w.idOf(HALL_DOORS[0].ref));
yes('B1 the Office page offers staff no Grant for it', !((P().officeView(SVEN, 9000) || {}).door || {}).grant);
w.say(SVEN, '/office grant 1000');
yes('B2 and a grant is refused (' + last(SVEN) + ')', last(SVEN) === NOT_HERE && !P().holderOf(HALL));

// ------------------------------------------------------------ C. a chest --
yes('C1 a chest in the cellar offers no storage', lookAt(HULDA, '/storagelook', HALL_CHEST).x === '');
w.say(HULDA, '/storage claim ' + (HALL_CHEST >>> 0).toString(16));
yes('C2 and claiming it is refused (' + last(HULDA) + ')', last(HULDA) === NOT_HERE);

// ------------------------------------------------------------ D. the gates --
GATES.forEach(g => {
  const line = lookAt(HULDA, '/doorlook', w.idOf(g[0]));
  w.say(HULDA, '/claim');
  yes('D the gate ' + g[0] + ' offers no Claim, and is refused as the dungeon is (' + line.x + ' | ' + last(HULDA) + ')',
      line.x === '' && last(HULDA) === DUNGEON && !P().holderOf(g[0]));
});

// ------------------------------------------------- E. everything else as before --
yes('E1 Breezehome still offers Hulda a Claim', lookAt(HULDA, '/doorlook', HOUSE_DOOR).x === 'claim');
w.say(HULDA, '/claim');
yes('E2 and she claims it (' + last(HULDA) + ')', (P().holderOf(BREEZEHOME) || {}).by === 1000);
yes('E3 a chest in an inn still offers her storage', lookAt(HULDA, '/storagelook', INN_CHEST).v === 'claim');

t.done(w);
