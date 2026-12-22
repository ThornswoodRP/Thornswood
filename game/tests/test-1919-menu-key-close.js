// test-1919-menu-key-close.js
//
// A panel's own key closes it as well as opens it, heard by the page (#1919).
//
// While a panel holds the keyboard the fork hands the game no key down
// (#898), so the front hears nothing and the press that opened the panel did
// nothing when it came again: P on Party, K on the character panel, J on the
// journal (#530) and G on the emote wheel (#1852). The page hears its keys
// itself. Every panel is a tab of the Esc menu now, and any tab can have a
// key, two of them, with Shift, Ctrl or Alt (Settings, Panel keys).
//
// What runs: the real bridge, the real menu and the real Settings together, in
// a stand-in document that dispatches a key the way a browser does.
//
//   A. The key of the tab on the screen closes the menu, and tells the front.
//      A repeat, the key with something held that is not part of it, another
//      letter, the key coming up and the key typed into a box do not.
//   B. Another tab's key goes to that tab. The second key and a rebind work.
//
// Read only.
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const ROOT = path.join(__dirname, '..', '..');
const CR = String.fromCharCode(13);
function read(p) {
  return fs.readFileSync(path.isAbsolute(p) ? p : path.join(ROOT, p), 'utf8').split(CR).join('');
}
const bridgeSrc = read(path.join('game', 'ui', 'thornswood-bridge.js'));
const menuSrc = require('../../tests/fixtures/esc-menu.js').source();
const settingsSrc = read(path.join('game', 'ui', 'thornswood-settings.js'));

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}
function attempt(what, fn) {
  try { fn(); } catch (e) { yes(what + ' ran without throwing (' + (e && e.stack || e) + ')', false); }
}

