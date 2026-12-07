// test-7805-typed-place.js
//
// #7805: a typed /place cannot claim a room or a roof the server cannot see.
// /place is the client's report of where it stands, and anybody can type it.
// Since #4722 and #4940 the server measured the fire, but the rest of the
// line was still the client's word: "indoors" and the roof bit (both the
// client's cell.isInterior()) and the height. So /place indoors typed in a
// blizzard set the warmth target to a room's 58 instead of the storm's 16,
// took the wind and the snow off (exposure reads the roof) and stopped the
// season block rolling a sky for them. Now the server takes the room and the
// roof from the cell it has them in (an interior is any cell that is not one
// of the load order's worldspaces) and the height from their position, on
// every /place line and on every needs tick.
//
// The whole gamemode runs in the stand-in server, with the lines going in
// through the voice feed as the client's do.
//
// Checks:
//   1. A typed /place indoors with the roof bit, out of doors in Tamriel,
//      is the open air: no room, no roof, the wind and the cold reach them,
//      and the target is not the room's.
//   2. The server still rolls a sky for them, which a claimed room stopped.
//   3. In a room, a client that says it is out of doors is indoors, under a
//      roof, at the room's target; and so is one that says it is in the
//      water, in a room with none (#8318: the water is measured too).
//   4. A word the meter has no number for (the old "fire", or none at all)
//      is never comfortable out of doors: "fire" is refused, and a bare
//      /place is the open air.
//   5. The height is where the server has them, whatever the line says.
//   6. Walking out of a room is measured on the needs tick, with no /place
//      at all, and walking back in the same.
'use strict';
const standIn = require('../../tests/stand-in-server');
const t = standIn.checks(), yes = t.yes;

const TAMRIEL = '3c:Skyrim.esm';
const ROOM = '1605e:Skyrim.esm';     // the Bannered Mare, an interior cell
const w = standIn.world({ name: '7805-typed-place', settings: { thornswoodServer: 'main' } });
const ids = { mara: 0xff007805, ben: 0xff007806, cora: 0xff007807, dan: 0xff007808 };
const at = {
  mara: [TAMRIEL, [0, 0, 0]],
  ben: [ROOM, [0, 0, 0]],
  cora: [TAMRIEL, [500, 0, 20000]],
  dan: [ROOM, [100, 0, 0]]
};
Object.keys(ids).forEach(function (k, i) {
  w.person(ids[k], { profileId: 7805 + i, name: k[0].toUpperCase() + k.slice(1) + ' Reed', cell: at[k][0], pos: at[k][1] });
});

yes('the whole gamemode loads', w.boot());
if (w.loaded()) {
  Object.keys(ids).forEach(function (k) { w.arrive(ids[k]); });
  w.run(30000);
  const N = w.box().__thornswoodNeeds;
  const raw = function (k) { return w.prop(ids[k], 'thornswoodNeeds') || {}; };
  const view = function (k) { return N.view(ids[k]); };
  const say = function (k, line) { w.say(ids[k], line); w.run(2100); };

  // The room's target for each of them, as the server works it out for
  // somebody really in a room, to hold the typed claim against.
  say('ben', '/place indoors - 0 1 0 -');
  const room = view('ben').tempTarget;

  // 1
  say('mara', '/place indoors - 0 1 0 -');
  yes('1a a typed /place indoors out of doors is not a room (' + raw('mara').place + ')',
    raw('mara').place === 'outdoors' || raw('mara').place === 'rain');
  yes('1b and its roof bit is no roof', raw('mara').roof === false && view('mara').roof === false);
  yes('1c so the open air\'s cold reaches them: the target is under the room\'s (' + view('mara').tempTarget + ' against ' + room + ')',
    view('mara').tempTarget < room);

  // 2
  const sky = w.prop(ids.mara, 'thornswoodSky');
  yes('2 the server rolls a sky for them all the same (' + JSON.stringify(sky) + ')', !!(sky && sky.desc));

  // 3
  say('dan', '/place outdoors - 0 0 0 -');
  yes('3a in a room, a client that says out of doors is indoors (' + raw('dan').place + ')', raw('dan').place === 'indoors');
  yes('3b under a roof, with nothing blowing on them', raw('dan').roof === true && view('dan').exposure === 0);
  yes('3c at the room\'s target', view('dan').tempTarget === room);
  say('dan', '/place water - 0 0 0 -');
  // Since #8318 the water is the server's measure too: the Bannered Mare
  // has none, so a room's word for it is the room.
  yes('3d and the water it says it is in, in a room with none, is the room (' + raw('dan').place + ')',
    raw('dan').place === 'indoors' && view('dan').tempTarget === room);
  say('dan', '/place indoors - 0 1 0 -');

  // 4
  const before = raw('mara').place;
  say('mara', '/place fire - 0 1 0 -');
  yes('4a the old "fire" word is refused: the place is what it was', raw('mara').place === before && view('mara').tempTarget < room);
  say('mara', '/place');
  yes('4b a bare /place out of doors is the open air, not comfortable (' + raw('mara').place + ')',
    (raw('mara').place === 'outdoors' || raw('mara').place === 'rain') && view('mara').tempTarget < room);

  // 5
  say('cora', '/place outdoors - 0 0 0 -');
  yes('5a high up, a line that says 0 is the height the server has them at (' + raw('cora').high + ')', raw('cora').high === 20000);
  say('mara', '/place outdoors - 0 0 25000 -');
  yes('5b and at the foot, a line that says 25000 is 0 (' + raw('mara').high + ')', raw('mara').high === 0);

  // 6
  w.moveTo(ids.ben, TAMRIEL, [3000, 0, 0]);
  w.run(21000);
  yes('6a walking out of a room is measured on the needs tick, with no /place said (' + raw('ben').place + ')',
    raw('ben').place !== 'indoors' && raw('ben').roof === false && view('ben').tempTarget < room);
  const outside = view('ben').tempTarget;
  w.moveTo(ids.ben, ROOM, [0, 0, 0]);
  w.run(21000);
  // Still wet from the rain they were out in, so not yet the dry room's.
  yes('6b and walking back in the same (' + outside + ' to ' + view('ben').tempTarget + ')',
    raw('ben').place === 'indoors' && raw('ben').roof === true && view('ben').exposure === 0 &&
    view('ben').tempTarget > outside);
}
t.done(w);
