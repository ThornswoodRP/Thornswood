'use strict';
// #4566. Drive the real J menu through one queued save + desk press, then
// check the actual physical book after the author edits the journal again.
const standIn = require('./stand-in-server');
const editor = require('./fixtures/journal-editor');
const t = standIn.checks(), yes = t.yes;
const w = standIn.world({name:'4566-journal-flow',settings:{thornswoodServer:'main'}});
const cell = '3c:Skyrim.esm', desk = '24001:Thornswood-Content.esp';
const actor = w.person(0xff004566, {profileId:1020, name:'Asta', cell, pos:[0,0,0]});
const written = '982008:Thornswood-Content.esp', book = w.idOf(written);
w.record(written, 'BOOK', {editorId:'ThornswoodWrittenBook'});
w.record(desk, 'FURN');
function run() {
  if (!w.boot()) return;
  w.arrive(actor); w.run(30000);
  const social = w.box().__thornswoodSocial;
  const j = social.newJournal(actor, 'Sky & sea').journal;
  social.writePage(actor, j.id, '', 'First', 'Draft');
  social.push(actor);
  for (const item of ['33761:Skyrim.esm', '4c3c6:Skyrim.esm']) {
    w.record(item, 'MISC');
    w.give(actor, w.idOf(item), 2);
  }
  w.ref(0xff004568, {base:desk, cell, pos:[70,0,0], type:'FURN'});
  const journals = () => w.prop(actor, 'thornswoodSocialJournals');
  const p = editor({view:() => w.prop(actor, 'thornswoodSocialView'), journals});
  function press(label, count) {
    const before = p.lines.length;
    if (!yes(label + ' sends the expected number of commands', p.press(label) && p.lines.length === before + count)) return;
    w.sayAll(actor, p.lines.slice(before)); w.run(2200); p.feed();
    const state = journals().writingDesk;
    yes(label + ' has a server reply on the desk', state && state.result.ok &&
        p.S.root.querySelector('.jpop').textContent.includes(state.result.message));
    return state;
  }
  p.type('New title', 'Snow <3');
  const start = press('Writing desk', 2);
  yes('the desk opens after saving the latest page', start && start.paper === 2 && start.ink === 2 &&
      journals().journalSave.status === 'saved' && p.text() === 'Snow <3');
  if (!start || !start.result.ok) return;
  const bound = press('Bind journal', 1);
  yes('binding spends one of each supply on one book', bound && bound.paper === 1 && bound.ink === 1 && w.count(actor, book) === 1);
  if (!bound || !bound.result.ok) return;
  const copied = press('Copy', 1);
  yes('copying uses the last supplies and disables both actions', copied && copied.paper === 0 && copied.ink === 0 &&
      w.count(actor, book) === 2 && !p.press('Copy') && !p.press('Bind journal'));
  p.press('Done'); p.type('Later', 'Sunshine');
  w.say(actor, p.save()); w.run(2200); p.feed();
  const row = w.prop(actor, 'inventory').entries.find(e => e.baseId === book);
  if (row) w.mp()._twReadWrittenBook(actor, 'read1', row.name);
  yes('the journal remains editable without rewriting the bound text',
      journals().journals[0].pages[0].text === 'Sunshine' &&
      w.prop(actor, 'thornswoodWrittenBookRead')?.text === 'Sky & sea\n\nNew title\nSnow <3');
}
try { run(); } finally { t.done(w); }
