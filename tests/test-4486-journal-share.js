'use strict';
/*
  test-4486-journal-share.js

      node tests/test-4486-journal-share.js

  #4486. The Journals and Friends pages said a share hands over one page and
  never the journal. The J panel has a Whole journal button too, which hands
  a friend every page in the journal, pages written later included, because
  what is shared is read off the owner each time.

    A  the panel and the server: Share this page and Whole journal share,
       Stop sharing it and Stop sharing take back, each for every friend; the
       journal's stop leaves a page's own share; a whole share reads every
       page there is now;
    B  the Journals, Friends and People pages say so, and no page under docs
       says a share is only ever one page.

  Read only.
*/
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');
const flat = (s) => s.replace(/\s+/g, ' ');

let pass = 0, fail = 0;
function yes(what, ok) {
  if (ok) { pass++; console.log('PASS  ' + what); } else { fail++; console.log('FAIL  ' + what); }
}

// A: the panel and the server.
const ui = read('game/ui/thornswood-journal.js');
yes('A  the panel has Whole journal and Stop sharing on the journal',
  /<button data-do="sharebook">Whole journal<\/button>/.test(ui) && /<button data-do="unsharebook">Stop sharing<\/button>/.test(ui));
yes('A  and Share this page and Stop sharing it on a page',
  /<button data-do="sharepage">Share this page<\/button>/.test(ui) && /<button data-do="unsharepage">Stop sharing it<\/button>/.test(ui));
yes('A  both shares need a friend picked', (ui.match(/if \(!who\) \{ sayNeedFriend\(\); return; \}/g) || []).length >= 2);
const tp = read('game/gamemode/teleport.ts');
yes('A  the journal\'s stop clears its whole share for everybody, and a page\'s stop clears that page for everybody',
  /if \(pid2 === '-'\) \{ book\.shared = \{\}; \}/.test(tp) && /if \(book\.pages\[p\]\.id === pid2\) \{ book\.pages\[p\]\.shared = \{\}; \}/.test(tp));
const so = read('game/gamemode/social.ts');
yes('A  a whole share is a flag on the journal, a page share a flag on the page',
  /if \(!pageId\) \{\s*j\.shared\[pid\] = true;/.test(so) && /found\.shared\[pid\] = true;/.test(so));
yes('A  what is shared is read off the owner each time, every page of a shared journal, so later pages are in it',
  /var whole = !!\(book\.shared && book\.shared\[mine\]\);/.test(so) && /if \(whole \|\| \(page\.shared && page\.shared\[mine\]\)\)/.test(so));

// B: the pages.
const j = flat(read('docs/systems/journal.md'));
yes('B  the Journals page names both shares',
  /\*\*Share this page:\*\* they read that page and no other\./.test(j) &&
  /\*\*Whole journal:\*\* they read every page in the journal, and every page you add to it later, as long as it stays shared\./.test(j));
yes('B  and how to take either back, for every friend',
  /To take a share back, press \*\*Stop sharing it\*\* on the page, or \*\*Stop sharing\*\* on the journal\. Each stops it for every friend you shared it with, not just one\./.test(j));
yes('B  and that the journal\'s stop leaves a page shared on its own',
  /Stop sharing on the journal takes back the whole-journal share only: a page you also shared on its own stays shared until you press Stop sharing it on that page\./.test(j));
yes('B  the Friends page says a whole journal can be shared, later pages too',
  /You can share a journal page, or a whole journal, with a friend, and with nobody else\. A whole journal covers the pages you add to it later too\./.test(flat(read('docs/systems/friends.md'))));
yes('B  the People page says a page or the whole journal',
  /A journal is yours until you share a page or the whole journal with a friend/.test(flat(read('docs/systems/people.md'))));
const old = [];
(function walk(dir) {
  for (const e of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
    const rel = dir + '/' + e.name;
    if (e.isDirectory()) { walk(rel); continue; }
    if (!e.name.endsWith('.md')) continue;
    const t = flat(read(rel));
    if (/Sharing does not hand them the journal|It hands them that page\.|share a journal page with a friend, and with nobody else|until you share a page with a friend|They see that page while you are online/.test(t)) old.push(rel);
  }
})('docs');
yes('B  no page under docs says a share is only ever one page' + (old.length ? ' (' + old.join(', ') + ')' : ''), old.length === 0);

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
