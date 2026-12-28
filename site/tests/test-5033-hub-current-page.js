'use strict';
/*
  test-5033-hub-current-page.js

      node site\tests\test-5033-hub-current-page.js

  #5033. Two things on the staff hub left a screen reader short: the open tab
  was told apart only by its colour, and a tab change drew the new page and
  said nothing, with no top heading to move to.

  This runs the hub as it ships (tests\fixtures\hub-page.js):

    A. after a page change the open tab, and only it, carries
       aria-current="page";
    B. every page the hub can open has exactly one h1, its own name, which
       can take focus;
    C. a page change and the back button move focus to that heading, the
       first draw after sign in does not take focus anywhere, and a redraw of
       the same page leaves it where it was.

  The third thing #5033 found, small print under 4.5 to 1, is measured for
  every colour on every ground in test-3290-hub-faint-contrast.js.

  Read only. Nothing leaves the machine.
*/
const fs = require('fs');
const path = require('path');
const hubPage = require('../../tests/fixtures/hub-page');

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}

const NAMES = { home: 'Hub', uploads: 'Gallery', live: 'Live', linked: 'Linked accounts', sessions: 'Play sessions',
  inbox: 'Inbox', economy: 'Hold economy', ledger: 'Gold and trades', roadmap: 'Roadmap' };

(async () => {
  const hub = await hubPage({ path: '/hub', answer: () => undefined }).ready();
  const tabs = () => hub.all('a.tab');
  const marked = () => tabs().filter((a) => a.getAttribute('aria-current') === 'page').map((a) => a.dataset.k);
  const heads = () => hub.id('page').querySelectorAll('h1');

  yes('the hub has a tab for each of its pages (' + tabs().map((a) => a.dataset.k).join(', ') + ')',
    tabs().map((a) => a.dataset.k).sort().join() === Object.keys(NAMES).sort().join());
  yes('A1 after sign in, Home is the current page and the only one', marked().join() === 'home');
  yes('C1 the first draw after sign in takes focus nowhere', hub.focused() === hub.doc.body);

  for (const k of Object.keys(NAMES).slice(1).concat(['home'])) {
    hub.press(tabs().filter((a) => a.dataset.k === k)[0]);
    await hub.settle();
    const on = tabs().filter((a) => a.dataset.k === k)[0];
    yes('A2 ' + k + ': its tab is marked the current page, and no other is (' + marked().join(', ') + ')', marked().join() === k);
    yes('A3 ' + k + ': the mark rides with the colour',
      tabs().every((a) => /\bon\b/.test(a.className) === (a === on)));
    const h = heads(), html = hub.html('page');
    yes('B1 ' + k + ': the page has one top heading (' + h.length + ' h1)', h.length === 1);
    yes('B2 ' + k + ': it is the page\'s own name, ' + NAMES[k], !!h[0] && h[0].textContent.trim().indexOf(NAMES[k]) === 0);
    yes('B3 ' + k + ': it can take focus without joining the Tab order', !!h[0] && h[0].getAttribute('tabindex') === '-1');
    yes('B4 ' + k + ': no h2 comes before it', html.indexOf('<h2') < 0 || html.indexOf('<h1') < html.indexOf('<h2'));
    yes('C2 ' + k + ': the page change moves focus to that heading', !!h[0] && hub.focused() === h[0]);
  }

  hub.win.location.pathname = '/sessions';
  hub.win.onpopstate();
  await hub.settle();
  yes('C3 the back button is a page change too: focus is on the Play sessions heading',
    hub.focused() === heads()[0] && marked().join() === 'sessions');

  hub.type('#sfind', 'aela');
  await hub.settle();
  yes('C4 a redraw of the same page leaves focus alone', hub.focused() === hub.id('sfind'));

  const files = ['index.html', 'hub.js'].map((f) => fs.readFileSync(path.join(__dirname, '..', 'public', f), 'utf8')).join('\n');
  yes('no table on the hub is marked .edit since the board editor went (#4359)', !/class="[^"]*\bedit\b/.test(files));
})().catch((e) => yes('the harness ran to the end: ' + (e && e.stack || e), false)).then(() => {
  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  process.exitCode = fail ? 1 : 0;
});
