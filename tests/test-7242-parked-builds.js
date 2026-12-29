// A pull request build the Desk cancels while it waits for a runner is run
// again once the builds it let go first have finished (#7242; Patrick, 7 Dec
// 2026: "Allow it"). scripts/ops/Rerun-Parked.js is the rule and
// .github/workflows/auto-merge.yml runs it. Offline: the script against a
// stand-in GitHub, and the workflow read from its file. Nothing reaches
// GitHub.
//
// What is held here:
//   1. parked: a pull_request build or CodeQL run, cancelled while every
//      cancelled job waited for a runner, its pull request open at that
//      commit, with no newer run, is run again (rerun-failed-jobs);
//   2. not parked: a job cancelled on a runner (a time limit), a pull
//      request that moved on or closed, a newer run at the same commit,
//      another workflow's run;
//   3. the hold: it waits while a build that was going before it was
//      cancelled is still going, and a build that started later does not
//      hold it;
//   4. the sweep: every page is read, it looks back LOOK_BACK_DAYS, a dry run
//      runs nothing again, and a refusal from GitHub is said and makes the run
//      red;
//   5. the wiring: after every pull request build and every push to main,
//      from main's own script, with the run's token allowed actions: write
//      and no credential kept.
'use strict';
const fs = require('fs');
const path = require('path');
const REPO = path.join(__dirname, '..');
const R = require(path.join(REPO, 'scripts', 'ops', 'Rerun-Parked.js'));
let pass = 0, fail = 0;
function yes(what, ok) { if (ok) { pass++; console.log('PASS  ' + what); } else { fail++; console.log('FAIL  ' + what); } }
function read(f) { try { return fs.readFileSync(path.join(REPO, f), 'utf8').split('\r\n').join('\n'); } catch (e) { return ''; } }

const NOW = Date.parse('2026-12-07T10:00:00Z');
const BUILD = 11, CODEQL = 12, BOARD = 13;
const PATHS = { [BUILD]: '.github/workflows/build-pr.yml', [CODEQL]: '.github/workflows/codeql.yml', [BOARD]: '.github/workflows/board.yml' };

function pr(n, more) { return Object.assign({ number: n, created_at: '2026-12-06T00:00:00Z', head: { sha: 'sha' + n, ref: 'claude/' + n } }, more || {}); }
function run(id, more) {
  const r = Object.assign({ id, workflow_id: BUILD, head_sha: 'sha1', head_branch: 'claude/1', run_attempt: 1, status: 'completed',
    conclusion: 'cancelled', created_at: '2026-12-07T09:00:00Z', run_started_at: '2026-12-07T09:00:00Z', updated_at: '2026-12-07T09:05:00Z' }, more || {});
  r.path = PATHS[r.workflow_id];
  return r;
}
const queuedJobs = [{ name: 'Pick', conclusion: 'cancelled', runner_id: 0, runner_name: '' }, { name: 'Gate', conclusion: 'cancelled', runner_id: null, runner_name: null }];
const ranJobs = [{ name: 'Pick', conclusion: 'success', runner_id: 5, runner_name: 'GitHub Actions 5' }, { name: 'Gate', conclusion: 'cancelled', runner_id: null, runner_name: null }];
const timedOut = [{ name: 'Pick', conclusion: 'success', runner_id: 5, runner_name: 'GitHub Actions 5' }, { name: 'Gate', conclusion: 'cancelled', runner_id: 7, runner_name: 'GitHub Actions 7' }];

// A stand-in GitHub. world: { prs, cancelled, going: {status: [runs]}, jobs: {id: [..]}, refuse: Set }
function stand(world) {
  const calls = [], posts = [];
  const page = (rows, url) => {
    const p = Number((url.match(/[?&]page=(\d+)/) || [])[1] || 1);
    return rows.slice((p - 1) * 100, p * 100);
  };
  const api = async (method, url) => {
    calls.push(method + ' ' + url);
    if (method === 'POST') {
      const id = Number(url.match(/runs\/(\d+)\/rerun-failed-jobs$/)[1]);
      if (world.refuse && world.refuse.has(id)) throw new Error('HTTP 403: Resource not accessible by integration');
      posts.push(id);
      return {};
    }
    if (/\/pulls\?state=open/.test(url)) return page(world.prs, url);
    if (/status=cancelled/.test(url)) return { workflow_runs: page(world.cancelled, url) };
    let m = url.match(/actions\/runs\?status=(\w+)/);
    if (m) return { workflow_runs: page((world.going || {})[m[1]] || [], url) };
    m = url.match(/actions\/runs\?head_sha=(\w+)/);
    if (m) return { workflow_runs: [...world.cancelled, ...(world.others || [])].filter((r) => r.head_sha === m[1]) };
    m = url.match(/actions\/runs\/(\d+)\/attempts\/(\d+)\/jobs/);
    if (m) return { jobs: (world.jobs || {})[m[1]] || queuedJobs };
    throw new Error('the stand-in has no answer for ' + url);
  };
  return { api, calls, posts };
}
async function sweep(world, opts) {
  const s = stand(world);
  const said = [];
  const code = await R.sweep('o/r', s.api, (l) => said.push(l), Object.assign({ now: NOW }, opts || {}));
  return { code, said: said.join('\n'), posts: s.posts, calls: s.calls };
}

