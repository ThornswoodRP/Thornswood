// Which pull requests the merge queue let go for a failure of main's own, and
// whether main passes those harnesses again (#10376).
//
// WHY. When main fails a harness, the queue lets go of every waiting pull
// request whose build runs it. GitHub calls each a failed check, as it does a
// pull request's own fault, so Auto-Merge.js left them all out. On 26 Dec 2026
// #7635 put a script on main that fails test-temp-folder.ps1; the queue let go
// of #10350, #10352, #10353, #10354 and #7648 for it, #10355 mended main at
// 10:53 PM Mountain, and all five were still out the next day at 11:48 AM.
//
// WHAT SAYS WHOSE IT IS. Only running the harness on main without the pull
// request does, so main-failures.yml does that: once for each drop, on the
// commit of main the queue built it on. One harness that passes there makes
// the drop the pull request's own, as before. None passing makes it main's,
// and then each push to main has them run on main again until they pass. The
// sweep puts the pull request back at that moment and not before, so nothing
// is tried in the hope it passes, and a drop is put back once at most: a
// verdict is of one drop, by its time, and a second one is measured anew.
//
//     node scripts/ops/Main-Failures.js plan <folder>
//     node scripts/ops/Main-Failures.js say <folder> <measured folder>
//     node scripts/ops/Main-Failures.js kept <folder>
//
// plan reads the verdicts the last run kept and the open pull requests, and
// writes <folder>/plan.json and the matrix of what to run (asks). say reads
// what was measured and writes <folder>/main-failures.json, which the
// workflow keeps as the artifact main-failures. kept fetches the newest one,
// for the sweep.
//
// Only pull requests the sweep may put on auto-merge are looked at. A harness
// name comes out of the report of a queue build, which the pull request's
// code wrote, so one counts only when it is a harness file in the commit it
// is asked of, and it is handed on as a name in JSON, never pasted into a
// script.
'use strict';
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const A = require('./Auto-Merge.js');

const FILE = 'main-failures.json';
const ARTIFACT = 'main-failures';
const WORKFLOW = '.github/workflows/main-failures.yml';
const BUILD = 'build-pr.yml';
const FAILED = /failed.?checks?|ci.?failure/i;
const HARNESS = /^(?:[a-z0-9_-]+\/tests\/)?test-[A-Za-z0-9._-]+\.(?:js|ps1)$/;
const SYSTEMS = { windows: 'windows-2022', linux: 'ubuntu-latest' };

// The drop of a pull request at the commit it is on, for a failed check, when
// the sweep would have it back on auto-merge but for that. Null otherwise.
function dropOf(pr, base, scripts) {
  const last = ((pr.timelineItems || {}).nodes || [])[0];
  if (!last || last.__typename !== 'RemovedFromMergeQueueEvent' || !FAILED.test(last.reason || '')) return null;
  return A.judge(Object.assign({}, pr, { timelineItems: { nodes: [] } }), base, scripts)[0] ? last : null;
}

// The harnesses of one report (Nightly-Harnesses.ps1 -Report), each with
// whether it passed and its seconds.
function readReport(xml) {
  const out = [];
  for (const m of String(xml).matchAll(/<testsuite\s([^>]*)>/g)) {
    const at = (k) => { const v = new RegExp('(?:^|\\s)' + k + '="([^"]*)"').exec(m[1]); return v ? v[1] : ''; };
    if (HARNESS.test(at('name'))) out.push({ name: at('name'), passed: at('failures') === '0', seconds: Number(at('time')) || 0 });
  }
  return out;
}

