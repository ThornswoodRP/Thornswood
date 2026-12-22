'use strict';
/*
  test-9531-movie-actions.js

      node tests/test-9531-movie-actions.js

  Issue #9531. Skin tone and hair colour were missing from character creation,
  and the menu that shows them is RaceMenu's own movie as the launcher edits
  it. scripts/dev/List-MovieActions.py lists what the functions of such a
  movie do, and Read-NexusFile.ps1 -Movie runs it over a file of a Nexus
  archive, so the edit can be read against the author's movie without One.

  This runs tests/movie-actions-cases.py, which puts a small movie together
  byte by byte and holds what the lister says of it. Needs a Python 3; never
  connects to anything.
*/
const path = require('path');
const { spawnSync } = require('child_process');
const CASES = path.join(__dirname, 'movie-actions-cases.py');

let pass = 0, fail = 0;
function yes(w, c) { if (c) { pass++; console.log('PASS  ' + w); } else { fail++; console.log('FAIL  ' + w); } }

function python(args) {
  for (const exe of ['python3', 'python', 'py']) {
    const p = spawnSync(exe, args, { encoding: 'utf8', maxBuffer: 1 << 24 });
    if (!p.error) { return p; }
  }
  return null;
}

const run = python([CASES]);
if (run) { process.stdout.write(String(run.stdout || '').split('\n').map((l) => (l ? '      ' + l : l)).join('\n')); }
yes('the movie reader cases pass (python tests/movie-actions-cases.py)', !!run && run.status === 0);
if (!run) { console.log('      no python here'); }
else if (run.status !== 0 && run.stderr) { console.log(run.stderr); }

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
