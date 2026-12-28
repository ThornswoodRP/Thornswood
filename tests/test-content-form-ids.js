'use strict';
// #9792, #8455. Two pull requests that each add a record to Thornswood-Content.esp do not
// meet: the plugin's description is made from its record types, a new
// record's form id is worked out from its editor id, and a topic's records are
// a file of their own (scripts/mods/content_records). This holds that no form
// id is taken twice or picked by hand, that an id never changes, that the
// game names no id the plugin does not have, and that the description fits its
// 512 bytes with every word in it. It reads committed sources only, so it runs
// on the pull requests that change them and on the merge queue's merge of two.
const { spawnSync } = require('child_process');
const path = require('path');
let ran = false, passed = 0, failed = 0;
for (const python of ['python3', 'python', 'py']) {
  const p = spawnSync(python, ['-W', 'ignore', path.join(__dirname, 'content-form-ids-cases.py'), '-v'], { encoding: 'utf8' });
  if (p.error || p.status === 9009) { continue; }
  ran = true;
  // unittest says each case on stderr: "test_x (...) ... ok".
  for (const line of p.stderr.split('\n')) {
    const m = /^(test_\w+) .*\.\.\. (ok|FAIL|ERROR)\s*$/.exec(line);
    if (m) { console.log((m[2] === 'ok' ? 'PASS  ' : 'FAIL  ') + m[1].slice(5).replace(/_/g, ' ')); if (m[2] === 'ok') { passed++; } else { failed++; } }
  }
  if (p.status !== 0) { console.log(p.stdout + p.stderr); process.exitCode = 1; }
  console.log(passed + ' passed, ' + failed + ' failed');
  break;
}
if (!ran) { console.log('FAIL  no Python to run the cases with'); process.exitCode = 1; }
