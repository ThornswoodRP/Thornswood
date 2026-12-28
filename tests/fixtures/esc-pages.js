'use strict';
/*
  The You and People pages of the Esc menu in the stand-in document
  (panel-page.js), for a harness that drives a server block and reads what the
  page then draws. The files are the ones the game loads, in its order.

    const m = escPages();                 the menu, open on nobody yet
    m.feed(panel)                         a K view arrives, as thornswood-front.js hands it over
    m.open('skill-class')                 that tab
    m.show('skill-class', { ... })        that tab of the character in esc-character.js with those
                                          fields changed; gives back the words on the page
    m.text()                              the words on the page
    m.buttons()                           every button's words
    m.button('Read', 0)                   the button with those words (or matching a RegExp), or null
    m.press('Read', 0)                    clicks it, and says whether it was there to click
    m.box()                               the words of the box asking for a yes or a reason, or ''
    m.creation()                          the creation panel, with text, buttons, button, press,
                                          at (the step it is on), steps and foot
    m.answer()                            presses the button of it that does the thing
    m.lines, m.told                       what went to the server and to the plugin
    m.at(ms)                              the page's clock
*/
const fs = require('fs');
const path = require('path');
const makePage = require('./panel-page');
const UI = path.join(__dirname, '..', '..', 'game', 'ui');
const files = require('./esc-menu').files;

module.exports = function escPages(more) {
  const page = makePage(), win = page.win, doc = page.doc;
  let clock = null, timers = [], nextTimer = 0;
  // The pages' own clock, so a harness can move it; Date reads the machine's until it does.
  win.__now = function () { return clock === null ? Date.now() : clock; };
  page.run('clock', '(function(){var Real=Date;function D(a){return arguments.length?new (Function.prototype.bind.apply(Real,[null].concat(Array.prototype.slice.call(arguments))))():new Real(window.__now());}D.prototype=Real.prototype;D.now=function(){return window.__now();};D.parse=Real.parse;D.UTC=Real.UTC;Date=D;})();');
  function timer(fn, ms, every) { timers.push({ id: ++nextTimer, fn: fn, at: win.__now() + (ms || 0), every: every ? ms : 0 }); return nextTimer; }
  win.setTimeout = function (fn, ms) { return timer(fn, ms, false); };
  win.setInterval = function (fn, ms) { return timer(fn, ms, true); };
  win.clearTimeout = win.clearInterval = function (id) { timers = timers.filter(function (t) { return t.id !== id; }); };
  win.getSelection = function () { return null; };
  ['theme', 'icons', 'skills', 'party', 'journal'].concat(more || []).forEach(function (n) {
    const f = 'thornswood-' + n + '.js';
    page.run(f, fs.readFileSync(path.join(UI, f), 'utf8'));
  });
  files.filter(function (f) { return f !== 'thornswood-theme.js'; }).concat('thornswood-creation.js').forEach(function (f) { page.run(f, fs.readFileSync(path.join(UI, f), 'utf8')); });
  const menu = win.thornswoodMenu, K = win.thornswoodMenuKit;
  function fits(b, name) { const t = b.textContent.trim(); return name instanceof RegExp ? name.test(t) : t === name; }
  /* What can be read and pressed under one element. */
  function reader(host) {
    const r = {
      host: host,
      text: function () { return host().textContent; },
      all: function (sel) { return host().querySelectorAll(sel); },
      buttons: function () { return r.all('button').map(function (b) { return b.textContent.trim(); }); },
      button: function (name, at) { return r.all('button').filter(function (b) { return fits(b, name) || b.getAttribute('aria-label') === name; })[at || 0] || null; },
      press: function (name, at) { const b = r.button(name, at); if (!b || b.disabled) { return false; } b.click(); return true; }
    };
    return r;
  }
  const menuRoot = reader(function () { return doc.getElementById('ts-menu'); });
  const m = {
    page: page, win: win, doc: doc, menu: menu, K: K, S: K.state, lines: page.sent, told: page.told,
    /* The K view, and beside it the social view, the members' places and the journals where it carries them. */
    feed: function (panel) {
      if (panel.party) { win.thornswoodParty.setData(panel.party); win.thornswoodJournal.setData({ friends: panel.party.friends }); }
      win.thornswoodSkills.setData(null, { panel: panel });
      if (panel.members) { win.thornswoodParty.setMembers(panel.members); }
      if (panel.journal) { win.thornswoodJournal.setJournals(panel.journal); }
      if (panel.events) { menu.setEvents(panel.events); }
    },
    open: function (tab) { if (!K.state.shown) { menu.open(); } menu.openTab(tab); return m; },
    show: function (tab, changes) {
      m.feed(Object.assign(require('./esc-character')(win.__now()), changes || {}));
      m.open(tab);
      return m.text();
    },
    tabs: function () { return menu.availableTabs().map(function (t) { return t.key; }); },
    body: function () { return K.state.elBody; },
    text: function () { return K.state.elBody.textContent; },
    status: function () { return K.state.status; },
    all: function (sel) { return K.state.elBody.querySelectorAll(sel); },
    buttons: menuRoot.buttons, button: menuRoot.button, press: menuRoot.press, reader: reader,
    creation: function () {
      const root = doc.getElementById('ts-creation');
      if (!root) { return null; }
      const r = reader(function () { return root; }), part = function (c) { return reader(function () { return root.querySelector('.' + c); }); };
      r.content = part('content'); r.foot = part('foot'); r.side = part('side');
      r.up = win.thornswoodCreation.isOpen;
      r.steps = function () { return r.side.all('button').map(function (b) { return String(b._text); }); };
      r.at = function () { return r.side.all('button').filter(function (b) { return b.classList.contains('on'); })[0]._text; };
      r.go = function (step) { return r.side.press(new RegExp('^' + step)); };
      return r;
    },
    box: function () { return K.state.leaveChoice ? K.state.leaveChoice.textContent : ''; },
    answer: function () { const b = K.state.leaveChoice.querySelectorAll('button').pop(); if (b.disabled) { return false; } b.click(); return true; },
    at: function (ms) {
      clock = ms;
      timers.filter(function (t) { return t.at <= ms; }).forEach(function (t) {
        if (t.every) { t.at = ms + t.every; } else { timers = timers.filter(function (x) { return x !== t; }); }
        t.fn.call(win);
      });
    }
  };
  return m;
};
