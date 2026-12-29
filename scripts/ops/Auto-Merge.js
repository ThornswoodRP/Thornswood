// Puts every open pull request on auto-merge, and puts back one the merge
// queue let go for a reason that was not the pull request's own (Patrick,
// 2 Nov 2026: "Every green PR must merge without anyone touching it: every
// PR goes on auto-merge when it opens, dropped PRs go back in the queue").
//
// .github/workflows/auto-merge.yml runs it from main, with that run's own
// token, after every build of a pull request, after every push to main and
// by hand. It never reads a pull request's code. The merge queue lands each
// one once main's ruleset is satisfied, so turning auto-merge on is all it
// does: no merge, no push, no comment.
//
// A pull request is put on auto-merge when it is open, not a draft, from
// this repository, not somebody's whose work is hands off (HANDS_OFF), not
// already on auto-merge or in the queue, and has no conflict with main.
//
// One labelled OUTSIDE_LABEL is left off too: it carries the work of
// somebody outside the team, and that merges only when Patrick says so for
// that person (8 Nov 2026: "don't ever let them auto merge tho unless I saw
// that even if the PR is good unless I specficallyt say that I want that
// person to automerge"). A fork's own pull request is already left off.
//
// Two are left off (Patrick's yes on Bramble's card, 2 Nov 2026, "Add the two
// skips"). One that changes what runs on the live box, unless it is
// Patrick's: a workflow, the deploy gate, a verb list, a script a verb runs
// or a file a verb reads from main to decide what it does on the box, such as
// the keys Grant-BoxKey puts there (BOX_DIRS, VERB_LISTS, and the scripts and
// 'reads' main's two verb lists name; #5726), or a script that changes the
// box itself over ssh or scp, as records/remote-commands.json maps it
// (REMOTE_RECORD, #7443: Reset-Character.ps1, admin class, changed with no
// card on #7439, as no verb names it). A Claude or Codex session's
// (CLAUDE_BRANCH) counts as somebody else's here, though GitHub names
// Patrick as its author: cloud threads open their pull requests with his
// sign-in, and 17 that changed what runs on the box merged that way with no
// card between 13 and 15 Nov 2026 (Ops #353; Patrick's A on his page, 15 Nov
// 2026: "Claude branches wait for the card"). It waits for his Main card in
// the Hermes app, which Bramble opens, like a Bot's. And a
// Bot's (BOT_BRANCH) without Bramble's approving review at its head commit:
// Bramble reviews the Bots' work and turns auto-merge on for it itself.
//
// One the queue let go stays off when it was let go at the commit it is on
// now for a reason of its own: a failed check of the queue's merge of it, a
// conflict, or a person taking it out. Putting that back unchanged would only run the same failure
// again, so it is its owner's (Bramble hands it back with the run's link,
// bramble-duties section 2), and a new push puts it on again. One let go for
// anything else (the queue cleared or rolled back, a check that never
// started in time, a rule that changed) goes back on now. So does one let go
// for a check main was failing too, at the moment main passes it again
// (#10376): main-failures.yml runs the failed harnesses on main without the
// pull request and keeps what it found, and Main-Failures.js says the rule.
//
//     node scripts/ops/Auto-Merge.js            (GH_TOKEN and REPO set)
//     node scripts/ops/Auto-Merge.js --dry-run  (says what it would do)
'use strict';

const HANDS_OFF = ['WiccanDjinn', 'Jhinswife'];
// GitHub's reasons (the pull_request "dequeued" event's list) for letting a
// pull request go that are not the pull request's own doing: the queue was
// cleared or rolled back, its check never came back in time, a rule
// changed, or GitHub could not reach it. Every other reason (a failed
// check, a conflict, a bad merge, taken out by hand, unknown) is its
// owner's to answer. The sweep reads the reason from the timeline's
// RemovedFromMergeQueueEvent, which spells it in lower case with
// underscores (checks_timed_out, failed_checks), not as the webhook does
// (CI_TIMEOUT); each pattern takes any separator, so both match. Written
// "timed out" with a space only, the timeline's checks_timed_out read as a
// failed check, and #8155 sat out of the queue with every check green
// (#8202).
const NOT_ITS_OWN = /queue.?cleared|roll.?back|timed?.?out|branch.?protection|unreachable/i;

