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
//      read, or a branch that names none, is refused;
//   4. #6392: a Claude session's branch that changes what runs on the box
//      lands only with Bramble's word that Patrick authorized its head, or
//      that his yes carries to it: #6243's new head on its old head's card is
//      refused, so is a card that only waits, or the same words from anyone
//      but Bramble, except Patrick's own words written down from his
//      account with the head and a quote of what he said (10 Dec 2026),
//      which pass for that head only; a head with its card, or a carried yes, read on the
//      comments' second page, passes, as do a claude/ branch that changes
//      nothing of the box's, Patrick's own branch, and a renamed box file
//      counts by its old name. Main's records that cannot be read refuse it.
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
// ---- 4. the Main card (#6392) ---------------------------------------------
console.log('the Main card');
const h6243 = '85fa1e8' + '0'.repeat(33), h605 = '605eecd' + '0'.repeat(33);
const bramble = (body) => ({ user: { login: hold.BRAMBLE_LOGIN }, body: body });
const authorized = (h) => bramble('Patrick authorized this head, ' + h.slice(0, 7) + ', on its Main card. Bramble puts it on auto-merge.\n\n<!-- tw:main-card:' + h + ' -->');
const carries = (from, to) => bramble("Patrick's yes for " + from.slice(0, 7) + ' carries to this head, ' + to.slice(0, 7) + ': it changes the workflows exactly as the head he authorized did, so no new card is asked.\n\n<!-- tw:main-card:' + to + ' -->');
const waits = (h) => bramble('A Main card for this head, ' + h.slice(0, 7) + ', waits for Patrick in the Hermes Agents app.\n\n<!-- tw:main-card:' + h + ' -->');
const AM = require(path.join(__dirname, '..', 'scripts', 'ops', 'Auto-Merge.js'));
const boxScripts = AM.boxScripts(path.join(__dirname, '..'));
const wf = ['.github/workflows/build.yml'];
const pr6243 = { number: 6243, draft: false, head: { ref: 'claude/6243-thing', sha: h6243 } };
yes("#6243's new head on its old head's card is held, and names the file and the head",
  /^#6243 is a Claude session's branch that changes what runs on the live box \(\.github\/workflows\/build\.yml\), and Patrick has not authorized its head, 85fa1e8, on its Main card$/.test(
    hold.cardHeld(pr6243, wf, boxScripts, [authorized(h605)])));
yes('  and passes once Bramble says Patrick authorized that head', hold.cardHeld(pr6243, wf, boxScripts, [authorized(h605), authorized(h6243)]) === '');
yes('  or that his yes carries to it', hold.cardHeld(pr6243, wf, boxScripts, [authorized(h605), carries(h605, h6243)]) === '');
yes('a card that only waits for Patrick holds it', hold.cardHeld(pr6243, wf, boxScripts, [waits(h6243)]) !== '');
yes('  and so do the same words from anyone but Bramble',
  hold.cardHeld(pr6243, wf, boxScripts, [{ user: { login: 'EvilPatrick06' }, body: authorized(h6243).body }]) !== '');
// Patrick, 10 Dec 2026, with Bramble out of usage: his own words from a
// session, written down from his account with the head and what he said.
const patrickSaid = (h, login, quote) => ({ user: { login: login || 'EvilPatrick06' }, body:
  'Patrick authorized this head, ' + h.slice(0, 7) + ', in his own words in a session.\n' +
  (quote === undefined ? 'Patrick: "you fucking do it like I fucking asked"' : quote) +
  '\n\n<!-- tw:main-card:' + h + ' -->' });
yes("Patrick's own words from a session, from his account, with the head and what he said, pass",
  hold.cardHeld(pr6243, wf, boxScripts, [patrickSaid(h6243)]) === '');
yes('  but not for another head', hold.cardHeld(pr6243, wf, boxScripts, [patrickSaid(h605)]) !== '');
yes('  nor without what he said', hold.cardHeld(pr6243, wf, boxScripts, [patrickSaid(h6243, null, '')]) !== '');
yes('  nor the same comment from anyone but Patrick or Bramble',
  hold.cardHeld(pr6243, wf, boxScripts, [patrickSaid(h6243, 'someone')]) !== '' &&
  hold.cardHeld(pr6243, wf, boxScripts, [patrickSaid(h6243, 'thornswood-workers[bot]')]) !== '');
