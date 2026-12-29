'use strict';
/*
  test-10371-claim-rules.js

  Scenario: systems/property.md, "City entrances, palaces and jails", "What
  nobody may hold" and "Storage".

  Patrick, 23 December 2026 (#10371): "the jails, dungeons, and jail cells
  need to be only claimable by a stweard just like the gates and palacles.
  ALso the storage inside of the palces, and dungeons and jail cells should
  also only be claimable by a steward", one free storage each "just like one
  free property", "SOmeone who has a claim over a property should automically
  gain the claim of all the storage inside of said property or like if it's on
  the proch of a builing or something", and "the
  dungeons that are perment dungeons and not claimable afterwards people
  should not be able to claim the property or any sotrage inside". The WHOLE
  of game/gamemode.js over the stand-in server (tests/stand-in-server.js),
  with the content build's tables.

  Hulda and Brenuin hold no office. Brill is Whiterun's Steward, Nenya
  Falkreath's.

    T  The DUNGEON_PLACE table: dungeons with no loot tier are in it, the
       Tribune's world too; working mines, jails and palaces are not.
    A  A jail is offered to its Steward alone, and is not Brill's own
       property: Brill claims Breezehome beside it.
    B  Storage in a palace and a jail is offered to the Steward alone, and is
       not the one storage they claim of their own. Hulda claims one storage
       and is refused a second.
    C  A dungeon with no loot tier, a gate that stands in one, and the chests
       in it and on its ground outdoors are claimed by nobody. Nor are the
       chests of the outdoor camps, whatever ground they stand on, before a
       clear. A working mine is claimed.
    D  Hulda claims the Frozen Hearth. The chests in it, in its cellar, on
       its porch, on its balcony and in its yard are Hulda's with no claim:
       they open for Hulda and not for Brenuin, and nobody is offered them. A
       chest beyond the yard and one by another house's door are not.
    E  Brenuin's chest in the inn's cellar, claimed before: the claim ends and
       everything in it goes back to Brenuin, once, also when the server
       stops before it kept the emptied chest.
    F  The holder of Falkreath Barracks does not hold the jail's storage.
    H  Whose each gate is (#9586, Patrick, 27 December: "yeah so that means
       like gates and stuff too"): a hold's gate, a temple and a Hall of the
       Dead are its Steward's, and so is the storage in them; a building's own
       gate goes with the building; a gate in the wild is nobody's. A cellar
       with a hatch of its own on the street goes with its house. Inside a
       walled city a yard is smaller, and a market stall is in nobody's.
    G  The register from before the rules: at the first start a claim on a
       dungeon and on storage in one end, what was in the chest is owed back,
       and a jail somebody holds stays theirs. A second start changes nothing.
    Z  No handler threw and no missing server method was called.

  Read only, apart from its temp folders, which it removes.

      node game/tests/test-10371-claim-rules.js
*/
const standIn = require('../../tests/stand-in-server.js');
const t = standIn.checks();
const yes = t.yes;

const DUNGEON = require('../gamemode-tables/DUNGEON_PLACE.json');
const PALACES = require('../gamemode-tables/PALACE_BUILDING.json');
const JAILS = require('../gamemode-tables/JAIL_BUILDING.json');
const BY_DOOR = require('../gamemode-tables/BUILDING_BY_DOOR.json');
const WAY_OUT = require('../gamemode-tables/WAY_OUT.json');

const DRAGONSREACH = '165a3:Skyrim.esm', DUNGEON_JAIL = '4a376:Skyrim.esm', BREEZEHOME = '165a8:Skyrim.esm';
const HEARTH = '13814:Skyrim.esm', CELLAR = '5d01d:Skyrim.esm', CELLAR_DOOR = '5d58a:Skyrim.esm';
const BARRACKS = 'ef325:Skyrim.esm', FALKREATH_JAIL = 'ef324:Skyrim.esm', FALKREATH_JAIL_DOOR = 'ef3a1:Skyrim.esm';
const TREVA = '15200:Skyrim.esm', MIDDEN = '2bcd7:Skyrim.esm', TRIBUNE = '21edb:Skyrim.esm', STEAMSCORCH = '13901:Skyrim.esm';
const HOLD_GATE = '7207d:Skyrim.esm', STABLES = '165a0:Skyrim.esm', STABLES_GATE = '10c00f:Skyrim.esm', WILD_GATE = '10fc36:Skyrim.esm';
const KYNARETH = '165a7:Skyrim.esm', HALL = '165aa:Skyrim.esm', MAUHULAKH = '15238:Skyrim.esm', MAUHULAKH_CELLAR = '5015d:Skyrim.esm';
// Ustengrav got its tier after the claim rules, Fort Fellhammer had one before them.
const USTENGRAV = '152aa:Skyrim.esm', FELLHAMMER = '15284:Skyrim.esm';
// White River Watch became a dungeon after Main's build of 24 December, and Yngvild was one with no tier in it.
const WHITE_RIVER = '151f9:Skyrim.esm', YNGVILD = '151f4:Skyrim.esm';
const INN = '1605e:Skyrim.esm', TAMRIEL = '3c:Skyrim.esm';