// What runs on the live box: every workflow, the deploy gate, the two verb
// lists, each script a verb of theirs runs and each file or folder a verb
// says it reads (verbScripts reads both).
const BOX_DIRS = ['.github/workflows/', 'scripts/vps/gate/'];
const VERB_LISTS = ['scripts/vps/gate/verbs.json', 'scripts/release/nexus-verbs.json'];
// Every call under scripts/ that reaches the box, with the class it needs
// (#2182; tests/test-remote-command-map.ps1 keeps it in step with the code).
// Two classes change nothing there: 'read-status' only reads, and a
// 'transport' carries what its caller hands it, the caller being the row
// that counts. Every other class, a new one too, changes the box: 'admin' is
// work outside the gate verbs (installs, services, keys, secrets, and
// scripts such as Reset-Character.ps1), the rest stage, swap, put back,
// send the feed or start and stop a task.
const REMOTE_RECORD = 'records/remote-commands.json';
const CHANGES_NOTHING = ['read-status', 'transport'];
const PATRICK = 'EvilPatrick06';
const OUTSIDE_LABEL = 'outside work';
// A Bot's branch, as the Bots' policy names it (Thornswood-Hermes
// policy.yaml, branches.pattern), and Bramble's App, whose review counts.
const BOT_BRANCH = /^(bramble|rift|sprocket|echo|magpie|wisp)\/[0-9]+-[a-z0-9][a-z0-9-]{0,60}$/;
const BRAMBLE = /^thornswood-bramble(\[bot\])?$/;
// A Claude or Codex session's branch: claude/<what>, from a cloud thread or a
// session on a machine of the team's (CLAUDE.md, "On the shipping machine"),
// or codex/<what>, ChatGPT's Codex lane. Both open their pull requests with
// Patrick's sign-in, so neither is his yes (his A on q-8078-codex-box-prs,
// 7 Dec 2026: Codex's #8078 changed Build-LastPlugin.py, a verb's file, and
// went on auto-merge as his own with no card). Bramble opens a Codex pull
// request's card and queues the head he authorizes, as it does a Claude
// session's.
const CLAUDE_BRANCH = /^(claude|codex)\//;

// Whose session a branch CLAUDE_BRANCH matches is, for what is said about it.
function sessionOf(ref) {
  return /^codex\//.test(ref || '') ? "a Codex session's" : "a Claude session's";
}

// The scripts main's verb lists name, and what each verb says it reads from
// main ('reads': a file, or a folder ending in /), read from the checkout.
function verbScripts(root) {
  const fs = require('fs');
  const path = require('path');
  const out = [];
  for (const f of VERB_LISTS) {
    const verbs = JSON.parse(fs.readFileSync(path.join(root, f), 'utf8')).verbs || {};
    for (const k of Object.keys(verbs)) {
      if (verbs[k].script) out.push(verbs[k].script);
      for (const r of verbs[k].reads || []) { if (typeof r === 'string' && r) out.push(r); }
    }
  }
  return out;
}

// The scripts the record names for a call that changes the box: each sends
// its own work there over ssh or scp, so a change to one changes what is done
// on the box the way a verb's script does, whether or not a verb names it
// (#7443). A call with no class counts as one that changes it.
function remoteScripts(root) {
  const fs = require('fs');
  const path = require('path');
  const calls = JSON.parse(fs.readFileSync(path.join(root, REMOTE_RECORD), 'utf8')).calls;
  if (!Array.isArray(calls) || !calls.length) throw new Error(REMOTE_RECORD + ' lists no calls');
  const out = [];
  for (const c of calls) {
    if (!c || typeof c.script !== 'string' || !c.script) throw new Error(REMOTE_RECORD + ' has a call with no script');
    if (CHANGES_NOTHING.indexOf(c.class) < 0 && out.indexOf(c.script) < 0) out.push(c.script);
  }
  return out;
}

// Everything whose change waits for Patrick's card: the verb lists' scripts
// and reads, and the record's scripts that change the box.
function boxScripts(root) {
  return verbScripts(root).concat(remoteScripts(root));
}

// The files it changes that run on the box, or that a verb acts on there.
// An entry of scripts that ends in / is a folder: every file under it counts.
function boxFiles(paths, scripts) {
  const under = (p, d) => d.slice(-1) === '/' ? p.indexOf(d) === 0 : p === d;
  return paths.filter((p) => BOX_DIRS.some((d) => p.indexOf(d) === 0) || VERB_LISTS.indexOf(p) >= 0 || scripts.some((s) => under(p, s)));
}

