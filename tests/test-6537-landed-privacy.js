// test-6537-landed-privacy.js
//
//     node tests/test-6537-landed-privacy.js
//
// #6537, #8195. The privacy page's day is the UTC day its wording reached
// main (#5021): the date of the commit that landed, not of its tree. A pull
// request's checks run on GitHub's test merge, and a squash gives main the
// same tree in a new commit, often on a later UTC day, so nobody can write
// that day in the tree. The page in the tree says PENDING, and the day is
// put in when the site is packed from the history that landed. So this
// holds:
//
//   1. On a made-up repository, a pull request whose page says PENDING and
//      which adds no rows is tested before midnight UTC and squashed after
//      it, with no commit for its day. scripts/dev/Check-PrivacyDay.js
//      stamps the test merge with 16 Nov and the landed commit with 17 Nov,
//      as a function and as the program main runs, keeps the rows written
//      by hand before PENDING, and still reads the 17 Nov hashes back to
//      17 Nov after a later wording lands. A day written in the tree, or a
//      tree row that gives a stamped hash another day, stops it. A shallow
//      clone stops. App-Part.ps1 puts the stamped page and rows in the
//      site's zip.
//   2. build.yml runs that program on every main build in a job that waits
//      for nothing and that "tested" cannot skip, with the page's history
//      checked out; build-pr.yml has no such job. Deploy-Docs.ps1 sends the
//      stamped page and rows on a box the agent does not hold the site on.
//
// Writes only its own scratch repository and zip under the system's temp
// folder, which it removes.
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync, spawnSync } = require('node:child_process');

const REPO = path.join(__dirname, '..');
const CHECK = path.join(REPO, 'scripts', 'dev', 'Check-PrivacyDay.js');
const APP_PART = path.join(REPO, 'scripts', 'release', 'App-Part.ps1');
const { PRIVACY, VERSIONS, PENDING, sha, check } = require(CHECK);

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
function program(dir, revision, out) {
  const args = [CHECK, '--repo', dir, '--revision', revision].concat(out ? ['--out', out] : []);
  const r = spawnSync(process.execPath, args, { encoding: 'utf8' });
  return { code: r.status, out: (r.stdout || '') + (r.stderr || '') };
}