// ------------------------------------------------------------ T. the table --
yes('T1 a fort with no loot tier, the Midden and the Tribune are dungeon places', [TREVA, MIDDEN, TRIBUNE].every(d => DUNGEON[d] === 1));
yes('T2 a working mine, a miner\'s house and an inn are not', [STEAMSCORCH, '198dd:Skyrim.esm', INN].every(d => !DUNGEON[d]));
const both = Object.keys(PALACES).concat(Object.keys(JAILS)).filter(d => DUNGEON[d]);
yes('T3 no palace and no jail is (' + both.join(', ') + ')', both.length === 0);
const gates = Object.keys(DUNGEON).filter(d => BY_DOOR[d] === d);
yes('T4 the gates that stand in a dungeon are (' + gates.length + ')', gates.length > 100);

const WHITERUN = '1a26f:Skyrim.esm', STALL = require('../data/market-stalls.json').stalls.find(s => s.world === TAMRIEL);
const DEAD_MANS = '3a184:Skyrim.esm';
const DOOR_BASE = '1a6f4:Skyrim.esm', CHEST_BASE = '10fde4:Skyrim.esm', CHEESE = '64b32:Skyrim.esm';
const GROUND = TAMRIEL + ' 50,50';
const doorInto = b => Object.keys(BY_DOOR).sort().filter(d => BY_DOOR[d] === b && !WAY_OUT[d])[0];
const otherDoor = b => Object.keys(BY_DOOR).sort().filter(d => BY_DOOR[d] === b && !WAY_OUT[d])[1];
const PEOPLE = { profiles: [1000, 2000, 3000, 4000], accounts: { 1000: 'acct-hulda', 2000: 'acct-brill', 3000: 'acct-nenya', 4000: 'acct-brenuin' },
  offices: { 2000: { steward: ['whiterun'] }, 3000: { steward: ['falkreath'] } } };

function town(name, register) {
  const files = { 'private/allowed.json': PEOPLE };
  if (register) { files['private/property.json'] = register; }
  const w = standIn.world({ name: name, files: files,
    // The ground of a dungeon outdoors, on a square no other place stands on.
    tables: { DUNGEON_PLACE: Object.assign({ [GROUND]: 1 }, DUNGEON) } });
  w.record(DOOR_BASE, 'DOOR');
  w.record(CHEST_BASE, 'CONT');
  w.record(CHEESE, 'ALCH');
  w.record('15493:Thornswood-Content.esp', 'BOOK');
  w.record('15494:Thornswood-Content.esp', 'KEYM');
  w.record('15495:Thornswood-Content.esp', 'MISC');
  w.doorAt = (desc, cell, pos) => w.ref(w.idOf(desc), { base: DOOR_BASE, cell: cell, pos: pos });
  let next = 0x1ff000;
  w.chestAt = (cell, pos, things) => w.ref(w.idOf((next++).toString(16) + ':Skyrim.esm'), { base: CHEST_BASE, cell: cell, pos: pos || [0, 0, 0],
    inventory: { entries: things || [] } });
  return w;
}
function people(w) {
  return {
    HULDA: w.person(0xff000801, { profileId: 1000, name: 'Hulda', town: 'whiterun', cell: TAMRIEL, pos: [0, 0, 0] }),
    BRILL: w.person(0xff000802, { profileId: 2000, name: 'Brill', town: 'whiterun', cell: TAMRIEL, pos: [0, 0, 0] }),
    NENYA: w.person(0xff000803, { profileId: 3000, name: 'Nenya', town: 'falkreath', cell: TAMRIEL, pos: [0, 0, 0] }),
    BRENUIN: w.person(0xff000804, { profileId: 4000, name: 'Brenuin', town: 'whiterun', cell: TAMRIEL, pos: [0, 0, 0] })
  };
}
const last = (w, a) => { const h = w.heard(a); return h.length ? h[h.length - 1] : ''; };
function lookAt(w, actor, ask, id) {
  const at = w.row(id);
  w.moveTo(actor, at.worldOrCellDesc, at.pos);
  w.say(actor, ask + ' ' + (id >>> 0).toString(16));
  return ask === '/doorlook' ? w.row(actor).thornswoodDoorLine : w.row(actor).thornswoodStorageLine;
}
const claimDoor = (w, a, id) => { lookAt(w, a, '/doorlook', id); w.say(a, '/claim'); return last(w, a); };
const claimChest = (w, a, id) => { lookAt(w, a, '/storagelook', id); w.say(a, '/storage claim ' + (id >>> 0).toString(16)); return last(w, a); };
const offers = (w, a, id) => lookAt(w, a, '/storagelook', id).v === 'claim';
function opens(w, a, id) {
  const at = w.row(id);
  w.moveTo(a, at.worldOrCellDesc, at.pos);
  const r = w.activate(id, a);
  if (r.opened) { w.activate(id, a); }
  return r.opened;
}

