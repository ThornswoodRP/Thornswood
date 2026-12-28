// test-8932-world-off-screen.js
//
//     node game/tests/test-8932-world-off-screen.js
//
// WHY THIS EXISTS. Issue #8932. On 13 Dec a trade window ("Trading with
// ...") was still open over "Who are you today?", the character choice,
// with the other person's name tag above it. Every way out of the world
// closes the connection to the game server and brings the choice back
// through backToChoice, and the server closes a trade when a side goes
// offline, but the window's close is a message on the connection that had
// just gone. Nothing in the game took the world's windows down, and only the
// main menu path took the name tags down.
//
// What it checks, on the real thornswood-front.js:
//   1. backToChoice takes the world off the screen before anything else;
//   2. every place that closes the connection and leaves the world either
//      comes to backToChoice or to the main menu path that does;
//   3. worldOffScreen, run in a sandbox, closes every window in WORLD_WINDOWS
//      but the choice itself, the trade window among them, lets go of each
//      one's hold on the keyboard, destroys every name tag and empties the
//      list of them, and clears the character numbers, the marks over heads
//      and the needs bars;
//   4. the main menu path still takes the world down when this game does not
//      choose its character at the menu.

'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const repo = path.join(__dirname, '..', '..');
let pass = 0, fail = 0;
function yes(what, ok) {
  if (ok) { pass++; console.log('PASS  ' + what); } else { fail++; console.log('FAIL  ' + what); }
}

const front = fs.readFileSync(path.join(repo, 'game', 'plugins', 'thornswood-front.js'), 'utf8').split('\r').join('');

/* The source of one top level function of the plugin, by its name. */
function fn(name) {
  const start = front.indexOf('\n  function ' + name + '(');
  if (start < 0) { return ''; }
  const end = front.indexOf('\n  }\n', start);
  return end < 0 ? '' : front.slice(start + 1, end + 4);
}

function capCloses() {
  const start = front.indexOf('const WORLD_WINDOWS = {');
  if (start < 0) { return null; }
  const end = front.indexOf('\n  };', start);
  if (end < 0) { return null; }
  try { return new Function('return ' + front.slice(front.indexOf('{', start), end) + '\n};')(); } catch (e) { return null; }
}
const closes = capCloses();
yes('WORLD_WINDOWS reads from the front, the trade window in it', !!closes && closes.trade === 'thornswoodTrade');

// ---- 1. backToChoice ------------------------------------------------------------------
const back = fn('backToChoice');
yes('backToChoice reads from the front', back.length > 0);
yes('backToChoice takes the world off the screen first',
    /function backToChoice\(again\) \{\n    worldOffScreen\(\);/.test(back));

// ---- 2. every way out of the world comes to it ----------------------------------------
const ways = ['afkOut', 'sessionEnded', 'connectionDenied', 'switchLeave', 'loadRefused'];
ways.forEach(function (name) {
  const body = fn(name);
  yes(name + ' closes the connection and comes to backToChoice',
      body.includes('destroyClient()') && body.includes('backToChoice('));
});
const title = fn('returnedToTitle');
yes('returnedToTitle comes to backToChoice, or takes the world off the screen itself',
    title.includes('backToChoice(') && /\} else \{\n      worldOffScreen\(\);\n    \}/.test(title));
// Any other function that closes the connection and goes to the choice.
const named = new Set(ways.concat(['returnedToTitle']));
const strays = [];
const re = /\n  function ([A-Za-z0-9_]+)\(/g;
let m;
while ((m = re.exec(front))) {
  const body = fn(m[1]);
  if (!named.has(m[1]) && body.includes('destroyClient()') && body.includes('quitToMainMenu')) { strays.push(m[1]); }
}
yes('no other function closes the connection and quits to the menu on its own' +
    (strays.length ? ' (not: ' + strays.join(', ') + ')' : ''), strays.length === 0);

// ---- 3. worldOffScreen, run -----------------------------------------------------------
const off = fn('worldOffScreen');
yes('worldOffScreen reads from the front', off.length > 0);
if (off && closes) {
  const calls = [];
  const destroyed = [];
  const storage = { idTextNickname: { '1a2b': 7, '3c4d': 9 } };
  let numbers = 0, overhead = 0;
  const sandbox = {
    WORLD_WINDOWS: closes, calls: calls,
    T: { js: function (code) { calls.push('js ' + code); }, claimFocus: function (who, on) { calls.push('claim ' + who + ' ' + on); },
         placing: function (v) { calls.push('placing ' + v); } },
    sp: { storage: storage, destroyText: function (id) { destroyed.push(id); } },
    nameTags: function () { return storage.idTextNickname; },
    clearCharacterNumberTags: function () { numbers++; },
    clearOverhead: function () { overhead++; },
    log: function () {}
  };
  vm.runInNewContext(fn('closeWindows') + off + '\nworldOffScreen();', sandbox);
  const js = calls.filter(function (c) { return c.indexOf('js ') === 0; }).join('\n');
  const worldWindows = Object.keys(closes).filter(function (who) { return who !== 'select'; });
  const notClosed = worldWindows.filter(function (who) {
    return !js.includes('window.' + closes[who] + '.close()');
  });
  yes('every window of the world is closed' + (notClosed.length ? ' (not: ' + notClosed.join(', ') + ')' : ''),
      notClosed.length === 0);
  yes('  the trade window among them', js.includes('window.thornswoodTrade.close()'));
  yes('  and the character choice is left up', !js.includes('window.thornswoodSelect'));
  const held = worldWindows.filter(function (who) { return calls.indexOf('claim ' + who + ' false') < 0; });
  yes('each one lets go of the keyboard' + (held.length ? ' (not: ' + held.join(', ') + ')' : ''), held.length === 0);
  yes('  and the choice keeps its own hold', calls.indexOf('claim select false') < 0);
  yes('what they carried is let go of (#10727)', calls.indexOf('placing null') >= 0);
  yes('every name tag is destroyed', destroyed.sort().join(',') === '7,9');
  yes('  and the list of them is emptied', Object.keys(storage.idTextNickname).length === 0);
  yes('the character numbers and the marks over heads are cleared', numbers === 1 && overhead === 1);
  yes('the needs bars go', js.includes("getElementById('ts-hud')") && js.includes('oldNeeds.remove()'));
}

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
