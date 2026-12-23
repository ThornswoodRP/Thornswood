'use strict';
/*
  test-4884-held-chat.js

      node .\game\tests\test-4884-held-chat.js

  A chat line held while the chat is not connected goes out when it is back
  only while it still means what it meant, and never as another character
  (#4884).

  WHY THIS EXISTS. thornswood-chat.js holds up to 20 lines typed or pressed
  while its socket is down and sends them on the next welcome. Nothing said
  when a line was held, so one held through an hour's outage went out as if
  just said, and a collect, take or trade answer from a panel ran an hour
  late. And Change character (rejoinAs) closes the socket and opens it again
  with the new character's token without touching what waits, and the
  service takes who sent a line from the socket, so lines typed as one
  character were said by the other.

  A. Age: lines held up to 30 seconds go on the welcome, in order, with their
     press marks; older ones do not, and the person is told how many, never
     their words. A quiet line the front sent by itself is not counted to
     them. The chat box's since (a line the bridge held while this file was
     loading) counts from when it was typed.
  B. Switch: rejoinAs another character empties what waits and says how many
     lines were left; nothing the old character said reaches the new
     character's socket, and what is said after the switch (the line's
     /joinpass and /line) does. rejoinAs the same character keeps them.

  The real thornswood-chat.js in a sandbox with a fake socket and a fake
  clock. CHAT=<file> runs another copy, which is how it was shown to fail
  on main. Read only.
*/
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const CHAT_FILE = process.env.CHAT || path.join(__dirname, '..', 'ui', 'thornswood-chat.js');
const SOURCE = fs.readFileSync(CHAT_FILE, 'utf8');

let pass = 0, fail = 0;
function yes(what, ok) { console.log((ok ? 'PASS ' : 'FAIL ') + what); ok ? pass++ : fail++; }

function page() {
  const notes = [], sockets = [];
  let timers = [];
  let clock = 1700000000000;
  function Socket(url, protocols) {
    this.readyState = 0; this.sent = []; this.token = protocols && protocols[1]; sockets.push(this);
  }
  Socket.prototype.send = function (raw) { this.sent.push(JSON.parse(raw)); };
  Socket.prototype.close = function () {
    if (this.readyState === 3) return;
    this.readyState = 3;
    if (this.onclose) this.onclose({ code: 1000 });
  };
  const win = {
    THORNSWOOD: { host: 'voice.test', port: 7778, profileId: 7, name: 'Traveller', token: 'tok-7', base: 'https://voice.test/voice' },
    thornswoodChat: { add: function (parts) { notes.push(parts.map(function (p) { return p.text; }).join('')); } },
    skyrimPlatform: { sendMessage: function () { } }
  };
  win.window = win;
  vm.runInNewContext(SOURCE, {
    window: win, WebSocket: Socket, console: { log: function () { } }, JSON: JSON, Math: Math,
    Date: { now: function () { return clock; } },
    setTimeout: function (fn) { timers.push(fn); return timers.length; }, clearTimeout: function () { },
    setInterval: function () { return 0; }, clearInterval: function () { }
  });
  return {
    net: win.thornswoodNet, notes: notes, sockets: sockets,
    pass: function (ms) { clock += ms; },
    now: function () { return clock; },
    last: function () { return sockets[sockets.length - 1]; },
    // Back up: the retry timer fires (a socket that went down asks for a new
    // token, which the front hands over), and the newest socket is welcomed.
    up: function () {
      let s = sockets[sockets.length - 1];
      if (s.readyState === 3) {
        const due = timers; timers = [];
        due.forEach(function (fn) { fn(); });
        if (sockets[sockets.length - 1].readyState === 3) win.thornswoodNet.setToken('tok-again-' + sockets.length);
        s = sockets[sockets.length - 1];
      }
      s.readyState = 1; s.onopen(); s.onmessage({ data: JSON.stringify({ t: 'welcome', peer: 3 }) });
    },
    down: function () { sockets[sockets.length - 1].close(); },
    chat: function (s) { return (s || sockets[sockets.length - 1]).sent.filter(function (f) { return f.t === 'chat'; }); },
    told: function (re) { return notes.filter(function (n) { return re.test(n); }); }
  };
}
const texts = (frames) => frames.map((f) => f.text + (f.press ? ' [press]' : '')).join(' | ');

