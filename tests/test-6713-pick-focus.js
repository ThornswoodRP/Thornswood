// test-6713-pick-focus.js
//
//     node .\tests\test-6713-pick-focus.js
//
// A panel keeps the focus while the pick is said again (#6713).
//
// F7's buttons were hard to click and the Settings slider would not move.
// A tester's main game on 28 Nov 2026 (session de13a838, read with the gate's
// Read-SessionLogs) showed why, line for line: keepSayingChoice said the pick
// again every two seconds until the world loaded (gone since #8178; the page
// still says it until it is heard), each one came back to
// menuChose, and menuChose lowered the browser focus itself. With the K
// panel holding the keyboard in the creation hall, "browser: focus let go"
// came in the same millisecond as each "menu: chosen profile", the Cursor
// Menu closed 15 ms later and the arbiter raised the focus again 2 ms after
// that. In that gap the platform hands the page no mouse up and no move, so
// a click or a slider drag across it was lost.
//
// The front's focus arbiter (claims, applyFocus, claimFocus) and menuChose
// are lifted out of thornswood-front.js and run in a vm with a stand-in
// browser that counts every setFocused:
//
//   - a pick said again while Settings (or help, or K) holds a claim leaves
//     the focus up and never lowers it, not even for a frame;
//   - the first pick, with the choice's own claim, lowers the focus;
//   - a pick that arrives with the focus up and nothing claiming it (the
//     focus the platform gives the page at the start) lowers it;
//   - menuChose puts the focus only through applyFocus, never by hand.
//
// Read only. Nothing connects to anything.
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const CR = String.fromCharCode(13);
const ROOT = path.join(__dirname, '..');
const front = fs.readFileSync(path.join(ROOT, 'game/plugins/thornswood-front.js'), 'utf8').split(CR).join('');

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}
function done() {
  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  process.exitCode = fail ? 1 : 0;
}

// Text from a line that starts with head to the brace that closes it.
function lift(text, head) {
  const a = text.indexOf(head);
  if (a < 0) return null;
  const open = text.indexOf('{', a);
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    if (text[i] === '{') depth++;
    else if (text[i] === '}') { depth--; if (depth === 0) return text.slice(a, i + 1); }
  }
  return null;
}

// The arbiter: from the claims to the end of manualFocusHeld, which holds
// anyClaim, raceMenuOpen, interrupted and applyFocus with what they read.
const ARB_HEAD = '  const claims = {};';
const ARB_TAIL = '  function manualFocusHeld() {';
const aa = front.indexOf(ARB_HEAD);
const ab = front.indexOf(ARB_TAIL, aa);
const held = ab > 0 ? lift(front.slice(ab), ARB_TAIL) : null;
const claimFocus = lift(front, '  T.claimFocus = function (who, on) {');
// Your own name over your head follows the claims (#9832).
const ownName = lift(front, '  function ownNameToClient() {');
const menuChose = lift(front, '  function menuChose(id) {');
yes('the focus arbiter, claimFocus and menuChose are in thornswood-front.js where this expects them',
  aa >= 0 && ab > aa && !!held && !!claimFocus && !!menuChose);
if (!(aa >= 0 && ab > aa && held && claimFocus && menuChose)) { done(); return; }

const arbiter = front.slice(aa, ab) + held;

