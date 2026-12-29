// test-4765-reads-off-thread.js
//
//     node .\game\tests\test-4765-reads-off-thread.js
//
// #4765, #8344. The front plugin read the join pass and its key from disk
// every five seconds for the whole session, the join token once a second
// while one was asked for, and the token and the pass once a second while
// waiting in line at the menu, each with readFileSync inside an
// sp.on('update') or sp.on('tick') handler. Those handlers run on the game's
// thread between frames, so a busy disk held a frame. They now ask
// backgroundReader, which hands each file to the engine's
// sp.readFileInBackground (read on a worker thread, answered on a later
// tick, at the menu as well as in the world) and hands the texts over the
// frame they land.
//
// THE HANDLERS. Every update and tick handler in thornswood-front.js is
// read, with every function declared in the file that reads a file
// synchronously (readFileSync, readdirSync, statSync, existsSync, readText,
// or a call to another such function). None may call one, apart from the
// reads listed in ALLOWED below, each with why it is not a read made again
// and again on every frame's turn.
//
// THE PASS. The join pass sender is lifted out with passProfile and
// backgroundReader and run frame by frame with a fake engine reader that
// answers only when the test turns a tick, and a readFileSync that fails
// the check. The pass still goes out when its file changes, and a disk that
// does not answer holds nothing but the pass.
//
// THE TOKEN. The join token watch in the 'tick' update handler, the same way.
//
// THE LINE. lineTick, the menu's line while the world is full, the same way:
// the token and the pass reach the relay once they land, and a pass
// renewed on disk goes at once.
//
// THE ENGINE. When engine\skymp is checked out, its SkyrimPlatform has
// sp.readFileInBackground and answers it from TickImpl. SKIP when it is not
// there.
//
// Read only. Nothing connects to anything.
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const CR = String.fromCharCode(13);
const ROOT = path.join(__dirname, '..', '..');
function read(p) { return fs.readFileSync(path.join(ROOT, p), 'utf8').split(CR).join(''); }
const front = read('game/plugins/thornswood-front.js');

let pass = 0, fail = 0, skip = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}
function skipped(what) { skip++; console.log('SKIP  ' + what); }

// The text of a { ... } block that starts at or after i.
function braceBlock(src, i) {
  const open = src.indexOf('{', i);
  let depth = 0;
  for (let j = open; j < src.length; j++) {
    const c = src[j];
    if (c === '{') { depth++; }
    else if (c === '}') { depth--; if (!depth) { return src.slice(open, j + 1); } }
  }
  return '';
}
// Comments out, so a word in a note is not a call.
function code(text) {
  return text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"\\])\/\/.*$/gm, '$1');
}

