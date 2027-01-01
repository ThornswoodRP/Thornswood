'use strict';
const { spawnSync } = require('node:child_process');
const path = require('node:path');

function main() {
  for (const command of ['python', 'py', 'python3']) {
    const run = spawnSync(command, [path.join(__dirname, 'test-9643-embassy-marker.py')], { encoding: 'utf8' });
    if (run.error?.code === 'ENOENT') continue;
    if (run.error) throw run.error;
    process.stdout.write(run.stdout);
    process.stderr.write(run.stderr);
    const lines = run.stdout.split(/\r?\n/);
    console.log(lines.filter((l) => /^\s*PASS\b/.test(l)).length + ' passed, ' + lines.filter((l) => /^\s*FAIL\b/.test(l)).length + ' failed');
    return run.status ?? 1;
  }
  throw new Error('Python is required for the Embassy marker check');
}
process.exitCode = main();
