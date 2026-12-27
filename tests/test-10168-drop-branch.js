#!/usr/bin/env node
/*
  test-10168-drop-branch.js

      node tests\test-10168-drop-branch.js

  A pull request closed without merging, and a branch pushed only to measure
  something, left their branches on GitHub until somebody deleted them by
  hand (#10168). pr-dropped.yml rings, and drop-branch.yml runs
  scripts\ops\Drop-Branch.js, which deletes them.

  What is held here:
    1. the script as the workflow runs it, a process of its own, against a
       stand-in GitHub on a loopback port that writes down each call:
       - a dropped pull request's branch, still at its last commit and with no
         open pull request on it, is one DELETE, its name escaped part by part
         with the slashes kept;
       - it stays, with no DELETE and exit 0, when the pull request merged, is
         open again, came from a fork, is the standing "Main approval waits"
         one, when the branch lives on, was pushed to since, or has an open
         pull request from it or onto it;
       - a branch already gone, or gone between the read and the delete, is no
         failure; a refusal, an unreadable answer or a run named otherwise is
         exit 1 and names why;
       - a measure/ branch goes when no other run of it is left, and stays
         while one is; any other branch of an ended run stays unasked;
    2. the label it keeps is the one Promote-Waits.ps1 looks for;
    3. the wiring: what starts both workflows, the token, main's script, and
       nothing of the event pasted into a script.

  Nothing reaches GitHub.
*/
'use strict';
const fs = require('fs');
const http = require('http');
const path = require('path');
const { spawn } = require('child_process');
const REPO = path.join(__dirname, '..');
const SCRIPT = path.join(REPO, 'scripts', 'ops', 'Drop-Branch.js');
const D = require(SCRIPT);
let pass = 0, fail = 0;
function yes(what, ok, saw) {
  if (ok) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what + (saw === undefined ? '' : '  saw: ' + JSON.stringify(saw))); }
}
const read = f => fs.readFileSync(path.join(REPO, f), 'utf8').split('\r\n').join('\n');

const HOME = 'ThornswoodRP/Thornswood';
const TIP = 'a'.repeat(40), NEWER = 'b'.repeat(40);
const pull = more => Object.assign({ number: 7, merged: false, state: 'closed', labels: [], head: { ref: 'claude/12-a fix', sha: TIP, repo: { full_name: HOME } } }, more);

// Runs the script against a stand-in GitHub. `world` says what it answers.
async function run(world, env) {
  const calls = [];
  let deleted = false;
  const srv = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    const p = u.pathname.replace('/repos/' + HOME + '/', '');
    calls.push(req.method + ' ' + p + (u.search ? decodeURIComponent(u.search) : ''));
    const say = (code, body) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(body === undefined ? '' : JSON.stringify(body)); };
    if (req.headers.authorization !== 'Bearer t') { return say(401, { message: 'Bad credentials' }); }
    if (req.method === 'DELETE') { deleted = true; return say(world.del || 204, world.del ? { message: 'Reference does not exist' } : undefined); }
    if (/^pulls\/\d+$/.test(p)) { return world.pull ? say(200, world.pull) : say(500, { message: 'Server Error' }); }
    if (p === 'pulls') { return say(200, u.searchParams.has('head') ? world.from || [] : world.onto || []); }
    if (p === 'actions/runs') { return say(200, { workflow_runs: (world.runs || {})[u.searchParams.get('status')] || [] }); }
    if (p.startsWith('git/ref/heads/')) {
      if (world.gone || (deleted && world.goneAfter)) { return say(404, { message: 'Not Found' }); }
      return say(200, { object: { sha: world.tip || TIP } });
    }
    return say(404, { message: 'Not Found' });
  });
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const full = Object.assign({}, process.env, {
    GITHUB_API_URL: 'http://127.0.0.1:' + srv.address().port, GITHUB_REPOSITORY: HOME, GH_TOKEN: 't', DROP_DEFAULT: 'main',
    DROP_WORKFLOW: 'Pull request dropped', DROP_TITLE: 'Pull request 7 dropped', DROP_BRANCH: 'main', DROP_COMMIT: NEWER, DROP_RUN: '50'
  }, env);
  delete full.NODE_OPTIONS;
  const got = await new Promise(done => {
    const p = spawn(process.execPath, [SCRIPT], { env: full });
    let out = '';
    p.stdout.on('data', d => { out += d; });
    p.stderr.on('data', d => { out += d; });
    p.on('close', code => done({ code, out: out.trim() }));
  });
  await new Promise(r => srv.close(r));
  return Object.assign(got, { calls, deletes: calls.filter(c => c.startsWith('DELETE')) });
}

