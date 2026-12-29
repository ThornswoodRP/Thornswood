// test-our-key-menus.js
//
// A key of ours is ours alone: / opens the chat with a slash in it and no
// skill tree, a panel a person put on J or P opens with no game's journal or
// magic menu behind it, the look prompt's P asks and leaves Quick Magic shut,
// and Escape opens the Esc menu, once, and is Skyrim's after that.
//
// Patrick, 24 September: "when you press j to open your journal it only opens
// our journal and not the vanilla skyrim jounral in the background of our
// journal"; 27 September, "can we also make / pull up the text chat and enter
// slash and not the vanilla skyrims skill tree thingg"; on #1016, 28
// September: "Don't accept the flash make the game client change." Issues 957,
// 958 and 1016.
//
// WHAT THIS RUNS. The real text of thornswood-front.js: the focus arbiter, the
// Esc menu's block with the client's key list, the tab keys and the key
// handler. Under them is a pretend game:
//   - the game's menu opener has a press before any plugin hears it, and opens
//     its menu then, unless the client's list has that key under the name the
//     game gave the press and none of the menus named with it is up (the
//     fork's MenuOpenKeyBlocks::ShouldBlock);
//   - every menu the game ever opens is counted, so one that is shut again in
//     the same frame still fails;
//   - browser.setFocused(true) raises the Cursor Menu only when it is not up
//     already, and setFocused(false) lowers it only when focus raised it
//     (BrowserApiTilted.cpp in the fork); since #2384 the fork shows it again
//     when it closes under a focus that is still up (CursorFocus.h), so the
//     plugin never lowers and raises focus to get it back.
// The chat page's focusInput is run in a stand-in page, because the slash has
// to be typed the way React hears it.
//
// FRONT=<file> runs another copy of the plugin. Read only.
'use strict';
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..', '..');
function read(p) { return fs.readFileSync(p, 'utf8').replace(/\r/g, ''); }
const src = read(process.env.FRONT || path.join(ROOT, 'game', 'plugins', 'thornswood-front.js'));
const bridge = read(path.join(ROOT, 'game', 'ui', 'thornswood-bridge.js'));

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}
function cut(first, last, past) {
  const a = src.indexOf(first), b = a < 0 ? -1 : src.indexOf(last, a + first.length);
  yes('the plugin has ' + first.trim().slice(0, 60), a >= 0 && b >= 0);
  return a < 0 || b < 0 ? '' : src.slice(a, b + (past ? last.length : 0));
}
const names = require('../../tests/fixtures/front-keys.js')(src);
const looks = require('../../tests/fixtures/look-actions.js')(src);
const arbiter = cut('  const claims = {};', '  // ---------------------------------------------------------------- typing --');
const menuBlock = cut('  // >>> esc menu: begin >>>', '\n  function commandKeyPressed() {');
const command = cut('  function commandKeyPressed() {', '\n  }\n', true);
const tabs = cut('  let menuAvailableTabs = [];', '\n    return true;\n  }\n', true);
const inFront = cut('  function personInFront() {', '\n  }\n', true) + cut('  function openOn(who, tab) {', '\n  }\n', true);
const offered = cut('  const SETTINGS_OFFERED = ', '  })();\n', true);
const keys = cut("  sp.on('buttonEvent', guard('keys', (e) => {", '\n  }));\n', true);
const decls = (src.match(/^  (?:const|let) (?:[A-Z]+_)*KEY\b[^;\n]*;|^  const ESC = \d+;/gm) || []).join('\n');
yes('#2384: nothing lowers and raises focus to bring the cursor back',
    !/keepCursor|raised it again/.test(src) && !/setFocused\(false\);\s*sp\.browser\.setFocused\(true\)/.test(src));
yes('no menu of the game\'s is shut after it opened: the client keeps the key instead',
    !/JOURNAL_MENU|statsOnSlash|magicOnP/.test(src));

const ESC = 1, P = 25, J = 36, K = 37, B = 48, SLASH = 53;
const MENU_FOR = { 'Journal': 'Journal Menu', 'Quick Magic': 'MagicMenu', 'Quick Stats': 'StatsMenu', 'Pause': 'Journal Menu' };

