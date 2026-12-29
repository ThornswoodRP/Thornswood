'use strict';
/*
  test-10801-water-kept.js

  #10801. Hunter's Treehouse carries the settings of the whole of Tamriel with
  Skyrim's own distant water, and it loads after Water for ENB.
  scripts/mods/Build-LastPlugin.py (step 16) keeps the water mod's.

  This runs tests/water-kept-cases.py, which holds the builder's part to small
  records made there, without the game.

    B1  the cases pass
*/
const path = require('path');
const { spawnSync } = require('child_process');
const CASES = path.join(__dirname, '..', '..', 'tests', 'water-kept-cases.py');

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
yes('B1 the water cases pass (python tests/water-kept-cases.py)', !!run && run.status === 0);
if (!run || run.status !== 0) { console.log(run ? run.stdout + run.stderr : 'no python here'); }

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
