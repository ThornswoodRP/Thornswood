'use strict';
const counted = require('./count-lines');
/*
  Playable Rieklings' two race controller quests name RieklingRaceController,
  a script the mod does not ship, and the server said it was not found
  (#8189). The last plugin carries both quests with only that script gone.
  Synthetic plugins through the real builder's own functions; no game files.
*/
const assert = require('node:assert/strict');
const cp = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
let result;
for (const command of ['python', 'python3']) {
  result = cp.spawnSync(command, [path.join(__dirname, 'quest-scripts-off-cases.py')], { cwd: ROOT, encoding: 'utf8', timeout: 60000 });
  if (!result.error || result.error.code !== 'ENOENT') { break; }
}
if (result.stdout) { process.stdout.write(result.stdout); }
if (result.stderr) { process.stderr.write(result.stderr); }
assert(!result.error, String(result.error));
assert.equal(result.status, 0, 'the quest script cases must pass');
assert.match(result.stderr, /Ran [1-9][0-9]* tests?/);
console.log('PASS only the named script goes, and a changed quest stops the build');

// The build and its read back are the ones the cases above ran.
const tool = fs.readFileSync(path.join(ROOT, 'scripts', 'mods', 'Build-LastPlugin.py'), 'utf8');
assert.match(tool, /scripts_off = scripts_off_entries\(policy, plugins, win,/);
assert.match(tool, /pairs = without_script\(copy_record\(src, e, rn, strings, what\), row\['script'\], what\)/);
assert.match(tool, /fails\.extend\(scripts_off_verify\(policy, source_win, win, last,/);
console.log('PASS the builder copies those quests and reads them back');

// A script taken off is one the record says the mod does not ship.
const read = (...at) => JSON.parse(fs.readFileSync(path.join(ROOT, ...at), 'utf8'));
const missing = read('records', 'papyrus-missing.json').missing;
for (const row of read('game', 'data', 'last-plugin-policy.json').questScriptsOff.quests) {
  const names = (missing[row.quest.slice(row.quest.indexOf(':') + 1)] || []).map((n) => n.toLowerCase());
  assert(names.includes(row.script.toLowerCase()), row.quest + ' ' + row.script + ' is not a missing script');
}
console.log('PASS each script taken off is one records/papyrus-missing.json lists');
counted.end();
