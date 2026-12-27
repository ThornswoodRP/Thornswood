'use strict';
/*
  test-8129-town-cells.js

  #8129. Patrick, 6 December 2026, answer A on q-8129-outdoor-bedroll: a
  bedroll may be laid anywhere outdoors outside towns.
  scripts/dev/Build-TownCells.py reads which ground outdoors is a town's out
  of the plugins into the gamemode's TOWN_CELLS table.

  This runs tests/town-cells-cases.py, which holds the builder's reading to
  small plugins made there, without the game.

    T1  the cases pass
*/
const path = require('path');
const { spawnSync } = require('child_process');
const CASES = path.join(__dirname, '..', '..', 'tests', 'town-cells-cases.py');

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
yes('T1 the town cell cases pass (python tests/town-cells-cases.py)', !!run && run.status === 0);
if (run) { console.log(run.stdout + run.stderr); } else { console.log('no python here'); }

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
