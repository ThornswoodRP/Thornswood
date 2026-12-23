'use strict';
/*
  test-9734-guard-pages.js

      node tests/test-9734-guard-pages.js

  #9734. Two pages said things about guards that main does not do:

    - docs/systems/offices.md, under Guards, said there are no handcuffs in
      the game yet, while guards' cuffs are built (#2573,
      game/gamemode/cuffs.ts).
    - docs/systems/commands.md, in the /jailoffice row, said the panel turns
      a cell's lock "with a fifteen-minute guard lock period", while lockCell
      (game/gamemode/property.ts) turns the lock and sets no period: a cell a
      guard locked holds until a guard unlocks it or somebody picks it, as
      offices.md says ("There is no timer").

  This holds both pages to the code they describe. Reads files only.
*/
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); } else { fail++; console.log('FAIL  ' + what); }
}
function read(rel) { return fs.readFileSync(path.join(ROOT, rel), 'utf8').replace(/\r\n/g, '\n'); }

// ------------------------------------------------------------ the cuffs
const cuffs = read('game/gamemode/cuffs.ts');
yes('guards\' cuffs are in the gamemode (cuffs.ts, #2573)', /HANDCUFFS FOR GUARDS/.test(cuffs) && /Prisoner's Cuffs/.test(cuffs));

const offices = read('docs/systems/offices.md');
const guardsAt = offices.indexOf('\n## Guards\n');
const nextAt = guardsAt >= 0 ? offices.indexOf('\n## ', guardsAt + 1) : -1;
const guards = guardsAt >= 0 ? offices.slice(guardsAt, nextAt > guardsAt ? nextAt : undefined).replace(/\s+/g, ' ') : '';
yes('offices.md has its Guards section', guards.length > 0);
yes('which no longer says there are no handcuffs in the game', !/no handcuffs in the game/i.test(guards));
yes('and says a guard puts the Prisoner\'s Cuffs on the person in front of them', /Prisoner's Cuffs/.test(guards));
yes('and that any guard of any hold frees them', /any guard of any hold/.test(guards));

// ------------------------------------------------------------ the cell lock
const property = read('game/gamemode/property.ts');
const lockAt = property.indexOf('function lockCell(');
const lockEnd = lockAt >= 0 ? property.indexOf('\n  function ', lockAt + 1) : -1;
const lockCell = lockAt >= 0 ? property.slice(lockAt, lockEnd > lockAt ? lockEnd : undefined) : '';
yes('lockCell is in the property block', lockCell.length > 0);
yes('and turns the lock without a timer that turns it back', lockCell.length > 0 && !/setTimeout|setInterval/.test(lockCell));

const row = read('docs/systems/commands.md').split('\n').filter((l) => l.indexOf('| `/jailoffice') === 0);
yes('commands.md has one /jailoffice row', row.length === 1);
yes('which names no lock period', row.length === 1 && !/period|minute/i.test(row[0]));
yes('and says the lock holds until a guard unlocks it or it is picked',
    row.length === 1 && /until a guard of that hold unlocks it or somebody picks it/.test(row[0]));

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
