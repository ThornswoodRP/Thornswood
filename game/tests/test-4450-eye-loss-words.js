'use strict';
// test-4450-eye-loss-words.js
//
//     node game/tests/test-4450-eye-loss-words.js
//
// #4450. A lost eye takes 20 off bow and Destruction power only (HURT.eye in
// the injury block), but the line a person is told when the loss is written,
// and the injury page's agreed-loss section, said "a bow or a spell", and a
// damaging Restoration spell is untouched. This reads what the game weakens
// from HURT.eye and holds both texts to name exactly that:
//
//   G  what the eye weakens, read from HURT.eye: each key is a power the
//      progression block's school table knows, or the bow
//   L  the loss line names the bow when the bow is weakened, names each
//      weakened school, names no school that is not weakened, and says
//      "spell" only after a weakened school's name
//   P  the same for the injury page's agreed-loss paragraph
//
// Reads the gamemode's source parts and docs/systems/injury.md. Writes nothing.
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const CR = String.fromCharCode(13);
const read = p => fs.readFileSync(path.join(ROOT, p), 'utf8').split(CR).join('');
const HURT_TS = read('game/gamemode/injury-and-disease.ts');
const PROG_TS = read('game/gamemode/progression.ts');
const PAGE = read('docs/systems/injury.md');
let pass = 0, fail = 0;
function yes(what, ok) { console.log((ok ? 'PASS  ' : 'FAIL  ') + what); ok ? pass++ : fail++; }

// ------------------------------------------------------------------ G --
const eyeM = /\n\s*eye: \{([^}]*)\},/.exec(HURT_TS);
const eyeKeys = eyeM ? [...eyeM[1].matchAll(/(\w+):\s*-?\d+/g)].map(m => m[1]) : [];
const schools = {};
for (const m of PROG_TS.matchAll(/(\w+):\s+\{ power: '(\w+PowerMod)'/g)) schools[m[2]] = m[1];
yes('G HURT.eye is in the injury block (' + eyeKeys.join(', ') + ')', eyeKeys.length > 0);
yes('G the progression block names the five schools\' powers (' + Object.keys(schools).length + ')',
    Object.keys(schools).length === 5);
const bow = eyeKeys.indexOf('MarksmanPowerMod') !== -1;
const weak = eyeKeys.filter(k => k !== 'MarksmanPowerMod');
yes('G every power the eye weakens is the bow or a school\'s', weak.every(k => !!schools[k]));
const weakSchools = weak.map(k => schools[k]);
const otherSchools = Object.values(schools).filter(s => weakSchools.indexOf(s) === -1);

function holds(where, text) {
  if (!text) { yes(where + ' is found', false); return; }
  const t = text.replace(/\s+/g, ' ');
  yes(where + ' names the bow' + (bow ? '' : ' only if it is weakened'), /\bbow\b/i.test(t) === bow);
  for (const s of weakSchools) yes(where + ' names ' + s, new RegExp('\\b' + s + '\\b', 'i').test(t));
  for (const s of otherSchools) yes(where + ' does not name ' + s, !new RegExp('\\b' + s + '\\b', 'i').test(t));
  const loose = [...t.matchAll(/(\S+) spells?\b/gi)].map(m => m[1].replace(/\W/g, ''))
    .filter(w => weakSchools.indexOf(w.toLowerCase()) === -1);
  yes(where + ' says "spell" only after a weakened school (' + (loose.length ? 'after: ' + loose.join(', ') : 'yes') + ')',
      loose.length === 0);
}

// ------------------------------------------------------------------ L --
const lineM = /\n\s*eye: '(Your character has lost an eye[^']*)'/.exec(HURT_TS);
holds('L the loss line', lineM && lineM[1]);

// ------------------------------------------------------------------ P --
const paraM = /\*\*Agreed\.\*\*([\s\S]*?)\n\n/.exec(PAGE);
const eyeSentence = paraM && (/[^.]*missing eye[^.]*\./i.exec(paraM[1]) || [])[0];
holds('P the injury page\'s agreed-loss line', eyeSentence);

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
