// test-social-keys.js
//
// The look prompt's keys, Y, H, L and P, work in the open world on somebody in
// front of you and stay out of the game's menus. The friend key was G until
// #529 moved it to Y.
//
// Djinn on dev, 24 September: "The party menu actually opens when hitting
// shift P during character creation while naming your character." The social
// keys had no guard in the plugin's key handler, unlike Enter, so a letter
// typed into the character creation name box, or pressed over the inventory or
// the map, acted on top of the game's menu.
//
// WHAT THIS RUNS. The real text of the key handler, of KEYBOARD_MENUS and of
// the key declarations, lifted out of thornswood-front.js, over a pretend game
// that says which menus are up. The handler's other neighbours (the mold key,
// the verbs, the page) are stand-ins that only record what they were asked to
// do. The keys that answer a request on screen are at the end. A key somebody
// put a page of the Esc menu on is test-our-key-menus.js's.
//
// Read only.
const REPO_DIR = require('path').join(__dirname, '..', '..'); // this harness is in game\tests\, the repository is two folders up
const fs = require('fs');
const path = require('path');
const SRC = process.env.FRONT ||
            path.join(REPO_DIR, 'game', 'plugins', 'thornswood-front.js');
const CR = String.fromCharCode(13);
const src = fs.readFileSync(SRC, 'utf8').split(CR).join('');

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}

function between(start, end) {
  const a = src.indexOf(start);
  if (a < 0) { return null; }
  const b = src.indexOf(end, a + start.length);
  return b < 0 ? null : src.slice(a, b);
}

const KEYS_OPEN = "  sp.on('buttonEvent', guard('keys', (e) => {";
const SHUT = '\n  }));\n';
const ka = src.indexOf(KEYS_OPEN);
const kb = ka < 0 ? -1 : src.indexOf(SHUT, ka);
const actionPieces = require('../../tests/fixtures/look-actions')(src);
const names = require('../../tests/fixtures/front-keys.js')(src);
const keys = (ka >= 0 && kb >= 0) ? src.slice(ka, kb + SHUT.length) : null;
const menus = between('  const KEYBOARD_MENUS = [', '\n  ];');

yes('the key handler is in the plugin', keys !== null);
yes('the list of menus that take the keyboard is in the plugin', menus !== null);
yes('the character creation screen is on that list', !!menus && menus.indexOf("'RaceSex Menu'") >= 0);

/*
  The keys as the plugin declares them: every `const ..._KEY` and ESC at the
  top of its scope, in its order, read through the plugin's own iniNumber from
  a Thornswood.ini that is empty unless a case gives it lines. Read from the
  plugin rather than typed here (#1652): a typed copy kept the friend key on G
  after #529 moved it to Y, so the harness pressed a key the plugin no longer
  reads.
*/
const KEY_DECLS = (src.match(/^  (?:const|let) (?:[A-Z]+_)*KEY\b[^;\n]*;|^  const ESC = \d+;/gm) || []).join('\n');
function keyPrelude(iniText) {
  return 'let ini = ' + JSON.stringify(iniText || '') + ';\n' + names.table + names.read + names.name + names.second + KEY_DECLS + '\n';
}
yes('the plugin declares its keys', KEY_DECLS !== '');
const KEY = new Function('T', keyPrelude('') + 'return { ' +
  (KEY_DECLS.match(/(?:const|let) \w+/g) || []).map(function (d) { d = d.replace(/^(?:const|let) /, ''); return d + ': ' + d; }).join(', ') + ' };')({});

const LOOK = new Function(actionPieces.bindings + 'return LOOK_ACTIONS;')();
const Y = LOOK.Friend, H = LOOK.Trade, L = LOOK.Mute, P = LOOK.Invite;
yes('the plugin declares every key the handler reads', !!keys &&
    (keys.match(/\b(?:[A-Z]+_)*KEY\b|\bESC\b/g) || []).every(function (k) { return typeof KEY[k] === 'number'; }));
yes('and the four social keys are Y, H, L and P', [Y, H, L, P].join() === '21,35,38,25');