/* ----------------------------------------------------------- A: age --- */
{
  const p = page();
  p.up(); p.down();
  p.net.typed('an hour ago, as the scene was');
  p.net.say('/collect 3');
  p.net.say('/line', { quiet: true });
  p.pass(31000);
  p.net.typed('just now');
  p.net.say('/trade accept');
  p.pass(5000);
  yes('A0 all five wait while the chat is down', p.net.state().queued === 5);
  p.up();
  const out = p.chat();
  yes('A1 only the two said within 30 seconds go, in order, with their marks: ' + texts(out),
      texts(out) === 'just now | /trade accept [press]');
  const said = p.told(/not sent/);
  yes('A2 the person is told the two they were told were waiting were not sent: ' + JSON.stringify(said),
      said.length === 1 && said[0] === 'Thornswood 2 waiting lines were not sent: older than 30 seconds.');
  yes('A3 the notice says none of their words',
      p.notes.every((n) => !/hour ago|collect|scene/.test(n)));
  yes('A4 nothing waits after the welcome', p.net.state().queued === 0);
}
{
  const p = page();
  p.up(); p.down();
  p.net.say('/line', { quiet: true });
  p.pass(60000);
  p.up();
  yes('A5 a stale quiet line goes neither out nor into the chat', p.chat().length === 0 && p.told(/not sent/).length === 0);
}
{
  const p = page();
  p.up(); p.down();
  p.net.typed('right on thirty');
  p.pass(30000);
  p.up();
  yes('A6 a line held exactly 30 seconds still goes', texts(p.chat()) === 'right on thirty' && p.told(/not sent/).length === 0);
}
{
  const p = page();
  p.up(); p.down();
  p.net.typed('held by the chat box while this file loaded', { since: p.now() - 40000 });
  p.net.typed('since in the future counts from now', { since: p.now() + 99999 });
  p.pass(1000);
  p.up();
  yes('A7 the chat box\'s since counts from when it was typed, and a future one from now: ' + texts(p.chat()),
      texts(p.chat()) === 'since in the future counts from now' && p.told(/1 waiting line was not sent/).length === 1);
}
{
  const p = page();
  p.up();
  const before = p.notes.length;
  yes('A8 online, a line goes at once and is told nothing', p.net.typed('hello') === true &&
      texts(p.chat()) === 'hello' && p.notes.length === before);
}

/* -------------------------------------------------------- B: switch --- */
{
  const p = page();
  p.up();
  const first = p.last();
  p.down();
  p.net.typed('typed as seven');
  p.net.say('/collect 3');
  p.net.say('/line hand 8', { quiet: true });
  yes('B0 three wait as character 7', p.net.state().queued === 3);
  yes('B1 rejoinAs another character answers true', p.net.rejoinAs(8, 'tok-8') === true);
  yes('B2 nothing the old character said is still waiting', p.net.state().queued === 0);
  const said = p.told(/character you left/);
  yes('B3 the person is told the two they were told about were not sent: ' + JSON.stringify(said),
      said.length === 1 && said[0] === 'Thornswood 2 waiting lines were from the character you left, so not sent.');
  p.net.say('/joinpass jp1.a.b', { quiet: true });
  p.net.say('/line', { quiet: true });
  const second = p.last();
  yes('B4 the new connection is character 8\'s', second !== first && second.token === 'tok-8');
  p.up();
  yes('B5 the new character\'s socket carries only what was said after the switch: ' + texts(p.chat(second)),
      texts(p.chat(second)) === '/joinpass jp1.a.b [press] | /line [press]');
  yes('B6 no line typed as 7 reached any socket after it closed',
      p.sockets.every((s) => s.sent.every((f) => !/seven|collect|line hand/.test(f.text || ''))));
}
{
  const p = page();
  p.up();
  // Down and coming back, still opening, when the pick is made.
  p.down();
  p.net.typed('typed as seven while it reconnects');
  p.net.setToken('tok-7b');
  const opening = p.last();
  yes('B7 a reconnect as 7 is opening', opening.readyState === 0 && opening.token === 'tok-7b');
  p.net.rejoinAs(8, 'tok-8');
  yes('B8 rejoinAs closes it and leaves nothing waiting', opening.readyState === 3 && p.net.state().queued === 0 &&
      p.told(/1 waiting line was from the character you left/).length === 1);
  p.up();
  yes('B9 the line typed as 7 never reaches 8\'s socket', p.last().token === 'tok-8' && p.chat().length === 0);
}
{
  const p = page();
  p.up(); p.down();
  p.net.typed('still seven');
  yes('B10 rejoinAs the same character keeps what waits', p.net.rejoinAs(7, 'tok-7c') === false && p.net.state().queued === 1 &&
      p.told(/character you left/).length === 0);
  p.up();
  yes('B11 and it goes on the welcome', texts(p.chat()) === 'still seven');
}
{
  const p = page();
  p.up();
  p.net.rejoinAs(8, 'tok-8');
  yes('B12 a switch with nothing waiting says nothing about lines', p.told(/waiting line/).length === 0);
}

console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
