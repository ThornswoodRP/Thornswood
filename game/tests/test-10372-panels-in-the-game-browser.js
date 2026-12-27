'use strict';
/*
  test-10372-panels-in-the-game-browser.js

  Every menu in the page the game draws it in: the engine's own sheet under it
  and every overlay beside it, in the game's order (tests/fixtures/game-page.js),
  on a small window, at 1920 by 1080, on a 21:9 screen and on a 32:9 one, and at
  the smallest and the largest Menu size somebody can choose in Settings
  (#10372, #10373).

    A  no menu leaves the screen, scrolls sideways or lets a word out of its
       box, and no button is squashed: its words fit in it, and never one on
       each line
    B  a menu with lists and columns uses the width of an ultrawide screen, and
       follows Menu size
    C  what lies on the world itself is as large a part of the height on every
       screen
    D  no rule is one the game's browser drops
    E  the hole the character is seen through is where its frame is drawn

      node game/tests/test-10372-panels-in-the-game-browser.js
*/
const C = require('../../tests/chrome-audio');
const page = require('../../tests/fixtures/game-page');
const world = require('../../tests/fixtures/world-panels');
const who = require('../../tests/fixtures/esc-character');

let failed = 0;
function yes(what, ok, why) {
  if (!ok) { failed++; }
  console.log(((ok ? 'PASS  ' : 'FAIL  ') + what + (ok || !why ? '' : ' (' + why + ')')).replace(/[\r\n]+/g, ' '));
}
const agrees = page.agrees();
if (agrees === null) { console.log('SKIP  the engine is not checked out here, so its own sheet is not read'); }
else { yes('the sheet under the panels here is the one the engine has', agrees); }

const exe = C.find();
if (!exe) { console.log('SKIP  no Chrome on this machine (CHROME names one)'); process.exitCode = failed ? 1 : 0; return; }

const now = Date.now();
const menus = world(now);
const making = 'thornswoodSkills.setData(null,{panel:' + JSON.stringify(who.creating(now)) + '});thornswoodCreation.open();';
[0, 1, 2, 3, 4].forEach(function (n) { menus['creation step ' + (n + 1)] = ['ts-creation', making + 'document.querySelectorAll("#ts-creation .side button")[' + n + '].click();']; });
menus.settings = ['ts-settings', 'thornswoodSettings.open();'];
menus.help = ['ts-help', 'thornswoodHelp.open();'];
menus['hall board'] = ['ts-hallboard', "thornswoodHallBoard.setData({ notes: [{ title: 'Hives', text: 'The north hives are full.', name: 'Aela', at: 1793016151000 }] });"];
menus.esc = ['ts-menu', '(function(){var p=' + JSON.stringify(who(now)) + ';thornswoodParty.setData(p.party);thornswoodJournal.setData({friends:p.party.friends});thornswoodSkills.setData(null,{panel:p});thornswoodMenu.open();})();'];
// Small boxes and lines drawn over the world, by the element whose size is compared.
const onWorld = {
  'a request': ['#ts-ask .card', "thornswoodParty.setData({ me: 1000, offer: { kind: 'party', name: 'Ingrid' }, party: [], friends: [] });"],
  'the name of a dungeon': ['#ts-dungeon-zone', "thornswoodDungeons.setZone({sequence:1,payload:{protocolVersion:3,zoneName:'Bleak Falls Barrow',tier:2,total:14,defeated:3,cooldownRemainingSeconds:8000}});"],
  'the bearing to a quest': ['', "thornswoodMenu.setQuestBearing('N  .  .  Farengar  .  .  E\\n120 paces');"],
  'an announcement': ['', "thornswoodMenu.showAnnouncement({id:'1',text:'The server restarts at 9:00 PM.'});"]
};
const views = [[1280, 720, 980], [1280, 720, 1400], [1920, 1080, 1180], [3440, 1440, 980], [3440, 1440, 1180], [5120, 1440, 1400]];

