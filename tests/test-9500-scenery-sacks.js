'use strict';
/*
  test-9500-scenery-sacks.js

  #9500 (Patrick, 20 Dec 2026, page answer A on q-9500-scenery-sacks): every
  scenery sack of JK's Skyrim's two kinds becomes an ordinary empty sack
  that opens, wherever it stands, and so do Dawnstar's dock counterweight
  sacks (#9650; Patrick, 22 Dec 2026, page answer A on
  q-9650-counterweight-sacks). scripts/mods/Build-LastPlugin.py carries
  every placed one as the same placement with the container that draws its
  sack as its base.

  This runs tests/scenery-sacks-cases.py, which holds that step to small
  made-up records, without the game (its header lists S1 to S4).

    B1  the scenery sack cases pass
*/
const path = require('path');
const { spawnSync } = require('child_process');
const CASES = path.join(__dirname, 'scenery-sacks-cases.py');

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
yes('B1 the scenery sack cases pass (python tests/scenery-sacks-cases.py)', !!run && run.status === 0);
if (!run || run.status !== 0) { console.log(run ? run.stdout + run.stderr : 'no python here'); }

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