const QUERY = `query($owner: String!, $name: String!, $after: String) {
  repository(owner: $owner, name: $name) {
    pullRequests(states: OPEN, first: 50, after: $after, orderBy: {field: CREATED_AT, direction: ASC}) {
      pageInfo { hasNextPage endCursor }
      nodes {
        id number isDraft isCrossRepository baseRefName headRefName headRefOid mergeable isInMergeQueue
        author { login }
        labels(first: 30) { nodes { name } }
        files(first: 100) { pageInfo { hasNextPage endCursor } nodes { path } }
        reviews(last: 50, states: [APPROVED]) { nodes { author { login } commit { oid } } }
        autoMergeRequest { enabledAt }
        timelineItems(last: 1, itemTypes: [REMOVED_FROM_MERGE_QUEUE_EVENT, PULL_REQUEST_COMMIT, HEAD_REF_FORCE_PUSHED_EVENT]) {
          nodes { __typename ... on RemovedFromMergeQueueEvent { createdAt reason } }
        }
      }
    }
  }
}`;

// The rest of a pull request's files, past its first hundred.
const FILES = `query($owner: String!, $name: String!, $number: Int!, $after: String) {
  repository(owner: $owner, name: $name) {
    pullRequest(number: $number) { files(first: 100, after: $after) { pageInfo { hasNextPage endCursor } nodes { path } } }
  }
}`;

const ENABLE = `mutation($id: ID!) {
  enablePullRequestAutoMerge(input: {pullRequestId: $id, mergeMethod: SQUASH}) {
    pullRequest { number autoMergeRequest { enabledAt } }
  }
}`;

// What to do with one pull request: [true, why] to turn auto-merge on,
// [false, why] to leave it.
// pr.paths is every file it changes; scripts, the verb scripts; verdicts,
// what Main-Failures.js found of each drop, by pull request number.
function judge(pr, base, scripts, verdicts) {
  if (pr.baseRefName !== base) return [false, 'aimed at ' + pr.baseRefName + ', not ' + base];
  if (pr.isDraft) return [false, 'a draft'];
  if (pr.isCrossRepository) return [false, 'from another repository'];
  const who = (pr.author && pr.author.login) || '';
  if (HANDS_OFF.indexOf(who) >= 0) return [false, who + "'s, which is hands off"];
  if (((pr.labels || {}).nodes || []).some((l) => l && l.name === OUTSIDE_LABEL)) {
    return [false, "it carries an outside contributor's work ('" + OUTSIDE_LABEL + "'), which merges only on Patrick's word"];
  }
  if (pr.autoMergeRequest) return [false, 'already on auto-merge'];
  if (pr.isInMergeQueue) return [false, 'already in the queue'];
  if (pr.mergeable === 'CONFLICTING') return [false, 'it conflicts with ' + base + '; its owner brings ' + base + ' in'];
  const box = boxFiles(pr.paths || [], scripts || []);
  if (box.length && (who !== PATRICK || CLAUDE_BRANCH.test(pr.headRefName || ''))) {
    const named = box.slice(0, 3).join(', ') + (box.length > 3 ? ', ...' : '');
    if (who === PATRICK) return [false, sessionOf(pr.headRefName) + ' branch that changes what runs on the live box (' + named + '); it merges on Patrick\'s Main card, which Bramble opens'];
    return [false, 'it changes what runs on the live box (' + named + '), and only Patrick\'s goes on by itself'];
  }
  if (BOT_BRANCH.test(pr.headRefName || '')) {
    const reviewed = ((pr.reviews || {}).nodes || []).some((r) => r.author && BRAMBLE.test(r.author.login) && r.commit && r.commit.oid === pr.headRefOid);
    if (!reviewed) return [false, "a Bot's, with no approving review of Bramble's at its head; Bramble reviews it and turns auto-merge on"];
  }
  // The newest of its queue drops, commits and force pushes: when that is a
  // drop, the queue let it go at the commit it is on now. (The drop event's
  // beforeCommit is not the pull request's head: on 2 Nov 2026 the first live
  // run put #5393 straight back after a failed check at its own head, #5470.)
  const last = ((pr.timelineItems || {}).nodes || [])[0];
  const drop = last && last.__typename === 'RemovedFromMergeQueueEvent' ? last : null;
  if (drop) {
    if (NOT_ITS_OWN.test(drop.reason || '')) return [true, 'the queue let it go (' + drop.reason + '), which was not its own doing'];
    // Of this very drop, by its commit and time: a second one is measured anew.
    const v = (verdicts || {})[pr.number];
    if (v && v.head === pr.headRefOid && v.dropped === drop.createdAt) {
      if (v.verdict === 'passes') return [true, 'the queue let it go for main\'s own failure (' + v.why + '), and main passes it now'];
      if (v.verdict === 'main') return [false, 'the queue let it go for main\'s own failure (' + v.why + '); it goes back when main passes'];
    }
    return [false, 'the queue let it go at this commit (' + (drop.reason || 'no reason given') + '); a push with the fix puts it back'];
  }
  return [true, 'open and ready'];
}

