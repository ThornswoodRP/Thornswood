'use strict';
/*
  test-8984-climate-cells.js

  #8984. Patrick, 20 December 2026, A on q-8984-climate-edges: one climate
  for each square of the map.
  scripts/dev/Build-ClimateCells.py reads which squares are the high
  mountains out of the plugins into the gamemode's CLIMATE_CELLS table.

  This runs tests/climate-cells-cases.py, which holds the builder's reading to
  small plugins made there, without the game.

    T1  the cases pass
*/
const path = require('path');
const { spawnSync } = require('child_process');
const CASES = path.join(__dirname, '..', '..', 'tests', 'climate-cells-cases.py');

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
yes('T1 the climate cell cases pass (python tests/climate-cells-cases.py)', !!run && run.status === 0);
if (run) { console.log(run.stdout + run.stderr); } else { console.log('no python here'); }

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
