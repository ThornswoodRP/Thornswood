'use strict';
/*
  test-10801-treehouse-home.js

  Scenario: systems/property.md, "A home outdoors".

  Hunter's Treehouse (#10801) is a house with no room of its own: it stands
  whole in the world, and its two doors swing. The WHOLE of game/gamemode.js
  over the stand-in server (tests/stand-in-server.js), with the treehouse's
  doors in the door table the way scripts/dev/claim_sites.py names a door
  that swings, and its own beds, benches and chests where its plugin puts
  them.

  Sam is staff and a Steward of nothing. Hroki is the Steward of Falkreath.
  Alice is given the house, Bob is not.

    A  Nobody claims it, at a door or at a chest, and its Steward cannot give
       it: each is told staff give it.
    B  Sam gives it to Alice at its door: she holds it with the deed and the
       master key, it is in the staff log, and it is not the one property she
       may claim of her own.
    C  Either door is offered to Alice as the same house, and one press locks
       both. Bob gets in by neither and is offered no lock.
    D  Its chests open for Alice and not for Bob, up in the tree and down on
       the ground. A chest just past the ground is no part of it.
    E  Her bed there is her own bed. Bob's try at it is refused. Let sleep
       here is offered to her there and nowhere else, and gives Bob a night.
    F  Its bench draws from its chests for Alice, and for Bob from his pack.
    G  Sam gives it to somebody else, and Alice holds nothing of it.
    R  A restart keeps it.
    Z  No handler threw and no missing server method was called.

  Read only, apart from its temp folder, which it removes.

      node game/tests/test-10801-treehouse-home.js
*/
const standIn = require('../../tests/stand-in-server.js');
const { yes, done } = (t => ({ yes: t.yes, done: w => t.done(w) }))(standIn.checks());
const table = name => Object.assign({}, require('../gamemode-tables/' + name + '.json'));

const TAMRIEL = '3c:Skyrim.esm', MOD = ':LittleForestTreehouseHome.esp';
const DOWN = '81e' + MOD, UP = '899' + MOD;
const HOME = require('../data/dungeon-claims.json').places.filter(p => p.home);
yes('T1 the treehouse is the one home outdoors, named after its two doors', HOME.length === 1 && HOME[0].name === "Hunter's Treehouse" && HOME[0].rooms.join() === [DOWN, UP].join());
const G = HOME[0].area;

// The door table as the content build writes it once the plugin is in the collection.
const doors = table('BUILDING_BY_DOOR'), names = table('BUILDING_NAME');
[DOWN, UP].forEach(d => { doors[d] = d; names[d] = 'A gate'; });
const HULDAS = '1605e:Skyrim.esm', INN_DOOR = Object.keys(doors).sort().filter(d => doors[d] === HULDAS && !table('WAY_OUT')[d])[0];

// The load order the tables were built of, with the treehouse in it before and after its own build.
const built = require('../data/last-plugin.json'), FILE = MOD.slice(1);
const order = built.loadOrder.concat(built.plugin.name).filter((f, i, all) => all.indexOf(f) === i && f !== FILE).concat(FILE);

const w = standIn.world({ name: 'treehouse-home', loadOrder: order, settings: { thornswoodDevs: [1003] },
  tables: { BUILDING_BY_DOOR: doors, BUILDING_NAME: names, HOLD_PLACE: {}, NPC_POPULATION_DATA: Object.assign(table('NPC_POPULATION_DATA'), { plugins: order }) },
  files: { 'private/allowed.json': {
    profiles: [1000, 1001, 1002, 1003, 1004],
    accounts: { 1000: 'acct-alice', 1001: 'acct-bob', 1002: 'acct-hroki', 1003: 'acct-sam', 1004: 'acct-dagny' },
    offices: { 1002: { steward: ['falkreath'] } } } } });
const RIFTEN_DOOR = 'a56ff:Skyrim.esm', CHEST = '9af19:Skyrim.esm', BED = '3b427:Skyrim.esm', POT = '1010b3:Skyrim.esm', FRONT = '1a6f4:Skyrim.esm';
[[RIFTEN_DOOR, 'DOOR'], [FRONT, 'DOOR'], [CHEST, 'CONT'], ['15493:Thornswood-Content.esp', 'BOOK'], ['154e0:Thornswood-Content.esp', 'KEYM'],
  ['15494:Thornswood-Content.esp', 'KEYM'], ['15495:Thornswood-Content.esp', 'MISC']].forEach(r => w.record(r[0], r[1]));
