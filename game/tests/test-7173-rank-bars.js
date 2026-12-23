'use strict';
// test-7173-rank-bars.js
//
//     node game/tests/test-7173-rank-bars.js
//
// #7173 (Patrick, 26 Nov: in the K menu): a bar showing how far each
// profession half, school and class is toward its next rank. The lines above
// the Skill tree said it in words ("Advanced in 7 more"); each now has a bar
// beside the words, filled to the work done of the work the rank needs.
//
//   A. The Class and profession page of the Esc menu
//      (game/ui/thornswood-menu-class.js, in the page stand-in), given the
//      progress the server sends: a bar for the class, the half and its
//      sister, filled to done of need, with the numbers beside it. A rank
//      earned and waiting for its Master is a full bar.
//   B. A piece of work fills the bar further. Work past the need is a full
//      bar, and somebody at the top has no bar.
//   C. The server's ladder gives every rank above novice a number, so every
//      line it sends has its bar.
//
// Read only.
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const ROOT = path.join(__dirname, '..', '..');
const CR = String.fromCharCode(13);
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8').split(CR).join('');
const escPages = require('../../tests/fixtures/esc-pages');

let pass = 0, fail = 0;
function yes(what, cond, why) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what + (why ? '  (' + String(why).replace(/[\r\n]+/g, ' ') + ')' : '')); }
}
function done() { console.log('\n' + pass + ' passed, ' + fail + ' failed'); process.exitCode = fail ? 1 : 0; }

function page(progress) {
  const m = escPages();
  const show = (now) => m.show('skill-class', { 'class': 'miner', profession: 'smith', half: 'platewright', schools: [],
    ranks: { miner: 'advanced', platewright: 'novice', edgewright: 'novice' }, progress: now });
  show(progress);
  return { show: show, text: m.text,
    bars: () => m.all('.meter').map((b) => ({ width: b.querySelector('i').style.width, words: b.parentNode.textContent })) };
}
const PROG = { platewright: { next: 'advanced', done: 3, need: 10 }, edgewright: { next: 'advanced', done: 8, need: 8 },
  miner: { next: 'expert', done: 1200, need: 4800 } };
{
  const p = page(PROG);
  let L = p.bars();
  const at = (re) => L.find((l) => re.test(l.words));
  yes('A one bar for each key that can climb', L.length === 3, JSON.stringify(L));
  yes('A the class\'s bar is filled to 1,200 of 4,800, toward Expert', !!at(/1,200 of 4,800 to Expert/) && at(/1,200 of 4,800/).width === '25%', JSON.stringify(L));
  yes('A the half\'s bar is filled to 3 of 10', !!at(/Platewright.*3 of 10/) && at(/Platewright.*3 of 10/).width === '30%', JSON.stringify(L));
  yes('A a rank earned and held is a full bar', !!at(/Edgewright.*8 of 8/) && at(/Edgewright.*8 of 8/).width === '100%', JSON.stringify(L));

  p.show(Object.assign({}, PROG, { platewright: { next: 'advanced', done: 4, need: 10 } }));
  L = p.bars();
  yes('B a piece of work fills the bar further, 4 of 10', !!at(/4 of 10/) && at(/4 of 10/).width === '40%', JSON.stringify(L));
  p.show(Object.assign({}, PROG, { platewright: { next: 'advanced', done: 14, need: 10 } }));
  L = p.bars();
  yes('B work past the rank\'s need is a full bar, not past its end', !!at(/14 of 10/) && at(/14 of 10/).width === '100%', JSON.stringify(L));
  p.show({});
  yes('B with nothing left to climb there is no bar, and the rank is still said', p.bars().length === 0 && /Advanced/.test(p.text()));
}
{
  const gm = require('../../tests/gamemode-tables.js').joined(read('game/gamemode.js'));
  const a = gm.indexOf('// ==== thornswood progression ====');
  const b = gm.indexOf('// ==== end thornswood progression ====');
  const box = { console: { log() {} } };
  box.globalThis = box;
  if (a >= 0 && b > a) { vm.runInNewContext(gm.slice(a, b), box); }
  const P = box.__thornswoodProgression;
  const per = P && P.TUNING && P.TUNING.workPerRank;
  yes('C the server\'s ladder gives every rank above novice a need, so each line it sends has a bar',
      !!per && ['advanced', 'expert', 'master'].every((r) => Number(per[r]) > 0), JSON.stringify(per));
  const character = read('game/gamemode/character.ts');
  yes('C and the server sends done and need on each line, leaving out one with nothing to climb',
      /out\[key\] = \{ next: next, done: P\.workDone\(s, key\), need: need \};/.test(character) && /if \(!need\) \{ continue; \}/.test(character));
}
done();
