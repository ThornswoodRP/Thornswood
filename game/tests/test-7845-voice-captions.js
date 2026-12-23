'use strict';
/*
  test-7845-voice-captions.js

      node .\game\tests\test-7845-voice-captions.js

  Voice as words, the game's half (#7845). The voice service sends
  { t: 'caption', profileId, actor, mode, text, at } to who could hear the
  speaker (#2475), keeps each person's two choices only while one of their
  connections is open, and holds a muted speaker's captions back from a
  listener only once the gamemode has told it the voice mutes (/voicemute).
  Before this, nothing in the game drew a caption, P had no switches, and
  the gamemode told the service only the text mutes.

  A. The page (game/ui/thornswood-chat.js, in a sandbox with a fake socket):
     A1 a caption is drawn over the speaker's head as a typed line is, the
        same 'head:' message to the front, and over your own for your own;
     A2 it never goes in the chat box;
     A3 nothing is said about the switches before the P view has come;
     A4 the view's switches go to the service on the welcome as
        { t: 'captions', share, see }, again when one changes, and not
        again when nothing changed;
     A5 every new connection says them again;
     A6 Change character says nothing for the new character until its own
        view comes.
  B. The gamemode, the whole of game/gamemode.js over the stand-in server:
     B1 a character's P view starts with share on and see on (R75);
     B2 /captions share on and /captions see off, which P's buttons send,
        set them, say so, and are kept on the character over a restart;
     B3 the P view's script hands the switches to the chat connection;
     B4 a voice mute reaches the voice service at /voicemute, the whole
        list, and taking it off does too; text mutes still go to /textmute.
  Y and Z: the gamemode stayed loaded and asked for no method the engine
  does not have. The P panel's two buttons are
  game/tests/test-1628-social-gui.js's.

  CHAT=<file> runs another copy of the page. Read only, apart from the
  stand-in's temp folders, which it removes.
*/
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const CHAT_FILE = process.env.CHAT || path.join(__dirname, '..', 'ui', 'thornswood-chat.js');
const SOURCE = fs.readFileSync(CHAT_FILE, 'utf8');

const standIn = require('../../tests/stand-in-server.js');
const t = standIn.checks();
const yes = t.yes;

function page(view) {
  const notes = [], sockets = [], front = [];
  let timers = [];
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
    skyrimPlatform: { sendMessage: function (to, what) { front.push(String(what)); } }
  };
  if (view) { win.thornswoodSocialView = view; }
  win.window = win;
  vm.runInNewContext(SOURCE, {
    window: win, WebSocket: Socket, console: { log: function () { } }, JSON: JSON, Math: Math, Date: Date,
    setTimeout: function (fn) { timers.push(fn); return timers.length; }, clearTimeout: function () { },
    setInterval: function () { return 0; }, clearInterval: function () { }
  });
  return {
    win: win, net: win.thornswoodNet, notes: notes, sockets: sockets, front: front,
    last: function () { return sockets[sockets.length - 1]; },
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
    // The P view's switches; nothing on a page that has no setCaptions.
    caps: function (c) { if (typeof win.thornswoodNet.setCaptions === 'function') win.thornswoodNet.setCaptions(c); },
    hear: function (msg) { sockets[sockets.length - 1].onmessage({ data: JSON.stringify(msg) }); },
    down: function () { sockets[sockets.length - 1].close(); },
    said: function (s) {
      return (s || sockets[sockets.length - 1]).sent.filter(function (f) { return f.t === 'captions'; })
        .map(function (f) { return f.share + '/' + f.see; }).join(' ');
    }
  };
}

