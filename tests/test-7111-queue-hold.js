// test-7111-queue-hold.js
//
//     node tests/test-7111-queue-hold.js
//
// #7111. GitHub's merge queue landed #7072 after it was made a draft, two
// minutes after it entered the queue: the queue keeps a pull request that is
// made a draft or has auto-merge turned off once it is in, and lands it when
// the checks main's ruleset requires pass. scripts/dev/Queue-Hold.js, run by
// the "Build check result" job on the queue's run, fails that check for such
// a pull request (tests/test-1306-pr-workflow.js holds where it runs).
//
// What it checks:
//   1. the pull request number is read from the queue's branch, and nothing
//      else is taken for one;
//   2. what counts as held: a draft, or auto-merge turned off after the
//      newest time it entered the queue; not auto-merge turned off before it
//      entered, nor before it entered again;
//   3. the script run against a stand-in for the GitHub API on this computer:
//      #7072 as it was when the queue landed it (a draft) is refused, so is
//      one whose auto-merge was turned off on its timeline's second page, a
//      pull request nobody held passes, and a pull request that cannot be
//      read, or a branch that names none, is refused.
//
// Read only. The stand-in listens on 127.0.0.1 only and is closed at the end.
'use strict';
const http = require('http');
const path = require('path');
const hold = require(path.join(__dirname, '..', 'scripts', 'dev', 'Queue-Hold.js'));

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}
const sha = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4';

// ---- 1. the queue's branch -------------------------------------------------
console.log('the queue\'s branch');
yes('gh-readonly-queue/main/pr-7072-<commit> names #7072', hold.queueNumber('gh-readonly-queue/main/pr-7072-' + sha) === 7072);
yes('  and the same with refs/heads/ in front', hold.queueNumber('refs/heads/gh-readonly-queue/main/pr-7072-' + sha) === 7072);
yes('a branch of someone\'s own names none', hold.queueNumber('claude/7111-queue-hold') === null);
yes('  nor a queue branch with a short commit, or nothing at all',
  hold.queueNumber('gh-readonly-queue/main/pr-7072-e3b0c44') === null && hold.queueNumber('') === null && hold.queueNumber(undefined) === null);

