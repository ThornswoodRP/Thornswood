'use strict';
// #10580: runs test-10580-held-by-server.py, which holds Build-LastPlugin's
// held_by_server check (only a reference the server makes goes on its hold list).
const path = require('node:path'), { spawnSync } = require('node:child_process');
function main() {
  for (const executable of ['python', 'py', 'python3']) {
    const result = spawnSync(executable, [path.join(__dirname, 'test-10580-held-by-server.py')], { stdio: 'inherit' });
    if (result.error && result.error.code === 'ENOENT') continue;
    if (result.error) console.error(result.error.message);
    return result.status === 0 ? 0 : 1;
  }
  console.error('FAIL Python is needed for the held-by-server cases');
  return 1;
}
process.exitCode = main();
