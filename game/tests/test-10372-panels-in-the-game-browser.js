'use strict';
/*
  test-10372-panels-in-the-game-browser.js

  Every menu in the page the game draws it in: the engine's own sheet under it
  and every overlay beside it, in the game's order (tests/fixtures/game-page.js),
  on a small window, at 1920 by 1080, on a 21:9 screen and on a 32:9 one, and at
  the smallest and the largest Menu size somebody can choose in Settings
  (#10372, #10373). And with every mix of the smallest and the largest scale,
  width, height and font size Settings offers, on four screens.

    A  no menu leaves the screen, scrolls sideways or lets a word out of its
       box, and no button is squashed: its words fit in it, and never one on
       each line
    B  a menu with lists and columns uses the width of an ultrawide screen, and
       follows Menu size
    C  what lies on the world itself is as large a part of the height on every
       screen
    D  no rule is one the game's browser drops
    E  the hole the character is seen through is where its frame is drawn
    F  the words grow with the screen as their box does: the same share of the
       height from 1080 up, larger on an ultrawide screen, and never too small
       to read on a small one
    G  the frame the character stands in is all in view, so their feet are
       never under the fold of the page
    H  every menu, sheet and question has the thorns round it
    T  titles and buttons are written as a book's title is, every state, value
       and label starts with a capital, and a page in a list has its picture

      node game/tests/test-10372-panels-in-the-game-browser.js
*/
const fs = require('fs');
const path = require('path');
const C = require('../../tests/chrome-audio');
const page = require('../../tests/fixtures/game-page');
const world = require('../../tests/fixtures/world-panels');
const who = require('../../tests/fixtures/esc-character');

let failed = 0, passed = 0;
function yes(what, ok, why) {
  if (!ok) { failed++; } else { passed++; }
  console.log(((ok ? 'PASS  ' : 'FAIL  ') + what + (ok || !why ? '' : ' (' + why + ')')).replace(/[\r\n]+/g, ' '));
}
const agrees = page.agrees();
if (agrees === null) { console.log('SKIP  the engine is not checked out here, so its own sheet is not read'); }
else { yes('the sheet under the panels here is the one the engine has', agrees); }

const exe = C.find();
if (!exe) { console.log('SKIP  no Chrome on this machine (CHROME names one)'); console.log(passed + ' passed, ' + failed + ' failed'); process.exitCode = failed ? 1 : 0; return; }

const now = Date.now();
const menus = world(now);
// Its file runs when the game asks who to play, over a page with every other one in it.
menus['character select'] = ['ts-select', 'window.THORNSWOOD_SELECT=' + JSON.stringify({ slots: 3, tier: 'Talos Worshiper', intro: false, front: true, last: 1, spare: 9, characters: [
  { profileId: 1, slot: 1, name: 'Corvus Aldaine', where: 'Riften, The Rift', seconds: 111900, lastPlayed: '2026-12-21T18:00:00Z', trade: 'Alchemist \u00b7 Gatherer', race: 'Imperial' },
  { profileId: 2, slot: 2, name: 'Selene Varo', where: 'Whiterun', seconds: 24000, lastPlayed: '', trade: 'Mage \u00b7 Fisher', race: 'Breton' }] }) + ';window.eval(window.selectFile);'];
