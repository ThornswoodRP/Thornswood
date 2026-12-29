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
    settings: { thornswoodServer: channel, thornswoodDevs: [201], thornswoodPlaytesters: [202] } });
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
      ['enchanter', 'bladebinder', '1b002:Thornswood-Content.esp']
    ];
    for (const [index, [prof, half, tool]] of trades.entries()) {
      specialists[prof] = w.person(0xff004310 + index, { profileId: 210 + index, name: prof, prof, half,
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
  const count = w.mp().getAllForms(0xff).length;
  t.yes('reload keeps the same stations', w.reload() && Object.keys(sources).every(s => refs()[s] === fixtures[s]) &&
    w.mp().getAllForms(0xff).length === count);
  t.yes('a restart finds the saved gathering references', w.restart().loaded &&
    Object.keys(sources).every(key => refs()[key] === fixtures[key]));
  t.yes('the restart keeps the replacement and leaves the new occupant of the old ID alone',
    savedPlot() === newPlant && here(otherRef) === whereItWas);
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