(async () => {
  // ---- 1. parked
  let r = await sweep({ prs: [pr(1)], cancelled: [run(101)] });
  yes('1 a build cancelled while it waited, its pull request still at that commit, is run again', r.posts.join() === '101' && r.code === 0);
  yes('  with rerun-failed-jobs, so what passed is kept', r.calls.some((c) => c === 'POST /repos/o/r/actions/runs/101/rerun-failed-jobs'));
  yes('  and the line says which run and pull request', /ran again build-pr\.yml run 101 for #1 at sha1/.test(r.said));
  r = await sweep({ prs: [pr(1)], cancelled: [run(102, { workflow_id: CODEQL })] });
  yes('1 a CodeQL run parked the same way is run again too', r.posts.join() === '102');
  r = await sweep({ prs: [pr(1)], cancelled: [run(103)], jobs: { 103: ranJobs } });
  yes('1 one whose pick ran and whose later jobs were cancelled before a runner took them is parked', r.posts.join() === '103');
  r = await sweep({ prs: [pr(1)], cancelled: [run(104, { run_attempt: 2 })], jobs: { 104: queuedJobs } });
  yes('1 its newest attempt\'s jobs are the ones read', r.calls.some((c) => /runs\/104\/attempts\/2\/jobs/.test(c)) && r.posts.join() === '104');

  // ---- 2. not parked
  r = await sweep({ prs: [pr(1)], cancelled: [run(201)], jobs: { 201: timedOut } });
  yes('2 a job cancelled on a runner (a time limit, a running build stopped) is not run again', r.posts.length === 0 && /no parked build/.test(r.said));
  r = await sweep({ prs: [pr(1, { head: { sha: 'newer', ref: 'claude/1' } })], cancelled: [run(202)] });
  yes('2 a pull request that moved on is not run again at its old commit', r.posts.length === 0);
  r = await sweep({ prs: [pr(9)], cancelled: [run(203)] });
  yes('2 a closed pull request\'s build is not run again', r.posts.length === 0);
  r = await sweep({ prs: [pr(1)], cancelled: [run(204)], others: [run(205, { conclusion: 'success', created_at: '2026-12-07T09:30:00Z' })] });
  yes('2 one with a newer run of the same workflow at that commit is not run again', r.posts.length === 0);
  r = await sweep({ prs: [pr(1)], cancelled: [run(206)], others: [run(207, { workflow_id: CODEQL, conclusion: 'success', created_at: '2026-12-07T09:30:00Z' })] });
  yes('2 a newer run of the other workflow does not count', r.posts.join() === '206');
  r = await sweep({ prs: [pr(1)], cancelled: [run(208, { workflow_id: BOARD })] });
  yes('2 another workflow\'s cancelled run is left alone', r.posts.length === 0);
  r = await sweep({ prs: [pr(1)], cancelled: [run(209, { head_branch: 'someone/else' })] });
  yes('2 a run from another branch at the same commit is left alone', r.posts.length === 0);
  r = await sweep({ prs: [], cancelled: [run(210)] });
  yes('2 with no open pull request nothing is read or run', r.posts.length === 0 && r.calls.length === 1);
  r = await sweep({ prs: [pr(1)], cancelled: [] });
  yes('2 with nothing parked, the going builds are not read', !r.calls.some((c) => /runs\?status=(queued|in_progress)/.test(c)));

  // ---- 3. the hold
  const before = run(301, { conclusion: null, status: 'in_progress', head_sha: 'other', run_started_at: '2026-12-07T08:50:00Z' });
  r = await sweep({ prs: [pr(1)], cancelled: [run(300)], going: { in_progress: [before] } });
  yes('3 it waits while a build going since before it was cancelled is still going', r.posts.length === 0 && /waits for run 301/.test(r.said) && r.code === 0);
  const later = run(302, { conclusion: null, status: 'queued', head_sha: 'other', run_started_at: '2026-12-07T09:20:00Z' });
  r = await sweep({ prs: [pr(1)], cancelled: [run(300)], going: { queued: [later] } });
  yes('3 a build that started after it was cancelled does not hold it', r.posts.join() === '300');
  const reran = run(303, { conclusion: null, status: 'in_progress', head_sha: 'other', run_attempt: 2, created_at: '2026-12-07T08:00:00Z', run_started_at: '2026-12-07T09:40:00Z' });
  r = await sweep({ prs: [pr(1)], cancelled: [run(300)], going: { in_progress: [reran] } });
  yes('3 a parked build run again since does not hold the others (its attempt started later)', r.posts.join() === '300');
  const otherWf = run(304, { workflow_id: BOARD, conclusion: null, status: 'in_progress', head_sha: 'other', run_started_at: '2026-12-07T08:50:00Z' });
  r = await sweep({ prs: [pr(1)], cancelled: [run(300)], going: { in_progress: [otherWf] } });
  yes('3 a run of a workflow that is not a build does not hold it', r.posts.join() === '300');
  for (const s of ['queued', 'in_progress', 'waiting', 'requested', 'pending']) {
    r = await sweep({ prs: [pr(1)], cancelled: [run(300)], going: { [s]: [run(305, { conclusion: null, status: s, head_sha: 'other', run_started_at: '2026-12-07T08:50:00Z' })] } });
    yes('3 a build ' + s + ' holds it', r.posts.length === 0);
  }

  // ---- 4. the sweep
  const many = [];
  for (let i = 0; i < 150; i++) many.push(run(1000 + i, { head_sha: 'x' + i, head_branch: 'b' + i }));
  many.push(run(400));
  r = await sweep({ prs: [pr(1)], cancelled: many });
  yes('4 every page of cancelled runs is read', r.posts.join() === '400' && r.calls.some((c) => /status=cancelled.*page=2/.test(c)));
  const pulls = [];
  for (let i = 0; i < 120; i++) pulls.push(pr(500 + i));
  pulls.push(pr(1));
  r = await sweep({ prs: pulls, cancelled: [run(401)] });
  yes('4 every page of open pull requests is read', r.posts.join() === '401');
  yes('4 it looks back ' + R.LOOK_BACK_DAYS + ' days', R.LOOK_BACK_DAYS === 7 && r.calls.some((c) => /event=pull_request&status=cancelled&created=%3E%3D2026-11-30/.test(c)));
  r = await sweep({ prs: [pr(1)], cancelled: [run(402)] }, { dryRun: true });
  yes('4 a dry run runs nothing again and says what it would', r.posts.length === 0 && /would run again build-pr\.yml run 402/.test(r.said));
  r = await sweep({ prs: [pr(1), pr(2)], cancelled: [run(403), run(404, { head_sha: 'sha2', head_branch: 'claude/2' })], refuse: new Set([403]) });
  yes('4 a refusal is said, the rest still run, and the run goes red', r.code === 1 && /GitHub refused to run again build-pr\.yml run 403/.test(r.said) && r.posts.join() === '404');

  // ---- 5. the wiring
  const wf = read('.github/workflows/auto-merge.yml');
  const job = (wf.split(/\n  parked:\n/)[1] || '').split(/\n  [a-z-]+:\n/)[0];
  yes('5 auto-merge.yml has the parked job', job.length > 0);
  yes('5 it runs after every pull request build and every push to main', /workflow_run:\n    workflows: \["Build check \(pull requests\)"[^\]]*\]\n    types: \[completed\]/.test(wf) && /push:\n    branches: \[main\]/.test(wf));
  yes('5 its token may run builds again and read pull requests, nothing more', /permissions:\n      actions: write\n      contents: read\n      pull-requests: read\n/.test(job) && !/write/.test(job.replace('actions: write', '')));
  yes('5 it runs main\'s own script with no credential kept', /ref: main/.test(job) && /persist-credentials: false/.test(job) && /node scripts\/ops\/Rerun-Parked\.js/.test(job));
  yes('5 with the run\'s own token, not the pin robot\'s', /GH_TOKEN: \$\{\{ github\.token \}\}/.test(job) && !/environment:/.test(job) && !/create-github-app-token/.test(job));

  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  process.exitCode = fail ? 1 : 0;
})().catch((e) => { console.log('FAIL  the harness threw: ' + String(e && e.stack || e).replace(/\n/g, '\n      ')); process.exitCode = 1; });
