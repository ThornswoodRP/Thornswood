// A pull request the merge queue lets go for a check main was failing too goes
// back in the queue once main passes that check, and one let go for its own
// failure stays out (#10376). scripts/ops/Main-Failures.js is the rule,
// scripts/dev/Measure-Main.ps1 runs the harnesses on main and
// .github/workflows/main-failures.yml wires the two; Auto-Merge.js puts the
// pull request back (its half is in test-auto-merge.js). Offline: stand-ins
// for GitHub, git and the harness runner. Nothing reaches GitHub.
//
// What is held here:
//   1. 26 Dec 2026: four let go for test-temp-folder.ps1, which main failed:
//      each is measured on main as the queue built it, waits while main still
//      fails, is asked of each new main once, and passes when main does;
//   2. its own failure: one harness that passes on main without it is enough,
//      as is a harness main does not have, or a build that failed elsewhere;
//      it is measured once and never again for that drop;
//   3. one drop, one verdict: a second drop, or a push, is measured anew;
//   4. what was not measured is no verdict, and is asked again;
//   5. only what the sweep may put back is looked at, and a harness name out
//      of a report counts only when it is a harness file of that commit;
//   6. Measure-Main.ps1 runs the quickest first and the rest only when that
//      did not settle it, and a run with no report is red;
//   7. the wiring: queue builds, pushes to main and by hand; main's own copy
//      of every script, no credential kept, a token that only reads.
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const REPO = path.join(__dirname, '..');
const M = require(path.join(REPO, 'scripts', 'ops', 'Main-Failures.js'));
const A = require(path.join(REPO, 'scripts', 'ops', 'Auto-Merge.js'));
let pass = 0, fail = 0;
function yes(what, ok) { if (ok) { pass++; console.log('PASS  ' + what); } else { fail++; console.log('FAIL  ' + what); } }

const BROKEN = 'b'.repeat(40), STILL = 'c'.repeat(40), MENDED = 'd'.repeat(40);
const TEMP = 'test-temp-folder.ps1', OWN = 'game/tests/test-own.js';
const drop = (at, reason) => ({ nodes: [{ __typename: 'RemovedFromMergeQueueEvent', createdAt: at, reason: reason || 'failed_checks' }] });
const pr = (n, more) => Object.assign({ number: n, isDraft: false, isCrossRepository: false, baseRefName: 'main', headRefName: 'work', headRefOid: 'h' + n,
  mergeable: 'MERGEABLE', isInMergeQueue: false, author: { login: 'EvilPatrick06' }, autoMergeRequest: null, paths: ['game/a.ts'], reviews: { nodes: [] }, timelineItems: drop('T1') }, more || {});
const f = (name, seconds, on) => ({ name, on: on || 'windows', seconds });
const files = new Set(['tests/' + TEMP, OWN, 'tests/test-slow.js']);
const has = () => files;
const asked = (p) => p.asks.map((a) => a.on + ' ' + a.commit[0] + ' ' + a.groups.map((g) => g.pr + ':' + g.need + ':' + g.harnesses.join('+')).join(',')).join(' | ');
const row = (name, passed) => ({ name, passed, seconds: 1 });

// ---- 1. main's own failure
let looks = 0;
const temp = () => { looks++; return { base: BROKEN, failed: [f(TEMP, 21)] }; };
const four = [pr(10350), pr(10352), pr(10354), pr(7648)];
let p = M.plan(four, {}, BROKEN, temp, has);
yes('1 each one let go for test-temp-folder.ps1 is asked of the main it was built on, in one run (' + asked(p) + ')',
  p.asks.length === 1 && p.asks[0].commit === BROKEN && p.asks[0].groups.length === 4 && p.asks[0].groups.every((g) => g.need === 'any'));
