'use strict';
// test-package-look.js
//
//     node game/tests/test-package-look.js
//
// Our pages in the Esc menu's look (Patrick, 16 Dec 2026: "redo all of our
// menus with that it looks way better and I bet it's way more responsive").
// The look is the Server Mechanics package's, in Thornswood's colours, and
// lives in one file, game/ui/thornswood-package-theme.js; the updating that
// changes only what changed lives in one place too, the bridge's
// thornswoodDialog.patch.
//
// WHAT THIS RUNS.
//
//   A. The look is in the page from its start: index.html loads the theme
//      straight after the bridge, and the theme puts its stylesheet in as it
//      loads, with the op-* classes for any page and the page's scrollbars.
//   B. Each page moved to the look (MOVED below) writes no colour of its own:
//      every colour is a --tw-* name the theme sets. Its type is the menu's,
//      it carries no scrollbar rules of its own, and no words under 12 pixels.
//   C. thornswoodDialog.patch with a node the page built: the nodes there
//      stay, each takes the new node's handlers, a button is kept only for one
//      with the same words, a box nobody typed in takes the new value and one
//      somebody typed in keeps theirs, and what it gives back finds the node
//      now on the page.
//   D. The character choice draws through it: a redraw keeps every slot's
//      card, moves the lit one, and the bin and Keep still answer for the
//      slot they are on.
//
// Runs the real files in tests/fixtures/panel-page.js. Read only.
const fs = require('fs');
const path = require('path');
const makePage = require('../../tests/fixtures/panel-page');
const ROOT = path.join(__dirname, '..', '..');
const CR = String.fromCharCode(13);
const read = (...bits) => fs.readFileSync(path.join(ROOT, ...bits), 'utf8').split(CR).join('');
let pass = 0, fail = 0;
function yes(what, ok, more) { console.log((ok ? 'PASS  ' : 'FAIL  ') + what + (!ok && more ? ' (' + more + ')' : '')); if (ok) { pass++; } else { fail++; } }

// The pages moved to the look so far. The rest follow in their own pull requests.
const MOVED = ['thornswood-select.js', 'thornswood-board.js', 'thornswood-trade.js'];
// Painted art, not the page's look: the sealed scroll's ink on its parchment,
// the last rules of the character choice's stylesheet, from its first .intro rule on.
const ART = { 'thornswood-select.js': function (src) {
  const a = src.indexOf("'#ts-select .intro{"), b = src.indexOf("].join('')", a);
  return a > 0 && b > a ? src.slice(0, a) + src.slice(b) : src;
} };

const theme = read('game', 'ui', 'thornswood-package-theme.js');
const bridge = read('game', 'ui', 'thornswood-bridge.js');
const NAMES = {};
(theme.match(/--tw-[a-z-]+(?=:)/g) || []).forEach((v) => { NAMES[v] = true; });

// ------------------------------------------------------------------ A
{
  const page = read('game', 'ui', 'index.html');
  yes('A1 index.html loads the look straight after the bridge',
      /<script src="thornswood-bridge\.js"><\/script><script src="thornswood-package-theme\.js"><\/script>/.test(page));
  const p = makePage();
  p.run('thornswood-package-theme.js', theme);
  const styles = p.doc.querySelectorAll('style').filter((n) => n.id === 'ts-package-theme');
  yes('A2 the look puts its stylesheet in as it loads, once', styles.length === 1);
  p.win.thornswoodPackageTheme.apply();
  yes('A3 and asking again adds no second copy', p.doc.querySelectorAll('style').filter((n) => n.id === 'ts-package-theme').length === 1);
  const css = p.win.thornswoodPackageTheme.css;
  ['.op-window', '.op-title', '.op-btn', '.op-input', '.op-card', '.op-row', '.op-tab', '.op-hint', '::-webkit-scrollbar-thumb']
    .forEach((c) => yes('A4 the look has ' + c + ' for any page', css.indexOf(c + '{') >= 0 || css.indexOf(c + ',') >= 0 || css.indexOf(c + ':') >= 0));
  yes('A5 it sets at least twenty colour names', Object.keys(NAMES).length >= 20);
}

