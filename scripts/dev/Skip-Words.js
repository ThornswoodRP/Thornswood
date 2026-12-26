// Fails a pull request whose merge would tell GitHub to start no workflow
// (#10242).
//
// WHY. GitHub starts no push run for a commit whose message holds one of its
// skip instructions, and says nothing about it. A squash merge's message is
// the pull request's title and the messages of all its commits, so an
// instruction in any one of them, even the first commit of a draft, reaches
// main. On 23 Dec 2026 pull request 10235's first commit held one. The merge
// (97d3204f) started no Merge release, Engine pin or CodeQL run, nothing
// turned red, and the fixes it carried had no Dev release.
//
// WHAT IT READS. In the merge queue, the message of the commit the queue is
// about to put on main, from the event: that is the text GitHub will read.
// On a pull request, its title and its commits' messages, so the owner hears
// of it before the queue does. GitHub reads a pull request's body for
// neither, so a body may name the instructions.
//
// The words are GitHub's own list ("Skip workflow runs" in its docs). It
// reads skip-checks only as the last lines of a message; here it counts on
// any line of its own, since a squash can move it.
//
// .github/workflows/pr-body.yml runs it in the required job "Release note".
//
//     node scripts/dev/Skip-Words.js   (REPO and GH_TOKEN set, and QUEUED
//                                      with QUEUE_MESSAGE, PR_NUMBER or
//                                      HEAD_REF)
'use strict';

const WORDS = ['[skip ci]', '[ci skip]', '[no ci]', '[skip actions]', '[actions skip]'];

// The first skip instruction a message holds, or null.
function found(message) {
  const text = String(message || '');
  const low = text.toLowerCase();
  const word = WORDS.find((w) => low.includes(w));
  if (word) return word;
  const line = /^[ \t]*(skip-checks:[ \t]*true)[ \t]*\r?$/im.exec(text);
  return line ? line[1] : null;
}

// Every page of a pull request's commits.
async function commitsOf(api, repo, number) {
  const out = [];
  for (let page = 1; ; page++) {
    const part = await api(`/repos/${repo}/pulls/${number}/commits?per_page=100&page=${page}`);
    out.push(...part);
    if (part.length < 100) return out;
  }
}

// What holds an instruction: [{ where, word }]. env is what the workflow
// gives; it throws when it cannot tell what to read, so nothing unread passes.
async function read(api, env) {
  if (env.QUEUED === 'true') {
    if (!String(env.QUEUE_MESSAGE || '').trim()) throw new Error("the merge queue's commit has no message to read");
    const word = found(env.QUEUE_MESSAGE);
    return word ? [{ where: 'the message this merge would put on main', word }] : [];
  }
  let number = env.PR_NUMBER;
  if (!number) {
    // Started by hand on a branch, as engine-pin.yml does.
    const head = encodeURIComponent(env.REPO.split('/')[0] + ':' + env.HEAD_REF);
    const open = await api(`/repos/${env.REPO}/pulls?state=open&head=${head}`);
    if (open.length !== 1) throw new Error(`${env.HEAD_REF} heads ${open.length} open pull requests, not one`);
    number = open[0].number;
  }
  const pr = await api(`/repos/${env.REPO}/pulls/${number}`);
  const out = [];
  const title = found(pr.title);
  if (title) out.push({ where: "the pull request's title", word: title });
  for (const c of await commitsOf(api, env.REPO, number)) {
    const word = found(c.commit.message);
    if (word) out.push({ where: `commit ${c.sha.slice(0, 9)} "${c.commit.message.split('\n')[0]}"`, word });
  }
  return out;
}

async function check(api, env, say) {
  const bad = await read(api, env);
  for (const b of bad) say(`::error::${b.where} holds ${b.word}`);
  if (!bad.length) { say('no message this merge carries tells GitHub to start no workflow'); return 0; }
  say("Main's merge would carry that, and GitHub would start no release for it. Take it out: reword the commit on "
    + 'your own branch (git commit --amend for the last one, git rebase -i for an older one) and push it with '
    + '--force-with-lease, or edit the title.');
  return 1;
}

function github(token) {
  return async (path) => {
    const r = await fetch('https://api.github.com' + path, {
      headers: { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json', 'User-Agent': 'thornswood-skip-words' },
    });
    const text = await r.text();
    if (r.status >= 300) throw new Error('HTTP ' + r.status + ': ' + text.slice(0, 300));
    return JSON.parse(text);
  };
}

module.exports = { WORDS, found, read, check };

if (require.main === module) {
  const code = cli();
  if (code !== undefined) process.exitCode = code;
}
// Run as a program. A function, so a stop is a return and not node's exit
// function, which can hang on Node 24 (#6036).
function cli() {
  if (!process.env.REPO || !process.env.GH_TOKEN) { console.log('REPO and GH_TOKEN must be set'); return 2; }
  check(github(process.env.GH_TOKEN), process.env, (l) => console.log(l))
    .then((code) => { process.exitCode = code; })
    .catch((e) => { console.log('::error::the messages could not be read: ' + e.message); process.exitCode = 1; });
}
