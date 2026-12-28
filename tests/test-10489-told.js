'use strict';
// test-10489-told.js
//
//     node tests/test-10489-told.js
//
// #10489: tools/ReleaseNotes/told.js gathers what people have already been
// told, for the "Release note" check to compare a new note with. GitHub is
// answered here. Checks:
//   - published builds alone, no draft and no other kind of Release;
//   - every pull request merged since the newest build, however many pages
//     that takes, and at least two pages of them;
//   - of the open ones, those on auto-merge with a lower number, and the
//     engine pin; the pull request being checked is never compared with
//     itself;
//   - for one of another repository, all of those on auto-merge.
const path = require('path');
const { gather } = require(path.join(__dirname, '..', 'tools', 'ReleaseNotes', 'told.js'));

let pass = 0, fail = 0;
const yes = (what, ok) => { console.log((ok ? 'PASS  ' : 'FAIL  ') + what); if (ok) pass++; else fail++; };

const releases = [
  { tag_name: 'build-1.3.310', draft: true, published_at: null, body: 'draft' },
  { tag_name: 'main-news-1.3.309', draft: false, published_at: '2026-12-27T12:00:00Z', body: 'news' },
  { tag_name: 'build-1.3.309', draft: false, published_at: '2026-12-27T10:00:00Z', body: 'newest' },
  { tag_name: 'content-dev-abc', draft: false, published_at: '2026-12-27T11:00:00Z', body: 'content' },
  { tag_name: 'build-1.3.308', draft: false, published_at: '2026-12-26T10:00:00Z', body: null },
];
// Four pages of closed ones; the third is the first to end before the newest build.
const closed = [];
for (let i = 0; i < 400; i++) {
  closed.push({ number: 1000 - i, merged_at: i % 10 === 3 ? null : 'x', updated_at: i < 250 ? '2026-12-27T11:00:00Z' : '2026-12-20T00:00:00Z', body: 'closed ' + i });
}
const open = [
  { number: 2000, auto_merge: {}, head: { ref: 'claude/a' }, body: 'lower, on its way' },
  { number: 2001, auto_merge: null, head: { ref: 'claude/b' }, body: 'lower, not on its way' },
  { number: 2005, auto_merge: {}, head: { ref: 'claude/me' }, body: 'the one being checked' },
  { number: 2010, auto_merge: {}, head: { ref: 'claude/c' }, body: 'later' },
  { number: 2020, auto_merge: null, head: { ref: 'engine-pin/next' }, body: null },
];
function github(calls) {
  return async (p) => {
    calls.push(p);
    const u = new URL('https://x' + p);
    const page = Number(u.searchParams.get('page'));
    const from = u.pathname.endsWith('/releases') ? releases : u.searchParams.get('state') === 'closed' ? closed : open;
    return from.slice((page - 1) * 100, page * 100);
  };
}

(async () => {
  const calls = [];
  const told = await gather(github(calls), 'owner/repo', 2005);
  yes('published builds alone, an empty note as an empty one', JSON.stringify(told.releases) === JSON.stringify([{ tag: 'build-1.3.309', body: 'newest' }, { tag: 'build-1.3.308', body: '' }]));
  const merged = told.pulls.filter((p) => p.number <= 1000);
  yes('every one merged since the newest build, over three pages, and none closed unmerged', merged.length === 270 && merged.every((p) => (1000 - p.number) % 10 !== 3));
  yes('  and no page after that', calls.filter((c) => c.includes('state=closed')).length === 3);
  const onTheirWay = (t) => t.pulls.filter((p) => p.number >= 2000).map((p) => p.number).join();
  yes('of the open ones, an earlier one on auto-merge and the engine pin', onTheirWay(told) === '2000,2020');
  yes('five calls when nothing asks for more', calls.length === 5);
  closed.forEach((p) => { p.updated_at = '2026-12-20T00:00:00Z'; });
  const few = [];
  const quiet = await gather(github(few), 'owner/repo', 0);
  yes('at least two pages of merged ones, for the site and the bot, whose notes are in no build', few.filter((c) => c.includes('state=closed')).length === 2);
  yes('for a pull request of another repository, all on auto-merge', onTheirWay(quiet) === '2000,2005,2010,2020');
  let said = '';
  await gather(async () => { throw new Error('HTTP 502'); }, 'owner/repo', 1).catch((e) => { said = e.message; });
  yes('GitHub not answering stops it, and is never read as nothing told', said === 'HTTP 502');
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exitCode = fail ? 1 : 0;
})();
