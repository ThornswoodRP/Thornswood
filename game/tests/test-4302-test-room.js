'use strict';
// #4302. Exercise the normal chat path without starting a client.
const server = require('../../tests/stand-in-server.js');
const t = server.checks();
for (const channel of ['main', '', 'dev']) {
  const w = server.world({ name: '4302-room-' + (channel || 'missing'),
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
  const specialists = {};
  if (channel === 'dev') {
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
  }
  t.yes('boot ' + channel, w.boot());
  if (!w.loaded()) t.done(w);
  [staff, tester, ...Object.values(specialists)].forEach(w.arrive);
  w.run(30000);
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
}
t.done();
