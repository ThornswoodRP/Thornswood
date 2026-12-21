'use strict';
/*
  test-9509-child-beds.js

  #9509 (Patrick, 20 Dec 2026, page answer A): no children's beds. Skyrim's
  child beds draw their adult bed's model under another name and record
  flag. scripts/mods/Build-LastPlugin.py carries every one as a copy of its
  adult bed, so every placed child bed is an adult bed where it stands.

  This runs tests/child-beds-cases.py, which holds that step to small
  made-up plugins, without the game (its header lists C1 to C3).

    B1  the child bed cases pass
*/
const path = require('path');
const { spawnSync } = require('child_process');
const CASES = path.join(__dirname, 'child-beds-cases.py');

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
yes('B1 the child bed cases pass (python tests/child-beds-cases.py)', !!run && run.status === 0);
if (!run || run.status !== 0) { console.log(run ? run.stdout + run.stderr : 'no python here'); }

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
