'use strict';
// test-10662-roll-names.js
//
//     node game/tests/test-10662-roll-names.js
//
// #10662. A /roll was built once from the roller's appearance name and the
// same line sent to everybody in reach, so a stranger standing near learned
// the roller's name, though everywhere else (over the head, /me, /ooc) they
// see "Stranger" until the two are friends (#7476). Each listener now reads
// the roller as the social block's nameInLine gives it to them.
//
//   N  a friend reads the name, a stranger reads "A stranger", the roller
//      reads their own name, and the dice and total are the same for all
//   S  with no social block running, nobody is told a name
//
// Runs the /roll branch out of the built game/gamemode.js; writes nothing.
const fs = require('fs');
const path = require('path');
const standInEngine = require('../../tests/stand-in-engine');

const ROOT = path.join(__dirname, '..', '..');
const src = fs.readFileSync(process.env.GM || path.join(ROOT, 'game', 'gamemode.js'), 'utf8').split('\r').join('');
let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}

const a = src.indexOf("    if (word === '/roll' || word === '/r') {");
const b = a < 0 ? -1 : src.indexOf("    if (word === '/help' || word === '/commands') {", a);
const branch = (a >= 0 && b >= 0) ? src.slice(a, b) : null;
yes('the server answers /roll', branch !== null);

// Bjorn (actor 1, profile 11) rolls. Sera (12) is his friend; Hild (15) is not.
const store = {
  1: { pid: 11, name: 'Bjorn', cell: 'town:X.esm', pos: [0, 0, 0] },
  2: { pid: 12, name: 'Sera', cell: 'town:X.esm', pos: [100, 0, 0] },
  5: { pid: 15, name: 'Hild', cell: 'town:X.esm', pos: [0, 100, 0] }
};
const FRIENDS = { 2: [1] };
function roll(social, sides) {
  const said = {};
  const mp = standInEngine({
    get: function (id, key) {
      if (id === 0 && key === 'onlinePlayers') { return [1, 2, 5]; }
      const r = store[id];
      if (!r) { return undefined; }
      if (key === 'profileId') { return r.pid; }
      if (key === 'appearance') { return { name: r.name }; }
      if (key === 'worldOrCellDesc') { return r.cell; }
      if (key === 'pos') { return r.pos; }
      return undefined;
    }
  });
  if (social) { globalThis.__thornswoodSocial = social; }
  try {
    const body = 'var word = "/roll";\nvar parts = ["/roll", "' + sides + '"];\n' +
                 branch.replace(/\n\s*return;\s*\n\s*\}\s*$/, '\n    }\n');
    const fn = new Function('mp', 'toProfile', 'log', 'needCharacter', 'ROLL_RANGE',
      'ROLL_MAX_SIDES', 'ROLL_MAX_DICE', 'ROLL_DEFAULT_SIDES', 'actorId', 'profileId', 'Math', body);
    fn(mp, function (pid, line) { said[pid] = line; }, function () { }, function () { return true; },
       4000, 1000, 100, 20, 1, 11, { random: function () { return 0.5; }, floor: Math.floor });
  } finally {
    delete globalThis.__thornswoodSocial;
  }
  return said;
}
const SOCIAL = {
  read: function () { return null; },
  nameInLine: function (viewer, other, first) {
    if (viewer === other || (FRIENDS[viewer] || []).indexOf(other) >= 0) { return store[other].name; }
    return first ? 'A stranger' : 'a stranger';
  }
};

if (branch) {
  const one = roll(SOCIAL, '20');
  yes('N1 Sera, his friend, reads "Bjorn rolls 20: 11" (' + one[12] + ')', one[12] === 'Bjorn rolls 20: 11');
  yes('N2 Hild, a stranger, reads "A stranger rolls 20: 11" (' + one[15] + ')', one[15] === 'A stranger rolls 20: 11');
  yes('N3 Bjorn reads his own name (' + one[11] + ')', one[11] === 'Bjorn rolls 20: 11');
  const three = roll(SOCIAL, '6x3');
  yes('N4 three dice keep the same rolls and total for a stranger (' + three[15] + ')',
    three[15] === 'A stranger rolls 3x6: 4 + 4 + 4 = 12' && three[12] === 'Bjorn rolls 3x6: 4 + 4 + 4 = 12');
  const none = roll(null, '20');
  yes('S1 with no social block nobody is told a name (' + none[15] + ')',
    Object.keys(none).every(function (k) { return none[k].indexOf('Bjorn') < 0; }));
}

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
