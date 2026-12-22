// test-4420-chat-read-back.js
//
//     node game/tests/test-4420-chat-read-back.js
//
// #4420: a chat line that scrolled out of the box could not be read again.
// Many panels answer in the chat, and the box shows about a dozen lines, so a
// long answer or a busy room pushed a line out of sight before it was read.
// No key moved the list, the page draws no pointer to drag it with, and
// thornswoodChat.add put the list back on the newest line with every line
// that came in. The note in the sheet said the old lines were not lost, but
// the list keeps only so many. It was 50 then and Settings picks it now
// (200 as it comes), so this runs with 50 picked.
//
// WHAT THIS RUNS. A headless Chrome of this machine's (tests/chrome-audio.js
// finds it; CHROME names another), and in it the REAL thornswood-bridge.js
// over a chat drawn the way the fork's front draws it
// (skymp5-front/src/constructorComponents/chat): a list 320 pixels high,
// .chat-list scrolling inside it, one .msg per entry of window.chatMessages,
// keyed by place, so a line dropping off the top changes the text of every
// node rather than taking the first node out; and the front's own
// scrollToLastMessage and needToScroll. Keys are pressed on the box, as the
// game's keys reach the page.
//
//   A. With the box shut the list follows the newest line.
//   B. With the box open, Page Up shows the lines before, a box at a time,
//      keeping two lines of the last view, says "Page Down for newer lines",
//      and reaches the first line held.
//   C. A line that comes in while the list is back does not move it, nor do
//      lines past the 50 held, until the line read is itself the oldest.
//   D. Page Down comes forward to the newest line, which takes the marker
//      off, and the list follows new lines again.
//   E. Shutting the box (Escape) puts a list that was back on the newest line.
//   F. With the box shut, Page Up does nothing.
//   G. The sheet has no rule that stops the list scrolling, the note says
//      what is kept, and the help and docs/systems/chat.md name the keys and
//      how many it holds.
//
// Without a Chrome, A to F print SKIP. Run against main's bridge with
// BRIDGE=<that file>: B to E fail.
//
// Read only.
'use strict';
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..', '..');
const BRIDGE = process.env.BRIDGE || path.join(ROOT, 'game', 'ui', 'thornswood-bridge.js');
const CR = String.fromCharCode(13);
const read = (p) => fs.readFileSync(p, 'utf8').split(CR).join('');
const C = require(path.join(ROOT, 'tests', 'chrome-audio.js'));

let pass = 0, fail = 0, skip = 0;
// One line per check: what the page under test said (an error's stack, say)
// cannot start a line of its own. A line break is taken out, not turned into
// a space: a replace of "\n" with nothing is what CodeQL counts as making a
// value safe to log (js/log-injection), and a stack's lines start with spaces.
const oneLine = (s) => String(s).replace(/\r/g, '').replace(/\n/g, '');
function yes(what, cond, why) {
  what = oneLine(what); why = why ? oneLine(why) : why;
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what + (why ? '  (' + why + ')' : '')); }
}
function skipped(what) { skip++; console.log('SKIP  ' + what); }
function done() {
  console.log('');
  console.log(pass + ' passed, ' + fail + ' failed' + (skip ? ', ' + skip + ' skipped' : ''));
  process.exitCode = fail ? 1 : 0;
}

const bridge = read(BRIDGE);

/* The expression Chrome runs: the chat, the bridge, and every step, with what
   each one left on screen. */