function rig(opts) {
  opts = opts || {};
  const w = { open: {}, js: [], verbs: [], logs: [], threw: [], handlers: {} };
  (opts.menus || []).forEach(function (m) { w.open[m] = true; });
  const claims = Object.assign({}, opts.claims || {});
  const sp = {
    on: function (ev, fn) { (w.handlers[ev] = w.handlers[ev] || []).push(fn); },
    Ui: { isMenuOpen: function (n) { return !!w.open[n]; } }
  };
  const T = {
    ready: true,
    js: function (s) { w.js.push(s); return true; },
    hasFocus: function (who) { return !!claims[who]; }
  };
  const guard = function (name, fn) {
    return function () {
      try { return fn.apply(null, arguments); }
      catch (err) { w.threw.push(name + ': ' + err); return undefined; }
    };
  };
  const prelude =
    actionPieces.bindings + actionPieces.press + '\n' +
    'let keysSeen = 0, sawAnyKey = true;\n' +
    // between() keeps its start marker, so this is the declaration itself.
    menus + '\n  ];\n' +
    keyPrelude('') +
    'function rememberKey() { }\n' +
    'function wantTyping() { }\n' +
    'function moldPress() { return false; }\nfunction masterPress() { return false; }\n' +
    // The sleep key is the mold's, on a person inside a building you hold
    // (#1603), and nobody here holds one.
    'function placingKey() { return false; }\n' +
    'function sleepPress() { return false; }\n' +
    // The same key in the inventory (#1384); no inventory is open here.
    'function repairPress() { return false; }\n' +
    'function furniturePress() { return false; }\n' +
    'function arrangePress() { return false; }\n' +
    // The board, ride and merchant presses (#1430, #1394) answer only the
    // game's Activate event, and the lock key (#1472) only X; none of the
    // presses here is either. Each has its own harness.
    // Hand over the letter (#1595) answers only Activate on somebody you
    // carry a letter for; test-1595-deliver.js has what it does.
    'function deliverPress() { return false; }\n' +
    'function robPress() { return false; }\n' +
    'function returnFromHallWalk() { return false; } function giveUpPress() { return false; }\n' +
    'function boxPress() { return false; }\n' +
    'function boardPress() { return false; }\n' +
    'function driverPress() { return false; }\n' +
    'function merchantPress() { return false; }\n' +
    'function lockPress() { return false; }\n' +
    // Tend their wounds (#1383), X on a hurt person, and Tend your wounds,
    // H in the inventory. Nobody is looked at and no inventory is open
    // here; test-1383-treatments.js has what they do.
    'function treatPress() { return false; }\nfunction treatSelfPress() { return false; }\n' +
    // Salt or smoke your food (#3163), Y in the inventory. No inventory is
    // open here; test-3163-spoilage.js has what it does.
    'function preservePress() { return false; }\n' +
    // A warrior's maneuver key (#1386), 9, which nothing here presses.
    'function maneuverKeyPressed() { }\n' +
    // K on a person a Master could take on (#1634), asked ahead of K; nobody
    // is looked at here. test-1634-apprentice-gui.js has what it does.
    'function apprenticePress() { return false; }\n' +
    // K on a person while you carry a hair dye (#2675), asked after it; nobody
    // is looked at here. test-2675-hair-dye-wiring.js has what it does.
    'function hairDyePress() { return false; }\n' +
    // K on anybody else writes a contract with them (#4561), asked after the
    // two above; nobody is looked at here. test-4561-contracts.js has what
    // it does.
    'function contractPress() { return false; }\n' +
    'function commandKeyPressed() { }\n' +
    'function creationPress() { return false; }\n' +
    'function busyMenuOpen() { for (const n of KEYBOARD_MENUS) { if (sp.Ui.isMenuOpen(n)) { return n; } } return ""; }\n' +
    'let lookingAt = ' + JSON.stringify(opts.nobody ? '' : 'fixture') + '; function nearList(){return {fixture:{}};}\n' +
    'function anyClaim(){return Object.keys(claims).some(k=>claims[k]);}\n' +
    'function busyMenuOpenNow(except){return KEYBOARD_MENUS.find(n=>n!==except&&sp.Ui.isMenuOpen(n))||"";}\n' +
    'function lookVerb(v) { verbs.push(v); return true; }\n' +
    // The ask itself is test-1629-party-gui.js's.
    'function partyPress() { return lookVerb("party"); }\n';
  new Function('sp', 'T', 'claims', 'say', 'guard', 'verbs', prelude + keys)(
    sp, T, claims, function (t) { w.logs.push(String(t)); }, guard, w.verbs);
  w.press = function (code) {
    (w.handlers.buttonEvent || []).forEach(function (f) { f({ code: code, isDown: true, isUp: false }); });
  };
  return w;
}

