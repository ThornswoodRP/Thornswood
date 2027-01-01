'use strict';
/*
  test-10431-first-click.js

  Every button of every menu answers the first click (#10431), in the page the
  game draws them in (tests/fixtures/game-page.js), with something on each page.

    A  a press that the server's next update lands in the middle of still has
       its button under it when the mouse comes up, so the browser makes the
       click. Before, 330 of the 741 a real mouse could reach were made again
       under the press: the Esc menu's tabs, and all of character creation
    B  what the server sent meanwhile is drawn once the press is over, also
       when the mouse was let go where the page could not hear it
    C  a press that slips off a button onto the world beside the menu does not
       close the menu, and a click on the world beside it still does
    D  every button lights up under the arrow and darkens while pressed
    E  the rows of tabs are not made again when nothing in them changed

      node game/tests/test-10431-first-click.js
*/
const C = require('../../tests/chrome-audio');
const page = require('../../tests/fixtures/game-page');
const world = require('../../tests/fixtures/world-panels');
const who = require('../../tests/fixtures/esc-character');
const staff = require('../../tests/fixtures/esc-staff');

let passed = 0, failed = 0;
function yes(what, ok, why) {
  if (ok) { passed++; } else { failed++; }
  console.log(((ok ? 'PASS  ' : 'FAIL  ') + what + (ok || !why ? '' : ' (' + why + ')')).replace(/[\r\n]+/g, ' '));
}
const exe = C.find();
if (!exe) { console.log('SKIP  no Chrome on this machine (CHROME names one)'); console.log(passed + ' passed, ' + failed + ' failed'); process.exitCode = failed ? 1 : 0; return; }

const now = Date.now(), panels = world(now), mine = who(now), making = who.creating(now);
/* The same person a moment later: a coin spent, a walk, five more seconds. */
const later = JSON.parse(JSON.stringify(mine));
later.now += 5000; later.purse.gold -= 1; later.identity.gold -= 1; later.identity.trackedMs += 5000; later.records.walked += 40;
const S = function (v) { return JSON.stringify(v); };
const menus = {}; // name: [root, the lines that open it, the lines of the server's next update]
[1, 2, 3, 4, 5].forEach(function (n) {
  menus['creation step ' + n] = ['ts-creation',
    'thornswoodSkills.setData(null,{panel:' + S(making) + '});thornswoodCreation.open();document.querySelectorAll("#ts-creation .side button")[' + (n - 1) + '].click();',
    'thornswoodSkills.setData(null,{panel:' + S(Object.assign({}, making, { now: now + 5000 })) + '});'];
});
function esc(p) { return 'thornswoodParty.setData(' + S(p.party) + ');thornswoodSkills.setData(null,{panel:' + S(p) + '});'; }
menus.esc = ['ts-menu', esc(mine) + 'thornswoodMenu.open();', esc(later)];
const office = staff(now).character;
menus['esc for staff'] = ['ts-menu', esc(Object.assign({}, mine, office)) + 'thornswoodMenu.open();', esc(Object.assign({}, later, office))];
Object.keys(panels).forEach(function (k) {
  const sets = panels[k][1].split('window.thornswood').filter(function (x) { return /^\w+\.setData/.test(x); })
    .map(function (x) { return 'window.thornswood' + x.replace(/;?\[\]\.slice\.call[\s\S]*$/, ''); }).join('');
  menus[k] = [panels[k][0], panels[k][1], sets];
});