function expression() {
  return C.readText + ';\n(' + (async function (BRIDGE_AT) {
    var BRIDGE = readText(BRIDGE_AT);
    var f = await new Promise(function (ok) {
      var fr = document.createElement('iframe');
      fr.style.cssText = 'position:absolute;left:0;top:0;border:0;width:1920px;height:1080px';
      fr.srcdoc = '<!DOCTYPE html><html><head><meta charset="utf-8"><style>' +
        // The front's chat styles, the parts that place and scroll the list.
        '#chat{position:absolute;bottom:30px;left:30px;display:flex;font-family:sans-serif;font-size:16px}' +
        '#chat .chat-main{width:495px;position:relative}' +
        '#chat .chat-main>.list{width:100%;height:320px}' +
        '#chat .chat-main>.list .chat-list{height:100%;width:100%;overflow-y:scroll}' +
        '#chat .msg{margin-top:5px;margin-left:10px;max-width:100%;overflow-wrap:break-word;white-space:pre-wrap}' +
        '</style></head><body><div class="fullPage"><div id="chat"><div class="chat-main">' +
        '<div class="list react-resizable" id="handle"><div class="chat-list"></div></div>' +
        '<div class="input"><div class="chat-input"><span id="chatInput" contenteditable="true"></span></div></div>' +
        '</div></div></div></body></html>';
      fr.onload = function () { ok(fr); };
      document.body.appendChild(fr);
    });
    var win = f.contentWindow, doc = win.document;
    function tick() { return new Promise(function (ok) { win.requestAnimationFrame(function () { win.requestAnimationFrame(ok); }); }); }
    var list = doc.querySelector('.chat-list');

    // The front: widgets.set draws window.chatMessages, keyed by place, and
    // the list's scroll sets needToScroll; scrollToLastMessage as index.js has it.
    win.skyrimPlatform = {
      sendMessage: function () {},
      widgets: { set: function () {
        var msgs = win.chatMessages;
        while (list.children.length > msgs.length) list.removeChild(list.lastChild);
        while (list.children.length < msgs.length) {
          var d = doc.createElement('div'); d.className = 'msg'; list.appendChild(d);
        }
        for (var i = 0; i < msgs.length; i++) {
          var t = msgs[i].text.map(function (r) { return r.text; }).join('');
          if (list.children[i].textContent !== t) list.children[i].textContent = t;
        }
      } }
    };
    win.needToScroll = true;
    list.addEventListener('scroll', function () {
      win.needToScroll = (list.scrollTop === list.scrollHeight - list.offsetHeight);
    });
    win.scrollToLastMessage = function () {
      var l = doc.querySelector('#chat > .chat-main > .list > .chat-list');
      if (l != null && win.needToScroll) { l.scrollTop = l.offsetHeight * l.offsetHeight; }
    };
    win.THORNSWOOD = { chat: { lines: 50 } };
    win.eval(BRIDGE);
    var chat = win.thornswoodChat;
    chat.show();

    var n = 0;
    function say() {
      n++;
      // Every fifth line long enough to wrap, so lines are not all one height.
      var t = 'Line ' + n + (n % 5 === 0 ? ': ' + new Array(30).join('a long answer from a panel ') : '');
      chat.add(t);
      return t;
    }
    function key(k, code) {
      var box = doc.getElementById('chatInput');
      var e = new win.KeyboardEvent('keydown', { key: k, keyCode: code, bubbles: true, cancelable: true });
      box.dispatchEvent(e);
      return e.defaultPrevented;
    }
    // The first line whose bottom is inside the list, and whether the newest
    // line is drawn.
    function view() {
      var top = list.getBoundingClientRect().top, bottom = list.getBoundingClientRect().bottom;
      var first = null, kids = list.children;
      for (var i = 0; i < kids.length; i++) {
        var r = kids[i].getBoundingClientRect();
        if (r.bottom > top + 1) { first = kids[i].textContent.split(':')[0]; break; }
      }
      var last = kids.length ? kids[kids.length - 1].getBoundingClientRect() : null;
      return {
        first: first,
        newest: !!last && last.bottom <= bottom + 1,
        atEnd: list.scrollHeight - list.clientHeight - list.scrollTop <= 1,
        top: list.scrollTop, height: list.clientHeight,
        marked: doc.documentElement.classList.contains('thornswood-chat-back'),
        marker: win.getComputedStyle(doc.querySelector('#chat .chat-main > .list'), '::after').content,
        follow: win.needToScroll, lines: win.chatMessages.length, typing: !!win.thornswoodTyping
      };
    }
    var out = {};
    for (var i = 0; i < 30; i++) say();
    await tick();
    out.a = view();

    win.thornswoodChat.focusInput();
    out.prevented = key('PageUp', 33);
    await tick();
    out.b1 = view();
    for (i = 0; i < 20; i++) key('PageUp', 33);
    await tick();
    out.b2 = view();

    key('PageDown', 34); key('PageDown', 34);
    await tick();
    out.c0 = view();
    say();
    await tick();
    out.c1 = view();
    for (i = 0; i < 15; i++) say();   // 46 held
    await tick();
    out.c2 = view();
    for (i = 0; i < 4; i++) say();    // 50 held, the oldest not yet dropped
    await tick();
    out.c3 = view();
    for (i = 0; i < 6; i++) say();    // 6 dropped off the top
    await tick();
    out.c4 = view();

    for (i = 0; i < 30; i++) key('PageDown', 34);
    await tick();
    out.d1 = view();
    say();
    await tick();
    out.d2 = view();

    key('PageUp', 33); key('PageUp', 33);
    await tick();
    out.e0 = view();
    key('Escape', 27);
    await new Promise(function (ok) { win.setTimeout(ok, 20); });
    await tick();
    out.e1 = view();

    key('PageUp', 33);
    await tick();
    out.f1 = view();
    out.sheet = (doc.getElementById('thornswood-chat-trim') || {}).textContent || '';
    f.remove();
    return out;
  }).toString() + ')(' + JSON.stringify(C.fileUrl(BRIDGE)) + ')';
}

