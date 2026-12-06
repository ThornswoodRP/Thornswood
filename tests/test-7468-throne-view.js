'use strict';
/*
  test-7468-throne-view.js

  #7468 (Patrick, 6 Dec 2026, B on q-7468-throne-view): a person seated on
  the Windhelm throne can look around. scripts/mods/Build-LastPlugin.py
  writes the throne into Thornswood-Last.esp without FurnitureForce3rdPerson,
  the keyword that held the view fixed.

  This runs tests/throne-view-cases.py, which holds that to small records
  made there, without the game.

    P1  the cases pass
*/
const path = require('path');
const { spawnSync } = require('child_process');
const CASES = path.join(__dirname, 'throne-view-cases.py');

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
yes('P1 the throne view cases pass (python tests/throne-view-cases.py)', !!run && run.status === 0);
if (!run || run.status !== 0) { console.log(run ? run.stdout + run.stderr : 'no python here'); }

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
