// test-1918-emote-page-close.js
//
// #1918, and #9529. The emote wheel's page closes it by sending __close, so
// the plugin's open follows, and the wheel holds the keyboard only while the
// page says it is drawn.
//
// WHAT WAS WRONG. #1918: the page defined thornswoodSetWheel,
// thornswoodSetRing and thornswoodHideWheel and never thornswoodEmotes, so a
// close by that name did nothing; the overlay stayed drawn or the plugin's
// open stayed true, and the next G shut a wheel nobody could see. #9529: the
// plugin took the keyboard as it asked the page to draw the wheel, so a page
// with no wheel kept the keyboard with nothing on screen, and a two-minute
// cap in the front was what gave it back.
//
// THE FIX. The page exposes window.thornswoodEmotes.close, and close sends
// __close, which the plugin answers with setOpen(false). The page says
// __shown once thornswoodSetWheel has drawn the wheel, and only then does
// the plugin claim the keyboard. Nothing takes the claim back on a clock.
//
// WHAT IS HELD HERE:
//   B. The page's close sends __close and hides nothing by itself.
//   C. The real page and the real plugin: G opens, the page's close shuts it
//      and the next G opens it again; 1 to 8 are the game's with it shut.
//   D. A page with no wheel: G leaves the keyboard with the game, and the
//      next G reaches the plugin.
//
// The pretend game in C and D is the same order as
// tests/test-1852-wheel-keys.js: the real page and the real plugin, wired so
// executeJavaScript runs in the page and sendMessage reaches browserMessage
// on the next frame.
//
// Read only.
'use strict';
const REPO_DIR = require('path').join(__dirname, '..');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const pluginPass = require('./fixtures/plugin-pass'); // front's whose-game check and the first tick, as the game does (#485)
const CR = String.fromCharCode(13);
function read(p) {
  return fs.readFileSync(path.isAbsolute(p) ? p : path.join(REPO_DIR, p), 'utf8').split(CR).join('');
}
const page = read(process.env.PAGE || path.join('game', 'ui', 'thornswood-emotes.js'));
const plugin = read(process.env.PLUGIN || path.join('game', 'plugins', 'thornswood-emotes.js'));
const serverAddress = JSON.parse(read(path.join('scripts', 'vps', 'vps.json'))).address;

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}

function between(src, a, b) {
  const i = src.indexOf(a);
  const j = i < 0 ? -1 : src.indexOf(b, i + a.length);
  return (i >= 0 && j >= 0) ? src.slice(i, j) : '';
}

function skipString(src, i) {
  const q = src[i];
  let j = i + 1;
  while (j < src.length) {
    if (src[j] === '\\') { j += 2; continue; }
    if (src[j] === q) { return j; }
    j++;
  }
  return src.length - 1;
}

function braceSlice(src, open) {
  let depth = 0;
  for (let i = open; i < src.length; i++) {
    const c = src[i];
    if (c === '"' || c === "'" || c === '`') { i = skipString(src, i); continue; }
    if (c === '/' && src[i + 1] === '/') {
      i = src.indexOf('\n', i);
      if (i < 0) { break; }
      continue;
    }
    if (c === '/' && src[i + 1] === '*') {
      i = src.indexOf('*/', i + 2);
      if (i < 0) { break; }
      i += 1;
      continue;
    }
    if (c === '{') { depth++; }
    else if (c === '}') {
      depth--;
      if (depth === 0) { return src.slice(open, i + 1); }
    }
  }
  return '';
}

function lastWindowAssign(src, name) {
  const a = 'window.' + name + ' =';
  const b = 'window.' + name + '=';
  return Math.max(src.lastIndexOf(a), src.lastIndexOf(b));
}

function objectText(src, from) {
  const eq = src.indexOf('=', from);
  if (eq < 0) { return ''; }
  let j = eq + 1;
  while (j < src.length && /\s/.test(src[j])) { j++; }
  if (src[j] === '{') { return braceSlice(src, j); }
  const ident = /^([A-Za-z_]\w*)/.exec(src.slice(j));
  if (!ident) { return ''; }
  const decl = new RegExp('(?:var|let|const)\\s+' + ident[1] + '\\s*=\\s*\\{');
  const m = decl.exec(src);
  if (!m) { return ''; }
  return braceSlice(src, src.indexOf('{', m.index));
}

// ======================================================== B. the page
const G = 34, ONE = 2;
const BROWSER = {
  1: { key: 'Escape', keyCode: 27 },
  34: { key: 'g', keyCode: 71 },
  2: { key: '1', keyCode: 49 }
};