const expression = C.readText + ';(' + (async function (sources, css, menus, onWorld, views) {
  var texts = sources.map(readText), out = [];
  function frame(w, h) {
    return new Promise(function (ok) {
      var f = document.createElement('iframe');
      f.style.cssText = 'position:absolute;left:0;top:0;border:0;width:' + w + 'px;height:' + h + 'px';
      f.srcdoc = '<!DOCTYPE html><html><head><meta charset="utf-8"><style>' + css + '</style></head><body><div id="root"></div></body></html>';
      f.onload = function () { ok(f); };
      document.body.appendChild(f);
    });
  }
  /* What is wrong with an open menu, as a person would see it. */
  function look(win, id) {
    var box = win.document.querySelector('#' + id + '>.panel'), at = box.getBoundingClientRect(), wrong = [];
    if (at.left < -1 || at.top < -1 || at.right > win.innerWidth + 1 || at.bottom > win.innerHeight + 1) wrong.push('off the screen ' + [at.left, at.top, at.width, at.height].map(Math.round));
    Array.from(box.querySelectorAll('*')).forEach(function (e) {
      var r = e.getBoundingClientRect();
      if (!r.width || e.closest('svg')) return;
      var style = win.getComputedStyle(e), said = e.textContent.trim().slice(0, 24);
      var words = Array.from(e.childNodes).some(function (n) { return n.nodeType === 3 && n.textContent.trim(); });
      if ((words || /^(INPUT|BUTTON|SELECT|IMG)$/.test(e.tagName)) && r.right > at.right + 1) {
        for (var up = e.parentElement, scrolls = false; up && up !== box; up = up.parentElement) scrolls = scrolls || /auto|scroll/.test(win.getComputedStyle(up).overflowX);
        if (!scrolls) wrong.push('out of the menu: ' + said);
      }
      if (e.clientWidth && /auto|scroll/.test(style.overflowX) && !/^(INPUT|TEXTAREA)$/.test(e.tagName) && e.scrollWidth > e.clientWidth + 2) wrong.push('scrolls sideways: ' + (e.className || e.tagName));
      if (e.tagName !== 'BUTTON' || !said || e.querySelector('.menu-badge')) return;
      if (e.scrollWidth > e.clientWidth + 2 && style.textOverflow !== 'ellipsis') wrong.push('button too small for its words: ' + said);
      if (!e.children.length && e.textContent.trim().split(/\s+/).length > 2) {
        var range = win.document.createRange(); range.selectNodeContents(e);
        var lines = new Set(Array.from(range.getClientRects()).map(function (q) { return Math.round(q.top); })).size;
        if (lines >= e.textContent.trim().split(/\s+/).length) wrong.push('button with a word on each line: ' + said);
      }
    });
    return {width: at.width, wrong: Array.from(new Set(wrong)).slice(0, 4)};
  }
  function rest(ms) { return new Promise(function (ok) { setTimeout(ok, ms); }); }
  await Promise.all(views.map(async function (v) {
    var f = await frame(v[0], v[1]), win = f.contentWindow, view = {at: v, menus: {}, world: {}, errors: []};
    out.push(view);
    win.skyrimPlatform = {sendMessage: function () {}};
    win.addEventListener('error', function (e) { view.errors.push(e.message); });
    texts.forEach(function (t) { win.eval(t); });
    win.thornswoodNet = {say: function () { return true; }};
    win.eval('thornswoodTheme.set({width:' + v[2] + '})');
    function shut() {
      Object.keys(win).forEach(function (n) { if (/^thornswood/.test(n) && n !== 'thornswoodSelect' && win[n] && typeof win[n].close === 'function') { try { win[n].close(); } catch (e) { view.errors.push(n + ': ' + e.message); } } });
      Array.from(win.document.querySelectorAll('body>[id^=ts-]')).forEach(function (e) { if (e.id !== 'ts-select') e.className = ''; });
    }
    for (var name of Object.keys(menus)) {
      shut();
      try {
        win.eval(menus[name][1]);
        var tabs = name === 'esc' ? win.thornswoodMenu.availableTabs().map(function (t) { return t.key; }) : [''];
        for (var tab of tabs) {
          if (tab) win.thornswoodMenu.openTab(tab);
          await rest(20);
          view.menus[name + (tab && ', ' + tab)] = look(win, menus[name][0]);
          if (tab === 'identity') {
            var root = win.document.getElementById('ts-menu'), picture = root.querySelector('.identity-picture').getBoundingClientRect(), panel = root.querySelector('.panel');
            var from = panel.getBoundingClientRect(), by = from.width / panel.offsetWidth;
            var said = win.getComputedStyle(root).getPropertyValue('--hole-win').split('M')[2] || '';
            view.hole = {top: Number(said.split('H')[0].trim().split(' ')[1]), frame: (picture.top - from.top) / by + 1 / by, by: by};
          }
        }
      } catch (e) { view.menus[name] = {width: 0, wrong: ['did not open: ' + e.message]}; }
    }
    shut();
    for (var thing of Object.keys(onWorld)) {
      var before = new Set(Array.from(win.document.body.children).filter(function (e) { return e.getBoundingClientRect().height; }));
      win.eval(onWorld[thing][1]);
      await rest(20);
      var e = onWorld[thing][0] ? win.document.querySelector(onWorld[thing][0]) : Array.from(win.document.body.children).filter(function (x) { return !before.has(x) && x.getBoundingClientRect().height; })[0];
      view.world[thing] = e ? e.getBoundingClientRect().height / win.innerHeight : 0;
    }
    view.dropped = Array.from(win.document.querySelectorAll('style')).map(function (s) { var m = /(?:^|[}\n,])\s*&[^{}]*\{/.exec(s.textContent); return m && m[0].trim(); }).filter(Boolean);
  }));
  return out;
}).toString() + ')(' + [page.addresses(), page.css, menus, onWorld, views].map(function (x) { return JSON.stringify(x); }).join(',') + ')';

