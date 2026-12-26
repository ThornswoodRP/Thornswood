#!/usr/bin/env node
// scripts/ops/Drop-Branch.js
//
// Deletes the branch of a pull request that was closed without merging, and a
// measurement's branch once its last run has ended (#10168). Run by
// .github/workflows/drop-branch.yml, which says why, with main's copy.
// The engine fork's thornswood-drop-branch.yml runs the same copy there, for a
// dropped pull request of the fork.
//
//     node scripts/ops/Drop-Branch.js
//
// WHICH BRANCH.
//   A dropped pull request: DROP_TITLE is the name of the run pr-dropped.yml
//   made, "Pull request <number> dropped". GitHub is asked for that pull
//   request, and its own branch and last commit are what is looked at.
//   A measurement: DROP_BRANCH, only when it is named measure/<what>, at
//   DROP_COMMIT, the commit the run that ended (DROP_RUN) was on.
//
// WHEN IT STAYS, each said as a notice, with exit 0, since nothing is wrong:
//   - the pull request merged, is open again, or came from another repository;
//   - it carries the label "notice: main approval": Promote-Waits.ps1 reopens
//     that one, and GitHub reopens no pull request whose branch is gone;
//   - the branch is one that lives on: the default branch, main, release-build;
//   - it is not at the commit looked at, so somebody pushed to it since;
//   - an open pull request comes from it or is built onto it;
//   - for a measurement, another run of the same branch has not ended. The one
//     that ends last deletes it.
//
// WHAT IS KEPT. GitHub keeps a closed pull request's commits
// (refs/pull/<number>/head), and "Restore branch" on its page brings the
// branch back. It keeps no copy of a measurement's branch, which is why only
// the name measure/ gives one up; its result is in its run's log.
//
// Anything GitHub refuses or does not answer is an error and exits 1, with
// what it said. Reads GITHUB_REPOSITORY, GH_TOKEN and GITHUB_API_URL
// (https://api.github.com when unset). tests/test-10168-drop-branch.js runs
// it against a stand-in GitHub.
'use strict';

const LIVES_ON = ['main', 'release-build'];
const STANDING = 'notice: main approval';
const MEASURE = /^measure\/./;

// An annotation, so the answer is on the run's page without reading the log.
function note(level, text) {
  const t = String(text).replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A');
  console.log('::' + level + ' title=Drop branch::' + t);
}

const refPath = name => name.split('/').map(encodeURIComponent).join('/');

function github(env) {
  const base = (env.GITHUB_API_URL || 'https://api.github.com') + '/repos/' + env.GITHUB_REPOSITORY + '/';
  return async (method, path) => {
    const r = await fetch(base + path, {
      method,
      headers: { Authorization: 'Bearer ' + env.GH_TOKEN, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'thornswood-drop-branch' }
    });
    const text = await r.text();
    const body = text.trim() ? JSON.parse(text) : null;
    return { code: r.status, body, said: 'HTTP ' + r.status + (body && body.message ? ': ' + body.message : '') };
  };
}

// The answer of a read that has to succeed.
async function read(api, path, what) {
  const a = await api('GET', path);
  if (a.code !== 200) { throw new Error('GitHub would not ' + what + ' (' + a.said + '). Nothing was deleted.'); }
  return a.body;
}

// The branch and commit to look at, or { stays } with why there is none.
async function finished(api, env) {
  if (env.DROP_WORKFLOW === 'Pull request dropped') {
    const m = /^Pull request ([1-9][0-9]*) dropped$/.exec(env.DROP_TITLE || '');
    if (!m) { throw new Error('the run is named "' + env.DROP_TITLE + '", which names no pull request. Nothing was deleted.'); }
    const pull = await read(api, 'pulls/' + m[1], 'read pull request #' + m[1]);
    const is = '#' + m[1];
    if (pull.merged) { return { stays: is + ' merged, and GitHub deletes that branch itself' }; }
    if (pull.state !== 'closed') { return { stays: is + ' is open again' }; }
    if (!pull.head.repo || pull.head.repo.full_name !== env.GITHUB_REPOSITORY) { return { stays: is + ' came from another repository' }; }
    if (pull.labels.some(l => l.name === STANDING)) { return { stays: is + ' is the standing "' + STANDING + '" pull request, which Promote-Waits.ps1 reopens' }; }
    return { branch: pull.head.ref, commit: pull.head.sha };
  }
  const branch = env.DROP_BRANCH || '';
  if (!MEASURE.test(branch)) { return { stays: '"' + branch + '" is not named measure/<what>, so it is no measurement' }; }
  for (const status of ['in_progress', 'queued', 'waiting', 'pending', 'requested']) {
    const runs = await read(api, 'actions/runs?per_page=100&status=' + status + '&branch=' + encodeURIComponent(branch), 'list the runs of ' + branch);
    const others = runs.workflow_runs.filter(r => String(r.id) !== String(env.DROP_RUN));
    if (others.length) { return { stays: branch + ' has another run that has not ended (' + others[0].id + ')' }; }
  }
  return { branch, commit: env.DROP_COMMIT };
}

// Returns what was done, in words. Throws when GitHub refused.
async function drop(api, env) {
  const found = await finished(api, env);
  if (found.stays) { return 'STAYS ' + found.stays; }
  const { branch, commit } = found;
  if (LIVES_ON.concat(env.DROP_DEFAULT || []).includes(branch)) { return 'STAYS ' + branch + ' lives on with no pull request'; }
  const at = 'git/ref/heads/' + refPath(branch);
  const has = await api('GET', at);
  if (has.code === 404) { return 'GONE ' + branch; }
  if (has.code !== 200) { throw new Error('GitHub would not say where ' + branch + ' is (' + has.said + '). Nothing was deleted.'); }
  const tip = has.body.object.sha;
  if (tip !== commit) { return 'STAYS ' + branch + ' is at ' + tip + ', not ' + commit + ': something was pushed to it since'; }
  const owner = env.GITHUB_REPOSITORY.split('/')[0];
  const name = encodeURIComponent(branch);
  const from = await read(api, 'pulls?state=open&per_page=100&head=' + owner + ':' + name, 'list the open pull requests from ' + branch);
  const onto = await read(api, 'pulls?state=open&per_page=100&base=' + name, 'list the open pull requests onto ' + branch);
  const open = from.concat(onto).map(p => '#' + p.number);
  if (open.length) { return 'STAYS ' + branch + ': ' + open.join(', ') + ' is open and comes from it or is built onto it'; }
  const gone = await api('DELETE', 'git/refs/heads/' + refPath(branch));
  if (gone.code === 204) { return 'DELETED ' + branch + ' ' + commit; }
  // 422 is the branch gone between the read and the delete, or a rule that
  // refuses it (#4177). Only a second read tells them apart.
  if (gone.code === 422 && (await api('GET', at)).code === 404) { return 'GONE ' + branch; }
  throw new Error('GitHub did not delete ' + branch + ' (' + gone.said + ').');
}

if (require.main === module) {
  drop(github(process.env), process.env).then(
    said => note('notice', said),
    e => { note('error', e.message); process.exitCode = 1; });
}

module.exports = { drop, github, LIVES_ON, STANDING };