// Every file a pull request changes, past the first hundred too.
async function allPaths(gql, owner, name, pr) {
  const files = pr.files || { nodes: [], pageInfo: {} };
  let paths = files.nodes.map((f) => f.path);
  for (let more = files.pageInfo; more && more.hasNextPage;) {
    const next = (await gql(FILES, { owner, name, number: pr.number, after: more.endCursor })).repository.pullRequest.files;
    paths = paths.concat(next.nodes.map((f) => f.path));
    more = next.pageInfo;
  }
  return paths;
}

async function sweep(repo, gql, say, opts) {
  const [owner, name] = repo.split('/');
  const base = (opts && opts.base) || 'main';
  const dry = !!(opts && opts.dryRun);
  const scripts = (opts && opts.scripts) || [];
  let after = null, put = 0, refused = 0;
  for (;;) {
    const data = await gql(QUERY, { owner, name, after });
    const page = data.repository.pullRequests;
    for (const pr of page.nodes) {
      pr.paths = await allPaths(gql, owner, name, pr);
      const [on, why] = judge(pr, base, scripts, opts && opts.verdicts);
      if (!on) { say('#' + pr.number + ' left: ' + why); continue; }
      if (dry) { say('#' + pr.number + ' would go on auto-merge: ' + why); put++; continue; }
      try {
        await gql(ENABLE, { id: pr.id });
        say('#' + pr.number + ' on auto-merge: ' + why);
        put++;
      } catch (e) {
        // GitHub's own refusal, said as it was given; the next run looks again.
        say('#' + pr.number + ' refused by GitHub: ' + e.message);
        refused++;
      }
    }
    if (!page.pageInfo.hasNextPage) break;
    after = page.pageInfo.endCursor;
  }
  say(put + ' put on auto-merge, ' + refused + ' refused');
  return refused ? 1 : 0;
}

function github(token) {
  return async (query, variables) => {
    const r = await fetch('https://api.github.com/graphql', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json', 'User-Agent': 'thornswood-auto-merge' },
      body: JSON.stringify({ query, variables }),
    });
    const body = await r.json().catch(() => ({}));
    if (r.status !== 200 || body.errors) {
      throw new Error('HTTP ' + r.status + ': ' + ((body.errors || []).map(x => x.message).join('; ') || JSON.stringify(body).slice(0, 300)));
    }
    return body.data;
  };
}

module.exports = { CLAUDE_BRANCH_RE: CLAUDE_BRANCH, sessionOf, PATRICK, judge, sweep, allPaths, github, verbScripts, remoteScripts, boxScripts, boxFiles, REMOTE_RECORD, CHANGES_NOTHING, HANDS_OFF, OUTSIDE_LABEL, NOT_ITS_OWN, BOX_DIRS, VERB_LISTS, BOT_BRANCH, QUERY, FILES, ENABLE };

if (require.main === module) {
  const code = cli();
  if (code !== undefined) process.exitCode = code;
}
// Run as a program. A function, so a stop is a return and not node's exit
// function, which can hang on Node 24 (#6036).
function cli() {
  const repo = process.env.REPO, token = process.env.GH_TOKEN;
  if (!repo || !token) { console.log('REPO and GH_TOKEN must be set'); return 2; }
  let scripts;
  try { scripts = boxScripts(require('path').join(__dirname, '..', '..')); }
  catch (e) { console.log('the verb lists or ' + REMOTE_RECORD + ' could not be read, so nothing is put on: ' + e.message); return 1; }
  // What main-failures.yml found, where the workflow's step before this one
  // put it (Main-Failures.js kept). None there when it has kept none yet.
  let verdicts = {};
  const found = process.env.RUNNER_TEMP && require('path').join(process.env.RUNNER_TEMP, 'main-failures', 'main-failures.json');
  if (found && require('fs').existsSync(found)) verdicts = JSON.parse(require('fs').readFileSync(found, 'utf8'));
  sweep(repo, github(token), (l) => console.log(l), { dryRun: process.argv.includes('--dry-run'), scripts, verdicts })
    .then((code) => { process.exitCode = code; })
    .catch((e) => { console.log('the open pull requests could not be read: ' + e.message); process.exitCode = 1; });
}
