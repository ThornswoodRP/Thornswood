'use strict';
// test-10406-face-sliders.js
//
//     node .\tests\test-10406-face-sliders.js
//
// The face sliders that did nothing, out of RaceMenu's own list (#10406):
// Build-ModMenus.py's edit_sliders run on a small list made up in the test,
// and the launcher's recipe, the pack rules and the launcher's own list held
// to the same file. No RaceMenu file. tests\fixtures\face-sliders.py says
// what each check is.
const path = require('path'), { spawnSync } = require('child_process');
const python = process.platform === 'win32' ? 'python' : 'python3';
const r = spawnSync(python, ['-B', path.join(__dirname, 'fixtures', 'face-sliders.py')], {
  cwd: path.join(__dirname, '..'), encoding: 'utf8', timeout: 30000
});
if (r.stdout) process.stdout.write(r.stdout);
if (r.stderr) process.stderr.write(r.stderr);
if (r.error) console.error(r.error.message);
process.exitCode = r.status === 0 ? 0 : 1;
