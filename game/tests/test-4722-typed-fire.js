// test-4722-typed-fire.js
//
// #4722 and #4940: the server measures the fire, so a typed line cannot make
// one. Both lines are the client's own reports, and anybody can type them:
// /place carried the client's fire distance at its end, and the server took
// it; /burn 1 said "I am alight", and the server set everybody standing near
// the sender alight every beat while it was said. Now the server works the
// distance out from where it has the person and the FIRE_SPOTS table (every
// placed lit fire of the load order), and takes /burn 1 only from somebody in
// a flame's coals or inside a catch it gave them.
//
// The whole gamemode runs in the stand-in server, with the lines going in
// through the voice feed as the client's do, and this world's own FIRE_SPOTS:
// a flame at full size, one at half size and a forge.
//
// Checks:
//   1. A typed /place with a fire distance of 0, far from any fire, gives no
//      fire: the record's fire stays none, the target is the room's, and the
//      fire a boil and a dye ask for is not near.
//   2. A typed /burn 1 far from any fire is not taken: nobody near the
//      sender catches over several of the burn's beats, the sender is not
//      burning, no burn is timed on them, and the refusal is logged once.
//   3. Somebody standing in a flame's coals is taken at their /burn 1, the
//      person beside them catches, and that person's own /burn 1 is taken
//      inside the catch the server gave.
//   4. A /place with no fire field from somebody 150 units from a flame gives
//      that distance, and walking away is measured on the needs tick with no
//      /place at all.
//   5. A forge warms and never catches, and a half size flame's coals are
//      half as wide: neither takes a /burn 1 at 60 units.
'use strict';
const standIn = require('../../tests/stand-in-server');
const t = standIn.checks(), yes = t.yes;

// A room (the Bannered Mare): the people here say indoors, which the server
// takes only from a room's cell since #7805.
const CELL = '1605e:Skyrim.esm';
const FLAME = [10000, 10000, 0], HALF = [20000, 10000, 0], FORGE = [30000, 10000, 0];
const w = standIn.world({
  name: '4722-typed-fire', settings: { thornswoodServer: 'main' },
  tables: { FIRE_SPOTS: { reach: 300, inside: 90, items: { [CELL]: [
    FLAME.concat([1, 0]), HALF.concat([0.5, 0]), FORGE.concat([1, 1])
  ] }, cookingPots:{[CELL]:[FLAME,[0,0,0]]} } }
});
// A room is 58, less bare skin's 10: nobody here wears anything (#6479).
const ROOM = 48;
const ids = { mara: 0xff004722, ben: 0xff004723, cora: 0xff004724, dan: 0xff004725, eda: 0xff004726, fen: 0xff004727 };
const at = {
  mara: [0, 0, 0], ben: [100, 0, 0],                 // nowhere near a fire
  cora: [FLAME[0] + 40, FLAME[1], 0],                  // in the flame's coals
  dan: [FLAME[0] + 40 + 150, FLAME[1], 0],             // beside Cora, out of the coals
  eda: [FLAME[0], FLAME[1] + 150, 0],                  // 150 from the flame
  fen: [FORGE[0], FORGE[1], 0]                         // at the forge
};
Object.keys(ids).forEach(function (k, i) {
  w.person(ids[k], { profileId: 4722 + i, name: k[0].toUpperCase() + k.slice(1) + ' Stone', cell: CELL, pos: at[k] });
});

