'use strict';
/*
  test-4368-hub-skip-link.js

      node site\tests\test-4368-hub-skip-link.js

  #4368. The hub had no skip link: every tab in its nav comes before main,
  and under 900px the nav stays on screen as a sticky bar, so a keyboard
  went through every tab on every page. And its sign in error, "Not that
  one." or "Could not reach the server.", has to be said aloud, not only
  written into the box.

  This reads site/public/index.html and hub.css as they ship, and runs the
  real site/public/hub.js against a small stand-in page:

    A. the first thing on the page is a link to #main, before the bar and the
       tabs, and main is #main and can take focus without joining the Tab
       order;
    B. hub.css keeps the link off screen until it has focus, then shows it
       above the sticky nav;
    C. the sign in error box is a live region (role="status" or "alert",
       or aria-live), so what signIn() writes into it is read out;
    D. following the link in the hub puts focus on the open page's heading,
       or on main when a page has none, and leaves the address alone: no
       #main, which the browser would hand the hub as a popstate and the hub
       would draw again as a page change.

  Read only. Nothing leaves the machine.
*/
const fs = require('fs');
const path = require('path');
const hubPage = require('../../tests/fixtures/hub-page');

const ROOT = path.join(__dirname, '..', '..');
function read(f) { return fs.readFileSync(path.join(ROOT, 'site', 'public', f), 'utf8').split('\r\n').join('\n'); }
// The page and the stylesheet with their comments left out, cut at each
// opener and its closer rather than by a pattern.
function uncomment(text, open, close) {
  return text.split(open).map((part, i) => {
    if (i === 0) return part;
    const end = part.indexOf(close);
    return end < 0 ? '' : part.slice(end + close.length);
  }).join('');
}
const HTML = uncomment(read('index.html'), '<!--', '-->');
const CSS = uncomment(read('hub.css'), '/*', '*/');
const HUB_JS = read('hub.js');

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}

/* ------------------------------------------------------------------- A -- */
const shell = /<body>([\s\S]*?)<\/main>/.exec(HTML);
const inShell = shell ? shell[1] : '';
const firstTag = /<(a|button|input|select|textarea|nav|div|main)\b[^>]*>/.exec(inShell);
yes('A1 the first thing on the page is a link to #main' + (firstTag ? ' (' + firstTag[0] + ')' : ''),
    !!firstTag && firstTag[1] === 'a' && /\bhref="#main"/.test(firstTag[0]) && /\bclass="skip"/.test(firstTag[0]));
yes('A2 it comes before the nav and its tabs', inShell.indexOf('href="#main"') >= 0 &&
    inShell.indexOf('href="#main"') < inShell.indexOf('<nav'));
const mainTag = /<main\b[^>]*>/.exec(HTML);
yes('A3 main is #main' + (mainTag ? ' (' + mainTag[0] + ')' : ''), !!mainTag && /\bid="main"/.test(mainTag[0]));
yes('A4 and it can take focus without joining the Tab order', !!mainTag && /\btabindex="-1"/.test(mainTag[0]));
yes('A5 there is one link to #main in the page', (HTML.match(/href="#main"/g) || []).length === 1);

/* ------------------------------------------------------------------- B -- */
function rule(sel) {
  const re = new RegExp('(^|[}\\s])' + sel.replace(/[.*+?^${}()|[\]\\:]/g, '\\$&') + '\\s*\\{([^}]*)\\}', 'm');
  const m = re.exec(CSS);
  return m ? m[2] : '';
}
const off = rule('.skip');
const on = (/(^|[}\s])\.skip:focus[^{]*\{([^}]*)\}/m.exec(CSS) || [])[2] || '';
yes('B1 the link is off screen until it has focus', /clip-path:\s*inset\(50%\)/.test(off) && /width:\s*1px/.test(off) &&
    /height:\s*1px/.test(off) && /overflow:\s*hidden/.test(off) && /position:\s*absolute/.test(off));
yes('B2 and shown when it does', /clip-path:\s*none/.test(on) && /width:\s*auto/.test(on) && /height:\s*auto/.test(on) &&
    /overflow:\s*visible/.test(on));
const navZ = /header\{position:\s*sticky[^}]*z-index:\s*(\d+)/.exec(CSS);
const skipZ = /z-index:\s*(\d+)/.exec(off);
yes('B3 above the sticky bar (' + (skipZ ? skipZ[1] : '?') + ' over ' + (navZ ? navZ[1] : '?') + ')',
    !!navZ && !!skipZ && +skipZ[1] > +navZ[1]);

/* ------------------------------------------------------------------- C -- */
const err = /<[a-z]+\b[^>]*\bid="err"[^>]*>/.exec(HTML);
yes('C1 the sign in error box is a live region' + (err ? ' (' + err[0] + ')' : ''),
    !!err && (/\brole="(status|alert)"/.test(err[0]) || /\baria-live="(polite|assertive)"/.test(err[0])));
yes('C2 and it is in the page from the start, so a later line in it is read out', !!err && !/\bhidden\b/.test(err[0]));
yes('C3 signIn() writes its failures into that box',
    /el\('err'\)\.textContent = r\.status === 401 \? 'Not that one\.'/.test(HUB_JS) &&
    /el\('err'\)\.textContent = 'Could not reach the server\.'/.test(HUB_JS));

/* ------------------------------------------------------------------- D -- */
(async () => {
  const p = await hubPage({ path: '/inbox' }).ready();
  const h1 = p.one('h1');
  const main = p.id('page').querySelector('h1');
  p.pushed.length = 0;
  const e = p.press('a.skip');
  yes('D1 following the link puts focus on the open page\'s heading', p.focused() === main && main !== p.id('gatehead') && !!h1);
  yes('D2 and the browser is not left to put #main in the address', e.defaultPrevented);
  yes('D3 nor does the hub change the address or the page', p.pushed.length === 0 && p.win.S.at === 'inbox');
  p.id('page').innerHTML = '<p>no heading</p>';
  p.press('a.skip');
  yes('D4 on a page with no heading, focus goes to main', p.focused() === p.id('main'));

  console.log('');
  console.log(pass + ' passed, ' + fail + ' failed');
  process.exitCode = fail ? 1 : 0;
})().catch((e) => { console.log('FAIL  the harness itself threw: ' + String(e && e.stack || e).replace(/\n/g, '\n      ')); process.exitCode = 1; });
