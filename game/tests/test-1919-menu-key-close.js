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
const ROOT = path.join(__dirname, '..', '..');
const CR = String.fromCharCode(13);
function read(p) {
  return fs.readFileSync(path.isAbsolute(p) ? p : path.join(ROOT, p), 'utf8').split(CR).join('');
}
const bridgeSrc = read(path.join('game', 'ui', 'thornswood-bridge.js'));
const skillsSrc = read(path.join('game', 'ui', 'thornswood-skills.js'));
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

const makePage = require('../../tests/fixtures/panel-page');

function told(p, what) { return p.told.indexOf('thornswood-front ' + what) >= 0; }
function down(p, k, more, target) { return p.fire(target || p.doc.body, 'keydown', k, more); }

const JOURNAL = { menuTabs: { identity: [37, 0], settings: [36, 1024 + 25] } };   // K; J and Shift+P
attempt('the menu', function () {
  const p = makePage();
  p.run('thornswood-bridge.js', bridgeSrc);
  p.run('thornswood-skills.js', skillsSrc);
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
