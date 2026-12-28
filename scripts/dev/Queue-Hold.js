#!/usr/bin/env node
// scripts/dev/Queue-Hold.js
//
// Refuses the merge queue's merge of a pull request that someone held after
// it entered the queue: one that is a draft, or one whose auto-merge was
// turned off after it was put in the queue (#7111).
//
// WHY. GitHub's merge queue keeps a pull request it took in when the pull
// request is made a draft or has auto-merge turned off, and lands it once
// the checks main's ruleset requires pass on the queue's merge of it. Only
// taking it out of the queue stops it. #7072 was made a draft at 6:12 PM MT
// on 26 Nov, two minutes after it entered the queue, to wait for the engine
// pin, and the queue landed it at 6:41 PM; #7107 reverted it.
//
// HOW. build-pr.yml's last job, "Build check result", one of the checks the
// ruleset requires, runs this on the queue's run (merge_group) before it
// says the build passed. The queue's branch names the pull request
// (gh-readonly-queue/main/pr-<number>-<commit>); this reads it as it is
// now, and its timeline, through the API with the run's own token, which
// only reads. A draft, or an auto_merge_disabled event after the newest
// added_to_merge_queue one, fails the check, and the queue lets the pull
// request go with its check failed. Main's queue groups by ALLGREEN, so a
// held pull request ahead in the queue does not land on a later one's pass:
// it needs its own check to pass. It reads the state when that last job
// runs, so a pull request held between that read and the queue's merge, under
// a minute, still lands. The build's first job runs it too, so one that is
// already held when it enters is refused before the rest of its build starts.
//
// Once it is ready for review, or its auto-merge is on again, it can go back
// in the queue: Auto-Merge.js puts it on again after its next push, as it
// does for any pull request the queue let go for a failed check.
//
// A CLAUDE BRANCH WITHOUT ITS CARD (#6392). A Claude or Codex session's pull request
// that changes what runs on the live box merges only on Patrick's Main card
// for its head (scripts/ops/Auto-Merge.js, which leaves it off auto-merge).
// Bramble turns auto-merge on once he authorizes a head, and GitHub keeps it
// on when a cloud thread pushes again, so on 16 Nov #6243's new head,
// 85fa1e8, entered the queue on 605eecd's card, four minutes before Bramble
// opened the new head's. So on the queue's run this also reads the files the
// pull request changes and Bramble's comments on it, and for a claude/
// branch whose files Auto-Merge.js counts as the box's it fails unless
// Bramble said Patrick authorized that head, or that his yes for an earlier
// head carries to it ("<!-- tw:main-card:<head> -->"). Which files count is
// read from main's verb lists and records/remote-commands.json, checked out
// at the queue's base, so the pull request cannot change what holds it.
//
//     node scripts/dev/Queue-Hold.js
//
// Reads QUEUE_REF (github.event.merge_group.head_ref), GITHUB_REPOSITORY,
// GH_TOKEN and GITHUB_API_URL (https://api.github.com when unset). Exits 0
// when the pull request is not held, 1 when it is or cannot be read.
'use strict';

const QUEUE_BRANCH = /^(?:refs\/heads\/)?gh-readonly-queue\/[^/]+\/pr-(\d+)-[0-9a-f]{40}$/;

// The pull request number the queue's branch names, or null.
function queueNumber(ref) {
  const m = QUEUE_BRANCH.exec(String(ref || ''));
  return m ? Number(m[1]) : null;
}

// Why the queue must not land it ('' when nothing holds it), from the pull
// request as the API gives it and its timeline's events, oldest first.
function held(pr, events) {
  if (pr && pr.draft) return '#' + pr.number + ' is a draft';
  let added = -1;
  (events || []).forEach((e, i) => { if (e && e.event === 'added_to_merge_queue') added = i; });
  if (added < 0) return '';
  for (let i = added + 1; i < events.length; i++) {
    const e = events[i];
    if (e && e.event === 'auto_merge_disabled') {
      const who = e.actor && e.actor.login ? ' by ' + e.actor.login : '';
      return '#' + pr.number + "'s auto-merge was turned off" + who + (e.created_at ? ' at ' + e.created_at : '') + ', after it entered the queue';
    }
  }
  return '';
}

// The box's files and the card rules, as main has them (#6392).
const AUTO_MERGE = require('../ops/Auto-Merge.js');
const BRAMBLE_LOGIN = 'thornswood-bramble[bot]';
const CARD_SAYS = /Patrick authorized this head|Patrick's yes for [0-9a-f]+ carries to this head/;
/*
  PATRICK'S OWN WORDS, WHEN BRAMBLE CANNOT POST (Patrick, 10 Dec 2026: "you
  fucking do it like I fucking asked", with Bramble out of usage). A comment
  from Patrick's account that names the head in the marker, says it records
  his words from a session, and quotes them on a line of its own:

      Patrick authorized this head, abc1234, in his own words in a session.
      Patrick: "<what he said>"

      <!-- tw:main-card:<head> -->

  The card's own wording from his account still holds a head: sessions sign
  in as him, so the words alone say nothing. This form says it is a session
  writing down what he said, and carries what he said for him to see.
*/
const PATRICK_LOGIN = 'EvilPatrick06';
const PATRICK_SAYS = /Patrick authorized this head, [0-9a-f]{7,40}, in his own words in a session\.\s*\n\s*Patrick: "[^"\n]{3,}"/;

