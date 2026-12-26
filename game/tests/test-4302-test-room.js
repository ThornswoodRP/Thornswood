'use strict';
// #4302. Exercise the normal chat path without starting a client.
const server = require('../../tests/stand-in-server.js');
const t = server.checks();
for (const channel of ['main', '', 'dev']) {
  const w = server.world({ name: '4302-room-' + (channel || 'missing'),
    settings: { thornswoodServer: channel, thornswoodDevs: [201], thornswoodPlaytesters: [202] } });
  const staff = w.person(0xff004301, { profileId: 201, name: 'Guide', cell: '3c:Skyrim.esm', pos: [28000, -3000, 120] });
  const tester = w.person(0xff004302, { profileId: 202, name: 'Visitor', cell: '3c:Skyrim.esm', pos: [27000, -3000, 120] });
  t.yes('boot ' + channel, w.boot());
  if (!w.loaded()) t.done(w);
  [staff, tester].forEach(w.arrive);
  w.run(30000);
  const here = id => JSON.stringify([w.row(id).worldOrCellDesc, w.row(id).pos, w.row(id).angle]);
  const before = here(staff), other = here(tester);
  w.say(tester, '/testroom');
  t.yes('playtester stays out on ' + channel, here(tester) === other);
  w.say(tester, '/tp editor smoke test cell');
  t.yes('the smoke cell is not a playtester building', here(tester) === other);
  w.say(staff, '/testroom');
  if (channel !== 'dev') {
    t.yes('staff cannot enter on ' + (channel || 'an unmarked server'), here(staff) === before);
    continue;
  }
  t.yes('staff arrive on the heading marker', w.row(staff).worldOrCellDesc === '32ae7:Skyrim.esm' &&
    w.row(staff).pos.join() === '2496,2304,6976');
  w.say(staff, '/bring Visitor');
  t.yes('staff cannot bring a visitor inside', here(tester) === other);
  w.say(staff, '/testroom');
  w.box().__thornswoodStaff.state.frozen[201] = { by: 202 };
  w.say(staff, '/testroom back');
  t.yes('a frozen guide cannot leave', w.row(staff).worldOrCellDesc === '32ae7:Skyrim.esm');
  delete w.box().__thornswoodStaff.state.frozen[201];
  w.say(staff, '/testroom back');
  t.yes('the second entry preserved the original position and facing', here(staff) === before);
  w.say(staff, '/testroom back');
  t.yes('back only works from inside', here(staff) === before);
  w.say(staff, '/testroom Visitor');
  t.yes('cannot bring a visitor', here(staff) === before && here(tester) === other);
}
t.done();
