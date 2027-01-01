'use strict';
/*
  Kolbjorn Barrow, dug out (#9740, #9928): the last plugin switches
  the markers of the barrow's stopped dig quest, and the gates that quest
  opens for good, as the finished quest leaves them; the cast and the
  catalogue are told the same, so its dead are kept. It keeps
  everything else of each marker, and stops when a marker or the quest is not
  what was read. Synthetic plugins through the real builder's own functions;
  no game files.
*/
const assert = require('node:assert/strict');
const cp = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { doorReferenceOverrides, declaredReferenceEdits } = require('./last-plugin-made.js');

const ROOT = path.join(__dirname, '..');
let result;
for (const command of ['python', 'python3']) {
  result = cp.spawnSync(command, [path.join(__dirname, 'kolbjorn-dig-cases.py')], { cwd: ROOT, encoding: 'utf8', timeout: 60000 });
  if (!result.error || result.error.code !== 'ENOENT') { break; }
}
if (result.stdout) { process.stdout.write(result.stdout); }
if (result.stderr) { process.stderr.write(result.stderr); }
assert(!result.error, String(result.error));
assert.equal(result.status, 0, 'the Kolbjorn Barrow cases must pass');
assert.match(result.stderr, /Ran [1-9][0-9]* tests?/);
console.log('PASS the dig quest\'s markers start as the quest leaves them, and a changed one stops the build');

const policy = JSON.parse(fs.readFileSync(path.join(ROOT, 'game', 'data', 'last-plugin-policy.json'), 'utf8'));
assert.deepEqual(policy.kolbjornDig, { enabled: true });
console.log('PASS the policy has it on');

const manifest = { kolbjornDig: { enabled: ['179ad:Dragonborn.esm'], disabled: ['181c7:Dragonborn.esm'],
  untied: ['20d4b:Dragonborn.esm'], stair: ['17ffe:Dragonborn.esm'] } };
for (const refs of [doorReferenceOverrides(manifest), declaredReferenceEdits(manifest)]) {
  assert.deepEqual([...refs].sort(), ['179ad:Dragonborn.esm', '17ffe:Dragonborn.esm', '181c7:Dragonborn.esm',
    '20d4b:Dragonborn.esm']);
}
console.log('PASS the harnesses that count the last plugin\'s placed records count them');
console.log('3 passed, 0 failed');
