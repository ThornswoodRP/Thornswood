'use strict';
/*
  A gate only a stopped Skyrim quest opens stands open (#9953): the last
  plugin carries each so that its way is open, a tier's copy of the room does
  too, and the build stops when a gate is not what was read or its quest
  runs. Synthetic plugins through the real builder's own functions; no game
  files.
*/
const counted = require('./count-lines');
const assert = require('node:assert/strict');
const cp = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { doorReferenceOverrides, declaredReferenceEdits } = require('./last-plugin-made.js');

const ROOT = path.join(__dirname, '..');
let result;
for (const command of ['python', 'python3']) {
  result = cp.spawnSync(command, [path.join(__dirname, 'quest-gates-cases.py')], { cwd: ROOT, encoding: 'utf8', timeout: 60000 });
  if (!result.error || result.error.code !== 'ENOENT') { break; }
}
if (result.stdout) { process.stdout.write(result.stdout); }
if (result.stderr) { process.stderr.write(result.stderr); }
assert(!result.error, String(result.error));
assert.equal(result.status, 0, 'the quest gate cases must pass');
assert.match(result.stderr, /Ran [1-9][0-9]* tests?/);
console.log('PASS every way only a quest opens is open, in a copy too, and a changed one stops the build');

const policy = JSON.parse(fs.readFileSync(path.join(ROOT, 'game', 'data', 'last-plugin-policy.json'), 'utf8'));
assert.deepEqual(policy.questGates, { enabled: true });
console.log('PASS the policy has it on');

const manifest = { questGates: { disabled: ['a5e6a:Skyrim.esm'], enabled: ['c6bad:Skyrim.esm'] } };
for (const refs of [doorReferenceOverrides(manifest), declaredReferenceEdits(manifest)]) {
  assert.deepEqual([...refs].sort(), ['a5e6a:Skyrim.esm', 'c6bad:Skyrim.esm']);
}
console.log('PASS the harnesses that count the last plugin\'s placed records count them');
counted.end();
