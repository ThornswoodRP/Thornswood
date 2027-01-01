'use strict';
/*
  test-chat-ways-browser.js

  The chat box as the approved drawing has it, in a real browser: the page's
  own thornswood-bridge.js and thornswood-chat.js over the front's markup.

    A  the label left of the line says how it will be said, and follows what
       is typed; a press on it lists the ways, and one of them puts its start
       on the words already there, whatever start they had.
    B  a tab for each faction and business the character is in, and Staff only
       for staff; each shows its own lines, All shows everything.
    C  a line typed while the chat is down is shown waiting and goes when it
       is back.
    D  a staff silence counts down on the label.
    E  every word is 12 pixels or more, and with the box shut the label, the
       tabs and the line to type on are not there.
    F  the corner loot list: newest at the top, its count in gold.
    G  the Chat page in Settings: each choice it draws a row for does what it
       says, on the lines already in the box and on the next ones.

      node game\tests\test-chat-ways-browser.js

  CHROME names a browser; without one it prints SKIP. Read only.
*/
const path = require('path');
const C = require('../../tests/chrome-audio');
const browser = C.find();
if (!browser) { console.log('SKIP no Chrome'); console.log('0 passed, 0 failed, 1 skipped'); process.exitCode = 0; return; }
const files = ['bridge', 'chat'].map((n) => C.fileUrl(path.join(__dirname, '../ui/thornswood-' + n + '.js')));

