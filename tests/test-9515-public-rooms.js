'use strict';
/*
  test-9515-public-rooms.js

  #9515: walking into a house or a shop nobody had shut was trespass, so its
  people drew their weapons and a bounty followed.
  scripts/mods/Build-LastPlugin.py carries every cell that has an owner and
  is not a public area with that one flag set.

  This runs tests/test-9515-public-rooms.py, which holds that step to small
  plugins made there, without the game (its header lists R1 to R4), so the
  gate runs it.

    B1  the public room cases pass
*/
const path = require('path');
const { spawnSync } = require('child_process');
const CASES = path.join(__dirname, 'test-9515-public-rooms.py');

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
yes('B1 the public room cases pass (python tests/test-9515-public-rooms.py)', !!run && run.status === 0);
if (!run || run.status !== 0) { console.log(run ? run.stdout + run.stderr : 'no python here'); }

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
