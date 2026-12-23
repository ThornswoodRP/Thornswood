'use strict';
// The script pack in two parts (#4155): the base part from the archives the
// game build pins, the collection part from a folder the collection's modlist
// laid out, with no game, and the audit reading the two as it reads the one
// pack. The cases are in tests/script-pack-split-cases.py, which builds its
// own archives and modlist and reads the committed records.
const assert = require('node:assert/strict');
const cp = require('node:child_process');
const path = require('node:path');
let result;
for (const command of ['python', 'python3']) {
  result = cp.spawnSync(command, [path.join(__dirname, 'script-pack-split-cases.py')], {
    cwd: path.join(__dirname, '..'), encoding: 'utf8', timeout: 120000,
  });
  if (!result.error || result.error.code !== 'ENOENT') break;
}
if (result.stdout) process.stdout.write(result.stdout);
if (result.stderr) process.stderr.write(result.stderr);
assert(!result.error, String(result.error));
// Python on Windows ends its lines \r\n, so the summary is matched with
// either line end (#9909: the Windows runner's 28 passes read as a failure).
assert.match(result.stdout, /\r?\n[1-9][0-9]* passed, 0 failed\r?\n/);
assert.equal(result.status, 0, 'every case of the split script pack must pass');