w.record(BED, 'FURN', { editorId: 'DweFurnitureBedSingle01R' });
w.record(POT, 'FURN', { editorId: 'CraftingCookingPotSm' });
const put = (id, base, pos, more) => w.ref(w.idOf(id + MOD), Object.assign({ base: base, cell: TAMRIEL, pos: pos }, more || {}));
const full = () => ({ inventory: { entries: [] } });
const down = put('81e', RIFTEN_DOOR, [-61770.8, -67382.6, 167.8]), up = put('899', RIFTEN_DOOR, [-62007, -67258.4, 833.6]);
const low = put('a43', CHEST, [-61757.6, -67142.5, 265], full()), high = put('962', CHEST, [-62091.2, -67105.8, 837.2], full());
const bed = put('89a', BED, [-61851.6, -67020, 862.8]), pot = put('aac', POT, [-62024.3, -67126.8, 175.4]);
const far = put('fff', CHEST, [G.at[0] + G.reach + 3000, G.at[1], 0], full());
const roadBed = put('ffe', BED, [G.at[0] + G.reach + 3000, G.at[1] + 100, 0]);
const inn = w.ref(w.idOf(INN_DOOR), { base: FRONT, cell: TAMRIEL, pos: [90000, 0, 0] });

const who = (id, profileId, name) => w.person(id, { profileId, name, town: 'whiterun', cell: TAMRIEL, pos: [0, 0, 0] });
const ALICE = who(0xff000801, 1000, 'Alice'), BOB = who(0xff000802, 1001, 'Bob'), HROKI = who(0xff000803, 1002, 'Hroki'),
      SAM = who(0xff000804, 1003, 'Sam'), DAGNY = who(0xff000805, 1004, 'Dagny');
const ALL = [ALICE, BOB, HROKI, SAM, DAGNY];
yes('P0 the whole gamemode loads over the stand-in', w.boot());
if (!w.loaded()) { console.log(w.loadError()); done(w); return; }
ALL.forEach(w.arrive);
w.run(30000);
w.say(HROKI, '/office hold steward falkreath');

const P = () => w.box().__thornswoodProperty, holder = b => (P().holderOf(b) || {}).by;
const last = a => { const h = w.heard(a); return h.length ? h[h.length - 1] : ''; };
const at = (a, id, by) => { const r = w.row(id); w.moveTo(a, r.worldOrCellDesc, [r.pos[0] + (by || 0), r.pos[1], r.pos[2]]); };
const say = (a, line) => { w.say(a, line); return last(a); };
const look = (a, id) => { at(a, id); w.say(a, '/doorlook ' + (id >>> 0).toString(16)); return w.row(a).thornswoodDoorLine; };
const press = (a, id) => { at(a, id); return w.activate(id, a); };
const opens = (a, id) => { const r = press(a, id); if (r.opened) { w.activate(id, a); } return !!r.opened; };
const locked = id => w.row(id).isLocked === true;
const GIVEN = "Staff give Hunter's Treehouse to somebody, so nobody claims it.";

// -------------------------------------------------- A. nobody claims it --
yes('A1 its door offers no claim', look(ALICE, down).x === '' && look(ALICE, up).x === '');
yes('A2 and a try at either is told why (' + (look(ALICE, up), say(ALICE, '/claim')) + ')', last(ALICE) === GIVEN && !holder(DOWN));
at(ALICE, low);
yes('A3 so is one at a chest there (' + say(ALICE, '/storage claim ' + low.toString(16)) + ')', last(ALICE).endsWith(GIVEN) && !P().storageHolder(w.descOf(low)));
at(BOB, down, 60); look(HROKI, down);
yes('A4 its hold\'s Steward does not give it (' + say(HROKI, '/office grant 1001') + ')', !holder(DOWN));

// ----------------------------------------------------- B. staff give it --
at(ALICE, down, 60); look(SAM, down);
yes('B1 Sam is shown who is near to give it to', (P().officeView(SAM, 1003).door || {}).grant.some(p => p.pid === 1000));
yes('B2 and gives it to Alice (' + say(SAM, '/office grant 1000') + ')', holder(DOWN) === 1000 && holder(UP) === 1000 && Object.keys(P().claims()).join() === DOWN);
yes('B3 she has its deed and its master key', P().holdsDeed(ALICE, DOWN) && P().holdsMasterKey(ALICE, DOWN) && P().nameOf(DOWN) === "Hunter's Treehouse");
yes('B4 it is in the staff log', w.logged(/staff: .* grant /).length === 1);
look(ALICE, inn);
yes('B5 and she may still claim a property of her own (' + say(ALICE, '/claim') + ')', holder(HULDAS) === 1000);

