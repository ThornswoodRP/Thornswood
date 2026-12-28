// test-8318-typed-place.js
//
// #8318: a typed /place cannot deny the snow, the water or the night. After
// #7805 the room, the roof and the height were the server's measures, but
// three parts of the line were still the client's word, and anybody can type
// it: "/place outdoors" standing in the snow got the open air's 40 instead
// of the snow's 16, in the water it got 40 instead of the water's 8, and a
// night bit of 0 took the night's cold off. Now the server measures all
// three: the snow underfoot and the water from the load order's land and
// water records (the GROUND table, Build-GroundTable.js), and the night from
// its own clock, the UTC hour the engine paints every sky from.
//
// The whole gamemode runs in the stand-in server, with the lines going in
// through the voice feed as the client's do, over a GROUND table made here.
//
// Checks:
//   1. Out of doors on snow, a typed "/place outdoors" is the snow, at the
//      snow's target; on bare ground a typed "/place snow" is the open air.
//   2. In the water, a typed "/place outdoors" is the water, wading in it
//      is the shallows, and a typed "/place water" on dry land is no water.
//   3. In a room with no water, a typed "/place water" is the room; at a
//      placed pool in a room it is the shallows, and away from it the room.
//   4. In the day a typed night bit of 1 is no night; at night a typed 0 is
//      night, and the night comes on the needs tick with no /place at all.
//   5. Walking onto the snow and into the water is measured on the needs
//      tick, with no /place said.
//   6. The /place handler passes the word and the weather alone, the night
//      is the front plugin's cut of the hour, and the wading depth is its
//      WADE_DEEP.
'use strict';
const fs = require('fs');
const path = require('path');
const standIn = require('../../tests/stand-in-server');
const t = standIn.checks(), yes = t.yes;

const REPO = path.join(__dirname, '..', '..');
const TAMRIEL = '3c:Skyrim.esm';
const ROOM = '1605e:Skyrim.esm';     // the Bannered Mare, a room with no water
const TEMPLE = '165a7:Skyrim.esm';   // the Temple of Kynareth, whose pool is a placed water

/*
  The ground: cell 1,0 of Tamriel all snow and cell 0,0 none, Tamriel's sea
  far below at -14000, cell 2,0 a lake at 0, and a pool in the temple, 200
  by 100 at scale 2 with its surface at 40.
*/
const GROUND = {
  snow: { '3c:Skyrim.esm': { '1|0': 1 } },
  water: { worlds: { '3c:Skyrim.esm': -14000 }, cells: { '3c:Skyrim.esm': { '2|0': 0 } }, rooms: {} },
  placed: { '165a7:Skyrim.esm': [[0, 0, 40, 0, 0, 0, 2, -100, -50, 100, 50]] }
};
const SNOW = [6000, 1000, 100], BARE = [500, 500, 100], DEEP = [9000, 1000, -100], WADE = [9000, 1500, -30];

// Two minutes before night, on the UTC clock the sky follows.
const w = standIn.world({
  name: '8318-typed-place', settings: { thornswoodServer: 'main' },
  tables: { GROUND: GROUND }, start: Date.UTC(2026, 9, 26, 19, 58, 0)
});
const ids = { ana: 0xff008318, bo: 0xff008319, cy: 0xff00831a, di: 0xff00831b, ed: 0xff00831c, fa: 0xff00831d };
const at = {
  ana: [TAMRIEL, SNOW], bo: [TAMRIEL, BARE], cy: [TAMRIEL, DEEP],
  di: [TAMRIEL, WADE], ed: [ROOM, [0, 0, 0]], fa: [TEMPLE, [10, 10, 0]]
};
Object.keys(ids).forEach(function (k, i) {
  w.person(ids[k], { profileId: 8318 + i, name: k[0].toUpperCase() + k.slice(1) + ' Frost', cell: at[k][0], pos: at[k][1] });
});

