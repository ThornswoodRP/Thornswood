'use strict';
/*
  test-10542-learned-spells.js

  #10542. Patrick, 27 December 2026: summons, raised dead and bound weapons
  last 3 minutes, and no Novice spell costs more than half of a new mage's
  magicka. scripts/mods/Build-LastPlugin.py (item 15) sets both on the
  spells a tome teaches.

  This runs tests/learned-spells-cases.py, which holds the plugin step to
  small made-up records, without the game (its header lists L1 to L7).

    E1  the learned spell cases pass
*/
const path = require('path');
const { spawnSync } = require('child_process');
const CASES = path.join(__dirname, 'learned-spells-cases.py');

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
yes('E1 the learned spell cases pass (python tests/learned-spells-cases.py)', !!run && run.status === 0);
if (!run || run.status !== 0) { console.log(run ? run.stdout + run.stderr : 'no python here'); }

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
