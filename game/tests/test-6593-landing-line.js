// test-6593-landing-line.js
//
// Where a load puts the character, and which camera it is in (#6593, #6594).
//
// Dev Test #1 on 18 Nov: one tester spawned up in the air, another spawned in
// first person with the mouse wheel doing nothing for a while. Their game logs
// could not say either: the first feet height was a place line 35 to 50 s
// after the load, and the camera came only from a "looking at" line. The
// front now writes a landing line at 0.25, 1, 3 and 6 s after each arrival:
// the feet, whether the game has the character in the air, the camera and
// whether a menu is up.
//
// Those lines said every load arrives in first person (27 and 28 Nov, 9 of
// 9) but not what the wheel did. For a minute after each arrival the front
// now also writes every wheel turn the game made an input event of, with its
// user event, and every camera change (#6594).
//
// Runs the real landingSaid, landingKey, the landing tick and the wheel and
// camera handlers out of
// game/plugins/thornswood-front.js over a stand-in sp. Read only.
'use strict';
const fs = require('fs');
const path = require('path');

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}
const CR = String.fromCharCode(13);
const front = fs.readFileSync(path.join(__dirname, '..', '..', 'game', 'plugins', 'thornswood-front.js'), 'utf8')
  .split(CR).join('');

const a = front.indexOf('  function landingSaid(pc) {');
const b = front.indexOf('  }));', front.indexOf("guard('landing camera'", a));
yes('the landing probe is in the front plugin', a > 0 && b > a);

