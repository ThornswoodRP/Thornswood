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
// runs, so a pull request held between that read and the queue's merge, a
// few seconds, still lands.
//
// Once it is ready for review, or its auto-merge is on again, it can go back
// in the queue: Auto-Merge.js puts it on again after its next push, as it
// does for any pull request the queue let go for a failed check.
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
  const events = [];
  try {
    pr = (await get(base, token, '/repos/' + repo + '/pulls/' + n)).body;
    for (let page = '/repos/' + repo + '/issues/' + n + '/timeline?per_page=100'; page;) {
      const r = await get(base, token, page);
      for (const e of r.body) events.push(e);
      page = r.next;
    }
  } catch (e) {
    say('::error::pull request #' + n + ' could not be read, so the queue may not land it: ' + e.message);
    return 1;
  }
  const why = held(pr, events);
  if (why) {
    say('::error::' + why + ', so the queue may not land it (#7111). Once it is ready for review, or its auto-merge is on again, it can go back in the queue.');
    return 1;
  }
  say('#' + n + ' is not a draft, and nothing turned its auto-merge off since it entered the queue.');
  return 0;
}

module.exports = { queueNumber, held, check, QUEUE_BRANCH };

if (require.main === module) {
  // A function's promise, so a stop is a return and not node's exit
  // function, which can hang on Node 24 (#6036).
  check(process.env, (l) => console.log(l))
    .then((code) => { process.exitCode = code; })
    .catch((e) => { console.log('::error::' + e.message); process.exitCode = 1; });
}
