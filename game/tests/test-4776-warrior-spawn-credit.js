'use strict';
/*
  test-4776-warrior-spawn-credit.js

      node game/tests/test-4776-warrior-spawn-credit.js

  #4776. A warrior's kill credit paid for every creature staff made with
  /spawn, kept or not, so anybody who may /spawn could make forty and climb
  on them, and a kept one paid again each time it stood up. Decided: a staff
  spawn pays nothing; something the world placed pays each time it is back,
  which is no sooner than its own return time.

    S  a spawn nobody kept, a kept spawn (twice), and one the maneuver blow
       killed are credited nothing
    W  a body the world placed is credited each time it dies, and a marker
       with no run (which no spawn writes) is not a spawn
    D  the warrior page says so

  Reads the built game/gamemode.js and runs mp.onDeath in a sandbox.
*/
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const standInEngine = require('../../tests/stand-in-engine');

const REPO = path.join(__dirname, '..', '..');
let pass = 0, fail = 0;
function yes(what, ok) { if (ok) { pass++; console.log('PASS  ' + what); } else { fail++; console.log('FAIL  ' + what); } }

const gm = fs.readFileSync(path.join(REPO, 'game', 'gamemode.js'), 'utf8');
function slice(start, end) {
  const i = gm.indexOf(start);
  if (i < 0) { return ''; }
  const j = gm.indexOf(end, i);
  return j < 0 ? '' : gm.slice(i, j + end.length);
}
const onDeath = slice("mp.onDeath = guard('onDeath', function (actorId, killerId) {", '\n});');
const temporary = slice('function isTemporarySpawn(actorId) {', '\n}\n');

const NPC = 0xff002001, HUMAN = 0xff000101;
function run(marker, kills, blow) {
  const credits = [];
  const box = {
    console: { log: function () {} },
    mp: standInEngine({
      get: function (id, prop) {
        if (id === NPC) { return { profileId: -1, baseDesc: 'b:Skyrim.esm', thornswoodNpcCommanded: marker }[prop]; }
        if (id === HUMAN) { return { profileId: 17 }[prop]; }
        throw new Error('no actor');
      },
      set: function () {}
    }),
    guard: function (n, fn) { return fn; },
    HUNT_TUNING: { bodySeconds: 300 },
    isCarcass: function () { return false; },
    killPieces: function () { return 4; },
    creditWork: function (id, half, n) { credits.push({ id: id, half: half, n: n }); return null; },
    notify: function () {}, say: function () {}, log: function () {},
    cameInOf: function () { return null; },
    resolveArrival: function () { return null; },
    __thornswoodCharacter: { stateOf: function (id) { return id === HUMAN ? { prof: 'warrior', half: 'bulwark' } : null; } },
    __thornswoodManeuvers: blow ? { killerOf: function () { return HUMAN; } } : undefined
  };
  vm.createContext(box);
  vm.runInContext(temporary + '\n' + onDeath, box);
  for (let i = 0; i < kills; i++) { box.mp.onDeath(NPC, blow ? 0 : HUMAN); }
  return credits;
}

try {
  yes('the gamemode has mp.onDeath, and it reads the /spawn marker itself',
      !!onDeath && onDeath.indexOf("mp.get(actorId, 'thornswoodNpcCommanded')") >= 0);

  // ================================================================== S
  yes('S1 a creature staff spawned and did not keep is credited nothing', run({ run: 'r1', keep: false }, 1).length === 0);
  yes('S2 a kept spawn is credited nothing, the first time or when it is back', run({ run: 'r1', keep: true }, 2).length === 0);
  yes('S3 a spawn the maneuver blow killed is credited nothing either', run({ run: 'r1', keep: true }, 1, true).length === 0);

  // ================================================================== W
  const world = run(undefined, 2);
  yes('W1 a body the world placed is credited each time it is back (' + world.length + ')',
      world.length === 2 && world.every(function (c) { return c.id === HUMAN && c.half === 'bulwark' && c.n === 4; }));
  yes('W2 a marker with no run, which no spawn writes, is not a spawn', run({ keep: true }, 1).length === 1);

  // ================================================================== D
  const page = fs.readFileSync(path.join(REPO, 'docs', 'systems', 'professions', 'warrior.md'), 'utf8');
  yes('D1 the warrior page says a /spawn creature counts for nothing and a world one counts each time it is back',
      /made with\s+\/spawn counts for nothing, kept or not/.test(page) && /counts again each time it is back/.test(page));
} catch (e) {
  yes('the harness ran to the end: ' + (e && e.stack || e), false);
}
console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
