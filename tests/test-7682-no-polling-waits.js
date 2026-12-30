'use strict';
/*
  test-7682-no-polling-waits.js

      node tests/test-7682-no-polling-waits.js

  Issue #7682, Patrick's A on dec_rNHtz1ReDDuIDqJBFhmWmQ (21 Dec 2026):
  cloud threads wait on events instead of polling GitHub. Every request a
  cloud thread sends to api.github.com goes out with Patrick's token, so
  each poll comes out of his 5,000 calls an hour. gh's own watch commands
  poll with no condition: `gh run watch` every 3 seconds, reading the run
  and its jobs each time (about 40 calls a minute, the rate measured on
  30 Nov), and `gh pr checks --watch` every 10 seconds (about 360 an hour).
  The guide told whoever opened a pull request to run the second.

  This fails while any doc, guide or script tells somebody to wait with
  either. The wait the guide gives is gh event listen on the pull request's
  check suite event, with the checks read after the listener attached (that
  order is held by tests/test-7682-event-wait-order.ps1).

  Workflows under .github/workflows are left out: a job there reads with
  its own run's token, not Patrick's.
*/
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
let pass = 0;
let fail = 0;
function yes(what, ok) {
  if (ok) { pass++; console.log('PASS  ' + what); } else { fail++; console.log('FAIL  ' + what); }
}

// A polling wait, as it would be written on a line someone runs.
const POLL = /\bgh\s+run\s+watch\b|\bgh\s+pr\s+checks\b[^\n]*--watch\b/;

// The files git tracks: a walk went into temp, where other harnesses make and
// remove scratch (#11163).
const SKIP = /(^|\/)(workflows|engine|dist|bin|obj)\//;
const READ = /\.(md|ps1|psm1|js|py|txt|cmd|bat|sh)$/i;
const tracked = execFileSync('git', ['-C', ROOT, 'ls-files', '-z'], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
  .split('\0').filter((f) => READ.test(f) && !SKIP.test(f));
function polls(text) {
  return text.split(/\r?\n/).map((l, i) => ({ l, n: i + 1 })).filter((x) => POLL.test(x.l));
}

// 1. The reader finds both forms, and leaves an event wait and a single read alone.
yes('the reader finds gh run watch', polls('gh run watch 123 --exit-status').length === 1);
yes('  and gh pr checks --watch', polls('gh pr checks 9 --watch --interval 30').length === 1);
yes('  and leaves a single gh pr checks and gh event listen alone',
  polls('gh pr checks 9\ngh event listen --resource https://github.com/o/r/pull/9 --event com.github.pull_request.check_suite.status.changed.v1').length === 0);

// 2. Nothing in the tree tells anybody to poll.
const found = [];
for (const f of tracked) {
  if (f === 'tests/test-7682-no-polling-waits.js') continue;
  for (const x of polls(fs.readFileSync(path.join(ROOT, f), 'utf8'))) found.push(f + ':' + x.n + ': ' + x.l.trim());
}
yes('no doc, guide or script tells anybody to wait with gh run watch or gh pr checks --watch (' + found.length + ')' +
  (found.length ? ': ' + found.slice(0, 5).join(' | ') : ''), found.length === 0);

// 3. The guide's wait for a pull request is the check suite event. The order
//    (read after the listener attached) is held by running the block itself,
//    in tests/test-7682-event-wait-order.ps1.
const guide = fs.readFileSync(path.join(ROOT, 'docs', 'guide', 'make-a-change.md'), 'utf8');
yes('make-a-change.md waits on the check suite event',
  /gh event listen --resource \S+ --event com\.github\.pull_request\.check_suite\.status\.changed\.v1/.test(guide));

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