if (keys !== null && menus !== null) {
  const all = function (w) { [P, Y, H, L].forEach(w.press); return w; };
  const quiet = function (w) { return w.verbs.length === 0 && w.js.length === 0 && w.threw.length === 0; };
  // THE BUG. Typing a name at character creation, and the game's other menus.
  ['RaceSex Menu', 'InventoryMenu', 'MapMenu', 'ContainerMenu', 'Dialogue Menu', 'Console', 'Journal Menu', 'MagicMenu'].forEach(function (m) {
    const w = all(rig({ menus: [m] }));
    yes('S1 over ' + m + ' none of the four opens a panel or asks the server' + (w.threw.length ? ' (' + w.threw[0] + ')' : ''), quiet(w));
  });
  // The open world, which is where they are for.
  {
    const w = all(rig());
    yes('S2 in the world P, Y, H and L ask for party, friend, trade and mute (' + (w.threw[0] || w.verbs.join()) + ')',
        w.verbs.join() === 'party,friend,trade,mute' && w.threw.length === 0);
  }
  {
    const w = all(rig({ nobody: true }));
    yes('S3 with nobody in front of you none of them does anything', quiet(w));
  }
  // A panel of ours or the chat box has the keyboard: every letter is typing.
  ['chat', 'menu', 'trade'].forEach(function (who) {
    const claims = {}; claims[who] = true;
    const w = all(rig({ claims: claims }));
    yes('S4 while ' + who + ' has the keyboard none of them fires', quiet(w));
  });
}

console.log('');
// Native response controls operate on the ID reported by the visible HUD.
{
  const begin = "  sp.on('buttonEvent', guard('request answer keys', (e) => {";
  const bind = between(begin, SHUT);
  const received = [];
  const id = 'a'.repeat(32);
  const shown = { id, ready: true, focused: false, visible: true, claimed: false, manual: false, menu: '' };
  let press;
  if (bind) {
    const sp = {
      on(event, fn) { press = fn; },
      browser: { isFocused: () => shown.focused, isVisible: () => shown.visible }
    };
    const T = {
      get ready() { return shown.ready; },
      js(code) {
        new Function('window', code)({ thornswoodParty: { answerPrompt(verb, id) { received.push([verb, id]); } } });
      }
    };
    const load = new Function('sp', 'T', 'guard', 'anyClaim', 'busyMenuOpenNow',
      keyPrelude('') + "let shownPartyRequest = '', manualFocusSince = 0;\n" + bind + SHUT +
      'return (id, manual) => { shownPartyRequest = id; manualFocusSince = manual; };');
    const report = load(sp, T, (_, f) => f, () => shown.claimed, () => shown.menu);
    const hit = (code, settings = {}) => {
      report(shown.id, shown.manual);
      press(Object.assign({ code, device: 0, isDown: true, isUp: false }, settings));
    };
    hit(KEY.ACCEPT_REQUEST_KEY);
    shown.id = 'b'.repeat(32);
    hit(KEY.REFUSE_REQUEST_KEY);
    yes('native Page up and Page down send the exact displayed IDs without browser focus',
        JSON.stringify(received) === JSON.stringify([['yes', id], ['no', shown.id]]));
    received.length = 0;
    hit(KEY.ACCEPT_REQUEST_KEY, { isHeld: true });
    hit(KEY.REFUSE_REQUEST_KEY, { isRepeating: true });
    hit(KEY.ACCEPT_REQUEST_KEY, { isUp: true });
    hit(KEY.ACCEPT_REQUEST_KEY, { device: 2 });
    hit(P);
    yes('repeat, release, gamepad and unrelated events cannot send an answer', received.length === 0);
    for (const [key, blocked] of Object.entries({ ready: false, visible: false, focused: true, claimed: true,
      manual: true, menu: 'InventoryMenu', id: '' })) {
      const previous = shown[key]; shown[key] = blocked; hit(KEY.ACCEPT_REQUEST_KEY); shown[key] = previous;
      yes('native answer stays idle while ' + key + ' is blocked', received.length === 0);
    }
  }
  yes('the real plugin installs a native button event for request answers', typeof press === 'function');
}

console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
