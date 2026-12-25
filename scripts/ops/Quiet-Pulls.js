#!/usr/bin/env node
// scripts/ops/Quiet-Pulls.js
//
// Hands every open pull request nobody is moving to somebody (#10168). Run
// once a day by .github/workflows/quiet-pulls.yml, with main's copy.
//
//     node scripts/ops/Quiet-Pulls.js [-DryRun]
//
// WHY. On 23 Dec 2026, 98 pull requests were open here and 51 of them were
// over nine days old. The nightly named every one, every night, on one issue
// that wakes nobody, and a Claude thread that ends leaves its pull request
// with no owner at all. Each one then drifts from main until it cannot merge.
//
// WHO IS TOLD. The open pull request labelled "notice: main approval"
// (Promote-Waits.ps1) is the one a Claude session is always subscribed to, and
// a comment on it wakes that session. Bramble hands a thread a fault the same
// way. This leaves one comment there with a line for each quiet pull request
// and the thread or branch it came from.
//
// WHICH ONES. In this repository, the engine fork and the Bots' repository:
//   - one GitHub shows no change on for QUIET days, a draft or a held one too;
//   - one whose body says what it waits for, in a line of its own such as
//         Waits for: #7836, ThornswoodRP/skymp#468
//     is left alone while any of those is open. The day all of them are
//     closed it is named, unless it changed after that, however short a time
//     it has been quiet: that is the hold nobody saw end.
//   - a Bot's or Dependabot's is Bramble's, who hands it back each morning, so
//     it is named only after BRAMBLE days.
// Never the standing pull request itself, nor one of Djinn's, which is theirs.
//
// It says the same one again each day until somebody moves it, closes it or
// writes what it waits for. Nothing quiet is no comment.
//
// Anything GitHub refuses is an error and exits 1, with nothing left out
// quietly. Reads GITHUB_REPOSITORY, GH_TOKEN and GITHUB_API_URL
// (https://api.github.com when unset). tests/test-10168-quiet-pulls.js runs it
// against a stand-in GitHub.
'use strict';

const QUIET = 2;
const BRAMBLE = 7;
const STANDING = 'notice: main approval';
const BESIDE = ['ThornswoodRP/skymp', 'ThornswoodRP/TWHermesAgents'];
const THEIRS = ['WiccanDjinn'];
const BOTS = /^(bramble|rift|sprocket|echo|magpie|wisp|dependabot)\//;
const THREAD = /https:\/\/claude\.ai\/code\/project\/[\w-]+\?thread=[\w-]+/;
const DAY = 24 * 60 * 60 * 1000;

function github(env) {
  const base = env.GITHUB_API_URL || 'https://api.github.com';
  return async (method, path, body) => {
    const r = await fetch(base + '/repos/' + path, {
      method,
      headers: { Authorization: 'Bearer ' + env.GH_TOKEN, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'thornswood-quiet-pulls' },
      body: body === undefined ? undefined : JSON.stringify(body)
    });
    const text = await r.text();
    const got = text.trim() ? JSON.parse(text) : null;
    if (!r.ok) { throw new Error('GitHub said HTTP ' + r.status + (got && got.message ? ' (' + got.message + ')' : '') + ' to ' + method + ' ' + path); }
    return got;
  };
}

async function openPulls(api, repo) {
  const all = [];
  for (let page = 1; ; page++) {
    const got = await api('GET', repo + '/pulls?state=open&per_page=100&page=' + page);
    all.push(...got);
    if (got.length < 100) { return all; }
  }
}

// What a body's "Waits for:" lines name, each as owner/repo#number.
function waitsFor(body, repo) {
  const named = [];
  for (const line of String(body || '').split(/\r?\n/)) {
    const m = /^\s*(?:[-*]\s+)?Waits for:(.*)$/i.exec(line);
    if (!m) { continue; }
    for (const r of m[1].matchAll(/(?:https:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/(?:issues|pull)\/|([\w.-]+\/[\w.-]+)?#)([1-9]\d*)/g)) {
      named.push((r[1] || r[2] || repo) + '#' + r[3]);
    }
  }
  return [...new Set(named)];
}

const isStanding = p => p.labels.some(l => l.name === STANDING);
const day = at => new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'America/Denver' });

// The quiet pull requests of one repository, each with why it is named.
async function quiet(api, repo, now) {
  const found = [];
  for (const p of await openPulls(api, repo)) {
    if (isStanding(p) || THEIRS.includes(p.user.login)) { continue; }
    const moved = Date.parse(p.updated_at);
    const refs = waitsFor(p.body, repo);
    let over = 0;
    if (refs.length) {
      const on = await Promise.all(refs.map(r => api('GET', r.replace('#', '/issues/'))));
      if (on.some(i => i.state === 'open')) { continue; }
      over = Math.max(...on.map(i => Date.parse(i.closed_at)));
    }
    if (over > moved) {
      found.push({ p, why: 'what it waited for (' + refs.join(', ') + ') is closed since ' + day(over) });
    } else if (now - moved >= (BOTS.test(p.head.ref) ? BRAMBLE : QUIET) * DAY) {
      found.push({ p, why: 'nothing on it since ' + day(moved) });
    }
  }
  return found;
}

function line(home, repo, { p, why }) {
  const ref = (repo === home ? '' : repo) + '#' + p.number;
  const marks = [p.draft && 'a draft', p.labels.some(l => l.name === 'held') && 'held', p.auto_merge && 'on auto-merge'].filter(Boolean);
  const thread = THREAD.exec(p.body || '');
  return '- ' + ref + ' ' + p.title + (marks.length ? ' (' + marks.join(', ') + ')' : '') + ': ' + why + '; ' +
    (thread ? 'its thread is ' + thread[0] : 'its branch is `' + p.head.ref + '`') + '.';
}

async function run(api, env, now, dry) {
  const home = env.GITHUB_REPOSITORY;
  const lines = [];
  for (const repo of [home, ...BESIDE]) {
    for (const f of await quiet(api, repo, now)) { lines.push(line(home, repo, f)); }
  }
  if (!lines.length) { return 'no open pull request has gone quiet'; }
  const body = 'For the threads behind the pull requests that went quiet, ' + lines.length + ' today.\n\n' + lines.join('\n') +
    '\n\nEach goes to its thread, and one whose thread is gone or whose work is Codex\'s goes to a thread that takes it over. ' +
    'It is finished, or closed with a line saying what replaced it, or its body gets a line `Waits for: #<number>` naming what it waits for. ' +
    'The ones still quiet tomorrow are named again.';
  if (dry) { return body; }
  const inbox = (await openPulls(api, home)).filter(isStanding).sort((a, b) => a.number - b.number)[0];
  if (!inbox) { throw new Error('no open pull request carries the label "' + STANDING + '", so nobody was told about:\n' + lines.join('\n')); }
  await api('POST', home + '/issues/' + inbox.number + '/comments', { body });
  return 'told on #' + inbox.number + ':\n' + lines.join('\n');
}

if (require.main === module) {
  run(github(process.env), process.env, Date.now(), process.argv.includes('-DryRun')).then(
    said => console.log(said),
    e => { console.log('::error title=Quiet pull requests::' + e.message.replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A')); process.exitCode = 1; });
}

module.exports = { run, waitsFor, STANDING, QUIET, BRAMBLE };
