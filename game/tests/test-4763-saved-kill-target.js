'use strict';
// An actual pre-change target: generic Dungeon + Cave-set metadata must not
// invalidate accepted work. This uses the unchanged canonical contract module.
// A published job says who to beat and where. The tier, the return, the leash,
// the cap and the habitat are the cast's: a place that gets a tier moves them,
// and the job goes on (#10092).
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
  '664f4': ['3053f','giant'], 'bb986': ['23aae','giant']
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
function changed(edit) {
  const data = copy(compact); edit(data.keep.find(row=>row[0] === target.ref)); return data;
}
const tiered = changed(row=>{row[4] = 64; row[5] = 90; row[7] = 'cave'; row[8] = 4; row[9] = 42;});
assert.equal(create(tiered).verified(saved,spec.id),true,'a place that gets a tier keeps its jobs');
states.get(id).lifeGeneration = 1;
const place = states.get(id).pos.slice(), again = {open:{},expected:{v:1,open:{},cool:{}}};
states.get(id).isDead = false;
assert.equal(create(tiered).take(again,spec.id).ok,true,'and gives them');
states.get(id).isDead = true;
states.get(id).pos = [place[0]+65,place[1],place[2]];
assert.equal(create(tiered).credit(again,1,id).ok,false,'the leash that counts is the one the cast has now');
states.get(id).pos = [place[0]+63,place[1],place[2]];
assert.equal(create(tiered).credit(again,1,id).ok,true,'and a kill inside it is paid');
for (const [what,edit] of Object.entries({
  'another room': row=>{row[2] = '1:Skyrim.esm';},
  'another spot': row=>{row[3][0] += 1;},
  'another race': row=>{row[12] = 'mudcrab';},
  'no enemy any more': row=>{row[6] = 'resident';},
  'an ambusher': row=>{row[11] = row[11] ^ 2;},
  'no leash': row=>{row[4] = 0;}
})) assert.throws(()=>create(changed(edit)),/kill source disagrees/i,what+' is refused');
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
console.log('PASS a job goes on when its place gets a tier, and is refused when who or where changes');
console.log('2 passed, 0 failed');