let v = M.say(p, { ['windows ' + BROKEN]: [row(TEMP, false)] }, has);
yes('1 main failed it without them, so it is main\'s and they wait', four.every((x) => v[x.number].verdict === 'main'));
yes('  the sweep leaves them out and says when they go back', four.every((x) => !A.judge(x, 'main', [], v)[0] && /goes back when main passes/.test(A.judge(x, 'main', [], v)[1])));
looks = 0;
p = M.plan(four, v, BROKEN, temp, has);
yes('1 the same main is not asked twice', p.asks.length === 0 && looks === 0);
p = M.plan(four, v, STILL, temp, has);
yes('1 a new main is asked whether it passes (' + asked(p) + ')', p.asks.length === 1 && p.asks[0].commit === STILL && p.asks[0].groups.every((g) => g.need === 'all') && looks === 0);
v = M.say(p, { ['windows ' + STILL]: [row(TEMP, false)] }, has);
yes('  it does not, so they wait on', four.every((x) => v[x.number].verdict === 'main' && v[x.number].seen === STILL));
p = M.plan(four, v, MENDED, temp, has);
v = M.say(p, { ['windows ' + MENDED]: [row(TEMP, true)] }, has);
yes('1 once main passes, the sweep puts all four back', four.every((x) => v[x.number].verdict === 'passes' && A.judge(x, 'main', [], v)[0]));
yes('  and nothing more is asked', M.plan(four, v, 'e'.repeat(40), temp, has).asks.length === 0);
p = M.plan([pr(1)], {}, MENDED, temp, has);
yes('1 main mended before the first look: both commits are asked at once (' + asked(p) + ')', p.asks.length === 2);
v = M.say(p, { ['windows ' + BROKEN]: [row(TEMP, false)], ['windows ' + MENDED]: [row(TEMP, true)] }, has);
yes('  and it goes back at once', v[1].verdict === 'passes');
const two = () => ({ base: BROKEN, failed: [f(TEMP, 21), f('test-slow.js', 90)] });
v = M.say(M.plan([pr(1)], {}, MENDED, two, has), { ['windows ' + BROKEN]: [row(TEMP, false), row('test-slow.js', false)], ['windows ' + MENDED]: [row(TEMP, true), row('test-slow.js', false)] }, has);
yes('1 main mended in one of two harnesses is not mended', v[1].verdict === 'main' && v[1].seen === MENDED);
v = M.say(M.plan([pr(1)], { 1: { head: 'h1', dropped: 'T1', verdict: 'main', why: 'x', base: BROKEN, failed: [f('test-gone.js', 1)], seen: BROKEN } }, MENDED, temp, has), {}, has);
yes('1 a harness main has taken away can fail nobody, so it does not hold one out', v[1].verdict === 'passes');

// ---- 2. its own failure
const mixed = () => ({ base: BROKEN, failed: [f(TEMP, 21), f(OWN, 2)] });
p = M.plan([pr(2)], {}, BROKEN, mixed, has);
yes('2 the quickest harness comes first (' + asked(p) + ')', p.asks[0].groups[0].harnesses.join() === OWN + ',' + TEMP);
v = M.say(p, { ['windows ' + BROKEN]: [row(OWN, true)] }, has);
yes('2 main passes one of them without it: its own, whatever else main fails', v[2].verdict === 'own' && !A.judge(pr(2), 'main', [], v)[0] && /a push with the fix puts it back/.test(A.judge(pr(2), 'main', [], v)[1]));
yes('  measured once: no later main is asked', M.plan([pr(2)], v, MENDED, mixed, has).asks.length === 0);
p = M.plan([pr(2)], {}, BROKEN, () => ({ base: BROKEN, failed: [f('test-new.js', 1), f(TEMP, 21)] }), has);
yes('2 a harness main does not have is the pull request\'s own, and nothing is run', p.kept[2].verdict === 'own' && !p.asks.length);
yes('2 a build that failed outside the harnesses is its own', M.failedShares([{ name: 'Tree checks', conclusion: 'failure' }, { name: 'Gate harnesses (1 of 4)', conclusion: 'failure' }]).own !== undefined);
yes('  as is a share that was stopped', M.failedShares([{ name: 'Gate harnesses (1 of 4, what the change reaches)', conclusion: 'cancelled' }]).own !== undefined);
const shares = M.failedShares([{ name: 'Gate harnesses (3 of 9, what the change reaches)', conclusion: 'failure' }, { name: 'Gate harnesses on Linux (2 of 5)', conclusion: 'failure' },
  { name: 'Build check result', conclusion: 'failure' }, { name: 'Keep this commit\'s gate map', conclusion: 'skipped' }, { name: 'Tree checks', conclusion: 'success' }]).shares;
