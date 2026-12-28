'use strict';
/*
  test-10536-frost-slow.js

  #10536. Frost slows whoever it strikes by a third.
  scripts/mods/Build-LastPlugin.py gives every frost slow, a spell's, a
  weapon's and a vampire's, the one script with the one number.

  This runs tests/frost-slow-cases.py, which holds the plugin step to
  small made-up records, without the game (its header lists F1 to F4).

    E1  the frost slow cases pass
*/
const path = require('path');
const { spawnSync } = require('child_process');
const CASES = path.join(__dirname, 'frost-slow-cases.py');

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
yes('E1 the frost slow cases pass (python tests/frost-slow-cases.py)', !!run && run.status === 0);
if (!run || run.status !== 0) { console.log(run ? run.stdout + run.stderr : 'no python here'); }

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