yes('a verb\'s script counts as the box\'s (' + boxScripts[0] + ')', hold.cardHeld(pr6243, [boxScripts[0]], boxScripts, []) !== '');
yes('a claude/ branch that changes nothing of the box\'s needs no card', hold.cardHeld(pr6243, ['docs/README.md'], boxScripts, []) === '');
// 7 Dec 2026 (Patrick's A on q-8078-codex-box-prs): Codex's #8078 changed
// Build-LastPlugin.py, a verb's file, from codex/7468-windhelm-throne-camera.
const h8078 = '723d34b' + '0'.repeat(33);
yes("a Codex session's branch without its card is held, and says it is Codex's",
  /^#8078 is a Codex session's branch that changes what runs on the live box \(scripts\/mods\/Build-LastPlugin\.py\), and Patrick has not authorized its head, 723d34b, on its Main card$/.test(
    hold.cardHeld({ number: 8078, head: { ref: 'codex/7468-windhelm-throne-camera', sha: h8078 } }, ['scripts/mods/Build-LastPlugin.py'], ['scripts/mods/Build-LastPlugin.py'], [])));
yes("Patrick's own branch needs none here", hold.cardHeld({ number: 1, head: { ref: 'patrick/wf', sha: h6243 } }, wf, boxScripts, []) === '');

const card = {
  6243: { pr: pr6243, files: [{ filename: '.github/workflows/build.yml' }], comments: [authorized(h605)] },
  6244: { pr: { number: 6244, draft: false, head: { ref: 'claude/6244-x', sha: h6243 } }, files: [{ filename: 'docs/x.md', previous_filename: '.github/workflows/old.yml' }],
    comments: [waits(h6243)], more: [{ user: { login: 'someone' }, body: 'hi' }, carries(h605, h6243)] },
  6245: { pr: { number: 6245, draft: false, head: { ref: 'claude/6245-x', sha: h6243 } }, files: [{ filename: 'docs/x.md', previous_filename: '.github/workflows/old.yml' }], comments: [] },
};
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
  for (const k of Object.keys(card)) {
    const c = card[k];
    if (u === '/repos/ThornswoodRP/Thornswood/pulls/' + k) return send(200, c.pr);
    if (u === '/repos/ThornswoodRP/Thornswood/issues/' + k + '/timeline?per_page=100') return send(200, calm);
    if (u === '/repos/ThornswoodRP/Thornswood/pulls/' + k + '/files?per_page=100') return send(200, c.files);
    if (u === '/repos/ThornswoodRP/Thornswood/issues/' + k + '/comments?per_page=100')
      return send(200, c.comments, c.more ? '<' + base + '/repos/ThornswoodRP/Thornswood/issues/' + k + '/comments?per_page=100&page=2>; rel="next"' : null);
    if (u === '/repos/ThornswoodRP/Thornswood/issues/' + k + '/comments?per_page=100&page=2') return send(200, c.more || []);
  }
  if (/^\/repos\/ThornswoodRP\/Thornswood\/(pulls\/72\d\d\/files|issues\/72\d\d\/comments)\?per_page=100$/.test(u) || /^\/repos\/ThornswoodRP\/Thornswood\/(pulls\/7072\/files|issues\/7072\/comments)\?per_page=100$/.test(u)) return send(200, []);
  return send(404, { message: 'Not Found' });
});

async function run(ref, root) {
  const said = [];
  const code = await hold.check({ QUEUE_REF: ref, GITHUB_REPOSITORY: 'ThornswoodRP/Thornswood', GH_TOKEN: 'stand-in',
    GITHUB_API_URL: 'http://127.0.0.1:' + server.address().port, CARD_ROOT: root }, (l) => said.push(l));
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
    yes('a pull request nobody held passes', r.code === 0 && /^#7200 is not a draft, nothing turned its auto-merge off since it entered the queue, and it needs no Main card/.test(r.said));
    r = await run('gh-readonly-queue/main/pr-6243-' + sha);
    yes("#6243's new head on its old head's card is refused (exit " + r.code + ')',
      r.code === 1 && /^::error::#6243 is a Claude session's branch .* has not authorized its head, 85fa1e8, on its Main card, so the queue may not land it \(#6392\)/.test(r.said));
    r = await run('gh-readonly-queue/main/pr-6244-' + sha);
    yes('a head whose carried yes is on the comments\' second page passes, its renamed workflow counted', r.code === 0 && seen.some((x) => /6244\/comments\?per_page=100&page=2 Bearer stand-in$/.test(x)));
    r = await run('gh-readonly-queue/main/pr-6245-' + sha);
    yes('  and with no card, that renamed workflow holds it', r.code === 1 && /\(\.github\/workflows\/old\.yml\)/.test(r.said));
    r = await run('gh-readonly-queue/main/pr-7200-' + sha, path.join(__dirname, 'no-such-folder-6392'));
    yes("main's records that cannot be read refuse it", r.code === 1 && /verb lists or records\/remote-commands\.json could not be read, so the queue may not land #7200/.test(r.said));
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