yes('the whole gamemode loads', w.boot());
if (w.loaded()) {
  Object.keys(ids).forEach(function (k) { w.arrive(ids[k]); });
  w.run(30000);
  const N = w.box().__thornswoodNeeds;
  const raw = function (k) { return w.prop(ids[k], 'thornswoodNeeds') || {}; };
  const view = function (k) { return N.view(ids[k]); };
  const caught = function (k) { const v = w.prop(ids[k], 'thornswoodBurn'); return !!(v && v.ms); };

  // 1
  w.say(ids.mara, '/place indoors - 0 1 0 0'); w.run(2100);
  yes('1a a typed fire distance of 0 far from any fire leaves the record with no fire', raw('mara').fire === -1);
  yes('1b and the target is the room\'s, with no fire\'s warmth', view('mara').tempTarget === ROOM);
  yes('1c and no fire is near for a boil or a dye', N.fireNear(ids.mara) === false);

  yes('1d a cold cooking pot is recognized but confers no smoking heat', N.preservingHeat(ids.mara).pot && !N.preservingHeat(ids.mara).fire);
  yes('1e hot cooking pot and forge report distinct server-measured sources', N.preservingHeat(ids.eda).pot && N.preservingHeat(ids.eda).fire && !N.preservingHeat(ids.fen).pot && N.preservingHeat(ids.fen).fire);
  // 2
  w.say(ids.mara, '/burn 1'); w.run(2100);
  w.say(ids.mara, '/burn 1'); w.run(3000);
  w.say(ids.mara, '/burn 1'); w.run(3000);
  yes('2a a typed /burn 1 far from any fire sets nobody beside them alight', !caught('ben'));
  yes('2b the sender is not burning on the server, and gains no warmth from it',
    view('mara').burning === false && view('mara').tempTarget === ROOM);
  // Ten seconds of a real fire is 70 health, a bad burn (HURT.burn.bad 30).
  w.say(ids.mara, '/burn 0'); w.run(2100);
  const hurt = w.box().__thornswoodHurt;
  const wounds = (hurt && hurt.read) ? (hurt.read(ids.mara).wounds || []) : null;
  yes('2c no burn is timed on the sender: ten seconds of typed fire leave no burn wound',
    Array.isArray(wounds) && !wounds.some(function (x) { return x.k === 'burn'; }));
  yes('2d the refusal is logged once, naming the sender',
    w.logged(/a \/burn 1 from ff004722 is not a fire the server can see/).length === 1);

  // 3
  w.say(ids.cora, '/burn 1'); w.run(2100);
  yes('3a somebody in a flame\'s coals is taken at their /burn 1', view('cora').burning === true);
  w.run(2100);
  yes('3b the person beside them catches', caught('dan'));
  w.say(ids.dan, '/burn 1'); w.run(1000);
  yes('3c and that person\'s own /burn 1 is taken inside the catch the server gave', view('dan').burning === true);
  w.say(ids.cora, '/burn 0'); w.say(ids.dan, '/burn 0'); w.run(2100);

  // 4
  w.say(ids.eda, '/place indoors - 0 1 0 -'); w.run(2100);
  yes('4a a /place with no fire field 150 units from a flame gives that distance',
    Math.abs(raw('eda').fire - 150) < 0.001 && view('eda').tempTarget > ROOM);
  w.moveTo(ids.eda, CELL, [FLAME[0], FLAME[1] + 2000, 0]);
  w.run(21000);
  yes('4b walking away is measured on the needs tick, with no /place said', raw('eda').fire === -1);

  // 5
  w.say(ids.fen, '/place indoors - 0 1 0 -'); w.run(2100);
  yes('5a a forge warms', raw('fen').fire === 0 && view('fen').tempTarget > ROOM);
  w.say(ids.fen, '/burn 1'); w.run(2100);
  yes('5b and never catches: a /burn 1 at a forge is not taken', view('fen').burning === false);
  w.moveTo(ids.fen, CELL, [HALF[0] + 60, HALF[1], 0]);
  w.say(ids.fen, '/burn 1'); w.run(2100);
  yes('5c a half size flame\'s coals are half as wide: 60 units from it is not in them', view('fen').burning === false);
  w.moveTo(ids.fen, CELL, [HALF[0] + 40, HALF[1], 0]);
  w.say(ids.fen, '/burn 1'); w.run(1000);
  yes('5d and 40 units is', view('fen').burning === true);
}
t.done(w);
