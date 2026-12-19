// tests/test-9037-temperature-audit.js
//
//     node tests/test-9037-temperature-audit.js
//
// Issue #9037: scripts/dev/Audit-Temperature.js runs the real needs block in
// a rig of its own, and nothing ran it, so when #8321 made indoors, the roof
// and the height the server's (the cell against WORLDSPACES, and the
// position) the audit stopped on "WORLDSPACES is not defined" and nobody
// knew. This runs it and holds what it prints to the rule it audits: a
// room is a room because of its cell, a height because of where somebody
// stands, and a forge is a fire at their feet.
//
// Read only: the audit touches nothing.
'use strict';
const path = require('path');
const { spawnSync } = require('child_process');

let pass = 0, fail = 0;
function yes(what, ok) { if (ok) { pass++; console.log('PASS  ' + what); } else { fail++; console.log('FAIL  ' + what); } }

const r = spawnSync(process.execPath, [path.join(__dirname, '..', 'scripts', 'dev', 'Audit-Temperature.js')],
  { encoding: 'utf8', timeout: 120000 });
const out = String(r.stdout || '');
yes('the audit runs to its end (exit ' + r.status + ')' + (r.status ? ': ' + String(r.stderr || '').trim().split('\n').slice(-1)[0] : ''),
    r.status === 0 && /the tables the gamemode reads/.test(out));

const rows = {};
for (const line of out.split(/\r?\n/)) {
  const m = /^ {2}(.+?)\s+(-?\d+)\s+(-?\d+)\s+(-?\d+)\s+(-?\d+)\s+(-?\d+)\s+(-?\d+)\s+(\S+)$/.exec(line);
  if (m) { rows[m[1].trim()] = { target: Number(m[2]), band: m[8] }; }
}
const need = ['indoors, everyday clothes', 'outdoors, clear day', 'outdoors, snow', 'high up, 12,000 units',
  'indoors, at a hearth (90 away)', 'at a forge'];
const missing = need.filter((n) => !rows[n]);
yes('it prints a target for each place it is held to here' + (missing.length ? ' (not: ' + missing.join(', ') + ')' : ''),
    missing.length === 0);
if (missing.length === 0) {
  yes('a room is warmer than a clear day out of doors, so the room is the cell (' +
      rows['indoors, everyday clothes'].target + ' against ' + rows['outdoors, clear day'].target + ')',
      rows['indoors, everyday clothes'].target > rows['outdoors, clear day'].target);
  yes('high up is colder than the same clear day at the foot, so the height is the position (' +
      rows['high up, 12,000 units'].target + ' against ' + rows['outdoors, clear day'].target + ')',
      rows['high up, 12,000 units'].target < rows['outdoors, clear day'].target);
  yes('a hearth warms the room it is in (' + rows['indoors, at a hearth (90 away)'].target + ')',
      rows['indoors, at a hearth (90 away)'].target > rows['indoors, everyday clothes'].target);
  yes('and a forge is hotter than the room around it (' + rows['at a forge'].target + ')',
      rows['at a forge'].target > rows['indoors, everyday clothes'].target);
}

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
