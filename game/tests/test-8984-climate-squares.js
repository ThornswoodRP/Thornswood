'use strict';
// #8984: the climate of the sky the server forces on somebody is the one of
// the square of the map they stand in (Patrick's A on q-8984-climate-edges,
// 20 Dec 2026): a step up a slope inside one square, whatever the height, is
// no new sky, and walking into a square of the high mountains is one. A
// tester saw the weather change "like 5 times in the span of a few seconds"
// on 13 Dec 2026. This holds each new sky to a change of climate or of roll.
const standIn = require('../../tests/stand-in-server');
const t = standIn.checks(), yes = t.yes;
let w, finished = false;
try {
  w = standIn.world({ name: '8984-climate-squares', settings: { thornswoodServer: 'main' } });
  // By Solitude (Haafingar) and by Whiterun, far from each other's capital.
  const a = w.person(0xff008984, { profileId: 1000, name: 'Brenna', cell: '3c:Skyrim.esm', pos: [-58000, 110000, 0] });
  yes('the whole gamemode loads', w.boot());
  if (w.loaded()) {
    w.arrive(a); w.run(30000);
    const sky = () => w.prop(a, 'thornswoodSky') || {};
    function report(pos) {
      w.moveTo(a, '3c:Skyrim.esm', pos);
      w.say(a, '/place outdoors - 0 0 0 -'); w.run(2100);
    }
    report([-58000, 110000, 0]);
    const first = sky();
    yes('somebody by Solitude is given a sky of Haafingar', first.climate === 'HaafingarHoldLocation' && !!first.at, JSON.stringify(first));
    report([-58010, 110010, 0]);
    yes('the same sky is not given again', sky().at === first.at, JSON.stringify(sky()));
    report([23000, -3000, 0]);
    const moved = sky();
    yes('by Whiterun it is one of Whiterun', moved.climate === 'WhiterunHoldLocation' && moved.at > first.at, JSON.stringify(moved));
    // The square of the map, not the height: up and down a slope across HIGH
    // inside Whiterun's square is no new climate.
    [[23100, -3100, 6400], [23200, -3200, 5600], [23300, -3300, 6600]].forEach(function (pos) {
      report(pos);
      yes('at a height of ' + pos[2] + ' in the same square it is still Whiterun\'s', sky().climate === moved.climate, JSON.stringify(sky()));
    });
    // Riften's square: its land is mostly above 6,000, so it is the high mountains.
    report([176000, -97000, 0]);
    yes('a square of the high mountains has the mountains\' sky', sky().climate === 'mountains', JSON.stringify(sky()));
  }
  finished = true;
} catch (e) {
  yes('the harness ran through', false, (e && e.stack) || e);
}
if (!finished) { yes('finished', false); }
t.done(w);