(async () => {
  let r = await run({ pull: pull() });
  yes('a dropped pull request\'s branch is one DELETE, escaped part by part', r.code === 0 && r.deletes.length === 1 && r.deletes[0] === 'DELETE git/refs/heads/claude/12-a%20fix', r);
  yes('  and it says so, as a notice', r.out === '::notice title=Drop branch::DELETED claude/12-a fix ' + TIP, r.out);
  yes('  after asking for the open pull requests from it and onto it', r.calls.some(c => c.includes('head=ThornswoodRP:claude/12-a fix')) && r.calls.some(c => c.includes('base=claude/12-a fix')), r.calls);

  const stays = [
    ['one that merged', { pull: pull({ merged: true }) }, /#7 merged/],
    ['one that is open again', { pull: pull({ state: 'open' }) }, /#7 is open again/],
    ['one from a fork', { pull: pull({ head: { ref: 'main', sha: TIP, repo: { full_name: 'someone/Thornswood' } } }) }, /another repository/],
    ['one whose fork is gone', { pull: pull({ head: { ref: 'x', sha: TIP, repo: null } }) }, /another repository/],
    ['the standing Main approval one', { pull: pull({ labels: [{ name: 'notice: main approval' }] }) }, /Promote-Waits\.ps1 reopens/],
    ['release-build', { pull: pull({ head: { ref: 'release-build', sha: TIP, repo: { full_name: HOME } } }) }, /lives on/],
    ['main', { pull: pull({ head: { ref: 'main', sha: TIP, repo: { full_name: HOME } } }) }, /lives on/],
    ['a branch pushed to since', { pull: pull(), tip: NEWER }, /something was pushed to it since/],
    ['a branch another open pull request comes from', { pull: pull(), from: [{ number: 8 }] }, /#8 is open/],
    ['a branch an open pull request is built onto', { pull: pull(), onto: [{ number: 9 }] }, /#9 is open/]
  ];
  for (const [what, world, why] of stays) {
    r = await run(world);
    yes('stays, and is no failure: ' + what, r.code === 0 && r.deletes.length === 0 && /^::notice title=Drop branch::STAYS /.test(r.out) && why.test(r.out), r);
  }

  r = await run({ pull: pull(), gone: true });
  yes('a branch already gone is GONE', r.code === 0 && r.deletes.length === 0 && /::GONE claude/.test(r.out), r);
  r = await run({ pull: pull(), del: 422, goneAfter: true });
  yes('one gone between the read and the delete is GONE', r.code === 0 && /::GONE claude/.test(r.out), r);
  r = await run({ pull: pull(), del: 422 });
  yes('a refused delete is a failure that says what GitHub said', r.code === 1 && /^::error .*did not delete claude\/12-a fix \(HTTP 422: Reference does not exist\)/.test(r.out), r);
  r = await run({});
  yes('a pull request GitHub would not read is a failure, and nothing is deleted', r.code === 1 && r.deletes.length === 0 && /^::error .*HTTP 500/.test(r.out), r);
  r = await run({ pull: pull() }, { DROP_TITLE: 'Pull request 7 changed' });
  yes('a run named otherwise is a failure before any call', r.code === 1 && r.calls.length === 0, r);

  const measure = { DROP_WORKFLOW: 'Run named harnesses', DROP_TITLE: 'Run named harnesses', DROP_BRANCH: 'measure/12-clock', DROP_COMMIT: TIP };
  r = await run({ runs: { in_progress: [{ id: 50 }] } }, measure);
  yes('a measurement\'s branch goes when its own run is the only one listed', r.code === 0 && r.deletes.length === 1 && r.deletes[0] === 'DELETE git/refs/heads/measure/12-clock', r);
  for (const status of ['in_progress', 'queued', 'waiting', 'pending', 'requested']) {
    r = await run({ runs: { [status]: [{ id: 51 }] } }, measure);
    yes('  and stays while another run of it is ' + status, r.code === 0 && r.deletes.length === 0 && /another run that has not ended \(51\)/.test(r.out), r);
  }
  r = await run({ tip: NEWER }, measure);
  yes('  and stays when it was pushed to after the run that ended', r.code === 0 && r.deletes.length === 0 && /pushed to it since/.test(r.out), r);
  for (const b of ['claude/12-measure', 'measure', 'main', '']) {
    r = await run({}, Object.assign({}, measure, { DROP_BRANCH: b }));
    yes('  an ended run on "' + b + '" deletes nothing and asks nothing', r.code === 0 && r.calls.length === 0, r);
  }

  yes('the label it keeps is the one Promote-Waits.ps1 looks for', read('scripts/release/Promote-Waits.ps1').includes("$script:WaitsLabel = '" + D.STANDING + "'"));

  const bell = read('.github/workflows/pr-dropped.yml'), wf = read('.github/workflows/drop-branch.yml');
  yes('pr-dropped.yml runs when a pull request closes, and only for one of this repository that did not merge',
      /\n  pull_request_target:\n    types: \[closed\]\n/.test(bell) &&
      /\n    if: \$\{\{ !github\.event\.pull_request\.merged && github\.event\.pull_request\.head\.repo\.full_name == github\.repository \}\}\n/.test(bell));
  yes('  its name and its run\'s name are the ones read here',
      /\nname: Pull request dropped\n/.test(bell) && /\nrun-name: Pull request \$\{\{ github\.event\.pull_request\.number \}\} dropped\n/.test(bell));
  yes('drop-branch.yml waits for it and for harnesses.yml by their names',
      /\n    workflows: \[Pull request dropped, Run named harnesses\]\n    types: \[completed\]\n/.test(wf) && /\nname: Run named harnesses\n/.test(read('.github/workflows/harnesses.yml')));
  yes('  a skipped bell starts no job, nor an ended run on any branch but measure/',
      /name == 'Pull request dropped' && github\.event\.workflow_run\.conclusion == 'success'\)/.test(wf) &&
      /startsWith\(github\.event\.workflow_run\.head_branch, 'measure\/'\)/.test(wf) && /head_repository\.full_name == github\.repository/.test(wf));
  yes('  its token deletes a branch and reads pull requests and runs, nothing else',
      /\n    permissions:\n      contents: write\n      pull-requests: read\n      actions: read\n    steps:/.test(wf) && (wf.match(/: write/g) || []).length === 2 && !/secrets\./.test(wf));
  yes('  it runs main\'s script, keeps no credential, and nothing of the event is pasted into the script',
      /\n          ref: main\n          persist-credentials: false\n/.test(wf) && /\n        run: node scripts\/ops\/Drop-Branch\.js\n$/.test(wf));

  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  process.exitCode = fail ? 1 : 0;
})();