function rig(opts) {
  opts = opts || {};
  const w = { t: 7000000, open: {}, opened: [], tasks: [], focus: false, byFocus: false, typed: [], said: [], threw: [],
              list: {}, calls: 0, panel: '', asked: [], held: {},
              controls: Object.assign({ 36: 'Journal', 1: 'Pause', 25: 'Quick Magic', 53: 'Quick Stats' }, opts.controls || {}) };
  const handlers = {};
  const CURSOR = 'Cursor Menu';
  (opts.menus || []).forEach(function (m) { w.open[m] = true; });
  function tell(what) { w.tasks.push(['browserMessage', { arguments: ['thornswood-front', what] }]); }
  const sp = {
    Game: { getPlayer: function () { return null; } },
    on: function (ev, fn) { (handlers[ev] = handlers[ev] || []).push(fn); },
    Ui: { isMenuOpen: function (n) { return !!w.open[n]; } },
    Utility: { isInMenuMode: function () { return Object.keys(w.open).some(function (n) { return n !== CURSOR; }); } },
    Input: { getMappedKey: function () { return -1; }, getNumKeysPressed: function () { return 0; },
             isKeyPressed: function (c) { return !!w.held[c]; } },
    setMenuOpenKeyBlocked: opts.oldClient ? undefined : function (control, code, on, except) {
      w.calls++;
      if (on) { w.list[control + ':' + code] = except.slice(); } else { delete w.list[control + ':' + code]; }
    },
    browser: {
      isFocused: function () { return w.focus; }, isVisible: function () { return true; }, setVisible: function () { },
      setFocused: function (v) {
        if (w.focus === !!v) { return; }
        w.focus = !!v;
        if (v) { if (!w.open[CURSOR]) { w.open[CURSOR] = true; w.byFocus = true; } }
        else if (w.byFocus) { delete w.open[CURSOR]; w.byFocus = false; }
      }
    }
  };
  const T = { ready: true, js: function (code) { new Function('window', code)(page); return true; } };
  const page = {
    thornswoodMenu: {
      open: function () { if (!w.panel) { w.panel = 'where they left it'; tell('menu:opened'); } },
      inFront: function (who, key) { page.thornswoodMenu.openTab(key); },
      openTab: function (key) { if (!w.panel) { tell('menu:opened'); } w.panel = key; }
    },
    thornswoodSkills: { open: function () { w.panel = 'creation'; } },
    skyrimPlatform: { sendMessage: function (who, what) { tell(what); } }
  };
  const guard = function (name, fn) {
    return function () { try { return fn.apply(null, arguments); } catch (e) { w.threw.push(name + ': ' + (e && e.stack || e)); } };
  };
  const api = new Function('sp', 'T', 'Date', 'guard', 'say', 'w',
    "'use strict';\nlet ini = " + JSON.stringify(opts.ini || '') + ';\n' + names.table + names.read + names.name + names.second + decls + '\n' +
    'let lookingAt = ' + JSON.stringify(opts.looking ? 'fixture' : '') + '; function nearList() { return { fixture: {} }; }\n' +
    'let OWN_NAME = true, skillsCreating = ' + !!opts.creating + ', keysSeen = 0, sawAnyKey = true;\n' +
    'function placingKey() { return false; } function log() { } function rememberKey() { } function settingsToPage() { } function returnFromHallWalk() { return false; } function giveUpPress() { return false; }\n' +
    'function lookVerb(v) { w.asked.push(v); return true; } function partyPress() { return lookVerb("party"); }\n' +
    ['deliver', 'rob', 'sleep', 'treat', 'apprentice', 'hairDye', 'contract', 'driver', 'merchant', 'furniture', 'arrange', 'mold',
     'repair', 'master', 'lock', 'treatSelf', 'preserve'].map(function (n) { return 'function ' + n + 'Press() { return false; }'; }).join(' ') +
    '\nfunction maneuverKeyPressed() { }\n' +
    'function wantTyping(on, fill) { w.typed.push([on, fill]); }\n' +
    looks.bindings + offered + arbiter + '\n' + inFront + tabs + menuBlock + '\n' + command + looks.press + keys +
    'return { claims: claims, applyFocus: applyFocus, ini: function (text) { ini = text; } };')(
    sp, T, { now: function () { return w.t; } }, guard, function (t) { w.said.push(String(t)); }, w);
  function fire(ev, data) { (handlers[ev] || []).forEach(function (fn) { fn(data); }); }
  w.frame = function (n) {
    for (let i = 0; i < (n || 1); i++) {
      w.t += 7;                       // 144 frames a second
      fire('update');
      api.applyFocus();
      w.tasks.splice(0).forEach(function (t) { fire(t[0], t[1]); });
    }
  };
  // What the game's own menu opener does with a press, before a plugin hears it.
  function opener(code) {
    const control = w.controls[code] || '', menu = MENU_FOR[control], except = w.list[control + ':' + code];
    if (!menu || (except && !except.some(function (m) { return !!w.open[m]; }))) { return; }
    if (w.open[menu]) { delete w.open[menu]; } else { w.open[menu] = true; w.opened.push(control); }
  }
  w.press = function (code) {
    if (w.focus) { return; }          // the page has the keyboard (DInputHook.cpp)
    opener(code);
    w.tasks.push(['buttonEvent', { code: code, userEventName: w.controls[code] || '', isDown: true, isUp: false }]);
    w.frame(3);
  };
  // Shift, Ctrl or Alt, held for as long as run takes.
  w.holding = function (code, run) {
    w.held[code] = true;
    w.tasks.push(['buttonEvent', { code: code, userEventName: '', isDown: true, isUp: false }]);
    w.frame(3);
    run();
    delete w.held[code];
    w.frame();
  };
  w.tell = function (what) { tell(what); w.frame(3); };
  w.ini = function (text) { api.ini(text); w.frame(); };
  w.ready = function (v) { T.ready = v; w.frame(); };
  w.claim = function (who, on) { api.claims[who] = on; w.frame(3); };
  w.takeCursor = function () { delete w.open[CURSOR]; w.byFocus = false; if (w.focus) { w.open[CURSOR] = true; w.byFocus = true; } };
  w.cursor = function () { return !!w.open[CURSOR]; };
  w.kept = function (code) { return Object.keys(w.list).some(function (k) { return k.split(':')[1] === String(code); }); };
  w.frame();
  if (!opts.noMenu) { ['menu:ready', 'menu:tabs party,journal,skills', 'menu:has 1'].forEach(tell); }
  w.frame(3);
  return w;
}
const ON_J_AND_P = 'MenuTab_journal_1 = 36\nMenuTab_party_1 = 25\nMenuTab_skills_2 = 37\n';

