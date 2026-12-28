'use strict';
// test-7469-what-counts.js
//
//     node game/tests/test-7469-what-counts.js
//
// #7469 (a tester on main, 27 Nov): "as a khajiit bulwark, shield and heavy
// armor xp bar didnt go up, but harvesting did". The main server's log for
// that session has the tester fighting another person, blocking in heavy
// armour; the Bulwark half climbs only on a kill of something that is not a
// person. The guides and the lists say so (docs/systems/professions/warrior); this holds
// the rule they state: the only place a warrior half is credited is a death,
// and only when a person killed something that is not a person
// (game/gamemode/event-handlers.ts).
//
// Read only.
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..', '..');
const CR = String.fromCharCode(13);
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8').split(CR).join('');

let pass = 0, fail = 0;
function yes(what, cond, why) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what + (why ? '  (' + String(why).replace(/[\r\n]+/g, ' ') + ')' : '')); }
}
function done() { console.log('\n' + pass + ' passed, ' + fail + ' failed'); process.exitCode = fail ? 1 : 0; }

{
  const ev = read('game/gamemode/event-handlers.ts');
  const credited = ev.split('\n').filter((l) => /creditWork\(/.test(l) && /st\.half/.test(l));
  const at = ev.indexOf("mp.onDeath = guard('onDeath'");
  const line = ev.indexOf('creditWork(kid, st.half, killPieces(actorId))');
  yes('a warrior half is credited in one place, the death handler', credited.length === 1 && at >= 0 && line > at, JSON.stringify(credited));
  const before = ev.slice(at, line);
  // A tamed pet's death is not work either (#8109).
  yes('and only when a person killed something that is not a person, nor a pet',
      /if \(!deadIsPerson && killerIsPerson && !deadIsPet\)/.test(before) && /st\.prof === 'warrior' && st\.half/.test(before));
  const other = fs.readdirSync(path.join(ROOT, 'game', 'gamemode')).filter((f) => /\.ts$/.test(f) && f !== 'event-handlers.ts')
    .filter((f) => /creditWork\([^)]*(bulwark|berserker)/.test(read('game/gamemode/' + f)));
  yes('nothing else credits Bulwark or Berserker (a block or a hit taken is not work)', !other.length, JSON.stringify(other));
}
done();