// The stand-in game: one browser whose focus is a flag, every setFocused
// written down, no menu open, and a clock of its own.
function world() {
  const G = {
    focused: false,
    calls: [],
    lines: [],
    now: 1000000,
    menus: {},
  };
  const sp = {
    browser: {
      isFocused: () => G.focused,
      setFocused: (v) => { G.calls.push(!!v); G.focused = !!v; },
      isVisible: () => true,
      setVisible: () => { },
    },
    Ui: { isMenuOpen: (n) => !!G.menus[n] },
    Utility: { isInMenuMode: () => false },
    Input: { getNumKeysPressed: () => 0 },
    storage: require('./fixtures/engine-storage')(),
  };
  const T = { js: () => { } };
  const ctx = {
    sp, T, G,
    Date: { now: () => G.now },
    Math, JSON, Number, String, Object, Array, Error,
    require: (m) => (m === 'fs'
      ? { writeFileSync: () => { G.writes = (G.writes || 0) + 1; }, unlinkSync: () => { } }
      : require(m)),
    log: function () { G.lines.push(Array.prototype.join.call(arguments, ' ')); },
    say: function (s) { G.lines.push(String(s)); },
    setMenuPhase: () => { },
    pickedAgain: () => { },
    relogAs: () => { },
    PROFILE: 0, CHOICE_FILE: 'choice',
    menuChosenId: 0, menuChosenAt: 0, menuGiveUpTold: false,
    menuAgain: null, lineId: 0, lineSince: 0,
  };
  vm.createContext(ctx);
  vm.runInContext('let OWN_NAME = true;\n' + arbiter + '\n' + ownName + '\n' + claimFocus + '\n' + menuChose +
    '\nG.menuChose = menuChose; G.claims = claims;', ctx);
  G.run = (code) => vm.runInContext(code, ctx);
  return G;
}

{
  const G = world();
  G.menuChose(123); G.menuChose(123);
  yes('a repeated choice writes only one request for a join pass', G.writes === 1);
  yes('the page is retained even before the acknowledgement can return',
    G.run('!!T.selectionPage'));
  G.run('menuChosenId = 0'); // watchChoice has already seen the world.
  G.menuChose(123);
  yes('a late browser retry after arrival does not issue a second pass', G.writes === 1);
  G.menuChose(234);
  yes('a different character still needs a new pass', G.writes === 2);
}
// 1. The pick said again, every two seconds, while a panel holds the keyboard.
for (const who of ['settings', 'help', 'skills']) {
  const G = world();
  G.focused = true;                                  // the choice page had it
  G.run("T.claimFocus('select', true)");
  G.menuChose(1356313616);                           // the pick
  yes('the first pick lowers the focus the choice held (' + who + ' run)',
    G.focused === false && G.calls.indexOf(false) >= 0);
  G.run('T.claimFocus(' + JSON.stringify(who) + ', true)');   // the panel opens
  yes(who + ' takes the focus when it opens', G.focused === true);
  G.calls.length = 0;
  for (let n = 0; n < 45; n++) {                      // ninety seconds of resends
    G.now += 2000;
    G.menuChose(1356313616);
  }
  yes('45 resends of the pick with ' + who + ' open never lower the focus (setFocused calls: ' +
    JSON.stringify(G.calls) + ')', G.focused === true && G.calls.indexOf(false) < 0);
  G.run('T.claimFocus(' + JSON.stringify(who) + ', false)');  // the panel closes
  yes('closing ' + who + ' after them gives the focus back to the game', G.focused === false);
}

// 2. A pick with the focus up and nothing here claiming it: the focus the
// platform gives the page at the start, before the choice is claimed.
(function () {
  const G = world();
  G.focused = true;
  G.menuChose(42);
  yes('a pick with the focus up and no claim lowers it', G.focused === false);
})();

// 3. A pick said again with nothing open leaves the focus down and does not
// flap it.
(function () {
  const G = world();
  G.menuChose(42);
  G.calls.length = 0;
  for (let n = 0; n < 5; n++) { G.now += 2000; G.menuChose(42); }
  yes('resends with nothing open touch nothing (calls: ' + JSON.stringify(G.calls) + ')',
    G.focused === false && G.calls.every((v) => v === false));
})();

// 4. In the text: menuChose puts the focus only through the arbiter.
yes('menuChose never calls sp.browser.setFocused itself',
  !/sp\.browser\.setFocused/.test(menuChose));
yes('menuChose releases the choice\'s claim and then asks applyFocus',
  /T\.claimFocus\('select', false\);\s*applyFocus\(\);/.test(menuChose));

done();
