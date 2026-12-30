'use strict';
/*
  test-4486-journal-share.js

      node tests/test-4486-journal-share.js

  #4486. The Journals and Friends pages said a share hands over one page and
  never the journal. Share hands over either: the whole journal, pages
  written later included, because what is shared is read off the owner each
  time, or the open page alone.

    A  the page and the server: the two are apart in the Share box, each
       person's is taken away beside their name, and the journal's leaves a
       page's own share; a whole share reads every page there is now;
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

// A: the page and the server.
{
  const p = require('./fixtures/journal-editor')({ view: () => ({ journals: [{ id: 'b1', title: 'Road', shared: { 7: 'read' }, pages: [
    { id: 'p1', title: 'Day', text: '', shared: { 7: 'edit' } }] }], shared: [], friends: [{ name: 'Sera', p: 7 }] }) });
  const last = () => p.sent[p.sent.length - 1];
  p.press('Share'); p.press('Take Away');
  yes('A  taking the journal away from somebody names the journal and them', last() === '/journal unshare b1 - 7');
  p.press('This Page'); p.press('Take Away');
  yes('A  and a page shared on its own is taken away on its own', last() === '/journal unshare b1 p1 7');
}
const tp = read('game/gamemode/teleport.ts'), so = read('game/gamemode/social.ts');
// game/tests/test-11155-journal-refused-save.js runs it.
yes('A  the journal\'s stop clears its whole share for everybody, and a page\'s stop clears that page for everybody',
  /soc\.takeShare\(actorId, jid2, pid2 === '-' \? '' : pid2, ''\)/.test(tp) && /if\(!who\)held\.shared=\{\};/.test(so));
yes('A  a whole share is a flag on the journal, a page share a flag on the page',
  /if \(!pageId\) \{\s*j\.shared\[pid\] = access;/.test(so) && /found\.shared\[pid\] = access;/.test(so));
yes('A  what is shared is read off the owner each time, every page of a shared journal, so later pages are in it',
  /var whole = accessFrom\(book.shared,mine,offices\);/.test(so) && /var access=journalSharedAccess\(book,page,mine,offices\);/.test(so));

// B: the pages.
const j = flat(read('docs/systems/journal.md'));
yes('B  the Journals page names both shares',
  /\*\*Whole journal:\*\* every page in the journal, and every page added to it later, as long as it stays shared\./.test(j) &&
  /\*\*This page:\*\* that page and no other\./.test(j));
yes('B  and how to take either back, one person at a time',
  /\*\*Take away\*\* ends it for that one person/.test(j));
yes('B  and that a page shared on its own stays shared',
  /A page also shared on its own stays shared until it is taken away there\./.test(j));
yes('B  the Friends page says a whole journal can be shared, later pages too',
  /You can share a journal page, or a whole journal, with a friend\. A whole journal covers the pages you add to it later too\./.test(flat(read('docs/systems/friends.md'))));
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
