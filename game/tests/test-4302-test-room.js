'use strict';
// #4302. Exercise the normal chat path without starting a client.
const server = require('../../tests/stand-in-server.js');
const t = server.checks();
for (const channel of ['main', '', 'dev']) {
  const w = server.world({ name: '4302-room-' + (channel || 'missing'),
    before: `(function (read) {
      globalThis.droppedBaseReads = 0;
      mp.get = function (id, key) {
        if (id === 0xff00008d && key === 'baseDesc' && !mp.hasForm(id)) globalThis.droppedBaseReads++;
        return read.apply(mp, arguments);
      };
    })(mp.get);\n`,
    settings: { thornswoodServer: channel, thornswoodDevs: [201, 210], thornswoodPlaytesters: [202] } });
  const room = '32ae7:Skyrim.esm';
  const staff = w.person(0xff004301, { profileId: 201, name: 'Guide',
    prof: 'smith', half: 'platewright', inventory: { entries: [{ baseId: 0x5cae1, count: 1 }] },
    cell: '3c:Skyrim.esm', pos: [28000, -3000, 120] });
  const tester = w.person(0xff004302, { profileId: 202, name: 'Visitor', cell: '3c:Skyrim.esm', pos: [27000, -3000, 120] });
  // The placed furniture in Skyrim.esm, including the two tempering
  // benches that must refuse even a smith. Use the ordinary activation path.
  const benches = [
    [0x10196f, 'cae0b', 205, 2104, 6976, 'forge'],
    [0x10196d, '1a2ad', 1479, 1820, 6975, 'anvil'],
    [0x101974, '9c6ce', 318, 1923, 6977, 'smelter'],
    [0x101975, '727a1', 1726, 2288, 6976, 'tanning rack'],
    [0x101970, '6e9c2', 1739, 1859, 6978, 'sharpening wheel', true],
    [0x10196e, 'd932f', 697, 2335, 6978, 'armour bench', true],
    [0x101973, '68adb', 700, 1844, 6978, 'spit', false, 'cook'],
    [0x10196b, 'bad0c', 963, 1872, 6976, 'lab', false, 'alchemist'],
    [0x10196c, 'd54ff', 1216, 2304, 6976, 'tabletop lab', false, 'alchemist'],
    [0x101971, 'bad0d', 959, 2232, 6976, 'enchanter', false, 'enchanter'],
    [0x101972, 'd5501', 1472, 2304, 6976, 'tabletop enchanter', false, 'enchanter']
  ];
  const plugin = 'ccBGSSSE001-Fish.esm';
  const fields = [
    ['roomCabbage', 'bcf48:Skyrim.esm', '64b3f:Skyrim.esm'],
    ['roomPotato', 'bcf47:Skyrim.esm', '64b41:Skyrim.esm'],
    ['roomGourd', 'be3e6:Skyrim.esm', '10d666:Skyrim.esm'],
    ['roomCarrot', "1503ff:JK's Whiterun's Outskirts.esp", '64b40:Skyrim.esm'],
    ['roomWheat', 'bb953:Skyrim.esm', '4b0ba:Skyrim.esm'],
    ['roomYam', '206e8:Dragonborn.esm', '206e7:Dragonborn.esm'],
    ['roomTomato', "18d5d7:JK's Whiterun's Outskirts.esp", '64b42:Skyrim.esm']
  ];
  const sources = {
    roomIron: ['10dcc9:Skyrim.esm', 'ACTI'],
    roomLeek: ['bb952:Skyrim.esm', 'TREE'],
    roomFishing: ['806:' + plugin, 'ACTI']
  };
  for (const [key, base] of fields) {
    sources[key] = [base, key === 'roomCarrot' ? 'FLOR' : 'TREE'];
  }
  for (const [base, type] of Object.values(sources)) w.record(base, type);
  const home = {
    roomWood: ['154e2:Thornswood-Content.esp', 'FURN'], roomOven: ['283f:HearthFires.esm', 'FURN'],
    roomLoom: ['801:MoreCraftableEquipment.esp', 'FURN'],
    roomDoor: ['a56ff:Skyrim.esm', 'DOOR'], roomFrame: ['9cdce:Skyrim.esm', 'STAT'],
    roomSide: ['9cd7c:Skyrim.esm', 'STAT'], roomWall: ['9cd7c:Skyrim.esm', 'STAT'],
    roomBed: ['30091:Skyrim.esm', 'FURN'], roomBoard: ['593b:Thornswood-Content.esp', 'ACTI'],
    roomBox: ['154d0:Thornswood-Content.esp', 'ACTI']
  };
  for (const [base, type] of Object.values(home)) {
    w.record(base, type, base === home.roomBed[0] ? { editorId: 'CommonBed01' } : {});
  }
  w.record('15493:Thornswood-Content.esp', 'BOOK');
  w.record('154e0:Thornswood-Content.esp', 'KEYM');
  w.record('5cae1:Skyrim.esm', 'MISC');
  w.record('898:' + plugin, 'ALCH', { editorId: 'ccBGSSSE001_FoodCarp' });
  w.record('8f3:' + plugin, 'INGR', { editorId: 'ccBGSSSE001_PinnateSpadefishIng' });
  w.record('71cf3:Skyrim.esm', 'MISC');
  w.record('669a5:Skyrim.esm', 'ALCH');
  const hands = {};
  const specialists = {};
  if (channel === 'dev') {
    for (const [index, [cls, tool]] of [
      ['miner', 'e3c16:Skyrim.esm'], ['farmer', 'f5d05:Skyrim.esm'], ['fisher', '15498:Thornswood-Content.esp']
    ].entries()) {
      const id = hands[cls] = w.person(0xff005000 + index, { profileId: 230 + index, name: cls, cls, prof: 'smith',
        cell: room, pos: [2496, 2304, 6976], inventory: { entries: [{ baseId: w.idOf(tool), count: 1 }] } });
      w.row(id).thornswoodCharacter.ranks[cls] = 'novice';
    }
    const trades = [
      ['cook', 'hearthcook', '319e5:Skyrim.esm'],
      ['alchemist', 'physicker', '1b001:Thornswood-Content.esp'],
      ['enchanter', 'bladebinder', '1b002:Thornswood-Content.esp'],
      ['tailor', 'haberdasher', '1b000:Thornswood-Content.esp'],
      ['woodworker', 'woodwright', '2f2f4:Skyrim.esm'],
      ['cook', 'confectioner', '319e5:Skyrim.esm']
    ];
    for (const [index, [prof, half, tool]] of trades.entries()) {
      const name = half === 'confectioner' ? half : prof;
      specialists[name] = w.person(0xff004310 + index, { profileId: 210 + index, name, prof, half,
        cell: room, pos: [2496, 2304, 6976], inventory: { entries: [{ baseId: w.idOf(tool), count: 1 }] } });
    }
    for (const [ref, id, x, y, z] of benches) {
      const base = id + ':Skyrim.esm';
      w.record(base, 'FURN');
      w.ref(ref, { base, cell: room, pos: [x, y, z] });
    }
    // #9569. A collection change dropped the old plant from the saved world
    // while the separate station register still named its runtime ID.
    w.writePrivate('benches.json', { roomCarrot: 0xff00008d });
  } else {
    w.writePrivate('property.json', { boards: { testroom: { cell: room, pos: [2988, 1888, 6976], placed: true } } });
  }
  t.yes('boot ' + channel, w.boot());
  t.yes('the server admits players after boot', !w.logged(/NPC server runtime failed to start/).length);
  if (!w.loaded()) t.done(w);
  [staff, tester, ...Object.values(specialists)].forEach(w.arrive);
  w.run(30000);
  const refs = () => w.box().__thornswoodProperty.benchRefs();
  const fixtures = refs();
  if (channel !== 'dev') {
    t.yes('no gathering stations on ' + (channel || 'an unmarked server'),
      Object.keys(sources).every(site => !fixtures[site]));
    t.yes('no room house, board or drop box outside Dev',
      Object.keys(home).every(site => !fixtures[site]) && !w.box().__thornswoodProperty.boards().testroom);
  }
  const here = id => JSON.stringify([w.row(id).worldOrCellDesc, w.row(id).pos, w.row(id).angle]);
  const before = here(staff), other = here(tester);
  w.say(tester, '/testroom');
  t.yes('playtester stays out on ' + channel, here(tester) === other);
  w.say(staff, '/testroom');
  if (channel !== 'dev') {
    t.yes('staff cannot enter on ' + (channel || 'an unmarked server'), here(staff) === before);
    continue;
  }
  t.yes('staff arrive on the heading marker', w.row(staff).worldOrCellDesc === room &&
    w.row(staff).pos.join() === '2496,2304,6976');
  w.say(staff, '/testroom');
  w.box().__thornswoodStaff.state.frozen[201] = { by: 202 };
  w.say(staff, '/testroom back');
  t.yes('a frozen guide cannot leave', w.row(staff).worldOrCellDesc === room);
  delete w.box().__thornswoodStaff.state.frozen[201];
  w.say(staff, '/testroom back');
  t.yes('the second entry preserved the original position and facing', here(staff) === before);
  w.say(staff, '/testroom back');
  t.yes('back only works from inside', here(staff) === before);
  w.say(staff, '/testroom Visitor');
  t.yes('cannot bring a visitor', here(staff) === before && here(tester) === other);
  w.say(staff, '/testroom');
  const forge = benches[0][0];
  const cook = specialists.cook;
  w.row(cook).pos = [205, 2044, 6976];
  t.yes('the room keeps the trade check at the forge', !w.activate(forge, cook).allowed);
  for (const [ref, , x, y, z, name, shut, trade] of benches) {
    const worker = specialists[trade] || staff;
    w.row(worker).pos = [x, y - 60, z];
    const result = w.activate(ref, worker);
    if (shut) {
      t.yes(name + ' refuses tempering', !result.allowed && /Tempering/.test(w.heard(staff).at(-1)));
    } else {
      t.yes((trade || 'smith') + ' can use the ' + name, result.allowed && result.opened);
      if (result.opened) w.activate(ref, worker);
    }
  }
  const mine = fixtures.roomIron, plot = fixtures.roomLeek, water = fixtures.roomFishing;
  const dropped = 0xff00008d;
  const newPlant = fixtures.roomCarrot;
  const savedPlot = () => (w.readPrivate('benches.json') || {}).roomCarrot;
  t.yes('startup never reads the base of the dropped plant', w.box().droppedBaseReads === 0);
  t.yes('the replacement carrot is saved before the dropped ID can be reused',
    newPlant && newPlant !== dropped && savedPlot() === newPlant &&
    w.row(newPlant).baseDesc === sources.roomCarrot[0] && !w.row(dropped));
  const otherRef = w.ref(dropped, { base: '7:Skyrim.esm', cell: '3c:Skyrim.esm', pos: [108, 222, 300], angle: [0, 0, 42] });
  const whereItWas = here(otherRef);
  t.yes('all gathering stations stand in the test room',
    Object.entries(sources).every(([site, [base]]) => w.row(fixtures[site]) &&
      w.row(fixtures[site]).baseDesc === base && w.row(fixtures[site]).worldOrCellDesc === room));
  if (!mine || !plot || !water) continue;
  for (const actor of Object.values(hands)) w.arrive(actor);
  w.run(30000);
  const approach = (who, id) => { w.row(who).pos = w.row(id).pos.slice(); };
  approach(staff, mine);
  w.activate(mine, staff);
  t.yes('the guide cannot take ore without the class', !w.count(staff, 0x71cf3));
  approach(hands.miner, mine);
  w.activate(mine, hands.miner);
  w.run(1300);
  t.yes('a Miner works the ordinary iron seam', w.count(hands.miner, 0x71cf3) > 0);
  approach(hands.farmer, plot);
  w.activate(plot, hands.farmer);
  w.run(300);
  t.yes('the Farmer can harvest the leek once', w.count(hands.farmer, 0x669a5) === 1);
  w.run(1200);
  w.activate(plot, hands.farmer);
  w.run(300);
  t.yes('the second press sows the harvested leek', w.count(hands.farmer, 0x669a5) === 0 &&
    /You sow the Leek/.test(w.heard(hands.farmer).at(-1)));
  w.run(1200);
  w.activate(plot, hands.farmer);
  w.run(300);
  t.yes('the new leek needs time to grow', w.count(hands.farmer, 0x669a5) === 0);
  for (const [key, , produce] of fields) {
    const actor = hands.farmer, ref = fixtures[key];
    if (!ref) continue;
    approach(actor, ref);
    const gather = () => {
      w.run(1200);
      w.activate(ref, actor);
      w.run(300);
      return w.count(actor, w.idOf(produce));
    };
    if (key === 'roomWheat') {
      t.yes('novices cannot gather wheat', gather() === 0 && /Advanced/.test(w.heard(actor).at(-1)));
      w.row(actor).thornswoodCharacter.ranks.farmer = 'advanced';
    }
    t.yes('the farmer harvests ' + key, gather() === 1);
  }
  const stray = w.ref(0xff024302, { base: sources.roomFishing[0], cell: room, pos: [2130, 2048, 6976] });
  approach(hands.fisher, stray);
  w.activate(stray, hands.fisher);
  t.yes('unregistered supplies beside the room spot still refuse a cast',
    !(w.prop(hands.fisher, 'thornswoodFishingView') || {}).open && /not a fishing spot/.test(w.heard(hands.fisher).at(-1)));
  approach(hands.fisher, water);
  w.activate(water, hands.fisher);
  t.yes('the Fisher starts a cast on the placed supplies', (w.prop(hands.fisher, 'thornswoodFishingView') || {}).stage === 'waiting');
  const P = () => w.box().__thornswoodProperty;
  const beds = () => w.box().__thornswoodBeds;
  const house = 'testroom-house';
  const { roomDoor: door, roomBed: bed, roomBox: box, roomBoard: board } = fixtures;
  const ready = Object.entries(home).every(([key, [base]]) => w.row(fixtures[key]) &&
    w.row(fixtures[key]).baseDesc === base && w.row(fixtures[key]).worldOrCellDesc === room);
  t.yes('the test house, board and drop box all stand in QASmoke', ready);
  if (ready) {
    for (const [name, site] of [['woodworker', 'roomWood'], ['tailor', 'roomLoom'], ['confectioner', 'roomOven']]) {
      const worker = specialists[name], ref = fixtures[site];
      approach(worker, ref);
      const result = w.activate(ref, worker);
      t.yes(name + ' can use the placed station with the trade tool', result.allowed && result.opened);
      if (result.opened) w.activate(ref, worker);
      approach(specialists.alchemist, ref);
      t.yes('the ' + name + ' bench keeps its usual trade gate', !w.activate(ref, specialists.alchemist).allowed);
    }
    t.yes('the hinged door sits in the frame, with no teleport', !w.row(door).teleport &&
      JSON.stringify(w.row(door).pos) === JSON.stringify(w.row(fixtures.roomFrame).pos));
    const hereDoor = () => w.prop(staff, 'thornswoodDoorLine') || {};
    const id = door.toString(16);
    approach(staff, door);
    w.say(staff, '/doorlook ' + id);
    t.yes('a look at the new door offers the ordinary claim', hereDoor().x === 'claim' &&
      hereDoor().n === 'Test house' && hereDoor().d.length === 1 && hereDoor().d[0] === w.descOf(door));
    w.say(staff, '/claim ' + id);
    t.yes('claiming gives the deed and key without claiming the room or the crops',
      P().holderOf(house)?.by === 201 && !P().holderOf(room) && !P().holderOf(house)?.ground &&
      w.count(staff, w.idOf('15493:Thornswood-Content.esp')) === 1 && w.count(staff, w.idOf('154e0:Thornswood-Content.esp')) === 1);
    w.say(staff, '/lock ' + id);
    t.yes('only the house door locks', w.row(door).isLocked && w.activate(door, cook).locked && !w.row(box).isLocked);
    w.say(staff, '/unlock ' + id);
    t.yes('the holder can unlock and open the door without leaving', w.activate(door, staff).opened && w.row(staff).worldOrCellDesc === room);
    const more = w.ref(0xff034302, { base: home.roomBed[0], cell: room, pos: [2000, 2090, 6976] });
    approach(staff, bed);
    const use = w.activate(bed, staff);
    t.yes('the bed supplies owner rest and keeps a stranger out', use.opened && beds().kindOf(home.roomBed[0]) === 'bed' &&
      beds().verdict(staff, 201, bed, false).kind === 'bed' && !!beds().verdict(cook, 210, bed, false).line);
    t.yes('another bed in this cell is not part of the house', !beds().verdict(cook, 210, more, false).held);
    if (use.opened) w.activate(bed, staff);
    w.row(staff).inventory.entries.push({ baseId: 0xf, count: 200 });
    const gold = who => w.count(who, 0xf);
    const old = gold(staff);
    approach(staff, board);
    approach(cook, box);
    const press = w.activate(board, staff);
    const visit = P().boardPanel(staff, 201);
    t.yes('the board opens its own wall and is not a ledger or haul destination', !press.allowed &&
      !!w.prop(staff, 'thornswoodBoardOpen') && visit?.hold === 'testroom' && visit.here && visit.testRoom &&
      !visit.dests.length && !visit.letterTo.length && !visit.submit.length && !P().holdStanding(staff) &&
      !P().LEDGER_HOLDS.includes(visit.hold) && P().LEDGER_HOLDS.length === 10);
    w.say(staff, '/board-post-v1 ' + JSON.stringify(['notice', 0, 'Roof', 'Missing tile', 'testroom']));
    w.run(1300);
    t.yes('notice and fee stay local', gold(staff) === old - 20 && P().notices().testroom?.[0]?.title === 'Roof' &&
      !w.readPrivate('property.json').courtBook.holds.testroom && P().LEDGER_HOLDS.every(k => !P().notices()[k]?.length && !P().funds()[k]));
    w.say(staff, '/job 12 Repair::Fix the roof');
    w.run(1300);
    w.say(cook, '/take 2');
    const pay = gold(cook);
    w.say(staff, '/job done 2');
    w.run(3200);
    t.yes('a second character can take the job and receive its reward', gold(cook) === pay + 12 && gold(staff) === old - 62);
    const holds = () => JSON.stringify(P().LEDGER_HOLDS.map(k => [P().notices()[k], P().funds()[k], P().boards()[k]]));
    const beforeMove = holds(), localBoard = JSON.stringify(P().boards().testroom);
    w.say(staff, '/board here');
    w.say(staff, '/board move whiterun 90 Check placement');
    w.say(staff, '/haul 10 whiterun test crate');
    w.run(1300);
    t.yes('the board stays put and cannot move town boards or post a haul', holds() === beforeMove &&
      JSON.stringify(P().boards().testroom) === localBoard && gold(staff) === old - 62 && P().notices().testroom.length === 2);
    t.yes('the box is a separate panel on the board post', !w.activate(box, staff).allowed &&
      w.prop(staff, 'thornswoodBoxView')?.hold === 'testroom' && Math.abs(w.row(box).pos[2] - w.row(board).pos[2] - 80) < 0.5);
    w.say(staff, '/dropbox gold 17');
    w.run(1300);
    w.activate(box, cook);
    const item = P().dropbox().testroom?.items[0];
    t.yes('the box saves a deposit and hides it from a bystander', item?.count === 17 && gold(staff) === old - 79 &&
      w.prop(cook, 'thornswoodBoxView')?.rows.length === 0);
    w.say(staff, '/dropbox take ' + item?.n + ' 17');
    w.run(3200);
    t.yes('the depositor can withdraw the same gold', gold(staff) === old - 62);
    w.row(staff).inventory.entries.push({ baseId: 0x71cf3, count: 2 });
    w.activate(box, staff);
    const stack = w.prop(staff, 'thornswoodBoxView')?.pack.find(p => p.count === 2);
    w.say(staff, '/dropbox leave ' + stack?.mark + ' 1 cook');
    w.run(1300);
    w.activate(box, cook);
    const parcel = w.prop(cook, 'thornswoodBoxView')?.rows.find(r => r.forYou);
    t.yes('leave one piece for the other guide, keeping the fee out of the court', parcel?.count === 1 &&
      gold(staff) === old - 82 && w.count(staff, 0x71cf3) === 1 && !P().funds().testroom && holds() === beforeMove);
    w.say(cook, '/dropbox take ' + parcel?.n + ' 1');
    w.run(3200);
    t.yes('the named recipient can collect it exactly once', w.count(cook, 0x71cf3) === 1 &&
      !P().dropbox().testroom.items.length);
    t.yes('only the station book stores the board and drop box IDs', !w.readPrivate('property.json').boards.testroom &&
      w.readPrivate('benches.json').roomBoard === board && w.readPrivate('benches.json').roomBox === box);
    w.say(staff, '/testroom back');
    t.yes('a house claim does not affect the return trip', here(staff) === before);
  }
  const count = w.mp().getAllForms(0xff).length;
  t.yes('reload keeps the same stations', w.reload() && Object.keys(sources).every(s => refs()[s] === fixtures[s]) &&
    w.mp().getAllForms(0xff).length === count);
  t.yes('a restart finds the saved gathering references', w.restart().loaded &&
    Object.keys(sources).every(key => refs()[key] === fixtures[key]));
  if (ready) {
    t.yes('a restart keeps both fixtures, the claim and wall', Object.keys(home).every(key => refs()[key] === fixtures[key]) &&
      P().holderOf(house)?.by === 201 && P().notices().testroom?.[0]?.title === 'Roof');
    w.arrive(staff);
    w.run(30000);
    w.say(staff, '/testroom');
    approach(staff, door);
    w.say(staff, '/doorlook ' + door.toString(16));
    w.say(staff, '/lock ' + door.toString(16));
    t.yes('after returning, the original key still locks the house', w.row(door).isLocked);
    w.say(staff, '/giveup property ' + house);
    t.yes('giving it up leaves the room ready for the next guide', !w.row(door).isLocked &&
      !P().holderOf(house) && !beds().verdict(cook, 210, bed, false).held);
  }
  t.yes('the restart keeps the replacement and leaves the new occupant of the old ID alone',
    savedPlot() === newPlant && here(otherRef) === whereItWas);
  if (ready) {
    const elsewhere = w.ref(0xff034333, { base: home.roomDoor[0], cell: '3c:Skyrim.esm', pos: [340, 105, 40] });
    const where = here(elsewhere);
    w.writePrivate('benches.json', { ...w.readPrivate('benches.json'), roomDoor: elsewhere });
    t.yes('a stale ID never moves a matching door in another cell or assigns it the claim',
      w.restart().loaded && here(elsewhere) === where && refs().roomDoor !== elsewhere &&
      !P().buildingOf(w.descOf(elsewhere)) && P().buildingOf(w.descOf(refs().roomDoor)) === house);
  }
  // Also cover a stale register restored after the engine reused the ID.
  w.writePrivate('benches.json', { ...w.readPrivate('benches.json'), roomCarrot: dropped });
  t.yes('a stale ID on a different base cannot move or turn the unrelated reference',
    w.restart().loaded && here(otherRef) === whereItWas && w.row(otherRef).baseDesc === '7:Skyrim.esm' &&
    savedPlot() !== dropped && savedPlot() === refs().roomCarrot &&
    w.row(refs().roomCarrot).baseDesc === sources.roomCarrot[0]);
  w.row(water).worldOrCellDesc = '3c:Skyrim.esm';
  t.yes('the fishing spot does not follow supplies taken out of the room',
    !w.box().__thornswoodProperty.roomFishingSpot(water));

}
t.done();