const making = 'thornswoodSkills.setData(null,{panel:' + JSON.stringify(who.creating(now)) + '});thornswoodCreation.open();';
[0, 1, 2, 3, 4].forEach(function (n) { menus['creation step ' + (n + 1)] = ['ts-creation', making + 'document.querySelectorAll("#ts-creation .side button")[' + n + '].click();']; });
menus.settings = ['ts-settings', 'thornswoodSettings.open();'];
menus.help = ['ts-help', 'thornswoodHelp.open();'];
menus['hall board'] = ['ts-hallboard', "thornswoodHallBoard.setData({ notes: [{ title: 'Hives', text: 'The north hives are full.', name: 'Aela', at: 1793016151000 }] });"];
menus.esc = ['ts-menu', '(function(){var p=' + JSON.stringify(who(now)) + ';thornswoodParty.setData(p.party);thornswoodJournal.setData({friends:p.party.friends});thornswoodSkills.setData(null,{panel:p});thornswoodMenu.open();})();'];
const mage = who.college(now);
const asMage = '(function(){var d=' + JSON.stringify(mage) + ';thornswoodParty.setData(d.panel.party);thornswoodSkills.setData(null,{panel:d.panel});thornswoodMenu.open();thornswoodMenu.setGroups(d.groups);';
menus['the College'] = ['ts-menu', asMage + "thornswoodMenu.openTab('group-college:winterhold-college');if(!/Master Wizards/.test(document.getElementById('ts-menu').textContent))throw Error('not the page');})();"];
menus['the College lessons'] = ['ts-menu', asMage + "thornswoodMenu.openTab('skill-spells');Array.from(document.querySelectorAll('#ts-menu button')).find(function(b){return b.textContent==='College';}).click();if(!/Open a Lesson/.test(document.getElementById('ts-menu').textContent))throw Error('not the page');})();"];
// Small boxes and lines drawn over the world, by the element whose size is compared.
const onWorld = {
  'a request': ['#ts-ask .card', "thornswoodParty.setData({ me: 1000, offer: { kind: 'party', name: 'Ingrid' }, party: [], friends: [] });"],
  'the name of a dungeon': ['#ts-dungeon-zone', "thornswoodDungeons.setZone({sequence:1,payload:{protocolVersion:3,zoneName:'Bleak Falls Barrow',tier:2,total:14,defeated:3,cooldownRemainingSeconds:8000}});"],
  'the bearing to a quest': ['', "thornswoodMenu.setQuestBearing('N  .  .  Farengar  .  .  E\\n120 paces');"],
  'an announcement': ['', "thornswoodMenu.showAnnouncement({id:'1',text:'The server restarts at 9:00 PM.'});"]
};
// The lines drawn from outside the page: the front plugin's under the crosshair and in the inventory, the gamemode's list of injuries.
const text = function (file) { return fs.readFileSync(path.join(__dirname, '..', file), 'utf8'); };
const front = text('plugins/thornswood-front.js');
['LOOK', 'MOLD', 'LOCK', 'REPAIR'].forEach(function (name) {
  const css = new Function('return (' + new RegExp('const ' + name + '_CSS =([\\s\\S]*?);\\r?\\n').exec(front)[1] + ')')();
  onWorld['the ' + name.toLowerCase() + ' line'] = ['#line-' + name, "var d=document.createElement('div');d.id='line-" + name + "';d.style.cssText=" + JSON.stringify(css) + ";d.textContent='E  Unlock';document.body.appendChild(d);"];
});
onWorld['the list of injuries'] = ['#line-hurt', "var d=document.createElement('div');d.id='line-hurt';" + /var CSS = '[\s\S]*?';(?=\r?\n)/.exec(text('gamemode/injury-and-disease.ts'))[0] +
  "d.style.cssText=CSS;d.textContent='Broken arm';document.body.appendChild(d);"];
// Screen, then Width, Height, Font size and Scale as Settings writes them.
const views = [[1280, 720, 980], [1280, 720, 1180], [1280, 720, 1400], [1920, 1080, 1180], [2560, 1440, 1180], [3840, 2160, 1180], [3440, 1440, 980], [3440, 1440, 1180], [5120, 1440, 1180], [5120, 1440, 1400]]
  .map(function (v) { return v.concat(0, 15, 100); });
const plainViews = views.length;
[[1280, 720], [1920, 1080], [3440, 1440], [5120, 1440]].forEach(function (screen) {
  [980, 1840].forEach(function (width) { [0, 2].forEach(function (height) { [13, 19].forEach(function (font) { [85, 150].forEach(function (scale) {
    views.push(screen.concat(width, height, font, scale));
  }); }); }); });
});

