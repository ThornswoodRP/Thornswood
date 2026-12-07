// test-6380-dependency-snapshot.js
//
//     node tests/test-6380-dependency-snapshot.js
//
// #6380: GitHub's automatic dependency submission ran on every push to every
// branch and failed 40 times by 6 Dec 2026, all on branches that were not
// main, while Dependabot reads only main's graph. Patrick's answer A: our own
// workflow sends the .NET snapshot from main only. This holds
// .github/workflows/dependency-snapshot.yml to that:
//   1. it starts on a push to main and by hand, and on nothing else;
//   2. its job runs only on main, in the public repository, on GitHub's own
//      Linux runner;
//   3. write access is the job's alone, the file's default stays read;
//   4. it restores every project and stops on one that fails;
//   5. it sends NuGet through the pinned Component Detection action, and
//      fails rather than send an empty snapshot;
//   6. the same reader is red on planted copies that run on a pull request,
//      on any branch, or with write access for the whole file.
// Reads only.
'use strict';
const fs = require('fs');
const path = require('path');
const REPO = path.join(__dirname, '..');
const FILE = path.join(REPO, '.github', 'workflows', 'dependency-snapshot.yml');
let pass = 0, fail = 0;
function yes(what, ok) { if (ok) { pass++; console.log('PASS  ' + what); } else { fail++; console.log('FAIL  ' + what); } }
function read(f) { try { return fs.readFileSync(f, 'utf8').split('\r\n').join('\n'); } catch (e) { return ''; } }
function code(t) { return t.replace(/^\s*#.*$/gm, ''); }
function triggers(t) {
  const m = /\non:\n((?:  .*\n)+)/.exec(t);
  return m ? m[1].split('\n').filter(l => /^  [a-z_]+:/.test(l)).map(l => l.trim().replace(':', '')) : [];
}

// The checks, as one list, so the planted copies below go through the same reader.
function problems(t) {
  const c = code(t);
  const out = [];
  if (JSON.stringify(triggers(c)) !== '["push","workflow_dispatch"]') out.push('starts on something other than a push and by hand');
  if (!/\n  push:\n    branches: \[main\]\n/.test(c)) out.push('a push to a branch other than main starts it');
  if (!/\npermissions:\n  contents: read\n/.test(c)) out.push('the file default is not read only');
  if (!/\n    if: github\.ref == 'refs\/heads\/main' && github\.event\.repository\.private == false\n/.test(c)) out.push('the job is not held to main in the public repository');
  if (!/\n    runs-on: ubuntu-latest\n/.test(c) || /self-hosted/.test(c)) out.push('not on GitHub\'s own Linux runner');
  if (!/\n    permissions:\n      contents: write\n/.test(c)) out.push('the job lacks contents: write');
  if ((c.match(/contents: write/g) || []).length !== 1) out.push('write access is given more than once');
  if (!/set -euo pipefail/.test(c) || !/dotnet restore "\$p"/.test(c)) out.push('a project that fails to restore does not stop the run');
  if (!/git ls-files '\*\.csproj' '\*\.fsproj' '\*\.vbproj'/.test(c)) out.push('it does not restore every project');
  if (!/uses: advanced-security\/component-detection-dependency-submission-action@[0-9a-f]{40} # v\d/.test(c)) out.push('the submission action is not pinned');
  if (!/\n          token: \$\{\{ github\.token \}\}\n          detectorsCategories: NuGet\n/.test(c)) out.push('it does not send NuGet with the job\'s own token');
  if (!/\n          fail-on-empty: 'true'\n/.test(c)) out.push('an empty snapshot would be sent');
  if (/persist-credentials: false/.test(c) === false) out.push('checkout keeps the token in the clone');
  if (/\$\{\{\s*secrets\./.test(c)) out.push('it reads a secret');
  return out;
}

const wf = read(FILE);
yes('dependency-snapshot.yml is there', !!wf);
const found = problems(wf);
yes('it holds to every rule' + (found.length ? ': ' + found.join('; ') : ''), wf && found.length === 0);

const planted = [
  ['a pull_request trigger', wf.replace('  workflow_dispatch:\n', '  workflow_dispatch:\n  pull_request:\n')],
  ['every branch', wf.replace('    branches: [main]\n', '    branches: [\'**\']\n')],
  ['write for the whole file', wf.replace('\npermissions:\n  contents: read\n', '\npermissions:\n  contents: write\n')],
  ['no main guard on the job', wf.replace("    if: github.ref == 'refs/heads/main' && github.event.repository.private == false\n", '')],
  ['a restore failure let through', wf.replace('set -euo pipefail', 'set -uo pipefail')],
  ['the action on a tag', wf.replace(/component-detection-dependency-submission-action@[0-9a-f]{40}/, 'component-detection-dependency-submission-action@v0.2.1')],
  ['an empty snapshot sent', wf.replace("fail-on-empty: 'true'", "fail-on-empty: 'false'")],
];
for (const [what, t] of planted) {
  yes('a planted copy with ' + what + ' is red', t !== wf && problems(t).length > 0);
}

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
