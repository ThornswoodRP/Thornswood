'use strict';
/*
  test-4775-camp-distinct-bandits.js

      node game/tests/test-4775-camp-distinct-bandits.js

  #4775. The Halted Stream Camp contract says to kill three bandits, but a
  kill was told apart only by its bandit and that bandit's life, so one
  bandit killed in three lives (it comes back after its return time)
  finished it. Three bandits means three of the camp's own, as
  docs/systems/quest-locations.md already says: three distinct kills.

    K  the kill contracts with a population of their own: one bandit in
       three lives is credited once and the contract is not done; three
       different bandits finish it; a one-kill contract still counts the
       same creature again in a new life once abandoned and taken again
    T  the words people read say different bandits

  Reads game/kill-contracts.js and the two texts. Writes nothing.
*/
const fs = require('fs');
const path = require('path');
const { createKillContracts } = require('../../game/kill-contracts');
const standInEngine = require('../../tests/stand-in-engine');

const ROOT = path.join(__dirname, '..', '..');
const read = p => fs.readFileSync(path.join(ROOT, p), 'utf8').split(String.fromCharCode(13)).join('');
let pass = 0, fail = 0;
function yes(what, ok) { console.log((ok ? 'PASS  ' : 'FAIL  ') + what); ok ? pass++ : fail++; }
const clone = v => JSON.parse(JSON.stringify(v));

// The authored sources, read from the module itself so this never drifts.
const SRC = read('game/kill-contracts.js');
const BANDITS = { '50533': 'imperial', '50549': 'imperial', '5054a': 'breton', '5054e': 'imperial' };
const SPECIES = { wolf: 'wolf', sabre: 'sabre-cat', bear: 'bear', barrow: 'skeleton', giant: 'giant' };
const keep = [], states = new Map(), ids = new Map();
let n = 100;
for (const m of SRC.matchAll(/\{id:'(\w+)',[^\n]*?world:'(\w+)'(?:,bounds:\[([^\]]*)\])?[\s\S]*?refs:\{([^}]*)\}\}/g)) {
  const id = m[1], world = m[2] + ':Skyrim.esm';
  const b = m[3] ? m[3].split(',').map(Number) : null;
  const pos = b ? [(b[0] + b[1]) / 2, (b[2] + b[3]) / 2, 0] : [0, 0, 0];
  for (const pair of m[4].matchAll(/'(\w+)':'(\w+)'/g)) {
    const ref = pair[1] + ':Skyrim.esm', base = pair[2] + ':Skyrim.esm';
    const species = id === 'camp' ? BANDITS[pair[1]] : SPECIES[id];
    keep.push([ref, base, world, pos.slice(), 2048, 45, id === 'camp' ? 'enemy' : 'animal', 'x', 1, 1, 'b', 0, species]);
    const at = n++;
    ids.set(ref, at);
    states.set(at, { ref: ref, base: base, world: world, pos: pos.slice(),
      race: species === 'sabre-cat' ? 'SabreCatRace' : species + 'Race',
      profileId: -1, isHuman: false, isDead: false, isServerControlled: true, lifeGeneration: 0, runtimeLifeIdentity: String(at) });
  }
}
const mp = standInEngine({
  getIdFromDesc: ref => ids.get(ref), getDescFromId: id => states.get(id).ref,
  getNpcAIState: id => clone(states.get(id)),
  get: (id, key) => key === 'baseDesc' ? states.get(id).base : key === 'worldOrCellDesc' ? states.get(id).world : undefined
});
const svc = createKillContracts({ mp: mp, population: { keep: keep }, raceOf: id => states.get(id).race, identity: id => id === 1 ? 'human-session' : null });
const held = () => ({ open: {}, expected: { v: 1, open: {}, cool: {} } });
// A body dies, or comes back as its next life.
function die(ref) { states.get(ids.get(ref)).isDead = true; return ids.get(ref); }
function rise(ref) { const s = states.get(ids.get(ref)); s.isDead = false; s.lifeGeneration++; }

// ================================================================== K
const camp = svc.rows.find(r => r.id === 'camp');
yes('K0 the camp contract asks for three, of ' + (camp && camp.refs.length) + ' bandits', !!camp && camp.count === 3 && camp.refs.length >= 3);
{
  const b = held();
  svc.take(b, 'camp');
  const one = camp.refs[0];
  const first = svc.credit(b, 1, die(one));
  rise(one); const second = svc.credit(b, 1, die(one));
  rise(one); const third = svc.credit(b, 1, die(one));
  yes('K1 one bandit killed in three lives is credited once (' + [first.ok, second.ok, third.ok].join(', ') + '; ' + (second.why || '') + ')',
      first.ok && !second.ok && !third.ok && b.open.camp.kills === 1);
  yes('K2 and the contract is not done', svc.ready(b, 'camp') === false);
  rise(one);
  const two = svc.credit(b, 1, die(camp.refs[1]));
  const three = svc.credit(b, 1, die(camp.refs[2]));
  yes('K3 two more of the camp\'s own bandits finish it', two.ok && three.ok && b.open.camp.kills === 3 && svc.ready(b, 'camp') === true);
  yes('K4 three different bandits, each credited once',
      new Set(b.open.camp.credited.map(c => c.ref)).size === 3);
}
{
  const wolf = svc.rows.find(r => r.id === 'wolf').refs[0];
  const b = held();
  svc.take(b, 'wolf');
  yes('K5 a one-kill contract counts its creature', svc.credit(b, 1, die(wolf)).ok && svc.ready(b, 'wolf'));
  svc.abandon(b, 'wolf');
  b.expected = { v: 1, open: clone(b.open), cool: {}, killHistory: clone(b.killHistory) };
  rise(wolf);
  svc.take(b, 'wolf');
  yes('K6 and the same creature in a new life, on a contract taken again', svc.credit(b, 1, die(wolf)).ok && svc.ready(b, 'wolf'));
}

// ================================================================== T
const quests = read('game/gamemode/custom-quests.ts');
const page = read('docs/systems/quests.md');
yes('T1 the contract says three different bandits', /check: 'You kill three different bandits in the camp they name\.'/.test(quests));
yes('T2 and so does the quests page', /\| The camp \| You kill three different bandits in the camp they name\. \|/.test(page));

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
