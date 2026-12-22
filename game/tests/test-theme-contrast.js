// test-theme-contrast.js
//
// Every colour of words in every theme of the Esc menu reads at 4.5 to 1 or
// better on everything it is drawn on, which is what small text needs (#9833).
//
// The menu's selected buttons once kept their light words on a light
// background and could not be read. thornswood-theme.js holds every colour
// now, so this holds the colours themselves, in Hearth, Steel, Parchment and
// a person's own: faded words, good, warning and accent on the window, a
// field, a card, a card inside a card and a marked row, and the words on a
// button that is on, on both ends of its accent.
//
// A person picks their own text and background, so nothing can promise those
// two read. What the menu works out from them must read wherever they do.
//
// Read only.
'use strict';
const fs = require('fs');
const path = require('path');
let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}
const page = {};
new Function('window', 'document', fs.readFileSync(path.join(__dirname, '..', 'ui', 'thornswood-theme.js'), 'utf8'))(
  page, { createElement: function () { return {}; }, head: { appendChild: function () { } } });
const T = page.thornswoodTheme;

function parts(c) {
  if (c.charAt(0) === '#') { return [1, 3, 5].map(function (i) { return parseInt(c.substr(i, 2), 16); }).concat(1); }
  return c.match(/[\d.]+/g).map(Number);
}
function hex(c) { return '#' + c.slice(0, 3).map(function (n) { return Math.round(n).toString(16).padStart(2, '0'); }).join(''); }
function over(top, under) {
  const t = parts(top), u = parts(under);
  return hex([0, 1, 2].map(function (i) { return t[i] * t[3] + u[i] * (1 - t[3]); }));
}
/* The worst that any of these names reads on any of these grounds. */
function worst(v, names, grounds) {
  let low = { cr: 99, said: '' };
  names.forEach(function (n) {
    Object.keys(grounds).forEach(function (g) {
      const cr = T.contrast(v['--' + n], grounds[g]);
      if (cr < low.cr) { low = { cr: cr, said: n + ' on ' + g + ', ' + cr.toFixed(2) }; }
    });
  });
  return low;
}
function grounds(v) {
  const out = { 'a field': v['--field'] };
  [['the top of the window', v['--win1']], ['the foot of the window', v['--win2']]].forEach(function (w) {
    const bg = hex(parts(w[1])), card = over(v['--panel'], bg);
    out[w[0]] = bg;
    out['a card at ' + w[0]] = card;
    out['a card in a card at ' + w[0]] = over(v['--panel2'], card);
    out['a marked row at ' + w[0]] = over(v['--accsoft'], bg);
  });
  return out;
}
const WORDS = ['text', 'bright', 'dim', 'faint', 'acc', 'ok', 'bad'];
T.THEMES.concat({ name: 'Your own, as it starts' }).forEach(function (theme, i) {
  const v = T.values({ theme: i });
  const w = worst(v, WORDS, grounds(v));
  yes(theme.name + ': every colour of words reads on all it is drawn on (worst: ' + w.said + ')', w.cr >= 4.5);
  const on = worst(v, ['acc-ink'], { 'the light end of a button that is on': v['--acc'], 'the dark end': v['--acc2'] });
  yes(theme.name + ': the words on a button that is on read (worst: ' + on.said + ')', on.cr >= 4.5);
});

const picks = [
  ['white on black', { ink: 0xffffff, background: 0x000000, accent: 0xff4040 }],
  ['black on white', { ink: 0x000000, background: 0xffffff, accent: 0x2040c0 }],
  ['a plain grey on a dark blue', { ink: 0xa8b0c0, background: 0x101830, accent: 0x40d0a0 }],
  ['a brown on a pale green', { ink: 0x4a3820, background: 0xd8e8d0, accent: 0x306030 }]
];
picks.forEach(function (p) {
  const v = T.values(Object.assign({ theme: T.OWN }, p[1])), g = grounds(v);
  Object.keys(g).forEach(function (k) { if (/marked|field/.test(k)) { delete g[k]; } });
  const own = worst(v, ['text'], g), w = worst(v, ['dim', 'faint'], g);
  yes('your own, ' + p[0] + ': the faded words read where the text does (text ' + own.cr.toFixed(2) + ', worst: ' + w.said + ')',
      own.cr >= 4.5 && w.cr >= 4.5);
});

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
