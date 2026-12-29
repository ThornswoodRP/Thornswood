'use strict';
/*
  test-4240-server-lines.js

      node .\game\tests\test-4240-server-lines.js

  No character's chat line is drawn the same as a line the server wrote
  (#4240), whatever the character is called and whatever they type.

  WHY THIS EXISTS. Every notice, command answer and dice result the server
  writes in chat arrives under the name Thornswood, and thornswood-chat.js
  drew it with the same runs as a person's line: the name, a colon, the
  words. A character's name is whatever was typed in the game's name box,
  so a character called Thornswood typing "Ada rolls 20: 20" drew exactly
  the line a real roll does, which moving the dice to the server was meant
  to stop. Now a line from the service itself (from 0, profile 0) carries
  the server mark on its name, which the bridge's sheet draws framed, and
  no person's line can carry it.

  A. A server line (a roll, a notice) is drawn with the server mark.
  B. A character named Thornswood saying the roll's words, in every way a
     line can be said (plain, say, /me, /do, whisper, shout, /ooc, a kind
     this page has not heard of), is drawn with no mark and is not the
     server's drawing.
  C. Only from 0 with profile 0 is the server: a line with a peer, or with
     a profile, is a person's.
  D. The menu's data line ('Thornswood line') is still not drawn.
  E. The bridge's sheet draws the mark framed, and the voice service never
     sends a person's line from 0 (peers start at 1, nothing is relayed
     before the join).

  The real thornswood-chat.js in a sandbox with a fake socket. CHAT=<file>
  runs another copy, which is how it was shown to fail on main. Read only.
*/
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..', '..');
const CHAT_FILE = process.env.CHAT || path.join(ROOT, 'game', 'ui', 'thornswood-chat.js');
const SOURCE = fs.readFileSync(CHAT_FILE, 'utf8');
const MARK = 'ts-server';

let pass = 0, fail = 0;
function yes(what, ok) { console.log((ok ? 'PASS ' : 'FAIL ') + what); ok ? pass++ : fail++; }

function page() {
  const drawn = [], sockets = [], categories = [];
  function Socket(url, protocols) {
    this.readyState = 0; this.sent = []; this.token = protocols && protocols[1]; sockets.push(this);
  }
  Socket.prototype.send = function (raw) { this.sent.push(JSON.parse(raw)); };
  Socket.prototype.close = function () {
    if (this.readyState === 3) return;
    this.readyState = 3;
    if (this.onclose) this.onclose({ code: 1000 });
  };
  const fronted = [];
  const win = {
    THORNSWOOD: { host: 'voice.test', port: 7778, profileId: 7, name: 'Traveller', token: 'tok-7', base: 'https://voice.test/voice' },
    thornswoodChat: { add: function (parts, channel) { drawn.push(parts); categories.push(channel); } },
    skyrimPlatform: { sendMessage: function () { fronted.push([].slice.call(arguments)); } }
  };
  win.window = win;
  vm.runInNewContext(SOURCE, {
    window: win, WebSocket: Socket, console: { log: function () { } }, JSON: JSON, Math: Math,
    Date: { now: function () { return 1700000000000; } },
    setTimeout: function () { return 0; }, clearTimeout: function () { },
    setInterval: function () { return 0; }, clearInterval: function () { }
  });
  const s = sockets[sockets.length - 1];
  s.readyState = 1; s.onopen(); s.onmessage({ data: JSON.stringify({ t: 'welcome', peer: 3 }) });
  drawn.length = 0;
  return {
    hear: function (msg) {
      const before = drawn.length;
      s.onmessage({ data: JSON.stringify(Object.assign({ t: 'chat', at: 1700000000000 }, msg)) });
      return drawn.length > before ? drawn[drawn.length - 1] : null;
    },
    fronted: fronted,
    win: win,
    category: () => categories[categories.length - 1]
  };
}

// What the front draws from one line: each run's words, colour and class.
const look = (parts) => JSON.stringify((parts || []).map((p) => [String(p.text), p.color || '', (p.type || []).join(' ')]));
const marked = (parts) => (parts || []).some((p) => (p.type || []).indexOf(MARK) >= 0);
const words = (parts) => (parts || []).map((p) => p.text).join('');

const ROLL = 'Ada rolls 20: 20';

/* ---------------------------------------------------- A: server lines --- */
const p = page();
const server = p.hear({ from: 0, profileId: 0, name: 'Thornswood', text: ROLL });
yes('A1 a roll from the server is drawn: ' + words(server), !!server && words(server).indexOf(ROLL) >= 0);
yes('A2 and its name carries the server mark', marked(server));
const notice = p.hear({ from: 0, profileId: 0, name: 'Thornswood', text: 'Nobody near enough to hear that.' });
yes('A3 a notice from the server carries the mark too', marked(notice));

