'use strict';
// A press that cannot be taken back asks first, on the Esc menu's real pages:
// one press sends nothing, an answer sends once what its question named, and a
// question left behind (Cancel, another page, the menu closed) sends nothing. A
// button that is pressed twice instead forgets the first press in five seconds.
const escPages = require('../../tests/fixtures/esc-pages');
const D = require('../../tests/fixtures/esc-staff');
let pass = 0, fail = 0;
function yes(name, ok) { console.log((ok ? 'PASS ' : 'FAIL ') + name); ok ? pass++ : fail++; }
const T0 = 1766500000000;
function rig(tab) {
  const m = escPages(); m.at(T0);
  const d = D(T0), page = Object.assign(d.steward, d.office);
  page.world.pending = { id: 'unrest', name: 'Unrest', by: '', at: 25 };
  m.feed(Object.assign(require('../../tests/fixtures/esc-character')(T0), { officePage: page }));
  m.page_ = page;
  m.go = t => { m.open(t); m.lines.length = 0; };
  m.go(tab);
  return m;
}
const said = m => m.lines.filter(l => !/^\/(pick refresh|event-v1|group-v1|jailoffice look)/.test(l)).join('|');
{
  const m = rig('office-door');
  yes('the Door page has Evict', m.press('Evict'));
  yes('one press sends nothing and asks, by name', said(m) === '' && /Evict Lydia Stone-Hand from Breezehome\?/.test(m.box()));
  m.press('Cancel');
  yes('Cancel sends nothing and the question goes', said(m) === '' && m.box() === '');
  m.press('Evict'); m.answer();
  yes('the answer sends once, and the question goes', said(m) === '/evict a:S' && m.box() === '');
}
{
  const m = rig('office-door');
  m.press('Evict'); m.menu.close(); m.go('office-door');
  yes('closing the menu leaves no question behind', m.box() === '' && said(m) === '');
  m.press('Evict'); m.go('staff-world');
  yes('nor does another page', m.box() === '' && said(m) === '');
}
{
  const m = rig('staff-world');
  m.press('Confirm'); m.answer();
  yes('the war confirmation sends the proposal it named', said(m) === '/world confirm unrest 25');
  m.go('staff-company'); m.press('Confirm'); m.answer();
  yes('and so does the company\'s', said(m) === '/companyterms confirm ' + m.page_.company.pending.at);
}
{
  const m = rig('staff-world');
  let sent = 0;
  const b = m.K.twice('Bring it in', 'Press again to bring it in', () => { sent++; });
  b.click();
  yes('a button pressed twice arms on the first press', sent === 0 && b.textContent === 'Press again to bring it in');
  m.at(T0 + 5100);
  yes('and forgets it in five seconds', b.textContent === 'Bring it in');
  b.click();
  yes('a late press only arms again', sent === 0);
  b.click();
  yes('two in time send once', sent === 1 && b.textContent === 'Bring it in');
  b.click();
  yes('and a later single press does not repeat it', sent === 1);
}
console.log(pass + ' passed, ' + fail + ' failed'); process.exitCode = fail ? 1 : 0;