// --------------------------------------------------- 1. / is the chat's
{
  const w = rig();
  w.press(SLASH);
  yes('S1 / opens the chat with a slash in it', w.typed.length === 1 && w.typed[0][0] === true && w.typed[0][1] === '/');
  yes('S1 and the skill tree is never opened, not even for a frame', w.opened.length === 0);
  const inv = rig({ menus: ['InventoryMenu'] });
  inv.press(SLASH);
  yes('S2 over the inventory / is the game\'s: no chat, and the log says why',
      inv.typed.length === 0 && inv.opened.join() === 'Quick Stats' && inv.said.some(function (s) { return /\/ seen, but .* is open/.test(s); }));
  const moved = rig({ ini: 'CommandKey = 48\n' });
  moved.press(SLASH);
  yes('S3 with ours moved to B, / is the skill tree again', moved.opened.join() === 'Quick Stats' && moved.typed.length === 0);
  delete moved.open.StatsMenu;
  moved.press(B);
  yes('S3 and B opens the chat with the slash', moved.typed.length === 1 && moved.typed[0][1] === '/');
  const two = rig({ ini: 'CommandKey2 = 48\n' });
  two.press(B); two.press(SLASH);
  yes('S4 a second key beside / works, and / still does', two.typed.length === 2 && two.opened.length === 0);
  const chat = rig();
  chat.claim('chat', true); chat.focusOff = true;
  chat.press(SLASH);
  yes('S5 while the chat has the keyboard / is a letter', chat.typed.length === 0);
  const early = rig();
  early.ready(false);
  early.press(SLASH);
  yes('S6 with the overlays gone / is the skill tree', early.opened.join() === 'Quick Stats' && early.typed.length === 0);
  delete early.open.StatsMenu;
  early.ready(true);
  early.press(SLASH);
  yes('S6 and ours again once they are back', early.opened.length === 1 && early.typed.length === 1);
}

