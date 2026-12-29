'use strict';
// test-5187-site-news.js
//
//     node tests\test-5187-site-news.js
//
// #5187, #5801: the site writes its own News page. Until 11 Nov 2026 it read
// the main feed's news file, which only a Ship writes, and releases stopped
// going through a Ship on 2 Nov, so the page stayed on that day's Ship while
// main moved on. Since #10489 the page is the note of each Main update
// (main-news-1.3.<n>, New-MainNews.ps1), and below the first of them the notes
// of the build Releases from before, read the way the launcher's News tab
// reads them (launcher\app\ReleaseNews.cs).
//
// The "news from the Release" block is lifted out of the site by its markers
// and run against a temp folder standing in for the site's data, with the
// Release list and main's setup program given here. Checks:
//   - a Release's body is a note as NoteOf reads it: first line the title,
//     "- " lines the details, other lines the text; empty or the old
//     nothing line is the quiet note;
//   - its lines are in groups under their headings, and what only staff have
//     is left out;
//   - one entry for each Main update, each found by the build the one before
//     it names, a hotfix's and one after it too, and no build it brought;
//   - below them only published "Release <tag>" build Releases at or before main's go,
//     newest first by build number, date tags before 1.3.x, at most twelve;
//   - the launcher number is main's: main-build-1.3.20 is 1.3.20, and a date
//     tag reads as its date number;
//   - the date is Patrick's clock;
//   - the page needs no update feed or collection address (#7877);
//   - nothing is written before GitHub has answered; a new main writes a new
//     page, and the same one is not written again;
//   - the block reads no feed news file and asks GitHub nothing of its own;
//   - nothing else writes news.json: Publish-News.ps1 is gone and Ship and
//     Clear-News name it no more.
// Writes only under its own temp folder.
const fs = require('fs'), path = require('path'), os = require('os');
const siteFiles = require('./site-files');
const REPO = path.join(__dirname, '..');
const server = siteFiles.source();

let pass = 0, fail = 0;
function yes(what, cond) {
  console.log((cond ? 'PASS  ' : 'FAIL  ') + what);
  if (cond) pass++; else fail++;
}

const from = server.indexOf('/* ---- news from the Release (#5187) ----');
const to = server.indexOf('/* ---- end news from the Release ---- */');
yes('the news block is in the site, between its markers', from >= 0 && to > from);
if (from < 0 || to <= from) { console.log('\n' + pass + ' passed, ' + fail + ' failed'); process.exitCode = 1; return; }
const block = server.slice(from, to);

function load(opts) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ts-5801-news-'));
  const env = {
    newsPictures: require('../site/public/news-pictures'),
    NEWS: path.join(root, 'news.json'),
    setup: opts.setup || null,
    releases: opts.releases || null,
    newestSetup: (ch) => { env.askedSetup.push(ch); return env.setup; },
    releaseNotes: async () => env.releases,
    serverCollection: () => env.warmed.push('collection'),
    clientCommit: (channel) => env.warmed.push(channel), warmed: [],
    putJson: (p, o) => { env.writes++; fs.writeFileSync(p, JSON.stringify(o, null, 2)); return true; },
    askedSetup: [], writes: 0, log: []
  };
  const quiet = { log: (m) => env.log.push(m), error: (m) => env.log.push(m) };
  const make = new Function('env', 'console',
    'const { NEWS, newestSetup, releaseNotes, putJson, newsPictures, serverCollection, clientCommit } = env;\n' +
    block + '\nreturn { publicNews, refreshNews, noteOf, newsOf, newsKey, newsVersion, newsDate, NEWS_KEEP, NEWS_QUIET };');
  env.api = make(env, quiet);
  env.page = () => { try { return JSON.parse(fs.readFileSync(env.NEWS, 'utf8')); } catch (e) { return null; } };
  return env;
}
const rel = (tag, body, at, name) => ({ tag, name: name === undefined ? 'Release ' + tag : name, body, published_at: at });