// The shares of a queue build that failed, as the artifacts their reports are
// in, or why the failure is not the harnesses' alone.
function failedShares(jobs) {
  const shares = [];
  for (const j of jobs) {
    if (j.conclusion === 'success' || j.conclusion === 'skipped' || j.conclusion === 'neutral') continue;
    if (/^(Build check result|Gate report|Keep this commit's gate map)$/.test(j.name)) continue;
    const m = /^Gate harnesses( on Linux)? \((\d+) of \d+/.exec(j.name);
    if (!m || j.conclusion !== 'failure') return { own: 'its queue build ended "' + j.name + '" with ' + j.conclusion };
    shares.push({ on: m[1] ? 'linux' : 'windows', artifact: 'gate-report-' + (m[1] ? 'linux-' : '') + m[2] });
  }
  return shares.length ? { shares } : { own: 'no share of its queue build failed' };
}

// The combined report lasts fourteen days, each share only one (#11056).
// It has the harness names but no runner. Use it only if each failed job
// independently names exactly its part of those failures, once.
function fromCombined(jobs, xml, jobLog) {
  const s = failedShares(jobs);
  if (s.own || !jobs.some(j => j.name === 'Gate report' && j.conclusion === 'success')) return null;
  const header = /<testsuites name="Gate harnesses" tests="(\d+)" failures="(\d+)" skipped="(\d+)">/.exec(xml);
  if (!header || !Number(header[2]) || !xml.trimEnd().endsWith('</testsuites>')) return null;
  const totals = [0, 0, 0], seen = new Set(), remaining = new Map();
  let paired = 0;
  for (const m of xml.matchAll(/<testsuite\s[^>]*>/g)) {
    const row = /^<testsuite name="([^"]+)" tests="(\d+)" failures="(\d+)" skipped="(\d+)" time="(\d+(?:\.\d+)?)"( \/)?>$/.exec(m[0]);
    if (!row || !HARNESS.test(row[1]) || seen.has(row[1])) return null;
    const [, name, checks, failures, skipped, seconds] = row;
    // The merger writes a self-closing suite for a harness with no checks.
    if (row[6] && Number(checks) !== 0) return null;
    if (!row[6]) paired++;
    if (Number(failures) + Number(skipped) > Number(checks) || !Number.isFinite(Number(seconds))) return null;
    seen.add(name);
    for (let i = 0; i < 3; i++) totals[i] += Number(row[i + 2]);
    if (Number(failures)) remaining.set(name, { failures: Number(failures), seconds: Number(seconds) });
  }
  if (totals.some((n, i) => n !== Number(header[i + 1])) ||
      paired !== (xml.match(/<\/testsuite>/g) || []).length) return null;

  const failed = [];
  const red = jobs.filter(j => j.conclusion === 'failure' && j.name.startsWith('Gate harnesses'));
  if (red.length !== s.shares.length) return null;
  for (const [i, job] of red.entries()) {
    const steps = (job.steps || []).filter(t => t.conclusion === 'failure');
    if (steps.length !== 1 || steps[0].name !== 'Run the gate harnesses') return null;
    const text = jobLog(job.id) || '';
    const lists = [...text.matchAll(/^[\dT:.-]+Z (\d+) harness\(es\) failed: (.+)$/gm)];
    const reports = [...text.matchAll(/^[\dT:.-]+Z report: \d+ checks in \d+ harnesses, (\d+) failed, \d+ skipped, in .+$/gm)];
    if (lists.length !== 1 || reports.length !== 1 || / harness\(es\) not run,/.test(text) ||
        text.slice(lists[0].index + lists[0][0].length, reports[0].index).trim() ||
        reports[0].index <= lists[0].index) return null;
    const names = lists[0][2].split(', ');
    if (names.length !== Number(lists[0][1])) return null;
    let checksFailed = 0;
    for (const entry of names) {
      const name = entry.replace(/ \(timed out\)$/, '');
      const row = remaining.get(name);
      if (!row) return null;
      checksFailed += row.failures;
      failed.push({ name, on: s.shares[i].on, seconds: row.seconds });
      remaining.delete(name);
    }
    if (checksFailed !== Number(reports[0][1])) return null;
  }
  return remaining.size === 0 && failed.length ? failed : null;
}

function fileOf(name) { return name.indexOf('/') >= 0 ? name : 'tests/' + name; }

// What to run now. old: the verdicts the last run kept, by pull request
// number. look(pr, drop) finds the queue build the drop is of: { base,
// failed: [{ name, on, seconds }] } or { own: why }. has(commit) is the set
// of files in a commit. A verdict: { head, dropped, verdict: own | main | passes, why,
// base, failed, seen }, seen the commit of main last measured.
function plan(prs, old, main, look, has, opts) {
  const base = (opts && opts.base) || 'main', scripts = (opts && opts.scripts) || [];
  const kept = {}, asks = {};
  const ask = (n, commit, need, failed) => {
    const there = has(commit);
    for (const on of Object.keys(SYSTEMS)) {
      const names = failed.filter((f) => f.on === on && there.has(fileOf(f.name))).sort((a, b) => a.seconds - b.seconds).map((f) => f.name);
      if (!names.length) continue;
      const key = on + ' ' + commit;
      asks[key] = asks[key] || { on, commit, groups: [] };
      asks[key].groups.push({ pr: n, need, harnesses: names });
    }
  };
  for (const pr of prs) {
    const drop = dropOf(pr, base, scripts);
    if (!drop) continue;
    const was = old[pr.number];
    let v = was && was.head === pr.headRefOid && was.dropped === drop.createdAt ? was : null;
    // Recheck only a cached "no report" from before the combined report
    // was read. A real verdict about a harness remains final for this drop.
    if (v && v.verdict === 'own' && !v.checkedCombined &&
        /^a failed share of its queue build left no report \(gate-report-(linux-)?\d+\)$/.test(v.why)) v = null;
    if (!v) {
      const found = look(pr, drop);
      v = { head: pr.headRefOid, dropped: drop.createdAt };
      if (found.own) Object.assign(v, { verdict: 'own', why: found.own, checkedCombined: true });
      else {
        const there = has(found.base);
        const added = found.failed.filter((f) => !there.has(fileOf(f.name)));
        Object.assign(v, { base: found.base, failed: found.failed });
        if (added.length) Object.assign(v, { verdict: 'own', why: 'main did not have ' + added[0].name + ' when it was let go' });
        else {
          ask(pr.number, found.base, 'any', found.failed);
          if (found.base !== main) ask(pr.number, main, 'all', found.failed);
        }
      }
    } else if (v.verdict === 'main' && v.seen !== main) ask(pr.number, main, 'all', v.failed);
    kept[pr.number] = v;
  }
  return { main, kept, asks: Object.keys(asks).sort().map((k) => asks[k]) };
}

// The verdicts once the asks were run. measured: { '<on> <commit>': report
// rows }. An ask with no rows leaves its pull request with no verdict, or
// with the one it had, and the next run asks again.
function say(p, measured, has) {
  const out = {};
  for (const n of Object.keys(p.kept)) {
    const v = Object.assign({}, p.kept[n]);
    const at = (commit) => {
      const there = has(commit);
      return v.failed.map((f) => {
        if (!there.has(fileOf(f.name))) return { name: f.name, gone: true };
        const row = (measured[f.on + ' ' + commit] || []).find((r) => r.name === f.name);
        return { name: f.name, passed: row ? row.passed : null };
      });
    };
    if (!v.verdict) {
      const rows = at(v.base), ok = rows.find((r) => r.passed === true), bad = rows.filter((r) => r.passed === false);
      if (ok) Object.assign(v, { verdict: 'own', why: 'main passed ' + ok.name + ' without it' });
      else if (bad.length === rows.length) Object.assign(v, { verdict: 'main', seen: v.base, why: 'main failed ' + bad.map((r) => r.name).join(', ') + ' without it' });
      else continue;
    }
    if (v.verdict === 'main' && v.seen !== p.main) {
      const rows = at(p.main);
      if (rows.every((r) => r.gone || r.passed === true)) Object.assign(v, { verdict: 'passes', seen: p.main });
      else if (rows.some((r) => r.passed === false)) v.seen = p.main;
    }
    out[n] = v;
  }
  return out;
}

// ---- GitHub and git, for the program below and the sweep.
const gh = (...a) => execFileSync('gh', a, { encoding: 'utf8', maxBuffer: 1 << 28 });
const git = (...a) => execFileSync('git', a, { encoding: 'utf8', maxBuffer: 1 << 28 }).trim();
const get = (p) => JSON.parse(gh('api', p));

// The verdicts the newest run of this workflow on main kept, {} when none has
// yet. An artifact of the name a pull request's run made is passed over.
function kept(repo, dir) {
  const list = get('repos/' + repo + '/actions/artifacts?name=' + ARTIFACT + '&per_page=30').artifacts
    .filter((a) => !a.expired && a.workflow_run && a.workflow_run.head_branch === 'main' && a.workflow_run.head_repository_id === a.workflow_run.repository_id)
    .sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
  for (const a of list) {
    const run = get('repos/' + repo + '/actions/runs/' + a.workflow_run.id);
    if (run.path !== WORKFLOW || run.event === 'pull_request') continue;
    fs.rmSync(dir, { recursive: true, force: true });
    gh('run', 'download', String(run.id), '--repo', repo, '--name', ARTIFACT, '--dir', dir);
    return JSON.parse(fs.readFileSync(path.join(dir, FILE), 'utf8'));
  }
  return {};
}

function lookOnGitHub(repo, tmp) {
  let onMain = null;
  return (pr, drop) => {
    const runs = get('repos/' + repo + '/actions/workflows/' + BUILD + '/runs?event=merge_group&status=failure&per_page=100').workflow_runs
      .map((r) => ({ r, m: /^gh-readonly-queue\/main\/pr-(\d+)-([0-9a-f]{40})$/.exec(r.head_branch || '') }))
      .filter((x) => x.m && Number(x.m[1]) === pr.number && x.r.created_at < drop.createdAt)
      .sort((a, b) => (a.r.created_at < b.r.created_at ? 1 : -1));
    // The queue builds a waiting one on those ahead of it too; the build it
    // lets one go for is on main itself.
    onMain = onMain || new Set(git('rev-list', 'HEAD').split('\n'));
    const run = runs.find((x) => onMain.has(x.m[2]));
    if (!run) return { own: 'no failed queue build of it on main was found' };
    const jobs = get('repos/' + repo + '/actions/runs/' + run.r.id + '/jobs?per_page=100').jobs;
    const s = failedShares(jobs);
    if (s.own) return s;
    const here = new Set(get('repos/' + repo + '/actions/runs/' + run.r.id + '/artifacts?per_page=100').artifacts.filter((a) => !a.expired).map((a) => a.name));
    const missing = s.shares.find(x => !here.has(x.artifact));
    if (missing) {
      if (here.has('gate-report') && run.r.run_attempt === 1) {
        // A file can expire between the list and the download. That drop
        // stays out, without stopping checks of unrelated pull requests.
        try {
          const dir = path.join(tmp, run.r.id + '-gate-report');
          gh('run', 'download', String(run.r.id), '--repo', repo, '--name', 'gate-report', '--dir', dir);
          const xml = fs.readFileSync(path.join(dir, 'gate-report.xml'), 'utf8');
          const flags = gh('api', '--help').includes('--allow-escape-sequences') ? ['--allow-escape-sequences'] : [];
          const failed = fromCombined(jobs, xml, id => gh('api', 'repos/' + repo + '/actions/jobs/' + id + '/logs', ...flags));
          if (failed) return { base: run.m[2], failed };
          return { own: 'the combined report does not confirm every failed share of its queue build' };
        } catch {
          return { own: 'the combined report or a failed job log was unavailable for its queue build' };
        }
      }
      return { own: 'a failed share of its queue build left no report (' + missing.artifact + ')' };
    }
    const failed = [];
    for (const x of s.shares) {
      const dir = path.join(tmp, run.r.id + '-' + x.artifact);
      gh('run', 'download', String(run.r.id), '--repo', repo, '--name', x.artifact, '--dir', dir);
      const rows = readReport(fs.readFileSync(path.join(dir, 'share.xml'), 'utf8')).filter((r) => !r.passed);
      if (!rows.length) return { own: 'a failed share of its queue build names no failed harness (' + x.artifact + ')' };
      for (const r of rows) failed.push({ name: r.name, on: x.on, seconds: r.seconds });
    }
    return { base: run.m[2], failed };
  };
}

function filesOf() {
  const seen = {};
  return (commit) => (seen[commit] = seen[commit] || new Set(git('ls-tree', '-r', '--name-only', commit).split('\n')));
}

async function open(repo, gql) {
  const [owner, name] = repo.split('/'), out = [];
  for (let after = null; ;) {
    const page = (await gql(A.QUERY, { owner, name, after })).repository.pullRequests;
    for (const pr of page.nodes) {
      if (!dropOf(Object.assign({}, pr, { paths: [] }), 'main', [])) continue;
      pr.paths = await A.allPaths(gql, owner, name, pr);
      out.push(pr);
    }
    if (!page.pageInfo.hasNextPage) return out;
    after = page.pageInfo.endCursor;
  }
}

const words = (n, v) => '#' + n + ': ' + ({ own: 'its own failure', main: 'main\'s failure, and main still fails it', passes: 'main\'s failure, and main passes it now' })[v.verdict] + ' (' + v.why + ')';

async function cli(argv) {
  const repo = process.env.REPO, token = process.env.GH_TOKEN, dir = argv[1];
  if (!repo || !token || !dir) { console.log('REPO, GH_TOKEN and a folder are needed'); return 2; }
  if (argv[0] === 'kept') {
    const v = kept(repo, dir);
    for (const n of Object.keys(v)) console.log(words(n, v[n]));
    console.log(Object.keys(v).length + ' verdict(s) read');
    return 0;
  }
  const has = filesOf();
  fs.mkdirSync(dir, { recursive: true });
  if (argv[0] === 'plan') {
    const old = kept(repo, path.join(dir, 'old'));
    const prs = await open(repo, A.github(token));
    const p = plan(prs, old, git('rev-parse', 'HEAD'), lookOnGitHub(repo, path.join(dir, 'reports')), has, { scripts: A.boxScripts(path.join(__dirname, '..', '..')) });
    fs.writeFileSync(path.join(dir, 'plan.json'), JSON.stringify(p));
    const matrix = p.asks.map((a) => ({ on: a.on, runner: SYSTEMS[a.on], commit: a.commit, groups: JSON.stringify(a.groups) }));
    for (const a of p.asks) console.log('to run on ' + a.on + ' at ' + a.commit + ': ' + a.groups.map((g) => g.harnesses.join(', ') + ' for #' + g.pr).join('; '));
    console.log(Object.keys(p.kept).length + ' let go for a failed check at the commit they are on, ' + p.asks.length + ' run(s) of main to make');
    if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, 'asks=' + JSON.stringify(matrix) + '\n');
    return 0;
  }
  if (argv[0] === 'say' && argv[2]) {
    const p = JSON.parse(fs.readFileSync(path.join(dir, 'plan.json'), 'utf8'));
    const measured = {};
    for (const a of p.asks) {
      const d = path.join(argv[2], 'main-measured-' + a.on + '-' + a.commit);
      measured[a.on + ' ' + a.commit] = !fs.existsSync(d) ? [] : fs.readdirSync(d).filter((f) => f.endsWith('.xml')).flatMap((f) => readReport(fs.readFileSync(path.join(d, f), 'utf8')));
    }
    const out = say(p, measured, has);
    fs.writeFileSync(path.join(dir, FILE), JSON.stringify(out, null, 1));
    const lines = Object.keys(p.kept).map((n) => out[n] ? words(n, out[n]) : '#' + n + ': not measured, so the next run asks again');
    for (const l of lines) console.log(l);
    if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, lines.map((l) => '- ' + l + '\n').join(''));
    return 0;
  }
  console.log('plan, say or kept');
  return 2;
}

module.exports = { FILE, ARTIFACT, WORKFLOW, SYSTEMS, lookOnGitHub, filesOf, dropOf, readReport, failedShares, fromCombined, plan, say, kept, open };

if (require.main === module) {
  cli(process.argv.slice(2)).then((c) => { process.exitCode = c; }).catch((e) => { console.log('::error::' + e.message); process.exitCode = 1; });
}