// ----------------------------------------------- 2. a panel's own key
{
  const none = rig();
  none.press(J);
  yes('P1 a fresh install has no panel on J: it opens Skyrim\'s journal', none.panel === '' && none.opened.join() === 'Journal');
  const w = rig({ ini: ON_J_AND_P });
  w.press(J);
  yes('P2 with Journal on J, J opens it, and Skyrim\'s book is never opened', w.panel === 'journal' && w.opened.length === 0);
  yes('P2 and the menu has the keyboard and a cursor', w.focus && w.cursor());
  w.panel = ''; w.tell('menu:closed');
  yes('P2 closing it gives both back', !w.focus && !w.cursor());
  w.press(P);
  yes('P3 P opens Party, and Quick Magic is never opened', w.panel === 'party' && w.opened.length === 0);
  w.panel = ''; w.tell('menu:closed');
  w.press(K);
  yes('P3 a tab\'s second key opens it too', w.panel === 'skills');
  yes('P3 nothing threw' + (w.threw[0] ? ': ' + w.threw[0] : ''), w.threw.length === 0);
  ['InventoryMenu', 'RaceSex Menu', 'Journal Menu', 'MapMenu'].forEach(function (m) {
    const o = rig({ ini: ON_J_AND_P, menus: [m] });
    o.press(P);
    yes('P4 over ' + m + ' P is the game\'s and opens nothing of ours', o.panel === '');
  });
  const shift = rig({ ini: 'MenuTab_journal_1 = ' + (1024 + J) + '\nMenuTab_party_1 = 25\n' });
  shift.holding(42, function () { shift.press(J); });
  yes('P5 a panel on Shift+J opens with Shift held, and Skyrim\'s journal is never opened', shift.panel === 'journal' && shift.opened.length === 0);
  shift.panel = ''; shift.tell('menu:closed');
  shift.press(J);
  yes('P5 plain J stays Skyrim\'s journal, once Shift is up', shift.panel === '' && shift.opened.join() === 'Journal');
  delete shift.open['Journal Menu'];
  shift.holding(54, function () { shift.press(P); });
  yes('P5 and Shift with a panel\'s plain key is Skyrim\'s', shift.panel === '' && shift.opened.join() === 'Journal,Quick Magic');
  const gone = rig({ ini: ON_J_AND_P });
  gone.tell('menu:tabs party');
  gone.press(J);
  yes('P6 a tab somebody no longer has leaves its key to Skyrim', gone.panel === '' && gone.opened.join() === 'Journal');
  const re = rig({ ini: ON_J_AND_P });
  re.controls = { 22: 'Journal', 1: 'Pause' };
  re.press(22);
  yes('P7 Skyrim\'s journal moved to another key is left alone there', re.opened.join() === 'Journal');
  const page = rig({ ini: ON_J_AND_P });
  page.tell('bridge is up');
  page.press(J);
  yes('P8 a page that reloads gives J back until the menu is in', page.panel === '' && page.opened.join() === 'Journal');
}

// ---------------------------------------------------- 3. the look prompt
{
  const w = rig({ looking: true });
  w.press(P);
  yes('L1 P on somebody in front of you asks them to the party, and Quick Magic is never opened',
      w.asked.join() === 'party' && w.opened.length === 0);
  const alone = rig();
  alone.press(P);
  yes('L2 with nobody in front P is Quick Magic', alone.asked.length === 0 && alone.opened.join() === 'Quick Magic');
}

