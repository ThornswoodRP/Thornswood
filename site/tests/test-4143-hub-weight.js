'use strict';
/*
  test-4143-hub-weight.js

      node site\tests\test-4143-hub-weight.js

  Issue #4143. The members' hub (site\public\index.html, the sign-in page and
  the hub around it) drew logo.png, 89 KB, in two places that show it at 82
  and 74 px: the sign-in box and the hub home's hero (hub.js). #2780 moved
  only the public header to the small webp copies, and logo-84.webp was
  already there. The page also loaded marked-12.0.2.min.js in its head with
  no defer, so the sign-in page waited on 35 KB it never uses; only hub.js
  reads marked, and hub.js loads at the end of the body.

    A  neither the hub page nor hub.js names /logo.png.
    B  the sign-in logo is logo-84.webp, which is there and under 10 KB, and
       the bar's is the small copies the public header has, each with its
       drawn size given.
    C  marked is not loaded at all: since the hub writes no pages (#9206),
       nothing in hub.js reads it.

  Reads the files only. Nothing leaves the machine.
*/
const fs = require('fs');
const path = require('path');

const PUBLIC = path.join(__dirname, '..', 'public');
const CR = String.fromCharCode(13);
const read = (f) => fs.readFileSync(path.join(PUBLIC, f), 'utf8').split(CR).join('');
const PAGE = read('index.html'), HUB = read('hub.js');
const MARKED = 'marked-12.0.2.min.js';

let pass = 0, fail = 0;
function yes(what, cond, why) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what + (why ? '\n      ' + String(why) : '')); }
}

// ---- A ----------------------------------------------------------------
yes('A1 index.html names no /logo.png', PAGE.indexOf('/logo.png') < 0,
  (PAGE.match(/.*\/logo\.png.*/) || [''])[0].trim());
yes('A2 hub.js names no /logo.png', HUB.indexOf('/logo.png') < 0,
  (HUB.match(/.*\/logo\.png.*/) || [''])[0].trim());

// ---- B ----------------------------------------------------------------
const small = path.join(PUBLIC, 'logo-84.webp');
const size = fs.existsSync(small) ? fs.statSync(small).size : -1;
yes('B1 logo-84.webp is there and under 10 KB (' + size + ' bytes)', size > 0 && size < 10240);
const gate = (/<img[^>]*class="gate-logo"[^>]*>/.exec(PAGE) || [''])[0];
yes('B2 the sign-in logo is logo-84.webp at 82 by 82 (' + gate + ')',
  /src="\/logo-84\.webp"/.test(gate) && /width="82"/.test(gate) && /height="82"/.test(gate));
const mark = (/<a class="mark"[^>]*>(<img[^>]*>)/.exec(PAGE) || ['', ''])[1];
yes('B3 the bar\'s logo is the small copies, one per screen, at 36 by 36 (' + mark + ')',
  /src="\/logo-28\.webp"/.test(mark) && /\/logo-56\.webp 2x/.test(mark) && /\/logo-84\.webp 3x/.test(mark) &&
  /width="36"/.test(mark) && /height="36"/.test(mark) && read('home.html').indexOf(mark) >= 0);
yes('B4 and hub.js draws no logo of its own', !/<img[^>]*logo/.test(HUB));

// ---- C ----------------------------------------------------------------
yes('C1 the page does not load marked', PAGE.indexOf(MARKED) < 0);
yes('C2 and hub.js does not read it', !/\bmarked\s*\./.test(HUB));

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