async function main() {
  const exe = C.find() || (fs.existsSync('/opt/pw-browsers/chromium/chrome-linux/chrome') ? '/opt/pw-browsers/chromium/chrome-linux/chrome' : null);
  if (!exe) {
    ['A', 'B', 'C', 'D', 'E', 'F'].forEach((s) => skipped(s + ': no Chrome on this machine (CHROME names one)'));
  } else {
    const o = await C.evaluate(exe, expression(), 120000);
    const s = (v) => JSON.stringify(v);
    yes('A with the box shut, 30 lines in, the list is on the newest line and says nothing about reading back',
      o.a.newest && o.a.atEnd && !o.a.marked && o.a.follow, s(o.a));

    yes('B Page Up with the box open is taken by the chat, not typed into the box', o.prevented === true);
    const lineish = 21; // a short line is 16px text and 5px margin, about 21 to 24 pixels
    const moved = o.a.top - o.b1.top;
    yes('B Page Up moves the list back a box less two lines (' + moved + ' of ' + o.b1.height + ' pixels)',
      moved > o.b1.height - 3 * lineish - 30 && moved < o.b1.height, s(o.b1));
    yes('B and the newest line is out of sight, with "Page Down for newer lines" on the list',
      !o.b1.newest && o.b1.marked && o.b1.marker === '"Page Down for newer lines"' && o.b1.follow === false, s(o.b1));
    yes('B more Page Up reaches the first line held, Line 1', o.b2.first === 'Line 1' && o.b2.top === 0, s(o.b2));

    yes('C two Page Downs from the top is still back', o.c0.marked && !o.c0.newest, s(o.c0));
    yes('C a line coming in while back does not move what is read (' + o.c0.first + ')',
      o.c1.first === o.c0.first && o.c1.marked && !o.c1.newest, s(o.c1));
    yes('C nor do 19 more, up to the 50 held', o.c3.first === o.c0.first && o.c3.lines === 50, s(o.c3));
    const n0 = Number(String(o.c0.first).replace('Line ', ''));
    yes('C past 50, six lines drop off the top and the view stays on ' + o.c0.first,
      n0 > 6 && o.c4.lines === 50 && o.c4.first === o.c0.first && o.c4.marked, s(o.c4));

    yes('D Page Down comes to the newest line and takes the marker off',
      o.d1.newest && o.d1.atEnd && !o.d1.marked && o.d1.follow === true && o.d1.typing, s(o.d1));
    yes('D and the list follows a new line again', o.d2.newest && o.d2.atEnd && !o.d2.marked, s(o.d2));

    yes('E Page Up twice leaves the list back', o.e0.marked && !o.e0.newest, s(o.e0));
    yes('E Escape shuts the box and puts the list on the newest line',
      !o.e1.typing && o.e1.newest && o.e1.atEnd && !o.e1.marked && o.e1.follow === true, s(o.e1));
    yes('F with the box shut, Page Up does not move the list', o.f1.newest && o.f1.atEnd && !o.f1.marked, s(o.f1));
  }

  // G: what the page, the help and the doc say.
  yes('G the sheet hides no overflow on the chat, and the old note that said no old line is lost is gone',
    !/overflow:hidden/.test(bridge.split('cursor:none')[0].split("css.textContent")[1] || '') &&
    !/The old lines are not lost/.test(bridge));
  yes('G the bridge holds 200 lines as it comes, by name', /var LINES_DEFAULT = 200;/.test(bridge) &&
    /allChatMessages\.length > linesKept\(\)/.test(bridge));
  yes('G the sheet\'s note says older lines are gone', /Lines past linesKept\(\)\s*\*\s*are gone\./.test(bridge));
  const help = read(path.join(ROOT, 'game', 'ui', 'thornswood-help.js'));
  yes('G the help\'s Talking topic names Page Up, Page Down and the lines kept',
    /Page Up reads back through the lines kept and Page Down/.test(help));
  const doc = read(path.join(ROOT, 'docs', 'systems', 'chat.md'));
  yes('G docs/systems/chat.md names the keys and says how many lines the chat holds',
    /Page Up reads back/.test(doc) && /Page Down comes forward/.test(doc) && /holds the last\s+200 lines, or as many as Settings says; older ones are gone/.test(doc));
  done();
}

main().catch((e) => { yes('the harness ran', false, e && e.stack || e); done(); });