// ---- 1. a test merge before midnight and the squash after it ---------------
const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'ts-6537-'));
const shallow = fs.mkdtempSync(path.join(os.tmpdir(), 'ts-6537-shallow-'));
const outs = fs.mkdtempSync(path.join(os.tmpdir(), 'ts-6537-out-'));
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
  const rows = (text, day) => [{ sha256: sha(text), changed: day }];
  const versions = list => JSON.stringify({ pages: { privacy: list } }, null, 2) + '\n';
  const has = (list, text, day) => list.some(row => row.sha256 === sha(text) && row.changed === day);

  // Before #8195: a page with its day written by hand, and its rows.
  const old = '# Privacy\n\nLast changed: 15 November 2026.\n\nOld wording.\n';
  const page = words => '# Privacy\n\n' + PENDING + '\n\n' + words + '\n';
  const served = (words, day) => '# Privacy\n\nLast changed: ' + day + '.\n\n' + words + '\n';
  run('init', '-q', '-b', 'main');
  put(PRIVACY, old);
  put(VERSIONS, versions(rows(old, '2026-11-15')));
  put('site/server.js', '// fixture\n');
  put('site/lib/one.js', '// fixture\n');
  const seats = JSON.stringify({ people: 24, staffSeats: 4, dev: { people: 3 } });
  put('records/most-online.json', seats);
  run('add', '-A');
  at('2026-11-15T12:00:00Z', 'commit', '-qm', 'Old wording');
  // The pull request: new wording, the page saying PENDING, and no rows.
  run('checkout', '-qb', 'proposed');
  put(PRIVACY, page('New wording.'));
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
  yes('both pass, with no commit for the day', candidate.errors.length === 0 && landed.errors.length === 0);
  yes('the landed commit goes out saying 17 November, its rows listing that page with 17 Nov',
    landed.stamped.privacy === served('New wording.', '17 November 2026') &&
    has(landed.stamped.rows, served('New wording.', '17 November 2026'), '2026-11-17'));
  yes('and the rows written by hand before PENDING are kept', has(landed.stamped.rows, old, '2026-11-15'));
  const onCandidate = program(scratch, 'candidate');
  const outMain = path.join(outs, 'main');
  const onMain = program(scratch, 'main', outMain);
  yes('the program main runs passes the test merge', onCandidate.code === 0);
  yes('and the landed commit, naming its day', onMain.code === 0 && /goes out saying 17 November 2026/.test(onMain.out));
  yes('  and writes the stamped page and rows with --out',
    read(path.join(outMain, 'privacy.md')) === landed.stamped.privacy &&
    read(path.join(outMain, 'page-versions.json')) === landed.stamped.versions);

  // The site's zip, as merge-release.yml makes it on the landed commit.
  const zip = path.join(outs, 'site.zip');
  const pack = spawnSync('pwsh', ['-NoProfile', '-NonInteractive', '-File', APP_PART, '-Part', 'site', '-Out', zip, '-RepoDir', scratch], { encoding: 'utf8' });
  const inZip = name => {
    const r = spawnSync('pwsh', ['-NoProfile', '-NonInteractive', '-Command',
      'Add-Type -AssemblyName System.IO.Compression.FileSystem; $z=[IO.Compression.ZipFile]::OpenRead($env:TS_ZIP); ' +
      'try { if ($z.Entries.FullName -like "public/*most-online.json") { throw "public seat record" } ' +
      '$r=[IO.StreamReader]::new($z.GetEntry($env:TS_ENTRY).Open()); [Console]::Out.Write($r.ReadToEnd()); $r.Dispose() } finally { $z.Dispose() }'],
      { windowsHide: true, encoding: 'utf8', env: { ...process.env, TS_ZIP: zip, TS_ENTRY: name } });
    return r.stdout || '';
  };
  yes('App-Part.ps1 -Part site puts the stamped page and rows in the zip, not the tree\'s',
    pack.status === 0 && inZip('data/site/privacy.md') === landed.stamped.privacy &&
    inZip('public/page-versions.json') === landed.stamped.versions);
  yes('the site zip keeps the checkout seat record outside public/', inZip('data/site/most-online.json') === seats);

  // A later wording lands on 20 Nov: the 17 Nov page still reads back to 17 Nov.
  put(PRIVACY, page('Newer wording.'));
  run('add', '-A');
  at('2026-11-20T12:00:00Z', 'commit', '-qm', 'Newer wording');
  const later = check(scratch, 'main');
  yes('a later wording goes out with its own day, and the page before it keeps 17 Nov',
    later.errors.length === 0 && later.day === '2026-11-20' &&
    has(later.stamped.rows, served('Newer wording.', '20 November 2026'), '2026-11-20') &&
    has(later.stamped.rows, served('New wording.', '17 November 2026'), '2026-11-17') &&
    has(later.stamped.rows, old, '2026-11-15'));

  // A day written in the tree is refused, however right it looks.
  run('checkout', '-qb', 'written', 'main');
  put(PRIVACY, served('Newer wording, again.', '21 November 2026'));
  run('add', '-A');
  at('2026-11-21T12:00:00Z', 'commit', '-qm', 'A day by hand');
  const byHand = program(scratch, 'written');
  yes('a page that writes its own day is refused', byHand.code === 1 && /must say Last changed: on the day this wording reaches main\./.test(byHand.out));

  // A tree row giving a stamped hash another day stops the stamp.
  run('checkout', '-qb', 'clash', 'main');
  put(VERSIONS, versions(rows(old, '2026-11-15').concat(rows(served('New wording.', '17 November 2026'), '2026-11-18'))));
  run('add', '-A');
  at('2026-11-21T12:00:00Z', 'commit', '-qm', 'A row with another day');
  const clash = program(scratch, 'clash');
  yes('a tree row that lists a stamped hash under another day stops it', clash.code === 1 && /STOP: .*listed under 2026-11-18 and landed again on 2026-11-17/.test(clash.out));

  // A one-commit clone cannot read the day, and says so.
  execFileSync('git', ['clone', '-q', '--depth', '1', '--branch', 'main', 'file://' + scratch, shallow], { encoding: 'utf8' });
  const cut = program(shallow, 'HEAD');
  yes('a shallow clone stops and says it needs the whole history', cut.code === 1 && /shallow clone/.test(cut.out));
} finally {
  fs.rmSync(scratch, { recursive: true, force: true });
  fs.rmSync(shallow, { recursive: true, force: true });
  fs.rmSync(outs, { recursive: true, force: true });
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

const docs = code(read(path.join(REPO, 'scripts', 'deploy', 'Deploy-Docs.ps1')));
yes('Deploy-Docs.ps1 stamps the commit it sends when the agent does not hold the site and the app has a privacy page',
  /if \(-not \$agentSite -and \(Test-Path -LiteralPath \(Join-Path \$App 'data\/site\/privacy\.md'\) -PathType Leaf\)\) \{\n\s+\$stampDir = [^\n]*\n\s+\$said = & node \(Join-Path \$Here '..\/dev\/Check-PrivacyDay\.js'\) --repo [^\n]* --revision \$artifact\.Commit --out \$stampDir/.test(docs) &&
  docs.indexOf('$stampDir') < docs.indexOf('Send-ThornswoodArtifact -Artifact'));
yes('  and sends the stamped page and rows in place of the artifact\'s',
  /\$file = Get-SentFile \('public\/' \+ \$_\.Name\) \$_\.FullName/.test(docs) &&
  /Push \(Get-SentFile \('data\/site\/' \+ \$_\.Name\) \$_\.FullName\)/.test(docs));

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