// ---------------------------------------------------------- C. its doors --
yes('C1 either door is the same house', look(ALICE, up).n === "Hunter's Treehouse" && look(ALICE, down).n === "Hunter's Treehouse" && look(ALICE, up).d.length === 2);
yes('C2 one press locks both (' + say(ALICE, '/lock') + ')', locked(down) && locked(up));
yes('C3 Bob gets in by neither and is offered no lock', !press(BOB, down).opened && !press(BOB, up).opened && look(BOB, down).x === '');
yes('C4 Alice unlocks both from below (' + (look(ALICE, down), say(ALICE, '/unlock')) + ')', !locked(down) && !locked(up));

// --------------------------------------------------------- D. its chests --
yes('D1 they open for Alice, up in the tree and on the ground', opens(ALICE, low) && opens(ALICE, high));
yes('D2 and not for Bob, with the doors open (' + (opens(BOB, high), last(BOB)) + ')', !opens(BOB, low) && !opens(BOB, high));
yes('D3 what Bob takes from one would be Alice\'s', P().ownerOfPlace(high) !== null && P().storageHouse(high) === DOWN);
yes('D4 a chest away from the house is no part of it', !P().storageHouse(far) && opens(BOB, far));

// ------------------------------------------------------------ E. its beds --
const rest = (a, id) => { press(a, id); w.say(a, '/rest bed'); return w.box().__thornswoodNeeds.settle(a).resting; };
yes('E1 Alice\'s bed there is her own', rest(ALICE, bed) === 'bed');
w.say(ALICE, '/rest up');
yes('E2 Bob is refused it (' + (rest(BOB, bed), last(BOB)) + ')', /^Hunter's Treehouse is Alice's, and they have not let you/.test(last(BOB)));
yes('E3 a bed on the road is still anybody\'s', /^(rough|camp)$/.test(rest(BOB, roadBed)));
w.say(BOB, '/rest up');
const beds = () => w.box().__thornswoodBeds, mark = pos => beds().mark(1000, 1001, beds().buildingAround(TAMRIEL, pos));
yes('E4 Let sleep here is offered on its ground and nowhere else', mark(w.row(bed).pos) === 1 && mark(w.row(roadBed).pos) === 0 && beds().mark(1001, 1000, DOWN) === 0);
at(ALICE, bed); at(BOB, bed, 80);
yes('E5 Alice lets Bob sleep there (' + say(ALICE, '/sleephere ' + BOB.toString(16)) + ')', /^Bob may sleep at Hunter's Treehouse for one night/.test(last(ALICE)));
yes('E6 and then it rests him', rest(BOB, bed) === 'inn');
w.say(BOB, '/rest up');
at(ALICE, roadBed); at(DAGNY, roadBed, 80);
yes('E7 on the road she lets nobody (' + say(ALICE, '/sleephere ' + DAGNY.toString(16)) + ')', /^Stand inside a building you hold/.test(last(ALICE)));

// ---------------------------------------------------------- F. its bench --
const from = P().stockFor(ALICE, pot);
yes('F1 its bench draws from its chests, the nearest first', from.length === 2 && from.includes(low) && from.includes(high) && !from.includes(far));
yes('F2 and for Bob from his own pack', P().stockFor(BOB, pot).length === 0);
w.box().mp.set(ALICE, P().STOCK_PROPERTY, { bench: pot, from: from, open: true });
yes('F3 a craft there may use them', P().benchStock(ALICE, pot, [{}]).refusal === '' && P().benchStock(ALICE, pot, [{}]).from.length === 2);

// ---------------------------------------------------- G. given to another --
look(ALICE, down); say(ALICE, '/lock');
at(DAGNY, down, 60); look(SAM, down);
yes('G1 Sam gives it to Dagny (' + say(SAM, '/office grant 1004 ' + DOWN) + ')', holder(DOWN) === 1004);
yes('G2 Alice has no way to its chests or its bench', !opens(ALICE, low) && P().stockFor(ALICE, pot).length === 0);
yes('G3 and a craft she had open there is refused', P().benchStock(ALICE, pot, [{}]).refusal !== '');

// ----------------------------------------------------------- R. a restart --
w.restart();
ALL.forEach(w.arrive);
w.run(30000);
yes('R1 Dagny holds it still', holder(UP) === 1004 && holder(HULDAS) === 1000);

yes('Z0 the gamemode stayed loaded without missing server methods (' + Object.keys(w.missing).join(', ') + ')', w.loaded() && !Object.keys(w.missing).length);
yes('Z1 no handler threw (' + w.faults.concat(w.threw).slice(0, 3).join(' | ') + ')', w.faults.length === 0 && w.threw.length === 0);
done(w);