// ------------------------------------------------------------ the handlers
const SYNC = /\b(readFileSync|readdirSync|statSync|existsSync|readText)\s*\(/;
const bodies = {};
{
  const re = /\bfunction (\w+)\s*\([^)]*\)\s*\{/g;
  let m;
  while ((m = re.exec(front))) { bodies[m[1]] = code(braceBlock(front, m.index + m[0].length - 1)); }
}
const readers = new Set();
for (let changed = true; changed;) {
  changed = false;
  for (const name of Object.keys(bodies)) {
    if (readers.has(name)) { continue; }
    const b = bodies[name];
    if (SYNC.test(b) || Array.from(readers).some(function (r) { return new RegExp('\\b' + r + '\\s*\\(').test(b); })) {
      readers.add(name);
      changed = true;
    }
  }
}
yes('readText, joinToken and favRead are known to read on the game\'s thread',
    readers.has('readText') && readers.has('joinToken') && readers.has('favRead'));
yes('backgroundReader does not', !readers.has('backgroundReader') && !!bodies.backgroundReader);

/*
  Reads in a handler that are not made again and again: the text as it is in
  the handler, and why.
*/
const ALLOWED = {
  'update tick': [['lastToken = joinToken();',
    'once a page load, in the phase 1 to 2 step, as the token already on disk when the chat is injected']],
  'update favourite groups': [['const all = favRead();',
    'once a character: favFor is set to the key just below it, and the handler returns while key === favFor']],
  'tick menu': [
    ['if (!menuAgain && chosenOnDisk())',
      'once a showing of the choice, in phase 0, which it always leaves'],
    ['if (menuChosenId) { watchChoice(now); }',
      'a listing of the saves folder for the log, not a file read, made once a pick, when the world has not come 90 seconds after it (#8178)']
  ]
};
const handlers = [];
{
  const re = /sp\.on\('(update|tick)',\s*guard\(([^,]+),\s*/g;
  let m;
  while ((m = re.exec(front))) {
    const rawName = m[2].trim();
    const name = m[1] + ' ' + (/^'[^']*'$/.test(rawName) ? rawName.slice(1, -1) : rawName);
    const after = front.slice(m.index + m[0].length);
    let body;
    const named = after.match(/^(\w+)\)\);/);
    if (named) { body = bodies[named[1]] || ''; if (readers.has(named[1])) { body += ' readText('; } }
    else { body = code(braceBlock(front, m.index + m[0].length)); }
    handlers.push({ name: name, body: body, line: front.slice(0, m.index).split('\n').length });
  }
}
yes('the update and tick handlers are found (' + handlers.length + ')',
    handlers.filter(function (h) { return /^update /.test(h.name); }).length > 30 &&
    handlers.some(function (h) { return h.name === 'tick menu'; }));
for (const h of handlers) {
  let body = h.body;
  for (const a of (ALLOWED[h.name] || [])) {
    yes('the ' + h.name + ' handler still has its read where this expects it (' + a[1] + ')',
        body.split(a[0]).length === 2);
    body = body.split(a[0]).join('');
  }
  const calls = [];
  if (SYNC.test(body)) { calls.push(body.match(SYNC)[1]); }
  readers.forEach(function (r) { if (new RegExp('\\b' + r + '\\s*\\(').test(body)) { calls.push(r); } });
  yes(h.name.replace(' ', ' handler ') + ' (line ' + h.line + ') reads nothing on the game\'s thread' +
      (calls.length ? ', but calls ' + calls.join(', ') : ''), calls.length === 0);
}
yes('the reads that repeated now ask a backgroundReader',
    /const passRead = backgroundReader\(\[PASS_FILE, PASS_KEY_FILE\]\);/.test(front) &&
    /const tokenRead = backgroundReader\(TOKEN_FILES\);/.test(front) &&
    /const lineRead = backgroundReader\(TOKEN_FILES\.concat\(\[LINE_PASS_FILE\]\)\);/.test(front));
yes('backgroundReader reads through the engine, not Node\'s loop, which does not run at the menu',
    /sp\.readFileInBackground\(paths\[i\]/.test(bodies.backgroundReader || '') &&
    !/readFile\(/.test((bodies.backgroundReader || '').replace(/readFileInBackground/g, '')));

// ------------------------------------------------------------ a fake disk
function lift(startText, endText) {
  const a = front.indexOf(startText);
  const b = a < 0 ? -1 : front.indexOf(endText, a);
  return (a >= 0 && b > a) ? front.slice(a, b + endText.length) : null;
}
const READER = lift('  function backgroundReader(paths) {', '\n  }\n');
const PASS_PROFILE = lift('  function passProfile(raw) {', '\n  }\n');
yes('backgroundReader and passProfile are in the front plugin', !!READER && !!PASS_PROFILE);

function disk() {
  const d = { files: {}, queued: [], asked: 0, syncReads: 0, answering: true };
  d.fs = {
    readFileSync: function () { d.syncReads++; throw new Error('read on the game\'s thread'); },
    writeFileSync: function () { }
  };
  // The engine's reader: the file as it is when the worker reads it, handed
  // to the callback on a later tick.
  d.readFileInBackground = function (p, cb) {
    d.asked++;
    d.queued.push(function () {
      const t = d.files[p];
      if (t === undefined) { cb(undefined, 'could not open ' + p); } else { cb(t); }
    });
  };
  // One tick: what was asked before it answers, and what that asks next
  // waits for the following tick, as FileReadApi::DeliverFinished does.
  d.turn = function () {
    if (!d.answering) { return; }
    d.queued.splice(0).forEach(function (cb) { cb(); });
  };
  return d;
}

// ------------------------------------------------------------ the pass
const T0 = 1790000000000;
function b64u(text) { return Buffer.from(text).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
function fakePass(p, n) { return 'jp1.' + b64u(JSON.stringify({ p: p, i: T0 + n })) + '.mac' + n; }
const PASS = 'Data/Platform/thornswood-pass.txt';
const KEY = 'Data/Platform/thornswood-pass-key.txt';
const PASS_BLOCK = lift('  const PASS_FILE = ', "join pass to the server'); }\n  }));");
const PASS_CONNECTION = lift('  function connectionInStorage() {', '\n  }\n');
yes('the join pass sender is where this expects it', !!PASS_BLOCK && !!PASS_CONNECTION);
if (READER && PASS_PROFILE && PASS_BLOCK && PASS_CONNECTION) {
  const block = PASS_BLOCK;
  const d = disk();
  const f = { sent: [], now: T0, handler: null };
  const box = {
    PROFILE: 700, String: String, Number: Number, JSON: JSON, Error: Error,
    Date: { now: function () { return f.now; } },
    sp: { on: function (ev, fn) { if (ev === 'update') { f.handler = fn; } }, storage: require('../../tests/fixtures/engine-storage')(), readFileInBackground: d.readFileInBackground },
    guard: function (name, fn) { return fn; },
    require: function () { return d.fs; },
    readText: function () { d.syncReads++; return ''; },
    tellServer: function (line) { f.sent.push(line); },
    log: function () { }
  };
  vm.createContext(box);
  vm.runInContext(READER + PASS_PROFILE + PASS_CONNECTION + block, box, { filename: 'thornswood-front.js (join pass)' });
  // A frame: the loop's turn, then the update handlers.
  const frame = function (ms) { f.now += ms || 16; d.turn(); f.handler(); };

  const p1 = fakePass(700, 1);
  d.files[PASS] = p1 + '\r\n';
  d.files[KEY] = 'mac1 the-key-for-pass-one-0123';
  f.handler();
  yes('the first update asks for the pass in the background and sends nothing yet',
      d.asked === 1 && f.sent.length === 0 && d.syncReads === 0);
  frame();
  yes('the next turn reads the key after the pass, still in the background', d.asked === 2 && f.sent.length === 0);
  frame();
  yes('the update the read lands on sends the pass', f.sent.length === 1 && f.sent[0] === '/joinpass ' + p1);
  yes('and puts it in storage with its key for the login',
      !!box.sp.storage.thornswoodJoinPass && box.sp.storage.thornswoodJoinPass.pass === p1 &&
      box.sp.storage.thornswoodJoinPass.key === 'the-key-for-pass-one-0123');
  for (let i = 0; i < 320; i++) { frame(); }
  yes('five seconds of frames start one more read and send nothing new inside the minute',
      d.asked === 4 && f.sent.length === 1);

  // The launcher renews the pass: it goes the round after the file changes.
  const p2 = fakePass(700, 2);
  d.files[PASS] = p2;
  d.files[KEY] = 'mac2 the-key-for-pass-two-4567';
  for (let i = 0; i < 320 && f.sent.length < 2; i++) { frame(); }
  yes('a changed pass file goes out within one read round', f.sent.length === 2 && f.sent[1] === '/joinpass ' + p2);
  yes('with its own key', box.sp.storage.thornswoodJoinPass.pass === p2 &&
      box.sp.storage.thornswoodJoinPass.key === 'the-key-for-pass-two-4567');

  // Another character's pass, left over from a change of character (#3128).
  d.files[PASS] = fakePass(701, 3);
  for (let i = 0; i < 320; i++) { frame(); }
  yes('another character\'s pass is not sent', f.sent.length === 2);

  // A disk that does not answer for ten seconds.
  d.files[PASS] = p2;
  const askedBefore = d.asked;
  d.answering = false;
  for (let i = 0; i < 625; i++) { frame(); }
  yes('a disk that does not answer holds no frame and piles up no reads (one out at a time)',
      d.asked === askedBefore + 1 && f.sent.length === 2);
  d.answering = true;
  const p3 = fakePass(700, 4);
  d.files[PASS] = p3;
  frame(); frame();
  yes('once it answers, the next read goes and the new pass with it',
      f.sent.length === 3 && f.sent[2] === '/joinpass ' + p3);
  yes('nothing was read on the game\'s thread the whole time', d.syncReads === 0);
}

// ------------------------------------------------------------ the token
const TOKEN_BLOCK = lift('  const TOKEN_FILES =', '  // Whose session this is.');
const tickStart = front.indexOf('    if (tokenWant && now - tokenAt > 1000) {');
const tickEnd = tickStart < 0 ? -1 : front.indexOf('\n  }));', tickStart);
yes('the join token watch is where this expects it', !!TOKEN_BLOCK && tickStart > 0 && tickEnd > tickStart);
if (READER && TOKEN_BLOCK && tickStart > 0 && tickEnd > tickStart) {
  const block = TOKEN_BLOCK;
  const d = disk();
  const handed = [];
  const box = {
    String: String, Number: Number, JSON: JSON, Error: Error,
    require: function () { return d.fs; },
    sp: { readFileInBackground: d.readFileInBackground },
    readText: function (p) { return d.files[p] || ''; },
    log: function () { },
    T: { js: function (src) { const m = src.match(/setToken\(("[^"]*")\)/); if (m) { handed.push(JSON.parse(m[1])); } } }
  };
  vm.createContext(box);
  vm.runInContext(READER + block + '\nlet lastToken = "";let tokenAt = 0;const tokenRead = backgroundReader(TOKEN_FILES);\n' +
    'function frame(now) {' + front.slice(tickStart, tickEnd) + '}\nthis.ask = askToken; this.frame = frame;', box,
    { filename: 'thornswood-front.js (join token watch)' });
  let now = 2000000;
  const frame = function () { now += 16; d.turn(); box.frame(now); };
  d.files['../Profile/voice-token.txt'] = 'v2.9.1.old.mac';
  box.ask(9);
  const askedAt = d.asked;
  for (let i = 0; i < 70; i++) { frame(); }
  yes('while an ask is out the token file is read in the background, and an old token is not handed over',
      d.asked > askedAt && handed.length === 0 && d.syncReads === 0);
  d.files['Data/Platform/voice-token.txt'] = 'v2.9.2.fresh.mac\r\n';
  for (let i = 0; i < 70 && !handed.length; i++) { frame(); }
  yes('the launcher\'s answer is handed to the chat once it lands', handed.length === 1 && handed[0] === 'v2.9.2.fresh.mac');
  const askedThen = d.asked;
  for (let i = 0; i < 200; i++) { frame(); }
  yes('and with no ask out the file is not read at all', d.asked === askedThen && handed.length === 1);
}

// ------------------------------------------------------------ the line at the menu
const LINE_LIFT = lift('  const LINE_PASS_FILE = ', '  /* Close the game from the page');
const LINE_BLOCK = LINE_LIFT && LINE_LIFT.slice(0, LINE_LIFT.lastIndexOf('  /* Close the game'));
yes('the line at the menu is where this expects it', !!LINE_BLOCK && /function lineTick\(now\)/.test(LINE_BLOCK || ''));
if (READER && TOKEN_BLOCK && PASS_PROFILE && LINE_BLOCK) {
  const d = disk();
  const said = [], rejoined = [], asks = [];
  d.fs.writeFileSync = function (p, v) { if (/voice-token-ask/.test(p)) { asks.push(v); } };
  const box = {
    String: String, Number: Number, JSON: JSON, Error: Error, Math: Math,
    Date: { now: function () { return now; } },
    require: function () { return d.fs; },
    sp: { readFileInBackground: d.readFileInBackground },
    readText: function (p) { d.syncReads++; return d.files[p] || ''; },
    log: function () { },
    inject: function () { },
    HOST: '127.0.0.1', VOICE_PORT: 0, VOICE_URL: '', VOICE_SOCKET_URL: '', CHAT_FADE: 10, chatSettings: function () { return {}; }, NEEDS_BARS: true, PARTY_MARKERS: true, PARTY_STRIP: true, TEXT_SIZE: 100,
    RESOURCE_URL: '', CHOICE_FILE: 'Data/Platform/thornswood-choice.txt', PROFILE: 0, menuChosenId: 0,
    T: { js: function (src) {
      const m = src.match(/say\(("\/joinpass [^"]*")/);
      if (m) { said.push(JSON.parse(m[1])); }
      const r = src.match(/rejoinAs\((\d+),("[^"]*")\)/);
      if (r) { rejoined.push(JSON.parse(r[2])); }
    } }
  };
  let now = 3000000;
  vm.createContext(box);
  vm.runInContext(READER + '\n' + TOKEN_BLOCK + '\n' + PASS_PROFILE + '\n' + LINE_BLOCK +
    '\nthis.lineStart = lineStart; this.lineTick = lineTick;', box, { filename: 'thornswood-front.js (the line)' });
  // A tick at the menu: the engine's answers, then the menu handler.
  const tick = function () { now += 16; d.turn(); box.lineTick(now); };
  const before = d.syncReads;
  box.lineStart(800, null);
  for (let i = 0; i < 120; i++) { tick(); }
  yes('waiting with no token on disk, the line reads in the background and asks the launcher for one',
      d.asked > 0 && asks.length === 2 && asks[0] === asks[1] && /^800 /.test(asks[0]) && rejoined.length === 0);
  yes('and asking reads nothing on the game\'s thread: the line hands over what it just read', d.syncReads === before);
  d.files['Data/Platform/voice-token.txt'] = 'v2.800.1.tok.mac';
  const p1 = fakePass(800, 10);
  d.files['Data/Platform/thornswood-pass.txt'] = p1 + '\n';
  for (let i = 0; i < 120 && !said.length; i++) { tick(); }
  yes('once the launcher\'s token and pass land, the line joins the relay with the token',
      rejoined.length > 0 && rejoined[0] === 'v2.800.1.tok.mac');
  yes('and says the pass', said.length > 0 && said[said.length - 1] === '/joinpass ' + p1);
  const p2 = fakePass(800, 11);
  d.files['Data/Platform/thornswood-pass.txt'] = p2;
  const n = said.length;
  for (let i = 0; i < 400 && !said.slice(n).some(function (x) { return x === '/joinpass ' + p2; }); i++) { tick(); }
  yes('a pass renewed on disk goes to the relay as the line goes on', said.slice(n).indexOf('/joinpass ' + p2) >= 0);
  yes('nothing was read on the game\'s thread at the menu', d.syncReads === before);
}

// ------------------------------------------------------------ the engine
{
  const base = path.join(ROOT, 'engine', 'skymp', 'skyrim-platform', 'src', 'platform_se', 'skyrim_platform');
  const spCpp = path.join(base, 'SkyrimPlatform.cpp');
  const apiCpp = path.join(base, 'FileReadApi.cpp');
  if (!fs.existsSync(spCpp)) {
    skipped('engine\\skymp is not checked out, so the engine\'s reader is not read here');
  } else {
    const a = fs.readFileSync(spCpp, 'utf8');
    yes('the engine has sp.readFileInBackground', fs.existsSync(apiCpp) && /FileReadApi::Register\(env, e\);/.test(a));
    yes('and answers it from TickImpl, before the tick event, at the menu and in the world',
        /void TickImpl\(Napi::Env env\)[\s\S]*?FileReadApi::DeliverFinished\(env\);[\s\S]{0,200}EventsApi::SendEvent\("tick"/.test(a));
  }
}

console.log('\n' + pass + ' passed, ' + fail + ' failed' + (skip ? ', ' + skip + ' skipped' : ''));
process.exitCode = fail ? 1 : 0;
