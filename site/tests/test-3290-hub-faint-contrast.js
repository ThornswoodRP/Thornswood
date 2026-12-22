// test-3290-hub-faint-contrast.js
//
//     node site\tests\test-3290-hub-faint-contrast.js
//
// Issue #3290. Lighthouse failed color-contrast on the hub's sign in page: the
// "Back to thornswood.net" link was #616B53 on #0B0E0A, 3.45 to 1 at 13px,
// under the 4.5 to 1 WCAG 2.2 1.4.3 asks for. The link was not the cause, the
// colour was, and #5033 found the same of the hub's red, green and grey words.
// So this reads hub.css as it ships and holds, for the hub's colours (#9206):
//
//   1. every colour hub.css gives text is 4.5 to 1 or more on every ground the
//      hub draws text on: the page, the side menu, the footer, a popup, the
//      sign in, and each tint that sits over one of them (a card, a row under
//      the pointer, a flagged row, an open tab). A see-through colour is laid
//      over its ground first, as the browser does;
//   2. words that bring their own ground (gold buttons, Discord's) are
//      measured on that, and every such rule is named here, so a new one is
//      looked at before it ships;
//   3. every ground in hub.css is one of these, so a new one cannot slip in
//      unmeasured;
//   4. --dim stands out more than --faint, and --muted more than --dim;
//   5. nothing with words in it is faded with opacity, which no colour check
//      sees; a button that takes no press is allowed it;
//   6. the measure goes red on the colours the hub had, so it cannot pass by
//      reading nothing.
//
// Read only.
'use strict';
const fs = require('fs');
const path = require('path');
const css = fs.readFileSync(path.join(__dirname, '..', 'public', 'hub.css'), 'utf8').split('\r').join('');

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}

const MIN = 4.5;
function lin(v) { const s = v / 255; return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4); }
function lum(c) { return 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]); }
function ratio(a, b) { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
function over(top, under) { return [0, 1, 2].map((i) => top[i] * top[3] + under[i] * (1 - top[3])).concat(1); }

/* A sheet as its colours and its rules. */
function sheet(text) {
  const flat = text.replace(/\/\*[\s\S]*?\*\//g, '');
  const vars = {};
  (/:root\{([^}]*)\}/.exec(flat) || ['', ''])[1].replace(/--([\w-]+):\s*([^;]+);/g, (m, k, v) => { vars[k] = v.trim(); });
  const colour = (v) => {
    v = String(v || '').trim().replace(/^var\(--([\w-]+)\)$/, (m, k) => vars[k] || '');
    let m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(v);
    if (m) {
      const h = m[1].length === 3 ? m[1].replace(/./g, '$&$&') : m[1];
      return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)).concat(1);
    }
    m = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*([\d.]+)\s*)?\)$/.exec(v);
    return m ? [+m[1], +m[2], +m[3], m[4] === undefined ? 1 : +m[4]] : null;
  };
  const rules = [];
  flat.replace(/([^{}]+)\{([^{}]*)\}/g, (m, sel, body) => {
    const d = {};
    body.split(';').forEach((x) => { const i = x.indexOf(':'); if (i > 0) d[x.slice(0, i).trim()] = x.slice(i + 1).trim(); });
    rules.push({ sel: sel.trim().replace(/\s+/g, ' '), d });
  });
  return { colour, rules };
}

// What the hub's words sit on, and what is laid over it.
const BASES = { 'the page': 'var(--pine)', 'a popup': 'var(--pine2)', 'the sign in': 'var(--pine3)',
                'the side menu': '#09100c', 'the footer': '#080e0a', 'a select': '#0a110d' };
const TINTS = { 'a card': 'var(--card)', 'a row under the pointer': 'rgba(255,255,255,.02)',
                'a flagged row': 'rgba(233,162,122,.08)', 'an open tab': 'var(--accsoft)', 'a button': 'rgba(255,255,255,.04)',
                'details': 'rgba(0,0,0,.2)', 'a box': 'rgba(0,0,0,.35)', 'a log': 'rgba(0,0,0,.45)' };