function pageRig(sent) {
  const byId = {};
  const listeners = {};
  const d = {};
  function el(tag, id) {
    return {
      tagName: String(tag).toUpperCase(), id: id || '', className: '', style: {}, children: [],
      attrs: {}, own: {}, textContent: '', value: '', innerHTML: '', parentNode: null,
      appendChild(c) { this.children.push(c); c.parentNode = this; return c; },
      removeChild(c) { const i = this.children.indexOf(c); if (i >= 0) { this.children.splice(i, 1); } return c; },
      get firstChild() { return this.children[0] || null; },
      setAttribute(k, v) { this.attrs[k] = String(v); },
      getAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null; },
      addEventListener(t, fn) { (this.own[t] = this.own[t] || []).push(fn); },
      querySelectorAll() { return []; },
      focus() { d.activeElement = this; },
      blur() { if (d.activeElement === this) { d.activeElement = d.body; } }
    };
  }
  d.head = el('head'); d.documentElement = el('html'); d.body = el('body');
  d.activeElement = d.body;
  d.createElement = function (t) { return el(t); };
  d.createElementNS = function (ns, t) { return el(t); };
  d.getElementById = function (id) { return byId[id] || (byId[id] = el('div', id)); };
  d.addEventListener = function (t, fn) { (listeners[t] = listeners[t] || []).push(fn); };
  const win = { skyrimPlatform: { sendMessage(a, b) { sent.push([a, b]); } } };
  const box = { window: win, document: d, console: { log() { } } };
  vm.createContext(box);
  vm.runInContext(page, box);
  const host = d.body.children.filter(function (c) { return c.id === 'thornswood-wheel'; })[0] || null;
  return {
    box: box, doc: d, find: byId['thornswood-emote-find'],
    shown() { return !!host && String(host.className).indexOf('gone') === -1; },
    keydown(code) {
      const b = BROWSER[code];
      const ev = { key: b.key, keyCode: b.keyCode, repeat: false, target: d.activeElement,
                   defaultPrevented: false, preventDefault() { this.defaultPrevented = true; } };
      (listeners.keydown || []).forEach(function (fn) { fn(ev); });
      return ev;
    }
  };
}

{
  const sent = [];
  const p = pageRig(sent);
  const api = p.box.window.thornswoodEmotes;
  yes('B1 the page exposes window.thornswoodEmotes.close',
      !!api && typeof api.close === 'function');
  sent.length = 0;
  api.close();
  yes('B1 and close sends __close, so the plugin\'s open follows',
      sent.length === 1 && sent[0][0] === 'thornswood-emote' && sent[0][1] === '__close');
  const emoteObj = objectText(page, lastWindowAssign(page, 'thornswoodEmotes'));
  yes('B1 it does not hide the wheel by itself (that would leave open true)',
      /close:\s*function\s*\(\)\s*\{\s*say\('__close'\);\s*\}/.test(emoteObj) &&
      emoteObj.indexOf('thornswoodHideWheel') < 0 && emoteObj.indexOf('className') < 0);
}

// ======================================================== C. the page's close
function pluginRig(ini, w) {
  const handlers = {};
  const io = {
    readFileSync(file) {
      if (/Thornswood\.ini$/.test(file)) { return ini; }
      if (/skymp5-client-settings\.txt$/.test(file)) { return JSON.stringify({ 'server-ip': serverAddress }); }
      if (/thornswood-session\.txt$/.test(file)) { return String(Date.now()); }
      throw new Error('absent');
    },
    appendFileSync() { }, writeFileSync() { }
  };
  const T = {
    ready: true, isTyping: function () { return false; }, setTyping() { },
    claimFocus(who, on) {
      w.claims[who] = !!on;
      w.focus = Object.keys(w.claims).some(function (k) { return w.claims[k]; });
    },
    js(src) { vm.runInContext(src, w.page.box); return true; }
  };
  const actor = { getFormID: () => 0x14, isWeaponDrawn: () => false, sheatheWeapon() { },
                  getParentCell: () => null, getItemCount: () => 1 };
  const sp = {
    on(name, fn) { (handlers[name] = handlers[name] || []).push(fn); },
    printConsole() { },
    Game: { getPlayer: () => actor, getFormFromFile: () => null },
    Utility: { isInMenuMode: () => false },
    browser: { isFocused: () => w.focus },
    TESModPlatform: { setWeaponDrawnMode() { } },
    hooks: { sendAnimationEvent: { add() { } } },
    hooksStorage: require('./hook-scripts').newHooksStorage(),
    Debug: { notification() { }, sendAnimationEvent(pc, ev) { w.played.push(ev); } }
  };
  const box = { skyrimPlatform: sp, Thornswood: T, require: () => io, Date: Date, JSON: JSON, Math: Math, Number: Number };
  vm.createContext(box);
  pluginPass.load(box, plugin, { filename: 'thornswood-emotes.js' });
  return { T: T, emit(name, ev) { (handlers[name] || []).forEach(function (fn) { fn(ev); }); } };
}

