'use strict';
/*
  test-4893-bard-five-minutes.js

      node game/tests/test-4893-bard-five-minutes.js

  #4893. The emotes page said the bard counts only from the last animation,
  which ends when the person stands up, walks or plays anything else. The
  server keeps a bard counting for BARD_FOR after they stop (needs.ts), and
  the people and exhaustion pages already say "for 5 minutes after".

    E1 the emotes page says the bard counts while they play and for as many
       minutes after as BARD_FOR is
    E2 and no longer says the bard's count ends when they stand up
    E3 the people and exhaustion pages say the same number

  Read only.
*/
const fs = require('fs');
const path = require('path');

const REPO = path.join(__dirname, '..', '..');
let pass = 0, fail = 0;
function yes(what, ok) { if (ok) { pass++; console.log('PASS  ' + what); } else { fail++; console.log('FAIL  ' + what); } }
const read = function (p) { return fs.readFileSync(path.join(REPO, p), 'utf8'); };
const flat = function (p) { return read(p).replace(/\s+/g, ' '); };

try {
  const m = /var BARD_FOR = (\d+);/.exec(read('game/gamemode/needs.ts'));
  const minutes = m ? Number(m[1]) / 60000 : NaN;
  yes('BARD_FOR is in needs.ts as whole minutes (' + minutes + ')', Number.isInteger(minutes) && minutes > 0);
  const after = 'for ' + minutes + ' minutes after';
  const emotes = flat('docs/systems/emotes.md');
  yes('E1 the emotes page says the bard counts while they play and ' + after,
      emotes.indexOf('The bard counts while they play and ' + after) >= 0);
  yes('E2 and no longer says the bard\'s count ends when they stand up, walk or play anything else',
      !/as the bard, and Sit as a seat, from the last animation the game sent for the person, which ends when/.test(emotes));
  yes('E3 the people and exhaustion pages say ' + after,
      flat('docs/systems/people.md').indexOf(after) >= 0 && flat('docs/systems/exhaustion.md').indexOf(after) >= 0);
} catch (e) {
  yes('the harness ran to the end: ' + (e && e.stack || e), false);
}
console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
