/*
  test-4421-hub-focus-and-words.js

      node site/tests/test-4421-hub-focus-and-words.js

  #4421: after any staff hub action (an inbox button, a note, ban or PK on
  Linked accounts, Accept or Delete in the gallery queue) the hub redrew the
  whole area, so the button that had focus was thrown away and keyboard focus
  fell back to the top of the page; the result went into a line inside that
  same redrawn area with no live role, so a screen reader said nothing; the
  inbox buttons did not say which report they act on; and the inbox's Delete
  question did not name the report.

  This runs the hub (tests/fixtures/hub-page.js) with the site's answers
  scripted, and presses the buttons as a keyboard does (focus, then press):

    A. the inbox: every button names its report; Not doing this puts focus on
       the row that took its place; Delete asks with the report's name and puts focus on the row
       that took its place; a save the site refuses, and one that never
       reaches it, leave the row as it was, with focus on it, and say so.
    B. Linked accounts: Add note keeps focus on that account's button.
    C. the gallery queue: Accept and Delete put focus on the next picture,
       and Delete asks with the picture's name.
    D. a list that comes again by itself leaves focus, and what is being
       typed, where they are.

  Each result must be said in a live region that is not part of the redrawn
  area, since a region that is drawn again with its words already in it is
  not read.
*/
'use strict';
const hubPage = require('../../tests/fixtures/hub-page');

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}
const BJORN = '333333333333333333';
const ok = (body) => ({ status: 200, body });
const attrs = (n) => n.tagName + ' ' + JSON.stringify(n.attrs);