function world() {
  const w = {
    focus: false, claims: {}, fingers: new Set(), buffer: [], snapWas: new Set(), held: new Set(),
    toBrowser: [], sent: [], told: [], pageHeard: [], gameHeard: [], played: []
  };
  w.page = pageRig(w.sent);
  const P = pluginRig('[Emotes]\n', w);
  w.T = P.T;
  w.finger = function (code, down) {
    if (down) { w.fingers.add(code); } else { w.fingers.delete(code); }
    w.buffer.push({ code: code, down: down });
  };
  w.frame = function () {
    const buf = w.buffer.splice(0);
    const codes = new Set(Array.from(w.fingers).concat(Array.from(w.snapWas)));
    codes.forEach(function (c) {
      const now = w.fingers.has(c);
      if (now === w.snapWas.has(c)) { return; }
      if (now) { w.snapWas.add(c); } else { w.snapWas.delete(c); }
      if (w.focus) { w.toBrowser.push({ code: c, down: now }); }
    });
    const listening = !w.focus;
    buf.forEach(function (ev) {
      let through;
      if (listening) {
        through = true;
        if (ev.down) { w.held.add(ev.code); } else { w.held.delete(ev.code); }
      } else {
        through = !ev.down && w.held.has(ev.code);
        if (through) { w.held.delete(ev.code); }
      }
      if (through) {
        w.gameHeard.push((ev.down ? 'down ' : 'up ') + ev.code);
        P.emit('buttonEvent', { device: 0, code: ev.code, isDown: ev.down, isUp: !ev.down,
                                isRepeating: false, isHeld: false, heldDuration: 0 });
      }
    });
    w.sent.splice(0).forEach(function (m) {
      w.told.push(m[1]);
      P.emit('browserMessage', { arguments: [m[0], m[1]] });
    });
    P.emit('update');
    w.toBrowser.splice(0).forEach(function (k) {
      w.pageHeard.push((k.down ? 'down ' : 'up ') + k.code);
      if (k.down) { w.page.keydown(k.code); }
    });
  };
  w.frames = function (n) { for (let i = 0; i < n; i++) { w.frame(); } };
  w.tap = function (code, held) {
    w.finger(code, true);
    w.frames(held || 4);
    w.finger(code, false);
    w.frames(3);
  };
  w.closes = function () { return w.told.filter(function (t) { return t === '__close'; }).length; };
  w.open = function () { return w.page.shown() && !!w.claims.wheel && w.focus; };
  w.shut = function () { return !w.page.shown() && !w.claims.wheel && !w.focus; };
  w.close = function () { w.page.box.window.thornswoodEmotes.close(); };
  return w;
}

{
  const w = world();
  w.frames(2);
  w.tap(G, 5);
  yes('C1 a tap of G opens the wheel and the wheel holds the keyboard', w.open());
  const before = w.played.slice();
  w.close();
  yes('C1 the page\'s close sends __close on the same path G and Escape use',
      w.sent.length === 1 && w.sent[0][0] === 'thornswood-emote' && w.sent[0][1] === '__close');
  w.frames(4);
  yes('C1 and the plugin sets open false, hides the wheel, and gives the keyboard back',
      w.shut() && w.closes() === 1 && w.played.length === before.length);
}

{
  const w = world();
  w.frames(2);
  w.tap(G, 5);
  const w2 = world();
  w2.frames(2);
  w2.tap(G, 5);
  w2.close();
  w2.frames(4);
  yes('C2 after the page\'s close the wheel is shut', w2.shut());
  w2.tap(G, 5);
  yes('C2 and the next G opens it again, because the plugin\'s open followed',
      w2.open());
}

{
  yes('C3 the plugin still answers __close by setting open false',
      /if \(what === '__close'\) \{[^}]*setOpen\(false\); return; \}/.test(plugin));
  yes('C3 and with the wheel shut 1 to 8 are left to the game: the plugin plays no slot on a key',
      !/digits\s*=\s*\[2, 3, 4, 5, 6, 7, 8, 9\]/.test(plugin) && !/playSlot\(pick/.test(plugin));
}

{
  // Djinn, 6 Oct: with the wheel shut, 1 to 8 are Skyrim's favourites
  // hotkeys. Pressing one equipped the favourite and played a slot as well.
  const w = world();
  w.frames(2);
  const before = w.played.slice();
  for (let code = ONE; code <= ONE + 7; code++) { w.tap(code, 4); }
  w.frames(4);
  yes('C4 with the wheel shut, 1 to 8 play no emote',
      w.played.length === before.length && w.shut());

  w.tap(G, 5);
  yes('C4 a tap of G opens the wheel', w.open());
  w.tap(ONE, 4);
  w.frames(6);
  yes('C4 and with the wheel open, 1 plays Wave, the first slot, and shuts the wheel',
      w.played.indexOf('IdleWave') >= 0 && w.shut());
}

// ======================================================== D. no wheel on the page
{
  const w = world();
  w.frames(2);
  delete w.page.box.window.thornswoodSetWheel;   // a page the wheel never reached
  w.tap(G, 5);
  yes('D1 with no wheel on the page, G leaves the keyboard with the game',
      !w.claims.wheel && !w.focus && !w.page.shown());
  yes('D1 and the plugin did not claim it before the page said __shown',
      w.told.indexOf('__shown') < 0);
  const heard = w.gameHeard.length;
  w.tap(G, 5);
  yes('D2 so the next G still reaches the plugin', w.gameHeard.length > heard && !w.focus);

  const v = world();
  v.frames(2);
  v.tap(G, 5);
  yes('D3 with the wheel on the page, the page says __shown and the claim follows it',
      v.told.indexOf('__shown') >= 0 && v.open());
}

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
