'use strict';
/*
  test-4673-model-shapes.js

      node tests/test-4673-model-shapes.js

  #4673. No soul gem bench could stand in Sybille Stentor's rooms in the Blue
  Palace: the station builder counted each ceiling cap there as its bounds,
  a box from the floor to 400 units up. scripts/dev/model_shapes.py reads
  what a model draws, and scripts/dev/Build-StationSites.py now counts each
  thing near a station as that.

  This runs tests/model-shapes-cases.py, which holds both to made-up models
  in a made-up Data folder, without the game (its header lists S1 to S12).

    R1  the model shape cases pass
*/
const path = require('path');
const { spawnSync } = require('child_process');
const CASES = path.join(__dirname, 'model-shapes-cases.py');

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
yes('R1 the model shape cases pass (python tests/model-shapes-cases.py)', !!run && run.status === 0);
if (!run || run.status !== 0) { console.log(run ? run.stdout + run.stderr : 'no python here'); }

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
