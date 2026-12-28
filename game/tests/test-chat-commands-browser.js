'use strict';
/*
  test-chat-commands-browser.js

  The chat box's commands (#10369), in a real browser: the page's own
  thornswood-bridge.js over the front's markup, with a stand-in for skymp's
  chat input that keeps its text from the input event and has its own arrow
  keys, as the front's does.

    A  the up arrow goes back through the commands sent before, down comes
       forward to the line that was being typed, and what was said is not
       among them.
    B  commands are suggested while one is typed, only the person's own; Tab
       fills one in and Tab again is the next; a press fills one in.
    C  after the command, how it is used.
    D  neither gets in the way of a plain line, the list of ways to speak or
       a shut box.

      node game/tests/test-chat-commands-browser.js

  CHROME names a browser; without one it prints SKIP. Read only.
*/
const path = require('path');
const C = require('../../tests/chrome-audio');
const browser = C.find();
if (!browser) { console.log('SKIP no Chrome'); process.exitCode = 0; return; }

const expression = C.readText + ';(' + (async function (bridge) {
  const results = [], yes = (what, ok, got) => results.push([what + (got === undefined ? '' : ' (' + JSON.stringify(got) + ')'), !!ok]);
  const f = await new Promise((ok) => {
    const fr = document.createElement('iframe');
    fr.style.cssText = 'position:absolute;left:0;top:0;border:0;width:1280px;height:720px';
    fr.srcdoc = '<!DOCTYPE html><html><head><style>#chat{position:absolute;bottom:30px;left:30px}#chat .chat-main{position:relative;width:495px}</style></head><body><div id="chat"><div class="chat-main"><div class="list" style="height:320px">' +
      '<div class="chat-list" style="height:100%;overflow-y:scroll;font-size:16px"></div></div><div class="input"><div class="chat-input">' +
      '<span id="chatInput" contenteditable="true" placeholder="Say something" style="display:block"></span></div></div></div></div></body></html>';
    fr.onload = () => { fr.getBoundingClientRect(); ok(fr); };
    document.body.appendChild(fr);
  });
  const win = f.contentWindow, doc = win.document, $ = (id) => doc.getElementById(id), box = $('chatInput');
  const sent = [];
  let widget = null, kept = '', own = 0;
  win.skyrimPlatform = { sendMessage() {}, widgets: { set(list) { widget = list[0]; } } };
  win.thornswoodNet = { typed: (text) => sent.push(text) };
  win.eval(readText(bridge));
  box.addEventListener('input', () => { kept = box.innerText; });
  box.addEventListener('keydown', (e) => { if (/^Arrow|^Tab/.test(e.key)) own++; });
  win.thornswoodCommands = [
    { word: '/help', syntax: '/help [command]', text: 'Your commands, or how to use one.' },
    { word: '/helpme', syntax: '/helpme <what>', text: 'Ask staff for help.' },
    { word: '/stuck', syntax: '/stuck', text: 'Get out of a wedged spot.' },
    { word: '/give', syntax: '/give <item> [count]', text: 'Give yourself an item.' },
    { word: '/give', syntax: '/give <person> <item> [count]', text: 'Give them an item.' }];
  const type = (t) => { box.focus(); const r = doc.createRange(); r.selectNodeContents(box); const s = win.getSelection(); s.removeAllRanges(); s.addRange(r); doc.execCommand(t ? 'insertText' : 'delete', false, t); };
  const press = (key, more) => box.dispatchEvent(new win.KeyboardEvent('keydown', Object.assign({ key, bubbles: true, cancelable: true }, more)));
  const line = () => box.innerText.replace(/\u00a0/g, ' ').replace(/\n$/, '');
  // The front hands the line it keeps to the widget, then empties the box.
  const send = (t) => { type(t); widget.send(kept); type(''); };
  const list = () => $('tw-chat-suggest').hidden ? null : [...$('tw-chat-suggest').children].map((b) => b.firstChild.textContent);
  const lit = () => { const b = $('tw-chat-suggest').querySelector('[aria-selected=true]'); return b ? b.firstChild.textContent : ''; };
  win.thornswoodChat.show();
  win.thornswoodChat.focusInput();

  /* A */
  press('ArrowUp');
  yes('A1 with nothing sent, up leaves the box as it is', line() === '', line());
  ['/stuck', 'Well met.', '/give iron ore 5', '/give iron ore 5', '/roll 20'].forEach(send);
  yes('A2 every line still goes out', sent.join('|') === '/stuck|Well met.|/give iron ore 5|/give iron ore 5|/roll 20', sent);
  type('/hel');
  const back = [1, 2, 3, 4].map(() => { press('ArrowUp'); return line(); });
  yes('A3 up goes back through them, one sent twice there once, nothing said among them, and stops at the first',
    back.join('|') === '/roll 20|/give iron ore 5|/stuck|/stuck', back);
  yes('A4 and the front has the line the box shows', kept.trim() === '/stuck', kept);
  const on = [1, 2, 3, 4].map(() => { press('ArrowDown'); return line(); });
  yes('A5 down comes back to the line being typed', on.join('|') === '/give iron ore 5|/roll 20|/hel|/hel', on);
  press('ArrowUp'); type('/roll 6x3'); press('ArrowUp');
  yes('A6 a line changed since starts from the newest again', line() === '/roll 20', line());
  press('ArrowDown');
  yes('A7 and is what down comes back to', line() === '/roll 6x3', line());
  press('ArrowUp'); win.thornswoodChat.blurInput(); type(''); win.thornswoodChat.focusInput(); press('ArrowUp');
  yes('A8 so does a box opened again', line() === '/roll 20', line());
  yes('A9 the front\'s own arrow keys never see one', own === 0, own);
  press('ArrowUp', { ctrlKey: true });
  yes('A10 with Ctrl held it is the front\'s', own === 1, own);
  own = 0;

  /* B */
  type('/');
  yes('B1 a slash lists every command once', String(list()) === '/help,/helpme,/stuck,/give', list());
  type('/HE');
  yes('B2 and typing narrows it, in capitals too', String(list()) === '/help,/helpme', list());
  press('Tab');
  yes('B3 Tab fills in the first, with a space for what follows', line() === '/help ' && lit() === '/help' && list().length === 2, [line(), lit(), list()]);
  press('Tab');
  yes('B4 Tab again is the next', line() === '/helpme ' && lit() === '/helpme', line());
  press('Tab');
  yes('B5 and round to the first', line() === '/help ', line());
  press('Tab', { shiftKey: true });
  yes('B6 Shift and Tab goes back', line() === '/helpme ', line());
  yes('B7 the front has it too', kept.trim() === '/helpme', kept);
  type('/st'); press('Tab');
  yes('B8 one that takes nothing gets no space', line() === '/stuck', line());
  type('/'); $('tw-chat-suggest').children[1].click();
  yes('B9 a press fills one in and says how it is used', line() === '/helpme ' && String(list()) === '/helpme <what>', [line(), list()]);
  type('/kick');
  yes('B10 a command that is not theirs is not suggested', list() === null, list());

  /* C */
  type('/give ');
  yes('C1 after the command, each way it is used', String(list()) === '/give <item> [count],/give <person> <item> [count]', list());
  type('/give iron');
  yes('C2 and while the rest is typed', list() && list().length === 2, list());
  $('tw-chat-suggest').children[0].click();
  yes('C3 a press there leaves the words alone', line() === '/give iron', line());

  /* D */
  type('Well met.');
  yes('D1 a plain line has no list', list() === null, list());
  press('Tab');
  yes('D2 and keeps its Tab', own === 1 && line() === 'Well met.', [own, line()]);
  type('/he'); $('tw-chat-channel').click();
  yes('D3 the ways to speak take its place', !$('tw-chat-ways').hidden && list() === null);
  $('tw-chat-channel').click();
  yes('D4 and give it back', $('tw-chat-ways').hidden && String(list()) === '/help,/helpme', list());
  const at = $('tw-chat-suggest').getBoundingClientRect(), into = box.getBoundingClientRect();
  yes('D5 it sits above the line, inside the page', at.bottom <= into.top + 1 && at.top >= 0 && at.width > 200, [at.top, at.bottom, into.top]);
  const small = [...doc.querySelectorAll('#tw-chat-suggest *')].filter((e) => parseFloat(win.getComputedStyle(e).fontSize) < 12);
  yes('D6 no words under 12 pixels', small.length === 0, small.length);
  win.thornswoodChat.blurInput();
  yes('D7 a shut box has none', list() === null, list());
  delete win.thornswoodCommands;
  win.thornswoodChat.focusInput(); type('/he');
  yes('D8 before the server has said what they are, none', list() === null, list());
  return results;
}).toString() + ')(' + JSON.stringify(C.fileUrl(path.join(__dirname, '../ui/thornswood-bridge.js'))) + ')';

C.evaluate(browser, expression, 45000).then((rows) => {
  rows.forEach((r) => console.log((r[1] ? 'PASS ' : 'FAIL ') + r[0]));
  const bad = rows.filter((r) => !r[1]).length;
  console.log((rows.length - bad) + ' passed, ' + bad + ' failed');
  process.exitCode = bad ? 1 : 0;
}).catch((e) => { console.log('FAIL the harness itself: ' + e); process.exitCode = 1; });
