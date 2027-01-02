'use strict';
/*
  test-11155-journal-refused-save.js

      node game/tests/test-11155-journal-refused-save.js

  #11155. Starting, renaming, sharing, unsharing and throwing away a journal
  said they worked when the save of the journal record was refused, and a share
  told the friend about a journal they did not have. The menu went on showing
  what had been asked for, and New journal took no more presses.

  The whole gamemode runs over the stand-in server, and what it sends goes to
  the real Journal page of the Esc menu. The save is refused in the engine's
  own setter, for that one record.

    A  each action with the save refused: the person is told, the record and
       the menu are as they were, and no friend hears of a share
    B  the same actions with the save taken: the lines they always had

  Read only, apart from its temp folder, which it removes.
*/
const standIn = require('../../tests/stand-in-server');
const escPages = require('../../tests/fixtures/esc-pages');
const escCharacter = require('../../tests/fixtures/esc-character');
const t = standIn.checks(), yes = t.yes;

const PLUGINS = standIn.npcCatalogue().population.plugins;
const w = standIn.world({ name: '11155-journal', settings: { thornswoodServer: 'test', loadOrder: PLUGINS }, loadOrder: PLUGINS });
const CELL = '3c:Skyrim.esm';
const BRENNA = w.person(0xff011155, { profileId: 1000, name: 'Brenna', cell: CELL, pos: [0, 0, 0] });
const CORVIN = w.person(0xff011156, { profileId: 1002, name: 'Corvin', cell: CELL, pos: [40, 0, 0] });
yes('the whole gamemode loads', w.boot());
if (!w.loaded()) { t.done(w); return; }
[BRENNA, CORVIN].forEach(w.arrive);
w.run(30000);

const social = function () { return w.box().__thornswoodSocial; };
const stored = function () { return w.prop(BRENNA, 'thornswoodSocial'); };
const sent = function (who) { return w.prop(who, 'thornswoodSocialJournals'); };
function say(line) {
  const n = w.heard(BRENNA).length, m = w.heard(CORVIN).length;
  w.say(BRENNA, line); w.run(2100);
  return { me: w.heardSince(BRENNA, n).join(' | '), friend: w.heardSince(CORVIN, m).join(' | ') };
}
let refusals = 0;
function refusing(fn) {
  const set = w.mp().set;
  w.mp().set = function (id, key, value) {
    if (id === BRENNA && key === 'thornswoodSocial') { refusals++; throw new Error('fixture save refused'); }
    return set.call(this, id, key, value);
  };
  try { return fn(); } finally { w.mp().set = set; }
}

social().befriend(BRENNA, CORVIN);
say('/journal new Field notes');
const J = stored().journals[0].id;
say('/journal page ' + J + ' - Camp :: Four of them.');
const P = stored().journals[0].pages[0].id;

/* Brenna's own menu, fed what the server sends her. */
const m = escPages();
function feed() {
  m.win.thornswoodJournal.setData(w.prop(BRENNA, 'thornswoodSocialView'));
  m.win.thornswoodJournal.setJournals(JSON.parse(JSON.stringify(sent(BRENNA))));
}
m.feed(Object.assign(escCharacter(Date.now()), { journal: null }));
feed(); m.open('journal');
const root = m.reader(function () { return m.doc.getElementById('ts-menu'); });
const labelled = function (tag, words) { return root.all(tag).filter(function (e) { return e.getAttribute('aria-label') === words; })[0] || null; };
const nameBox = function () { return labelled('input', 'Journal name'); };
const lastLine = function () { return m.lines[m.lines.length - 1]; };

