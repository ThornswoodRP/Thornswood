// test-614-riekling-clothes-remount.js
//
// #614 Goblin/Riekling clothes: the neck sits wrong and the body shows through
// on rejoin and on leaving a building.
//
// What answered it took every worn piece off and put it back on at each cell
// change. On 4 October that is what left a Riekling Blue tester undressed on
// arriving in Whiterun from the creation hall and again at a door, so it is
// gone. This holds that nothing in the front plugin takes clothes off and puts
// them back on.
//
//   node game/tests/test-614-riekling-clothes-remount.js
'use strict';
const fs = require('fs');
const path = require('path');
const FRONT = process.env.FRONT ||
  path.join(__dirname, '..', '..', 'game', 'plugins', 'thornswood-front.js');
const CR = String.fromCharCode(13);
const front = fs.readFileSync(FRONT, 'utf8').split(CR).join('');
const code = front.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/\/\/[^\n]*/g, ' ');

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}

// ------------------------------------------------------- the remount is gone
for (const gone of ['remountWornClothes', 'clothesRemountTick', 'scheduleSpawnClothesRemount',
                    'raceNeedsClothesRemount']) {
  yes('no ' + gone + ' left in the front plugin', !new RegExp('\\b' + gone + '\\b').test(code));
}
yes('nothing in the front plugin takes worn clothes off and puts them back on',
  !/unequipItem\(form, false, true\);\s*ac\.equipItem\(form, false, true\)/.test(code));

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
