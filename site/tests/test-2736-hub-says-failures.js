'use strict';
/*
  test-2736-hub-says-failures.js

      node .\site\tests\test-2736-hub-says-failures.js

  #2736. Two reads on the staff hub dropped their failure with an empty catch:
  refresh(), which fetches /api/all again after a ban, a note or a PK, so a
  failed fetch left staff on the old lists with nothing said; and the staff
  gallery, which read a refused answer as an empty list ("Nothing in the
  gallery yet") and left the old list up when the site did not answer at all.
  Accepting a picture ignored the site's answer, so a refused accept just
  redrew the list.

  Runs the real hub (tests/fixtures/hub-page.js) with the site's answers
  scripted:
    A. refresh rejects on a refused answer and on no answer, and keeps S as it
       was; it fills S on a good answer;
    B. the staff action says it was done and that the list is old when only
       the refresh failed, and the site's own sentence when the action itself
       was refused;
    C. the gallery says it could not be read, naming the answer, for a
       refused read and for no answer, and draws the lists on a good answer;
    D. Accept shows the site's error when it refuses, and says so when the
       site does not answer.

  Nothing leaves the machine.
*/
const fs = require('fs');
const path = require('path');
const hubPage = require('../../tests/fixtures/hub-page');

const SRC = fs.readFileSync(path.join(__dirname, '..', '..', 'site', 'public', 'hub.js'), 'utf8').split('\r\n').join('\n');
let pass = 0, fail = 0;
function yes(what, c) {
  if (c) { pass++; console.log('PASS  ' + what); } else { fail++; console.log('FAIL  ' + what); }
}
const BJORN = '333333333333333333';
const LINKED = [{ id: BJORN, name: 'Bjorn', profiles: [2002] }];
const refused = (status, error) => ({ status, body: { error } });