yes('2 the failed shares\' reports are read, each for its own system', JSON.stringify(shares) === '[{"on":"windows","artifact":"gate-report-3"},{"on":"linux","artifact":"gate-report-linux-2"}]');
p = M.plan([pr(2)], {}, BROKEN, () => ({ base: BROKEN, failed: [f(TEMP, 21), f(OWN, 2, 'linux')] }), has);
yes('  and each harness is run on the system it failed on (' + asked(p) + ')', p.asks.length === 2 && p.asks.map((a) => a.on).join() === 'linux,windows');

// ---- 3. one drop, one verdict
const back = { 3: { head: 'h3', dropped: 'T1', verdict: 'passes', why: 'x', base: BROKEN, failed: [f(TEMP, 21)], seen: MENDED } };
const again = pr(3, { timelineItems: drop('T2') });
yes('3 let go again after it was put back: the old verdict does not put it back a second time', !A.judge(again, 'main', [], back)[0]);
p = M.plan([again], back, MENDED, () => ({ base: MENDED, failed: [f(TEMP, 21)] }), has);
yes('  it is measured anew, on the main of that build', !p.kept[3].verdict && p.asks.length === 1 && p.asks[0].commit === MENDED);
yes('3 a push takes its verdict away', M.plan([pr(3, { headRefOid: 'new', timelineItems: { nodes: [{ __typename: 'PullRequestCommit' }] } })], back, MENDED, temp, has).kept[3] === undefined);

// ---- 4. not measured
p = M.plan([pr(4)], {}, BROKEN, temp, has);
v = M.say(p, {}, has);
yes('4 a run of main that left nothing is no verdict', v[4] === undefined && !A.judge(pr(4), 'main', [], v)[0]);
yes('  and the next run asks again', M.plan([pr(4)], v, BROKEN, temp, has).asks.length === 1);
const waits = { 4: { head: 'h4', dropped: 'T1', verdict: 'main', why: 'x', base: BROKEN, failed: [f(TEMP, 21)], seen: BROKEN } };
v = M.say(M.plan([pr(4)], waits, MENDED, temp, has), {}, has);
yes('4 the same for one that waits: it is still main\'s, and that main is asked again', v[4].verdict === 'main' && v[4].seen === BROKEN);

// ---- 5. what is looked at
const none = (x, scripts) => M.plan([x], {}, BROKEN, () => { throw new Error('looked'); }, has, { scripts }).kept[x.number] === undefined;
yes('5 one let go for another reason is not looked at', none(pr(5, { timelineItems: drop('T1', 'merge_conflict') })) && none(pr(5, { timelineItems: drop('T1', 'manual') })) && none(pr(5, { timelineItems: drop('T1', 'queue_cleared') })));
yes('5 nor a draft, a fork\'s, one back in the queue, or a session\'s that waits for a card',
  none(pr(5, { isDraft: true })) && none(pr(5, { isCrossRepository: true })) && none(pr(5, { isInMergeQueue: true })) && none(pr(5, { headRefName: 'claude/x', paths: ['.github/workflows/a.yml'] }), []));
yes('5 the webhook\'s spelling of the reason counts too', M.dropOf(pr(5, { timelineItems: drop('T1', 'CI_FAILURE') }), 'main', []) !== null);
const xml = '<testsuites name="harnesses"><testsuite name="test-a.js" tests="2" failures="1" skipped="0" time="3.5"><testcase classname="test-a.js" name="x"><failure message="m"/></testcase></testsuite>' +
  '<testsuite name="game/tests/test-b.ps1" tests="1" failures="0" skipped="0" time="1.0"></testsuite><testsuite name="test-a.js; rm x" tests="1" failures="1" skipped="0" time="1"></testsuite><testsuite name="../test-c.js" failures="1" time="1"></testsuite></testsuites>';
yes('5 a report gives each harness, its verdict and its seconds, and nothing that is no harness name',
  JSON.stringify(M.readReport(xml)) === '[{"name":"test-a.js","passed":false,"seconds":3.5},{"name":"game/tests/test-b.ps1","passed":true,"seconds":1}]');