// ------------------------------------------------------------- 4. Escape
{
  const w = rig();
  w.press(ESC);
  yes('E1 Escape opens the Esc menu and not Skyrim\'s', w.panel !== '' && w.opened.length === 0);
  w.panel = ''; w.tell('menu:escape'); w.tell('menu:closed');
  w.press(ESC);
  yes('E2 closed with Escape, the next Escape is Skyrim\'s System page', w.panel === '' && w.opened.join() === 'Pause');
  const bare = rig({ noMenu: true });
  bare.press(ESC);
  yes('E3 with no Esc menu Escape is Skyrim\'s', bare.opened.join() === 'Pause');
  const made = rig({ noMenu: true, creating: true });
  made.press(ESC);
  yes('E4 while a character is being made Escape opens the panel that makes it', made.panel === 'creation' && made.opened.length === 0);
}

// ----------------------------------------------------- 5. the client's list
{
  const w = rig({ ini: ON_J_AND_P });
  const calls = w.calls;
  w.frame(300);
  yes('K1 the client is told only when something changed', w.calls === calls);
  w.ini('MenuTab_party_1 = 25\n');
  yes('K2 a key taken off a panel goes back to Skyrim at once', !w.kept(J) && w.kept(P) && w.kept(SLASH));
  yes('K3 the wheel\'s two keys, and the four for the inventory and doors, are not on it: they are heard only there',
      !w.kept(15) && !w.kept(45) && !w.kept(22) && !w.kept(21));
  const old = rig({ oldClient: true });
  old.frame(20);
  yes('K4 a client without the list is said once, and nothing throws',
      old.said.filter(function (s) { return /could not keep our keys/.test(s); }).length === 1 && old.threw.length === 0);
}

// ----------------------------------------------------------- 6. the cursor
{
  const w = rig();
  w.claim('party', true);
  yes('C1 a claim gets the keyboard and a cursor', w.focus && w.cursor());
  w.takeCursor(); w.frame(3);
  yes('C2 a cursor something else takes comes back from the client, with focus never let go', w.focus && w.cursor());
  w.claim('party', false);
  yes('C3 the claim let go takes both down', !w.focus && !w.cursor());
}

// ------------------------------------------------------ 7. the slash, typed
{
  const w = src.slice(src.indexOf('  function wantTyping(on, prefill) {'));
  yes('T1 wantTyping hands what to type to the page\'s focusInput, both ways it asks',
      (w.slice(0, 3000).match(/focusInput\(' \+ fill \+ '\)/g) || []).length === 2);
  const a = bridge.indexOf('  function focusInput(prefill) {'), b = bridge.indexOf('\n  }\n', a);
  yes('T1 and the page has it', a >= 0 && b > a);
  function box(text) {
    const el = { innerText: text, focused: false, focus: function () { this.focused = true; } }, put = [];
    const doc = {
      documentElement: { classList: { contains: function () { return false; } } },
      execCommand: function (cmd, ui, v) { if (cmd === 'insertText') { put.push(v); el.innerText += v; } return true; }
    };
    const run = new Function('window', 'document', 'input', 'tell', 'unfade', 'startBeat', 'drawChatTabs', 'drawChannel', 'CHAT_GAME_MENU_CLASS',
      'var openedAt = 0, lastKey = 0;\n' + bridge.slice(a, b + 4) + '\nreturn focusInput;')(
      {}, doc, function () { return el; }, function () { }, function () { }, function () { }, function () { }, function () { }, 'thornswood-chat-game-menu');
    return { el: el, put: put, run: run };
  }
  const empty = box(''), half = box('half a line'), enter = box('');
  empty.run('/'); half.run('/'); enter.run();
  yes('T2 an empty box gets the slash, typed with insertText so React hears it', empty.el.focused && empty.put.join() === '/');
  yes('T3 a box with words in it is left as it is', half.put.length === 0);
  yes('T4 Enter, which asks for nothing, types nothing', enter.put.length === 0 && enter.el.focused);
}

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
