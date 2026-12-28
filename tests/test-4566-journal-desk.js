'use strict';
// #4566. The real J page, a stand-in document and owner views. No socket or game.
const editor = require('./fixtures/journal-editor');
let pass = 0;
function yes(name, ok) {
  if (!ok) throw new Error(name);
  console.log('PASS  ' + name);
  pass++;
}
function journal() {
  return {id: 'j1', title: 'Field notes', pages: [{id: 'p1', title: 'Day one', text: 'Snow.'},
    {id: 'p2', title: 'Day two', text: 'Rain.'}]};
}
function menu(journals) {
  const data = {journals: journals || [journal()], shared: [], writingDesk: null};
  const p = editor({view: () => data});
  p.data = data;
  p.dialog = () => p.S.root.querySelector('.jpop');
  p.popupText = () => p.dialog() ? p.dialog().textContent : '';
  p.openDesk = function () {
    if (!p.press('Writing desk')) throw new Error('Missing Writing desk button');
    const match = /^\/journal desk ([A-Za-z0-9_-]{1,80})$/.exec(p.lines.at(-1));
    if (!match) throw new Error('Missing desk request');
    return match[1];
  };
  p.receive = function (request, extra, message, ok = true) {
    data.writingDesk = Object.assign({near: true, paper: 2, ink: 1, token: 'abc_123', books: [],
      result: {request, ok, message: message || ''}}, extra);
    p.feed();
  };
  return p;
}
const books = [{id: '11', title: '<b>Letter</b>', count: 1}, {id: '17', title: '<b>Letter</b>', count: 2}];
{
  const p = menu();
  const req = p.openDesk();
  yes('opening asks for the current desk before spending', p.lines.length === 1 && !p.press('Bind journal'));
  p.receive('old');
  yes('a stale reply never enables binding', !p.press('Bind journal'));
  p.receive(req);
  const text = p.popupText();
  yes('a binder sees the title, page count, cost and what is left out',
    text.includes('Field notes') && text.includes('2 pages') && /Roll of Paper/i.test(text) &&
    /Inkwell/i.test(text) && /permanent/i.test(text) && /pins/i.test(text) && /journal.*unchanged/i.test(text));
  yes('the desk warns about circulation, future edits and cost before binding',
      /anyone.*book.*read and copy/i.test(text) && /edit.*copies.*permanent/i.test(text) &&
      /one Roll of Paper and one Inkwell/i.test(text));
  const bind = p.button('Bind journal');
  yes('one press binds the selected journal', p.press('Bind journal'));
  const send = /^\/journal bind j1 ([A-Za-z0-9_-]{1,80}) abc_123$/.exec(p.lines.at(-1));
  yes('the action names the journal, a fresh request and the current token only', send && send[1] !== req);
  bind.click();
  p.receive(req);
  yes('a second press and a late refresh cannot send a second order', !p.press('Bind journal') && p.lines.length === 2);
  p.receive(send[1], {paper: 1, ink: 0, books}, 'Bound Field notes.');
  yes('the receipt, changed inventory and missing supply appear together',
    p.popupText().includes('Bound Field notes.') && !p.press('Bind journal') && !p.press('Copy') && /need.*inkwell/i.test(p.popupText()));
  yes('the journal is unchanged', p.text() === 'Snow.');
  p.page.fire(p.doc.activeElement, 'keydown', 'Escape');
  yes('Escape returns the keyboard to the desk opener', p.doc.activeElement === p.button('Writing desk'));
  yes('Escape closes the desk and leaves the journal open', !p.dialog() && p.win.thornswoodJournal.isOpen());
}
{
  const p = menu([]);
  const req = p.openDesk();
  p.receive(req, {books});
  yes('a writer without a journal can copy from the pack', !p.press('Bind journal') && p.button('Copy'));
  yes('a copier also sees the public reading and copying warning', /anyone.*book.*read and copy/i.test(p.popupText()));
  yes('same titles have distinct numbers and title markup is literal',
      p.popupText().includes('#11') && p.popupText().includes('#17') && p.popupText().includes('<b>Letter</b>'));
  yes('a copy selects the right book', p.press('Copy', 1));
  const send = /^\/journal copy 17 ([A-Za-z0-9_-]{1,80}) abc_123$/.exec(p.lines.at(-1));
  yes('the chosen number goes to the server', send && !p.press('Copy'));
  p.receive(send[1], {near: false, token: '', books}, 'You have left the writing desk.', false);
  yes('a refusal is visible and prevents another copy away from the desk',
      p.popupText().includes('You have left the writing desk.') && !p.press('Copy'));
  yes('Refresh asks again without charging', p.press('Refresh') && p.lines.at(-1).startsWith('/journal desk '));
  p.receive(p.lines.at(-1).split(' ')[2], {books, paper: 0});
  yes('the missing paper is named and no copy can be sent', /need.*roll of paper/i.test(p.popupText()) && !p.press('Copy'));
  p.press('Done');
  const next = p.openDesk();
  yes('reopening waits for fresh state', next !== req && !p.press('Copy'));
  p.receive(next, {books, token: 'next'});
  yes('the new token is used', p.press('Copy') && /^\/journal copy 11 \S+ next$/.test(p.lines.at(-1)));
}
{
  const p = menu();
  p.type('Day one', 'Fresh snow.');
  const req = p.openDesk();
  yes('edits are sent before requesting a desk', p.lines[0].startsWith('/journal-write-v1 '));
  p.receive(req, {books});
  yes('no bind before the exact save answer', !p.press('Bind journal'));
  p.data.journalSave = {journalId: 'j1', pageId: 'p1', title: 'Day one', text: 'Fresh snow.', status: 'refused'};
  p.feed();
  yes('a refused save keeps the draft, explains the block and still permits copying',
    p.text() === 'Fresh snow.' && /sav/i.test(p.popupText()) && !p.press('Bind journal') && p.press('Copy'));
}
{
  const p = menu();
  const words = 'x'.repeat(4001);
  p.type('Too long', words);
  const req = p.openDesk();
  p.receive(req, {books});
  yes('an oversized unsaved page cannot bind its older saved text', !p.press('Bind journal') && p.lines.length === 1);
  p.press('Refresh');
  p.receive(p.lines.at(-1).split(' ')[2], {books});
  p.press('Done');
  yes('checking the desk and returning preserves both draft fields', p.text() === words && p.title() === 'Too long' && /too long/i.test(p.foot()));
}
{
  const p = menu();
  p.type('New', 'A fresh page');
  const req = p.openDesk();
  p.receive(req);
  p.data.journalSave = {journalId: 'j1', pageId: 'p1', title: 'New', text: 'A fresh page', status: 'saved'};
  Object.assign(p.data.journals[0].pages[0], {title: 'New', text: 'A fresh page'});
  p.feed();
  yes('the exact save answer enables binding', p.press('Bind journal'));
}
{
  const p = menu();
  p.data.shared = [Object.assign(journal(), {owner: 17, from: 'Lin', access: 'share', whole: true})];
  p.feed();
  yes('open a journal shared with you', p.press(/^Shared with me/));
  const req = p.openDesk();
  p.receive(req, {books});
  yes('sharing rights never confer binding rights', !p.press('Bind journal') && p.press('Copy'));
}
{
  const p = menu();
  const req = p.openDesk();
  p.receive(req);
  p.win.thornswoodNet.state = () => ({joined: true});
  p.win.thornswoodNet.say = () => false;
  yes('a socket that closes during a press never leaves the desk waiting',
      p.press('Bind journal') && /connect/i.test(p.popupText()) && p.press('Refresh'));
}
{
  const p = menu();
  p.win.thornswoodNet = null;
  yes('a missing connection never leaves an order in flight',
    p.press('Writing desk') && /could not|couldn.t|not connected/i.test(p.popupText()) && p.press('Refresh') && !p.lines.length);
}
{
  const p = menu();
  p.data.journals.push({id: 'j2', title: 'Empty', pages: []});
  p.feed();
  p.go('Empty');
  const req = p.openDesk();
  p.receive(req, {books});
  yes('no journal pages disables Bind, not Copy', !p.press('Bind journal') && p.button('Copy') && !p.button('Copy').disabled);
  p.press('Done');
  p.data.journals[1].pages.push({id: 'p9', title: 'Letter', text: 'Thank you.'});
  p.feed();
  p.receive(p.openDesk(), {books, token: ''});
  yes('no token means no order', !p.press('Bind journal') && !p.press('Copy'));
  p.press('Refresh');
  p.receive(p.lines.at(-1).split(' ')[2], {books});
  yes('the chosen journal is bound even when not first in the list', p.press('Bind journal') && p.lines.at(-1).startsWith('/journal bind j2 '));
}
{
  const p = menu();
  const req = p.openDesk();
  p.receive(req, {books});
  yes('the opening focus never spends supplies', p.doc.activeElement === p.button('Done'));
  const done = p.button('Done');
  const first = p.button('Bind journal');
  p.page.fire(done, 'keydown', 'Tab');
  yes('Tab stays on the desk instead of reaching the journal behind it', p.doc.activeElement === first);
  p.page.fire(first, 'keydown', 'Tab', {shiftKey: true});
  yes('Shift+Tab wraps to Done', p.doc.activeElement === done);
  const before = p.lines.length;
  p.win.thornswoodNet.state = () => ({joined: false});
  p.press('Copy');
  yes('an offline order never enters the chat queue', p.lines.length === before && /connect/i.test(p.popupText()));
  p.win.thornswoodNet.state = () => ({joined: true});
  p.press('Refresh');
  const later = p.lines.at(-1).split(' ')[2];
  p.press('Done');
  p.receive(later, {books});
  yes('a late answer does not reopen the desk', !p.dialog());
}
{
  const p = menu();
  const req = p.openDesk();
  p.receive(req, {near: false, token: '', paper: 0, ink: 0}, 'Check your pack before trying again.', false);
  yes('an unreadable pack is never reported as empty or missing supplies',
     p.popupText().includes('Check your pack') && !p.popupText().includes('0 in pack') && !p.popupText().includes('You need'));
}
{
  const p = menu();
  delete p.data.writingDesk;
  p.feed();
  yes('servers without desk support do not get a dead button', !p.button('Writing desk'));
}
console.log('\n' + pass + ' passed, 0 failed');
