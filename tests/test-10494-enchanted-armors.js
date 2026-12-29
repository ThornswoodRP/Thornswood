'use strict';
/*
  test-10494-enchanted-armors.js

      node tests/test-10494-enchanted-armors.js

  #10494. The two enchanted Dawnguard armors in Falkreath's last chests are
  records of the content plugin, copies of the Dawnguard's own written by
  scripts/mods/content_records/dawnguard_enchanted.py.
  tests/test-10494-enchanted-armors.py checks that copier. The gate and the
  nightly start test-*.js and test-*.ps1 only (scripts/dev/Harness-Files.ps1),
  so this runs it with the machine's Python 3 and passes its lines on. No
  Python 3 is a failure, not a skip: the copier would go unchecked.
*/
const cp = require('child_process');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const HARNESS = 'tests/test-10494-enchanted-armors.py';
let pass = 0;
let fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); } else { fail++; console.log('FAIL  ' + what); }
}

let PY = null;
for (const name of ['python', 'python3', 'py']) {
  const r = cp.spawnSync(name, (name === 'py' ? ['-3'] : []).concat(['-c', 'import sys; print(sys.version_info[0])']), { encoding: 'utf8' });
  if (!r.error && r.status === 0 && r.stdout.trim() === '3') { PY = name; break; }
}
yes('a Python 3 to run the harness (' + (PY || 'none found') + ')', PY !== null);
if (PY) {
  const r = cp.spawnSync(PY, (PY === 'py' ? ['-3'] : []).concat([path.join(ROOT, HARNESS)]),
    { cwd: ROOT, encoding: 'utf8', timeout: 300000, maxBuffer: 16 * 1024 * 1024 });
  const said = ((r.stdout || '') + (r.stderr || '')).trim();
  const lines = said.split(/\r?\n/);
  for (const line of lines) {
    if (/^(PASS|FAIL|SKIP)  /.test(line)) { console.log('      ' + line); }
  }
  const last = lines.pop() || '';
  yes(HARNESS + ' passes (exit ' + r.status + ', ' + last + ')', r.status === 0 && / 0 failed$/.test(last));
  if (r.status !== 0) { console.log(said.split(/\r?\n/).filter((l) => !/^PASS  /.test(l)).map((l) => '      ' + l).join('\n')); }
}
console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
