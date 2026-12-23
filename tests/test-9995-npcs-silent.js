'use strict';
/*
  test-9995-npcs-silent.js

  #9995: NPCs still said the lines mods give them.
  scripts/mods/Build-LastPlugin.py stops every mod quest that owns a line
  with words, and silences a worded topic of a kept creature quest.

  This runs tests/test-9995-npcs-silent.py, which holds those steps to small
  plugins made there, without the game (its header lists V1 to V6), so the
  gate runs it.

    B1  the silent NPC cases pass
*/
const path = require('path');
const { spawnSync } = require('child_process');
const CASES = path.join(__dirname, 'test-9995-npcs-silent.py');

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
yes('B1 the silent NPC cases pass (python tests/test-9995-npcs-silent.py)', !!run && run.status === 0);
if (!run || run.status !== 0) { console.log(run ? run.stdout + run.stderr : 'no python here'); }

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
