// Run the native plugin fixture through the same harness gate as the game tests.
'use strict';
const path = require('path');
const { spawnSync } = require('child_process');

const fixture = path.join(__dirname, 'test-4819-admin-item-preferences.py');
function main() {
  for (const executable of ['python', 'py', 'python3']) {
    const result = spawnSync(executable, [fixture], { encoding: 'utf8' });
    if (result.error && result.error.code === 'ENOENT') continue;
    process.stdout.write(result.stdout || '');
    process.stderr.write(result.stderr || '');
    if (result.error) console.error(result.error.message);
    if (result.status === 0) console.log((/Ran (\d+) tests?/.exec(result.stderr) || [0, 0])[1] + ' passed, 0 failed');
    return result.status === 0 ? 0 : 1;
  }
  console.error('FAIL  Python is needed for the admin item preference fixture');
  return 1;
}
process.exitCode = main();
