'use strict';
// #8984: every change of the sky the server forces on somebody is one line in
// the server log, naming the climate and sky it was and is, and the cell and
// point the climate was read from. A tester saw the weather change "like 5
// times in the span of a few seconds" on 13 Dec 2026 and the server had
// written nothing about it, so nothing could say why. This holds the line to
// the change: one line for each new climate or sky, none for the same again.
const standIn = require('../../tests/stand-in-server');
const t = standIn.checks(), yes = t.yes;
let w, finished = false;
try {
  w = standIn.world({ name: '8984-sky-line', settings: { thornswoodServer: 'main' } });
  // By Solitude (Haafingar) and by Riften (the Rift), far from each other's capital.
  const a = w.person(0xff008984, { profileId: 1000, name: 'Brenna', cell: '3c:Skyrim.esm', pos: [-58000, 110000, 0] });
  yes('the whole gamemode loads', w.boot());
  if (w.loaded()) {
    w.arrive(a); w.run(30000);
    const lines = () => w.log.filter(l => l.indexOf('[thornswood season] sky for 0x' + a.toString(16) + ':') === 0);
    function report(pos) {
      w.moveTo(a, '3c:Skyrim.esm', pos);
      w.say(a, '/place outdoors - 0 0 0 -'); w.run(2100);
    }
    report([-58000, 110000, 0]);
    const first = lines();
    yes('the first sky somebody is given is a line', first.length >= 1);
    const last = first[first.length - 1] || '';
    yes('it names the climate it gives and where they stand', /-> HaafingarHoldLocation \([^)]+\) in 3c:Skyrim\.esm at -58000,110000,0$/.test(last), last);
    report([-58010, 110010, 0]);
    yes('the same sky again is no line', lines().length === first.length, lines().length + ' after ' + first.length);
    report([176000, -97000, 0]);
    const moved = lines();
    yes('a new climate is one more line', moved.length === first.length + 1, moved.length + ' after ' + first.length);
    yes('it says what it was and what it is now', /: HaafingarHoldLocation \([^)]+\) -> RiftHoldLocation \([^)]+\) in 3c:Skyrim\.esm at 176000,-97000,0$/.test(moved[moved.length - 1] || ''),
        moved[moved.length - 1]);
  }
  finished = true;
} catch (e) {
  yes('the harness ran through', false, (e && e.stack) || e);
} finally {
  if (w && w.close) { w.close(); }
}
if (!finished) { yes('finished', false); }
process.exit(t.done());
