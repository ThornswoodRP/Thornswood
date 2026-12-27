// test-town-gate-claim.js
//
// City gates are claimable properties (#615).
//
// Build-DoorTable only maps doors into interiors, so town gates were never
// buildings. /claim at the Whiterun gate fell through to farming ("Only a
// farmer can bring a crop in"). Patrick decided gates SHOULD be claimable
// via the mold flow. This checks the tables, that a claimed gate is locked
// on the server like any building (#9062), and that the client's gate timer
// is gone (#2484).
//
//   node game/tests/test-town-gate-claim.js
'use strict';
const fs = require('fs');
const path = require('path');
const GM = path.join(__dirname, '..', '..', 'game', 'gamemode.js');
const FRONT = path.join(__dirname, '..', '..', 'game', 'plugins', 'thornswood-front.js');
const CR = String.fromCharCode(13);
const gm = fs.readFileSync(GM, 'utf8').split(CR).join('');
const front = fs.readFileSync(FRONT, 'utf8').split(CR).join('');

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}

yes('Whiterun outer gate maps to a building', /'1b1f1:Skyrim\.esm':\s*'gate:whiterun-main'/.test(gm));
yes('Whiterun inner gate maps to the same building', /'1b1f3:Skyrim\.esm':\s*'gate:whiterun-main'/.test(gm));
yes('Riften gates map to a building', /'42284:Skyrim\.esm':\s*'gate:riften-main'/.test(gm) && /'42286:Skyrim\.esm':\s*'gate:riften-main'/.test(gm));
yes('Whiterun gate has a plain name', /'gate:whiterun-main':\s*'Whiterun Main Gate'/.test(gm));
yes('Riften gate has a plain name', /'gate:riften-main':\s*'Riften Main Gate'/.test(gm));
yes('Whiterun inside leaf is a way out', /'1b1f3:Skyrim\.esm':\s*1/.test(gm) && /addTownGateProperties/.test(gm));
// #9062: no lock script per person any more; a building's lock, a gate's
// included, is the server's one lock, the same for everybody.
yes('no per-person lock list is published any more', !/__thornswoodPropertyShut/.test(gm) && !/__thornswoodPropertyShut/.test(front));
// Since #2484 the client no longer opens the gates on a timer: the outer
// leaves load unlocked from Thornswood-Last.esp, and the server's lock is
// what shuts a claimed one, so nothing on the client can force it back open.
yes('nothing on the client opens the town gates on a timer any more (#2484)',
    !/openTheGates|TOWN_GATES|GATE_EVERY_MS/.test(front));
yes('a claimed building\'s ways in are locked on the server, the inside leaf latched',
    /mp\.set\(id, 'isLocked', !!on\)/.test(gm) && /mp\.set\(id, 'lockLatch', true\)/.test(gm));

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