// ------------------------------------------------------------- the world --
const w = town('claim-rules');
const CHEESE_ID = w.idOf(CHEESE);
const D = {
  jail: w.doorAt(doorInto(DUNGEON_JAIL), TAMRIEL, [100000, 0, 0]),
  breezehome: w.doorAt(doorInto(BREEZEHOME), TAMRIEL, [110000, 0, 0]),
  treva: w.doorAt(doorInto(TREVA), TAMRIEL, [120000, 0, 0]),
  gate: w.doorAt(gates[0], TAMRIEL, [130000, 0, 0]),
  mine: w.doorAt(doorInto(STEAMSCORCH), TAMRIEL, [140000, 0, 0]),
  hearth: w.doorAt(Object.keys(BY_DOOR).sort().filter(d => BY_DOOR[d] === HEARTH && d !== CELLAR_DOOR && !WAY_OUT[d])[0], TAMRIEL, [150000, 0, 0]),
  cellar: w.doorAt(CELLAR_DOOR, HEARTH, [500, 0, 0]),
  barracks: w.doorAt(doorInto(BARRACKS), TAMRIEL, [160000, 0, 0]),
  falkreathJail: w.doorAt(FALKREATH_JAIL_DOOR, BARRACKS, [0, 0, 0]),
  // Another house, its door 700 units along the street from the inn's.
  next: w.doorAt(doorInto(INN), TAMRIEL, [150700, 0, 0]),
  holdGate: w.doorAt(HOLD_GATE, TAMRIEL, [109000, 0, 0]),
  stables: w.doorAt(doorInto(STABLES), TAMRIEL, [180000, 0, 0]), stablesGate: w.doorAt(STABLES_GATE, TAMRIEL, [181000, 0, 0]),
  wildGate: w.doorAt(WILD_GATE, TAMRIEL, [190000, 0, 0]),
  kynareth: w.doorAt(doorInto(KYNARETH), TAMRIEL, [200000, 0, 0]), hall: w.doorAt(doorInto(HALL), TAMRIEL, [210000, 0, 0]),
  cityGate: w.doorAt('1b1f3:Skyrim.esm', WHITERUN, [9000, 0, 0]), mare: w.doorAt(otherDoor(INN), WHITERUN, [0, 0, 0]),
  byStall: w.doorAt(doorInto(DEAD_MANS), STALL.world, [STALL.pos[0] + 400, STALL.pos[1], STALL.pos[2]]),
  longhouse: w.doorAt(doorInto(MAUHULAKH), TAMRIEL, [220000, 0, 0]), hatch: w.doorAt(doorInto(MAUHULAKH_CELLAR), TAMRIEL, [220600, 0, 0])
};
const C = {
  palace: w.chestAt(DRAGONSREACH), jail: w.chestAt(DUNGEON_JAIL), jailTwo: w.chestAt(DUNGEON_JAIL, [50, 0, 0]),
  inn: w.chestAt(INN), innTwo: w.chestAt(INN, [50, 0, 0]),
  treva: w.chestAt(TREVA), ground: w.chestAt(TAMRIEL, [50 * 4096 + 10, 50 * 4096 + 10, 0]), tribune: w.chestAt(TRIBUNE),
  hearth: w.chestAt(HEARTH), cellar: w.chestAt(CELLAR, [0, 0, 0], [{ baseId: CHEESE_ID, count: 7 }, { baseId: 0xf, count: 120 }]),
  porch: w.chestAt(TAMRIEL, [150200, 100, 20]), over: w.chestAt(TAMRIEL, [150200, 100, 400]),
  yard: w.chestAt(TAMRIEL, [150000, 2000, 0]), far: w.chestAt(TAMRIEL, [150000, 2600, 0]),
  kynareth: w.chestAt(KYNARETH), byKynareth: w.chestAt(TAMRIEL, [200000, 300, 0]), longhouseCellar: w.chestAt(MAUHULAKH_CELLAR), nextDoor: w.chestAt(TAMRIEL, [150450, 0, 0]),
  // The Bannered Mare's door in Whiterun's own world: a barrel at it, one across the market, and one at a stall outside the walls.
  byMare: w.chestAt(WHITERUN, [0, 900, 0]), market: w.chestAt(WHITERUN, [0, 1100, 0]), atStall: w.chestAt(STALL.world, STALL.pos),
  falkreathJail: w.chestAt(FALKREATH_JAIL), barracks: w.chestAt(BARRACKS)
};
const { HULDA, BRILL, NENYA, BRENUIN } = people(w);
yes('P0 the whole gamemode loads over the stand-in', w.boot());
if (!w.loaded()) { console.log(w.loadError()); t.done(w); return; }
[HULDA, BRILL, NENYA, BRENUIN].forEach(w.arrive);
w.run(30000);
w.say(BRILL, '/office hold steward whiterun');
w.say(NENYA, '/office hold steward falkreath');
const P = () => w.box().__thornswoodProperty;
const holder = b => (P().holderOf(b) || {}).by;

