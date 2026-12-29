'use strict';
/*
  test-4471-signing-runner-now.js

      node tests/test-4471-signing-runner-now.js

  #4471. docs/SIGNED-RELEASES.md's "Where things stand today" said the
  runner's exe is signed later on One, so a draft holds unsigned bytes, and
  that a draft from the VPS job is still unsigned; records/build-runners.json
  said the release jobs run on any VPS runner. Since #4825 the release job of
  merge-release.yml builds and signs on GitHub's runner before its Release is
  published, and promote-main.yml runs there too.

    A  the workflows: merge-release.yml's release job runs on a GitHub runner
       in the release environment with id-token: write and signs with
       Sign-OnRunner.ps1, and neither release workflow asks for a box runner;
    B  section 1 of the page says what A says and no longer calls a draft
       unsigned or signed later on One;
    C  no runner record says the release jobs run on any VPS runner (the
       note that said so went with records/build-runners.json, #7528).

  A goes first, so if signing moves again B and C fail with it. Read only.
*/
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');
const flat = (s) => s.replace(/\s+/g, ' ');

let pass = 0, fail = 0;
function yes(what, ok) {
  if (ok) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}

// A: the workflows.
const merge = read('.github/workflows/merge-release.yml');
const promote = read('.github/workflows/promote-main.yml');
const jobAt = merge.search(/^  release:\n/m);
const after = merge.slice(jobAt + 1);
const next = after.search(/^  [a-z0-9_-]+:\n/m);
const job = jobAt === -1 ? '' : merge.slice(jobAt, next === -1 ? undefined : jobAt + 1 + next);
yes('A  merge-release.yml has a release job', job.length > 0);
yes('A  it runs on a GitHub runner', /^    runs-on: (windows|ubuntu)-[\w.-]+$/m.test(job));
yes('A  in the release environment with id-token: write',
  /^    environment:\n      name: release\n      deployment: false$/m.test(job) && /^      id-token: write$/m.test(job));
// The steps that sign are the ones a hotfix is built by too (#9810).
const build = read('.github/actions/build-release/action.yml');
yes('A  and signs with Sign-OnRunner.ps1, in .github/actions/build-release',
  /^        uses: \.\/\.github\/actions\/build-release$/m.test(job) &&
  /scripts\/release\/Sign-OnRunner\.ps1/.test(build));
const box = /runs-on:.*(self-hosted|thornswood-vps|thornswood-build)/;
yes('A  neither merge-release.yml nor promote-main.yml asks for a box runner',
  !box.test(merge) && !box.test(build) && !box.test(promote));

// B: the page's section 1.
const page = read('docs/SIGNED-RELEASES.md');
const s1 = flat(page.slice(page.indexOf('## 1. Where things stand today'), page.indexOf('## 2. Artifact types')));
yes('B  section 1 is there', s1.length > 100);
yes('B  it says the release job builds and signs on GitHub\'s runner before its Release is published',
  /Closed since #4825/.test(s1) &&
  /builds and signs on GitHub's runner, in the `release` environment with `id-token: write` \(`Sign-OnRunner\.ps1`\), before its Release is published/.test(s1));
yes('B  and that no release job runs on the box', /No release job runs on the box/.test(s1));
yes('B  it no longer says a draft is still unsigned or signed later on One',
  !/is still unsigned/.test(s1) && !/is signed later on One/.test(s1) && !/Until the switch-over/.test(s1));

// C: the runner records.
const records = fs.readdirSync(path.join(ROOT, 'records')).filter((f) => /-runners\.json$/.test(f));
yes('C  the runner records are there to read (' + records.join(', ') + ')', records.length > 0);
yes('C  and none says the release jobs run on any VPS runner',
  records.every((f) => !/release jobs\) still run/.test(JSON.parse(read('records/' + f)).about || '')));

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