// #11056. A share lasts a day. The combined report lasts two weeks,
// but it does not say which machine a failure was on. Check the job too.
{
  const prior = 'a failed share of its queue build left no report (gate-report-7)';
  const old = { 10352: { head: 'h10352', dropped: 'T1', verdict: 'own', why: prior } };
  const retry = (cache, look) => M.plan([pr(10352)], cache, MENDED, look, has);
  const again = retry(old, temp);
  yes('the old missing-report decision gets a fresh comparison of both main commits',
    !again.kept[10352].verdict && again.asks.length === 2);
  let calls = 0;
  const absent = () => { calls++; return { own: prior }; };
  const once = retry(old, absent);
  yes('no evidence still holds this drop out without retrying it on every push',
    retry(once.kept, absent).kept[10352].verdict === 'own' && calls === 1);

  const job = (id, os) => ({ id, name: 'Gate harnesses' + os + ' (7 of 9, what the change reaches)',
    conclusion: 'failure', steps: [{ name: 'Run the gate harnesses', conclusion: 'failure' }] });
  const win = job(71, ''), linux = job(72, ' on Linux');
  const log = name => '2026-12-27T05:08:02.6493606Z 1 harness(es) failed: ' + name + '\r\n' +
    '2026-12-27T05:08:02.7938386Z report: 4170 checks in 116 harnesses, 1 failed, 4 skipped, in share.xml\r\n';
  const suite = name => '<testsuite name="' + name + '" tests="10" failures="1" skipped="0" time="14"></testsuite>';
  const merged = (...names) => '<testsuites name="Gate harnesses" tests="' + (10 * names.length) +
    '" failures="' + names.length + '" skipped="0">' + names.map(suite).join('') + '</testsuites>';
  const recover = (jobs, xml, logs) => typeof M.fromCombined === 'function' &&
    M.fromCombined(jobs.concat([{ name: 'Gate report', conclusion: 'success' }]), xml, id => logs[id]);
  const single = { 71: log(TEMP) };
  yes('the old queue failure is recovered from the retained report and the failed Windows job',
    JSON.stringify(recover([win], merged(TEMP), single)) === JSON.stringify([f(TEMP, 14)]));
  const empty = '<testsuite name="test-empty.js" tests="0" failures="0" skipped="0" time="0.4" />';
  yes('the real report includes self-closing suites for harnesses without checks',
    JSON.stringify(recover([win], merged(TEMP).replace('</testsuites>', empty + '</testsuites>'), single)) ===
      JSON.stringify([f(TEMP, 14)]));
  const two = merged(TEMP).replaceAll('failures="1"', 'failures="2"');
  yes('the runner failed two checks in one harness and the combined report agrees',
    JSON.stringify(recover([win], two, { 71: log(TEMP).replace('1 failed,', '2 failed,') })) === JSON.stringify([f(TEMP, 14)]));
  yes('the failure list alone, a partial run or a different number of failed checks does not suffice',
    !recover([win], two, single) && !recover([win], merged(TEMP), { 71: log(TEMP).split('\r')[0] }) &&
    !recover([win], merged(TEMP), { 71: '1 harness(es) not run, out of time\r\n' + log(TEMP) }) &&
    !recover([win], merged(TEMP), { 71: log(TEMP).replace('Z report:', 'Z setup failed\r\n2026-12-27T05:08:02.793Z report:') }));
  yes('two failed shares keep their own runner even in reverse report order',
    JSON.stringify(recover([linux, win], merged(TEMP, OWN), { 71: log(TEMP), 72: log(OWN + ' (timed out)') })) ===
      JSON.stringify([f(OWN, 14, 'linux'), f(TEMP, 14)]));
  yes('a missing, duplicate, truncated or inconsistent report identifies no failure safely',
    [merged(), merged(TEMP, TEMP), merged(TEMP).slice(0, -3), merged(TEMP, OWN),
     merged(TEMP).replace('failures="1"', 'failures="2"'), merged('../test-path.js')].every(x => !recover([win], x, single)));
  yes('no guess on a wrong job, absent log, more than one summary or missing runner',
    !recover([win], merged(OWN), single) && !recover([win], merged(TEMP), {}) &&
    !recover([win], merged(TEMP), { 71: log(TEMP) + log(TEMP) }) && !recover([win, linux], merged(TEMP), single) &&
    !recover([{ ...win, steps: [{ name: 'Install tools', conclusion: 'failure' }] }], merged(TEMP), single));
}