// ------------------------------------------------------- the stand-in page
/*
  The stand-in game/tests/test-1917-panel-keys.js uses: nodes with a parent,
  listeners kept by phase, and a dispatch in the browser's order. Markup
  written with innerHTML becomes child nodes, found again by id, tag, class
  or attribute.
*/
function makePage() {
  const ids = {};
  const pg = { told: [], sent: [], loading: '', listeners: [] };

  function unesc(s) {
    return String(s).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
  }
  function Node(tag) {
    const n = {
      nodeType: 1, tagName: String(tag || 'div').toUpperCase(), attrs: {}, children: [], kids: [],
      parentNode: null, style: {}, textContent: '', value: '', disabled: false, onclick: null,
      isContentEditable: false, _id: '', _class: '', _html: '', _ls: [],
      appendChild(c) {
        if (c.parentNode) { c.parentNode.removeChild(c); }
        c.parentNode = this; this.children.push(c); return c;
      },
      removeChild(c) {
        const i = this.children.indexOf(c);
        if (i >= 0) { this.children.splice(i, 1); c.parentNode = null; }
        return c;
      },
      insertBefore(c) { return this.appendChild(c); },
      getAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null; },
      getAttributeNames() { return Object.keys(this.attrs); },
      setAttribute(k, v) { this.attrs[k] = String(v); if (k === 'id') { this.id = v; } if (k === 'class') { this.className = v; } },
      removeAttribute(k) { delete this.attrs[k]; },
      hasAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attrs, k); },
      addEventListener(type, fn, opt) {
        const rec = { type: type, fn: fn, capture: opt === true || !!(opt && opt.capture), page: pg.loading, heard: 0, node: this };
        this._ls.push(rec); pg.listeners.push(rec);
      },
      removeEventListener(type, fn) { this._ls = this._ls.filter(function (l) { return !(l.type === type && l.fn === fn); }); },
      focus() { doc.activeElement = this; },
      blur() { if (doc.activeElement === this) { doc.activeElement = doc.body; } },
      select() { }, click() { if (this.onclick) { this.onclick({ currentTarget: this, target: this }); } },
      scrollIntoView() { }, scrollTo() { },
      getBoundingClientRect() { return { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 }; },
      contains(o) { while (o) { if (o === this) { return true; } o = o.parentNode; } return false; },
      closest(sel) { const t = matcher(sel); let o = this; while (o && o.nodeType === 1) { if (t(o)) { return o; } o = o.parentNode; } return null; },
      querySelectorAll(sel) {
        const tests = String(sel).split(',').map(function (s) { return matcher(s.trim()); });
        const out = [];
        (function walk(list) {
          list.forEach(function (k) {
            if (tests.some(function (t) { return t(k); })) { out.push(k); }
            walk(k.kids.concat(k.children));
          });
        })(this.kids.concat(this.children));
        return out;
      },
      querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
    };
    Object.defineProperty(n, 'id', {
      get() { return this._id; },
      set(v) { this._id = String(v); this.attrs.id = this._id; if (this._id) { ids[this._id] = this; } }
    });
    Object.defineProperty(n, 'className', {
      get() { return this._class; },
      set(v) { this._class = String(v); }
    });
    Object.defineProperty(n, 'classList', {
      get() {
        const self = this;
        function list() { return self._class.split(/\s+/).filter(Boolean); }
        return {
          add() { const l = list(); Array.prototype.forEach.call(arguments, function (c) { if (l.indexOf(c) < 0) { l.push(c); } }); self._class = l.join(' '); },
          remove() { const out = Array.prototype.slice.call(arguments); self._class = list().filter(function (c) { return out.indexOf(c) < 0; }).join(' '); },
          contains(c) { return list().indexOf(c) >= 0; },
          toggle(c, on) { const has = list().indexOf(c) >= 0; const want = on === undefined ? !has : !!on; if (want) { this.add(c); } else { this.remove(c); } return want; }
        };
      }
    });
    Object.defineProperty(n, 'childNodes', { get() { return this.kids.concat(this.children); } });
    Object.defineProperty(n, 'firstChild', { get() { return this.childNodes[0] || null; } });
    Object.defineProperty(n, 'innerHTML', {
      get() { return this._html; },
      set(h) {
        this._html = String(h);
        this.children.forEach(function (c) { c.parentNode = null; });
        this.children = [];
        const self = this;
        this.kids = parse(this._html);
        this.kids.forEach(function (k) { k.parentNode = self; });
      }
    });
    return n;
  }
  function matcher(sel) {
    const last = String(sel).trim().split(/\s+/).pop();
    const m = /^([a-z0-9]*)(?:#([\w-]+))?((?:\.[\w-]+)*)(?:\[([\w-]+)(?:="([^"]*)")?\])?$/i.exec(last);
    if (!m) { return function () { return false; }; }
    const classes = m[3] ? m[3].split('.').filter(Boolean) : [];
    return function (el) {
      if (el.nodeType !== 1) { return false; }
      if (m[1] && el.tagName !== m[1].toUpperCase()) { return false; }
      if (m[2] && el.id !== m[2]) { return false; }
      const have = String(el.className).split(/\s+/);
      if (classes.some(function (c) { return have.indexOf(c) < 0; })) { return false; }
      if (m[4] && !el.hasAttribute(m[4])) { return false; }
      if (m[4] && m[5] !== undefined && el.getAttribute(m[4]) !== m[5]) { return false; }
      return true;
    };
  }
  const VOID = ['input', 'br', 'img', 'hr', 'meta', 'link', 'source', 'wbr', 'col'];
  function parse(html) {
    const out = [];
    const open = [];
    const tag = /<(\/?)([a-z0-9]+)((?:\s+[a-z-]+(?:="[^"]*")?)*)\s*(\/?)>/gi;
    let m;
    while ((m = tag.exec(html))) {
      const name = m[2].toLowerCase();
      if (m[1]) {
        for (let i = open.length - 1; i >= 0; i--) {
          if (open[i].tagName === name.toUpperCase()) { open.length = i; break; }
        }
        continue;
      }
      const el = Node(name);
      const attr = /([a-z-]+)(?:="([^"]*)")?/gi;
      let a;
      while ((a = attr.exec(m[3]))) { el.attrs[a[1]] = a[2] == null ? '' : unesc(a[2]); }
      if (el.attrs.id) { el.id = el.attrs.id; }
      el.className = el.attrs['class'] || '';
      const up = open[open.length - 1];
      if (up) { el.parentNode = up; up.kids.push(el); } else { out.push(el); }
      if (!m[4] && VOID.indexOf(name) < 0) { open.push(el); }
    }
    return out;
  }

  const win = {
    skyrimPlatform: { sendMessage(to, what) { pg.told.push(to + ' ' + what); } },
    thornswoodNet: { say(line) { pg.sent.push(line); return true; } },
    innerWidth: 1920, innerHeight: 1080, devicePixelRatio: 1,
    setTimeout() { return 1; }, clearTimeout() { }, setInterval() { return 1; }, clearInterval() { },
    requestAnimationFrame() { return 1; },
    MutationObserver: function () { this.observe = function () { }; this.disconnect = function () { }; },
    getComputedStyle() { return {}; },
    localStorage: { getItem() { return null; }, setItem() { }, removeItem() { } },
    console: { log() { }, warn() { }, error() { } },
    _ls: [], nodeType: 9,
    addEventListener(type, fn, opt) {
      const rec = { type: type, fn: fn, capture: opt === true || !!(opt && opt.capture), page: pg.loading, heard: 0, node: win };
      win._ls.push(rec); pg.listeners.push(rec);
    },
    removeEventListener(type, fn) { win._ls = win._ls.filter(function (l) { return !(l.type === type && l.fn === fn); }); }
  };
  win.window = win;
  const html = Node('html');
  const doc = Node('#document');
  doc.nodeType = 9;
  doc.documentElement = html;
  doc.head = Node('head');
  doc.body = Node('body');
  html.appendChild(doc.head);
  html.appendChild(doc.body);
  html.parentNode = doc;
  doc.readyState = 'complete';
  doc.activeElement = doc.body;
  doc.createElement = function (t) { return Node(t); };
  doc.createTextNode = function (t) { const n = Node('#text'); n.nodeType = 3; n.textContent = String(t); return n; };
  doc.getElementById = function (id) {
    const n = ids[id];
    if (!n) { return null; }
    let o = n;
    while (o && o !== doc) { o = o.parentNode; }
    return o === doc ? n : null;
  };
  doc.querySelector = function (sel) { return html.querySelector(sel); };
  doc.querySelectorAll = function (sel) { return html.querySelectorAll(sel); };
  doc.execCommand = function () { return true; };
  win.document = doc;

  // skymp's chat: a box inside React's root, with its own key listener.
  const reactRoot = Node('div');
  reactRoot.id = 'root';
  doc.body.appendChild(reactRoot);
  const chatBox = Node('span');
  chatBox.id = 'chatInput';
  chatBox.isContentEditable = true;
  reactRoot.appendChild(chatBox);
  pg.loading = 'chat';
  chatBox.addEventListener('keydown', function () { pg.chatHeard = (pg.chatHeard || 0) + 1; });

  vm.createContext(win);
  pg.win = win; pg.doc = doc; pg.chatBox = chatBox;
  pg.run = function (name, src) {
    pg.loading = name;
    vm.runInContext(src, win, { filename: name });
    pg.loading = '';
  };
  pg.fire = function (target, type, key, more) {
    const ev = Object.assign({
      type: type, key: key, target: target, repeat: false, ctrlKey: false, altKey: false, metaKey: false, shiftKey: false,
      keyCode: key === 'Escape' ? 27 : key === 'Enter' ? 13 : (key && key.length === 1 ? key.toUpperCase().charCodeAt(0) : 0),
      defaultPrevented: false, stopped: false, now: false,
      preventDefault() { this.defaultPrevented = true; },
      stopPropagation() { this.stopped = true; },
      stopImmediatePropagation() { this.stopped = true; this.now = true; }
    }, more || {});
    const pathUp = [];
    for (let o = target; o; o = o.parentNode) { pathUp.push(o); }
    pathUp.push(win);
    function run(node, capture, atTarget) {
      const list = node._ls.filter(function (l) { return l.type === type && (atTarget || l.capture === capture); });
      const ordered = atTarget ? list.filter(function (l) { return l.capture; }).concat(list.filter(function (l) { return !l.capture; })) : list;
      for (const l of ordered) {
        if (ev.now) { return; }
        ev.currentTarget = node;
        l.heard++;
        l.fn.call(node, ev);
      }
    }
    for (let i = pathUp.length - 1; i >= 1 && !ev.stopped; i--) { run(pathUp[i], true, false); }
    if (!ev.stopped) { run(pathUp[0], false, true); }
    for (let i = 1; i < pathUp.length && !ev.stopped; i++) { run(pathUp[i], false, false); }
    return ev;
  };
  pg.key = function (k, target) {
    const t = target || pg.doc.activeElement || pg.doc.body;
    const down = pg.fire(t, 'keydown', k);
    const press = k.length === 1 || k === 'Enter' ? pg.fire(t, 'keypress', k) : null;
    return { down: down, press: press };
  };
  return pg;
}

function told(p, what) { return p.told.indexOf('thornswood-front ' + what) >= 0; }
function down(p, k, more, target) { return p.fire(target || p.doc.body, 'keydown', k, more); }

const JOURNAL = { menuTabs: { identity: [37, 0], settings: [36, 1024 + 25] } };   // K; J and Shift+P
attempt('the menu', function () {
  const p = makePage();
  p.run('thornswood-bridge.js', bridgeSrc);
  p.run('the Esc menu', menuSrc);
  p.run('thornswood-settings.js', settingsSrc);
  const menu = p.win.thornswoodMenu;
  menu.setCharacter({ creating: false, identity: { name: 'Ada', profile: 41 } });
  p.win.thornswoodSettings.setState(JOURNAL);
  const tabs = menu.availableTabs().map(function (t) { return t.key; });
  yes('A0 the menu has both tabs', tabs.indexOf('identity') >= 0 && tabs.indexOf('settings') >= 0);
  function openOn(tab) { p.told.length = 0; menu.openTab(tab); }

  openOn('identity');
  yes('A1 it opens on the tab and tells the front', menu.isOpen() && told(p, 'menu:opened'));
  p.fire(p.doc.body, 'keyup', 'k');
  yes('A1 K coming up, all the page hears of the tap that opened it, leaves it up', menu.isOpen());
  down(p, 'k', { repeat: true });
  down(p, 'k', { ctrlKey: true });
  down(p, 'k', { altKey: true });
  down(p, 'k', { shiftKey: true });
  down(p, 'p');
  yes('A2 a repeat, K with Ctrl, Alt or Shift, and another letter leave it up', menu.isOpen());
  const box = p.doc.body.appendChild(p.doc.createElement('input'));
  box.focus();
  down(p, 'k', null, box);
  yes('A3 K typed into a box is the box\'s', menu.isOpen());
  p.doc.body.focus();
  const ev = down(p, 'k');
  yes('A4 K closes it, with the bridge in the page', !menu.isOpen() && ev.defaultPrevented);
  yes('A4 and tells the front, which lets the keyboard go', told(p, 'menu:closed'));
  down(p, 'k');
  yes('A4 with it shut, K is not the page\'s to open it', !menu.isOpen());

  openOn('identity');
  down(p, 'j');
  yes('B1 another tab\'s key goes to that tab, and the menu stays up',
      menu.isOpen() && !told(p, 'menu:closed') && p.win.thornswoodSettings.isOpen());
  down(p, 'P', { shiftKey: true });
  yes('B2 and that tab\'s second key closes it there, Shift and all', !menu.isOpen());
  openOn('identity');
  p.win.thornswoodSettings.setState({ menuTabs: { identity: [16, 0], settings: [0, 0] } });
  down(p, 'k');
  yes('B3 rebound to Q, K no longer closes it', menu.isOpen());
  down(p, 'q');
  yes('B3 and Q does', !menu.isOpen());
  openOn('identity');
  p.win.thornswoodSettings.setState({ menuTabs: { identity: [0, 0], settings: [0, 0] } });
  down(p, 'q');
  yes('B4 with no key on it no letter closes it', menu.isOpen());
  down(p, 'Escape');
  yes('B4 and Escape does', !menu.isOpen());
});

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
