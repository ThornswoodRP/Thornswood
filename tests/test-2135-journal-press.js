// test-2135-journal-press.js
//
// #2135: how many /journal new lines leave the game for one press of New.
// #2037 put a 2 s window on the server ("the same press arriving again") with
// nothing measured behind it. This runs the real chat file
// (game/ui/thornswood-chat.js) and the real Journal page of the Esc menu
// (game/ui/thornswood-menu-journal.js) in one stand-in document, over a
// stand-in WebSocket, and counts the chat frames carrying /journal new:
//
//   1. connected: one press sends one frame, and presses while it is in
//      flight send none;
//   2. not connected yet: the line is queued by the chat, and the page holds
//      New until the server's view has the journal, however long the line
//      waited, so a second press never queues another. Until #2135 a press
//      three seconds later did, and the welcome then sent them all;
//   3. after the frame leaves, nothing upstream doubles it: the voice service
//      gives it one command id and the gamemode runs an id once however
//      often it is offered (voice/tests/test-command-ack.js), so the server takes
//      every /journal new it gets as a request of its own.
//
// Read only. No network.
const fs = require('fs');
const path = require('path');
const escPages = require('./fixtures/esc-pages');

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}
const ROOT = path.join(__dirname, '..');
const CHAT_SRC = fs.readFileSync(path.join(ROOT, 'game', 'ui', 'thornswood-chat.js'), 'utf8');
const GM_SRC = fs.readFileSync(path.join(ROOT, 'game', 'gamemode.js'), 'utf8');
const VOICE_SRC = fs.readFileSync(path.join(ROOT, 'voice', 'voice-server.js'), 'utf8');

let clock = 1700000000000;
function page() {
  const frames = [];        // every frame the chat file put on the socket
  const sockets = [];
  const m = escPages(), win = m.win;
  m.at(clock);
  win.THORNSWOOD = { host: 'thornswood.test', port: 443, profileId: 7, name: 'Djinn', token: 'tok', base: 'https://thornswood.test/voice' };
  win.WebSocket = function (url, protocols) {
    this.url = url; this.protocols = protocols; this.readyState = 0;
    this.onopen = this.onmessage = this.onclose = this.onerror = null;
    this.send = (d) => { if (this.readyState !== 1) { throw new Error('not open'); } frames.push(JSON.parse(d)); };
    this.close = () => { this.readyState = 3; };
    sockets.push(this);
  };
  delete win.thornswoodNet;
  m.page.run('thornswood-chat.js', CHAT_SRC);
  function journals(list) { win.thornswoodJournal.setJournals({ journals: list, shared: [], limits: { journals: 12, pages: 60, chars: 4000 } }); }
  m.feed(Object.assign(require('./fixtures/esc-character')(clock), { journal: { journals: [], shared: [], limits: { journals: 12, pages: 60, chars: 4000 } } }));
  m.open('journal');
  return {
    win: win, sockets: sockets, journals: journals,
    press() { m.at(clock); if (!m.press('+ New journal')) { throw new Error('no New journal: ' + m.text()); } },
    news() { return frames.filter(function (f) { return f.t === 'chat' && /^\/journal new\b/.test(f.text); }).length; },
    connect() {
      const s = sockets[sockets.length - 1];
      s.readyState = 1; s.onopen({});
      s.onmessage({ data: JSON.stringify({ t: 'welcome', peer: 3 }) });
    },
  };
}

// ------------------------------------------------------ 1. connected ---
{
  const p = page();
  yes('the chat file opened its socket', p.sockets.length === 1);
  p.connect();
  yes('and is joined', p.win.thornswoodNet.state().joined === true);
  p.press();
  yes('1a: one press, connected, sends one /journal new: ' + p.news(), p.news() === 1);
  for (let n = 0; n < 5; n++) { clock += 200; p.press(); }
  yes('1b: five more presses before the server answers send none: ' + p.news(), p.news() === 1);
  p.journals([{ id: 'j1', title: 'Journal', pages: [] }]);
  p.press();
  yes('1c: once the journal shows, the next press is one more: ' + p.news(), p.news() === 2);
}

// ------------------------------------------ 2. not connected yet ---
{
  const p = page();
  yes('2: the page is not joined yet', p.win.thornswoodNet.state().joined === false);
  // Somebody pressing again because nothing happened: once a second for
  // eight seconds, past the 3 s that let one through until #2135.
  const before = p.win.thornswoodNet.state().queued;   // what the menu asked for as it opened
  p.press();
  for (let n = 0; n < 8; n++) { clock += 1000; p.press(); }
  const queued = p.win.thornswoodNet.state().queued - before;
  yes('2a: nine presses over eight seconds before the chat joins queue one line, not one per 3 s: ' + queued, queued === 1);
  p.connect();
  yes('2b: and the welcome sends one /journal new: ' + p.news(), p.news() === 1);
  // The line has left, and New is still held until the server's view shows
  // the journal.
  clock += 500; p.press();
  yes('2c: a press just after it left sends nothing: ' + p.news(), p.news() === 1);
  p.journals([{ id: 'j1', title: 'Journal', pages: [] }]);
  p.press();
  yes('2d: once the journal shows, the next press is one more: ' + p.news(), p.news() === 2);
}

// A full queue remains twenty long when it takes a request. Watching
// somebody refuses the very same press without queuing it (#10785).
{
  const p = page(), net = p.win.thornswoodNet, menu = p.win.thornswoodMenu;
  for (let n = net.state().queued; n < 20; n++) net.say('waiting');
  const before = net.state().enqueued, observing = menu.isObserving;
  menu.isObserving = () => true;
  p.press();
  yes('2e: a refused press took no place in the queue', net.state().enqueued === before);
  menu.isObserving = observing;
  p.press(); p.press();
  yes('2f: the next press can queue, once, even at the cap', net.state().queued === 20 && net.state().enqueued === before + 1);
  p.connect();
  yes('2g: reconnection sends that request once', p.news() === 1);
}

// ------------------------------------------- 3. after it leaves ---
// The service hands every chat command its own id, once (COMMANDS_BOOT +
// nextCommand), and the gamemode skips an id it has run (commandsRun), which
// voice/tests/test-command-ack.js runs end to end. So the server's window guarded
// against nothing that reaches it, and it is gone.
yes('3a: the service gives each command line one id',
    /commands\.push\(\{\s*id: COMMANDS_BOOT \+ ':' \+ \(nextCommand\+\+\)/.test(VOICE_SRC));
yes('3b: the gamemode runs an id once however often it is offered',
    /if \(id && commandsRun\.seen\[id\] === true\) \{ ran\.push\(id\); continue; \}/.test(GM_SRC));
yes('3c: and newJournal has no time window left (#2135)',
    !/NEW_JOURNAL_GAP_MS/.test(GM_SRC) && !/again: true/.test(GM_SRC));

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
