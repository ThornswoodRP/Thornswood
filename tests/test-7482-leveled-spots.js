'use strict';
// #7482: runs test-7482-leveled-spots.py, which holds Build-LastPlugin's
// picked_spot (one creature per leveled spot) on a record made here.
const path = require('node:path'), { spawnSync } = require('node:child_process');
function main() {
  for (const executable of ['python', 'py', 'python3']) {
    const result = spawnSync(executable, [path.join(__dirname, 'test-7482-leveled-spots.py')], { stdio: 'inherit' });
    if (result.error && result.error.code === 'ENOENT') continue;
    if (result.error) console.error(result.error.message);
    return result.status === 0 ? 0 : 1;
  }
  console.error('FAIL Python is needed for the leveled spot cases');
  return 1;
}
process.exitCode = main();
