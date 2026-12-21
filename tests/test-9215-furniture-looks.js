'use strict';
/*
  test-9215-furniture-looks.js

  #9215 (Patrick, 21 Dec 2026, A on q-9215-hb-scrimshawlook): Hunterborn's
  Scrimshaw is Skyrim's invisible sitting spot, so Thornswood-Last.esp gives
  it Skyrim's armour workbench model, keeping its name and its recipes
  (furnitureLooks in game/data/last-plugin-policy.json).

  This runs tests/furniture-looks-cases.py, which holds
  scripts/mods/Build-LastPlugin.py to small records made there, without the
  game, and the policy to the Scrimshaw's row.

    F1  the cases pass
*/
const path = require('path');
const { spawnSync } = require('child_process');
const CASES = path.join(__dirname, 'furniture-looks-cases.py');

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
yes('F1 the furniture look cases pass (python tests/furniture-looks-cases.py)', !!run && run.status === 0);
if (!run || run.status !== 0) { console.log(run ? run.stdout + run.stderr : 'no python here'); }

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
