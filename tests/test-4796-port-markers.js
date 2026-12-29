'use strict';

const { spawnSync } = require('node:child_process');
const path = require('node:path');

// On a source checkout the test serializes only the ports. Content builds
// can also pass their complete plugin for the same checks.
function main() {
  for (const python of ['python', 'python3', 'py']) {
    const result = spawnSync(python, [
      path.join(__dirname, 'port-markers.py'), ...process.argv.slice(2),
    ], { stdio: 'inherit', windowsHide: true });
    if (result.error?.code === 'ENOENT' || result.status === 9009) continue;
    if (result.error) throw result.error;
    return result.status ?? 1;
  }
  throw new Error('Python is required for the port marker check');
}
process.exitCode = main();
