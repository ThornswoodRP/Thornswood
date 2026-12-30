'use strict';

// The engine keeps the same JS server through a reload. Its native clear()
// resets the property and event registrations, not callbacks assigned to mp.
const standIn = require('../../tests/stand-in-server');
const t = standIn.checks();
const w = standIn.world({ name: '9718-reload' });
t.yes('the full gamemode loads', w.boot());
if (w.loaded()) {
  const server = w.mp();
  const heldByCuffs = '__thornswoodCuffsHeld';
  const heldByStrength = '__thornswoodStrengthHeld';
  function chain() {
    const layers = [];
    let h = server.onEquipItemAttempt;
    while (typeof h === 'function' && layers.length < 20) {
      if (Object.hasOwn(h, heldByCuffs)) {
        layers.push('cuffs');
        h = h[heldByCuffs];
      } else if (Object.hasOwn(h, heldByStrength)) {
        layers.push('strength');
        h = h[heldByStrength];
      } else break;
    }
    return { order: layers.join(','), base: h };
  }
  const initial = chain();
  t.yes('the first load installs one pair of callbacks', initial.order === 'cuffs,strength');
  t.yes('a normal reload drops the previous pair when there was no earlier handler',
    w.reload() && chain().order === initial.order && chain().base === initial.base);
  const box = w.box();
  let fired = 0;
  const timer = box.setInterval(() => { fired++; }, 3600000);
  box.clearInterval(timer);
  box.clearInterval(timer);
  // The stand-in's clock keeps the cancelled slot until its due time.
  // Holding the function there would keep a whole old load alive.
  t.yes('a cleared timer immediately lets go of its callback', timer.fn == null && fired === 0);

  let calls = 0;
  const foreign = () => { calls++; return false; };
  // Simulate a server that already has another handler under the two
  // Thornswood layers. A server updated in place can have several old pairs.
  server.onEquipItemAttempt = foreign;
  for (let i = 0; i < 3; i++) {
    const underneath = server.onEquipItemAttempt;
    const inner = () => underneath();
    inner[heldByStrength] = underneath;
    const outer = () => inner();
    outer[heldByCuffs] = inner;
    server.onEquipItemAttempt = outer;
  }
  for (let i = 1; i <= 3; i++) {
    const old = server.onEquipItemAttempt;
    t.yes('reload ' + i + ' completes in the same process', w.reload() && w.mp() === server);
    if (!w.loaded()) break;
    const now = chain();
    t.yes('reload ' + i + ' replaces every old pair and keeps the unrelated handler',
      server.onEquipItemAttempt !== old && now.order === initial.order && now.base === foreign);
    t.yes('reload ' + i + ' asks it once and respects its answer',
      server.onEquipItemAttempt(0xff000001, 15) === false && calls === i);
  }
}
t.done(w);
