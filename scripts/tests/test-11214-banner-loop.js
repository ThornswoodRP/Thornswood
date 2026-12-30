'use strict';
// #11214. Run the real logo builder with a stand-in for ffmpeg. The gate
// discovers test-*.js files and the cases below need only Python itself.
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const path = require('node:path');

let result;
for (const python of ['python', 'python3']) {
  result = spawnSync(python, ['-B', path.join(__dirname, 'banner-loop-cases.py')], {
    encoding: 'utf8', windowsHide: true, timeout: 30000,
  });
  if (result.error?.code !== 'ENOENT') break;
}
process.stdout.write(result.stdout || '');
process.stderr.write(result.stderr || '');
assert.ifError(result.error);
assert.equal(result.status, 0);
assert.match(result.stderr, /Ran [1-9][0-9]* tests?/);
console.log('PASS  The menu loop and its drawing stay together through a failed build (#11214)');