const expression = function (views) { return C.readText + ';(' + (async function (sources, css, menus, onWorld, views) {
  var texts = sources.map(readText), select = texts.pop(), out = [];
  function frame(w, h) {
    return new Promise(function (ok) {
      var f = document.createElement('iframe');
      f.style.cssText = 'position:absolute;left:-99999px;top:0;border:0;width:' + w + 'px;height:' + h + 'px';
      f.srcdoc = '<!DOCTYPE html><html><head><meta charset="utf-8"><style>' + css + '</style></head><body><div id="root"></div></body></html>';
      f.onload = function () { f.getBoundingClientRect(); ok(f); };
      document.body.appendChild(f);
    });
  }
  // Creation is drawn 1.36 as large with css zoom, and the game's browser tells the sizes in there without it. A later browser has currentCSSZoom and tells the place on the screen.
  function zoomed(win, e) { for (var by = 1; e; e = e.parentElement) by *= parseFloat(win.getComputedStyle(e).zoom) || 1; return by; }
  /* What is wrong with an open menu, as a person would see it. */
  function look(win, id, which) {
    var box = win.document.querySelector(which || '#' + id + '>.panel'), at = box.getBoundingClientRect(), wrong = [], sizes = [], named = {}, by = at.width / box.offsetWidth;
    if (at.left < -1 || at.top < -1 || at.right > win.innerWidth + 1 || at.bottom > win.innerHeight + 1) wrong.push('off the screen ' + [at.left, at.top, at.width, at.height].map(Math.round));
    // Settings, Help and the like stand inside the Esc menu's page, at its top.
    if (Array.from(box.querySelectorAll('.esc-embedded')).some(function (e) { return parseFloat(win.getComputedStyle(e).paddingTop) > 1; })) wrong.push('a gap over the page');
    Array.from(box.querySelectorAll('*')).forEach(function (e) {
      var r = e.getBoundingClientRect(), zoom = zoomed(win, e), right = 'currentCSSZoom' in e ? r.right : r.right * zoom;
      if (!r.width || e.closest('svg')) return;
      var style = win.getComputedStyle(e), said = e.textContent.trim().slice(0, 24);
      var words = Array.from(e.childNodes).some(function (n) { return n.nodeType === 3 && n.textContent.trim(); });
      if (words) { sizes.push(parseFloat(style.fontSize) * zoom * by); named[e.tagName + ' ' + said] = parseFloat(style.fontSize) * zoom * by; }
      if (/auto|scroll/.test(style.overflowY) && e.clientHeight && e.scrollHeight > e.clientHeight + 4 && e.clientHeight < 60 && e.tagName !== 'TEXTAREA') wrong.push('no room left to scroll in: ' + (e.className || e.tagName));
      if ((words || /^(INPUT|BUTTON|SELECT|IMG)$/.test(e.tagName)) && right > at.right + 1) {
        for (var up = e.parentElement, scrolls = false; up && up !== box; up = up.parentElement) scrolls = scrolls || /auto|scroll/.test(win.getComputedStyle(up).overflowX);
        if (!scrolls) wrong.push('out of the menu: ' + said);
      }
      if (e.clientWidth && /auto|scroll/.test(style.overflowX) && !/^(INPUT|TEXTAREA)$/.test(e.tagName) && e.scrollWidth > e.clientWidth + 2) wrong.push('scrolls sideways by ' + (e.scrollWidth - e.clientWidth) + ' of ' + e.clientWidth + ': ' + (e.className || e.tagName));
      if (e.tagName !== 'BUTTON' || !said || e.querySelector('.menu-badge')) return;
      if (e.scrollWidth > e.clientWidth + 2 && style.textOverflow !== 'ellipsis') wrong.push('button too small for its words: ' + said);
      if (!e.children.length && e.textContent.trim().split(/\s+/).length > 2) {
        var range = win.document.createRange(); range.selectNodeContents(e);
        var lines = new Set(Array.from(range.getClientRects()).map(function (q) { return Math.round(q.top); })).size;
        if (lines >= e.textContent.trim().split(/\s+/).length) wrong.push('button with a word on each line: ' + said);
      }
    });
    // Written as a book's title is, and not what somebody typed: a paper on the board, a trade's two names, the choice a list stands at, a key.
    var plain = Array.from(box.querySelectorAll('button,h1,h2,h3,h4,h5')).filter(function (e) {
      return e.getBoundingClientRect().width && !e.children.length && !e.matches('.choice-now,.key,.papers h4,.wood h4') && !e.closest('#ts-trade h3,#ts-destination h2,.choice-list');
    }).map(function (e) { return e.textContent.trim(); }).filter(function (t) { return t && win.thornswoodTheme.title(t) !== t; });
    // A state, a value and a label start with a capital: the words of each box, but a unit beside its number, a command and what somebody typed.
    var walk = win.document.createTreeWalker(box, 4), low = [], seen = new Set(), text;
    while ((text = walk.nextNode())) {
      if (!text.textContent.trim()) continue;
      var own = text.parentElement, laid = own.getBoundingClientRect();
      if (!laid.width || !laid.height || own.closest('style,script,svg,.papers,.wood,.unit,textarea,[contenteditable]')) continue;
      while (own !== box && win.getComputedStyle(own).display === 'inline' && !/flex|grid/.test(win.getComputedStyle(own.parentElement).display)) own = own.parentElement;
      if (seen.has(own)) continue;
      seen.add(own);
      var full = own.textContent.trim().replace(/\s+/g, ' ');
      if (/^[^A-Za-z0-9/]*[a-z]{2}/.test(full) && !/^(gold|minutes|hours|days|units|roads|degrees|times)$/.test(full)) low.push(full.slice(0, 40));
    }
    var bare = Array.from(box.querySelectorAll('.group-nav button,.staff-front-pages button,.panel.beside-list .section-nav button[data-tab]')).filter(function (e) { return e.getBoundingClientRect().width && !e.querySelector('svg'); }).map(function (e) { return e.textContent.trim(); });
    sizes.sort(function (a, b) { return a - b; });
    if (!at.width) wrong.push('nothing is shown');
    var thorns = [box].concat(Array.from(box.children)).some(function (e) { return !!e.thorns; });
    return {width: at.width, thorns: thorns, plain: Array.from(new Set(plain)), bare: Array.from(new Set(bare)), low: Array.from(new Set(low)), words: [sizes[0], sizes[sizes.length >> 1]], named: named, wrong: Array.from(new Set(wrong)).slice(0, 4)};
  }
  function rest(ms) { return new Promise(function (ok) { setTimeout(ok, ms); }); }
  // Four pages at a time, off the edge so that none of them is painted.
  var waiting = views.slice();
  await Promise.all([0, 1, 2, 3].map(async function () { while (waiting.length) await one(waiting.shift()); }));
  async function one(v) {
    var f = await frame(v[0], v[1]), win = f.contentWindow, view = {at: v, menus: {}, world: {}, errors: []};
    out.push(view);
    win.skyrimPlatform = {sendMessage: function () {}};
    win.THORNSWOOD = {textSize: v[5]};
    win.addEventListener('error', function (e) { view.errors.push(e.message); });
    texts.forEach(function (t) { win.eval(t); });
    win.selectFile = select;
    win.thornswoodNet = {say: function () { return true; }};
    win.eval('thornswoodTheme.set({width:' + v[2] + ',height:' + v[3] + ',text:' + v[4] + '})');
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
          view.menus[name + (tab && ', ' + tab)] = look(win, menus[name][0], menus[name][2]);
          if (tab === 'identity') {
            var root = win.document.getElementById('ts-menu'), picture = root.querySelector('.identity-picture').getBoundingClientRect(), panel = root.querySelector('.panel');
            var from = panel.getBoundingClientRect(), by = from.width / panel.offsetWidth;
            var said = win.getComputedStyle(root).getPropertyValue('--hole-win').split('M')[2] || '';
            var room = root.querySelector('.panel>.body').getBoundingClientRect();
            view.whole = {over: Math.round(Math.max(room.top - picture.top, picture.bottom - room.bottom)), tall: Math.round(picture.height), wide: Math.round(picture.width)};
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
    f.remove();
  }
  return out;
}).toString() + ')(' + [page.addresses().concat(require('url').pathToFileURL(path.join(__dirname, '..', 'ui', 'thornswood-select.js')).href), page.css, menus, onWorld, views].map(function (x) { return JSON.stringify(x); }).join(',') + ')'; };

// A page has one thread for its script and its layout, so three Chromes share the views.
Promise.all([0, 1, 2].map(function (n) {
  return C.evaluate(exe, expression(views.filter(function (v, i) { return i % 3 === n; })), 180000);
})).then(function (shares) {
  const rows = [].concat.apply([], shares);
  const place = function (r) { return views.findIndex(function (v) { return v.join() === r.at.join(); }); };
  rows.sort(function (a, b) { return place(a) - place(b); });
  const plainOnes = rows.slice(0, plainViews);
  const at = function (w, size) { return plainOnes.find(function (r) { return r.at[0] === w && r.at[2] === size; }); };
  rows.forEach(function (r, i) {
    const name = r.at[0] + ' by ' + r.at[1] + ', width ' + r.at[2] + (i < plainViews ? '' : ', height ' + r.at[3] + ', font size ' + r.at[4] + ', scale ' + r.at[5]);
    const bad = Object.keys(r.menus).filter(function (k) { return r.menus[k].wrong.length; });
    yes('A  ' + name + ': all ' + Object.keys(r.menus).length + ' menus and pages fit, and every button holds its words', !bad.length,
      bad.slice(0, 5).map(function (k) { return k + ': ' + r.menus[k].wrong.join('; '); }).join(' | '));
    const bare = Object.keys(r.menus).filter(function (k) { return !r.menus[k].thorns; });
    yes('H  ' + name + ': the thorns are round every one', !bare.length, bare.slice(0, 6).join(', '));
    yes('A  ' + name + ': no script stopped', !r.errors.length, r.errors.slice(0, 3).join(' | '));
    yes('D  ' + name + ': no rule the game\'s browser drops', !r.dropped.length, r.dropped.slice(0, 3).join(' | '));
    yes('E  ' + name + ': the hole is at the character\'s frame', r.hole && Math.abs(r.hole.top - r.hole.frame) < 1.5, JSON.stringify(r.hole));
    // The engine stands them in the whole frame, head to feet (PortraitFrame.h), so a frame that runs on under the fold of the page has their feet there.
    yes('G  ' + name + ': the character\'s frame is all in view, and wide enough for their arms', r.whole && r.whole.over < 2 && r.whole.tall >= 48 && r.whole.wide >= r.whole.tall / 2, JSON.stringify(r.whole));
  });
  ['esc, identity', 'board', 'trade', 'trader', 'creation step 1', 'settings'].forEach(function (k) {
    const plain = at(1920, 1180).menus[k].width / 1920, wide = at(3440, 1180).menus[k].width / 3440;
    yes('B  ' + k + ' is as large a part of a 21:9 screen as of a 16:9 one', wide > plain * 0.95, (wide * 100).toFixed(0) + '% and ' + (plain * 100).toFixed(0) + '%');
    const small = at(3440, 980).menus[k].width;
    yes('B  ' + k + ' is smaller at the smallest Menu size', small < at(3440, 1180).menus[k].width * 0.9, String(small));
  });
  Object.keys(onWorld).forEach(function (k) {
    // A request is a small menu, so it is drawn as much larger on an ultrawide screen as they are.
    const plain = at(1920, 1180).world[k], most = k === 'a request' ? 1.3 : 1.12;
    yes('C  ' + k + ' is as large on every screen', plain > 0 && [at(3440, 1180), at(5120, 1400)].every(function (r) { return r.world[k] / plain > 0.88 && r.world[k] / plain < most; }),
      [plain, at(3440, 1180).world[k], at(5120, 1400).world[k]].map(function (n) { return (n * 100).toFixed(1) + '%'; }).join(', '));
  });
  ['plain', 'bare', 'low'].forEach(function (kind) {
    const all = at(1920, 1180).menus, odd = Object.keys(all).filter(function (k) { return all[k][kind].length; }).map(function (k) { return k + ': ' + all[k][kind].slice(0, 6).join(', '); });
    yes(kind === 'plain' ? 'T  every title and button is written as a book\'s title is' : kind === 'low' ? 'T  every state, value and label starts with a capital' : 'T  every page in a list has its picture beside it', !odd.length, odd.join(' | '));
  });
  // The words of a menu as a share of the screen's height, against the same words at 1920 by 1080: the middle one of them.
  const names = Object.keys(at(1920, 1180).menus);
  const share = function (r, k) {
    const here = r.menus[k].named, there = at(1920, 1180).menus[k].named;
    const all = Object.keys(here).filter(function (w) { return there[w]; }).map(function (w) { return here[w] / r.at[1] / (there[w] / 1080); }).sort(function (a, b) { return a - b; });
    return all[all.length >> 1];
  };
  // The notes on the board are drawn up to half as large again, to fill the wood (thornswood-board.js, spread).
  // The emote wheel is a circle that fills the height already, so its words keep the height's share on an ultrawide screen, and so is the character choice with three slots.
  const against = function (r, least, most) { return names.filter(function (k) { const n = share(r, k); return !(n >= (k === 'emote wheel' || k === 'character select' ? 0.98 : least) && n <= most * (/^board/.test(k) ? 1.5 : 1)); }).map(function (k) { return k + ' ' + share(r, k).toFixed(2); }); };
  [[2560, 0.98, 1.02], [3840, 0.98, 1.02], [3440, 1.1, 1.3], [5120, 1.1, 1.3]].forEach(function (s) {
    const odd = against(at(s[0], 1180), s[1], s[2]);
    yes('F  at ' + s[0] + ' across the words of every menu are ' + (s[1] > 1 ? 'larger than' : 'the same part of the height as') + ' at 1920 by 1080', !odd.length, odd.join(', '));
  });
  const smallest = Math.min.apply(null, plainOnes.reduce(function (all, r) { return all.concat(names.map(function (k) { return r.menus[k].words[0]; })); }, []));
  yes('F  no word of a menu is under 12 pixels on any screen, 1280 by 720 with it', smallest >= 11.95, smallest.toFixed(1));
  console.log(passed + ' passed, ' + failed + ' failed');
  process.exitCode = failed ? 1 : 0;
}).catch(function (e) { console.log(('FAIL  ' + (e && e.message)).replace(/[\r\n]+/g, ' ').slice(0, 900)); console.log(passed + ' passed, ' + (failed + 1) + ' failed'); process.exitCode = 1; });
