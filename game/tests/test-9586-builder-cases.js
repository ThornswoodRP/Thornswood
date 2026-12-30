'use strict';
/*
  test-9586-builder-cases.js

  #9586. Each gate was a claim of its own that anybody could make, and so were
  a hold's temples and guard buildings. scripts/dev/Build-HoldPlaces.py says
  whose each is (HOLD_PLACE). This runs tests/hold-place-cases.py, which holds
  its rule to gates and doors made there, without the game.

    T1  the hold place cases pass

    node game/tests/test-9586-builder-cases.js
*/
const path = require('path');
const { spawnSync } = require('child_process');
const TESTS = path.join(__dirname, '..', '..', 'tests');

let pass = 0, fail = 0;
function yes(w, c) { if (c) { pass++; console.log('PASS  ' + w); } else { fail++; console.log('FAIL  ' + w); } }

function python(args) {
  for (const exe of ['python', 'py', 'python3']) {
    const p = spawnSync(exe, args, { encoding: 'utf8', maxBuffer: 1 << 24 });
    if (!p.error) { return p; }
  }
  return null;
}

[['T1 the hold place cases pass (python tests/hold-place-cases.py)', 'hold-place-cases.py']].forEach(([what, file]) => {
  const run = python([path.join(TESTS, file)]);
  yes(what, !!run && run.status === 0);
  if (run) { console.log(run.stdout + run.stderr); } else { console.log('no python here'); }
});

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
