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
  const credited = ev.split('\n').filter((l) => /creditWork\(/.test(l) && /\.half/.test(l));
  const at = ev.indexOf("mp.onDeath = guard('onDeath'");
  const line = ev.indexOf('creditWork(who, ch.stateOf(who).half, part)');
  yes('a warrior half is credited in one place, the death handler', credited.length === 1 && at >= 0 && line > at, JSON.stringify(credited));
  const before = ev.slice(at, line);
  const from = ev.indexOf('function warriorsIn(killer, helpers) {');
  const shared = ev.slice(from, ev.indexOf('\n}\n', from));
  // A tamed pet's death is not work either (#8109).
  yes('and only when a person killed something that is not a person, nor a pet',
      /if \(npcDeath && \(kid \|\| helped\.length\)\) \{/.test(before) && /\(staffSpawned \|\| deadIsPet\) \? \[\]\s*: warriorsIn\(kid, /.test(before) &&
      /Number\(mp\.get\(id, 'profileId'\)\) > 0/.test(shared) && /st\.prof === 'warrior' && !!st\.half/.test(shared));
  const other = fs.readdirSync(path.join(ROOT, 'game', 'gamemode')).filter((f) => /\.ts$/.test(f) && f !== 'event-handlers.ts')
    .filter((f) => /creditWork\([^)]*(bulwark|berserker)/.test(read('game/gamemode/' + f)));
  yes('nothing else credits Bulwark or Berserker (a block or a hit taken is not work)', !other.length, JSON.stringify(other));
}
done();
