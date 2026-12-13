// test-6537-landed-privacy.js
//
//     node tests/test-6537-landed-privacy.js
//
// #6537. The privacy page's day is the UTC day its wording reached main
// (#5021): the date of the commit that landed, not of its tree. A pull
// request's checks run on GitHub's test merge, a squash gives main the same
// tree in a new commit, and build.yml's job "tested" lets main skip every
// check on a tree that passed. So this holds:
//
//   1. On a made-up repository, a test merge before midnight UTC and the
//      squash after it have the same tree, and scripts/dev/Check-PrivacyDay.js
//      passes the candidate's page and rows on the test merge and fails them
//      on the landed commit, as a function and as the program main runs.
//      A later commit that fixes only the date passes. A shallow clone stops.
//   2. build.yml runs that program on every main build in a job that waits
//      for nothing and that "tested" cannot skip, with the page's history
//      checked out; build-pr.yml has no such job.
//
// Writes only its own scratch repository under the system's temp folder,
// which it removes.
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync, spawnSync } = require('node:child_process');

const REPO = path.join(__dirname, '..');
const CHECK = path.join(REPO, 'scripts', 'dev', 'Check-PrivacyDay.js');
const { PRIVACY, VERSIONS, sha, check } = require(CHECK);

let pass = 0, fail = 0;
function yes(what, ok) {
  if (ok) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}
function read(f) { try { return fs.readFileSync(f, 'utf8').split('\r\n').join('\n'); } catch (e) { return ''; } }
function code(t) { return t.replace(/^\s*#.*$/gm, ''); }
function job(text, name) {
  const m = new RegExp('\\n  ' + name + ':\\n([\\s\\S]*?)(?=\\n  [\\w-]+:\\n|\\n  # |$)').exec(text);
  return m ? m[1] : '';
}
function program(dir, revision) {
  const r = spawnSync(process.execPath, [CHECK, '--repo', dir, '--revision', revision], { encoding: 'utf8' });
  return { code: r.status, out: (r.stdout || '') + (r.stderr || '') };
}

// ---- 1. a test merge before midnight and the squash after it ---------------
const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'ts-6537-'));
const shallow = fs.mkdtempSync(path.join(os.tmpdir(), 'ts-6537-shallow-'));
try {
  const at = (day, ...args) => execFileSync('git', ['-c', 'commit.gpgsign=false', '-c', 'core.autocrlf=false', ...args], {
    cwd: scratch, encoding: 'utf8', env: { ...process.env,
      GIT_AUTHOR_NAME: 'Fixture', GIT_AUTHOR_EMAIL: 'fixture@example.invalid',
      GIT_COMMITTER_NAME: 'Fixture', GIT_COMMITTER_EMAIL: 'fixture@example.invalid',
      GIT_AUTHOR_DATE: day, GIT_COMMITTER_DATE: day }
  });
  const before = '2026-11-16T23:59:30Z';
  const after = '2026-11-17T00:00:30Z';
  const run = (...args) => at(before, ...args);
  const put = (rel, text) => {
    const f = path.join(scratch, rel);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, text);
  };
  const rows = (text, day) => [text, text.replace(/\n/g, '\r\n')].map(x => ({ sha256: sha(x), changed: day }));
  const versions = list => JSON.stringify({ pages: { privacy: list } }, null, 2) + '\n';

  const old = '# Privacy\n\nLast changed: 15 November 2026.\n\nOld wording.\n';
  const proposed = '# Privacy\n\nLast changed: 16 November 2026.\n\nNew wording.\n';
  run('init', '-q', '-b', 'main');
  put(PRIVACY, old);
  put(VERSIONS, versions(rows(old, '2026-11-15')));
  run('add', '-A');
  at('2026-11-15T12:00:00Z', 'commit', '-qm', 'Old wording');
  // The pull request: new wording, and the rows its author wrote for the
  // day its checks ran.
  run('checkout', '-qb', 'proposed');
  put(PRIVACY, proposed);
  put(VERSIONS, versions(rows(old, '2026-11-15').concat(rows(proposed, '2026-11-16'))));
  run('add', '-A');
  run('commit', '-qm', 'New wording');
  // GitHub's test merge, where the pull request's and the queue's checks run.
  run('checkout', '-qb', 'candidate', 'main');
  run('merge', '-q', '--no-ff', '-m', 'Test merge', 'proposed');
  // The squash that lands, after midnight UTC.
  run('checkout', '-q', 'main');
  run('merge', '-q', '--squash', 'proposed');
  at(after, 'commit', '-qm', 'Landed squash');

  yes('the test merge and the landed squash have the same tree',
    run('rev-parse', 'candidate^{tree}') === run('rev-parse', 'main^{tree}'));
  const candidate = check(scratch, 'candidate');
  const landed = check(scratch, 'main');
  yes('the test merge reads the wording day as 16 Nov and the landed commit as 17 Nov',
    candidate.day === '2026-11-16' && landed.day === '2026-11-17');
  yes('the candidate\'s line and rows pass on the test merge', candidate.errors.length === 0);
  yes('and fail on the landed commit: the line and both served hashes',
    landed.errors.length === 3 && /Last changed: 17 November 2026\./.test(landed.errors[0]));
  const onCandidate = program(scratch, 'candidate');
  const onMain = program(scratch, 'main');
  yes('the program main runs passes the test merge', onCandidate.code === 0);
  yes('and fails the landed commit, naming its day', onMain.code === 1 && /reached main on 2026-11-17/.test(onMain.out));

  // The fix: a later commit that changes only the date and the rows.
  const fixed = proposed.replace('16 November', '17 November');
  put(PRIVACY, fixed);
  put(VERSIONS, versions(rows(old, '2026-11-15').concat(rows(fixed, '2026-11-17'))));
  run('add', '-A');
  at('2026-11-18T12:00:00Z', 'commit', '-qm', 'Date correction only');
  const corrected = program(scratch, 'main');
  yes('a later commit that fixes only the date keeps 17 Nov as the wording day, and passes',
    check(scratch, 'main').day === '2026-11-17' && corrected.code === 0);

  // A one-commit clone cannot read the day, and says so.
  execFileSync('git', ['clone', '-q', '--depth', '1', 'file://' + scratch, shallow], { encoding: 'utf8' });
  const cut = program(shallow, 'HEAD');
  yes('a shallow clone stops and says it needs the whole history', cut.code === 1 && /shallow clone/.test(cut.out));
} finally {
  fs.rmSync(scratch, { recursive: true, force: true });
  fs.rmSync(shallow, { recursive: true, force: true });
}