yes('the whole gamemode loads', w.boot());
if (w.loaded()) {
  Object.keys(ids).forEach(function (k) { w.arrive(ids[k]); });
  w.run(10000);
  const N = w.box().__thornswoodNeeds;
  const raw = function (k) { return w.prop(ids[k], 'thornswoodNeeds') || {}; };
  const view = function (k) { return N.view(ids[k]); };
  const say = function (k, line) { w.say(ids[k], line); w.run(2100); };
  const open = function (p) { return p === 'outdoors' || p === 'rain'; };

  // 1
  say('ana', '/place outdoors - 0 0 0 -');
  say('bo', '/place outdoors - 0 0 0 -');
  yes('1a on snow, a typed /place outdoors is the snow (' + raw('ana').place + ')', raw('ana').place === 'snow');
  yes('1b at the snow\'s target, under the open air\'s (' + view('ana').tempTarget + ' against ' + view('bo').tempTarget + ')',
    view('ana').tempTarget < view('bo').tempTarget);
  say('bo', '/place snow - 0 0 0 -');
  yes('1c on bare ground, a typed /place snow is the open air (' + raw('bo').place + ')', open(raw('bo').place));

  // 2
  say('cy', '/place outdoors - 0 0 0 -');
  yes('2a in the lake, a typed /place outdoors is the water (' + raw('cy').place + ')', raw('cy').place === 'water');
  say('di', '/place outdoors - 0 0 0 -');
  yes('2b wading in it is the shallows (' + raw('di').place + ')', raw('di').place === 'shallow');
  say('bo', '/place water - 0 0 0 -');
  yes('2c on dry land a typed /place water is no water (' + raw('bo').place + ')', open(raw('bo').place));
  yes('2d and the water is colder than the open air (' + view('cy').tempTarget + ' against ' + view('bo').tempTarget + ')',
    view('cy').tempTarget < view('bo').tempTarget);

  // 3
  say('ed', '/place water - 0 1 0 -');
  yes('3a in a room with no water, a typed /place water is the room (' + raw('ed').place + ')', raw('ed').place === 'indoors');
  say('fa', '/place indoors - 0 1 0 -');
  yes('3b at the temple\'s pool, a client that says indoors is in the shallows (' + raw('fa').place + ')',
    raw('fa').place === 'shallow' && raw('fa').roof === true);
  w.moveTo(ids.fa, TEMPLE, [600, 600, 0]);
  say('fa', '/place shallow - 0 1 0 -');
  yes('3c and away from it, saying shallows, the room (' + raw('fa').place + ')', raw('fa').place === 'indoors');

  // 4
  say('bo', '/place outdoors - 1 0 0 -');
  yes('4a at 7:58 PM UTC a typed night bit of 1 is no night', raw('bo').night === false);
  w.run(3 * 60 * 1000);
  yes('4b at 8 PM UTC the night comes on the needs tick, with no /place said', raw('bo').night === true && raw('ana').night === true);
  say('bo', '/place outdoors - 0 0 0 -');
  yes('4c and at night a typed night bit of 0 is night', raw('bo').night === true);

  // 5
  w.moveTo(ids.bo, TAMRIEL, SNOW);
  w.run(21000);
  yes('5a walking onto the snow is measured on the needs tick (' + raw('bo').place + ')', raw('bo').place === 'snow');
  w.moveTo(ids.bo, TAMRIEL, DEEP);
  w.run(21000);
  yes('5b and into the lake the same (' + raw('bo').place + ')', raw('bo').place === 'water');

  // 6
  const teleport = fs.readFileSync(path.join(REPO, 'game', 'gamemode', 'teleport.ts'), 'utf8');
  yes('6a the /place handler passes the word and the weather, and no more',
    /pl\.place\(actorId, String\(parts\[1\] \|\| ''\), parts\[2\]\);/.test(teleport));
  const front = fs.readFileSync(path.join(REPO, 'game', 'plugins', 'thornswood-front.js'), 'utf8');
  const wade = /const WADE_DEEP = (\d+);/.exec(front);
  yes('6b the wading depth is the front plugin\'s WADE_DEEP (' + (wade && wade[1]) + ')',
    !!wade && !!N.NEEDS.wading && Number(wade[1]) === N.NEEDS.wading.deep);
  yes('6c the night is the front plugin\'s cut of the hour (under 6 or from 20)',
    /night = \(hour < 6 \|\| hour >= 20\) \? 1 : 0;/.test(front) &&
    N.NEEDS.weather.nightUntil === 6 && N.NEEDS.weather.nightFrom === 20);
}
t.done(w);
