'use strict';
/*
  test-down-screen-browser.js

  The down screen, out of game/plugins/thornswood-front.js as it is written,
  drawn in a real browser at 1280 by 720.

    A  nothing while up; DOWN, the time left, its bar and the key while down.
    B  it counts on from the server's reading, and stands still, with whose
       hand is on it, while staff hold it.
    C  the treat key asks once, gives up on the second press inside four
       seconds, and starts again after them. Up, it is not taken.
    D  a panel or a menu puts it away; the chat box does not.
    E  every word is 12 pixels or more, and it takes no clicks.

      node game\tests\test-down-screen-browser.js

  CHROME names a browser; without one it prints SKIP. Read only.
*/
const fs = require('fs');
const path = require('path');
const C = require('../../tests/chrome-audio');
const browser = C.find();
if (!browser) { console.log('SKIP no Chrome'); console.log('0 passed, 0 failed, 1 skipped'); process.exitCode = 0; return; }
const front = fs.readFileSync(path.join(__dirname, '../plugins/thornswood-front.js'), 'utf8').split('\r').join('');
const a = front.indexOf('  const GIVE_UP_MS = '), b = front.indexOf("  sp.on('update', guard('down screen'");
const c = front.indexOf('  function giveUpPress(e) {'), d = front.indexOf('\n  }\n', c) + 4;
if (a < 0 || b < a || c < b) { console.log('FAIL the down screen is in the front plugin'); process.exitCode = 1; return; }
const block = front.slice(a, b) + front.slice(c, d);

const expression = '(' + (async function (block) {
  const results = [], yes = (what, ok, got) => results.push([what + (got === undefined ? '' : ' (' + JSON.stringify(got) + ')'), !!ok]);
  const f = await new Promise((ok) => {
    const fr = document.createElement('iframe');
    fr.style.cssText = 'position:absolute;left:0;top:0;border:0;width:1280px;height:720px';
    fr.srcdoc = '<!DOCTYPE html><html><body></body></html>';
    // Laid out first: until then its 100vw is 0, and so is every size drawn from it.
    fr.onload = () => { fr.getBoundingClientRect(); ok(fr); };
    document.body.appendChild(fr);
  });
  const win = f.contentWindow, doc = win.document;
  const w = { now: 1e12, over: '', claim: false, menu: false, sent: [], calls: 0 };
  const sp = { storage: {} };
  const made = new Function('sp', 'T', 'Date', 'lookKey', 'lookMatches', 'lookCoveredBy', 'anyClaim', 'busyMenuOpenNow', 'tellServer',
    block + '\nreturn { draw: drawDown, press: giveUpPress };')(
    sp, { js: (s) => { w.calls++; win.eval(s); return true; } }, { now: () => w.now }, () => 'X', (id, e) => id === 'Treat' && e.code === 45,
    () => w.over, () => w.claim, () => w.menu, (l) => w.sent.push(l));
  const el = () => doc.getElementById('ts-down'), up = () => !!el() && el().style.display !== 'none';
  const said = (n) => el().querySelector('[data-d=' + n + ']').textContent, bar = () => el().querySelector('[data-d=w]').style.width;
  made.draw();
  yes('A1 up, there is nothing', !el() && made.press({ code: 45 }) === false);
  sp.storage.thornswoodDown = true;
  sp.storage.thornswoodDownClock = { left: 60000, of: 60000, heldBy: '', since: w.now };
  made.draw();
  yes('A2 down, the word, the minute, a full bar and the key', up() && /DOWN/.test(el().textContent) && said('t') === '1:00' && bar() === '100%' && said('k') === 'X' && said('g') === 'Give up', el().textContent);
  const calls = w.calls; made.draw();
  yes('A3 drawn again only when it reads differently', w.calls === calls);
  w.now += 15000; made.draw();
  yes('B1 fifteen seconds on', said('t') === '0:45' && bar() === '75%', [said('t'), bar()]);
  sp.storage.thornswoodDownClock = { left: 40000, of: 60000, heldBy: 'Sigrun', since: w.now };
  w.now += 30000; made.draw();
  yes('B2 held, it stands still and says who', said('t') === '0:40' && said('h') === 'Held by Sigrun', [said('t'), said('h')]);
  yes('C1 the first press asks', made.press({ code: 45 }) === true && said('g') === 'Press again to give up' && !w.sent.length, said('g'));
  w.now += 4100; made.draw();
  yes('C2 four seconds later it is as it was', said('g') === 'Give up');
  made.press({ code: 45 }); w.now += 1000; made.press({ code: 45 });
  yes('C3 a second press inside them gives up', w.sent.join() === '/treat me giveup', w.sent);
  yes('C4 no other key does', made.press({ code: 35 }) === false);
  const small = [...el().querySelectorAll('*')].filter((e) => [...e.childNodes].some((n) => n.nodeType === 3 && n.nodeValue) && parseFloat(win.getComputedStyle(e).fontSize) < 12);
  yes('E1 no words under 12 pixels', small.length === 0, small.length);
  yes('E2 and it takes no clicks', win.getComputedStyle(el()).pointerEvents === 'none');
  w.over = 'the treat panel'; made.draw();
  yes('D1 a panel puts it away', !up());
  w.over = 'the chat panel'; made.draw();
  yes('D2 the chat box does not', up());
  w.over = ''; w.claim = true;
  yes('D3 and the key is not taken from somebody typing', made.press({ code: 45 }) === false);
  sp.storage.thornswoodDown = false; sp.storage.thornswoodDownClock = null; made.draw();
  yes('A4 back on their feet, it is gone', !up());
  return results;
}).toString() + ')(' + JSON.stringify(block) + ')';

C.evaluate(browser, expression, 45000).then((rows) => {
  rows.forEach((r) => console.log((r[1] ? 'PASS ' : 'FAIL ') + r[0]));
  const bad = rows.filter((r) => !r[1]).length;
  console.log((rows.length - bad) + ' passed, ' + bad + ' failed');
  process.exitCode = bad ? 1 : 0;
}).catch((e) => { console.log('FAIL the harness itself: ' + e); process.exitCode = 1; });
