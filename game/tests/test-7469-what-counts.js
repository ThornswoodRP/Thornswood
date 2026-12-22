'use strict';
// test-7469-what-counts.js
//
//     node game/tests/test-7469-what-counts.js
//
// #7469 (a tester on main, 27 Nov): "as a khajiit bulwark, shield and heavy
// armor xp bar didnt go up, but harvesting did". The main server's log for
// that session has the tester fighting another person, blocking in heavy
// armour; the Bulwark half climbs only on a kill of something that is not a
// person, and the bars over K's Skill tree never said what moves them. Each
// line now has the sentence that says what counts toward it.
//
//   A. The real panel (game/ui/thornswood-skills.js, in the page stand-in):
//      a Bulwark who is a Gatherer sees, under the Bulwark line, that a kill
//      of what is not a person counts and that a block, a hit taken, the
//      armour worn and a person killed count for nothing; under the Gatherer
//      line, that each pick counts. Each sentence sits straight under its own
//      line.
//   B. Every class, every half and every school the page lists has its
//      sentence, so no line on the Skill tree is drawn without one.
//   C. The sentence is what the server does: the only place a warrior half
//      is credited is a death, and only when a person killed something that
//      is not a person (game/gamemode/event-handlers.ts).
//
// Read only.
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..', '..');
const CR = String.fromCharCode(13);
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8').split(CR).join('');
const makePage = require('../../tests/fixtures/panel-page');

let pass = 0, fail = 0;
function yes(what, cond, why) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what + (why ? '  (' + String(why).replace(/[\r\n]+/g, ' ') + ')' : '')); }
}
function done() { console.log('\n' + pass + ' passed, ' + fail + ' failed'); process.exitCode = fail ? 1 : 0; }

const source = process.env.SKILLS_UI ? fs.readFileSync(process.env.SKILLS_UI, 'utf8') : read('game/ui/thornswood-skills.js');

const GUIDES = fs.existsSync(path.join(ROOT, 'game', 'ui', 'thornswood-profession-guides.js'))
  ? read('game/ui/thornswood-profession-guides.js') : '';
function rig(mine) {
  const p = makePage();
  p.run('bridge', read('game/ui/thornswood-bridge.js'));
  // The guides the front injects before this panel, which fill the mage's
  // ladder numbers. Built content (#5191), so a checkout without the content
  // laid has none, and the mage lines are then drawn with no sentence.
  if (GUIDES) p.run('guides', GUIDES);
  p.run('skills', source);
  p.win.thornswoodSkills.setData(null, mine);
  p.win.thornswoodSkills.open();
  p.doc.querySelectorAll('.navrow').find((n) => n.querySelector('.k').textContent === 'Skill tree').click();
  // The progress block's children in order: each line, then its sentence.
  p.block = () => {
    const pw = p.doc.getElementById('ts-skills').querySelector('.body').querySelector('.progress');
    return pw ? pw.childNodes.filter((c) => c.className) : [];
  };
  p.pairs = () => {
    const out = [];
    const kids = p.block();
    for (let i = 0; i < kids.length; i++) {
      if (kids[i].className !== 'prow') continue;
      const next = kids[i + 1];
      out.push({ k: kids[i].querySelector('.pk').textContent,
                 how: next && next.className === 'phow' ? next.textContent : '' });
    }
    return out;
  };
  return p;
}

// A. The tester's character: Gatherer, Warrior, Bulwark.
{
  const p = rig({ creating: false, 'class': 'gatherer', profession: 'warrior', half: 'bulwark', schools: [],
    ranks: { gatherer: 'novice', bulwark: 'novice', berserker: 'novice' }, tree: {}, placed: {}, points: 0,
    progress: { bulwark: { next: 'advanced', done: 0, need: 100 }, gatherer: { next: 'advanced', done: 6, need: 100 } } });
  const L = p.pairs();
  const bul = L.find((l) => /bulwark/i.test(l.k));
  const gat = L.find((l) => /gatherer/i.test(l.k));
  yes('A the Bulwark line has a sentence under it', !!bul && !!bul.how, JSON.stringify(L));
  yes('A it says a kill of what is not a person counts', !!bul && /kill/i.test(bul.how) && /not a person/i.test(bul.how), bul && bul.how);
  yes('A and that a block, a hit taken, the armour worn and a person killed count for nothing',
      !!bul && /block/.test(bul.how) && /hit taken/.test(bul.how) && /armour you wear/.test(bul.how) &&
      /person killed by a person counts for nothing/.test(bul.how), bul && bul.how);
  yes('A the Gatherer line says each pick counts', !!gat && /pick/i.test(gat.how) && /one piece of work/.test(gat.how), gat && gat.how);
  const kids = p.block().map((c) => c.className);
  yes('A each sentence sits straight under its own line', kids.join(' ') === 'prow phow prow phow', kids.join(' '));
}

// B. Every class, half and school has a sentence.
{
  const classes = ['hunter', 'fisher', 'gatherer', 'miner', 'farmer', 'woodcutter'];
  const halves = ['bulwark', 'berserker', 'destruction', 'restoration', 'alteration', 'conjuration', 'illusion',
    'blightbrewer', 'physicker', 'hearthcook', 'confectioner', 'platewright', 'edgewright', 'bladebinder',
    'wardweaver', 'liverywright', 'haberdasher', 'woodwright', 'joiner'];
  const progress = {};
  classes.concat(halves).forEach((k) => { progress[k] = { next: 'advanced', done: 1, need: 100 }; });
  const p = rig({ creating: false, 'class': 'miner', profession: 'smith', half: 'platewright', schools: [],
    ranks: {}, tree: {}, placed: {}, points: 0, progress: progress });
  const L = p.pairs();
  const schools = ['Destruction', 'Restoration', 'Alteration', 'Conjuration', 'Illusion'];
  const bare = L.filter((l) => !l.how && (GUIDES || schools.indexOf(l.k) < 0)).map((l) => l.k);
  yes('B every class, half and school the page lists has its sentence' + (GUIDES ? '' : ' (the schools skipped: no guides file laid)'),
      L.length === classes.length + halves.length && !bare.length, L.length + ' lines, without one: ' + JSON.stringify(bare));
  const odd = L.filter((l) => /\{\w+\}/.test(l.how)).map((l) => l.k);
  yes('B and no sentence is drawn with a ladder number left unfilled', !odd.length, JSON.stringify(odd));
}

// C. The words are the server's rule.
{
  const ev = read('game/gamemode/event-handlers.ts');
  const credited = ev.split('\n').filter((l) => /creditWork\(/.test(l) && /st\.half/.test(l));
  const at = ev.indexOf("mp.onDeath = guard('onDeath'");
  const line = ev.indexOf('creditWork(kid, st.half, killPieces(actorId))');
  yes('C a warrior half is credited in one place, the death handler', credited.length === 1 && at >= 0 && line > at, JSON.stringify(credited));
  const before = ev.slice(at, line);
  // A tamed pet's death is not work either (#8109).
  yes('C and only when a person killed something that is not a person, nor a pet',
      /if \(!deadIsPerson && killerIsPerson && !deadIsPet\)/.test(before) && /st\.prof === 'warrior' && st\.half/.test(before));
  const other = fs.readdirSync(path.join(ROOT, 'game', 'gamemode')).filter((f) => /\.ts$/.test(f) && f !== 'event-handlers.ts')
    .filter((f) => /creditWork\([^)]*(bulwark|berserker)/.test(read('game/gamemode/' + f)));
  yes('C nothing else credits Bulwark or Berserker (a block or a hit taken is not work)', !other.length, JSON.stringify(other));
}
done();