// ------------------------------------------------------------- A. a jail --
const JAIL_NO = 'Only the steward of this hold can claim a jail.';
yes('A1 the Dragonsreach Dungeon offers Hulda no Claim', lookAt(w, HULDA, '/doorlook', D.jail).x === '');
yes('A2 and refuses one sent anyway (' + claimDoor(w, HULDA, D.jail) + ')', last(w, HULDA) === JAIL_NO && !holder(DUNGEON_JAIL));
yes('A3 Falkreath\'s Steward is refused it too', claimDoor(w, NENYA, D.jail) === JAIL_NO && !holder(DUNGEON_JAIL));
yes('A4 Whiterun\'s Steward is offered it', lookAt(w, BRILL, '/doorlook', D.jail).x === 'claim');
yes('A5 and claims it (' + claimDoor(w, BRILL, D.jail) + ')', holder(DUNGEON_JAIL) === 2000);
claimDoor(w, BRILL, D.breezehome);
yes('A6 and still claims a home of their own (' + last(w, BRILL) + ')', holder(BREEZEHOME) === 2000);

// ------------------------------------------ B. a palace's and a jail's storage --
// The jail is nobody's again, so its chests are nobody's yet.
delete P().claims()[DUNGEON_JAIL];
yes('B1 a chest in Dragonsreach and one in its dungeon offer Hulda nothing', !offers(w, HULDA, C.palace) && !offers(w, HULDA, C.jail));
yes('B2 and a claim is refused (' + claimChest(w, HULDA, C.palace) + ' | ' + claimChest(w, HULDA, C.jail) + ')',
    last(w, HULDA) === 'Only the steward of this hold claims storage of a jail.' && Object.keys(P().storage()).length === 0);
claimChest(w, BRILL, C.palace); claimChest(w, BRILL, C.jail); claimChest(w, BRILL, C.jailTwo);
yes('B3 the Steward claims all three (' + last(w, BRILL) + ')', Object.keys(P().storage()).length === 3);
claimChest(w, BRILL, C.inn);
yes('B4 and one of their own beside them (' + last(w, BRILL) + ')', Object.keys(P().storage()).length === 4);
yes('B5 but not two', !offers(w, BRILL, C.innTwo) && claimChest(w, BRILL, C.innTwo) !== '' && Object.keys(P().storage()).length === 4);

