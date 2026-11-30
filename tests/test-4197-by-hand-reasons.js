'use strict';
// test-4197-by-hand-reasons.js
//
//     node tests/test-4197-by-hand-reasons.js
//
// A harness that only a person can run, with a built server addon or the
// game's own files, is listed under "Run by hand" in tests\README.md with the
// command that runs it. Its line in tests\gate-excluded.txt has to say the
// same. Until #4197 the three native NPC harnesses were listed there by hand
// and had "not sorted yet, runs in the nightly" in gate-excluded.txt, though
// the nightly gives them no addon and they print only SKIP there. So the one
// reason the gate gave for leaving them off pointed at a run that checks
// nothing. This holds every test-* harness in that list to a gate-excluded
// line that says it is run by hand, and not that the nightly runs it.
// Read only.
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8').replace(/\r\n/g, '\n');
let passed = 0, failed = 0;
function yes(what, ok) {
  if (ok) { passed++; console.log('PASS  ' + what); } else { failed++; console.log('FAIL  ' + what); }
}

// The harnesses the "Run by hand" section's command block runs, by path: the
// .js and .ps1 ones, the two kinds the gate runs and gate-excluded.txt names.
function byHand(readme) {
  const at = readme.indexOf('\n## Run by hand\n');
  if (at < 0) return [];
  const rest = readme.slice(at + 1);
  const next = rest.indexOf('\n## ', 1);
  const section = next < 0 ? rest : rest.slice(0, next);
  const out = [];
  for (const block of section.match(/```[^\n]*\n[\s\S]*?```/g) || []) {
    for (const m of block.matchAll(/^(?:node|pwsh(?: -NoProfile -File)?|python3?)\s+(\S+)/gm)) {
      const p = m[1].replace(/\\/g, '/');
      if (/(^|\/)test-[^/]+\.(js|ps1)$/.test(p) && out.indexOf(p) < 0) out.push(p);
    }
  }
  return out;
}
// gate-excluded.txt's reason for each name, as "name  reason".
function reasons(list) {
  const out = new Map();
  for (const line of list.split('\n')) {
    const m = /^(\S+)\s{2,}(.+)$/.exec(line);
    if (m && !line.startsWith('#')) out.set(m[1], m[2]);
  }
  return out;
}
// What a by-hand harness's line has to say.
function saysByHand(reason) {
  return typeof reason === 'string' && /\bby hand\b/.test(reason) && !/runs in the nightly/.test(reason);
}
// The name gate-excluded.txt gives a harness: its path, without tests/ for one in tests.
const listName = (p) => p.replace(/^tests\//, '');

const hand = byHand(read('tests/README.md'));
yes('tests/README.md runs test-* harnesses by hand (' + hand.join(', ') + ')', hand.length >= 1);
const why = reasons(read('tests/gate-excluded.txt'));
yes('tests/gate-excluded.txt is read (' + why.size + ' lines)', why.size > 0);
for (const p of hand) {
  yes(p + ' is off the gate, with a reason that says it is run by hand and not that the nightly runs it (now: ' +
    JSON.stringify(why.get(listName(p)) || null) + ')', saysByHand(why.get(listName(p))));
}

// The readers over planted text, so one that finds nothing cannot pass.
const planted = '# T\n\n## Run by hand\n\n```\nnode game/tests/test-a.js <x>\nnode tests/helper.js <y>\npwsh -NoProfile -File tests\\test-b.ps1\npython tests/test-d.py\n```\n\n## Next\n\n```\nnode tests/test-c.js\n```\n';
yes('planted: the section\'s .js and .ps1 harnesses are read; a helper, a .py one and the next section are not',
  byHand(planted).join() === 'game/tests/test-a.js,tests/test-b.ps1');
yes('planted: "not sorted yet, runs in the nightly" is not a by-hand reason', !saysByHand('not sorted yet, runs in the nightly (#2513)'));
yes('planted: a reason that says by hand is', saysByHand('run by hand: needs a built server addon (tests/README.md, Run by hand)'));
yes('planted: no line at all is not', !saysByHand(undefined));
yes('planted: a name in tests is listed without tests/', listName('tests/test-b.ps1') === 'test-b.ps1' && listName('game/tests/test-a.js') === 'game/tests/test-a.js');

console.log('');
console.log(passed + ' passed, ' + failed + ' failed');
process.exitCode = failed ? 1 : 0;
