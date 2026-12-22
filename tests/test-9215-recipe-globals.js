'use strict';
/*
  test-9215-recipe-globals.js

  #9215 (Patrick, 21 Dec 2026, A on q-9215-hb-bonelearn): a Hunterborn
  recipe's condition that waits on Hunterborn's own script comes off, so the
  Hunter's rank is the only gate (recipeGlobalsOff in
  game/data/last-plugin-policy.json).

  This runs tests/recipe-globals-cases.py, which holds
  scripts/mods/Build-LastPlugin.py to small records made there, without the
  game, and the policy to Hunterborn's rows.

    G1  the cases pass
    G2  Build-RecipeTable.ps1 reads the same policy block and does not count
        those tests as a freed recipe's needs, so the table says what the
        bench shows
*/
const path = require('path');
const { spawnSync } = require('child_process');
const CASES = path.join(__dirname, 'recipe-globals-cases.py');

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
yes('G1 the recipe globals cases pass (python tests/recipe-globals-cases.py)', !!run && run.status === 0);
if (!run || run.status !== 0) { console.log(run ? run.stdout + run.stderr : 'no python here'); }

const fs = require('fs');
const table = fs.readFileSync(path.join(__dirname, '..', 'scripts', 'dev', 'Build-RecipeTable.ps1'), 'utf8');
yes('G2 the recipe table reads recipeGlobalsOff and leaves a freed recipe\'s global tests out of its needs',
  /\$lastPolicy\.recipeGlobalsOff\.globals/.test(table) && /function GlobalDropsOf\(/.test(table) &&
  /\$globalDrops = GlobalDropsOf \$r \$desc/.test(table) &&
  /if \(\$globalDrops\.ContainsKey\(\$at\)\) \{ continue \}/.test(table));

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