const expression = C.readText + ';(' + (async function (sources, css, menus) {
  var out = { menus: {}, errors: [] }, texts = sources.map(readText);
  var f = document.createElement('iframe');
  f.style.cssText = 'position:absolute;left:0;top:0;border:0;width:1920px;height:1080px';
  f.srcdoc = '<!DOCTYPE html><html><head><meta charset="utf-8"><style>' + css + '</style></head><body><div id="root"></div></body></html>';
  await new Promise(function (ok) { f.onload = ok; document.body.appendChild(f); });
  var win = f.contentWindow, doc = win.document;
  win.addEventListener('error', function (e) { out.errors.push(e.message); });
  win.skyrimPlatform = { sendMessage: function () {} };
  win.THORNSWOOD = { textSize: 100 };
  win.THORNSWOOD_SELECT = { front: true, intro: false, slots: 3, last: 41, spare: 7, characters: [{ profileId: 41, name: 'Corvus Aldaine', where: 'Riften' }, { profileId: 42, name: 'Selene Varo', where: 'Whiterun' }] };
  texts.forEach(function (t) { win.eval(t); });
  win.thornswoodNet = { say: function () { return true; } };
  var rest = function () { return new Promise(function (ok) { setTimeout(ok, 5); }); };
  function mouse(type, on, more) { on.dispatchEvent(new win.MouseEvent(type, Object.assign({ bubbles: true, cancelable: true, detail: 1, buttons: type === 'mousedown' ? 1 : 0 }, more))); }
  function shown(root) { return Array.from(root.querySelectorAll('button,.btn2,.bin')).filter(function (e) { return e.getBoundingClientRect().width && !e.disabled; }); }
  function words(e) { return e.textContent.trim().slice(0, 20) || e.getAttribute('aria-label') || e.className; }
  function shut() {
    Object.keys(win).forEach(function (n) { if (/^thornswood/.test(n) && win[n] && typeof win[n].close === 'function') win[n].close(); });
    Array.from(doc.querySelectorAll('body>[id^=ts-]')).forEach(function (e) { if (e.id !== 'ts-select') e.className = ''; });
  }
  // The rules of thornswood-theme.js, as this browser read them.
  var rules = Array.from(doc.getElementById('ts-theme').sheet.cssRules).filter(function (r) { return /:hover/.test(r.selectorText || ''); });
  var lit = rules.filter(function (r) { return !/:active/.test(r.selectorText); })[0], down = rules.filter(function (r) { return /:active/.test(r.selectorText); })[0];
  function touched(b) { return [lit, down].every(function (r) { return r && r.style.filter && b.matches(r.selectorText.replace(/:hover|:active/g, '')); }); }
  async function look(name, root, update) {
    var r = out.menus[name] = { buttons: 0, lost: [], dull: [] };
    for (var i = 0, all = shown(root); i < all.length; i++) {
      var b = all[i];
      if (!b.isConnected) { all = shown(root); b = all[i]; if (!b) break; }
      r.buttons++;
      if (!touched(b)) r.dull.push(words(b));
      mouse('mousedown', b);
      win.eval(update);
      if (!b.isConnected) r.lost.push(words(b));
      mouse('mouseup', b.isConnected ? b : root);
      await rest();
    }
  }
  var pick = doc.getElementById('ts-select');
  await look('character select', pick, 'thornswoodSelect.capacity({cap:64,now:12});');
  for (var name of Object.keys(menus)) {
    shut();
    var id = menus[name][0], update = menus[name][2];
    win.eval(menus[name][1]);
    var tabs = /^esc/.test(name) ? win.thornswoodMenu.availableTabs().map(function (t) { return t.key; }).filter(function (k) { return k !== 'inbox'; }) : [''];
    for (var tab of tabs) {
      if (tab) { win.eval(menus[name][1]); win.thornswoodMenu.openTab(tab); }
      await rest();
      await look(name + (tab && ', ' + tab), doc.getElementById(id), update);
    }
  }
  // B, C and E, on the Esc menu.
  shut();
  win.eval(menus.esc[1]); win.thornswoodMenu.openTab('purse'); await rest();
  var menu = doc.getElementById('ts-menu'), body = function () { return menu.querySelector('.body').textContent; };
  var tabNow = menu.querySelector('.group-nav button'), first = body();
  mouse('mousedown', tabNow); win.eval(menus.esc[2]);
  out.waited = body() === first;
  mouse('mouseup', tabNow); await rest();
  out.drawn = body() !== first;
  out.sameTabs = menu.querySelector('.group-nav button') === tabNow;
  win.eval(menus.esc[1]); await rest();
  mouse('mousedown', tabNow); win.eval(menus.esc[2]);
  mouse('mousemove', menu, { buttons: 0 }); await rest();
  out.letGo = body() !== first;
  win.eval(menus.esc[1]); await rest();
  mouse('mousedown', tabNow); win.eval(menus.esc[2]);
  win.dispatchEvent(new win.Event('blur')); await rest();
  out.lostPage = body() !== first;
  mouse('mousedown', tabNow); mouse('mouseup', menu); mouse('click', menu);
  out.slipped = win.thornswoodMenu.isOpen();
  mouse('mousedown', menu); mouse('mouseup', menu); mouse('click', menu);
  out.beside = !win.thornswoodMenu.isOpen();
  return out;
}).toString() + ')(' + [page.addresses(), page.css, menus].map(S).join(',') + ')';

C.evaluate(exe, expression, 120000).then(function (r) {
  const names = Object.keys(r.menus);
  const total = names.reduce(function (n, k) { return n + r.menus[k].buttons; }, 0);
  yes('A  every menu was open with buttons on it (' + total + ' in ' + names.length + ' menus and pages)',
    names.length > 50 && names.every(function (k) { return r.menus[k].buttons > 0; }), names.filter(function (k) { return !r.menus[k].buttons; }).join(', '));
  const lost = names.filter(function (k) { return r.menus[k].lost.length; });
  yes('A  no button is made again under a press', !lost.length, lost.slice(0, 6).map(function (k) { return k + ': ' + r.menus[k].lost.slice(0, 4).join(' / '); }).join(' | '));
  yes('B  the page waits while the mouse is down', r.waited);
  yes('B  and draws what came in meanwhile once it is up', r.drawn);
  yes('B  also when the mouse was let go outside the page', r.letGo);
  yes('B  and when the page no longer has the mouse', r.lostPage);
  yes('C  a press that slips off a button leaves the menu open', r.slipped);
  yes('C  a click on the world beside the menu closes it', r.beside);
  const dull = names.filter(function (k) { return r.menus[k].dull.length; });
  yes('D  every button shows that the arrow is on it, and that it is pressed', !dull.length, dull.slice(0, 6).map(function (k) { return k + ': ' + r.menus[k].dull.slice(0, 4).join(' / '); }).join(' | '));
  yes('E  the rows of tabs stay when nothing in them changed', r.sameTabs);
  yes('no script stopped', !r.errors.length, r.errors.slice(0, 3).join(' | '));
  console.log(passed + ' passed, ' + failed + ' failed');
  process.exitCode = failed ? 1 : 0;
}, function (e) { console.log('FAIL  the page did not run: ' + e.message); console.log(passed + ' passed, ' + (failed + 1) + ' failed'); process.exitCode = 1; });
