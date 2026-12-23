'use strict';
/*
  test-9538-summon-effects.js

  #9538. A summoned creature was only ever each game's own, so the engine's
  world cleaner took it out again. scripts/mods/Build-LastPlugin.py turns
  every summoning effect into a Script effect that makes nothing in
  anybody's game, and the server makes the creature
  (game/gamemode/summons.ts).

  This runs tests/summon-effects-cases.py, which holds the plugin step to
  small made-up records, without the game (its header lists S1 to S5).

    E1  the summon effect cases pass
*/
const path = require('path');
const { spawnSync } = require('child_process');
const CASES = path.join(__dirname, 'summon-effects-cases.py');

let pass = 0, fail = 0;
function yes(w, c) { if (c) { pass++; console.log('PASS  ' + w); } else { fail++; console.log('FAIL  ' + w); } }

function python(args) {
  for (const exe of ['python', 'py', 'python3']) {
    const p = spawnSync(exe, args, { encoding: 'utf8', maxBuffer: 1 << 24 });
    if (!p.error) { return p; }
  }
  return null;
}

const run = python([CASES]);
yes('E1 the summon effect cases pass (python tests/summon-effects-cases.py)', !!run && run.status === 0);
if (!run || run.status !== 0) { console.log(run ? run.stdout + run.stderr : 'no python here'); }

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
