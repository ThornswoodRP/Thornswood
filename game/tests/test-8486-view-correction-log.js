// test-8486-view-correction-log.js
//
// #8486: what the game changed that a form's view put back reaches the front log.
//
// WHY. Every server form's view in the client puts the server's state back
// over the game's own on three clocks (a door's open state every 133 ms,
// switched on and harvested every 666 ms, an actor another game hosts back
// to its place every 2 s). Upstream added them in 2020 and never said what
// the game changes that they put back, so they cannot be taken out at a
// cause until that is measured. The fork's views now note each kind they put
// back once a reference (storage.viewStateCorrections, the last 20, each with
// its n) and count every one (storage.viewStateCorrectionCount). The front
// writes each new note to its own log, the log a session sends, and the count
// on its five second pulse when it moved.
//
// This lifts the front's two readers out with a stand-in of Skyrim Platform
// and checks each note is written once, in order, a note that scrolled out of
// the kept 20 shows as a gap in n, and the pulse calls both. When the
// engine's source is beside it (engine/skymp), it checks the view leaves the
// notes this reads.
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

const notes = lift('logViewCorrections');
const count = lift('logViewCorrectionCount');
yes('the front plugin has the note reader', !!notes);
yes('the front plugin has the count reader', !!count);
const pulse = FRONT.indexOf("sp.on('update', guard('pulse'");
const pulseBody = pulse < 0 ? '' : FRONT.slice(pulse, FRONT.indexOf('\n  }));', pulse));
yes('the frame pulse reads the notes every frame, before its five second gate',
  /logViewCorrections\(\);/.test(pulseBody) &&
  pulseBody.indexOf('logViewCorrections();') < pulseBody.indexOf('if (now - lastPulse < 5000)'));
yes('and the count after its five second gate',
  pulseBody.indexOf('logViewCorrectionCount();') > pulseBody.indexOf('lastPulse = now;'));

function note(n, what, extra) {
  return JSON.stringify(Object.assign({ n: n, what: what, id: 'ff100' + n, remote: 'ff000' + n, had: 1, server: false }, extra || {}));
}

if (notes && count) {
  const lines = [];
  const sp = { storage: require('../../tests/fixtures/engine-storage')() };
  const read = new Function('sp', 'log',
    'let lastViewCorrection = 0;\nlet lastViewCorrectionList = null;\nlet lastViewCorrectionCount = 0;\n' +
    notes + count + '\nreturn { notes: logViewCorrections, count: logViewCorrectionCount };')(sp, function () {
      lines.push(Array.prototype.slice.call(arguments).join(' '));
    });
  read.notes(); read.count();
  yes('no notes, no lines', lines.length === 0);

  sp.storage.viewStateCorrections = [note(1, 'open', { base: '31897' })];
  sp.storage.viewStateCorrectionCount = 1;
  read.notes();
  yes('a note is written once, with what was put back (' + lines[0] + ')',
    lines.length === 1 && lines[0].indexOf('view put back:') === 0 && lines[0].indexOf('"what":"open"') > 0);
  read.notes(); read.notes();
  yes('the same list is not written again', lines.length === 1);

  // The engine copies the list for every note it adds.
  sp.storage.viewStateCorrections = sp.storage.viewStateCorrections.concat([note(2, 'enabled'), note(4, 'moved')]);
  read.notes();
  yes('the notes added since are written in order, the old one not again',
    lines.length === 3 && lines[1].indexOf('"n":2') > 0 && lines[2].indexOf('"n":4') > 0);

  const kept = [];
  for (let n = 30; n < 50; n++) { kept.push(note(n, 'enabled')); }
  sp.storage.viewStateCorrections = kept;
  read.notes();
  yes('after notes scrolled out of the kept 20, the kept ones are written and n shows the gap (4 then 30)',
    lines.length === 23 && lines[3].indexOf('"n":30') > 0);

  sp.storage.viewStateCorrections = kept.concat(['not json', 7, note(50, 'harvested')]);
  read.notes();
  yes('a note that is not a note is passed over, the next one written', lines.length === 24 && lines[23].indexOf('"n":50') > 0);

  lines.length = 0;
  sp.storage.viewStateCorrectionCount = 130;
  read.count();
  read.count();
  yes('the count is written when it moved, once (' + lines[0] + ')',
    lines.length === 1 && lines[0] === 'views put back so far: 130');
}

const VIEW = path.join(REPO, 'engine', 'skymp', 'skymp5-client', 'src', 'view', 'formView.ts');
if (!fs.existsSync(VIEW)) {
  console.log('SKIP  the engine source is not checked out beside this repository');
} else {
  const src = fs.readFileSync(VIEW, 'utf8');
  if (src.indexOf('viewStateCorrections') < 0) {
    console.log('SKIP  the pinned engine does not leave the notes yet');
  } else {
    yes('the view keeps its notes where the front reads them',
      /VIEW_CORRECTIONS_KEY = "viewStateCorrections"/.test(src) &&
      /VIEW_CORRECTIONS_COUNT_KEY = "viewStateCorrectionCount"/.test(src));
    yes('each note carries its n', /\{ n, what, id:/.test(src));
  }
}

console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