// ------------------------------------------------------------------ B
function stylesheetOf(src) {
  // Every quoted string of the file: its CSS is written as lists of strings.
  return (src.match(/'(?:[^'\\\n]|\\.)*'/g) || []).join('\n');
}
for (const f of MOVED) {
  const src = read('game', 'ui', f);
  const all = stylesheetOf(ART[f] ? ART[f](src) : src);
  // A character written as &#10003; is not a colour.
  const literal = all.match(/(?<!&)#[0-9a-f]{3,8}\b(?![-\w])|rgba?\([^)]*\)/gi) || [];
  // An id in markup is not a colour: '#' + ID + ... is the only # these files write outside CSS.
  const colours = literal.filter((c) => !/^#(ts|[a-z]+-)/i.test(c));
  yes('B1 ' + f + ' writes no colour of its own, outside painted art', colours.length === 0, colours.join(' '));
  const names = (all.match(/var\(--tw-[a-z-]+\)/g) || []).map((v) => v.slice(4, -1));
  const unknown = names.filter((v) => !NAMES[v]);
  yes('B2 ' + f + ' uses the look\'s colour names, and only ones it sets', names.length > 5 && unknown.length === 0, unknown.join(' '));
  yes('B3 ' + f + ' is set in the menu\'s type, not the old Palatino', /"Segoe UI",Tahoma,Arial,sans-serif/.test(all) && !/Palatino/.test(all));
  yes('B4 ' + f + ' carries no scrollbar rules of its own: the look has them for the page', !/::-webkit-scrollbar/.test(all));
  const small = (all.match(/font(?:-size)?\s*:[^;'"}]*?(\d+(?:\.\d+)?)px/g) || []).filter((m) => Number(/(\d+(?:\.\d+)?)px/.exec(m)[1]) < 12);
  yes('B5 ' + f + ' has no words under 12 pixels', small.length === 0, small.join(' '));
}

// ------------------------------------------------------------------ C
{
  const p = makePage();
  p.run('thornswood-bridge.js', bridge);
  const D = p.win.thornswoodDialog;
  const doc = p.doc;
  const host = doc.createElement('div');
  doc.body.appendChild(host);
  let said = [];
  function build(words, value) {
    const model = doc.createElement('div');
    const row = doc.createElement('div'); row.className = 'row'; row.setAttribute('data-row-key', 'r1');
    const box = doc.createElement('input'); box.setAttribute('aria-label', 'count'); box.value = value;
    const go = doc.createElement('button'); go.textContent = words;
    go.onclick = function () { said.push(words + ' ' + box.value); };
    row.appendChild(box); row.appendChild(go); model.appendChild(row);
    return { model, row, box, go };
  }
  const first = build('Send', '1');
  let live = D.patch(host, first.model, 'one');
  const row = host.querySelector('.row'), box = host.querySelector('input'), go = host.querySelector('button');
  yes('C1 the first draw puts the built nodes in', row === first.row && box === first.box && go === first.go);
  const second = build('Send', '2');
  live = D.patch(host, second.model, 'one');
  yes('C2 a redraw keeps the row, the box and the button already there',
      host.querySelector('.row') === row && host.querySelector('input') === box && host.querySelector('button') === go);
  yes('C3 a box nobody typed in takes the new draw\'s value', box.value === '2');
  yes('C4 what patch gives back finds the node now on the page', live(second.box) === box && live(second.go) === go);
  go.click();
  yes('C5 the kept button does what the new draw says', said[said.length - 1] === 'Send 2');
  box.focus(); box.value = '7';
  const third = build('Send', '3');
  D.patch(host, third.model, 'one');
  yes('C6 a box somebody is typing in keeps their words and its focus', box.value === '7' && doc.activeElement === box);
  go.focus();
  const fourth = build('Take back', '3');
  D.patch(host, fourth.model, 'one');
  yes('C7 a button with other words is a new button, never the focused one changed', host.querySelector('button') !== go &&
      host.querySelector('button').textContent === 'Take back');
  const fifth = build('Send', '9');
  D.patch(host, fifth.model, 'two');
  yes('C8 a new subject puts the draw in whole', host.querySelector('input') === fifth.box && fifth.box.value === '9');
}

// ------------------------------------------------------------------ D
{
  const p = makePage();
  const cs = [{ profileId: 101, slot: 1, name: 'Sera', where: 'Whiterun', lastPlayed: 1 },
              { profileId: 102, slot: 2, name: 'Hakon', where: 'Riften', lastPlayed: 2 }];
  p.win.THORNSWOOD_SELECT = { slots: 3, last: 101, intro: false, characters: cs, spare: 103 };
  p.run('thornswood-bridge.js', bridge);
  p.run('thornswood-package-theme.js', theme);
  p.run('thornswood-select.js', read('game', 'ui', 'thornswood-select.js'));
  const slots = () => p.doc.querySelectorAll('#ts-select .slot');
  const before = slots();
  yes('D1 the choice draws a card a slot', before.length === 3);
  const bin = before[1].querySelector('.bin');
  bin.onclick({ stopPropagation() { } });
  const after = slots();
  yes('D2 a redraw keeps every slot\'s card', after.length === 3 && after.every((c, i) => c === before[i]));
  yes('D3 the lit slot moved to the one asked about', !/\bat\b/.test(after[0].className) && /\bat\b/.test(after[1].className));
  yes('D4 the confirm strip is on that slot', !!after[1].querySelector('.confirm') && !after[0].querySelector('.confirm'));
  const keep = after[1].querySelectorAll('.btn2').find((b) => b.textContent === 'Keep');
  keep.onclick({ stopPropagation() { } });
  yes('D5 Keep takes the strip away and the cards stay', !slots()[1].querySelector('.confirm') && slots()[1] === before[1]);
  yes('D6 every card is keyed by its slot and character', slots().every((c) => /^slot-\d+-\d+$/.test(c.getAttribute('data-row-key') || '')));
}

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
