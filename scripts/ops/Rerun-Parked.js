// Runs again every pull request build the Desk parked, once the builds it
// let go first have finished (#7242).
//
// Patrick's rule (27 Oct 2026, kept on 7 Dec 2026: "Allow it"): the Desk may
// cancel queued pull request builds so a Ship's or a priority pull request's
// build gets the runners first, and every build it cancels is run again once
// that one is through. On 26 Nov 2026 a sweep cancelled eleven builds and
// nothing ran them again, because running them again was left to the
// session that cancelled them remembering to. This script does it instead,
// from what GitHub itself says, so no list has to be kept.
//
// .github/workflows/auto-merge.yml runs it from main after every pull
// request build ends and after every push to main, with that run's own
// token (actions: write). It never reads a pull request's code.
//
// A run is parked when all of these hold:
//   - it is a pull_request run of build-pr.yml or codeql.yml whose newest
//     attempt was cancelled;
//   - every job of that attempt that was cancelled had no runner yet, so it
//     was cancelled while queued. A job cancelled on a runner (a time limit,
//     or a cancel of a running build) is not parked: that is a result, and
//     running it again would only hide it;
//   - its pull request is open and still at the run's commit, from the
//     run's branch;
//   - no newer run of the same workflow exists for that commit.
//
// It is run again once no build that was already going when it was
// cancelled is still going: those are the builds the Desk let go first. A
// build that started later (another pull request's, or a parked one run
// again) does not hold it. GitHub's rerun-failed-jobs runs the cancelled
// jobs and the ones after them, and keeps what passed.
//
//     node scripts/ops/Rerun-Parked.js            (GH_TOKEN and REPO set)
//     node scripts/ops/Rerun-Parked.js --dry-run  (says what it would do)
'use strict';

const WORKFLOWS = ['build-pr.yml', 'codeql.yml'];
// The run statuses GitHub uses for a run that has not ended.
const GOING = ['queued', 'in_progress', 'waiting', 'requested', 'pending'];

const time = (s) => Date.parse(s || '') || 0;

// Every page of a list GitHub answers as { <key>: [...] } or as [...].
async function all(api, path, key) {
  const out = [];
  for (let page = 1; ; page++) {
    const sep = path.includes('?') ? '&' : '?';
    const body = await api('GET', path + sep + 'per_page=100&page=' + page);
    const rows = key ? (body && body[key]) || [] : body || [];
    out.push(...rows);
    if (rows.length < 100) return out;
  }
}

// Whether every job the attempt cancelled was still waiting for a runner.
function cancelledQueued(jobs) {
  const cancelled = jobs.filter((j) => j.conclusion === 'cancelled');
  return cancelled.length > 0 && cancelled.every((j) => !j.runner_id && !j.runner_name);
}

// The builds going now that were already going when the run was cancelled.
function holders(run, going) {
  const cancelledAt = time(run.updated_at);
  return going.filter((g) => g.id !== run.id && time(g.run_started_at || g.created_at) < cancelledAt);
}

// How far back a parked build can have been made and still be waiting for the
// builds the Desk let go first. GitHub ends a job that waits a day for a
// runner, and a build here is at most three jobs deep (the pick, the gate,
// the result), so a parked build was cancelled within three days of being
// made, and what it waits for ends within three days of that.
const LOOK_BACK_DAYS = 7;

// Each workflow run's file, as GitHub names it in a run's path.
const ours = (r) => WORKFLOWS.some((wf) => (r.path || '').split('@')[0] === '.github/workflows/' + wf);

async function sweep(repo, api, say, opts) {
  const dryRun = !!(opts && opts.dryRun);
  const now = (opts && opts.now) || Date.now();
  const open = await all(api, '/repos/' + repo + '/pulls?state=open', null);
  if (!open.length) { say('no open pull requests, so no build is parked'); return 0; }
  const bySha = new Map(open.map((p) => [p.head.sha, p]));
  const since = new Date(now - LOOK_BACK_DAYS * 86400000).toISOString().slice(0, 10);

  const cancelled = (await all(api, '/repos/' + repo + '/actions/runs?event=pull_request&status=cancelled&created=%3E%3D' + since, 'workflow_runs'))
    .filter(ours);
  const parked = [];
  for (const run of cancelled) {
    const pr = bySha.get(run.head_sha);
    if (!pr || pr.head.ref !== run.head_branch) continue;
    const same = await all(api, '/repos/' + repo + '/actions/runs?head_sha=' + run.head_sha, 'workflow_runs');
    if (same.some((r) => r.id !== run.id && r.workflow_id === run.workflow_id && time(r.created_at) > time(run.created_at))) continue;
    const jobs = await all(api, '/repos/' + repo + '/actions/runs/' + run.id + '/attempts/' + (run.run_attempt || 1) + '/jobs', 'jobs');
    if (cancelledQueued(jobs)) parked.push({ run, pr });
  }
  if (!parked.length) { say('no parked build'); return 0; }

  const going = [];
  for (const status of GOING) {
    going.push(...(await all(api, '/repos/' + repo + '/actions/runs?status=' + status, 'workflow_runs')).filter(ours));
  }

  let ran = 0, held = 0, refused = 0;
  for (const { run, pr } of parked) {
    const what = (run.path || '').split('/').pop().split('@')[0] + ' run ' + run.id + ' for #' + pr.number + ' at ' + run.head_sha.slice(0, 8);
    const hold = holders(run, going);
    if (hold.length) {
      held++;
      say('parked ' + what + ': waits for ' + hold.map((h) => 'run ' + h.id).join(', ') + ', going since before it was cancelled');
      continue;
    }
    if (dryRun) { say('would run again ' + what); ran++; continue; }
    try {
      await api('POST', '/repos/' + repo + '/actions/runs/' + run.id + '/rerun-failed-jobs');
      say('ran again ' + what);
      ran++;
    } catch (e) {
      say('GitHub refused to run again ' + what + ': ' + e.message);
      refused++;
    }
  }
  say(ran + ' parked build(s) run again, ' + held + ' still waiting, ' + refused + ' refused');
  return refused ? 1 : 0;
}

function github(token) {
  return async (method, path) => {
    const r = await fetch('https://api.github.com' + path, {
      method,
      headers: { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json', 'User-Agent': 'thornswood-rerun-parked' },
    });
    const text = await r.text();
    if (r.status >= 300) throw new Error('HTTP ' + r.status + ': ' + text.slice(0, 300));
    return text ? JSON.parse(text) : {};
  };
}

module.exports = { WORKFLOWS, GOING, LOOK_BACK_DAYS, cancelledQueued, holders, sweep };

if (require.main === module) {
  const code = cli();
  if (code !== undefined) process.exitCode = code;
}
// Run as a program. A function, so a stop is a return and not node's exit
// function, which can hang on Node 24 (#6036).
function cli() {
  const repo = process.env.REPO, token = process.env.GH_TOKEN;
  if (!repo || !token) { console.log('REPO and GH_TOKEN must be set'); return 2; }
  sweep(repo, github(token), (l) => console.log(l), { dryRun: process.argv.includes('--dry-run') })
    .then((code) => { process.exitCode = code; })
    .catch((e) => { console.log('the parked builds could not be read: ' + e.message); process.exitCode = 1; });
}
