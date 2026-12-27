'use strict';
/*
  test-8603-rig-bones.js

      node tests/test-8603-rig-bones.js

  Issue #8603. Falmer skirts went up in Chillwind Depths, and the rig the
  collection lays over the Falmer's (XP32 Maximum Skeleton's) had to be set
  beside Skyrim's bone by bone. scripts/dev/List-RigBones.py reads a Havok
  packfile rig and a skeleton nif, and Read-NexusFile.ps1 -Rigs runs it over
  files of a Nexus archive.

  This runs tests/rig-bones-cases.py, which builds packfiles the way Havok
  2010.2.0 lays them out (64 and 32 bit pointers) and holds what the lister
  says of their bones, ragdoll and mappers, that a bad file stops with a
  reason while the others are still read, and that the nexus verb takes
  -Rigs. Needs a Python 3; never connects to anything.
*/
const path = require('path');
const { spawnSync } = require('child_process');
const CASES = path.join(__dirname, 'rig-bones-cases.py');

let pass = 0, fail = 0;
function yes(w, c) { if (c) { pass++; console.log('PASS  ' + w); } else { fail++; console.log('FAIL  ' + w); } }

function python(args) {
  for (const exe of ['python3', 'python', 'py']) {
    const p = spawnSync(exe, args, { encoding: 'utf8', maxBuffer: 1 << 24 });
    if (!p.error) { return p; }
  }
  return null;
}

const run = python([CASES]);
if (run) { process.stdout.write(String(run.stdout || '').split('\n').map((l) => (l ? '      ' + l : l)).join('\n')); }
yes('the rig reader cases pass (python tests/rig-bones-cases.py)', !!run && run.status === 0);
if (!run) { console.log('      no python here'); }
else if (run.status !== 0 && run.stderr) { console.log(run.stderr); }

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
