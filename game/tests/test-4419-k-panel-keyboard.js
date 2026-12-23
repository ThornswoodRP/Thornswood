'use strict';
// test-4419-k-panel-keyboard.js
//
//     node game/tests/test-4419-k-panel-keyboard.js
//
// #4419. The character pages' actions were spans and divs with a click
// handler, so Tab never reached them and Enter or Space never pressed them,
// and the panel's own key handler took the arrows and Enter from anything
// that was not a text box, so a drop-down could not be changed with the
// arrows. Those pages are the Esc menu's You and People tabs and the creation
// panel since 22 Dec 2026, and this reads them there.
//
//   S  in the files: every element the menu and creation give a click handler
//      is a real button, a table row that Tab reaches and Enter picks, or a
//      text box
//   R  on every tab of the menu: everything with a click handler is a button
//      of type button or such a row
//   K  Enter on a row picks it
//   D  arrows and Enter on a focused drop-down are left to it; Escape still
//      closes the menu
//   H  Enter held down on a focused button presses it once
const fs = require('fs'), path = require('path');
const escPages = require('../../tests/fixtures/esc-pages');
const root = path.join(__dirname, '../..');
let pass = 0, fail = 0;
function yes(label, ok) { console.log((ok ? 'PASS ' : 'FAIL ') + label); ok ? pass++ : fail++; }

// ------------------------------------------------------------------ S --
{
  const sources = {
    'the Esc menu': require('../../tests/fixtures/esc-menu').source(),
    'creation': fs.readFileSync(path.join(root, 'game/ui/thornswood-creation.js'), 'utf8').split('\r').join('')
  };
  Object.keys(sources).forEach(function (what) {
    const source = sources[what], bad = [];
    let seen = 0, m;
    const re = /(\w+)\.onclick\s*=/g;
    while ((m = re.exec(source))) {
      const name = m[1], before = source.slice(Math.max(0, m.index - 4000), m.index);
      const made = [...before.matchAll(new RegExp('\\b' + name + "\\s*=\\s*(?:K\\.)?(?:el|button)\\((?:'(\\w+)')?", 'g'))].pop();
      seen++;
      if (made && (made[1] === 'button' || /button\(/.test(made[0]))) continue;
      const near = source.slice(Math.max(0, m.index - 300), m.index + 400);
      if (new RegExp('\\b' + name + '\\.tabIndex = 0').test(near) && new RegExp('\\b' + name + "\\.onkeydown = [^\\n]*'Enter'").test(near)) continue;
      if (new RegExp('\\b' + name + "\\.contentEditable = ").test(source)) continue;   // the journal's paper is a text box
      bad.push(name + (made ? ' is a ' + made[1] : ' (not found being made)'));
    }
    yes('S every action of ' + what + ' is a button, or a row Tab and Enter work (' + seen + ' read' + (bad.length ? '; not: ' + bad.join(', ') : '') + ')',
        seen >= 2 && bad.length === 0);
  });
}

function under(n) { return n.childNodes.reduce(function (all, c) { return c.nodeType === 1 ? all.concat(c, under(c)) : all; }, []); }

// ------------------------------------------------------------------ R --
{
  const m = escPages();
  m.show('identity');
  const bad = [];
  let buttons = 0, rows = 0;
  m.tabs().filter(function (t) { return t !== 'inbox'; }).forEach(function (tab) {
    m.open(tab);
    under(m.doc.getElementById('ts-menu')).forEach(function (n) {
      if (n.tagName === 'BUTTON') { buttons++; if (n.type !== 'button') bad.push(tab + ': a button of type ' + n.type); return; }
      if (!n.onclick || n.contentEditable !== undefined && n.contentEditable !== 'inherit') return;   // the journal's paper is a text box
      rows++;
      if (n.tagName !== 'TR' || n.tabIndex !== 0 || !n.onkeydown) bad.push(tab + ': ' + n.tagName + '.' + n.className);
    });
  });
  yes('R every action drawn on every tab is a button or a row (' + buttons + ' buttons, ' + rows + ' rows' + (bad.length ? '; not: ' + bad.slice(0, 5).join(', ') : '') + ')',
      buttons > 100 && rows > 0 && !bad.length);
}

// ------------------------------------------------------------------ K --
{
  const m = escPages();
  m.show('identity');
  m.open('skill-contracts');
  const row = m.all('tr').filter(function (r) { return !!r.onclick && !/\bpicked\b/.test(r.className); })[0];
  const name = row.textContent;
  yes('K Enter on a row picks it', m.page.fire(row, 'keydown', 'Enter').defaultPrevented &&
      m.all('tr').some(function (r) { return /\bpicked\b/.test(r.className) && r.textContent === name; }));
}

// --------------------------------------------------------------- D, H --
{
  const m = escPages();
  m.show('skill-tree');
  const body = m.body(), select = m.doc.createElement('select');
  body.appendChild(select);
  select.focus();
  const before = m.lines.length, words = m.text();
  const keys = ['ArrowDown', 'ArrowUp', 'Enter'].map(function (k) { return m.page.fire(select, 'keydown', k); });
  yes('D the arrows and Enter on a focused drop-down are left to it, and send nothing',
      keys.every(function (e) { return !e.defaultPrevented; }) && m.lines.length === before && m.text() === words);
  m.page.fire(select, 'keydown', 'Escape');
  yes('D Escape on a focused drop-down still closes the menu', !m.S.shown);
  m.open('skill-tree');
  const b = m.all('button').filter(function (x) { return !x.disabled; })[0];
  b.focus();
  yes('H Enter on a focused button is left to the button', !m.page.fire(b, 'keydown', 'Enter').defaultPrevented);
  yes('H and held down it is not pressed again', m.page.fire(b, 'keydown', 'Enter', { repeat: true }).defaultPrevented);
}

{
  const m = escPages();
  m.feed(require('../../tests/fixtures/esc-character').creating(Date.now()));
  m.win.thornswoodCreation.open();
  const c = m.creation(), b = c.foot.all('button').filter(function (x) { return !x.disabled; })[0];
  const ev = m.page.fire(b, 'keydown', 'Enter', { repeat: true }), first = m.page.fire(b, 'keydown', 'Enter');
  yes('H and the same in creation', ev.defaultPrevented && !first.defaultPrevented);
}

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
