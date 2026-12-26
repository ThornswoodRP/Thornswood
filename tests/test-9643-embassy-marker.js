'use strict';
const { spawnSync } = require('node:child_process');
const path = require('node:path');

for (const command of ['python', 'py', 'python3']) {
  const run = spawnSync(command, [path.join(__dirname, 'test-9643-embassy-marker.py')], { stdio: 'inherit' });
  if (run.error?.code === 'ENOENT') continue;
  if (run.error) throw run.error;
  process.exit(run.status ?? 1);
}
throw new Error('Python is required for the Embassy marker check');
