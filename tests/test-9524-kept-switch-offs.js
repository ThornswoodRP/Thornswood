'use strict';
/*
  What the last plugin keeps switched off (#9524, #9520): the pine Update.esm
  stands in the road outside Solitude. The last plugin carries the winning
  copy switched off, keeps everything else of it, and stops when the
  reference is not what was read. Windhelm's old brazier was kept off here
  while Capital Windhelm switched it off; that mod left in revision 7
  (#9569), so it is not any more. Synthetic plugins through the real
  builder's own functions; no game files.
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
console.log('PASS the pine starts off, and a changed one stops the build');

const policy = JSON.parse(fs.readFileSync(path.join(ROOT, 'game', 'data', 'last-plugin-policy.json'), 'utf8'));
assert.deepEqual(policy.keptSwitchOffs, { enabled: true });
console.log('PASS the policy has it on');

const manifest = { keptSwitchOffs: { disabled: ['fcc:Update.esm'] } };
for (const refs of [doorReferenceOverrides(manifest), declaredReferenceEdits(manifest)]) {
  assert.deepEqual([...refs], ['fcc:Update.esm']);
}
console.log('PASS the harnesses that count the last plugin\'s placed records count it');
console.log('3 passed, 0 failed');
