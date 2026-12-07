// test-new-character.js
//
// A character with no creation record is new and goes through creation
// (#7487). Every character on both servers was made through creation since the
// wipe of 29 November 2026, so the tick no longer guesses new or returning from
// the pack and the hall, and nothing stamps a character done as legacy.
//
// Read only.
const REPO_DIR = require('path').join(__dirname, '..', '..'); // this harness is in game\tests\, the repository is two folders up
const fs = require('fs');
const path = require('path');
const SRC = process.env.GM || path.join(REPO_DIR, 'game', 'gamemode.js');
const CR = String.fromCharCode(13);
const src = fs.readFileSync(SRC, 'utf8').split(CR).join('');

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}

// ------------------------------------------------------ no record is new
{
  const code = src
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/\/\/[^\n]*/g, ' ');
  const at = code.indexOf('if (!state) {');
  const branch = at < 0 ? '' : code.slice(at, code.indexOf('continue;', at));
  yes('the creation tick has a branch for an actor with no record', at > 0);
  yes('it begins creation for them', /beginAppearance\(actorId\)/.test(branch));
  yes('it reads neither the pack nor the hall to decide', !/inventory|worldOrCellDesc|returning/.test(branch));
  yes('nothing stamps a character done as legacy', !/legacy:\s*true/.test(code));
  yes('the starting purse is handed out exactly once',
      (code.match(/spoilsBlock\.purse\(who\)/g) || []).length === 1);
}

// ------------------------------------------- dressed when made, never asked
/*
  THE SHIFT ARRIVED AND NOBODY EVER PUT IT ON (21 and 23 September). The
  engine could not write the equipment record the client dresses from, so four
  asks grew up to make the client wear it, and the one at every login put back
  on clothes somebody had taken off. Patrick, 4 October: "my clothes should
  just stay on from the moment someone creates a new character until they
  take them off".

  These checks used to hold those asks in place. Since #1560 the engine writes
  the record for an actor no client owns, and the gamemode does it once in
  created(), before the hand-over; that is run for real in
  test-dressed-at-creation.js. What this holds now is the other half: none of
  the asks is left.
*/
{
  const code = src
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/\/\/[^\n]*/g, ' ');
  yes('a new character is dressed where it is made',
      /function dressNewCharacter\(actorId\)/.test(code) &&
      /dressNewCharacter\(actorId\)/.test(code.slice(code.indexOf('created: function (actorId)'))));
  yes('there is no ask to put something on any more',
      !/\bwearThese\b|\bWEAR_PROPERTY\b|\bwearScript\b/.test(code));
  yes('arriving does not put anything back on',
      !/\bwearWhatIsWorn\b/.test(code));
  yes('and nobody is watched for wearing nothing',
      !/\bdressIfBare\b|\bDRESS_TRIES\b|\bDRESS_EVERY\b/.test(code));
}


// ------------------------------------- RP-only old trades
/*
  Issue #391: bard, merchant, priest, scholar and thief are RP-only, never a
  Class or a Profession. A character with no record starts fresh, so nothing
  reads the launcher's old chargen class to clear (#7487).
*/
{
  const five = ['bard', 'merchant', 'priest', 'scholar', 'thief'];
  yes('RP_ONLY names all five retired trades',
      /var RP_ONLY = \{/.test(src) &&
      five.every(function (k) { return new RegExp('\\b' + k + ':\\s*\\{').test(src); }));
  yes('nothing reads the old chargen class off thornswoodChargen',
      !/old\['class'\]/.test(src) && src.indexOf('is RP-only; cleared') < 0);
  yes('and a character with no record is a fresh one',
      /return readState\(actorId\) \|\| fresh\(actorId\);/.test(src));
}

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
