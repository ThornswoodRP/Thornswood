'use strict';
/*
  No door leads into Creation Club content we do not use (#10478). The game's
  own files place 21 doors in the world to empty rooms a paid file would fill
  and to the developers' test cell. The last plugin switches them off and the
  door table leaves their rooms out, so nobody walks into one or claims it.

    1  the cases pass: synthetic plugins through the real builder's functions
    2  the policy has it on
    3  the harnesses that count the last plugin's placed records count them
    4  no Creation Club room, and not the test cell, is a building in the table laid

    node tests/test-10478-unused-doors.js
*/
const assert = require('node:assert/strict');
const cp = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { doorReferenceOverrides, declaredReferenceEdits } = require('./last-plugin-made.js');
let passed = 0;
function pass(line) { passed++; console.log(line); }

const ROOT = path.join(__dirname, '..');
let result;
for (const command of ['python', 'python3']) {
  result = cp.spawnSync(command, [path.join(__dirname, 'unused-doors-cases.py')], { cwd: ROOT, encoding: 'utf8', timeout: 60000 });
  if (!result.error || result.error.code !== 'ENOENT') { break; }
}
if (result.stdout) { process.stdout.write(result.stdout); }
if (result.stderr) { process.stderr.write(result.stderr); }
assert(!result.error, String(result.error));
assert.equal(result.status, 0, 'the unused door cases must pass');
assert.match(result.stderr, /Ran [1-9][0-9]* tests?/);
pass('PASS 1 the ways in are found, switched off and left out of the table, and a house is not');

const policy = JSON.parse(fs.readFileSync(path.join(ROOT, 'game', 'data', 'last-plugin-policy.json'), 'utf8'));
assert.deepEqual(policy.unusedDoors, { enabled: true });
pass('PASS 2 the policy has it on');

const manifest = { unusedDoors: { disabled: ['3154:Update.esm'], rooms: ['30e2:Update.esm'] } };
for (const refs of [doorReferenceOverrides(manifest), declaredReferenceEdits(manifest)]) {
  assert.deepEqual([...refs], ['3154:Update.esm']);
}
pass('PASS 3 the harnesses that count the last plugin\'s placed records count the doors, not the rooms');

// Built content is laid beside the source, and a clone without it has none.
const laid = path.join(ROOT, 'game', 'gamemode-tables', 'BUILDING_NAME.json');
if (fs.existsSync(laid)) {
  const names = JSON.parse(fs.readFileSync(laid, 'utf8'));
  const left = Object.keys(names).filter((id) => names[id] === 'Creation Club Cell' || id === 'b1783:Skyrim.esm');
  assert.deepEqual(left, [], 'rooms of unused content are still buildings');
  pass('PASS 4 none of them is a building anybody can claim');
} else {
  console.log('SKIP 4 no door table is laid here');
}
// A failed check throws before this line, so the count names only passes (#10531).
console.log(passed + ' passed, 0 failed');