/* ------------------------------------------------------- A: the page --- */
{
  const p = page();
  p.up();
  const before = p.notes.length;
  p.hear({ t: 'caption', profileId: 9, actor: 0xff00abcd, mode: 'local', text: 'well met', at: 1 });
  const head = p.front.filter(function (m) { return m.indexOf('head:') === 0; });
  let doc = null;
  try { doc = JSON.parse(head[head.length - 1].slice(5)); } catch (e) { doc = null; }
  yes('A1 a caption goes to the front as a line over the speaker\'s head: ' + JSON.stringify(doc),
      !!doc && doc.who === String(0xff00abcd) && doc.text === 'well met' && doc.profile === 9);
  p.hear({ t: 'caption', profileId: 7, actor: 0xff000007, mode: 'whisper', text: 'my own words', at: 2 });
  const own = p.front.filter(function (m) { return m.indexOf('head:') === 0; });
  let mine = null;
  try { mine = JSON.parse(own[own.length - 1].slice(5)); } catch (e) { mine = null; }
  yes('A1 your own caption is drawn over your own head: ' + JSON.stringify(mine),
      !!mine && mine.who === 'self' && mine.text === 'my own words');
  yes('A2 neither goes in the chat box: ' + JSON.stringify(p.notes.slice(before)),
      p.notes.slice(before).every(function (n) { return n.indexOf('well met') === -1 && n.indexOf('my own words') === -1; }));
  yes('A3 nothing is said about the switches before the P view comes: "' + p.said() + '"', p.said() === '');
  yes('A3 the page has setCaptions for the P view', typeof p.net.setCaptions === 'function');
  p.caps({ share: false, see: true });
  yes('A4 the view, once it comes, is said at once: "' + p.said() + '"', p.said() === 'false/true');
  p.caps({ share: false, see: true });
  yes('A4 the same view again says nothing more: "' + p.said() + '"', p.said() === 'false/true');
  p.caps({ share: true, see: true });
  yes('A4 a change is said: "' + p.said() + '"', p.said() === 'false/true true/true');
  p.caps({ see: false });
  yes('A4 a view missing share is read as off, as the service starts it: "' + p.said() + '"',
      p.said() === 'false/true true/true false/false');
  const first = p.last();
  p.down(); p.up();
  yes('A5 a new connection is told them on its welcome: "' + p.said() + '"', p.last() !== first && p.said() === 'false/false');
  p.caps({ share: true, see: true });
  p.net.rejoinAs(8, 'tok-8');
  p.up();
  yes('A6 after Change character the new one is told nothing until its view comes: "' + p.said() + '"', p.said() === '');
  p.caps({ share: false, see: true });
  yes('A6 and its own view is said: "' + p.said() + '"', p.said() === 'false/true');
}
{
  const p = page({ captions: { share: true, see: false } });
  p.up();
  yes('A4 a view that came before the page loaded is said on the first welcome: "' + p.said() + '"', p.said() === 'true/false');
}

/* -------------------------------------------------- B: the gamemode --- */
const w = standIn.world({ name: 'captions' });
const CITY = '1a26f:Skyrim.esm';
function at(n) { return [20000 + 100 * n, -8000, -3500]; }
const BRENNA = w.person(0xff001e00, { profileId: 1000, name: 'Brenna', cell: CITY, pos: at(0) });
const ALDIS = w.person(0xff001e01, { profileId: 1001, name: 'Aldis', cell: CITY, pos: at(1) });
[BRENNA, ALDIS].forEach(function (a) { w.row(a).thornswoodNeeds = { food: 90, drink: 90, rest: 90, temp: 50, at: w.now() }; });

