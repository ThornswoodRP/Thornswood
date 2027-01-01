'use strict';
/*
  test-party-strip-browser.js

  The party strip, the request card and who is talking as the approved
  drawings have them, in a real browser over the page's own files.

    A  the strip: indoors in one place is green and "same room"; out of doors
       the same worldspace is an arrow and a distance in gold; another place
       is "Elsewhere" with neither; Hidden in Settings takes it away at once.
    B  a request: its seconds and its bar run down, the last ten change
       colour, and one that ends unanswered says so for three seconds. One
       taken back or answered says nothing.
    C  Online and Party mark whoever is talking, and nobody who is muted.
    D  Mute all strangers sends the state its button names.
    E  nothing under 12 pixels.
    F  the strip and the microphone are beneath an open panel, not over it.

      node game\tests\test-party-strip-browser.js

  CHROME names a browser; without one it prints SKIP. Read only.
*/
const path = require('path');
const C = require('../../tests/chrome-audio');
const browser = C.find();
if (!browser) { console.log('SKIP no Chrome'); console.log('0 passed, 0 failed, 1 skipped'); process.exitCode = 0; return; }
const page = (n) => C.fileUrl(path.join(__dirname, '../ui/thornswood-' + n + '.js'));
const files = ['theme', 'party'].map(page);
const voice = page('voice');

