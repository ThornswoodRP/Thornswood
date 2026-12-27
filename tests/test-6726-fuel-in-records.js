'use strict';
// #6726: runs test-6726-fuel-in-records.py, which holds the builders' half of the
// charcoal and the handle a forge recipe takes, on small records made here (#9834).
const path = require('node:path'), { spawnSync } = require('node:child_process');
function main() {
  for (const executable of ['python', 'py', 'python3']) {
    const result = spawnSync(executable, [path.join(__dirname, 'test-6726-fuel-in-records.py')], { stdio: 'inherit' });
    if (result.error && result.error.code === 'ENOENT') continue;
    if (result.error) console.error(result.error.message);
    return result.status === 0 ? 0 : 1;
  }
  console.error('FAIL Python is needed for the fuel in records cases');
  return 1;
}
process.exitCode = main();