if (a > 0 && b > a) {
  const block = front.slice(a, b + '  }));'.length);
  const clock = { now: 1000000 };
  const lines = [];
  const pc = {
    x: 0, y: 0, z: -12865, air: false, cell: { interior: false, id: 0x2f19bad4 }, world: 0x3c,
    getPositionX() { return this.x; }, getPositionY() { return this.y; }, getPositionZ() { return this.z; },
    getAnimationVariableBool(n) { return n === 'bInJumpState' ? this.air : false; },
    getParentCell() { const c = this.cell; return { isInterior: () => c.interior, getFormID: () => c.id }; },
    getWorldSpace() { const w = this.world; return w ? { getFormID: () => w } : null; }
  };
  const state = { cam: 0, menu: false, player: pc, camSwitch: true, page: false };
  let tick = null, button = null, camera = null;
  const sp = {
    on(ev, f) {
      if (ev === 'update') { tick = f; }
      if (ev === 'buttonEvent') { button = f; }
      if (ev === 'cameraStateChanged') { camera = f; }
    },
    Game: {
      getPlayer: () => state.player, getCameraState: () => state.cam,
      isCamSwitchControlsEnabled: () => state.camSwitch
    },
    Utility: { isInMenuMode: () => state.menu },
    browser: { isFocused: () => state.page }
  };
  const FakeDate = { now: () => clock.now };
  new Function('sp', 'log', 'guard', 'Date', block)(
    sp, function () { lines.push(Array.prototype.join.call(arguments, ' ')); },
    function (n, f) { return f; }, FakeDate);
  yes('the probe registers an update handler', typeof tick === 'function');
  yes('and a wheel handler and a camera handler',
      typeof button === 'function' && typeof camera === 'function');

  function run(ms) {
    const end = clock.now + ms;
    while (clock.now < end) { tick(); clock.now += 50; }
  }

  // The first world: outdoors in Tamriel, first person, falling from above.
  pc.z = -12700; pc.air = true; state.cam = 0;
  run(400);
  yes('the first world is an arrival, and a line comes 0.25 s after it',
      lines.length === 1 && /^landing: 250ms after arriving in world 3c, /.test(lines[0]));
  yes('it gives the feet height', /feet at -12700,/.test(lines[0]));
  yes('it says the game has the character in the air', /in the air yes,/.test(lines[0]));
  yes('it names the camera', /camera first person,/.test(lines[0]));
  yes('it says whether a menu is up', /menu no$/.test(lines[0]));
  pc.z = -12820; pc.air = false; state.cam = 9;
  run(6000);
  yes('then at 1, 3 and 6 s, four lines in all, and no more', lines.length === 4 &&
      /^landing: 1000ms/.test(lines[1]) && /^landing: 3000ms/.test(lines[2]) && /^landing: 6000ms/.test(lines[3]));
  yes('a fall shows as the height dropping and the camera change as it came',
      /feet at -12820, in the air no, camera third person/.test(lines[3]));
  run(10000);
  yes('nothing more while the character stays put', lines.length === 4);

  // Walking across exterior cells in the same worldspace is not an arrival.
  pc.cell = { interior: false, id: 0x9999 }; pc.x += 500;
  run(2000);
  yes('a new exterior cell in the same worldspace is not an arrival', lines.length === 4);

  // A teleport within the worldspace is.
  pc.x += 50000;
  run(400);
  yes('a jump of more than 2000 units is an arrival', lines.length === 5 && /^landing: 250ms after arriving in world 3c/.test(lines[4]));
  run(7000);

  // A door into an interior is.
  const before = lines.length;
  pc.cell = { interior: true, id: 0x16789 }; pc.world = 0;
  run(400);
  yes('a new interior cell is an arrival, named by the cell',
      lines.length === before + 1 && /arriving in cell 16789/.test(lines[before]));

  // The wheel and the camera after an arrival (#6594).
  run(7000);
  const w0 = lines.length;
  pc.cell = { interior: true, id: 0x2f19bad4 };
  state.cam = 0;
  run(400);
  const w1 = lines.length;
  clock.now += 1000;
  button({ device: 1, code: 9, userEventName: 'Zoom Out', value: 1 });
  yes('a wheel turn after an arrival is written with its user event and the camera',
      lines.length === w1 + 1 &&
      /^landing wheel: down, the game's user event "Zoom Out", value 1, \d+ms after arriving in cell 2f19bad4, camera first person, camera switch on, menu no, page focus no$/.test(lines[w1]));
  button({ device: 1, code: 9, userEventName: 'Zoom Out', value: 0 });
  yes('the release of the wheel does not spend another line', lines.length === w1 + 1);
  button({ device: 0, code: 9, userEventName: 'Something', value: 1 });
  button({ device: 1, code: 0, userEventName: 'Left Attack/Block', value: 1 });
  yes('a key or a mouse button is not a wheel turn', lines.length === w1 + 1);
  camera({ oldStateId: 0, newStateId: 9 });
  yes('a camera change after an arrival is written from and to',
      lines.length === w1 + 2 && /^landing camera: first person to third person, \d+ms after arriving in cell 2f19bad4$/.test(lines[w1 + 1]));
  for (let i = 0; i < 20; i++) { button({ device: 1, code: 8, userEventName: 'Zoom In', value: 1 }); }
  yes('at most twelve wheel lines an arrival',
      lines.filter((l, i) => i >= w1 && /^landing wheel:/.test(l)).length === 12);
  state.cam = 9;
  run(1100);
  yes('the follow-up reads the actual view after a turn',
      lines.some(l => /^landing zoom: .*first wheel down, .*before: camera first person, .*now: camera third person/.test(l)));
  clock.now += 61000;
  const w2 = lines.length;
  button({ device: 1, code: 9, userEventName: 'Zoom Out', value: 1 });
  camera({ oldStateId: 9, newStateId: 0 });
  yes('nothing a minute after the arrival', lines.length === w2);
  pc.cell = { interior: true, id: 0x16789 };
  run(400);
  state.cam = 0;
  const w3 = lines.length;
  button({ device: 1, code: 9, userEventName: 'Zoom Out', value: 1 });
  yes('the next arrival starts the count again', lines.length === w3 + 1 && /arriving in cell 16789/.test(lines[w3]));
  yes('the arrival before these is still written', w0 > 0 && w1 > w0);

  run(800);
  yes('a turn with no camera event still reports the view the game kept',
      lines.some(l => /^landing zoom: .*cell 16789, before: camera first person, .*now: camera first person/.test(l)));
  pc.cell.id = 0x1234;
  run(200);
  button({ device: 1, code: 9, userEventName: 'Zoom Out', value: 1 });
  pc.cell.id = 0x4567;
  run(800);
  yes('a new cell cancels the old follow-up',
      lines.filter(l => /^landing zoom:/.test(l)).length === 2);

  for (let i = 0; i < 12; i++) { button({ device: 1, code: 8, value: 1 }); }
  button({ device: 1, code: 9, value: 1 });
  run(700);
  button({ device: 1, code: 9, value: 1 });
  run(700);
  yes('one comparison even when all twelve lines went to wheel up',
      lines.filter(l => /^landing zoom: .*cell 4567/.test(l)).length === 1);

  // A game that answers nothing still gets its line.
  const quiet = new Function('sp', block.slice(0, block.indexOf('  // Where the character is')) + '\nreturn landingSaid;')({
    Game: { getCameraState() { throw new Error('no'); } }, Utility: { isInMenuMode() { throw new Error('no'); } }
  });
  let threw = false, l2 = '';
  try { l2 = quiet({}); } catch (e) { threw = true; }
  yes('a game that answers none of it still gets its line',
      !threw && l2 === 'feet at unknown, in the air unknown, camera -1, menu unknown');
}

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