const expression = C.readText + ';(' + (async function (files) {
  const results = [], yes = (what, ok, got) => results.push([what + (got === undefined ? '' : ' (' + JSON.stringify(got) + ')'), !!ok]);
  const f = await new Promise((ok) => {
    const fr = document.createElement('iframe');
    fr.style.cssText = 'position:absolute;left:0;top:0;border:0;width:1280px;height:720px';
    fr.srcdoc = '<!DOCTYPE html><html><head><style>#chat{position:absolute;bottom:30px;left:30px}#chat .chat-main{position:relative;width:495px}</style></head><body><div id="chat"><div class="chat-main"><div class="list" style="height:320px">' +
      '<div class="chat-list" style="height:100%;overflow-y:scroll;font-size:16px"></div></div><div class="input"><div class="chat-input">' +
      '<span id="chatInput" contenteditable="true" placeholder="Say something" style="display:block"></span></div></div></div></div></body></html>';
    // Laid out first: until then its 100vw is 0, and so is every size drawn from it.
    fr.onload = () => { fr.getBoundingClientRect(); ok(fr); };
    document.body.appendChild(fr);
  });
  const win = f.contentWindow, doc = win.document, $ = (id) => doc.getElementById(id);
  const list = doc.querySelector('.chat-list'), box = $('chatInput'), sockets = [];
  win.skyrimPlatform = { sendMessage() {}, widgets: { set() {
    list.textContent = '';
    win.chatMessages.forEach((m) => {
      const d = doc.createElement('div'); d.className = 'msg'; d.style.opacity = m.opacity;
      m.text.forEach((r) => { const s = doc.createElement('span'); s.textContent = r.text; s.style.color = r.color; s.className = r.type.join(' '); d.appendChild(s); });
      list.appendChild(d);
    });
  } } };
  win.WebSocket = function () { this.readyState = 0; this.sent = []; sockets.push(this); };
  win.WebSocket.prototype.send = function (raw) { this.sent.push(JSON.parse(raw)); };
  win.WebSocket.prototype.close = function () { this.readyState = 3; if (this.onclose) this.onclose({}); };
  win.THORNSWOOD = { host: 'h', port: 7778, profileId: 7, name: 'Sigrun', token: 't', base: 'https://h.test/voice' };
  const view = { party: null };
  const rows = [
    { name: 'Companions', kind: 'faction', read: true },
    { name: 'Coal-Hand Smithy', kind: 'business', read: true },
    { name: 'Not theirs', kind: 'business', read: true, staff: true },
    { name: 'Not read', kind: 'faction', read: false }];
  win.thornswoodSocialView = view;
  win.thornswoodMenuKit = { state: { groups: { rows } } };
  files.forEach((u) => win.eval(readText(u)));
  const ws = () => sockets[sockets.length - 1];
  const hear = (msg) => ws().onmessage({ data: JSON.stringify(msg) });
  const up = () => { ws().readyState = 1; ws().onopen(); hear({ t: 'welcome', peer: 3 }); };
  const server = (text, channel) => hear({ t: 'chat', from: 0, profileId: 0, name: 'Thornswood', text, channel });
  const shown = () => [...list.children].map((d) => d.textContent);
  const label = () => [$('tw-chat-channel').textContent, $('tw-chat-channel').getAttribute('data-way')].join('|');
  const type = (t) => { box.focus(); const r = doc.createRange(); r.selectNodeContents(box); const s = win.getSelection(); s.removeAllRanges(); s.addRange(r); doc.execCommand(t ? 'insertText' : 'delete', false, t); };
  up();
  win.thornswoodChat.show();
  win.thornswoodChat.focusInput();

  /* A */
  const WANT = [['hello', 'Say · 57 m|say'], ['/w psst', 'Whisper · 14 m|w'], ['/y oi', 'Shout · 171 m|s'], ['/me nods', 'Me · 57 m|me'],
    ['/do Rain.', 'Do · 57 m|do'], ['/ooc brb', 'OOC · 57 m|ooc'], ['/roll 20', 'Roll · 57 m|roll'], ['/p hi', 'Party|p'],
    ['/f hi', 'Companions|faction'], ['/b hi', 'Coal-Hand Smithy|business'], ['/stuck', 'Command|cmd'], ['/wave', 'Command|cmd'], ['', 'Say · 57 m|say']];
  WANT.forEach(([t, want]) => { type(t); yes('A1 ' + JSON.stringify(t) + ' is labelled ' + want, label() === want, label()); });
  type('/ooc meet me there');
  $('tw-chat-channel').click();
  const ways = () => [...$('tw-chat-ways').children].map((b) => b.firstChild.textContent);
  yes('A2 the list is the ways this character has, no party while in none', !$('tw-chat-ways').hidden &&
    ways().join() === 'Say,Whisper,Shout,Me,Do,OOC,Roll,Companions,Coal-Hand Smithy', ways());
  [...$('tw-chat-ways').children].find((b) => b.firstChild.textContent === 'Shout').click();
  yes('A3 choosing Shout keeps the words and swaps their start', box.innerText === '/s meet me there' && label() === 'Shout · 171 m|s' && $('tw-chat-ways').hidden, box.innerText);
  const pick = (name) => { $('tw-chat-channel').click(); [...$('tw-chat-ways').children].find((b) => b.firstChild.textContent === name).click(); return box.innerText; };
  yes('A4 and Say takes the start off', pick('Say') === 'meet me there', box.innerText);
  view.party = { members: [] };
  rows.push({ name: 'The Bee', kind: 'business', read: true });
  yes('A5 with two businesses each is started by its name', pick('The Bee').trim() === '/b The Bee meet me there' && label() === 'The Bee|business', box.innerText);
  yes('A6 and moving to the other takes the first name off', pick('Coal-Hand Smithy') === '/b Coal-Hand Smithy meet me there', box.innerText);
  yes('A7 the party is offered while in one', pick('Party') === '/p meet me there', box.innerText);
  rows.pop();

  /* B */
  server('Thornswood says so.');
  server('[Companions] Brynja: Jorrvaskr at dusk.', 'faction');
  server('[Coal-Hand Smithy] Hrothmar: Ten ingots.', 'business');
  server('Brynja: After.', 'party');
  server('Brynja rolls 20: 14', 'roll');
  const tabs = () => [...$('tw-chat-tabs').children].map((b) => b.textContent);
  yes('B1 the tabs are All and the two groups', tabs().join() === 'All,Companions,Coal-Hand Smithy', tabs());
  const tab = (name) => { [...$('tw-chat-tabs').children].find((b) => b.textContent === name).click(); return shown(); };
  yes('B2 the faction tab shows its line alone', tab('Companions').join() === '[Companions] Brynja: Jorrvaskr at dusk.', shown());
  yes('B3 the business tab shows its own', tab('Coal-Hand Smithy').join() === '[Coal-Hand Smithy] Hrothmar: Ten ingots.', shown());
  yes('B4 All shows all five, the party line marked', tab('All').length === 5 && shown()[3] === '[Party] Brynja: After.', shown());
  view.staffOnline = [];
  server('[Help] Kesh: stuck (Whiterun)', 'staff');
  await new Promise((ok) => setTimeout(ok, 20));
  yes('B5 staff have a Staff tab', tabs().pop() === 'Staff' && tab('Staff').join() === '[Help] Kesh: stuck (Whiterun)', tabs());
  delete view.staffOnline;
  server('Another.');
  await new Promise((ok) => setTimeout(ok, 20));
  yes('B6 who stops being staff loses it, and is back on All', tabs().pop() === 'Coal-Hand Smithy' && shown().length === 7, tabs());

  /* C */
  ws().close();
  yes('C1 a lost chat says so once', shown().pop() === 'Thornswood Chat lost its connection. Lines wait until it is back.', shown().pop());
  win.thornswoodNet.typed('/me waits');
  win.thornswoodNet.say('/trade ok');
  const waiting = [...list.children].pop();
  yes('C2 the typed line is there, dim and marked, under the rest', waiting.textContent === '* Sigrun waitswaiting' && waiting.style.opacity === '0.55', waiting.textContent);
  win.thornswoodNet.setToken('t2');
  up();
  yes('C3 it goes when the chat is back, and that is said', ws().sent.some((m) => m.text === '/me waits') && shown().pop() === 'Thornswood Chat is back.' && !shown().some((t) => /waiting$/.test(t)), shown().slice(-3));

  /* D */
  hear({ t: 'hush', profileId: 9, on: true, remainingMs: 60000 });
  type('');
  yes('D1 somebody else\'s silence is not theirs', label() === 'Say · 57 m|say', label());
  hear({ t: 'hush', profileId: 7, on: true, remainingMs: 1440000 });
  type('hello');
  yes('D2 their own is counted down on the label', /^Silenced: (24:00|23:59) left\|hush$/.test(label()), label());
  hear({ t: 'hush', profileId: 7, on: false });
  type('hello');
  yes('D3 and goes when it is lifted', label() === 'Say · 57 m|say', label());

  /* E */
  $('tw-chat-channel').click();
  const small = [...doc.querySelectorAll('#chat *')].filter((e) => e.textContent && parseFloat(win.getComputedStyle(e).fontSize) < 12);
  yes('E1 no words under 12 pixels', small.length === 0, small.map((e) => e.id || e.className));
  const at = (e) => e.getBoundingClientRect();
  yes('E2 the words start after the label', parseFloat(win.getComputedStyle(box).paddingLeft) >= at($('tw-chat-channel')).width, win.getComputedStyle(box).paddingLeft);
  yes('E3 the box is where the drawing has it', Math.abs(at($('chat')).left - 17) < 1 && Math.abs(720 - at($('chat')).bottom - 120) < 1 && Math.abs(at(list).width - 440) < 1 && Math.abs(at(list).height - 200) < 1,
    [at($('chat')).left, 720 - at($('chat')).bottom, at(list).width, at(list).height]);
  win.thornswoodChat.blurInput();
  yes('E4 shut, there is no label, tab or line to type on', $('tw-chat-channel').hidden && $('tw-chat-tabs').hidden && $('tw-chat-ways').hidden &&
    win.getComputedStyle(doc.querySelector('.input')).visibility === 'hidden');
  yes('E5 and it opens again', win.thornswoodChat.focusInput() === true && doc.activeElement === box);

  /* F */
  server('Wolf Pelt × 2', 'loot'); server('Iron Ore × 1', 'loot'); server('Wolf Pelt × 3', 'loot');
  const loot = $('ts-corner-loot');
  yes('the pickup list is beneath an open panel (2147483000)', Number(win.getComputedStyle(loot).zIndex) < 2147483000, win.getComputedStyle(loot).zIndex);
  yes('F1 newest first, one row a thing', [...loot.children].map((d) => d.textContent).join() === 'Wolf Pelt × 5,Iron Ore × 1', [...loot.children].map((d) => d.textContent));
  yes('F2 on the left, clear of the top', Math.abs(at(loot).left - 28) < 1 && Math.abs(at(loot).top - 70) < 1, [at(loot).left, at(loot).top]);
  yes('F3 the older fainter', Number(loot.children[1].style.opacity) < Number(loot.children[0].style.opacity));

  /* G */
  const person = (name, text, kind) => hear({ t: 'chat', from: 4, profileId: 40, name, text, kind: kind || 'say' });
  { const c = win.thornswoodChat, lines = () => [...list.children].map((d) => d.textContent);
  const choose = (what) => { win.THORNSWOOD.chat = what; c.settings(); };
  const faded = () => doc.documentElement.classList.contains('thornswood-chat-faded');
  yes('G1 a row for every choice, and the colours as they come', c.takes.join() === 'show,fade,times,lines,ooc,groups,staff,colours' &&
    Object.keys(c.colours).join() === 'local,party,faction,business,ooc,staff' && Object.values(c.colours).every((v) => /^#[0-9a-f]{6}$/.test(v)), [c.takes, c.colours]);
  c.blurInput(); c.clear();
  person('Aela', 'morning'); person('Aela', 'brb', 'ooc');
  server('[Companions] Aela: at the hall', 'faction'); server('[Coal-Hand Smithy] Aela: ore is in', 'business'); server('[Help] Aela: stuck', 'staff');
  yes('G2 as it comes the box holds them all, with no times', lines().length === 5 && !lines().some((l) => /^\d/.test(l)), lines());
  choose({ times: true });
  yes('G3 times go in front, on the 12 hour clock', lines().length === 5 && lines().every((l) => /^(1[0-2]|[1-9]):[0-5]\d [AP]M /.test(l)), lines());
  choose({ ooc: false });
  yes('G4 out of character lines off', lines().length === 4 && !lines().some((l) => /brb/.test(l)), lines());
  choose({ groups: false, staff: false });
  yes('G5 group and staff lines out of the box', lines().join('|') === 'Aela: morning|(( Aela: brb ))', lines());
  c.focusInput();
  const theirs = [...doc.querySelectorAll('[data-chat-tab]')].find((b) => /Companions/.test(b.textContent));
  if (theirs) theirs.click();
  yes('G6 and still on their own tab', !!theirs && lines().join('|') === '[Companions] Aela: at the hall', lines());
  doc.querySelector('[data-chat-tab="all"]').click(); c.blurInput();
  choose({ colours: { local: '#112233', ooc: '', faction: '#445566' } });
  const colour = (n, i) => list.children[n].children[i].style.color;
  yes('G7 a picked colour is on that kind of line and no other', colour(0, 1) === 'rgb(17, 34, 51)' && colour(2, 0) === 'rgb(68, 85, 102)' &&
    colour(1, 0) === 'rgb(169, 184, 198)' && colour(0, 0) !== 'rgb(17, 34, 51)', [colour(0, 0), colour(0, 1), colour(1, 0), colour(2, 0)]);
  choose({ lines: 3 });
  yes('G8 only as many lines as picked are kept', lines().length === 3 && /Help/.test(lines()[2]), lines());
  person('Aela', 'one more');
  yes('G9 and the oldest goes for the next', lines().length === 3 && /one more/.test(lines()[2]), lines());
  choose({ show: false });
  yes('G10 off, the chat is not there', faded());
  person('Aela', 'and another');
  yes('G11 and a new line does not bring it up', faded());
  c.focusInput();
  yes('G12 but the box to type in does', !faded());
  c.blurInput();
  yes('G13 and it goes again when it is shut', faded());
  choose({});
  yes('G14 on again, it is back', !faded());
  for (let i = 0; i < 210; i++) person('Aela', 'n' + i);
  yes('G15 as it comes, 200 lines are kept', lines().length === 200, lines().length);
  }
  return results;
}).toString() + ')(' + JSON.stringify(files) + ')';

C.evaluate(browser, expression, 45000).then((rows) => {
  rows.forEach((r) => console.log((r[1] ? 'PASS ' : 'FAIL ') + r[0]));
  const bad = rows.filter((r) => !r[1]).length;
  console.log((rows.length - bad) + ' passed, ' + bad + ' failed');
  process.exitCode = bad ? 1 : 0;
}).catch((e) => { console.log('FAIL the harness itself: ' + e); process.exitCode = 1; });