const expression = C.readText + ';(' + (async function (files, voice) {
  const results = [], yes = (what, ok, got) => results.push([what + (got === undefined ? '' : ' (' + JSON.stringify(got) + ')'), !!ok]);
  const f = await new Promise((ok) => {
    const fr = document.createElement('iframe');
    fr.style.cssText = 'position:absolute;left:0;top:0;border:0;width:1280px;height:720px';
    fr.srcdoc = '<!DOCTYPE html><html><body></body></html>';
    // Laid out first: until then its 100vw is 0, and so is every size drawn from it.
    fr.onload = () => { fr.getBoundingClientRect(); ok(fr); };
    document.body.appendChild(fr);
  });
  const win = f.contentWindow, doc = win.document, $ = (id) => doc.getElementById(id);
  const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
  const lines = [], muted = {};
  let now = 5000000;
  win.Date.now = () => now;
  win.skyrimPlatform = { sendMessage() {} };
  win.THORNSWOOD = {};
  win.thornswoodNet = { say: (l) => { lines.push(l); return true; } };
  const who = {
    1000: { pos: [0, 0, 0], angleZ: 0, cell: 'a' },
    1001: { pos: [0, 700, 0], cell: 'a', talk: true },
    1002: { pos: [70000, 0, 0], cell: 'b', talk: true },
    1003: { pos: [140000, 0, 0], cell: 'a' }
  };
  win.thornswoodVoice = { who: () => who, isMuted: (p) => !!muted[p] };
  files.forEach((u) => win.eval(readText(u)));
  const P = win.thornswoodParty;
  const base = { me: 1000, at: now, party: [{ p: 1000, name: 'Sigrun', me: true, on: true, leader: true }, { p: 1001, name: 'Brynja', on: true }],
    friends: [], together: 1, bonus: 10, online: [{ p: 1000, name: 'Sigrun', me: true }, { p: 1001, name: 'Brynja' }, { p: 1002, name: 'Stranger' }], offers: [] };
  const feed = (more) => P.setData(Object.assign({}, base, { at: now }, more));
  const colour = (e) => win.getComputedStyle(e).color;
  const small = () => [...doc.body.querySelectorAll('*')].filter((e) => e.getClientRects().length && [...e.childNodes].some((n) => n.nodeType === 3 && n.nodeValue.trim()) && parseFloat(win.getComputedStyle(e).fontSize) < 12).map((e) => e.outerHTML.slice(0, 80));
  feed();

  /* A */
  const mates = [{ n: 'Brynja', id: 1001 }, { n: 'Kesh', id: 1002 }, { n: 'Torvar', id: 1003 }];
  const strip = () => [...$('ts-party-strip').children].map((e) => e.textContent.trim().replace(/\s+/g, ' ') + '|' + colour(e));
  const GREEN = 'rgb(159, 207, 146)', GOLD = 'rgb(233, 209, 155)';
  P.setWhere(mates, true);
  yes('A1 indoors: same room in green, elsewhere in gold', strip()[0] === '↑ Brynja 10 m, same room|' + GREEN && strip()[1] === 'Kesh Elsewhere|' + GOLD, strip());
  P.setWhere(mates, false);
  yes('A2 out of doors nobody is in the same room, and far is in km', strip()[0] === '↑ Brynja 10 m|' + GOLD && strip()[2] === '→ Torvar 2 km|' + GOLD, strip());
  yes('A3 it is under the compass, where the drawing has it', Math.abs($('ts-party-strip').getBoundingClientRect().top - 76 / 1.5) < 1, $('ts-party-strip').getBoundingClientRect().top);
  win.THORNSWOOD.partyStrip = false; P.settings();
  yes('A4 Hidden takes it away', win.getComputedStyle($('ts-party-strip')).display === 'none');
  win.THORNSWOOD.partyStrip = true; P.settings();
  yes('A5 and Shown brings it back', win.getComputedStyle($('ts-party-strip')).display !== 'none');
  yes('E1 no words under 12 pixels on the strip', small().length === 0, small());

  /* B */
  const ID = 'a'.repeat(32), offer = (left) => ({ id: ID, kind: 'party', from: 1002, name: 'Stranger', expiresAt: now + left, durationMs: 45000 });
  P.setRequestKeys('Page up', 'Page down');
  const ask = $('ts-ask'), card = () => ask.querySelector('.card'), left = () => ask.querySelector('[data-clock]').textContent, bar = () => ask.querySelector('[data-bar]').style.width;
  const o = offer(45000);
  feed({ offers: [o] });
  yes('B1 the card has the seconds, a full bar and both keys', left() === '45 s' && bar() === '100%' && /Accept.*Page up.*Refuse.*Page down/.test(card().textContent), [left(), bar(), card().textContent]);
  yes('E2 no words under 12 pixels on the card', small().length === 0, small());
  const warning = () => { const e = ask.appendChild(doc.createElement('i')); e.style.color = 'var(--bad)'; const c = colour(e); e.remove(); return c; };
  now += 22500; await wait(300);
  yes('B2 half way', left() === '23 s' && bar() === '50%' && !card().classList.contains('last'), [left(), bar()]);
  now += 14000; await wait(300);
  yes('B3 the last ten seconds change colour', left() === '9 s' && colour(ask.querySelector('[data-clock]')) === warning(), [left(), colour(ask.querySelector('[data-clock]'))]);
  now += 8500; feed({ offers: [] });
  yes('B4 unanswered to the end, it says so', ask.textContent === 'Request ran out', ask.textContent);
  await wait(3100);
  yes('B5 for three seconds', ask.textContent === '', ask.textContent);
  feed({ offers: [offer(45000)] }); now += 5000; feed({ offers: [] });
  yes('B6 one taken back early says nothing', ask.textContent === '', ask.textContent);

  /* C, D */
  const host = doc.createElement('div'); doc.body.appendChild(host);
  P.attachEsc(host, 'online');
  const talking = () => [...host.querySelectorAll('[data-speaking]')].filter((e) => !e.hidden && e.getClientRects().length).map((e) => e.getAttribute('data-speaking')).join();
  yes('C1 Online marks the two who are talking', talking() === '1001,1002', talking());
  muted[1002] = true; feed();
  yes('C2 and nobody who is muted', talking() === '1001', talking());
  const button = () => [...host.querySelectorAll('[data-do="strangers"]')][0];
  button().click();
  yes('D1 Mute all strangers turns it on', button().textContent === 'Mute All Strangers' && lines.pop() === '/mute strangers on');
  feed({ strangersOff: true }); button().click();
  yes('D2 Strangers muted turns it off', button().textContent === 'Strangers Muted' && lines.pop() === '/mute strangers off', button().textContent);
  yes('E3 no words under 12 pixels on Online', small().length === 0, small());
  P.detachEsc(); P.attachEsc(host, 'party');
  yes('C3 Party marks the member who is talking', talking() === '1001', talking());
  yes('C4 the party heading says how many and what being together is worth', /^Your party \(2\) · \+10% experience$/.test(host.querySelector('[data-esc-part="party"] h3').textContent), host.querySelector('[data-esc-part="party"] h3').textContent);

  /* F */
  P.setWhere(mates, false);
  delete win.thornswoodVoice;   // section C's stand-in
  win.eval(readText(voice));
  win.thornswoodVoice.setLauncherStatus(true, 0, false, 'local', false);
  const layer = (id) => Number(win.getComputedStyle($(id)).zIndex);
  yes('F1 the microphone is drawn', /LOCAL/.test($('thornswood-mic').textContent), $('thornswood-mic').textContent);
  ['ts-party-strip', 'thornswood-mic'].forEach((id) =>
    yes('F2 #' + id + ' is beneath an open panel', layer(id) > 0 && layer(id) < layer('ts-party'), [layer(id), layer('ts-party')]));
  return results;
}).toString() + ')(' + JSON.stringify(files) + ',' + JSON.stringify(voice) + ')';

C.evaluate(browser, expression, 45000).then((rows) => {
  rows.forEach((r) => console.log((r[1] ? 'PASS ' : 'FAIL ') + r[0]));
  const bad = rows.filter((r) => !r[1]).length;
  console.log((rows.length - bad) + ' passed, ' + bad + ' failed');
  process.exitCode = bad ? 1 : 0;
}).catch((e) => { console.log('FAIL the harness itself: ' + e); process.exitCode = 1; });
