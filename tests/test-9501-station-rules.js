'use strict';
/*
  test-9501-station-rules.js

      node tests/test-9501-station-rules.js

  #9501. Testers walked into Thornswood's own alchemy labs, which stood out
  in a shop's floor, and into Dawnstar's woodworking bench, which stood on
  the boards people walk. scripts/dev/Build-StationSites.py now stands an
  indoor lab with its back to a wall, and scripts/dev/Build-WoodworkingBenches.py
  keeps a bench off the navmesh's preferred paths and moves it to the
  nearest clear spot when its wanted offset breaks a rule.

  This runs tests/station-rules-cases.py, which holds both rules to a
  made-up navmesh, without the game (its header lists W1 to W4, L1 to L3,
  C1 to C3, and B1 to B4: the notice boards, #6623).

    R1  the station rule cases pass
*/
const path = require('path');
const { spawnSync } = require('child_process');
const CASES = path.join(__dirname, 'station-rules-cases.py');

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
yes('R1 the station rule cases pass (python tests/station-rules-cases.py)', !!run && run.status === 0);
if (!run || run.status !== 0) { console.log(run ? run.stdout + run.stderr : 'no python here'); }

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
