'use strict';
/*
  test-select-browser.js

  The character screen (game/ui/thornswood-select.js), run whole in a real
  browser the way the game runs it, against the messages the front and the
  server send it.

    S  the slots: the four facts, the tags and the button each kind has, and
       no words that explain the page.
    F  Forget asks for the name, says when it does not match, and a kept
       character's Play button plays on the next click.
    P  only a button picks a character (Patrick, 27 Dec 2026): a click or a
       double click just beside each one, or anywhere else on a card, does
       nothing, and a press that starts on Play and leaves it does nothing.
       The scripted game runs still pick theirs (tests/real-client).
    L  the line: the place, the estimate, the counts, the priority tag and
       the bar; Next at the front; the turn, the seat's seconds; the turn
       passed, with the place at the end.
    Q  Close the game asks, and says the place in line goes.
    T  no words under 12 pixels anywhere, and the box fits a small screen
       and a large one, and stands beside the character on a wide one.
    H  the thorn border (thornswood-thorns.js, #10377): round the box, over
       no click, on the screen, drawn, and never stretched; and the box as
       big on every screen as in D'ren's picture.
    R  the server's half: profession and class by name, and the priority
       rank on the place it sends.

      node game\tests\test-select-browser.js

  CHROME names a browser; without one it prints SKIP. Read only.
*/
const fs = require('fs');
const path = require('path');
const C = require('../../tests/chrome-audio');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8').split('\r').join('');
const browser = C.find();
const PICK = JSON.parse(read('../tests/real-client/blows.json')).steps.map((s) => s.js || '').find((js) => js.includes("querySelector('.btn2').click()")) || '';
if (!browser) { console.log('SKIP no Chrome'); console.log('0 passed, 0 failed, 1 skipped'); process.exitCode = 0; return; }