(async () => {
  yes('no empty catch is left in the hub', !/catch\s*\(\s*function\s*\(\s*\w*\s*\)\s*\{\s*\}\s*\)/.test(SRC));

  // A
  let hub = await hubPage({ path: '/linked', data: { linked: LINKED } }).ready();
  let all;
  hub.answer = (p) => (p === '/api/all' ? all : undefined);
  async function again(a) {
    all = a;
    let err = null;
    await hub.win.refresh().catch((e) => { err = e; });
    return err;
  }
  let err = await again(refused(401, 'sign in first'));
  yes('A1 a refused /api/all rejects (' + (err && err.message) + ')', !!err && /401/.test(err.message));
  yes('A2 and S keeps what it had', hub.win.S.linked[0].name === 'Bjorn');
  yes('A3 no answer rejects', !!(await again('down')) && hub.win.S.linked.length === 1);
  yes('A4 an answer that is not JSON rejects', !!(await again({ status: 200 })) && hub.win.S.linked.length === 1);
  err = await again({ status: 200, body: { linked: [], sessions: [{ session: 'a', who: '1' }, { session: 'b', who: '1' }] } });
  yes('A5 a good answer fills S', !err && hub.win.S.linked.length === 0 && hub.win.S.sessions.length === 2);

  // The page asks again by itself, and says it once when it cannot.
  hub = await hubPage({ path: '/linked', data: { linked: LINKED } }).ready();
  const clock = hub.timers.filter((t) => t.every && t.ms === 30000)[0];
  yes('A6 the open page is asked for again twice a minute', !!clock);
  hub.answer = (p) => (p === '/api/all' ? 'down' : undefined);
  clock.fn(); await hub.settle();
  yes('A7 a list that could not be read again stays, and that is said (' + hub.spoken() + ')',
      /^Not updating: /.test(hub.spoken()) && /Bjorn/.test(hub.text('linkedlist')));
  hub.id('hubsaid').textContent = '';
  clock.fn(); await hub.settle();
  yes('A8 once, not every half minute', hub.spoken() === '');
  hub.answer = undefined; hub.answer = () => undefined;
  hub.answer = (p) => (p === '/api/all' ? { status: 200, body: { me: { dev: true, admin: true, name: 'Aela' }, level: { linked: 'admin' },
    linked: LINKED.concat([{ id: '444444444444444444', name: 'Hulda', profiles: [] }]) } } : undefined);
  clock.fn(); await hub.settle();
  yes('A9 and what is new comes in by itself', /Hulda/.test(hub.text('linkedlist')));

  // B
  async function note(noteAnswer, allAnswer) {
    const h = await hubPage({ path: '/linked', data: { linked: LINKED } }).ready();
    h.answer = (p) => (p === '/api/staff/note' ? noteAnswer : p === '/api/all' ? allAnswer : undefined);
    h.press('[data-act="note"]');
    h.type('#boxtext', 'seen at the gate');
    h.press('#boxgo');
    await h.settle();
    return h;
  }
  let h = await note({ status: 200, body: { ok: true } }, refused(502, 'no'));
  yes('B1 a refresh that fails after an action says it was done and the list is old (' + h.spoken() + ')',
      /^Note added for Bjorn\. The list could not be read again \(.*502.*\)\.$/.test(h.spoken()) && !h.popup());
  h = await note(refused(400, 'that is your own account'));
  yes('B2 a refused action shows the site\'s own sentence, and the popup and what was typed stay',
      !!h.popup() && h.id('boxsaid').textContent === 'That is your own account.' && h.id('boxtext').value === 'seen at the gate');

  // C
  async function gallery(pending, live) {
    const g = await hubPage({ path: '/uploads', answer: (p) =>
      (p === '/api/gallery/pending' ? pending : p === '/api/public' ? live : undefined) }).ready();
    return g;
  }
  const ok = (body) => ({ status: 200, body });
  let g = await gallery(refused(403, 'staff only'), ok({ gallery: [] }));
  yes('C1 a refused read says the gallery could not be read, with the site\'s reason (' + g.text('galgrid') + ')',
      /could not be read/.test(g.text('galgrid')) && /staff only/.test(g.text('galgrid')));
  yes('C2 and does not say the gallery is empty', !/Nothing/.test(g.text('galgrid')));
  g = await gallery(ok({ pending: [] }), 'down');
  yes('C3 no answer says it could not be read', /could not be read: could not reach the site/.test(g.text('galgrid')));
  g = await gallery(ok({ pending: [] }), ok({ gallery: [] }));
  yes('C4 two good empty answers say the gallery is empty', /Nothing waiting/.test(g.text('galgrid')) && /Nothing live/.test(g.text('galgrid')));

  // D
  async function act(what, answer) {
    const d = await gallery(ok({ pending: [{ name: 'a.png', by: 'Bjorn', alt: 'A gate', at: 1 }] }), ok({ gallery: [] }));
    const read = d.answer;
    d.answer = (p, o) => (/^\/api\/gallery\/approve/.test(p) ? answer : read(p, o));
    d.press(what);
    if (d.id('boxgo')) d.press('#boxgo');
    await d.settle();
    return d;
  }
  let d = await act('[data-galok="a.png"]', refused(409, 'somebody took it away'));
  yes('D1 Accept shows the site\'s error (' + d.spoken() + ')', d.spoken() === 'Not accepted: Somebody took it away.');
  d = await act('[data-galok="a.png"]', 'down');
  yes('D2 Accept says when the site does not answer (' + d.spoken() + ')', d.spoken() === 'Not accepted: Could not reach the site.');
  yes('   and the picture is still waiting', !!d.one('[data-galok="a.png"]'));
  d = await act('[data-galdel="a.png"]', 'down');
  yes('D3 Delete says when the site does not answer', !!d.popup() && d.id('boxsaid').textContent === 'Could not reach the site.' &&
      !!d.one('[data-galok="a.png"]'));

  console.log('');
  console.log(pass + ' passed, ' + fail + ' failed');
  process.exitCode = fail ? 1 : 0;
})().catch((e) => { console.log('FAIL  the harness itself threw: ' + String(e && e.stack || e).replace(/\n/g, '\n      ')); process.exitCode = 1; });