// ---- 2. what holds it ------------------------------------------------------
console.log('what holds it');
const ev = (event, at, login) => ({ event: event, created_at: at, actor: login ? { login: login } : undefined });
const open = { number: 7072, draft: false };
yes('a draft is held', /#7072 is a draft/.test(hold.held({ number: 7072, draft: true }, [])));
yes('auto-merge turned off after it entered the queue is held, and says by whom and when',
  hold.held(open, [ev('added_to_merge_queue', '2026-11-27T01:10:00Z'), ev('auto_merge_disabled', '2026-11-27T01:11:00Z', 'EvilPatrick06')]) ===
  "#7072's auto-merge was turned off by EvilPatrick06 at 2026-11-27T01:11:00Z, after it entered the queue");
yes('auto-merge turned off before it entered the queue is not',
  hold.held(open, [ev('auto_merge_disabled', '2026-11-27T00:52:00Z'), ev('added_to_merge_queue', '2026-11-27T01:10:00Z')]) === '');
yes('nor auto-merge turned off before it entered the queue again',
  hold.held(open, [ev('added_to_merge_queue', 'a'), ev('auto_merge_disabled', 'b'), ev('removed_from_merge_queue', 'c'),
    ev('auto_merge_enabled', 'd'), ev('added_to_merge_queue', 'e')]) === '');
yes('a pull request never in the queue, or with no timeline, is not held',
  hold.held(open, [ev('auto_merge_disabled', 'a')]) === '' && hold.held(open, []) === '' && hold.held(open, null) === '');

// ---- 3. the script against a stand-in -------------------------------------
// #7072's timeline as GitHub gave it (27 Nov, UTC): auto-merge on and off
// before it entered the queue, then made a draft.
const t7072 = [ev('auto_merge_enabled', '2026-11-27T00:51:00Z'), ev('auto_merge_disabled', '2026-11-27T00:52:00Z'),
  ev('added_to_merge_queue', '2026-11-27T01:10:00Z'), ev('convert_to_draft', '2026-11-27T01:12:00Z')];
// A made-up pull request whose auto-merge was turned off past the first page.
const t7201 = [ev('auto_merge_enabled', 'a'), ev('added_to_merge_queue', '2026-11-30T17:00:00Z')];
const t7201b = [ev('labeled', 'c'), ev('auto_merge_disabled', '2026-11-30T17:01:00Z', 'EvilPatrick06')];
const calm = [ev('auto_merge_enabled', 'a'), ev('added_to_merge_queue', 'b')];
const seen = [];
const server = http.createServer((req, res) => {
  seen.push(req.method + ' ' + req.url + ' ' + (req.headers.authorization || ''));
  const base = 'http://127.0.0.1:' + server.address().port;
  const send = (code, body, link) => {
    const h = { 'Content-Type': 'application/json' };
    if (link) h.Link = link;
    res.writeHead(code, h); res.end(JSON.stringify(body));
  };
  const u = req.url;
  if (u === '/repos/ThornswoodRP/Thornswood/pulls/7072') return send(200, { number: 7072, draft: true });
  if (u === '/repos/ThornswoodRP/Thornswood/issues/7072/timeline?per_page=100') return send(200, t7072);
  if (u === '/repos/ThornswoodRP/Thornswood/pulls/7201') return send(200, { number: 7201, draft: false });
  if (u === '/repos/ThornswoodRP/Thornswood/issues/7201/timeline?per_page=100')
    return send(200, t7201, '<' + base + '/repos/ThornswoodRP/Thornswood/issues/7201/timeline?per_page=100&page=2>; rel="next", <x>; rel="last"');
  if (u === '/repos/ThornswoodRP/Thornswood/issues/7201/timeline?per_page=100&page=2') return send(200, t7201b);
  if (u === '/repos/ThornswoodRP/Thornswood/pulls/7200') return send(200, { number: 7200, draft: false });
  if (u === '/repos/ThornswoodRP/Thornswood/issues/7200/timeline?per_page=100') return send(200, calm);
  return send(404, { message: 'Not Found' });
});

async function run(ref) {
  const said = [];
  const code = await hold.check({ QUEUE_REF: ref, GITHUB_REPOSITORY: 'ThornswoodRP/Thornswood', GH_TOKEN: 'stand-in',
    GITHUB_API_URL: 'http://127.0.0.1:' + server.address().port }, (l) => said.push(l));
  return { code: code, said: said.join('\n') };
}

server.listen(0, '127.0.0.1', async () => {
  try {
    console.log('the script');
    let r = await run('gh-readonly-queue/main/pr-7072-' + sha);
    yes('#7072, made a draft after it entered the queue, is refused (exit ' + r.code + ')',
      r.code === 1 && /^::error::#7072 is a draft, so the queue may not land it \(#7111\)/.test(r.said));
    r = await run('gh-readonly-queue/main/pr-7201-' + sha);
    yes('one whose auto-merge was turned off after it entered the queue is refused',
      r.code === 1 && /^::error::#7201's auto-merge was turned off by EvilPatrick06 at 2026-11-30T17:01:00Z, after it entered the queue/.test(r.said));
    yes('  which it read on the timeline\'s second page, with the run\'s token',
      seen.some((s) => /7201\/timeline\?per_page=100&page=2 Bearer stand-in$/.test(s)));
    r = await run('gh-readonly-queue/main/pr-7200-' + sha);
    yes('a pull request nobody held passes', r.code === 0 && /^#7200 is not a draft, and nothing turned its auto-merge off/.test(r.said));
    r = await run('gh-readonly-queue/main/pr-7300-' + sha);
    yes('a pull request that cannot be read is refused, and says so', r.code === 1 && /could not be read, so the queue may not land it: GET .* answered 404/.test(r.said));
    r = await run('main');
    yes('a branch that names no pull request is refused', r.code === 1 && /names no pull request: main/.test(r.said));
    const said = [];
    const code = await hold.check({ QUEUE_REF: 'gh-readonly-queue/main/pr-7200-' + sha }, (l) => said.push(l));
    yes('and with no repository or token it is refused, having asked nothing', code === 1 && /must be set/.test(said.join('')));
  } catch (e) {
    yes('the script ran: ' + e.message, false);
  } finally {
    server.close();
    console.log('');
    console.log(pass + ' passed, ' + fail + ' failed');
    process.exitCode = fail ? 1 : 0;
  }
});
