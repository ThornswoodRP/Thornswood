'use strict';
/*
  test-9494-cell-water.js

  #9494: a tester's picture from Solitude on Main showed what looks like
  water lying over the streets. Where the water stands in a town and where
  its ground lies are measured on the box by scripts/dev/List-CellWater.py,
  through the deploy gate's List-GameData verb (-Lister CellWater).

  This runs tests/cell-water-cases.py, which runs that lister over a data
  folder of made-up plugins (its header lists W1 to W6).

    C1  the cell water cases pass
*/
const path = require('path');
const { spawnSync } = require('child_process');
const CASES = path.join(__dirname, 'cell-water-cases.py');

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
yes('C1 the cell water cases pass (python tests/cell-water-cases.py)', !!run && run.status === 0);
if (!run || run.status !== 0) { console.log(run ? run.stdout + run.stderr : 'no python here'); }

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
