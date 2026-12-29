'use strict';
/*
  test-10371-builder-cases.js

  #10371. A dungeon with no loot tier, and every gate that stands in one,
  could be claimed like a house. scripts/dev/Build-DungeonPlaces.py reads
  which rooms, gates and ground are a dungeon's out of the plugins
  (DUNGEON_PLACE). This runs tests/dungeon-place-cases.py, which holds its
  reading to a small plugin made there, without the game.

    T1  the dungeon place cases pass

    node game/tests/test-10371-builder-cases.js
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

[['T1 the dungeon place cases pass (python tests/dungeon-place-cases.py)', 'dungeon-place-cases.py']].forEach(([what, file]) => {
  const run = python([path.join(TESTS, file)]);
  yes(what, !!run && run.status === 0);
  if (run) { console.log(run.stdout + run.stderr); } else { console.log('no python here'); }
});

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
