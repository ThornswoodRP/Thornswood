'use strict';
// #8886: runs test-8886-kept-off.py, which holds Build-LastPlugin's
// kept_off and the kept-actor check (every kept placed actor written off).
const path = require('node:path'), { spawnSync } = require('node:child_process');
function main() {
  for (const executable of ['python', 'py', 'python3']) {
    const result = spawnSync(executable, [path.join(__dirname, 'test-8886-kept-off.py')], { stdio: 'inherit' });
    if (result.error && result.error.code === 'ENOENT') continue;
    if (result.error) console.error(result.error.message);
    return result.status === 0 ? 0 : 1;
  }
  console.error('FAIL Python is needed for the kept-off cases');
  return 1;
}
process.exitCode = main();