async function main() {
  // ---- 1. one Release as a note -----------------------------------------
  let t = load({});
  for (const c of require('./fixtures/news-picture-cases.json')) {
    const n = t.api.noteOf('A clearer character panel\n- Keep this text\n- ' + c.line, '2026-11-17T23:00:00Z');
    yes('screenshot note: ' + c.line, JSON.stringify(n.images || []) === JSON.stringify(c.image ? [c.image] : []) &&
      n.details[0] === 'Keep this text' && (c.image ? n.details.length === 1 : n.details[1] === c.line));
  }
  yes('bare image syntax does not become a screenshot', !t.api.noteOf('A clearer character panel\n![Panel](https://thornswood.net/news-panel.png)', null).images);
  const three = t.api.noteOf('A clearer character panel\n- ![One](https://thornswood.net/news-one.png)\n- Another note\n- ![Two](https://thornswood.net/news-two.webp)\n- ![One](https://thornswood.net/news-one.png)', null);
  yes('every screenshot of a release is kept, each once', three.images.map((i) => i.alt).join() === 'One,Two' && three.details.join() === 'Another note');
  const n = t.api.noteOf('Restarts are announced on Discord\n- Before the server restarts, #updates says when.\nAnd one plain line.\r\n- A second change.\n',
    '2026-11-11T21:20:11Z');
  yes('the first line is the title, "- " lines the details, any other line the text',
      n.title === 'Restarts are announced on Discord' && n.details.length === 2 && n.details[1] === 'A second change.' &&
      n.body === 'And one plain line.');
  yes('the date is Patrick\'s clock, month first, 12 hour', n.date === '11-11-2026 2:20 PM');
  yes('a morning time reads AM', t.api.newsDate('2026-11-11T11:46:09Z') === '11-11-2026 4:46 AM');
  yes('an empty body is the quiet note', t.api.noteOf('', null).title === t.api.NEWS_QUIET && t.api.noteOf('', null).date === '');
  yes('the old nothing line is the quiet note', t.api.noteOf('Nothing people would notice in this one.', null).title === t.api.NEWS_QUIET);
  yes('the quiet note is merge-release.yml\'s', t.api.NEWS_QUIET === 'Various bug fixes and improvements' &&
      fs.readFileSync(path.join(REPO, 'launcher', 'app', 'ReleaseNews.cs'), 'utf8').includes('QuietNote = "Various bug fixes and improvements"'));

  // ---- 2. which Releases go ---------------------------------------------
  const list = [
    rel('main-build-1.3.20', 'Main\'s launcher and game files from build-1.3.20.', '2026-11-11T18:12:16Z', 'Main build-1.3.20'),
    rel('agent-v1.0.131', 'The box deploy agent.', '2026-11-11T21:44:52Z', 'Deploy agent 1.0.131'),
    rel('build-1.3.26', 'Clearer install guide on the site', '2026-11-11T22:34:46Z'),
    rel('build-1.3.21', '', '2026-11-11T06:24:59Z'),
    rel('build-1.3.20', 'The launcher knows which collection revision the server runs\n- From the Release.', '2026-11-11T04:46:09Z'),
    rel('build-1.3.9', 'Front page stays still', '2026-11-09T15:36:19Z'),
    rel('build-1.3.10', 'Ten', '2026-11-09T16:00:00Z'),
    rel('build-1.3.8', 'A gamemode only build', '2026-11-09T13:00:00Z', 'Gamemode build-1.3.8'),
    rel('build-20261108.2', 'Sharper eyes', '2026-11-08T19:16:00Z'),
    rel('build-20261102.7', 'The character choice', '2026-11-02T17:11:00Z'),
    rel('release/main/20261031-144725', 'The files of a main release.', '2026-10-31T14:47:25Z', 'Thornswood main release 20261031-144725')
  ];
  let news = t.api.newsOf(list, 'build-1.3.20');
  yes('only build Releases at or before main\'s, newest first by number (1.3.10 after 1.3.9), date tags last',
      JSON.stringify(news.map((x) => x.title)) === JSON.stringify(['The launcher knows which collection revision the server runs', 'Ten',
        'Front page stays still', 'Sharper eyes', 'The character choice']));
  yes('a newer dev build is not on main\'s page', !news.some((x) => /Clearer install guide/.test(x.title)) &&
      !news.some((x) => x.title === t.api.NEWS_QUIET));
  yes('a Release not titled "Release <tag>" is left out (gamemode builds, main\'s, the agent\'s, the old release copies)',
      !news.some((x) => /gamemode|Main's|agent|files of/i.test(x.title)));
  news = t.api.newsOf(list, 'build-1.3.26');
  yes('a quiet Release is on the page as the quiet note: every release is news', news[0].title === 'Clearer install guide on the site' &&
      news[1].title === t.api.NEWS_QUIET);
  // ---- 2b. one entry for each Main update (#10489) -----------------------
  const update = (n, after, body, at) => rel('main-news-1.3.' + n, body, at, 'Main build-1.3.' + n + ' after build-1.3.' + after);
  const titles = (l, on) => t.api.newsOf(l, on).map((x) => x.title).join('|');
  const old = 'The launcher knows which collection revision the server runs|Ten|Front page stays still|Sharper eyes|The character choice';
  const updates = list.concat([rel('build-1.3.30', 'A build of the second update', '2026-11-13T00:00:00Z'),
    rel('build-1.3.40', 'On dev only', '2026-11-15T00:00:00Z'),
    update(26, 20, 'Launcher, trade and magic\n### Trade\n- A stall keeps its price.\n### Launcher\n- One.\n- Two.\n### Staff only\n- Staff can fly.\n- ![Staff](https://thornswood.net/news-staff.png)', '2026-11-12T01:00:00Z'),
    rel('build-1.3.27', 'The wolf is back', '2026-11-12T00:00:00Z', 'Hotfix build-1.3.27 on build-1.3.26'),
    update(27, 26, 'The wolf is back\n### Creatures\n- It howls.', '2026-11-12T02:00:00Z'),
    update(30, 27, 'Various bug fixes and improvements\n### Staff only\n- Staff see more.', '2026-11-14T00:00:00Z')]);
  yes('one entry for each Main update, a hotfix and the one after it too, then the builds from before the first note',
      titles(updates, 'build-1.3.30') === t.api.NEWS_QUIET + '|The wolf is back|Launcher, trade and magic|' + old);
  yes('  with none of the builds they brought and nothing of dev\'s', !/Clearer install|second update|On dev/.test(titles(updates, 'build-1.3.30')));
  yes('  dated the day it reached Main', t.api.newsOf(updates, 'build-1.3.30')[2].date === '11-11-2026 6:00 PM');
  yes('while an update\'s note is not written yet the page starts at the newest there is',
      titles(updates.filter((r) => r.tag !== 'main-news-1.3.30'), 'build-1.3.30') === 'The wolf is back|Launcher, trade and magic|' + old);
  yes('Main put back on an earlier build shows that update and before', titles(updates, 'build-1.3.26') === 'Launcher, trade and magic|' + old);
  yes('updates that name each other end', t.api.newsOf([update(26, 27, 'A', ''), update(27, 26, 'B', '')], 'build-1.3.26').length === 2);
  const grouped = t.api.newsOf(updates, 'build-1.3.26')[0];
  yes('a note\'s lines are in groups under their headings', JSON.stringify(grouped.groups) ===
      JSON.stringify([{ area: 'Trade', details: ['A stall keeps its price.'] }, { area: 'Launcher', details: ['One.', 'Two.'] }]));
  yes('  what only staff have is not on the page, its picture neither', !/fly|Staff/.test(JSON.stringify(grouped)) && !grouped.images);
  yes('  and one area alone needs no heading', !t.api.newsOf(updates, 'build-1.3.27')[0].groups);
  const many = Array.from({ length: 20 }, (_, i) => rel('build-1.3.' + i, 'Note ' + i, '2026-11-10T00:00:00Z'));
  news = t.api.newsOf(many, 'build-1.3.19');
  yes('at most twelve, the newest', t.api.NEWS_KEEP === 12 && news.length === 12 && news[0].title === 'Note 19' && news[11].title === 'Note 8');
  yes('a tag that is no build tag gives no notes', t.api.newsOf(list, 'v2026.1102.716').length === 0);
  yes('a build number and a date number sort the way the Releases were made',
      t.api.newsKey('build-1.3.0') > t.api.newsKey('build-20261108.9') && t.api.newsKey('build-1.3.10') > t.api.newsKey('build-1.3.9') &&
      t.api.newsKey('build-20261108.2') > t.api.newsKey('build-20261102.7') && t.api.newsKey('main-build-1.3.2') === -1n);
  yes('the launcher number is the build\'s', t.api.newsVersion('build-1.3.20') === '1.3.20' && t.api.newsVersion('build-20261108.2') === '2026.1108.2');

  // ---- 3. the page ------------------------------------------------------
  const page = t.api.publicNews(list, 'main-build-1.3.20', new Date('2026-11-11T23:00:00Z'));
  yes('main\'s launcher and five release notes without a feed', page.launcher === '1.3.20' && page.news.length === 5);
  yes('the page carries no collection from the old feed', !('collection' in page) && !('collectionRevision' in page));

  // ---- 4. writing it ----------------------------------------------------
  t = load({ releases: list });
  fs.writeFileSync(t.NEWS, JSON.stringify({ launcher: 'old', news: [{ title: 'The last page' }],
    collection: 'https://example.invalid/obsolete', collectionRevision: 99 }));
  await t.api.refreshNews();
  yes('before GitHub has said what main runs, the page stays as it was', t.page().launcher === 'old' && t.askedSetup[0] === 'main');
  t.setup = { tag: 'main-build-1.3.20' };
  t.releases = null;
  await t.api.refreshNews();
  yes('before the Release list has been read, the page stays as it was', t.page().launcher === 'old');
  yes('the first known setup starts each public lookup before a visitor requests it',
      t.warmed.join(',') === 'collection,main,dev');
  t.releases = list;
  await t.api.refreshNews();
  yes('once both have, the page is written from main\'s Release', t.page().launcher === '1.3.20' &&
      t.page().news[0].title === 'The launcher knows which collection revision the server runs' && t.writes === 1);
  yes('a refresh removes obsolete collection data from older pages', !('collection' in t.page()) && !('collectionRevision' in t.page()));
  await t.api.refreshNews();
  yes('the same page is not written again', t.writes === 1);
  t.setup = { tag: 'main-build-1.3.26' };
  await t.api.refreshNews();
  yes('a new main is', t.writes === 2 && t.page().launcher === '1.3.26' && t.page().news[0].title === 'Clearer install guide on the site');
  t.releases = [rel('build-1.3.26', 'Clearer install guide on the site\n- Edited on GitHub.', '2026-11-11T22:34:46Z')].concat(list.slice(3));
  await t.api.refreshNews();
  yes('and so is a note edited on its Release', t.writes === 3 && t.page().news[0].details[0] === 'Edited on GitHub.');

  t.releases = updates;
  t.setup = { tag: 'main-build-1.3.26', build: 'build-1.3.30' };
  await t.api.refreshNews();
  yes('reusing an installer keeps its number and shows the deployed Main update, including the hotfix before it',
      t.page().launcher === '1.3.26' && t.page().news.map((n) => n.title).join('|') === titles(updates, 'build-1.3.30'));
  t.setup.build = 'build-1.3.26';
  await t.api.refreshNews();
  yes('rolling back with the same installer removes the later notes',
      t.page().launcher === '1.3.26' && t.page().news.map((n) => n.title).join('|') === titles(updates, 'build-1.3.26'));

  yes('the block reads no update feed or feed news file and asks GitHub nothing of its own',
      !/feedFile|newsFile|askReleaseCopies|assetLocation|https\.get|releaseGitHub/.test(block.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '')));
  const site = siteFiles.source();
  yes('the site makes its page every minute and once it starts', /setInterval\(refreshNews, NEWS_LOOK_MS\)/.test(site) &&
      /setImmediate\(refreshNews\)/.test(site) && /const NEWS_LOOK_MS = 60 \* 1000;/.test(site));
  yes('the Release list keeps each Release\'s title, note and time for it (feed.js releaseNotes)',
      /notes\.push\(\{ tag: r\.tag_name, name: [^\n]*body: [^\n]*\n\s*published_at: r\.published_at/.test(site) &&
      /async function releaseNotes\(\)/.test(site));

  // ---- 5. nothing else writes it -----------------------------------------
  yes('Publish-News.ps1 is gone', !fs.existsSync(path.join(REPO, 'scripts', 'ops', 'Publish-News.ps1')));
  for (const f of ['scripts/release/Ship.ps1', 'scripts/release/Clear-News.ps1', 'scripts/release/Publish-PostShip.ps1']) {
    const text = fs.readFileSync(path.join(REPO, f), 'utf8');
    yes(f + ' runs no Publish-News', !/Publish-News\.ps1'/.test(text) && !/& \$news(Script)?\b/.test(text));
  }
}

main().then(() => {
  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  process.exitCode = fail ? 1 : 0;
}, (e) => { console.log('FAIL  ' + String(e && e.stack).replace(/\n/g, '\n      ')); process.exitCode = 1; });