(async function main() {
  // -------------------------------------------------------------- A. inbox --
  console.log('A. the inbox:');
  const now = Date.now();
  const rows = () => [
    { id: 'i1', kind: 'bug', title: 'a door in Whiterun will not open', state: 'new', at: now - 1000 },
    { id: 'i2', kind: 'bug', title: 'the cart to Riften is late', state: 'new', at: now - 2000 },
    { id: 'i3', kind: 'idea', title: 'more lanterns in Falkreath', state: 'not doing this', at: now - 3000 }
  ];
  const moved = (id, state) => rows().map((r) => (r.id === id ? Object.assign(r, { state }) : r));
  let hub = await hubPage({ path: '/inbox', data: { inbox: rows() } }).ready();
  const region = hub.id('hubsaid');
  yes('the live region is outside what is drawn again', region.getAttribute('aria-live') === 'polite' && !hub.id('page').contains(region));
  const d1 = hub.one('[data-dismiss="i1"]');
  yes('the inbox draws Not doing this for the first report', !!d1);
  yes('  and that button says which report it is for', /a door in Whiterun will not open/.test(d1.getAttribute('aria-label') || ''));

  hub.answer = (p) => (p === '/api/inbox' ? ok({ ok: true, inbox: moved('i1', 'not doing this') }) : undefined);
  hub.press(d1);
  await hub.settle();
  yes('after Not doing this, focus is on the report that took its place (' + attrs(hub.focused()) + ')',
      hub.focused().getAttribute('data-dismiss') === 'i2' && !hub.one('[data-dismiss="i1"]'));
  yes('  and what was done, and to which report, is said (' + hub.spoken() + ')', /a door in Whiterun will not open/.test(hub.spoken()));

  hub.press('[data-inboxtab="closed"]');
  const f3 = hub.one('[data-forget="i3"]');
  yes('Delete on a report already dealt with names it too', !!f3 && /more lanterns in Falkreath/.test(f3.getAttribute('aria-label') || ''));
  hub.answer = (p) => (p === '/api/inbox' ? ok({ ok: true, inbox: rows().slice(1) }) : undefined);
  hub.press('[data-forget="i1"]');
  yes('Delete asks with the report\'s name (' + hub.text('boxhead') + ')', !!hub.popup() && /a door in Whiterun will not open/.test(hub.text('boxhead')) &&
      hub.sent('/api/inbox').length === 1);
  hub.press('#boxgo');
  await hub.settle();
  yes('  and focus goes to the report that took its place (' + attrs(hub.focused()) + ')', !hub.popup() && hub.focused().getAttribute('data-reopen') === 'i3');
  yes('  and it is said (' + hub.spoken() + ')', /delet/i.test(hub.spoken()) && /a door in Whiterun will not open/.test(hub.spoken()));

  hub.press('[data-inboxtab="new"]');
  for (const [what, a] of [['the site refuses', { status: 500, body: { error: 'could not save' } }], ['never reaches the site', 'down']]) {
    hub.answer = (p) => (p === '/api/inbox' ? a : undefined);
    hub.press('[data-dismiss="i2"]');
    await hub.settle();
    yes('a save that ' + what + ' leaves the report as it was', hub.win.S.inbox[0].state === 'new' && !!hub.one('[data-dismiss="i2"]'));
    yes('  with focus on it', hub.focused().getAttribute('data-dismiss') === 'i2');
    yes('  and says it was not saved (' + hub.spoken() + ')', /not saved/i.test(hub.spoken()) && /the cart to Riften is late/.test(hub.spoken()));
  }

  // ---------------------------------------------------- B. linked accounts --
  console.log('\nB. linked accounts:');
  const linked = [{ id: '444444444444444444', name: 'Hulda', profiles: [] }, { id: BJORN, name: 'Bjorn', profiles: [2002] }];
  hub = await hubPage({ path: '/linked', data: { linked } }).ready();
  const note = '[data-act="note"][data-id="' + BJORN + '"]';
  yes('Linked accounts draws Note, naming the account', !!hub.one(note) && /Bjorn/.test(hub.one(note).getAttribute('aria-label')));
  hub.press(note);
  yes('  and it opens on its box', hub.focused().id === 'boxtext' && /Bjorn/.test(hub.text('boxhead')));
  hub.type('#boxtext', 'seen at the gate');
  hub.answer = (p) => (p === '/api/staff/note' ? ok({ ok: true }) : p === '/api/all'
    ? ok({ linked, records: { bans: {}, notes: { [BJORN]: [{ text: 'seen at the gate', by: 'Aela', at: now }] }, pk: {}, names: {} } }) : undefined);
  hub.press('#boxgo');
  await hub.settle();
  yes('after a note, focus is on that account\'s Note again (' + attrs(hub.focused()) + ')', hub.focused() === hub.one(note));
  yes('  and it is said (' + hub.spoken() + ')', /note/i.test(hub.spoken()) && /Bjorn/.test(hub.spoken()));
  yes('  and the note is on the row', /seen at the gate/.test(hub.text('linkedlist')));

  // --------------------------------------------------- C. the gallery queue --
  console.log('\nC. the gallery queue:');
  let waiting = [{ name: 'a-shot.png', by: 'Bjorn', alt: 'A gate', at: now }, { name: 'b-shot.png', by: 'Aela', at: now - 1 }];
  hub = await hubPage({ path: '/uploads', answer: (p) => {
    if (p === '/api/gallery/pending') return ok({ pending: waiting });
    if (p === '/api/public') return ok({ gallery: [] });
    if (p === '/api/gallery/approve') { waiting = waiting.slice(1); return ok({ ok: true, approved: true }); }
    if (p === '/api/gallery/approved') { waiting = []; return ok({ ok: true }); }
  } }).ready();
  yes('the queue draws Accept for the first picture, naming it', /a-shot\.png/.test(hub.one('[data-galok="a-shot.png"]').getAttribute('aria-label')));
  hub.press('[data-galok="b-shot.png"]');
  await hub.settle();
  yes('Accept with no description sends nothing, says so and goes to its box (' + hub.spoken() + ')', !hub.sent('/api/gallery/approve').length &&
      /description/i.test(hub.spoken()) && hub.focused().getAttribute('data-galalt') === 'b-shot.png');
  hub.press('[data-galok="a-shot.png"]');
  await hub.settle();
  yes('after Accept, focus is on the next picture (' + attrs(hub.focused()) + ')',
      ['data-galok', 'data-galdel', 'data-galcopy'].some((a) => hub.focused().getAttribute(a) === 'b-shot.png'));
  yes('  and it is said (' + hub.spoken() + ')', /accept/i.test(hub.spoken()));
  hub.press('[data-galdel="b-shot.png"]');
  yes('Delete asks with the picture\'s name', !!hub.popup() && /b-shot\.png/.test(hub.text('box')) && !hub.sent('/api/gallery/approved').length);
  hub.press('#boxgo');
  await hub.settle();
  yes('  and with the queue empty, focus is still on the page, not thrown to the top (' + attrs(hub.focused()) + ')',
      hub.focused() !== hub.doc.body && hub.id('page').contains(hub.focused()));
  yes('  and it is said (' + hub.spoken() + ')', /delet/i.test(hub.spoken()));

  // ----------------------------------------------- D. a list that comes again --
  console.log('\nD. a list that comes again by itself:');
  hub = await hubPage({ path: '/linked', data: { linked } }).ready();
  const keepUp = hub.timers.filter((t) => t.every)[0].fn;
  const me = { member: true, dev: true, admin: true, name: 'Aela' };
  hub.answer = (p) => (p === '/api/all' ? ok({ me, level: { linked: 'admin' }, linked: linked.concat([{ id: '555555555555555555', name: 'Ilse', profiles: [] }]) }) : undefined);
  hub.one(note).focus();
  keepUp();
  await hub.settle();
  yes('a new account is on the list, and focus is on the same button', /Ilse/.test(hub.text('linkedlist')) && hub.focused() === hub.one(note));
  hub.press(note);
  hub.type('#boxtext', 'half a no');
  hub.answer = (p) => (p === '/api/all' ? ok({ me, level: { linked: 'admin' }, linked }) : undefined);
  keepUp();
  await hub.settle();
  yes('and a note being typed is left alone', !!hub.popup() && hub.id('boxtext').value === 'half a no' && hub.focused().id === 'boxtext' &&
      !/Ilse/.test(hub.text('linkedlist')));
})().catch((e) => yes('the harness ran to the end: ' + (e && e.stack || e), false)).then(() => {
  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  process.exitCode = fail ? 1 : 0;
});
