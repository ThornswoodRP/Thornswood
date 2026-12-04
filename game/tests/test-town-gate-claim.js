// test-town-gate-claim.js
//
// City gates are claimable properties (#615).
//
// Build-DoorTable only maps doors into interiors, so town gates were never
// buildings. /claim at the Whiterun gate fell through to farming ("Only a
// farmer can bring a crop in"). Patrick decided gates SHOULD be claimable
// via the mold flow. This checks the tables, that the lock script shuts a
// claimed gate, and that the client's gate timer is gone (#2484).
//
//   node game/tests/test-town-gate-claim.js
'use strict';
const fs = require('fs');
const path = require('path');
const GM = path.join(__dirname, '..', '..', 'game', 'gamemode.js');
const FRONT = path.join(__dirname, '..', '..', 'game', 'plugins', 'thornswood-front.js');
const CR = String.fromCharCode(13);
const gm = fs.readFileSync(GM, 'utf8').split(CR).join('');
const front = fs.readFileSync(FRONT, 'utf8').split(CR).join('');

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}

yes('Whiterun outer gate maps to a building', /'1b1f1:Skyrim\.esm':\s*'gate:whiterun-main'/.test(gm));
yes('Whiterun inner gate maps to the same building', /'1b1f3:Skyrim\.esm':\s*'gate:whiterun-main'/.test(gm));
yes('Riften gates map to a building', /'42284:Skyrim\.esm':\s*'gate:riften-main'/.test(gm) && /'42286:Skyrim\.esm':\s*'gate:riften-main'/.test(gm));
yes('Whiterun gate has a plain name', /'gate:whiterun-main':\s*'Whiterun Main Gate'/.test(gm));
yes('Riften gate has a plain name', /'gate:riften-main':\s*'Riften Main Gate'/.test(gm));
yes('Whiterun inside leaf is a way out', /'1b1f3:Skyrim\.esm':\s*1/.test(gm) && /addTownGateProperties/.test(gm));
yes('lockScript publishes __thornswoodPropertyShut', /__thornswoodPropertyShut/.test(gm));
// Since #2484 the client no longer opens the gates on a timer: the outer
// leaves load unlocked from Thornswood-Last.esp, and the lock script above is
// what shuts a claimed one, so nothing on the client can force it back open.
yes('nothing on the client opens the town gates on a timer any more (#2484)',
    !/openTheGates|TOWN_GATES|GATE_EVERY_MS/.test(front));
yes('the lock script locks every door property wants shut, on its own', /r\.lock\(true, false\)/.test(gm));

// The winning load order has eight city entrance properties. Verify each
// pair through the gamemode, with a real office role and an ordinary deed.
const standIn = require('../../tests/stand-in-server.js');
const sites = [
  ['gate:whiterun-main', 'whiterun', ['1b1f1', '1b1f3']],
  ['gate:riften-main', 'riften', ['42283', '42284', '42285', '42286']],
  ['101d9d:Skyrim.esm', 'solitude', ['101d9d', '101d9e']],
  ['1c389:Skyrim.esm', 'markarth', ['1c389', '1c38b']],
  ['3be8b:Skyrim.esm', 'solitude', ['3be8b', '52551']],
  ['422ac:Skyrim.esm', 'riften', ['422ac', '422ad']],
  ['55fca:Skyrim.esm', 'windhelm', ['55fca', '55fcb']],
  ['78eda:Skyrim.esm', 'riften', ['78eda', '78edb']]
];
const checks = standIn.checks();
const world = standIn.world({ name: 'city-entrances', files: {
  'private/allowed.json': {
    profiles: [1000, 2000, 3000, 4000],
    accounts: { 2000: 'solitude-steward', 3000: 'riften-steward', 4000: 'solitude-jarl' },
    offices: { 2000: { steward: ['solitude'] }, 3000: { steward: ['riften'] }, 4000: { jarl: ['solitude'] } }
  }
}});
const cell = '3c:Skyrim.esm';
const base = '1a6f4:Skyrim.esm';
const deedForm = '15493:Thornswood-Content.esp';
world.record(base, 'DOOR');
world.record(deedForm, 'BOOK');
const deed = world.idOf(deedForm);
const citizen = world.person(0xff000801, { profileId: 1000, name: 'Citizen', cell });
const steward = world.person(0xff000802, { profileId: 2000, name: 'Steward', cell });
const otherSteward = world.person(0xff000803, { profileId: 3000, name: 'Other Steward', cell });
const jarl = world.person(0xff000804, { profileId: 4000, name: 'Jarl', cell });

function doors(ids) {
  return ids.map(id => world.idOf(id + ':Skyrim.esm'));
}
for (const [, , ids] of sites) {
  for (const door of doors(ids)) world.ref(door, { base, cell });
}
yes('the whole gamemode loads', world.boot());
if (!world.loaded()) checks.done(world);
[citizen, steward, otherSteward, jarl].forEach(world.arrive);
world.run(30000);
world.say(steward, '/office hold steward solitude');
world.say(otherSteward, '/office hold steward riften');
world.say(jarl, '/office hold jarl solitude');
const P = world.box().__thornswoodProperty;
const holds = require('../gamemode-tables/BUILDING_HOLD.json');
const entrance = sites[2][0];
const [outside, inside] = doors(sites[2][2]);
for (const [building, hold, ids] of sites) {
  yes(building + ' maps both sides to the ' + hold + ' property',
      ids.every(id => P.buildingOf(id + ':Skyrim.esm') === building) && holds[building] === hold);
  for (const side of doors(ids)) {
    world.activate(side, citizen);
    yes('an ordinary character sees no Claim action on ' + building, world.row(citizen).thornswoodDoorLine.x === '');
    world.say(citizen, '/claim');
    yes('the server refuses the ordinary character at ' + building, !P.holderOf(building));
    if (P.holderOf(building)) P.unclaimFor(1000, 'property');
  }
}
for (const actor of [otherSteward, jarl]) {
  world.activate(outside, actor);
  yes('another office sees no Claim action at the Solitude gate', world.row(actor).thornswoodDoorLine.x === '');
  world.say(actor, '/claim');
  yes('another office cannot claim the Solitude gate', !P.holderOf(entrance));
  if (P.holderOf(entrance)) P.unclaimFor(world.row(actor).profileId, 'property');
}
world.activate(inside, steward);
yes('the local steward gets Claim from the inside', world.row(steward).thornswoodDoorLine.x === 'claim');
yes('there is no direct grant on the Office page', !P.officeView(steward, 2000).door.grant);
world.say(steward, '/office grant 1000');
yes('an unclaimed entrance cannot be granted in place of claiming it', !P.holderOf(entrance));
world.say(steward, '/claim');
yes('the local steward claims the gate', P.holderOf(entrance)?.by === 2000);
world.activate(doors(sites[4][2])[0], steward);
world.say(steward, '/claim');
yes('the local steward can also claim the city’s other entrance', P.holderOf(sites[4][0])?.by === 2000);

const pack = world.row(steward).inventory.entries;
const deedIndex = pack.findIndex(e => e.baseId === deed && e.name && e.name.includes(P.nameOf(entrance)));
yes('the entrance has a numbered deed', deedIndex >= 0);
if (deedIndex >= 0) {
  const [entry] = pack.splice(deedIndex, 1);
  world.give(citizen, deed, 1, { name: entry.name });
  world.activate(outside, citizen);
  yes('a recipient without the office can take ownership with the deed', P.holderOf(entrance)?.by === 1000);
}
yes('the gamemode stayed loaded without missing server methods', world.loaded() && Object.keys(world.missing).length === 0);
world.done();

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
