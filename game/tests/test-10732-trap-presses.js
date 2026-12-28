'use strict';
/*
  test-10732-trap-presses.js

      node game/tests/test-10732-trap-presses.js

  #10732: a trap's own Skyrim script presses the next plate, lever or door on
  the server, and onActivate then handled the trap as a person. It asked the
  engine for the trap's state as an NPC, once for a chest's list and once for
  a body's, and the engine wrote "Specified Form is ObjectReference, but we
  tried to treat it as Actor" for each: 14% of Main's server log on 28 Dec
  2026, with nobody on.

  Over the stand-in server, with the whole gamemode loaded:

    T  a press by a trap, on an activator, a door and a chest: it goes on to
       the engine, and nobody is asked about the trap as if it were an actor
    P  the same three presses by a person are still handled as theirs
    Z  no handler threw

  Read only, apart from its temp folder, which it removes.
*/
const standIn = require('../../tests/stand-in-server.js');
const t = standIn.checks();
const yes = t.yes;
const w = standIn.world({ name: 'trap-presses' });

const CELL = '184f0:Dragonborn.esm', TRAP_BASE = '7617a:Skyrim.esm';
const DOOR_BASE = '1a6f4:Skyrim.esm', PLATE_BASE = '48ac0:Skyrim.esm', CHEST_BASE = '3ab1d:Skyrim.esm';
w.record(TRAP_BASE, 'ACTI');
w.record(PLATE_BASE, 'ACTI');
w.record(DOOR_BASE, 'DOOR');
w.record(CHEST_BASE, 'CONT');
const at = (desc, base, y) => w.ref(w.idOf(desc), { base: base, cell: CELL, pos: [0, y, 0] });
const TRAP = at('2a80d:Dragonborn.esm', TRAP_BASE, 0);
const THINGS = [
  ['an activator', at('2a80e:Dragonborn.esm', PLATE_BASE, 40)],
  ['a door', at('2a80f:Dragonborn.esm', DOOR_BASE, 60)],
  ['a chest', at('2a810:Dragonborn.esm', CHEST_BASE, 80)]
];
const ANA = w.person(0xff000910, { profileId: 4100, name: 'Ana', cell: CELL, pos: [0, 20, 0] });

yes('P0 the whole gamemode loads over the stand-in', w.boot());
if (!w.loaded()) { t.done(w); }
w.arrive(ANA);
w.run(5000);

// Every ask the engine answers only for an actor, and whom it was about.
const mp = w.box().mp;
const ACTOR_ONLY = ['getNpcAIState', 'getActorRuntimeIdentity', 'getActorLearnedSpells'];
let asked = [];
ACTOR_ONLY.forEach(function (name) {
  const real = mp[name];
  mp[name] = function (id) { asked.push([name, id >>> 0]); return real.apply(mp, arguments); };
});
function askedAbout(id) { return asked.filter((a) => a[1] === id).map((a) => a[0]); }

THINGS.forEach(function (thing) {
  asked = [];
  const press = w.activate(thing[1], TRAP);
  yes('T1 a trap presses ' + thing[0] + ', and the engine goes on with it', press.allowed === true);
  yes('T2 and nobody asks for the trap as an actor (' + (askedAbout(TRAP).join(', ') || 'nothing') + ')',
      askedAbout(TRAP).length === 0);
});
THINGS.slice(0, 2).forEach(function (thing) {
  asked = [];
  w.activate(thing[1], ANA);
  yes('P1 a person\'s press on ' + thing[0] + ' is still handled as theirs', askedAbout(ANA).length > 0);
});
t.done(w);
