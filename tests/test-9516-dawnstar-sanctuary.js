'use strict';
/*
  The Dawnstar Sanctuary (#9516): the last plugin switches the black door
  outside the Sanctuary on and the talking door in front of it off, as the
  Dark Brotherhood's stopped quests would, keeps everything else of each,
  and stops when either is not what was read. Synthetic plugins through the
  real builder's own functions; no game files.
*/
const assert = require('node:assert/strict');
const cp = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { doorReferenceOverrides, declaredReferenceEdits } = require('./last-plugin-made.js');

const ROOT = path.join(__dirname, '..');
let result;
for (const command of ['python', 'python3']) {
  result = cp.spawnSync(command, [path.join(__dirname, 'dawnstar-sanctuary-cases.py')], { cwd: ROOT, encoding: 'utf8', timeout: 60000 });
  if (!result.error || result.error.code !== 'ENOENT') { break; }
}
if (result.stdout) { process.stdout.write(result.stdout); }
if (result.stderr) { process.stderr.write(result.stderr); }
assert(!result.error, String(result.error));
assert.equal(result.status, 0, 'the Dawnstar Sanctuary cases must pass');
assert.match(result.stderr, /Ran [1-9][0-9]* tests?/);
console.log('PASS the black door starts on and the talking door off, and a changed one stops the build');

const policy = JSON.parse(fs.readFileSync(path.join(ROOT, 'game', 'data', 'last-plugin-policy.json'), 'utf8'));
assert.deepEqual(policy.dawnstarSanctuary, { enabled: true });
console.log('PASS the policy has it on');

const manifest = { dawnstarSanctuary: { enabled: ['1951a:Skyrim.esm'], disabled: ['19517:Skyrim.esm'] } };
for (const refs of [doorReferenceOverrides(manifest), declaredReferenceEdits(manifest)]) {
  assert.deepEqual([...refs].sort(), ['19517:Skyrim.esm', '1951a:Skyrim.esm']);
}
console.log('PASS the harnesses that count the last plugin\'s placed records count them');
console.log('3 passed, 0 failed');