const expression = '(' + (async function (source, UI, PICK) {
  const results = [], yes = (what, ok, got) => results.push([what + (got === undefined ? '' : ' (' + JSON.stringify(got) + ')'), !!ok]);
  const CHARS = [
    { profileId: 1, slot: 1, name: 'Corvus Aldaine', where: 'Riften, The Rift', seconds: 111900, lastPlayed: '2026-12-21T18:00:00Z', trade: 'Alchemist \u00b7 Gatherer', race: 'Imperial' },
    { profileId: 2, slot: 2, name: 'Teeba-Ra', seconds: 0, lastPlayed: '', trade: '', banned: true },
    { profileId: 3, slot: 3, name: 'Ilse Marrow', gone: true },
    { profileId: 4, slot: 0, name: 'Sorine Vell', where: 'Dawnstar, The Pale', seconds: 24000, trade: 'Mage \u00b7 Fisher', pk: true }];
  // Only the queue frame gets a clock. Advance time independently of timer
  // delivery to cover a busy browser or a slow audio device (#11190).
  function queueClock(p) {
    const timers = new Map(), win = p.win;
    let now = 1000000, next = 0;
    win.Date.now = () => now;
    win.setInterval = (fn, ms) => { timers.set(++next, { fn, ms }); return next; };
    win.clearInterval = id => { timers.delete(id); };
    p.elapse = ms => { now += ms; };
    p.fire = ms => { for (const [id, t] of [...timers]) if (t.ms === ms && timers.has(id)) t.fn(); };
    p.clocks = () => [...timers.values()].filter(t => t.ms === 1000).length;
    win.thornswoodNet = { on: fn => { p.relay = fn; } };
    p.chimes = 0;
    p.delay = 0;
    win.AudioContext = function () {
      p.chimes++;
      p.elapse(p.delay);
      const silent = () => {};
      this.currentTime = 0;
      this.createOscillator = () => ({ frequency: { setValueAtTime: silent }, connect: silent, start: silent, stop: silent });
      this.createGain = () => ({ gain: { setValueAtTime: silent, exponentialRampToValueAtTime: silent }, connect: silent });
    };
    p.lines = text => p.sent.filter(m => m[0] === 'thornswood-front' && m[1] === 'select:line: ' + text).length;
    p.picks = () => p.sent.filter(m => m[0] === 'thornswood' && m[1] === 'select').map(m => m[2]);
  }
  async function page(list, w, h, queue) {
    const f = await new Promise((ok) => {
      const fr = document.createElement('iframe');
      fr.style.cssText = 'position:absolute;left:0;top:0;border:0;width:' + w + 'px;height:' + h + 'px';
      fr.srcdoc = '<!DOCTYPE html><html><head><base href="' + UI + '"></head><body style="margin:0"></body></html>';
      // Laid out first: until then its 100vw is 0, and so is every size drawn from it.
      fr.onload = () => { fr.getBoundingClientRect(); ok(fr); };
      document.body.appendChild(fr);
    });
    const win = f.contentWindow, p = { win: win, doc: win.document, sent: [], frame: f };
    win.skyrimPlatform = { sendMessage: (a, b, c) => p.sent.push([a, b, c]) };
    win.THORNSWOOD_SELECT = JSON.parse(JSON.stringify(list));
    if (queue) queueClock(p);
    source.forEach((one) => win.eval(one));
    p.api = win.thornswoodSelect;
    p.$ = (s) => p.doc.querySelector('#ts-select ' + s);
    p.all = (s) => [...p.doc.querySelectorAll('#ts-select ' + s)];
    p.up = (n) => !!n && win.getComputedStyle(n).display !== 'none' && n.getClientRects().length > 0;
    p.press = (n) => { ['mousedown', 'mouseup', 'click'].forEach((t) => n.dispatchEvent(new win.MouseEvent(t, { bubbles: true, cancelable: true, view: win }))); };
    p.type = (s) => { const n = p.$('.forgetname'); n.value = s; n.dispatchEvent(new win.Event('input', { bubbles: true })); };
    p.small = () => p.all('*').filter((e) => p.up(e) && [...e.childNodes].some((n) => n.nodeType === 3 && n.nodeValue.trim()) && parseFloat(win.getComputedStyle(e).fontSize) < 12).map((e) => e.className);
    p.said = (s) => p.sent.some((m) => m[0] === 'thornswood-front' && m[1] === 'select:' + s);
    p.fits = () => { const r = p.$('.panel').getBoundingClientRect(); return r.top >= 0 && r.left >= 0 && r.bottom <= h && r.right <= w; };
    return p;
  }
  const LIST = { slots: 3, tier: 'Talos Worshiper', intro: false, front: true, last: 1, spare: 9, characters: CHARS };
  const FULL = { full: true, now: 27, cap: 25, staffNow: 2, staffCap: 5 };
  let p = await page(LIST, 1280, 720, true);
  const card = (i) => p.all('.slot')[i];
  const facts = (i) => [...card(i).querySelectorAll('.stat .v')].map((v) => v.textContent);
  const button = (i) => card(i).querySelector('.btn2') ? card(i).querySelector('.btn2').textContent : '';
  const tags = (i) => [...card(i).querySelectorAll('.tag')].map((t) => t.textContent).join();
  yes('S1 a character shows where, how long, when and what', facts(0)[0] === 'Riften, The Rift' && facts(0)[1] === '31 h 5 min' &&
    /^2[12] Dec, \d+:00 [AP]M$/.test(facts(0)[2]) && facts(0)[3] === 'Alchemist \u00b7 Gatherer', facts(0));
  yes('S1 and its button is Play', button(0) === 'Play');
  yes('S2 a banned one is tagged and offers Why?', tags(1) === 'Banned by staff' && button(1) === 'Why?');
  yes('S3 one the server lost makes a new one, with no facts', /Not on the server/.test(tags(2)) && button(2) === 'Make New in This Slot' && !facts(2).length);
  yes('S4 a dead one is played in the Soul Cairn', tags(3) === 'Died for good,Soul Cairn' && button(3) === 'Play in the Soul Cairn');
  yes('S5 the slots a tier gives are tagged Patreon', /Patreon/.test(tags(2)) && !/Patreon/.test(tags(0)));
  yes('S6 nothing explains the page', !p.$('.hint') && !p.$('.sub'));
  p.press(card(1).querySelector('.btn2'));
  yes('S7 a banned one is not played, and says who to ask', p.$('.status').textContent === 'Banned by staff. Ask staff in the Discord.' && !p.sent.some((m) => /^select:want/.test(m[1])));

  p.api.capacity(FULL);
  yes('S8 a full world says so before anybody picks', p.up(p.$('.capacity')) && p.$('.capacity').textContent === 'World full25 of 25 onlineStaff seats 2 of 5', p.$('.capacity').textContent);
  p.api.capacity({ now: 18, cap: 25, staffNow: 0, staffCap: 5 });
  yes('S8 and one with room says nothing', !p.up(p.$('.capacity')));

  p.press(card(0).querySelector('.bin'));
  yes('F1 the bin asks for the name', p.up(p.$('.forgetbox')) && p.$('.forgetbox .q').textContent === 'Forget Corvus Aldaine?' && p.doc.activeElement === p.$('.forgetname'));
  p.type('Corvus');
  p.press(p.$('.forgetyes'));
  yes('F2 a wrong name forgets nobody and says so', p.$('.forgetbox .err').textContent === 'Name does not match' && p.up(p.$('.forgetbox')) && !p.sent.some((m) => /^select:forget /.test(m[1])));
  p.press(p.$('.keep'));
  yes('F3 Keep puts the box away', !p.up(p.$('.forgetbox')) && p.all('.slot').length === 4);
  const smallBox = p.small();
  p.press(card(0).querySelector('.btn2'));
  yes('F4 and the next click on Play plays it', p.said('want 1'));

  p.api.line(Object.assign({ id: 1 }, FULL));
  yes('L1 the line takes the place of the slots', p.$('.title').textContent === 'The world is full' && !p.up(p.$('.list')) && p.$('.status').textContent === 'Waiting as Corvus Aldaine');
  p.api.line({ id: 1, place: 3, of: 9, pri: 1, now: 27, cap: 25, staffNow: 2, staffCap: 5, eta: 242 });
  yes('L2 the place and the estimate', p.$('.place').textContent === 'You are 3rd of 9 in line' && p.$('.eta').textContent === 'About 4 min 02 s until your turn', p.$('.eta').textContent);
  p.elapse(1000);
  p.fire(1000);
  yes('L2 the estimate ticks on the queue clock', p.$('.eta').textContent === 'About 4 min 01 s until your turn', p.$('.eta').textContent);
  yes('L2 who is ahead and behind, and who is on', p.$('.why').textContent === '2 ahead \u00b7 6 behind' && p.$('.online').textContent === '25 of 25 online \u00b7 Staff seats 2 of 5');
  yes('L3 a priority place says so', p.$('.ltag').textContent === 'Priority line \u00b7 Talos Worshiper');
  yes('L3 the bar is how far along they are', p.$('.bar i').style.width === '78%', p.$('.bar i').style.width);
  yes('L4 no Join now until it is their turn', !p.up(p.$('.turn')) && p.up(p.$('.other')));
  const smallLine = p.small();
  p.press(p.$('.quit'));
  yes('Q1 closing the game asks, and says the place goes', p.up(p.$('.quitbox')) && p.$('.quitbox .err').textContent === 'Your place in line goes.' && !p.said('quit'));
  p.press(p.$('.stay'));
  yes('Q2 Back stays in line', !p.up(p.$('.quitbox')) && p.$('.place').textContent === 'You are 3rd of 9 in line' && !p.said('quit'));
  p.api.line({ id: 1, place: 1, of: 7, now: 27, cap: 25, eta: 60 });
  yes('L5 at the front it says Next, and no tag without the rank', p.$('.eta').textContent === 'Next' && !p.up(p.$('.ltag')));

  // The server's messages come over the chat's relay, hooked once a line is up.
  p.fire(500);
  const relay = p.relay;
  relay({ t: 'line', go: true, secs: 60 });
  yes('L6 their turn shows Join now', p.$('.place').textContent === 'It is your turn' && p.up(p.$('.turn')));
  yes('L6 Join now has the keyboard', p.doc.activeElement === p.$('.turn'), p.doc.activeElement.className);
  yes('L6 the seat starts at 60 seconds', p.$('.why').textContent === 'Seat held 60 s' && p.clocks() === 1, p.$('.why').textContent);
  yes('L6 the chime and the taskbar each fire once', p.chimes === 1 && p.lines('our turn') === 1);
  p.elapse(1000);
  p.fire(1000);
  yes('L6 one second later 59 remain', p.$('.why').textContent === 'Seat held 59 s', p.$('.why').textContent);
  p.elapse(58999);
  p.fire(1000);
  yes('L6 the last millisecond is still usable', p.$('.why').textContent === 'Seat held 1 s' && p.up(p.$('.turn')), p.$('.why').textContent);
  p.elapse(1);
  p.fire(1000);
  yes('L6 at expiry the button goes and the timer stops', !p.up(p.$('.turn')) && p.clocks() === 0 &&
    p.$('.place').textContent === 'Your turn passed' && p.$('.why').textContent === 'Back at the end' && p.lines('turn passed') === 1);
  relay({ t: 'line', go: true, secs: 0 });
  yes('L6 zero remaining cannot revive the turn', !p.up(p.$('.turn')) && p.clocks() === 0 &&
    p.lines('turn passed') === 1 && p.chimes === 1 && p.lines('our turn') === 1);
  relay({ t: 'line', place: 9, of: 9, now: 27, cap: 25 });
  yes('L7 the turn passed: back at the end, in one line', p.$('.place').textContent === 'Your turn passed' && p.$('.why').textContent === 'Back at the end \u00b7 9th of 9' && !p.up(p.$('.turn')));
  relay({ t: 'line', place: 8, of: 9, now: 27, cap: 25 });
  yes('L7 and then the line as before', p.$('.place').textContent === 'You are 8th of 9 in line');
  p.press(p.$('.other'));
  yes('L8 another character can be picked, the place kept', p.up(p.$('.list')) && p.$('.status').textContent === 'Place in line kept. Pick the character to wait with.');
  yes('T1 no words under 12 pixels', !p.small().length && !smallLine.length && !smallBox.length, [p.small(), smallLine, smallBox]);
  yes('T2 the box fits 1280 by 720', p.fits());
  p.frame.remove();
  async function waiting() {
    const q = await page(LIST, 1280, 720, true);
    q.api.line({ id: 1, place: 1, of: 2 });
    q.fire(500);
    return q;
  }
  {
    const q = await waiting();
    q.relay({ t: 'line', go: true, secs: 0 });
    yes('L9 a first message with zero remaining offers no seat and makes no sound', !q.up(q.$('.turn')) &&
      q.$('.place').textContent === 'Your turn passed' && !q.clocks() && !q.chimes && !q.lines('our turn'));
    q.relay({ t: 'line', go: true });
    yes('L9 missing time cannot renew an expired hold', !q.up(q.$('.turn')) && !q.clocks() && !q.chimes);
    q.frame.remove();
  }
  {
    const q = await waiting();
    q.relay({ t: 'line', go: true, secs: 1 });
    q.elapse(1001);
    q.relay({ t: 'line', go: true, secs: 12 });
    yes('L9 a new grant before the old timer ticks gets its own clock and focus',
      q.$('.why').textContent === 'Seat held 12 s' && q.up(q.$('.turn')) && q.doc.activeElement === q.$('.turn') &&
      q.lines('our turn') === 2 && q.chimes === 2 && q.clocks() === 1);
    q.relay({ t: 'line', go: true, secs: 0 });
    yes('L9 the server can end a live hold immediately', !q.up(q.$('.turn')) && !q.clocks() &&
      q.$('.place').textContent === 'Your turn passed' && q.lines('our turn') === 2);
    q.frame.remove();
  }
  {
    const q = await waiting();
    q.delay = 1100;
    q.relay({ t: 'line', go: true, secs: 1 });
    q.fire(1000);
    yes('L9 expiry during the chime leaves no timer or repeated notice', q.chimes === 1 && !q.clocks() &&
      !q.up(q.$('.turn')) && q.lines('turn passed') === 1);
    q.frame.remove();
  }
  {
    const q = await waiting();
    q.relay({ t: 'line', go: true });
    yes('L9 a legacy turn without a duration still gets a minute', q.$('.why').textContent === 'Seat held 60 s');
    q.elapse(60000);
    q.press(q.$('.turn'));
    yes('L9 a click at expiry before the tick cannot join', !q.picks().length && !q.lines('joined on our turn') &&
      !q.up(q.$('.turn')) && !q.clocks() && q.lines('turn passed') === 1);
    q.frame.remove();
  }
  {
    const q = await waiting();
    q.delay = 1250;
    q.relay({ t: 'line', go: true, secs: 60 });
    yes('L9 a slow chime uses part of the minute', q.$('.why').textContent === 'Seat held 59 s', q.$('.why').textContent);
    q.relay({ t: 'line', go: true, secs: 60 });
    yes('L9 repeating the grant cannot extend it', q.$('.why').textContent === 'Seat held 59 s');
    q.relay({ t: 'line', go: true, secs: 2 });
    yes('L9 the server can shorten the hold without a second alert', q.$('.why').textContent === 'Seat held 2 s' &&
      q.chimes === 1 && q.lines('our turn') === 1 && q.clocks() === 1);
    q.elapse(1999);
    q.fire(1000);
    q.api.keys(true);
    q.win.dispatchEvent(new q.win.KeyboardEvent('keydown', { key: 'Enter', cancelable: true }));
    yes('L9 Enter joins on the last millisecond of the updated hold', q.picks().join() === '1' &&
      q.lines('joined on our turn') === 1 && !q.clocks(), q.picks());
    q.frame.remove();
  }
  p = await page(LIST, 3840, 2160);
  yes('T2 and 3840 by 2160', p.fits());
  p.api.previewState(0, 'ready');
  p.doc.getElementById('ts-select').classList.add('preview-live');
  yes('T3 beside a character it stays on the screen', p.fits());
  // Clicks where the mouse is, as the browser gives them: to what is drawn at that point.
  const clicks = (q, x, y, twice) => {
    const n = q.doc.elementFromPoint(x, y);
    const send = (t, k) => n.dispatchEvent(new q.win.MouseEvent(t, { bubbles: true, cancelable: true, view: q.win, clientX: x, clientY: y, detail: k }));
    for (let k = 1; k <= (twice ? 2 : 1); k++) { send('mousedown', k); send('mouseup', k); send('click', k); }
    if (twice) send('dblclick', 2);
    return n;
  };
  const quiet = (q) => !q.sent.some((m) => /^select:(want|asked to forget)/.test(String(m[1])) || (m[0] === 'thornswood' && m[1] === 'select')) && !q.up(q.$('.forgetbox'));
  for (const [w, h] of [[1280, 720], [3440, 1440]]) {
    // A character, a banned one, a gone one, a dead one; then a list with an empty slot.
    for (const list of [LIST, Object.assign({}, LIST, { characters: [CHARS[0]] })]) {
      const q = await page(list, w, h), size = w + ' by ' + h + (list === LIST ? '' : ', empty slots');
      const targets = q.all('.slot .btn2, .slot .bin');
      const missed = [], heard = [];
      targets.forEach((b) => {
        const r = b.getBoundingClientRect(), cx = (r.left + r.right) / 2, cy = (r.top + r.bottom) / 2;
        [[r.left - 3, cy], [r.right + 3, cy], [cx, r.top - 3], [cx, r.bottom + 3]].forEach(([x, y]) => [false, true].forEach((twice) => {
          const n = clicks(q, x, y, twice);
          if (n && n.closest('.btn2,.bin')) missed.push(b.textContent + ' at ' + Math.round(x) + ',' + Math.round(y));
          else if (!quiet(q)) heard.push(b.textContent + ' at ' + Math.round(x) + ',' + Math.round(y));
        }));
      });
      yes('P1 ' + size + ': a click or two just beside each of ' + targets.length + ' buttons does nothing', targets.length >= 4 && !missed.length && !heard.length, missed.concat(heard));
      q.all('.slot').forEach((c) => { q.press(c); [...c.children].filter((k) => !k.matches('.btn2')).forEach((k) => q.press(k)); });
      yes('P2 ' + size + ': nor one anywhere else on a card', quiet(q), q.sent);
      q.frame.remove();
    }
  }
  {
    const q = await page(Object.assign({}, LIST, { characters: [CHARS[0]] }), 1280, 720);
    const at = (s) => q.all('.slot')[0].querySelector(s);
    const send = (n, t) => n.dispatchEvent(new q.win.MouseEvent(t, { bubbles: true, cancelable: true, view: q.win }));
    // The browser gives a press that leaves its button to what holds both ends of it.
    send(at('.btn2'), 'mousedown'); send(at('.name'), 'mouseup'); send(q.all('.slot')[0], 'click');
    yes('P3 a press that starts on Play and leaves it plays nobody', quiet(q));
    send(at('.bin'), 'mousedown'); send(at('.acts'), 'mouseup'); send(at('.acts'), 'click');
    yes('P4 one that starts on the bin and comes up beside it asks for the name, and plays nobody', q.up(q.$('.forgetbox')) && !q.sent.some((m) => /^select:want/.test(String(m[1]))));
    q.press(q.$('.keep'));
    const fresh = q.all('.slot.empty .btn2');
    yes('P5 each empty slot has a button that says so', fresh.length === 2 && fresh.every((b) => b.textContent === 'Make a New Character'), fresh.map((b) => b.textContent));
    q.press(fresh[0]);
    yes('P5 and it makes the new character', q.said('want 9'), q.sent);
    q.frame.remove();
    // The second click of a double click on Continue lands on the slots under it.
    for (const held of [0, 1, 2, 3]) {
      const s = await page(Object.assign({}, LIST, { characters: CHARS.slice(0, held), intro: true }), 1280, 720);
      s.press(s.$('.closed'));
      await new Promise((r) => setTimeout(r, 1500));
      const go = s.$('.go').getBoundingClientRect();
      clicks(s, (go.left + go.right) / 2, (go.top + go.bottom) / 2, true);
      yes('P6 a double click on Continue opens the slots and picks nobody, with ' + held + ' characters', s.up(s.$('.list')) && quiet(s), s.sent);
      s.frame.remove();
    }
  }
  // The step the scripted game runs pick their character with, on this page.
  for (const [what, characters, want] of [
    ['by its name', [CHARS[0], Object.assign({}, CHARS[0], { profileId: 5, slot: 2, name: 'Adventurer' })], 'want 5'],
    ['in an empty slot when it is gone', [CHARS[0]], 'want 9'],
    ['by a default name when no slot is empty', [CHARS[0], CHARS[2], Object.assign({}, CHARS[0], { profileId: 6, slot: 2, name: 'Adventurer42' })], 'want 6']]) {
    const q = await page(Object.assign({}, LIST, { characters: characters }), 1280, 720);
    const answer = q.win.eval(PICK);
    yes('P7 a scripted game run still picks its character ' + what, answer === '' && q.said(want), [answer, q.sent]);
    q.frame.remove();
  }
  const D3 = Object.assign({}, LIST, { characters: [Object.assign({}, CHARS[0], { gone: true, name: '' }), Object.assign({}, CHARS[0], { profileId: 2, slot: 2 }), Object.assign({}, CHARS[0], { profileId: 3, slot: 3, where: 'Skyrim Unbound Room01, Falkreath Hold' })] });
  const thorns = (q) => q.$('.panel > .ts-thorns');
  const drawn = async (q) => { for (let i = 0; i < 100 && !thorns(q).drawn; i++) await new Promise((r) => setTimeout(r, 50)); return !!thorns(q).drawn; };
  const inside = (q, w, h) => { const r = thorns(q).getBoundingClientRect(); return r.top >= 0 && r.left >= 0 && r.bottom <= h && r.right <= w; };
  p.frame.remove();
  for (const [w, h] of [[1280, 720], [1920, 1080], [3440, 1440], [5120, 1440]]) {
    p = await page(LIST, w, h);
    const size = w + ' by ' + h;
    yes('H1 ' + size + ': the thorns are drawn round the box, on the screen', await drawn(p) && inside(p, w, h));
    const c = thorns(p), r = c.getBoundingClientRect();
    yes('H1 ' + size + ': with a pixel for each of the screen\'s', Math.abs(c.width - r.width) <= 1 && Math.abs(c.height - r.height) <= 1, [c.width, Math.round(r.width)]);
    // D'ren's picture: with three slots the box is nine tenths of the screen's height, at every size of screen.
    const three = await page(D3, w, h), box = three.$('.panel').getBoundingClientRect();
    yes('H5 ' + size + ': the box fills the height it has in the picture', box.height / h > 0.87 && box.height / h < 0.93 && inside(three, w, h), Math.round(box.height / h * 100));
    yes('H5 ' + size + ': and stands in the middle', Math.abs(box.left + box.width / 2 - w / 2) <= 1 && Math.abs(box.top + box.height / 2 - h / 2) <= 1);
    three.frame.remove();
    p.api.previewState(0, 'ready');
    p.doc.getElementById('ts-select').classList.add('preview-live');
    await Promise.resolve(); // the scaler hears of the class before the page is painted
    // The box and its border whole, on the right half, with the character on the left.
    yes('H2 ' + size + ': beside a character both are whole, in the right half', p.fits() && inside(p, w, h) && p.$('.panel').getBoundingClientRect().left >= w * 0.45,
      Math.round(p.$('.panel').getBoundingClientRect().left));
    if (w !== 5120) p.frame.remove();
  }
  yes('H3 a click goes through them to the slot', p.win.getComputedStyle(thorns(p)).pointerEvents === 'none');
  p.win.thornswoodThorns.put(p.$('.panel'));
  yes('H3 and a box gets them once', p.all('.ts-thorns').length === 1);
  // An arm of any length: as long as asked, each stretch starting where the last one ended, so no seam and nothing stretched.
  const bad = [];
  for (const [whole, turn] of [[768, [160, 638]], [331, [160, 320]]]) {
    for (let need = 140; need < 4000; need += 7) {
      const run = p.win.thornswoodThorns.run(need, whole, turn);
      const long = run.reduce((n, s) => n + Math.abs(s[1] - s[0]), 130);
      const joined = run[0][0] === 130 && run.every((s, i) => !i || s[0] === run[i - 1][1]);
      const kept = run.every((s, i) => (i === 0 || (s[0] >= turn[0] && s[0] <= turn[1])) && s[1] <= whole);
      const ends = need <= whole || run[run.length - 1][1] === whole;
      if (Math.abs(long - need) > 0.001 || !joined || !kept || !ends) bad.push([need, whole]);
    }
  }
  yes('H4 an arm is as long as its side, in one piece, at any length', !bad.length, bad.slice(0, 3));
  return results;
}).toString() + ')(' + JSON.stringify(['scale', 'theme', 'thorns', 'select'].map((n) => read('ui/thornswood-' + n + '.js'))) + ',' + JSON.stringify(C.fileUrl(path.join(__dirname, '..', 'ui')) + '/') + ',' + JSON.stringify(PICK) + ')';