// ----------------------------------------------------------- C. a dungeon --
[['a fort with no loot tier', D.treva, TREVA], ['a gate that stands in a dungeon', D.gate, gates[0]]].forEach(row => {
  const line = lookAt(w, HULDA, '/doorlook', row[1]);
  yes('C ' + row[0] + ' is offered to nobody and refused (' + claimDoor(w, HULDA, row[1]) + ')',
      line.x === '' && last(w, HULDA) === 'This dungeon is open to visitors and cannot be claimed.' && !holder(row[2]));
});
[['the fort', C.treva], ['the ground of a dungeon outdoors', C.ground], ['the Tribune', C.tribune]].forEach(row => {
  yes('C a chest on or in ' + row[0] + ' is offered to nobody and refused (' + claimChest(w, HULDA, row[1]) + ')',
      !offers(w, HULDA, row[1]) && /nobody's storage/.test(last(w, HULDA)));
});
// Out in the world on ground no dungeon stands on: the camps with tiers (#9587) and an end chest outside its rooms (#8628).
const CAMPS = require('../data/dungeon-camps.json').camps, TIERS = require('../data/dungeon-tiers.json').places;
// Each is stood on such ground here, since only some of them have it in the game.
const outdoors = [].concat.apply([], CAMPS.map(c => Object.keys(c.chests).map(ref => [c.name, ref])))
  .concat(TIERS.filter(p => p.endChest).map(p => [p.name, p.endChest.ref]));
const taken = outdoors.filter(row => {
  const id = w.ref(w.idOf(row[1]), { base: CHEST_BASE, cell: TAMRIEL, pos: [240000, 0, 0] });
  return offers(w, HULDA, id) || !/nobody's storage/.test(claimChest(w, HULDA, id));
}).map(row => row[0] + ' ' + row[1]);
yes('C every chest of an outdoor camp, and an end chest outside its rooms, is offered to nobody and refused (' + outdoors.length + '; ' + taken.join(', ') + ')',
    !DUNGEON[TAMRIEL + ' 58,0'] && outdoors.length > 20 && taken.length === 0);
yes('C a working mine is claimed (' + claimDoor(w, NENYA, D.mine) + ')', holder(STEAMSCORCH) === 3000);

// ------------------------------------------------- E, first half: Brenuin's chest --
claimChest(w, BRENUIN, C.cellar);
yes('E1 Brenuin claims a chest in the inn\'s cellar while nobody holds the inn (' + last(w, BRENUIN) + ')',
    P().storageHolder(w.descOf(C.cellar)).by === 4000);
const had = w.count(BRENUIN, CHEESE_ID), gold = w.count(BRENUIN, 0xf);

// ------------------------------------------------------ D. a held building --
yes('D0 the porch is anybody\'s to claim while nobody holds the inn', offers(w, HULDA, C.porch));
claimDoor(w, HULDA, D.hearth);
yes('D1 Hulda claims the Frozen Hearth, and is told its storage comes with it (' + last(w, HULDA) + ')',
    holder(HEARTH) === 1000 && /The storage inside it and around it is yours with it\./.test(last(w, HULDA)));
[['the inn', C.hearth], ['its cellar', C.cellar], ['its porch', C.porch], ['its balcony', C.over], ['its yard', C.yard]].forEach(row => {
  yes('D2 the chest in or on ' + row[0] + ' opens for Hulda and not for Brenuin',
      P().storageHouse(row[1]) === HEARTH && opens(w, HULDA, row[1]) && !opens(w, BRENUIN, row[1]));
  yes('D3 and is offered to neither (' + claimChest(w, BRENUIN, row[1]) + ')',
      !offers(w, HULDA, row[1]) && !offers(w, BRENUIN, row[1]) && /somebody holds, so it is theirs/.test(last(w, BRENUIN)));
});
[['beyond the yard', C.far], ['by the next house\'s door', C.nextDoor]].forEach(row => {
  yes('D4 the chest ' + row[0] + ' is not Hulda\'s', P().storageHouse(row[1]) === '' && offers(w, HULDA, row[1]));
});
yes('D5 Hulda still has the one storage of their own to claim (' + claimChest(w, HULDA, C.far) + ')',
    P().storageHolder(w.descOf(C.far)).by === 1000);
yes('D6 and no second', !offers(w, HULDA, C.nextDoor));

// ----------------------------------------------- E. somebody else's chest --
w.run(30000);
yes('D9 what Hulda takes from the inn\'s chests, its cellar\'s and its porch\'s is no theft (#9080)',
    [C.hearth, C.cellar, C.porch].every(id => P().ownerOfPlace(id) === HULDA));
yes('D10 and the chest by another house\'s door is not Hulda\'s', P().ownerOfPlace(C.nextDoor) !== HULDA);
yes('E2 Brenuin\'s claim ended and the chest is empty', !P().storageHolder(w.descOf(C.cellar)) && !w.row(C.cellar).inventory.entries.length);
yes('E3 everything in it is in Brenuin\'s pack (' + (w.count(BRENUIN, CHEESE_ID) - had) + ' and ' + (w.count(BRENUIN, 0xf) - gold) + ')',
    w.count(BRENUIN, CHEESE_ID) - had === 7 && w.count(BRENUIN, 0xf) - gold === 120);
yes('E4 and Brenuin was told why', w.heard(BRENUIN).concat(w.notified).some(l => /Hulda holds .* now, so .* is no longer yours/.test(String(l))));
// The engine stopped before it kept the emptied chest: it comes back full and without its mark.
w.row(C.cellar).inventory = { entries: [{ baseId: CHEESE_ID, count: 7 }, { baseId: 0xf, count: 120 }] };
delete w.row(C.cellar).thornswoodStorageEmptied;
w.restart();
yes('E5 a chest the engine never kept empty is emptied at the next start', !w.row(C.cellar).inventory.entries.length);
w.row(C.cellar).inventory = { entries: [{ baseId: CHEESE_ID, count: 2 }] };
w.restart();
yes('E6 what Hulda put in since stays there over the next', w.count(C.cellar, CHEESE_ID) === 2);
w.restart();
yes('E7 and the one after', w.count(C.cellar, CHEESE_ID) === 2);

// -------------------------------------------- F. a jail behind a barracks --
[HULDA, BRILL, NENYA, BRENUIN].forEach(w.arrive);
w.run(30000);
yes('F0 Falkreath Barracks is its Steward\'s to claim (' + claimDoor(w, BRENUIN, D.barracks) + ')',
    last(w, BRENUIN) === 'Only the steward of this hold can claim a guard building.' && !holder(BARRACKS));
w.say(NENYA, '/office hold steward falkreath');
w.moveTo(NENYA, w.row(BRENUIN).worldOrCellDesc, w.row(BRENUIN).pos);
w.say(NENYA, '/office grant 4000 ' + BARRACKS);
yes('F1 Nenya gives it to Brenuin, with its storage (' + last(w, NENYA) + ')',
    holder(BARRACKS) === 4000 && P().storageHouse(C.barracks) === BARRACKS);
yes('F2 the jail\'s storage is not Brenuin\'s, and Falkreath\'s Steward is offered it',
    P().storageHouse(C.falkreathJail) === '' && !offers(w, BRENUIN, C.falkreathJail) && offers(w, NENYA, C.falkreathJail));

// ------------------------------------- H. gates, temples and a cellar's hatch --
[['a hold\'s gate', 'holdGate', HOLD_GATE, 'the hold\'s gates'], ['a temple', 'kynareth', KYNARETH, 'a temple'],
  ['a Hall of the Dead', 'hall', HALL, 'a Hall of the Dead']].forEach(row => {
  yes('H1 ' + row[0] + ' is offered to its Steward alone', lookAt(w, HULDA, '/doorlook', D[row[1]]).x === '' &&
      lookAt(w, NENYA, '/doorlook', D[row[1]]).x === '' && lookAt(w, BRILL, '/doorlook', D[row[1]]).x === 'claim');
  yes('H1 and refused to anybody else (' + claimDoor(w, HULDA, D[row[1]]) + ')',
      last(w, HULDA) === 'Only the steward of this hold can claim ' + row[3] + '.' && !holder(row[2]));
});
yes('H2 the storage in the temple and at its door is the Steward\'s to claim too (' + claimChest(w, HULDA, C.kynareth) + ')',
    last(w, HULDA) === 'Only the steward of this hold claims storage of a temple.' && !offers(w, HULDA, C.byKynareth));
w.moveTo(BRENUIN, w.row(BRILL).worldOrCellDesc, w.row(BRILL).pos);
w.say(BRILL, '/office grant 4000 ' + KYNARETH);
yes('H3 Whiterun\'s Steward gives the temple to Brenuin, who holds its storage with it (' + last(w, BRILL) + ')',
    holder(KYNARETH) === 4000 && P().storageHouse(C.kynareth) === KYNARETH && opens(w, BRENUIN, C.byKynareth) && !opens(w, HULDA, C.byKynareth));
claimDoor(w, BRILL, D.holdGate);
yes('H4 and claims the hold\'s gate, which is called after the nearest building (' + last(w, BRILL) + ')',
    holder(HOLD_GATE) === 2000 && P().nameOf(HOLD_GATE) === 'Gate by Breezehome');
yes('H5 a gate in the wild is claimed by nobody (' + claimDoor(w, BRILL, D.wildGate) + ')',
    last(w, BRILL) === 'This belongs to no building and no hold, so nobody can claim it.' && !holder(WILD_GATE));
yes('H6 the stables\' own gate is a door of the stables', P().buildingOf(STABLES_GATE) === STABLES &&
    lookAt(w, HULDA, '/doorlook', D.stablesGate).name === lookAt(w, HULDA, '/doorlook', D.stables).name);
w.moveTo(BRENUIN, w.row(BRILL).worldOrCellDesc, w.row(BRILL).pos);
w.say(BRILL, '/office grant 4000 ' + STABLES);
yes('H6 and whoever holds them holds it', P().buildingOf(STABLES_GATE) === STABLES && holder(STABLES) === 4000 && !holder(STABLES_GATE));
P().claims()[MAUHULAKH] = { by: 4000, name: 'Brenuin', at: Date.now(), touched: Date.now() };
yes('H7 what is in a cellar with a hatch on the street is the house\'s holder\'s', P().storageHouse(C.longhouseCellar) === MAUHULAKH);
P().claims()[INN] = { by: 4000, name: 'Brenuin', at: Date.now(), touched: Date.now() };
P().claims()[DEAD_MANS] = { by: 4000, name: 'Brenuin', at: Date.now(), touched: Date.now() };
yes('H8 inside a walled city a yard is 1,000 units: a barrel by the inn is its holder\'s, and one across the market is not',
    P().storageHouse(C.byMare) === INN && P().storageHouse(C.market) === '' && offers(w, NENYA, C.market));
yes('H9 what stands at a market stall is not the house\'s behind it', P().storageHouse(C.atStall) === '');
yes('Z0 the first world\'s gamemode stayed loaded', w.loaded());
yes('Z1 no handler threw (' + w.faults.concat(w.threw).slice(0, 3).join(' | ') + ')', w.faults.length === 0 && w.threw.length === 0);
w.done();

// ------------------------------------- G. the register from before the rules --
const T0 = Date.UTC(2026, 9, 26, 11, 0, 0);
const claim = (pid, name) => ({ by: pid, name: name, at: T0, touched: T0 });
const old = town('claim-rules-once', { claims: { [TREVA]: claim(1000, 'Hulda'), [FALKREATH_JAIL]: claim(4000, 'Brenuin'), [HEARTH]: claim(1000, 'Hulda'),
    [STABLES_GATE]: claim(4000, 'Brenuin'), [KYNARETH]: claim(4000, 'Brenuin') },
  storage: {
    '1ff000:Skyrim.esm': Object.assign(claim(4000, 'Brenuin'), { cell: TRIBUNE, label: 'Storage in the Tribune' }),
    '1ff001:Skyrim.esm': Object.assign(claim(4000, 'Brenuin'), { cell: HEARTH, label: 'Storage in the Frozen Hearth' }),
    '1ff002:Skyrim.esm': Object.assign(claim(2000, 'Brill'), { cell: INN, label: 'Storage in the Bannered Mare' }),
    '1ff003:Skyrim.esm': Object.assign(claim(2000, 'Brill'), { cell: USTENGRAV, label: 'Storage in Ustengrav' }),
    '1ff004:Skyrim.esm': Object.assign(claim(2000, 'Brill'), { cell: FELLHAMMER, label: 'Storage in Fort Fellhammer' }),
    '1ff005:Skyrim.esm': Object.assign(claim(2000, 'Brill'), { cell: WHITE_RIVER, label: 'Storage in White River Watch' }),
    '1ff006:Skyrim.esm': Object.assign(claim(2000, 'Brill'), { cell: YNGVILD, label: 'Storage in Yngvild' })
  }, funds: {}, notices: {}, steps: { jailRule: T0 } });
const three = [[TRIBUNE, 3], [HEARTH, 4], [INN, 5], [USTENGRAV, 6], [FELLHAMMER, 8], [WHITE_RIVER, 9], [YNGVILD, 10]].map(r => old.chestAt(r[0], [0, 0, 0], [{ baseId: old.idOf(CHEESE), count: r[1] }]));
old.doorAt(doorInto(TREVA), TAMRIEL, [120000, 0, 0]);
const them = people(old);
yes('G0 a server with claims from before the rules starts', old.boot());
if (!old.loaded()) { console.log(old.loadError()); t.done(old); return; }
const Q = () => old.box().__thornswoodProperty;
yes('G1 the claim on the fort ended, the jail\'s and the inn\'s stand',
    !Q().holderOf(TREVA) && Q().holderOf(FALKREATH_JAIL).by === 4000 && Q().holderOf(HEARTH).by === 1000);
yes('G1 a claim on a building\'s own gate ended with it, and a temple somebody holds stays theirs',
    !Q().claims()[STABLES_GATE] && Q().holderOf(KYNARETH).by === 4000);
yes('G2 storage in the Tribune and in the held inn ended, the other inn\'s stands',
    Object.keys(Q().storage()).join() === '1ff002:Skyrim.esm' && old.count(three[2], old.idOf(CHEESE)) === 5);
yes('G3 both chests are empty', !old.row(three[0]).inventory.entries.length && !old.row(three[1]).inventory.entries.length);
old.arrive(them.BRENUIN);
old.arrive(them.BRILL);
old.run(30000);
yes('G4 and Brenuin has what was in them (' + old.count(them.BRENUIN, old.idOf(CHEESE)) + ')', old.count(them.BRENUIN, old.idOf(CHEESE)) === 7);
yes('G7 chests in two dungeons that were none before the rules are given back too, whatever the tables say of them now',
    !old.row(three[3]).inventory.entries.length && !old.row(three[5]).inventory.entries.length && old.count(them.BRILL, old.idOf(CHEESE)) === 15);
yes('G8 and the ones the dungeon rule had already opened keep the dungeon\'s loot, with a tier and with none',
    old.count(three[4], old.idOf(CHEESE)) === 8 && old.count(three[6], old.idOf(CHEESE)) === 10);
Q().claims()[TREVA] = claim(1000, 'Hulda');
const step = (Q().steps ? Q().steps() : old.readPrivate('property.json').steps).placeRules;
Q().claimRulesOnce();
yes('G5 the step ran once and does not run again', step > 0 && !!Q().claims()[TREVA]);
// The build before ran the step while Dawnstar Sanctuary had no tier and its storage could be claimed.
const SANCTUARY = '193ee:Skyrim.esm';
const between = town('claim-rules-tiers', { claims: {}, storage: {
  '1ff000:Skyrim.esm': Object.assign(claim(4000, 'Brenuin'), { cell: SANCTUARY, label: 'Storage in Dawnstar Sanctuary' }),
  // The end chest at Hamvir's Rest, claimed before it was a camp with tiers.
  'ee601:Skyrim.esm': Object.assign(claim(2000, 'Brill'), { cell: TAMRIEL, label: 'Storage at Hamvir\'s Rest' }) },
  funds: {}, notices: {}, steps: { jailRule: T0, claimRules: T0 } });
const sanctuaryChest = between.chestAt(SANCTUARY, [0, 0, 0], [{ baseId: between.idOf(CHEESE), count: 3 }]);
const restChest = between.ref(between.idOf('ee601:Skyrim.esm'), { base: CHEST_BASE, cell: TAMRIEL, pos: [-18800, 21700, -6860],
  inventory: { entries: [{ baseId: between.idOf(CHEESE), count: 6 }] } });
const later = people(between);
between.boot();
between.arrive(later.BRENUIN);
between.arrive(later.BRILL);
between.run(30000);
yes('G9 a chest claimed after that step, in a place that became a dungeon since, is given back',
    !Object.keys(between.box().__thornswoodProperty.storage()).length && !between.row(sanctuaryChest).inventory.entries.length &&
    between.count(later.BRENUIN, between.idOf(CHEESE)) === 3);
yes('G10 and so is one claimed at a camp before the camp had tiers',
    !between.row(restChest).inventory.entries.length && between.count(later.BRILL, between.idOf(CHEESE)) === 6);
yes('G6 no handler threw (' + old.faults.concat(old.threw).slice(0, 3).join(' | ') + ')', old.faults.length === 0 && old.threw.length === 0);

t.done(old);
