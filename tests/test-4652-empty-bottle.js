'use strict';
const path = require('node:path'), { spawnSync } = require('node:child_process');
function main() {
  for (const executable of ['python', 'py', 'python3']) {
    const result = spawnSync(executable, [path.join(__dirname, 'test-4652-empty-bottle.py')], { encoding: 'utf8' });
    if (result.error && result.error.code === 'ENOENT') continue;
    process.stdout.write(result.stdout || '');
    process.stderr.write(result.stderr || '');
    if (result.error) console.error(result.error.message);
    if (result.status === 0) console.log((/Ran (\d+) tests?/.exec(result.stderr) || [0, 0])[1] + ' passed, 0 failed');
    return result.status === 0 ? 0 : 1;
  }
  console.error('FAIL Python is needed for the bottle recipe fixture');
  return 1;
}
process.exitCode = main();
