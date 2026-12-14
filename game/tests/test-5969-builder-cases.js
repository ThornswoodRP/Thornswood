'use strict';
/*
  test-5969-builder-cases.js

  #5969. Anybody could claim and lock Falkreath Barracks, the only way into
  Falkreath Jail, and shut the hold's guards out of their own cells; and
  Patrick, 7 December 2026: "make the palace exteriors and interiors
  claimable by a steward only in the same manner as the City entrances and
  exits". Two builders read what the gamemode needs out of the plugins:
  scripts/dev/Build-JailTable.py the road in to each jail (JAIL_ROAD), and
  scripts/dev/Build-PalaceTable.py each hold's palace (PALACE_BUILDING).

  This runs tests/jail-road-cases.py and tests/palace-cases.py, which hold
  each builder's reading to small layouts and plugins made there, without
  the game.

    T1  the jail road cases pass
    T2  the palace cases pass

    node game/tests/test-5969-builder-cases.js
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

[['T1 the jail road cases pass (python tests/jail-road-cases.py)', 'jail-road-cases.py'],
 ['T2 the palace cases pass (python tests/palace-cases.py)', 'palace-cases.py']].forEach(([what, file]) => {
  const run = python([path.join(TESTS, file)]);
  yes(what, !!run && run.status === 0);
  if (run) { console.log(run.stdout + run.stderr); } else { console.log('no python here'); }
});

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
