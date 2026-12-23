// test-4239-roll-text-mute.js
//
//     node game/tests/test-4239-roll-text-mute.js
//
// #4239. A /roll was told to everybody in the roller's room and reach,
// including somebody who had turned the roller's text off. The roll is said
// by this server, line by line to each person near (toProfile), and the loop
// that picks them asked only the cell and the distance, never the listener's
// own text mutes, which the social block keeps (textOff, by the speaker's
// profile) and which /ooc already honours in the voice service. chat.md says
// a text mute hides that person's lines and a roll reaches whom /ooc reaches.
//
//   M  somebody who turned the roller's text off is not told the roll
//   O  everybody else in reach still is, the roller too, and a mute of
//      somebody else changes nothing
//   R  the mute is read, never written: a listener with no saved state gets
//      none made by a roll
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

// Bjorn (11) rolls. Sera (12) and Hild (15) stand beside him; Far (13) is out
// of reach and Elsewhere (14) in another cell.
function roll(saved) {
  const said = [], written = [];
  const store = {
    1: { pid: 11, name: 'Bjorn', cell: 'town:X.esm', pos: [0, 0, 0] },
    2: { pid: 12, name: 'Sera', cell: 'town:X.esm', pos: [100, 0, 0] },
    5: { pid: 15, name: 'Hild', cell: 'town:X.esm', pos: [0, 100, 0] },
    3: { pid: 13, name: 'Far', cell: 'town:X.esm', pos: [90000, 0, 0] },
    4: { pid: 14, name: 'Elsewhere', cell: 'inn:X.esm', pos: [0, 0, 0] }
  };
  const mp = standInEngine({
    get: function (id, key) {
      if (id === 0 && key === 'onlinePlayers') { return [1, 2, 5, 3, 4]; }
      const r = store[id];
      if (!r) { return undefined; }
      if (key === 'profileId') { return r.pid; }
      if (key === 'appearance') { return { name: r.name }; }
      if (key === 'worldOrCellDesc') { return r.cell; }
      if (key === 'pos') { return r.pos; }
      return undefined;
    }
  });
  // The social block as the gamemode hands it out: read() answers what is
  // saved for an actor or null, and write() is how state is made.
  globalThis.__thornswoodSocial = {
    read: function (actorId) { return saved[actorId] || null; },
    stateOf: function (actorId) { written.push(actorId); return saved[actorId] || { textOff: {} }; },
    write: function (actorId) { written.push(actorId); }
  };
  try {
    const body = 'var word = "/roll";\nvar parts = ["/roll", "20"];\n' +
                 branch.replace(/\n\s*return;\s*\n\s*\}\s*$/, '\n    }\n');
    const fn = new Function('mp', 'toProfile', 'log', 'needCharacter', 'ROLL_RANGE',
      'ROLL_MAX_SIDES', 'ROLL_MAX_DICE', 'ROLL_DEFAULT_SIDES', 'actorId', 'profileId', 'Math', body);
    fn(mp, function (pid, line) { said.push(pid); }, function () { }, function () { return true; },
       4000, 1000, 100, 20, 1, 11, { random: function () { return 0.5; }, floor: Math.floor });
  } finally {
    delete globalThis.__thornswoodSocial;
  }
  return { said: said.slice().sort(), written: written };
}

if (branch) {
  const none = roll({});
  yes('with no mutes the roll reaches Bjorn, Sera and Hild and nobody out of reach (' + none.said.join(',') + ')',
    none.said.join(',') === '11,12,15');

  const muted = roll({ 2: { textOff: { 11: 'Bjorn' } } });
  yes('M1 Sera, who turned Bjorn\'s text off, is not told his roll (' + muted.said.join(',') + ')',
    muted.said.indexOf(12) < 0);
  yes('O1 Bjorn and Hild still are', muted.said.indexOf(11) >= 0 && muted.said.indexOf(15) >= 0);

  const other = roll({ 2: { textOff: { 99: 'Somebody' } } });
  yes('O2 Sera\'s mute of somebody else changes nothing (' + other.said.join(',') + ')',
    other.said.join(',') === '11,12,15');

  const self = roll({ 1: { textOff: { 11: 'Bjorn' } } });
  yes('O3 the roller is told their own roll whatever their list holds', self.said.indexOf(11) >= 0);

  yes('R1 a roll makes no saved state for anybody', none.written.length === 0 && muted.written.length === 0);
}

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
