'use strict';
/*
  test-4461-rule-pages.js

      node tests/test-4461-rule-pages.js

  #4461. Four pages restated a rule another page owns, and got it wrong:

    A  People said 1 to 8 play an emote with the wheel shut. Emotes, and the
       wheel's own code, leave those keys to the game with it shut.
    B  People said plain speech reaches everybody on the live server. Chat
       says it is local on both.
    C  Death said a wake lands only in a town you can choose at creation, and
       Notice boards called its ten boards one per creation town. A death on
       Solstheim wakes in Raven Rock, which Creation does not offer.
    D  Races said legion-issue Imperial armour stays open. Embassy says only
       the embassy roll crafts Imperial gear.

  Each part holds the fixed page to the owning page, and fails on the old
  line. Read only.
*/
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const flat = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n').replace(/\s+/g, ' ');

let pass = 0, fail = 0;
function yes(what, ok, why) {
  if (ok) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what + (why ? '\n      ' + why : '')); }
}
const S = 'docs/systems/';
const people = flat(S + 'people.md');

// ---- A: the number keys -----------------------------------------------------
const OLD_KEYS = /number keys 1 to 8 play a slot with the wheel shut/i;
yes('A  Emotes leaves 1 to 8 to the game with the wheel shut', /With the wheel shut, 1 to 8 are Skyrim's own favourites hotkeys[^.]*they play no emote/.test(flat(S + 'emotes.md')));
yes('A  People says the same, and links Emotes', !OLD_KEYS.test(people) &&
  /1 to 8 play a slot only while the wheel is open; with it shut they are Skyrim's own favourites hotkeys \(\[Emotes\]\(emotes\.md\)\)/.test(people));
yes('A  the check sees the old line', OLD_KEYS.test('The number keys 1 to 8 play a slot with the wheel shut.'));

// ---- B: plain speech --------------------------------------------------------
const OLD_LIVE = /goes to everybody, which is how the live voice service is left/i;
yes('B  Chat puts plain speech local on both servers', /Plain speech in the box is local on both servers/.test(flat(S + 'chat.md')));
yes('B  People says the same, and links Chat', !OLD_LIVE.test(people) && !/local on the dev voice service/.test(people) &&
  /Plain speech in the box is local on both servers, same cell, about 57 metres, as \[Chat\]\(chat\.md\) says/.test(people));
yes('B  the voice installer sets the range on by default', /\[string\]\$ChatRange = 'on'/.test(flat('scripts/deploy/Install-Voice.ps1')));
yes('B  the check sees the old line', OLD_LIVE.test('Left unset, a plain line still goes to everybody, which is how the live voice service is left.'));

// ---- C: where a wake lands --------------------------------------------------
const death = flat(S + 'death.md');
const boards = flat(S + 'noticeboards.md');
const OLD_WAKE = /same towns you can choose at creation are the towns a wake can land in/i;
const OLD_BOARDS = /Ten boards, one per town in \[Creation\]/i;
const creationTowns = (/The towns are ([^(]*) \(`game\\data\\chargen\.json`\)/.exec(flat(S + 'creation.md')) || ['', ''])[1];
yes('C  Creation offers nine towns and Raven Rock is not one (' + creationTowns + ')',
  creationTowns.split(/, | and /).length === 9 && !/Raven Rock/.test(creationTowns));
yes('C  Death wakes a death on Solstheim in Raven Rock', /On Solstheim that is the temple or the Retching Netch in Raven Rock/.test(death));
yes('C  Death no longer ties a wake to the creation towns, and names Raven Rock as outside them',
  !OLD_WAKE.test(death) && /Raven Rock, which is not one of them/.test(death));
yes('C  Notice boards counts Raven Rock apart from the nine creation towns',
  !OLD_BOARDS.test(boards) && /Ten boards: one in each of the nine towns of \[Creation\]\(creation\.md\), and Raven Rock's, which is not a starting town/.test(boards));
yes('C  the check sees the old lines', OLD_WAKE.test('The same towns you can choose at creation are the towns a wake can land in.') &&
  OLD_BOARDS.test('Ten boards, one per town in [Creation](creation.md).'));

// ---- D: Imperial armour -----------------------------------------------------
const races = flat(S + 'races.md');
const OLD_LEGION = /legion issue stays open/i;
yes('D  Embassy: the embassy roll is who may craft Imperial gear', /Imperial and Penitus gear is not found in Skyrim\.[^#]*The embassy roll is who may craft it/.test(flat(S + 'embassy.md')));
yes('D  Races says only the embassy roll crafts it, and links Embassy', !OLD_LEGION.test(races) &&
  /Imperial armour, legion issue included, locks to no race, but it is not open either: only the embassy roll may craft it \(\[Embassy\]\(embassy\.md\)\)/.test(races));
yes('D  the check sees the old line', OLD_LEGION.test('Imperial armour that is legion issue stays open.'));

// None of the old lines anywhere in the docs or the site's pages.
function pages(dir) {
  const out = [];
  for (const e of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
    const rel = dir + '/' + e.name;
    if (e.isDirectory()) { if (rel !== 'docs/systems/lists') { out.push(...pages(rel)); } } else if (/\.md$/.test(e.name)) { out.push(rel); }
  }
  return out;
}
const all = pages('docs').concat(pages('site/data'));
const back = all.filter((f) => [OLD_KEYS, OLD_LIVE, OLD_WAKE, OLD_BOARDS, OLD_LEGION].some((re) => re.test(flat(f))));
yes('no page in docs or site/data has any of the old lines (' + all.length + ' pages)', back.length === 0, back.join(', '));

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