C.evaluate(exe, expression, 180000).then(function (rows) {
  const at = function (w, size) { return rows.find(function (r) { return r.at[0] === w && r.at[2] === size; }); };
  rows.sort(function (a, b) { return a.at[0] - b.at[0] || a.at[2] - b.at[2]; }).forEach(function (r) {
    const name = r.at[0] + ' by ' + r.at[1] + ', Menu size ' + r.at[2];
    const bad = Object.keys(r.menus).filter(function (k) { return r.menus[k].wrong.length; });
    yes('A  ' + name + ': all ' + Object.keys(r.menus).length + ' menus and pages fit, and every button holds its words', !bad.length,
      bad.slice(0, 5).map(function (k) { return k + ': ' + r.menus[k].wrong.join('; '); }).join(' | '));
    yes('A  ' + name + ': no script stopped', !r.errors.length, r.errors.slice(0, 3).join(' | '));
    yes('D  ' + name + ': no rule the game\'s browser drops', !r.dropped.length, r.dropped.slice(0, 3).join(' | '));
    yes('E  ' + name + ': the hole is at the character\'s frame', r.hole && Math.abs(r.hole.top - r.hole.frame) < 1.5, JSON.stringify(r.hole));
  });
  ['esc, identity', 'board', 'trade', 'trader', 'creation step 1', 'settings'].forEach(function (k) {
    const plain = at(1920, 1180).menus[k].width / 1920, wide = at(3440, 1180).menus[k].width / 3440;
    yes('B  ' + k + ' is as large a part of a 21:9 screen as of a 16:9 one', wide > plain * 0.95, (wide * 100).toFixed(0) + '% and ' + (plain * 100).toFixed(0) + '%');
    const small = at(3440, 980).menus[k].width;
    yes('B  ' + k + ' is smaller at the smallest Menu size', small < at(3440, 1180).menus[k].width * 0.9, String(small));
  });
  Object.keys(onWorld).forEach(function (k) {
    const plain = at(1920, 1180).world[k];
    yes('C  ' + k + ' is as large on every screen', plain > 0 && [at(3440, 1180), at(5120, 1400)].every(function (r) { return Math.abs(r.world[k] / plain - 1) < 0.12; }),
      [plain, at(3440, 1180).world[k], at(5120, 1400).world[k]].map(function (n) { return (n * 100).toFixed(1) + '%'; }).join(', '));
  });
  console.log(failed ? failed + ' failed' : 'all passed');
  process.exitCode = failed ? 1 : 0;
}).catch(function (e) { console.log(('FAIL  ' + (e && e.message)).replace(/[\r\n]+/g, ' ').slice(0, 900)); process.exitCode = 1; });
