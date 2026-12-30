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
    if (!p.press('Writing Desk')) throw new Error('Missing Writing Desk button');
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
  yes('opening asks for the current desk before spending', p.lines.length === 1 && !p.press('Bind Journal'));
  p.receive('old');
  yes('a stale reply never enables binding', !p.press('Bind Journal'));
  p.receive(req);
  const text = p.popupText();
  yes('a binder sees the title, page count, cost and what is left out',
    text.includes('Field notes') && text.includes('2 pages') && /Roll of Paper/i.test(text) &&
    /Inkwell/i.test(text) && /permanent/i.test(text) && /pins/i.test(text) && /journal.*unchanged/i.test(text));
  yes('the desk warns about circulation, future edits and cost before binding',
      /anyone.*book.*read and copy/i.test(text) && /edit.*copies.*permanent/i.test(text) &&
      /one Roll of Paper and one Inkwell/i.test(text));
  const bind = p.button('Bind Journal');
  yes('one press binds the selected journal', p.press('Bind Journal'));
  const send = /^\/journal bind j1 ([A-Za-z0-9_-]{1,80}) abc_123$/.exec(p.lines.at(-1));
  yes('the action names the journal, a fresh request and the current token only', send && send[1] !== req);
  bind.click();
  p.receive(req);
  yes('a second press and a late refresh cannot send a second order', !p.press('Bind Journal') && p.lines.length === 2);
  p.receive(send[1], {paper: 1, ink: 0, books}, 'Bound Field notes.');
  yes('the receipt, changed inventory and missing supply appear together',
    p.popupText().includes('Bound Field notes.') && !p.press('Bind Journal') && !p.press('Copy') && /need.*inkwell/i.test(p.popupText()));
  yes('the journal is unchanged', p.text() === 'Snow.');
  p.page.fire(p.doc.activeElement, 'keydown', 'Escape');
  yes('Escape returns the keyboard to the desk opener', p.doc.activeElement === p.button('Writing Desk'));
  yes('Escape closes the desk and leaves the journal open', !p.dialog() && p.win.thornswoodJournal.isOpen());
}
{
  const p = menu([]);
  const req = p.openDesk();
  p.receive(req, {books});
  yes('a writer without a journal can copy from the pack', !p.press('Bind Journal') && p.button('Copy'));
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
  yes('no bind before the exact save answer', !p.press('Bind Journal'));
  p.data.journalSave = {journalId: 'j1', pageId: 'p1', title: 'Day one', text: 'Fresh snow.', status: 'refused'};
  p.feed();
  yes('a refused save keeps the draft, explains the block and still permits copying',
    p.text() === 'Fresh snow.' && /sav/i.test(p.popupText()) && !p.press('Bind Journal') && p.press('Copy'));
}
{
  const p = menu();
  const words = 'x'.repeat(4001);
  p.type('Too long', words);
  const req = p.openDesk();
  p.receive(req, {books});
  yes('an oversized unsaved page cannot bind its older saved text', !p.press('Bind Journal') && p.lines.length === 1);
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
  yes('the exact save answer enables binding', p.press('Bind Journal'));
}
{
  const p = menu();
  p.data.shared = [Object.assign(journal(), {owner: 17, from: 'Lin', access: 'share', whole: true})];
  p.feed();
  yes('open a journal shared with you', p.press(/^Shared with Me/));
  const req = p.openDesk();
  p.receive(req, {books});
  yes('sharing rights never confer binding rights', !p.press('Bind Journal') && p.press('Copy'));
}
{
  const p = menu();
  const req = p.openDesk();
  p.receive(req);
  p.win.thornswoodNet.state = () => ({joined: true});
  p.win.thornswoodNet.say = () => false;
  yes('a socket that closes during a press never leaves the desk waiting',
      p.press('Bind Journal') && /connect/i.test(p.popupText()) && p.press('Refresh'));
}
{
  const p = menu();
  p.win.thornswoodNet = null;
  yes('a missing connection never leaves an order in flight',
    p.press('Writing Desk') && /could not|couldn.t|not connected/i.test(p.popupText()) && p.press('Refresh') && !p.lines.length);
}
{
  const p = menu();
  p.data.journals.push({id: 'j2', title: 'Empty', pages: []});
  p.feed();
  p.go('Empty');
  const req = p.openDesk();
  p.receive(req, {books});
  yes('no journal pages disables Bind, not Copy', !p.press('Bind Journal') && p.button('Copy') && !p.button('Copy').disabled);
  p.press('Done');
  p.data.journals[1].pages.push({id: 'p9', title: 'Letter', text: 'Thank you.'});
  p.feed();
  p.receive(p.openDesk(), {books, token: ''});
  yes('no token means no order', !p.press('Bind Journal') && !p.press('Copy'));
  p.press('Refresh');
  p.receive(p.lines.at(-1).split(' ')[2], {books});
  yes('the chosen journal is bound even when not first in the list', p.press('Bind Journal') && p.lines.at(-1).startsWith('/journal bind j2 '));
}
{
  const p = menu();
  const req = p.openDesk();
  p.receive(req, {books});
  yes('the opening focus never spends supplies', p.doc.activeElement === p.button('Done'));
  const done = p.button('Done');
  const first = p.button('Bind Journal');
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
  yes('servers without desk support do not get a dead button', !p.button('Writing Desk'));
}
{
  const p = menu();
  const start = p.openDesk();
  p.at(p.win.__now() + 15000);
  yes('a lost pack reply offers a fresh check', p.button('Refresh') && !p.button('Refresh').disabled);
  p.receive(start, {books});
  yes('a late pack answer does not unlock an expired order', !p.press('Bind Journal') && !p.press('Copy'));
  p.press('Refresh');
  const next = p.lines.at(-1).split(' ')[2];
  p.receive(next, {books});
  yes('a fresh answer enables a new order', p.press('Bind Journal'));
  const bind = p.lines.at(-1).split(' ')[3];
  const before = p.lines.length;
  p.at(p.win.__now() + 15000);
  yes('a lost receipt never spends twice and says to check the pack',
      p.lines.length === before && /check your pack/i.test(p.popupText()) && !p.press('Bind Journal'));
  p.receive(bind, {books});
  yes('a late receipt cannot repeat or unlock the order', !p.press('Copy') && p.press('Refresh'));
  const refresh = p.lines.at(-1).split(' ')[2];
  p.press('Done');
  const reopened = p.openDesk();
  p.receive(refresh, {books});
  yes('an old desk reply cannot unlock a new visit', !p.press('Bind Journal'));
  p.receive(reopened, {books});
  p.at(p.win.__now() + 15000);
  yes('an earlier timeout cannot cancel a fresh receipt', p.press('Copy') &&
      p.lines.filter(line => line.startsWith('/journal bind ')).length === 1);
}
for (const create of ['+ New journal', '+ New page']) {
  const p = menu();
  yes('request ' + create, p.go(create));
  const desk = p.openDesk();
  if (create === '+ New journal') p.data.journals.push({id: 'j2', title: 'New', pages: []});
  else p.data.journals[0].pages.push({id: 'p3', title: 'New page', text: ''});
  p.receive(desk);
  yes('opening the desk preserves the selected page after ' + create,
      p.title() === 'Day one' && p.text() === 'Snow.' && p.popupText().includes('Field notes'));
  p.data.journals.shift();
  p.feed();
  yes('the order closes when that journal disappears after ' + create, !p.dialog());
}
// A server reply can arrive after the author has selected another page.
for (const leave of ['next page', 'reopen']) {
  const p = menu();
  p.type('Fresh title', 'Fresh words');
  if (leave === 'next page') p.go('Day two');
  else { p.menu.close(); p.open('journal'); }
  const req = p.openDesk();
  p.receive(req, {books});
  yes(leave + ' cannot print the previous version while the save is pending',
      !p.press('Bind Journal') && p.button('Copy') && !p.button('Copy').disabled);
  p.data.journalSave = {journalId:'j1', pageId:'p1', title:'Fresh title', text:'Fresh words', status:'refused'};
  p.feed();
  yes(leave + ' cannot print after the earlier save was refused', !p.press('Bind Journal'));
  p.press('Done');
  if (leave === 'next page') p.go('Day one');
  yes(leave + ' keeps refused words beside the right page',
    p.text() === 'Fresh words' && p.title() === 'Fresh title' && /Not saved/.test(p.foot()));
  p.go('Day two');
  yes(leave + ' asks before discarding the restored draft', /Unsaved changes/.test(p.box()));
  p.answer();
  p.go('Day one');
  yes(leave + ' discards just those words on request', p.text() === 'Snow.' && p.title() === 'Day one');
  p.receive(p.openDesk());
  yes(leave + ' allows the saved edition after an explicit discard', p.press('Bind Journal'));
}
{
  const p = menu();
  p.data.journalSave = {journalId:'j1', pageId:'p1', title:'Old receipt', text:'Earlier words', status:'saved', seq:1};
  p.feed();
  p.type('Old receipt', 'Earlier words');
  const req = p.openDesk();
  p.receive(req);
  yes('an earlier receipt cannot hide a different saved page', !p.press('Bind Journal'));
  Object.assign(p.data.journals[0].pages[0], {title:'Old receipt', text:'Earlier words'});
  p.feed();
  yes('an unchanged old receipt cannot authorize the new save', !p.press('Bind Journal'));
  for (const seq of [0, undefined, '2']) {
    p.data.journalSave.seq = seq;
    p.feed();
    yes('an old, absent or invalid receipt cannot confirm a later draft (' + seq + ')', !p.press('Bind Journal'));
  }
  p.data.journalSave.seq = 2;
  p.feed();
  yes('current receipt and matching words permit binding', p.press('Bind Journal'));
}
{
  const p = menu();
  p.type('Fresh title', 'Fresh words');
  p.go('Day two');
  const req = p.openDesk();
  p.receive(req);
  p.data.journalSave = {journalId:'j1', pageId:'p1', title:'Fresh title', text:'Fresh words', status:'saved'};
  Object.assign(p.data.journals[0].pages[0], {title:'Fresh title', text:'Fresh words'});
  p.feed();
  yes('a late matching save allows binding without switching pages', p.title() === 'Day two' && p.press('Bind Journal'));
}
// Only the latest page receipt is published in each server view.
function writes(p) { return p.lines.filter(line => line.startsWith('/journal-write-v1 ')); }
function receipt(p, index, title, text, status, seq) {
  const page = p.data.journals[0].pages[index];
  if (status !== 'refused') Object.assign(page, {title, text});
  p.data.journalSave = {journalId:'j1', pageId:page.id, title, text, status, seq};
  p.feed();
}
{
  const p = menu();
  p.type('Day one', 'First change');
  p.go('Day two');
  p.type('Day two', 'Second change');
  p.save();
  p.data.journals[0].pages[0].text = 'First change';
  receipt(p, 1, 'Day two', 'Second change', 'saved', 12);
  p.receive(p.openDesk(), {books});
  yes('the latest receipt cannot confirm two different pages', !p.press('Bind Journal') && writes(p).length === 2);
  p.at(p.win.__now() + 15000);
  yes('a missing receipt names the page without re-sending or disabling other orders',
    /Day one/.test(p.popupText()) && !p.press('Bind Journal') && !p.button('Copy').disabled && writes(p).length === 2);
  p.press('Done');
  p.go('Day one');
  yes('the missing save stays on its page until the author retries',
    /unconfirmed/i.test(p.foot()) && p.text() === 'First change' &&
    p.press(/^Retry Save$/i) && writes(p).length === 3 && writes(p)[0] === writes(p)[2]);
  p.receive(p.openDesk());
  receipt(p, 0, 'Day one', 'First change', 'saved', 11);
  yes('a late pre-retry receipt cannot satisfy the retry', !p.press('Bind Journal'));
  receipt(p, 0, 'Day one', 'First change', 'saved', 13);
  yes('the confirmed retry releases the book without touching the other page', p.press('Bind Journal') && writes(p).length === 3);
}
{
  const p = menu();
  p.type('Day one', 'Before sunset.');
  p.save();
  p.type('Day one', 'Snow.');
  p.save();
  yes('reverting to the original value while another value is in flight sends the correction',
    writes(p).length === 2 && writes(p)[1] === '/journal-write-v1 ' + JSON.stringify(['j1', 'p1', 'Day one', 'Snow.']));
  receipt(p, 0, 'Day one', 'Before sunset.', 'saved', 20);
  p.receive(p.openDesk());
  yes('the older version cannot replace the reverted words or make them printable', p.text() === 'Snow.' && !p.press('Bind Journal'));
  receipt(p, 0, 'Day one', 'Snow.', 'saved', 21);
  yes('the reverted words can be bound after their own receipt', p.press('Bind Journal'));
}
{
  const p = menu();
  p.type('Day one', 'Snow again.');
  p.go('Day two');
  p.data.unconfirmedJournals = ['j1'];
  receipt(p, 0, 'Day one', 'Snow again.', 'uncertain', 17);
  p.go('Day one');
  p.receive(p.openDesk());
  yes('identical live text after an uncertain write neither confirms nor retries it',
    !p.press('Bind Journal') && writes(p).length === 1 && /Not saved/.test(p.foot()));
  p.press('Done');
  p.go('Day two');
  yes('even a matching uncertain page asks before discarding', /Unsaved changes/.test(p.box()) && p.answer());
  p.receive(p.openDesk(), {books});
  yes('discarding an editor draft does not authorize an uncertain server copy',
    !p.press('Bind Journal') && /unconfirmed/.test(p.popupText()) && !p.button('Copy').disabled);
  p.press('Done');
  p.go('Day one');
  p.type('Day one', 'Snow at dusk.');
  p.save();
  p.data.unconfirmedJournals = [];
  receipt(p, 0, 'Day one', 'Snow at dusk.', 'saved', 18);
  p.receive(p.openDesk());
  yes('a new confirmed save restores binding', p.press('Bind Journal'));
}
for (const change of [false, true]) {
  const p = menu();
  p.type('Day one', 'Refused words');
  p.save();
  receipt(p, 0, 'Day one', 'Refused words', 'refused', 7);
  p.go('+ New page');
  yes('deferred discard asks before requesting another page', /Unsaved changes/.test(p.box()) && p.answer());
  p.feed();
  yes('no replacement yet keeps the rejected draft', p.text() === 'Refused words' && /Not saved/.test(p.foot()));
  if (change) p.type('Still here', 'Updated while waiting');
  p.data.journals[0].pages.push({id:'p3', title:'Third', text:'Third page'});
  p.feed();
  if (change) {
    yes('new writing while waiting cancels the deferred discard', p.title() === 'Still here' && p.text() === 'Updated while waiting');
  } else {
    yes('the replacement releases just the draft the author chose to discard',
      p.title() === 'Third' && p.go('Day one') && p.text() === 'Snow.');
    p.receive(p.openDesk());
    yes('the discarded draft does not block a later binding', p.press('Bind Journal'));
  }
}
{
  const p = menu();
  p.go('+ New page');
  p.openDesk();
  p.press('Done');
  p.go('+ New page');
  yes('visiting the desk does not duplicate a pending new page request', writes(p).length === 1);
  p.data.journals[0].pages.push({id:'p3', title:'Third', text:'Third page'});
  p.feed();
  yes('a delayed new page leaves the selected page alone', p.title() === 'Day one');
}
{
  const p = menu();
  p.type('Day one', 'Private words');
  p.save();
  p.openDesk();
  p.menu.setCharacter(null);
  p.feed();
  p.open('journal');
  p.at(p.win.__now() + 15000);
  yes('leaving the session clears pending orders, page drafts and their timers',
    !p.dialog() && p.text() === 'Snow.' && !/unconfirmed|Retry/i.test(p.foot()) && writes(p).length === 1);
  p.receive(p.openDesk());
  yes('a new session does not inherit the old binding block', p.press('Bind Journal'));
}
function rename(p, name) {
  const box = p.all('input').find(el => el.getAttribute('aria-label') === 'Journal name');
  box.value = name;
  box.onchange();
}
{
  const p = menu();
  rename(p, ' New    journal   name ');
  yes('the saved name uses the command spacing', p.lines.at(-1) === '/journal title j1 New journal name');
  p.receive(p.openDesk(), {books});
  yes('a title-only change cannot print the previous title', /name/i.test(p.popupText()) &&
      !p.press('Bind Journal') && !p.button('Copy').disabled);
  p.data.journals[0].title = 'New journal name';
  p.feed();
  yes('the author sees the confirmed title before binding', p.popupText().includes('New journal name') && p.press('Bind Journal'));
}
{
  const p = menu();
  rename(p, 'Declined name');
  p.data.refused = {at: 272, what: 'title'};
  p.feed();
  yes('a refused rename shows the saved title in the journal',
      p.all('input').find(el => el.getAttribute('aria-label') === 'Journal name').value === 'Field notes');
  p.receive(p.openDesk(), {books});
  yes('the refused name stays visible at the desk until the writer chooses the saved one',
      !p.press('Bind Journal') && p.popupText().includes('Declined name') &&
      p.press('Use Saved Name') && p.press('Bind Journal'));
}
{
  const p = menu();
  const net = p.win.thornswoodNet;
  p.win.thornswoodNet = null;
  rename(p, 'Unsent');
  p.win.thornswoodNet = net;
  p.receive(p.openDesk(), {books});
  yes('a failed rename cannot silently print the saved name', !p.press('Bind Journal') && /Unsent/.test(p.popupText()));
  yes('a writer can deliberately choose the saved name', p.press('Use Saved Name') && p.press('Bind Journal'));
}
console.log('\n' + pass + ' passed, 0 failed');
