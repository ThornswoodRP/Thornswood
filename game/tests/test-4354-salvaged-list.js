// test-4354-salvaged-list.js
//
// Issue #4354: scripts\mods\content-salvaged.json holds for every salvaged
// cell and worldspace the winning master's own hash, so it never has to be
// written again when Thornswood puts something in another one. The cases are
// Python, beside this: tests\salvaged-list-cases.py says each one.
//
//     node game/tests/test-4354-salvaged-list.js

const path = require('path');
const { spawnSync } = require('child_process');

const CASES = path.join(__dirname, '..', '..', 'tests', 'salvaged-list-cases.py');

function python(args) {
  for (const exe of ['python', 'py', 'python3']) {
    const p = spawnSync(exe, args, { encoding: 'utf8', maxBuffer: 1 << 26 });
    if (!p.error) { return p; }
  }
  return null;
}

const run = python([CASES]);
if (!run) {
  console.log('FAIL  python is on this machine');
  console.log('');
  console.log('0 passed, 1 failed');
  process.exitCode = 1;
} else {
  process.stdout.write(run.stdout);
  if (run.stderr) { process.stdout.write(run.stderr); }
  process.exitCode = run.status === 0 ? 0 : 1;
}
