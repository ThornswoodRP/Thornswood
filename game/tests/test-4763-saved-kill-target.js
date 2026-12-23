'use strict';
// An actual pre-change target: generic Dungeon + Cave-set metadata must not
// invalidate accepted work. This uses the unchanged canonical contract module.
// The target's cap is its tier's today, the designer's 14 (#8887): the quest
// table and the cast come out of one build, and accepted work saves no cap.
const assert = require('node:assert/strict');
const {createKillContracts} = require('../kill-contracts');
const population = require('../data/npc-population.json');
const compact = require('../../tests/gamemode-tables').table('NPC_POPULATION_DATA');
const target = require('../../tests/fixtures/4763-saved-kill-target.json');
const standInEngine = require('../../tests/stand-in-engine');
const copy = value => JSON.parse(JSON.stringify(value));
const ids = new Map(), states = new Map();
population.npcs.filter(row => row.keep).forEach((row,index) => {
  ids.set(row.ref,index+100);
  states.set(index+100,{ref:row.ref,base:row.base,world:row.world || row.cell,pos:row.pos.slice(),
    race:row.species === 'sabre-cat' ? 'SabreCatRace' : row.species+'Race',profileId:-1,isHuman:false,
    isDead:false,isServerControlled:true,lifeGeneration:0,runtimeLifeIdentity:'100'});
});
const mp = standInEngine({getIdFromDesc:ref=>ids.get(ref),getDescFromId:id=>states.get(id).ref,
  getNpcAIState:id=>copy(states.get(id)),
  get:(id,key)=>key === 'baseDesc' ? states.get(id).base : key === 'worldOrCellDesc' ? states.get(id).world : undefined});
const spec = {id:'q-4763-saved-source',kind:'kill',merchant:{hold:'the Pale'},count:1,targets:[target]};
const create = (data, definition = spec) => createKillContracts({mp,population:data,expandedRows:[definition],
  raceOf:id=>states.get(id).race,identity:id=>id === 1 ? 'human-session' : null});
const legacy = copy(compact);
delete legacy.leveledBases;
const authoredSources = {
  '50533': ['b623b','imperial'], '50549': ['b6fcd','imperial'],
  '5054a': ['1e79f','breton'], '5054e': ['b623b','imperial'],
  '19f3e': ['1e7a4','bear'], '1d219': ['2d1e0','skeleton'],
  '380b3': ['52543','skeleton'], '380b5': ['524e5','skeleton'], '380b7': ['524e5','skeleton'],
  '33f9f': ['3053f','giant'], '33fa3': ['3053f','giant']
};
function legacyBase(ref, base, species) {
  const kept = legacy.keep.find(row => row[0] === ref);
  kept[1] = base;
  kept[12] = species;
}
for (const [local,[base,species]] of Object.entries(authoredSources))
  legacyBase(local+':Skyrim.esm',base+':Skyrim.esm',species);
legacyBase(target.ref,target.base,target.species);
const live = copy(states.get(ids.get(target.ref)));
states.get(ids.get(target.ref)).base = target.base;
const before = create(legacy), book = {open:{},expected:{v:1,open:{},cool:{}}};
assert.equal(before.take(book,spec.id).ok,true,'the historical exact target can be accepted');
states.set(ids.get(target.ref),live);
const saved = copy(book), after = create(compact);
assert.equal(after.verified(saved,spec.id),true,'saved work still verifies after controller recreation');
const id = ids.get(target.ref);
states.get(id).isDead = true;
states.get(id).base = '1:Skyrim.esm';
assert.equal(after.credit(saved,1,id).ok,false,'an unrelated current base earns no credit');
states.get(id).base = compact.keep.find(row => row[0] === target.ref)[1];
assert.equal(after.credit(saved,1,id).ok,true,'the historical target still credits the accepted work');
assert.equal(after.ready(saved,spec.id),true,'the accepted work can complete without target migration');
assert.equal(after.credit(saved,1,id).ok,false,'the same life still credits only once');
const relabeled = copy(compact); relabeled.keep.find(row=>row[0] === target.ref)[7] = 'cave';
assert.throws(()=>create(relabeled),/kill source disagrees/i,'a habitat-only change remains rejected by the strict validator');
if (compact.leveledBases?.[target.ref]) {
  const actual = compact.keep.find(row=>row[0]===target.ref)[1];
  const afterDraw = {...spec,targets:[{...target,base:actual}]};
  assert.equal(create(compact,afterDraw).verified(saved,spec.id),true,
    'an exact published drawn base is also recognized');
}
const wrongParent = copy(compact);
wrongParent.leveledBases = {...wrongParent.leveledBases,[target.ref]:'1:Skyrim.esm'};
assert.throws(()=>create(wrongParent),/kill source disagrees/i,'unrelated authored list parent is refused');
console.log('PASS accepted historical kill target survives materialization, completes and rejects replay');
console.log('PASS a habitat-only target change is still refused without weakening the validator');
