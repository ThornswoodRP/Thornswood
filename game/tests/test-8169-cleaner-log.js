// test-8169-cleaner-log.js
//
// #8169, #7947: what the engine's world cleaner removes reaches the front log.
//
// WHY. The client's world cleaner takes every actor the server does not own
// out of a person's game, one a frame, and wrote nothing. So a report of
// somebody flashing into a room (a kept trader's placed copy walking into The
// Winking Skeever on its own schedule, #8169; the shape a tester saw there,
// #7947) could not be matched to any actor in a tester's log. The fork's
// cleaner now leaves one note per removal in storage.worldCleanerRemoved, and
// the front writes each new note to its own log, the log a session sends.
//
// This lifts the front's reader out with a stand-in of Skyrim Platform and
// checks it writes each note once, and that the frame pulse calls it. When the
// engine's source is beside it (engine/skymp), it checks the cleaner writes
// the note before each of its three kinds of removal.
'use strict';
const fs = require('fs');
const path = require('path');

const REPO = path.join(__dirname, '..', '..');
const FRONT = fs.readFileSync(path.join(REPO, 'game', 'plugins', 'thornswood-front.js'), 'utf8')
  .split(String.fromCharCode(13)).join('');

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); } else { fail++; console.log('FAIL  ' + what); }
}

function lift(name) {
  const f = FRONT.indexOf('  function ' + name + '(');
  if (f < 0) { return null; }
  const b = FRONT.indexOf('\n  }\n', f);
  return b < 0 ? null : FRONT.slice(f, b + 5);
}

const reader = lift('logCleanerRemoval');
yes('the front plugin has the cleaner note reader', !!reader);
yes('it keeps the last note it wrote', /let lastCleanerNote = '';/.test(FRONT));
const pulse = FRONT.indexOf("sp.on('update', guard('pulse'");
const pulseBody = pulse < 0 ? '' : FRONT.slice(pulse, FRONT.indexOf('\n  }));', pulse));
yes('the frame pulse calls it every frame', /logCleanerRemoval\(\);/.test(pulseBody));

if (reader) {
  const lines = [];
  const sp = { storage: require('../../tests/fixtures/engine-storage')() };
  const run = new Function('sp', 'log',
    "let lastCleanerNote = '';\n" + reader + '\nreturn logCleanerRemoval;')(sp, function () {
      lines.push(Array.prototype.slice.call(arguments).join(' '));
    });
  run();
  yes('no note, no line', lines.length === 0);
  const one = JSON.stringify({ n: 1, id: '198b1', base: '198b0', name: 'Fihada', cell: '16a0e', pos: [0, 0, 0], why: "not the server's" });
  sp.storage.worldCleanerRemoved = one;
  run();
  yes('a note is written once, with what was removed (' + lines[0] + ')',
    lines.length === 1 && lines[0].indexOf('world cleaner removed:') === 0 && lines[0].indexOf('Fihada') > 0);
  run(); run();
  yes('the same note is not written again', lines.length === 1);
  sp.storage.worldCleanerRemoved = JSON.stringify({ n: 3, id: 'ff000123', base: '1a66e', name: 'Hulda', cell: '1605e', pos: [1, 2, 3], why: "not the server's" });
  run();
  yes('the next note is written, its count showing a gap the front missed', lines.length === 2 && lines[1].indexOf('"n":3') > 0);
  sp.storage.worldCleanerRemoved = { n: 4 };
  run();
  yes('a note that is not text is passed over', lines.length === 2);
}

const CLEANER = path.join(REPO, 'engine', 'skymp', 'skymp5-client', 'src', 'services', 'services', 'worldCleanerService.ts');
if (!fs.existsSync(CLEANER)) {
  console.log('SKIP  the engine source is not checked out beside this repository');
} else {
  const src = fs.readFileSync(CLEANER, 'utf8');
  if (src.indexOf('worldCleanerRemoved') < 0) {
    console.log('SKIP  the pinned engine does not leave the note yet');
  } else {
    const said = (src.match(/this\.sayRemoved\(/g) || []).length;
    yes('the cleaner says each of its three kinds of removal (' + said + ')', said === 3);
    yes('it says the ordinary removal before it disables the actor',
      src.indexOf("this.sayRemoved(actor, \"not the server's\")") < src.indexOf('actor.disable(false)'));
  }
}

console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