// ------------------------------------------------------------ A. refused --
const NOT = /could not be saved/;
function refused(what, line, menu) {
  const before = JSON.stringify(stored()), n = refusals;
  const heard = refusing(function () { return say(line); });
  yes('A ' + what + ': the save was refused', refusals > n);
  yes('A ' + what + ': the person is told it was not saved (' + heard.me + ')', NOT.test(heard.me) && heard.me.indexOf('|') < 0);
  yes('A ' + what + ': the record is as it was', JSON.stringify(stored()) === before);
  yes('A ' + what + ': the friend hears nothing (' + heard.friend + ')', heard.friend === '');
  yes('A ' + what + ': the journals sent to the menu are the ones in the record',
    JSON.stringify(sent(BRENNA).journals) === JSON.stringify(stored().journals) && !(sent(CORVIN).shared || []).length === !shares());
  feed();
  if (menu) { menu(); }
}
function shares() {
  return stored().journals.some(function (b) { return b.shared[1002] || b.pages.some(function (p) { return p.shared[1002]; }); });
}

m.press('+ New journal');
yes('A new: the menu asks for one', lastLine() === '/journal new Journal');
refused('new', '/journal new Journal', function () {
  const n = m.lines.length;
  m.press('+ New journal');
  yes('A new: the menu takes the next press', m.lines.length === n + 1 && lastLine() === '/journal new Journal');
});

nameBox().value = 'Renamed'; nameBox().onchange();
yes('A rename: the menu asks for it', lastLine() === '/journal title ' + J + ' Renamed');
refused('rename', '/journal title ' + J + ' Renamed', function () {
  yes('A rename: the menu shows the name it still has (' + nameBox().value + ')', nameBox().value === 'Field notes');
});

refused('share', '/journal share ' + J + ' - 1002');
refused('share a page', '/journal share ' + J + ' ' + P + ' 1002');
refused('share with an access', '/journal shareaccess ' + J + ' - edit 1002');

// Shared for real, so there is something to change and to take away.
yes('B share: the friend is told once it is saved', (function () {
  const h = say('/journal share ' + J + ' - 1002');
  return h.me === 'Shared with Corvin.' && /shared a journal with you/.test(h.friend) && shares();
})());
feed();
m.press('Share');
const can = labelled('select', 'Corvin can');
yes('A access: the menu lists what Corvin can do', !!can && can.value === 'read');
if (can) {
  can.value = 'edit'; can.onchange();
  refused('access', lastLine(), function () {
    const now = labelled('select', 'Corvin can');
    yes('A access: the menu shows what he still can (' + (now && now.value) + ')', !!now && now.value === 'read');
  });
}
m.press('Done');
refused('unshare one friend', '/journal unshare ' + J + ' - 1002');
refused('unshare', '/journal unshare ' + J + ' -');
refused('throw away', '/journal drop ' + J, function () {
  yes('A throw away: the menu still has it', !!nameBox() && nameBox().value === 'Field notes');
});

// -------------------------------------------------------------- B. saved --
let h = say('/journal share ' + J + ' ' + P + ' 1002');
h = say('/journal unshare ' + J + ' -');
yes('B unshare the journal, and a page shared on its own stays shared (' + h.me + ')',
  h.me === 'Not shared any more.' && !stored().journals[0].shared[1002] && stored().journals[0].pages[0].shared[1002] === true);
h = say('/journal unshare ' + J + ' ' + P);
yes('B unshare the page (' + h.me + ')', h.me === 'Not shared any more.' && !shares());
h = say('/journal title ' + J + ' Road notes');
yes('B rename says nothing and is kept (' + h.me + ')', h.me === '' && stored().journals[0].title === 'Road notes');
h = say('/journal new Second');
yes('B new (' + h.me + ')', h.me === 'Started Second.' && stored().journals.length === 2);
h = say('/journal drop ' + J);
yes('B throw away (' + h.me + ')', h.me === 'Thrown away.' && stored().journals.length === 1);
h = say('/journal drop ' + J);
yes('B one that is gone is still no such journal (' + h.me + ')', h.me === 'No such journal.');
feed();
yes('B the menu shows the one left', !!nameBox() && nameBox().value === 'Second');
t.done(w);