// Grounds with no words of the sheet's colours on them, or with their own.
const GOLD = 'linear-gradient(180deg,var(--gold-hot),var(--gold))';
const OTHER = [GOLD, 'var(--gold)', '#5865f2', '#4752c4', 'rgba(0,0,0,.65)', 'linear-gradient(135deg,#6a7a4a,#1d2a1a)',
               'linear-gradient(180deg,var(--pine3),var(--pine2))', 'rgba(12,20,15,.93)', 'rgba(12,20,15,.5)',
               'rgba(201,162,75,.25)', 'none', 'transparent'];
// Words on a ground of their own: the colour, and every ground it is on.
const OWN = { '#14100a': ['var(--gold-hot)', 'var(--gold)'], 'var(--pine)': ['var(--gold)'], '#fff': ['#5865f2', '#4752c4'] };

function measure(text) {
  const s = sheet(text);
  const grounds = {};
  Object.keys(BASES).forEach((b) => {
    const base = s.colour(BASES[b]);
    grounds[b] = base;
    Object.keys(TINTS).forEach((t) => { grounds[t + ' on ' + b] = over(s.colour(TINTS[t]), base); });
  });
  const low = [], unread = [], strange = [], faded = [];
  const seen = {};
  let pairs = 0;
  const check = (fg, sel, on) => Object.keys(on).forEach((g) => {
    pairs++;
    const r = ratio(over(fg, on[g]), on[g]);
    if (r < MIN) low.push(sel + ' on ' + g + ' ' + r.toFixed(2));
  });
  s.rules.forEach((r) => {
    const c = r.d.color;
    if (c && c !== 'inherit' && !seen[c]) {
      seen[c] = true;
      const fg = s.colour(c);
      if (!fg) unread.push(r.sel + ' ' + c);
      else if (OWN[c]) check(fg, r.sel, Object.fromEntries(OWN[c].map((g) => [g, s.colour(g)])));
      else check(fg, r.sel + ' (' + c + ')', grounds);
    }
    ['background', 'background-color'].forEach((k) => {
      const v = r.d[k];
      if (v && OTHER.indexOf(v) < 0 && !Object.values(BASES).concat(Object.values(TINTS)).includes(v)) strange.push(r.sel + ' ' + v);
    });
    if (r.d.opacity !== undefined && Number(r.d.opacity) < 1 && !/:disabled|\[aria-disabled="true"\]/.test(r.sel)) faded.push(r.sel);
  });
  return { s, grounds, low, unread, strange, faded, pairs, colours: Object.keys(seen) };
}
const list = (l) => (l.length ? ' (not: ' + l.slice(0, 12).join(' | ') + ')' : '');

const now = measure(css);
yes('1 every colour text is given can be read (' + now.colours.length + ')' + list(now.unread), now.colours.length >= 10 && !now.unread.length);
yes('1 each is 4.5 to 1 or more on every ground, over ' + now.pairs + ' pairs' + list(now.low), now.pairs >= 500 && !now.low.length);
Object.keys(OWN).forEach((c) => yes('2 ' + c + ' is in the sheet and measured on its own ground', now.colours.indexOf(c) >= 0));
yes('3 every ground in hub.css is one measured here' + list(now.strange), !now.strange.length);
['the page', 'a popup', 'the footer'].forEach((g) => {
  const at = (v) => ratio(over(now.s.colour('var(--' + v + ')'), now.grounds[g]), now.grounds[g]);
  yes('4 on ' + g + ', --muted ' + at('muted').toFixed(1) + ', --dim ' + at('dim').toFixed(1) + ' and --faint ' + at('faint').toFixed(1) +
    ' go down in that order', at('muted') > at('dim') && at('dim') > at('faint'));
});
yes('5 nothing with words in it is faded with opacity' + list(now.faded), !now.faded.length);

const had = (from, to) => measure(css.replace(from, to)).low.length;
yes('6 the measure finds the old small print, #616B53', had(/--faint:[^;]+;/, '--faint:#616B53;') > 0);
yes('6 and the old red, #C05A4E', had(/--bad:[^;]+/, '--bad:#C05A4E') > 0);
yes('6 and the old green, #6FA05A', had(/--ok:[^;]+/, '--ok:#6FA05A') > 0);
yes('6 and the old grey, #7C8493', had(/--dim:[^;]+/, '--dim:#7C8493') > 0);

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
