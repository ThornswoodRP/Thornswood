'use strict';
/*
  What a city mod took away stays away (#9524): Capital Windhelm switches
  Windhelm's old fire brazier off under its dragon statue, Embers XD copies
  it back on, and the last plugin carries the winning copy switched off,
  keeps everything else of it, and stops when the reference is not what was
  read. Synthetic plugins through the real builder's own functions; no game
  files.
*/
const assert = require('node:assert/strict');
const cp = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { doorReferenceOverrides, declaredReferenceEdits } = require('./last-plugin-made.js');

const ROOT = path.join(__dirname, '..');
let result;
for (const command of ['python', 'python3']) {
  result = cp.spawnSync(command, [path.join(__dirname, 'kept-switch-offs-cases.py')], { cwd: ROOT, encoding: 'utf8', timeout: 60000 });
  if (!result.error || result.error.code !== 'ENOENT') { break; }
}
if (result.stdout) { process.stdout.write(result.stdout); }
if (result.stderr) { process.stderr.write(result.stderr); }
assert(!result.error, String(result.error));
assert.equal(result.status, 0, 'the kept switch-off cases must pass');
assert.match(result.stderr, /Ran [1-9][0-9]* tests?/);
console.log('PASS the old brazier starts off, and a changed one stops the build');

const policy = JSON.parse(fs.readFileSync(path.join(ROOT, 'game', 'data', 'last-plugin-policy.json'), 'utf8'));
assert.deepEqual(policy.keptSwitchOffs, { enabled: true });
console.log('PASS the policy has it on');

const manifest = { keptSwitchOffs: { disabled: ['93a93:Skyrim.esm', 'fcc:Update.esm'] } };
for (const refs of [doorReferenceOverrides(manifest), declaredReferenceEdits(manifest)]) {
  assert.deepEqual([...refs], ['93a93:Skyrim.esm', 'fcc:Update.esm']);
}
console.log('PASS the harnesses that count the last plugin\'s placed records count it');
console.log('3 passed, 0 failed');
