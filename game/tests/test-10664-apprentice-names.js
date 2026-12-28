'use strict';
// test-10664-apprentice-names.js
//
//     node game/tests/test-10664-apprentice-names.js
//
// #10664. The offer to take somebody on already named the Master as "A
// stranger" to a person who is not their friend (#7476), but the lines when
// it was agreed, ended or left, /apprentice and the Masters page all used
// the names the two were recorded under, so two strangers learned each
// other's names. Each now reads the other as the social block names them.
//
//   A  agreeing: strangers read "A stranger" both ways, friends read names,
//      and the rows still keep the real names, for End by name and staff
//   S  the Masters page, /apprentice, End and leaving read through the same
//
// Runs acceptApprentice and the naming helpers out of the built
// game/gamemode.js with stand-ins for what they call; writes nothing.
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const src = fs.readFileSync(process.env.GM || path.join(ROOT, 'game', 'gamemode.js'), 'utf8').split('\r').join('');
let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}
// Searched from the apprentice block on: other blocks have a personName too.
const START = src.indexOf('  function nameIn(viewerId, otherId, first) {');
function between(from, to) {
  const a = START < 0 ? -1 : src.indexOf(from, START), b = a < 0 ? -1 : src.indexOf(to, a);
  return a >= 0 && b > a ? src.slice(a, b) : '';
}
const helpers = between('  function nameIn(viewerId, otherId, first) {', '  function personName(actorId) {');
const person = between('  function personName(actorId) {', '\n  }\n') + '\n  }\n';
const accept = between('  function acceptApprentice(actorId, masterId, o) {', '  /** The Master ends it. Returns the line for the Master. */');
yes('the naming helpers and acceptApprentice are in the built gamemode', !!helpers && !!accept);

// Bjorn (actor 1) is a Master. Hild (2) is a stranger to him; Sera (3) is his friend.
const REAL = { 1: 'Bjorn', 2: 'Hild', 3: 'Sera' };
const FRIENDS = { 1: [3], 3: [1] };
function knows(v, o) { return v === o || (FRIENDS[v] || []).indexOf(o) >= 0; }
const g = { __thornswoodSocial: {
  nameOfPerson: function (id) { return REAL[id]; },
  nameSeenBy: function (v, o) { return knows(v, o) ? REAL[o] : 'Stranger'; },
  nameInLine: function (v, o, first) { return knows(v, o) ? REAL[o] : (first ? 'A stranger' : 'a stranger'); }
} };
const P = { clone: function (x) { return JSON.parse(JSON.stringify(x)); }, TABLE: { limits: { sisterCeiling: 'expert' }, schools: [] } };

function agree(learner, kind) {
  const written = {};
  const make = new Function('g', 'mp', 'P', 'stateOf', 'writeState', 'arrange', 'nameOf', 'rankName', 'clog',
    helpers + person + accept + '\nreturn acceptApprentice;');
  const fn = make(g, { get: function () { return undefined; } }, P,
    function () { return { apprentices: [] }; }, function (id, st) { written[id] = st; },
    function () { return { ok: true, kind: kind, state: { masters: {} } }; },
    function (h) { return h; }, function (r) { return r; }, function () {});
  const lines = fn(learner, 1, { half: 'edgewright', master: 1 });
  return { lines: lines, rows: (written[1] && written[1].apprentices) || [] };
}

if (helpers && accept) {
  const s = agree(2, 'sister');
  yes('A1 a stranger taken on reads "A stranger has taken you on" (' + s.lines.learner.slice(0, 40) + ')',
    /^A stranger has taken you on in edgewright\./.test(s.lines.learner) && !/Bjorn/.test(s.lines.learner));
  yes('A2 and the Master reads "A stranger is your apprentice" (' + s.lines.master.slice(0, 40) + ')',
    /^A stranger is your apprentice in edgewright\./.test(s.lines.master) && !/Hild/.test(s.lines.master));
  yes('A3 the Master\'s row still keeps her real name', s.rows.length === 1 && s.rows[0].name === 'Hild');
  const t = agree(2, 'outside');
  yes('A4 an outside trade reads "taught a stranger" (' + t.lines.master + ')',
    /^You taught a stranger novice edgewright\./.test(t.lines.master) && /^A stranger taught you novice/.test(t.lines.learner));
  const f = agree(3, 'sister');
  yes('A5 friends read each other\'s names (' + f.lines.learner.slice(0, 30) + ' | ' + f.lines.master.slice(0, 30) + ')',
    /^Bjorn has taken you on/.test(f.lines.learner) && /^Sera is your apprentice/.test(f.lines.master));
}

const ts = fs.readFileSync(path.join(ROOT, 'game', 'gamemode', 'character.ts'), 'utf8');
function body(name) {
  const a = ts.indexOf('  function ' + name + '('), b = a < 0 ? -1 : ts.indexOf('\n  }\n', a);
  return a >= 0 && b > a ? ts.slice(a, b) : '';
}
yes('S1 the Masters page names each side through nameShown',
  /name: nameShown\(actorId, row\.id\)/.test(body('apprenticeView')) && /name: nameShown\(actorId, rec\.id\)/.test(body('apprenticeView')));
yes('S2 /apprentice names each side through nameIn, not the kept names',
  /nameIn\(actorId, rows\[i\]\.id, false\)/.test(body('standing')) && !/rows\[i\]\.name|masters\[half\]\.name/.test(body('standing')));
yes('S3 End and leaving tell each side the name they know',
  !/end\.name|personName\(actorId\)/.test(body('endIt')) && !/rec\.name|personName\(actorId\)/.test(body('leaveIt')));

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
