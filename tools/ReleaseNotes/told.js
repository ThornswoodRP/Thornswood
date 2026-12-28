// Writes what people have already been told, for the "Release note" check to
// compare a new note with (#10489, NoteRepeats.cs).
//
// WHAT IT READS. The notes of the newest builds, two pages of Releases, which
// was the last 108 builds, two weeks, when this was written. Every pull request
// merged since the newest of those builds, whose note is in none yet, and at
// least the 200 closed pull requests touched last, since a change to the site
// or the bot alone is told in its own post and never in a build's note. And
// the open pull requests on their way in: on auto-merge with a lower number
// than this one, so of two that tell the same thing only the later is asked
// to change, and the engine pin, which carries the engine's notes.
//
// WHAT IT COSTS. About five calls. The workflow runs it only for an open pull
// request whose note is not none, and not in the merge queue, where the note
// was already held to this.
//
//     node tools/ReleaseNotes/told.js <out.json>
//          (REPO and GH_TOKEN set; NUMBER the pull request in REPO being
//           checked, left out for one of another repository)
'use strict';
const fs = require('fs');

const BUILD = /^build-1\.3\.\d+$/;
const PIN = 'engine-pin/next';
const RELEASE_PAGES = 2;
const LEAST_PULL_PAGES = 2;

async function gather(api, repo, number) {
  const releases = [];
  let newest = '';
  for (let page = 1; page <= RELEASE_PAGES; page++) {
    const part = await api(`/repos/${repo}/releases?per_page=100&page=${page}`);
    for (const r of part) {
      if (r.draft || !BUILD.test(r.tag_name)) continue;
      releases.push({ tag: r.tag_name, body: String(r.body || '') });
      if (String(r.published_at) > newest) newest = String(r.published_at);
    }
    if (part.length < 100) break;
  }
  const pulls = [];
  const add = (p) => { if (p.number !== number) pulls.push({ number: p.number, body: String(p.body || '') }); };
  // Touched last comes first, and a merge touches it, so once a page ends
  // before the newest build, every pull request merged since has been read.
  for (let page = 1; ; page++) {
    const part = await api(`/repos/${repo}/pulls?state=closed&base=main&sort=updated&direction=desc&per_page=100&page=${page}`);
    part.filter((p) => p.merged_at).forEach(add);
    if (part.length < 100) break;
    if (page >= LEAST_PULL_PAGES && String(part[part.length - 1].updated_at) < newest) break;
  }
  for (let page = 1; ; page++) {
    const part = await api(`/repos/${repo}/pulls?state=open&base=main&per_page=100&page=${page}`);
    part.filter((p) => (p.auto_merge && (!number || p.number < number)) || p.head.ref === PIN).forEach(add);
    if (part.length < 100) break;
  }
  return { releases, pulls };
}

function github(token) {
  return async (path) => {
    const r = await fetch('https://api.github.com' + path, {
      headers: { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json', 'User-Agent': 'thornswood-notes' },
    });
    const text = await r.text();
    if (r.status >= 300) throw new Error('HTTP ' + r.status + ': ' + text.slice(0, 300));
    return JSON.parse(text);
  };
}

module.exports = { gather };

if (require.main === module) {
  const out = process.argv[2];
  const { REPO, GH_TOKEN, NUMBER } = process.env;
  if (!out || !REPO || !GH_TOKEN) {
    console.log('usage: node tools/ReleaseNotes/told.js <out.json>, with REPO and GH_TOKEN set');
    process.exitCode = 2;
  } else {
    gather(github(GH_TOKEN), REPO, NUMBER ? Number(NUMBER) : 0)
      .then((told) => {
        fs.writeFileSync(out, JSON.stringify(told));
        console.log(`already told: the notes of ${told.releases.length} builds and ${told.pulls.length} pull requests`);
      })
      .catch((e) => { console.log('::error::what people were already told could not be read: ' + e.message); process.exitCode = 1; });
  }
}