// ---- 2. main's build runs it on the landed commit --------------------------
const build = read(path.join(REPO, '.github', 'workflows', 'build.yml'));
const pr = read(path.join(REPO, '.github', 'workflows', 'build-pr.yml'));
const landedJob = code(job(build, 'landed'));
yes('build.yml has the job "Privacy date on the landed commit"', /^    name: Privacy date on the landed commit\n/.test(landedJob));
yes('  it waits for no job, so nothing it needs can be skipped', landedJob !== '' && !/\n    needs:/.test(landedJob));
yes('  and has no condition, so "tested" cannot skip it', landedJob !== '' && !/\n    if:/.test(landedJob));
yes('  it checks out the whole history without old file contents',
  /\n          fetch-depth: 0\n/.test(landedJob) && /\n          filter: blob:none\n/.test(landedJob) && /persist-credentials: false/.test(landedJob));
yes('  and runs scripts/dev/Check-PrivacyDay.js on that checkout', /\n        run: node scripts\/dev\/Check-PrivacyDay\.js\n/.test(landedJob));
yes('build.yml runs on a push to main', /\non:\n  push:\n    branches: \[main\]\n/.test(build));
yes('build-pr.yml has no such job: a pull request\'s commit is not the one that lands',
  !!pr && !/^  landed:/m.test(code(pr)) && code(pr).indexOf('Check-PrivacyDay') < 0);

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
