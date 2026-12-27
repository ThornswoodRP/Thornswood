'use strict';
// #9818: the notice board's private submissions, read by the chat word
// /board-submit-v1 out of game/gamemode.js and handed to the property block's
// submitBoard. A letter is 6 parts, a haul 8 and a parcel 9, and submitBoard
// checks each kind's length; the word read only 6 or 7, so every parcel sent
// from the board was refused before submitBoard saw it.
//
// Runs the word's own code from gamemode.js over a stand-in submitBoard that
// records what reached it. tests/test-4560-parcels.js and
// game/tests/test-6869-board-submission-results.js check what submitBoard does.
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..', '..');
const src = fs.readFileSync(process.env.GM || path.join(root, 'game', 'gamemode.js'), 'utf8').split(String.fromCharCode(13)).join('');
let pass = 0, fail = 0;
function yes(name, ok) { if (ok) { pass++; console.log('PASS  ' + name); } else { fail++; console.log('FAIL  ' + name); } }

function cut(from, to) {
  const a = src.indexOf(from), b = src.indexOf(to, a + from.length);
  if (a < 0 || b < 0) throw new Error('gamemode.js has no ' + JSON.stringify(from));
  return src.slice(a, b);
}
const reader = cut('  function savedTextPayload(', '  function journalCommand(');
const word = cut("    if (word === '/board-submit-v1') {", "    if (word === '/board-post-v1') {");

function send(text, withCharacter) {
  const got = [], said = [];
  const g = { __thornswoodProperty: { submitBoard(payload, actorId, profileId) { got.push({ payload, actorId, profileId }); } } };
  const run = new Function('g', 'cmd', 'actorId', 'profileId', 'toProfile', 'needCharacter',
    reader + '\n  var word = "/board-submit-v1";\n  (function () {\n' + word + '\n  })();');
  run(g, { text }, 0xff000001, 1000, function (pid, line) { said.push(line); }, function () { return withCharacter !== false; });
  return { got, said };
}

const owner = [1000, 'ff000001:Thornswood', '1'];
const id = 'a'.repeat(32);
const line = p => '/board-submit-v1 ' + JSON.stringify(p);
const letter = ['letter', id, 'windhelm', owner, '1002', 'For you.'];
const haul = ['haul', id, 'windhelm', owner, '15', 'whiterun', 'Crates', ''];
const parcel = ['parcel', id, 'windhelm', owner, '1002', 'For the road.', '25', '0123456789abcdef01234567', '2'];

for (const [name, p] of [['a letter (6 parts)', letter], ['a haul (8 parts)', haul], ['a parcel (9 parts)', parcel]]) {
  const r = send(line(p));
  yes(name + ' reaches submitBoard whole, from the actor and profile that sent it',
    r.got.length === 1 && JSON.stringify(r.got[0].payload) === JSON.stringify(p) && r.got[0].actorId === 0xff000001 && r.got[0].profileId === 1000 && r.said.length === 0);
}
// What submitBoard refuses by its kind's length still reaches it, and it says
// why (tests/test-4560-parcels.js, test-6869-board-submission-results.js).
{
  const r = send(line(parcel.slice(0, 8)));
  yes('a parcel of the wrong length is submitBoard\'s to refuse, not the word\'s', r.got.length === 1 && r.got[0].payload.length === 8);
}
for (const [name, text] of [['no JSON', '/board-submit-v1 nope'], ['not a list', '/board-submit-v1 {"kind":"parcel"}'],
  ['too long', line(['letter', id, 'windhelm', owner, '1002', 'x'.repeat(8200)])], ['another word first', ' ' + line(letter)]]) {
  const r = send(text);
  yes('a request with ' + name + ' is refused here and says so', r.got.length === 0 && r.said.length === 1 && /invalid or unavailable/.test(r.said[0]));
}
{
  const r = send(line(parcel), false);
  yes('with no character, nothing reaches submitBoard', r.got.length === 0);
}
// The other private words still read their own fixed lengths.
yes('the other words that read a payload still name their lengths',
  /savedTextPayload\(cmd\.text, word, 8200, 5\)/.test(src) && /savedTextPayload\(cmd\.text, word, 8200, 3\)/.test(src) &&
  !/savedTextPayload\([^)]*, 0\)/.test(src.replace(word, '')));

console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
