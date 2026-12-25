// test-10139-text-size.js
//
//     node site/tests/test-10139-text-size.js
//
// Issue #10139. The site's text was 12 to 14.5 pixels, written in pixels in a
// hundred places, so it was hard to read and a bigger text size set in the
// browser changed nothing. The sizes are now one scale, --t-* on :root in
// home.css and hub.css, in rem, which is the browser's own text size. Held:
//
//   A. running text is 17 pixels or more and no size in the scale is under 14,
//      at a browser's usual 16;
//   B. every text size in the two sheets comes from the scale, so none is
//      fixed in pixels, and the root is only ever sized in percent;
//   C. the widths a layout changes at are in em, in the sheets and in the
//      two scripts that ask the same width.
//
// Read only.
'use strict';
const fs = require('fs');
const path = require('path');
const PUBLIC = path.join(__dirname, '..', 'public');
const CR = String.fromCharCode(13);
const read = (f) => fs.readFileSync(path.join(PUBLIC, f), 'utf8').split(CR).join('');

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}

for (const sheet of ['home.css', 'hub.css']) {
  const css = read(sheet).replace(/\/\*[\s\S]*?\*\//g, '');
  const scale = {};
  for (const m of css.matchAll(/(--t-[\w-]+)\s*:\s*([^;}]+)/g)) scale[m[1]] = m[2].trim();
  const names = Object.keys(scale);
  const size = (n) => /^[\d.]+rem$/.test(scale[n] || '') ? parseFloat(scale[n]) * 16 : 0;

  yes('A ' + sheet + ' has the scale (' + names.length + ' sizes)', names.length >= 5);
  const small = names.filter((n) => size(n) < 14);
  yes('A ' + sheet + ': every size is in rem and 14 pixels or more' + (small.length ? ' (not ' + small.join(', ') + ')' : ''), small.length === 0);
  yes('A ' + sheet + ': running text is ' + size('--t-body') + ' pixels, 17 or more, and the body uses it',
    size('--t-body') >= 17 && /body\{[^}]*font:400 var\(--t-body\)\//.test(css));

  const sizes = Array.from(css.matchAll(/([^{};]*)\{([^{}]*)\}/g)).flatMap((r) =>
    Array.from(r[2].matchAll(/(?:^|;)\s*(font-size|font)\s*:\s*([^;]+)/g)).map((d) => ({ sel: r[1].trim(), v: d[2].trim() })));
  // The one size off the scale is the name in the header under 17em, where it
  // is a share of the width so that it fits beside the menu button.
  const off = sizes.filter((d) => !(/^inherit$/.test(d.v) || /var\(--t-[\w-]+\)/.test(d.v) ||
    (d.sel === 'html' && /^[\d.]+%$/.test(d.v)) || (d.sel === '.mark' && /^[\d.]+vw$/.test(d.v))));
  yes('B ' + sheet + ': all ' + sizes.length + ' text sizes come from it' +
    (off.length ? ' (not ' + off.map((d) => d.sel + ' ' + d.v).join(' | ') + ')' : ''), sizes.length > 20 && off.length === 0);
  const unknown = Array.from(new Set(Array.from(css.matchAll(/var\((--t-[\w-]+)\)/g)).map((m) => m[1]))).filter((n) => !(n in scale));
  yes('B ' + sheet + ': and each one named is in it' + (unknown.length ? ' (not ' + unknown.join(', ') + ')' : ''), unknown.length === 0);

  const px = Array.from(css.matchAll(/@media[^{]*width:\s*[\d.]+px[^{]*/g)).map((m) => m[0]);
  yes('C ' + sheet + ': no layout changes at a width in pixels' + (px.length ? ' (' + px.join(' | ') + ')' : ''), px.length === 0);
}
for (const script of ['home.js', 'hub.js']) {
  const px = Array.from(read(script).matchAll(/matchMedia\('\([a-z]+-width:\s*[\d.]+px\)'\)/g)).map((m) => m[0]);
  yes('C ' + script + ' asks no width in pixels' + (px.length ? ' (' + px.join(' | ') + ')' : ''), px.length === 0);
}

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