const booted = w.boot();
yes('B0 the whole gamemode loads over the stand-in', booted);
if (w.loaded()) {
  [BRENNA, ALDIS].forEach(w.arrive);
  w.run(30000);
  w.box().__thornswoodSocial.addFriend(BRENNA, ALDIS);

  const said = function (a, line) { const n = w.heard(a).length; w.say(a, line); return w.heardSince(a, n).join(' | '); };
  const view = function (a) { w.run(1500); return w.prop(a, 'thornswoodSocialView') || {}; };
  const caps = function (a) { return JSON.stringify(view(a).captions); };
  const told = function (p) { const l = w.toVoice.filter(function (x) { return x.path === p; }); return l.length ? l[l.length - 1].body : null; };
  const listOf = function (p, pid) { const b = told(p); return (b && b.by && b.by[pid]) || []; };

  yes('B1 Brenna\'s P view starts with both voice-as-words switches on: ' + caps(BRENNA),
      caps(BRENNA) === '{"share":true,"see":true}');
  let line = said(BRENNA, '/captions share on');
  yes('B2 Show my voice as words, on: she is told (' + line + ')',
      line === 'Your voice shows as words above your head to people who can hear you.' && caps(BRENNA) === '{"share":true,"see":true}');
  line = said(BRENNA, '/captions see off');
  yes('B2 See other people\'s words, off: she is told (' + line + ')',
      line === 'You no longer see other people\'s voices as words.' && caps(BRENNA) === '{"share":true,"see":false}');
  line = said(BRENNA, '/captions see off');
  yes('B2 the same press again leaves it as it is (' + line + ')', caps(BRENNA) === '{"share":true,"see":false}');
  yes('B2 Aldis\'s are his own: ' + caps(ALDIS), caps(ALDIS) === '{"share":true,"see":true}');
  line = said(BRENNA, '/captions loud');
  yes('B2 a line the buttons never send changes nothing (' + line + ')', caps(BRENNA) === '{"share":true,"see":false}');

  // B3: the script the engine runs on her game with the view.
  const def = w.propertyDefinition('thornswoodSocialView');
  const got = [];
  if (def && def.updateOwner) {
    const pageWin = { thornswoodNet: { setCaptions: function (c) { got.push(JSON.stringify(c)); } } };
    const ctx = { value: w.prop(BRENNA, 'thornswoodSocialView'), state: {},
                  sp: { browser: { executeJavaScript: function (src) { new Function('window', src)(pageWin); } } } };
    new Function('ctx', def.updateOwner)(ctx);
  }
  yes('B3 the P view\'s script hands the switches to the chat connection: ' + got.join(' '),
      got.length === 1 && got[0] === '{"share":true,"see":false}');

  line = said(BRENNA, '/mute 1001');
  w.run(1500);
  yes('B4 a voice mute reaches the voice service at /voicemute (' + JSON.stringify(told('/voicemute')) + ')',
      line === 'You muted Aldis.' && listOf('/voicemute', 1000).indexOf(1001) !== -1);
  yes('B4 and is no text mute (' + JSON.stringify(told('/textmute')) + ')', listOf('/textmute', 1000).indexOf(1001) === -1);
  said(BRENNA, '/mute text 1001');
  w.run(1500);
  yes('B4 a text mute still goes to /textmute', listOf('/textmute', 1000).indexOf(1001) !== -1);
  said(BRENNA, '/mute 1001');
  w.run(1500);
  yes('B4 taking the voice mute off is sent too (' + JSON.stringify(told('/voicemute')) + ')',
      listOf('/voicemute', 1000).indexOf(1001) === -1 && listOf('/textmute', 1000).indexOf(1001) !== -1);
  said(BRENNA, '/mute 1001');
  w.run(1500);

  said(BRENNA, '/captions share off');
  yes('An explicit opt-out is honored', caps(BRENNA) === '{"share":false,"see":false}');
  const posted = w.toVoice.length;
  const r = w.restart();
  yes('B2 the server restarts', r.loaded);
  [BRENNA, ALDIS].forEach(w.arrive);
  w.run(30000);
  yes('B2 her switches are kept on the character: ' + caps(BRENNA), caps(BRENNA) === '{"share":false,"see":false}');
  yes('B4 and the voice service is told the voice mutes again after a restart', w.toVoice.slice(posted).some(function (x) {
    return x.path === '/voicemute' && (x.body.by[1000] || []).indexOf(1001) !== -1;
  }));
}
t.done(w);
