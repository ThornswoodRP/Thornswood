'use strict';
/*
  test-2563-journal-length.js

  #2563. A journal page in J was cut short on its way to the server without a
  word: the chat socket kept a command to COMMAND_CHARS (2,000 after #2554),
  the server kept a page to SOCIAL.pageChars (4,000) with a slice, and the
  page sent the whole text with each newline as two characters. The fix holds
  the three to one length:
    - the socket carries the longest page the panel can send, whole;
    - writePage refuses a page over pageChars and says so, and never cuts;
    - the page counts the letters against the server's own limit, holds a
      name to 60, and says a page over it is too long instead of sending it.

  The real writePage and the real chat line cut run here over stand ins.
  Read only.
*/
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const REPO_DIR = path.join(__dirname, '..');
const CR = String.fromCharCode(13);
const read = function (p) { return fs.readFileSync(p, 'utf8').split(CR).join(''); };
const gm = read(process.env.GM || path.join(REPO_DIR, 'game', 'gamemode.js'));
const voice = read(path.join(REPO_DIR, 'voice', 'voice-server.js'));

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}

const num = function (re, src) { const m = re.exec(src); return m ? Number(m[1]) : NaN; };
const pageChars = num(/pageChars: (\d+),/, gm);
const titleCut = num(/String\(title \|\| 'Page'\)\.slice\(0, (\d+)\);/, gm);
const commandChars = num(/const COMMAND_CHARS = (\d+);/, voice);
const journalChars = num(/const JOURNAL_COMMAND_CHARS = (\d+);/, voice);
yes('the numbers are all found (page ' + pageChars + ', title ' + titleCut + ', socket ' + commandChars + ')',
    pageChars > 0 && titleCut > 0 && commandChars > 0);
// The longest line Save can send: the ids the server makes, the longest title, a page of all newlines.
const jid = 'j' + (Math.pow(36, 9) - 1).toString(36) + (999).toString(36);
const pid = 'p' + (Math.pow(36, 9) - 1).toString(36) + (59).toString(36);
const worst = '/journal page ' + jid + ' ' + pid + ' ' + 'T'.repeat(titleCut) + ' :: ' + '\\n'.repeat(pageChars);
yes('the longest page line (' + worst.length + ') fits a command on the chat socket (' + commandChars + ')',
    worst.length <= commandChars);

// Execute the actual handler, including the new private-command refusals.
const run = require('./fixtures/chat-relay-cut')(voice);
yes('the chat handler cut is found', typeof run === 'function');
yes('that longest page line goes through the socket whole', run(worst) === worst);
yes('a line said to the room still keeps 400', run('x'.repeat(5000)).length === 400);
const escaped = '/journal-write-v1 ' + JSON.stringify([jid,pid,'\0'.repeat(titleCut),'\0'.repeat(pageChars)]);
yes('the exact codec also carries the worst JSON escapes without cutting',run(escaped)===escaped&&escaped.length<=journalChars);
yes('the exact codec refuses an oversized request rather than cutting it',run('/journal-write-v1 '+'x'.repeat(journalChars))===null);

// The real writePage.
const wp = /(function writePage\([\s\S]*?\n  \})\n/.exec(gm);
yes('writePage is found', !!wp);
if (wp) {
  yes('writePage no longer cuts the text with a slice', !/slice\(0, SOCIAL\.pageChars\)/.test(wp[1]));
  const state = { journals: [{ id: 'j1', pages: [] }] };
  let writes = 0;
  const box = {
    SOCIAL: { pageChars: pageChars, mostPages: 60 },
    stateOf: function () { return state; },
    findJournal: function (s, id) { return s.journals.filter(function (j) { return j.id === id; })[0] || null; },
    tickMemo:null,
    write: function (actor, next) { writes++; state.journals=JSON.parse(JSON.stringify(next.journals));return true; }
  };
  const count = /function lettersOf\(text\)[\s\S]*?\n  function pageTooLong\([^\n]*\n/.exec(gm);
  vm.runInNewContext((count ? count[0] : '') + wp[1] + '\nthis.writePage = writePage;', box);
  const full = 'a\n'.repeat(pageChars / 2);
  yes('a page of exactly pageChars is saved whole', box.writePage(1, 'j1', '', 'Full', full) === '' &&
      state.journals[0].pages.length === 1 && state.journals[0].pages[0].text === full && writes === 1);
  const said = box.writePage(1, 'j1', state.journals[0].pages[0].id, 'Over', full + 'x');
  yes('a page one character over is refused and says how long it is (' + said + ')',
      /too long/.test(said) && said.indexOf(String(pageChars + 1)) !== -1);
  yes('and the page that was there is left as it was', state.journals[0].pages[0].text === full &&
      state.journals[0].pages[0].title === 'Full' && writes === 1);
}

// The page refuses before sending, by the limit the server says.
{
  const view = { journals: [{ id: 'j1', title: 'Road', pages: [{ id: 'p1', title: 'Day', text: 'was' }] }], shared: [], friends: [],
    limits: { journals: 12, pages: 60, chars: pageChars } };
  const p = require('./fixtures/journal-editor')({ view: function () { return JSON.parse(JSON.stringify(view)); } });
  yes('a page name is held to the server\'s title cut', Number(p.titleBox().maxLength) === titleCut);
  p.type('Day', 'a'.repeat(pageChars));
  yes('a page of exactly the limit is sent whole', p.save() === '/journal-write-v1 ' + JSON.stringify(['j1', 'p1', 'Day', 'a'.repeat(pageChars)]));
  const sent = p.sent.length;
  p.type('Day', 'a'.repeat(pageChars + 1)); p.save();
  yes('one letter more is not sent, and the count says so', p.sent.length === sent && /Too long to save/.test(p.foot()));
  yes('and the words stay on the page', p.text().length === pageChars + 1);
  const small = Object.assign({}, view, { limits: { journals: 12, pages: 60, chars: 10 } });
  const q = require('./fixtures/journal-editor')({ view: function () { return JSON.parse(JSON.stringify(small)); } });
  q.type('Day', 'eleven more'); q.save();
  yes('the limit is the server\'s, not a number of the page\'s own', q.sent.length === 0 && /of 10 letters/.test(q.foot()));
}

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
