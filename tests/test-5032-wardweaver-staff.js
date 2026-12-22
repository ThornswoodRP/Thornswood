'use strict';
/*
  test-5032-wardweaver-staff.js

      node tests/test-5032-wardweaver-staff.js

  #5032. The Wardweaver and Enchanter pages said a Wardweaver earns no staff
  spell points and makes a staff only from the tome, two at most, once a
  master Bladebinder has taught them. The server gives every Enchanter, either
  half, 2 staff spell points when the profession is picked and more with each
  Bladebinder rank (Patrick, 29 September, #1128: "Enchanters also get their
  own spell point and spell unlocking system"), and a Wardweaver holds
  Bladebinder at novice as the sister half.

    A  the server: pickProfession gives an Enchanter its starting staff points
       with no half check, rankUp adds them for any Enchanter's Bladebinder
       rank, the sister half starts at novice, and past novice in it needs a
       Master of it;
    B  game/tests/test-enchanter-staff-spells.js, which runs the rules, still
       holds a new Wardweaver to 2 points and a raised one to 3;
    C  the two pages say so, and no longer say a Wardweaver earns none.

  Read only.
*/
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');
const flat = (t) => t.replace(/\s+/g, ' ');

let pass = 0, fail = 0;
function yes(what, ok, why) {
  if (ok) { pass++; console.log('PASS  ' + what); } else { fail++; console.log('FAIL  ' + what + (why ? '\n      ' + why : '')); }
}

// A: the source.
const src = read('game/gamemode/progression.ts');
yes('A  an Enchanter starts with LIMITS.enchanterStartStaff (2), whichever half',
  /enchanterStartStaff: 2,/.test(src) && /if \(prof === 'enchanter'\) \{ s\.staffPoints = LIMITS\.enchanterStartStaff; \}/.test(src));
yes('A  rankUp adds staff points for any Enchanter\'s Bladebinder rank, not only a Bladebinder\'s',
  /var staffWas = \(s\.prof === 'enchanter' && half === STAFF_HALF\) \? staffPoints\(s\) : null;/.test(src));
yes('A  the sister half starts at novice', /if \(sister\) \{ s\.ranks\[sister\] = 'novice'; \}/.test(src));
yes('A  past novice in the sister half needs a Master of it',
  /past novice in your sister half needs a Master of it to take you on/.test(src));

// B: game/tests/test-enchanter-staff-spells.js runs the rules and holds a
// Wardweaver to them; this checks it still does.
const run = read('game/tests/test-enchanter-staff-spells.js');
yes('B  test-enchanter-staff-spells.js runs a new Wardweaver and finds 2 staff spell points',
  /make\(srv, 0xff000102, 'enchanter', 'wardweaver'\)/.test(run) && /yes\('a new Wardweaver has the same two', P\.staffPoints\(w\) === 2\)/.test(run));
yes('B  and finds a Wardweaver a Master Bladebinder raises earns one',
  /yes\('a Wardweaver a Master Bladebinder raises earns one', P\.staffPoints\(w3\) === 3\)/.test(run));

// C: the pages.
const ward = flat(read('docs/systems/professions/enchanter/wardweaver.md'));
const ench = flat(read('docs/systems/professions/enchanter.md'));
yes('C  the Wardweaver page no longer says you do not earn staff spell points', !/do not earn staff spell points/i.test(ward));
yes('C  it gives 2 at the pick, one per Bladebinder rank and 2 at Master',
  /You earn staff spell points as every Enchanter does: 2 when the profession is picked, one more with each Bladebinder rank, and 2 at Master Bladebinder\./.test(ward));
yes('C  it says they unlock novice staff spells in the menu with no tome',
  /unlock novice staff spells in the Esc menu, with no tome/.test(ward));
yes('C  and that past novice a Master Bladebinder takes them on', /Past novice in Bladebinder, a Master Bladebinder has to take you on/.test(ward));
yes('C  the Enchanter page no longer says a Wardweaver does not earn these', !/Wardweaver does not earn/i.test(ench));
yes('C  nor that a Wardweaver makes a staff only from the tome, two at most',
  !/Wardweaver does not make a staff/i.test(ench));
yes('C  it says every Enchanter earns them, either half', /Every Enchanter earns these, either half\./.test(ench));
yes('C  and its table still gives 2, +1 and +2',
  /\| The profession is picked \| 2 \|/.test(ench) && /\| Each Bladebinder rank before master \| \+1 \|/.test(ench) && /\| Master Bladebinder \| \+2 \|/.test(ench));

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