C.evaluate(browser, expression, 45000).then((rows) => {
  const roster = read('gamemode/character-roster.ts'), a = roster.indexOf('  function calling(ch, state) {'), b = roster.indexOf('\n  }\n', a) + 4;
  const world = { __thornswoodProgression: { TABLE: { professions: { smith: { name: 'Smith' } }, classes: { miner: { name: 'Miner' } } } } };
  const calling = new Function('globalThis', roster.slice(a, b) + 'return calling;')(world);
  rows.push(['R1 the server names the profession and the class', calling({ prof: 'smith', cls: 'miner' }) === 'Smith \u00b7 Miner']);
  rows.push(['R1 one left for later says so, and nobody made yet says nothing', calling({ prof: 'smith' }) === 'Smith \u00b7 Later' && calling(null, null) === '']);
  rows.push(['R2 a place in line carries its rank', /how\.line\(we\.p, \{ place: t \+ 1, of: state\.line\.length, pri: we\.pri \|\| 0,/.test(read('gamemode/seats.ts'))]);
  rows.push(['R3 their turn flashes the taskbar button where the engine can',
    /what === 'select:line: our turn' && sp\.win32 && typeof sp\.win32\.flashWindow === 'function'\) \{ sp\.win32\.flashWindow\(\); \}/.test(read('plugins/thornswood-front.js'))]);
  rows.forEach((r) => console.log((r[1] ? 'PASS ' : 'FAIL ') + r[0]));
  const bad = rows.filter((r) => !r[1]).length;
  console.log((rows.length - bad) + ' passed, ' + bad + ' failed');
  process.exitCode = bad ? 1 : 0;
}).catch((e) => { console.log('FAIL the harness itself: ' + e); process.exitCode = 1; });