// Why the queue must not land it for want of its card ('' when it needs none
// or has one): pr as the API gives it, paths every file it changes, scripts
// what Auto-Merge.js counts as the box's (boxScripts), comments its
// conversation's comments.
function cardHeld(pr, paths, scripts, comments) {
  if (!AUTO_MERGE.CLAUDE_BRANCH_RE.test((pr && pr.head && pr.head.ref) || '')) return '';
  const box = AUTO_MERGE.boxFiles(paths || [], scripts || []);
  if (!box.length) return '';
  const head = String((pr.head && pr.head.sha) || '').toLowerCase();
  const marker = '<!-- tw:main-card:' + head + ' -->';
  const ok = head && (comments || []).some((c) => c && c.user && typeof c.body === 'string' &&
    c.body.indexOf(marker) >= 0 &&
    ((c.user.login === BRAMBLE_LOGIN && CARD_SAYS.test(c.body)) ||
     (c.user.login === PATRICK_LOGIN && PATRICK_SAYS.test(c.body))));
  if (ok) return '';
  const named = box.slice(0, 3).join(', ') + (box.length > 3 ? ', ...' : '');
  return '#' + pr.number + ' is ' + AUTO_MERGE.sessionOf(pr.head.ref) + ' branch that changes what runs on the live box (' + named +
    '), and Patrick has not authorized its head, ' + head.slice(0, 7) + ', on its Main card';
}

// One GET of the REST API, and the next page's address from its Link line.
async function get(base, token, path) {
  const url = /^https?:/.test(path) ? path : base.replace(/\/$/, '') + path;
  const r = await fetch(url, {
    headers: { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json', 'User-Agent': 'thornswood-queue-hold' },
  });
  if (r.status !== 200) throw new Error('GET ' + url + ' answered ' + r.status);
  const next = /<([^>]+)>;\s*rel="next"/.exec(r.headers.get('link') || '');
  return { body: await r.json(), next: next ? next[1] : null };
}

async function check(env, say) {
  const n = queueNumber(env.QUEUE_REF);
  if (!n) { say("::error::the merge queue's branch names no pull request: " + (env.QUEUE_REF || '(none)')); return 1; }
  const repo = env.GITHUB_REPOSITORY, token = env.GH_TOKEN;
  if (!repo || !token) { say('::error::GITHUB_REPOSITORY and GH_TOKEN must be set'); return 1; }
  const base = env.GITHUB_API_URL || 'https://api.github.com';
  let pr;
  const events = [], paths = [], comments = [];
  const all = async (first, out) => {
    for (let page = first; page;) {
      const r = await get(base, token, page);
      for (const e of r.body) out.push(e);
      page = r.next;
    }
  };
  try {
    pr = (await get(base, token, '/repos/' + repo + '/pulls/' + n)).body;
    await all('/repos/' + repo + '/issues/' + n + '/timeline?per_page=100', events);
    const files = [];
    await all('/repos/' + repo + '/pulls/' + n + '/files?per_page=100', files);
    for (const f of files) { if (f && f.filename) paths.push(f.filename); if (f && f.previous_filename) paths.push(f.previous_filename); }
    await all('/repos/' + repo + '/issues/' + n + '/comments?per_page=100', comments);
  } catch (e) {
    say('::error::pull request #' + n + ' could not be read, so the queue may not land it: ' + e.message);
    return 1;
  }
  const why = held(pr, events);
  if (why) {
    say('::error::' + why + ', so the queue may not land it (#7111). Once it is ready for review, or its auto-merge is on again, it can go back in the queue.');
    return 1;
  }
  let scripts;
  try {
    scripts = AUTO_MERGE.boxScripts(env.CARD_ROOT || require('path').join(__dirname, '..', '..'));
  } catch (e) {
    say("::error::main's verb lists or " + AUTO_MERGE.REMOTE_RECORD + ' could not be read, so the queue may not land #' + n + ': ' + e.message);
    return 1;
  }
  const card = cardHeld(pr, paths, scripts, comments);
  if (card) {
    say('::error::' + card + ', so the queue may not land it (#6392). Bramble puts it back on auto-merge once Patrick authorizes that head.');
    return 1;
  }
  say('#' + n + ' is not a draft, nothing turned its auto-merge off since it entered the queue, and it needs no Main card or has one for its head.');
  return 0;
}

module.exports = { queueNumber, held, cardHeld, check, QUEUE_BRANCH, BRAMBLE_LOGIN };

if (require.main === module) {
  // A function's promise, so a stop is a return and not node's exit
  // function, which can hang on Node 24 (#6036).
  check(process.env, (l) => console.log(l))
    .then((code) => { process.exitCode = code; })
    .catch((e) => { console.log('::error::' + e.message); process.exitCode = 1; });
}