const channelColours = [];
for (const channel of ['faction', 'business', 'staff', 'party', 'roll']) {
  const line = p.hear({from:0, profileId:0, name:'Thornswood', text:'Test', channel});
  yes(channel + ' server line has separate category and colour', p.category() === channel && line[0].color !== server[1].color);
  const forged = p.hear({from:4, profileId:9, name:'Stranger', text:'Test', channel});
  channelColours.push(line[0].color);
  yes(channel + ' channel cannot be forged by peer data', p.category() === 'plain' && !marked(forged));
}

/* ----------------------- A: what the needs bars show (#10760) --- */
{
  const q = page();
  const hungry = { from: 0, profileId: 0, name: 'Thornswood', text: 'You are hungry.', channel: 'needs' };
  yes('hunger is not said in the chat while the needs bars are on', q.hear(hungry) === null);
  q.win.THORNSWOOD.needsBars = false;
  yes('and is said once Settings hides the bars', words(q.hear(hungry)).indexOf('You are hungry.') >= 0);
  q.win.THORNSWOOD.needsBars = true;
  yes('and not again once they are back', q.hear(hungry) === null);
  yes('and a person cannot have a line kept out that way',
    !!q.hear({ from: 4, profileId: 9, name: 'Ada', text: 'Hello', channel: 'needs' }));
}

/* ------------------------------------- B: a character named Thornswood --- */
const KINDS = [undefined, 'say', 'me', 'do', 'whisper', 'shout', 'ooc', 'sing'];
for (const kind of KINDS) {
  for (const name of ['Thornswood', 'Thornswood:', 'Ada']) {
    const msg = { from: 4, profileId: 9, name: name, text: name === 'Ada' ? 'rolls 20: 20' : ROLL };
    if (kind) msg.kind = kind;
    const line = p.hear(msg);
    yes('B ' + (kind || 'no kind') + ' from ' + JSON.stringify(name) + ' is drawn with no mark and not as the server\'s: ' + words(line),
      !!line && !marked(line) && look(line) !== look(server));
  }
}
// Those lines carry no frame, so their colour is what no person's line may
// have, however it is said and whoever says it, themselves included.
yes('B8 the five have a colour each', new Set(channelColours).size === 5);
for (const kind of KINDS) {
  const mine = [7, 9].map((pid) => p.hear(Object.assign({ from: 4, profileId: pid, name: 'Ada', text: '[Help] rolls 20: 20' }, kind ? { kind: kind } : {})));
  yes('B8 ' + (kind || 'no kind') + ' uses none of them', mine.every((line) => line.every((r) => channelColours.indexOf(r.color) < 0)));
}
// Even a person whose name and words make up the server's line run for run.
const copy = p.hear({ from: 4, profileId: 9, name: 'Thornswood', text: ' ' + ROLL, kind: 'say' });
yes('B9 the server\'s exact words under the name Thornswood still draw differently', !marked(copy) && look(copy) !== look(server));

/* ----------------------------------------------- C: who is the server --- */
yes('C1 a line with a peer but no profile is a person\'s', !marked(p.hear({ from: 5, profileId: 0, name: 'Thornswood', text: ROLL })));
yes('C2 a line with a profile but no peer is a person\'s', !marked(p.hear({ from: 0, profileId: 9, name: 'Thornswood', text: ROLL })));

/* ------------------------------------------------ D: the menu's data --- */
const data = p.hear({ from: 0, profileId: 0, name: 'Thornswood line', text: JSON.stringify({ place: 2 }) });
yes('D1 the menu\'s data line is still not drawn', data === null);

/* ------------------------------------------------ E: the other halves --- */
const bridge = fs.readFileSync(path.join(ROOT, 'game', 'ui', 'thornswood-bridge.js'), 'utf8');
const rule = /'#chat \.ts-server\{([^']*)'(?:\s*\+\s*'([^']*)')?/.exec(bridge);
const ruleText = rule ? rule[1] + (rule[2] || '') : '';
yes('E1 the bridge\'s sheet draws the mark with a frame and a shade: ' + ruleText,
  /border:\s*1px solid/.test(ruleText) && /background-color:/.test(ruleText));
const voice = fs.readFileSync(path.join(ROOT, 'voice', 'voice-server.js'), 'utf8');
yes('E2 the voice service numbers peers from 1', /^let nextPeer = 1;$/m.test(voice));
yes('E3 and relays nothing from a socket before its join', /if \(msg\.t === 'join'\)[^\n]*\n\s*if \(!myId\) return;/.test(voice));

console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
