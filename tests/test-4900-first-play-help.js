/*
  test-4900-first-play-help.js

      node tests/test-4900-first-play-help.js

  #4900: from #3715 the first Play, and the first after the collection
  changed, built Thornswood's animation and body files on the person's own
  computer, and the site's pages said nothing of the wait. Since 14 Dec 2026
  (#4571) nothing is built there: they are built once on the machine that
  ships, and since 15 Dec the launcher fetches them from thornswood.net once
  the person is signed in with Discord (locked, never in the download). What can still stop Play is
  a body in the folder that is nude (#405): a box says so, and what will put
  it right. Since #10587 that is Fix only when the release names a covered
  body that is not in the folder.

  This reads the launcher's own words out of its source:

    - the sentence GeneratedHere.cs gives when a body is nude, and that
      ShellPlay.cs adds no promise about Fix to it;
    - Scan's card for it (Upkeep.cs), whose Fix asks thornswood.net;
    - that Play builds nothing any more.

  and fails unless Help and the join guide say nothing is built on the
  person's computer, and follow the advice in the box (#10593). A change to
  the launcher's words fails here until the pages follow.

  Read only.
*/
'use strict';
const fs = require('fs');
const path = require('path');

const REPO = path.join(__dirname, '..');
let pass = 0, fail = 0;
function yes(what, ok) {
  if (ok) { pass++; console.log('PASS  ' + what); } else { fail++; console.log('FAIL  ' + what); }
}
function read(rel) {
  try { return fs.readFileSync(path.join(REPO, rel), 'utf8').replace(/^\uFEFF/, '').split('\r\n').join('\n'); }
  catch (e) { return null; }
}
// What a reader sees: no bold marks, no comments, one space between words.
function flat(t) {
  let out = '';
  for (let at = 0; at < t.length;) {
    const open = t.indexOf('<!--', at);
    if (open < 0) { out += t.slice(at); break; }
    out += t.slice(at, open);
    const shut = t.indexOf('-->', open + 4);
    at = shut < 0 ? t.length : shut + 3;
  }
  return out.split('**').join('').replace(/\s+/g, ' ');
}
function section(t, head) {
  const at = t.indexOf('\n## ' + head + '\n');
  if (at < 0) return null;
  const next = t.indexOf('\n## ', at + 4 + head.length);
  // The words under the heading, not the heading itself.
  return t.slice(at + 5 + head.length, next < 0 ? t.length : next);
}
const has = (text, words) => text.toLowerCase().indexOf(words.toLowerCase()) >= 0;

// ------------------------------------------------- the launcher's own words --
console.log('The launcher\'s words:');
const here = read('launcher/app/GeneratedHere.cs') || '';
const play = read('launcher/app/ShellPlay.cs') || '';
const upkeep = read('launcher/app/Upkeep.cs') || '';

yes('Play builds nothing: no GeneratedHere.Ensure, and GeneratedHere has none', !/GeneratedHere\.Ensure/.test(play) && !/Ensure\(/.test(here) && !/new GeneratedBuild/.test(here));
// Problem = "A body in Thornswood's game folder is nude, or cannot be read" + which + ...
const nude = /Problem = "(A body in Thornswood's game folder is nude)/.exec(here);
const nudeWords = nude ? nude[1] : '';
yes('GeneratedHere.cs says when a body is nude (' + nudeWords + ')', !!nude);
yes('  and Play asks it before the game starts', /OffThread\([\s\S]{0,200}GeneratedHere\.Problem\(\)/.test(play));
yes('ShellPlay.cs adds no promise about Fix to it (#10587)', !/notBuilt \+=/.test(play));
yes('Scan\'s card says Fix asks thornswood.net for the covered body', /IssueKind\.Generated, f\.Problem, "Fix asks thornswood\.net for the covered one this release names\."/.test(upkeep));

// ------------------------------------------------------------------- pages --
function says(name, raw) {
  const f = flat(raw);
  yes(name + ' says nothing is built on your computer', has(f, 'nothing is built on your computer'));
  yes(name + ' says the files come from thornswood.net once you are signed in with Discord', /from (https:\/\/)?thornswood\.net once\s+you are signed in with Discord/.test(f));
  yes(name + ' says what the box says, a body that is nude', has(f, 'a body in Thornswood\'s game folder is nude'));
  yes(name + ' says the game does not start then', /game does not start/i.test(f));
  // Other paragraphs describe repairs Fix really can make. Only check the
  // instructions that follow this warning, up to the next paragraph.
  const warning = raw.split(/\n\s*\n/).map(flat).find(p => nudeWords && has(p, nudeWords)) || '';
  yes(name + ' directs the reader to the instructions for this warning',
      /follow the instructions in the box/i.test(warning));
  yes(name + ' gives no unconditional order to use Fix or promise it will restore the body',
      !/\b(?:press|click|use|choose|select|then)\s+Fix\b|\bFix\b[^.]*\b(?:puts?|restores?|replaces?)\b/i.test(warning));
  yes(name + ' no longer tells of a build on the first Play', !/Building Thornswood's animation/.test(f) && !/takes a few minutes/.test(f));
}

console.log('\nHelp (site/data/help.md):');
const help = read('site/data/help.md') || '';
const install = section(help, 'Installing it the first time');
const wrong = section(help, 'When something goes wrong');
yes('Help has Installing it the first time and When something goes wrong', !!install && !!wrong);
says('Help', (install || '') + '\n\n' + (wrong || ''));
const fw = flat(wrong || '');
yes('  and how to send it to staff if it stops again', /Build the report/.test(fw) && /\(\/report\)|ticket/.test(fw));

console.log('\nThe join guide (site/data/site/join.md):');
const join = read('site/data/site/join.md') || '';
const step = section(join, '6. Press Play');
yes('the join guide has 6. Press Play', !!step);
const fs5 = flat(step || '');
says('6. Press Play', step || '');
yes('  and points at Help for what to do', /\]\(\/help\)/.test(fs5));

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
