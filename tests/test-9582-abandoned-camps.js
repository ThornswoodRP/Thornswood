'use strict';
/*
  No trader's job sends somebody to a camp the designer's lists leave empty
  (#9582). A camp marked `abandoned` in records/npc-habitats.json keeps no
  enemies, and a job whose enemy isn't kept stops every guild quest from
  starting. Bleakwind Basin's giants were such a job until 28 Dec 2026
  (#10494), and only the checks over a new content build saw it. This one
  needs no content build and no game.
*/
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(ROOT, file), 'utf8');
let passed = 0, failed = 0;
function yes(label, ok, why) {
  if (ok) { passed++; } else { failed++; }
  console.log((ok ? 'PASS  ' : 'FAIL  ') + label + (ok || !why ? '' : ' (' + why + ')'));
}

const abandoned = JSON.parse(read('records/npc-habitats.json')).places.filter(row => row.habitat === 'abandoned')
  .map(row => ({ ...row, name: /^(.+?) is an abandoned /.exec(row.reason)?.[1] }));
yes('the camps left empty are listed (' + abandoned.length + ')', abandoned.length > 0);
yes('and each one\'s reason opens with its name', abandoned.every(row => row.name), abandoned.filter(row => !row.name).map(row => row.form).join(', '));

const own = [...read('game/kill-contracts.js').matchAll(/\{id:'([a-z]+)',hold:'[^']+',place:(?:'([^']+)'|"([^"]+)")/g)]
  .map(([, id, single, double]) => ({ id, place: single || double }));
yes('the six jobs written by hand are read (' + own.length + ')', own.length === 6);
const listed = JSON.parse(read('game/data/merchant-quests.json')).quests.filter(quest => Array.isArray(quest.targets))
  .flatMap(quest => quest.targets.map(target => ({ id: quest.id, place: target.locationName, form: target.location })));
yes('and the listed jobs with enemies (' + listed.length + ')', listed.length > 0 && listed.every(job => job.place && job.form));

const empty = [...own, ...listed].filter(job => abandoned.some(row => row.name === job.place || row.form === job.form));
yes('no job sends somebody to an empty camp', empty.length === 0, empty.map(job => job.id + ' at ' + job.place).join('; '));

console.log('\n' + passed + ' passed, ' + failed + ' failed');
process.exitCode = failed ? 1 : 0;
