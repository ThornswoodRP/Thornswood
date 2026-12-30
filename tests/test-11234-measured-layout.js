// #11234. A single matching artifact is extracted without its wrapper by
// download-artifact v8. Run the actual measurement reader over that layout.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const M = require('../scripts/ops/Main-Failures.js');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8').replace(/\r/g, '');
const wf = read(M.WORKFLOW);
const worker = wf.slice(wf.indexOf('\n  measure:'), wf.indexOf('\n  say:'));
const upload = worker.slice(worker.indexOf('uses: actions/upload-artifact@'));
const download = wf.slice(wf.indexOf('- name: Fetch what was measured'), wf.indexOf('- name: Say whose each failure is'));
const merge = /\n          merge-multiple: true\n/.test(download);
const nested = /-Out \(Join-Path \$env:RUNNER_TEMP 'main-measured' \$env:REPORT_NAME\)/.test(worker);
assert.ok(upload.includes('path: ${{ runner.temp }}/main-measured\n'));
assert.ok(download.includes('pattern: main-measured-*\n') && download.includes('path: ${{ runner.temp }}/measured\n'));
if (nested) {
  assert.ok(worker.includes('REPORT_NAME: main-measured-${{ matrix.on }}-${{ matrix.commit }}\n'));
  assert.ok(upload.includes('name: ${{ env.REPORT_NAME }}\n'));
}

// Lift only the file reads in the say command. No GitHub, Git or subprocess.
const script = read('scripts/ops/Main-Failures.js');
const reads = script.slice(script.indexOf('    const measured = {};'), script.indexOf('    const out = say(p, measured, has);'));
const measure = new Function('p', 'argv', 'fs', 'path', 'readReport', reads + '\nreturn measured;');
const harness = 'test-5196-bot-pass.js';
const first = 'a'.repeat(40), second = 'b'.repeat(40);
const win = { on: 'windows', commit: first }, linux = { on: 'linux', commit: first };
const later = { on: 'windows', commit: second };
const reportName = a => 'main-measured-' + a.on + '-' + a.commit;
function replay(asks, results) {
  const files = new Map();
  const workers = new Set(results.map(([a]) => reportName(a)));
  for (const [a, failures, file = 'first.xml'] of results) {
    const name = reportName(a);
    // upload-artifact v7 keeps paths relative to the uploaded folder even
    // if just one XML exists. The download may add its own outer folder.
    const wrapper = !merge && workers.size > 1 ? name : '';
    const entry = path.join('measured', wrapper, nested ? name : '', file);
    assert.ok(!files.has(entry), 'workers never overwrite another report');
    const test = file === 'first.xml' ? harness : 'test-next.js';
    files.set(entry, '<testsuite name="' + test + '" failures="' + failures + '" time="1"/>');
  }
  const disk = {
    existsSync: d => [...files.keys()].some(f => path.dirname(f) === d),
    readdirSync: d => [...files.keys()].filter(f => path.dirname(f) === d).map(f => path.basename(f)),
    readFileSync: f => files.get(f)
  };
  const measured = measure({ asks }, ['', '', 'measured'], disk, path, M.readReport);
  return asks.map(a => measured[a.on + ' ' + a.commit].map(row => row.passed));
}

assert.deepEqual(replay([win], [[win, 0]]), [[true]]);
assert.deepEqual(replay([linux], [[linux, 1]]), [[false]]);
assert.deepEqual(replay([win], [[win, 1], [win, 0, 'rest.xml']]), [[false, true]]);
assert.deepEqual(replay([win, linux, later], [[later, 0], [win, 1], [linux, 0]]), [[false], [true], [true]]);
assert.deepEqual(replay([win, linux], [[linux, 1]]), [[], [false]]);
assert.deepEqual(replay([win], [[later, 0]]), [[]]);
assert.deepEqual(replay([win], [[linux, 0]]), [[]]);
assert.deepEqual(replay([win], []), [[]]);
console.log('PASS  One, many and missing measurement reports stay with their own system and commit.');