// ---- 6. Measure-Main.ps1, over a stand-in runner that passes what is named
{
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tw10376-'));
  try {
    const runner = path.join(tmp, 'runner.ps1');
    fs.writeFileSync(runner, "param([string]$Only, [int]$Throttle, [int]$BudgetSeconds, [string]$Report)\n" +
      "Add-Content -LiteralPath (Join-Path $PSScriptRoot 'ran.txt') -Value $Only\nif ($env:NO_REPORT) { exit 1 }\n" +
      "$s = ($Only -split ' ' | ForEach-Object { '<testsuite name=\"' + $_ + '\" failures=\"' + $(if ($_ -like '*good*') { 0 } else { 1 }) + '\" time=\"1\"></testsuite>' }) -join ''\n" +
      "[IO.File]::WriteAllText($Report, '<testsuites>' + $s + '</testsuites>')\nexit 1\n");
    const run = (groups, env) => {
      fs.rmSync(path.join(tmp, 'ran.txt'), { force: true });
      const r = spawnSync('pwsh', ['-NoProfile', '-File', path.join(REPO, 'scripts', 'dev', 'Measure-Main.ps1'), '-Groups', JSON.stringify(groups), '-Out', path.join(tmp, 'out'), '-Runner', runner], { encoding: 'utf8', env: Object.assign({}, process.env, env || {}) });
      return { code: r.status, said: r.stdout + r.stderr, ran: fs.readFileSync(path.join(tmp, 'ran.txt'), 'utf8').trim().split(/\r?\n/).join(' | ') };
    };
    let r = run([{ pr: 1, need: 'any', harnesses: ['test-good.js', 'test-bad.js'] }]);
    yes('6 the first passes on main: the rest are not run (' + r.ran + ')', r.code === 0 && r.ran === 'test-good.js');
    r = run([{ pr: 1, need: 'any', harnesses: ['test-bad.js', 'test-worse.js'] }, { pr: 2, need: 'any', harnesses: ['test-bad.js'] }]);
    yes('6 the first fails: the rest are run, one that two share once (' + r.ran + ')', r.code === 0 && r.ran === 'test-bad.js | test-worse.js');
    r = run([{ pr: 1, need: 'all', harnesses: ['test-bad.js', 'test-good.js'] }]);
    yes('6 does main pass them all: one that fails settles it (' + r.ran + ')', r.code === 0 && r.ran === 'test-bad.js');
    r = run([{ pr: 1, need: 'all', harnesses: ['test-good.js', 'test-good2.js'] }]);
    yes('  and one that passes does not (' + r.ran + ')', r.code === 0 && r.ran === 'test-good.js | test-good2.js');
    fs.rmSync(path.join(tmp, 'out'), { recursive: true, force: true });
    r = run([{ pr: 1, need: 'any', harnesses: ['test-good.js'] }], { NO_REPORT: '1' });
    yes('6 a run that leaves no report is red and says so', r.code !== 0 && /left no report/.test(r.said));
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}

// ---- 7. the wiring
const wf = fs.readFileSync(path.join(REPO, M.WORKFLOW), 'utf8').split('\r\n').join('\n');
yes('7 it runs when a build of the merge queue ends, on every push to main and by hand',
  /\non:\n  push:\n    branches: \[main\]\n  workflow_run:\n    workflows: \['Build check \(pull requests\)'\]\n    types: \[completed\]\n    branches: \['gh-readonly-queue\/main\/\*\*'\]\n  workflow_dispatch:\npermissions: \{\}\n/.test(wf) &&
  /workflow_run\.event == 'merge_group' && github\.event\.workflow_run\.conclusion == 'failure'/.test(wf));
yes('7 one at a time, and none is stopped part way', /\nconcurrency:\n  group: main-failures\n  cancel-in-progress: false\n/.test(wf));
const refs = wf.match(/\n          ref: .*/g) || [];
yes('7 every checkout is of main, with no credential kept (' + refs.length + ')',
  refs.length === (wf.match(/actions\/checkout@/g) || []).length && refs.every((x) => /ref: main$/.test(x)) && (wf.match(/persist-credentials: false/g) || []).length === refs.length);
yes('7 the commit goes into no step but the one that proves it is main\'s, and that one is before any of its code',
  (wf.match(/matrix\.commit/g) || []).length === 3 && /\n          COMMIT: \$\{\{ matrix\.commit \}\}\n/.test(wf) &&
  wf.indexOf('COMMIT: ${{ matrix.commit }}') < wf.indexOf('./.github/actions/lay-content'));
// The step itself, as the workflow writes it, in a repository of its own whose
// main has two commits, beside one that main never had.
{
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tw10376-'));
  try {
    const at = path.join(tmp, 'repo'), kept = path.join(tmp, 'kept');
    fs.mkdirSync(path.join(at, 'scripts', 'dev'), { recursive: true }); fs.mkdirSync(kept);
    const g = (...a) => { const r = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t.invalid', '-c', 'core.hooksPath=' + path.join(tmp, 'none'), ...a], { cwd: at, encoding: 'utf8' }); if (r.status !== 0) throw new Error('git ' + a.join(' ') + ': ' + r.stderr); return r.stdout.trim(); };
    const put = (words) => { fs.writeFileSync(path.join(at, 'scripts', 'dev', 'Measure-Main.ps1'), words); g('add', '-A'); g('commit', '-qm', words); return g('rev-parse', 'HEAD'); };
    g('init', '-q', '-b', 'main');
    const older = put('older'), newest = put('newest');
    g('checkout', '-q', '-b', 'other', older); const other = put('other');
    const step = (wf.split('- name: Go to the commit of main asked for\n')[1] || '').split('\n        run: |\n')[1].split(/\n {6}- name: /)[0].replace(/^ {10}/gm, '');
    fs.writeFileSync(path.join(tmp, 'step.ps1'), step);
    const go = (commit) => {
      g('checkout', '-q', 'main');
      const r = spawnSync('pwsh', ['-NoProfile', '-File', path.join(tmp, 'step.ps1')], { cwd: at, encoding: 'utf8', env: Object.assign({}, process.env, { COMMIT: commit, RUNNER_TEMP: kept }) });
      return { code: r.status, said: r.stdout + r.stderr, head: g('rev-parse', 'HEAD') };
    };
    let r = go(older);
    yes('7 an older commit of main is gone to, with main\'s own script kept outside', r.head === older && !/::error::/.test(r.said) && fs.readFileSync(path.join(kept, 'Measure-Main.ps1'), 'utf8') === 'newest');
    r = go(newest);
    yes('  and so is the newest', r.head === newest && !/::error::/.test(r.said));
    r = go(other);
    yes('7 a commit main never had is refused, and nothing of it is checked out', r.code === 1 && r.head === newest && /is no commit of main/.test(r.said));
    r = go('other');
    yes('  and so is anything that is not a whole commit', r.code === 1 && r.head === newest && /is not a commit/.test(r.said));
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}
yes('7 its token writes nothing, and it reads no secret', !/: write/.test(wf) && !/secrets\./.test(wf));
yes('7 the names reach the script through the environment', /\n          MEASURE: \$\{\{ matrix\.groups \}\}\n/.test(wf) && !/run:[^\n]*matrix\.|\n          [^\n]*Measure-Main[^\n]*\$\{\{/.test(wf));
yes('7 the systems are the ones the gate\'s shares run on', new RegExp('\\n    runs-on: ' + M.SYSTEMS.windows + '\\n').test(fs.readFileSync(path.join(REPO, '.github/workflows/build-pr.yml'), 'utf8').split('\r\n').join('\n')));
yes('7 the verdicts are kept under the name the sweep reads', new RegExp('\\n          name: ' + M.ARTIFACT + '\\n          path: \\$\\{\\{ runner\\.temp \\}\\}/main-failures/' + M.FILE.replace('.', '\\.') + '\\n').test(wf));

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
