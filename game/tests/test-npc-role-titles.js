'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const standInEngine = require('../../tests/stand-in-engine');
const source=require('../../tests/gamemode-tables.js').joined(fs.readFileSync(path.join(__dirname,'../../game/gamemode.js'),'utf8')),ctx={};
vm.createContext(ctx);vm.runInContext(source.slice(source.indexOf('// NPC POPULATION POLICY BEGIN'),source.indexOf('// NPC POPULATION POLICY END')),ctx);
for(const title of ['Coach Driver','Village Coach Driver','Ferry Operator','Ship Captain']) {
 const calls=[],api=standInEngine({makeProperty(){},setServerMadeNpcPlacements(){},setNpcPlacementExclusions(){},getIdFromDesc:d=>({'1:Skyrim.esm':1,'a:Skyrim.esm':10,'3c:Skyrim.esm':60}[d]),
  getDescFromId:id=>id>=0xff000000?'5':'1:Skyrim.esm',get:(id,key)=>key==='baseDesc'?'a:Skyrim.esm':undefined,set(){},
  callPapyrusFunction:(...args)=>calls.push(args)});
 const row=['1:Skyrim.esm','a:Skyrim.esm','3c:Skyrim.esm',[10,20,30],100,45,'transport','city',null,4,'stop',0,'nord',title];
 const data={version:1,plugins:['Skyrim.esm'],cut:[],keep:[row]},state={pos:[10,20,30],cellOrWorld:60,isHuman:false};
 const seat={world:row[2],pos:[11,22,33],rot:[0,0,45]};
 const options={seats:()=>({'1:Skyrim.esm':seat})};
 const policy=ctx.createNpcPopulation(api,data,data.plugins,null,options);
 assert.equal(policy.configure(1,{...state,isHuman:true}),null);assert.equal(calls.length,0,'a human is never renamed');
 const configured=policy.configure(1,state);
 assert.ok(configured);assert.equal(configured.stand,title==='Village Coach Driver'?true:undefined);assert.equal(calls.length,1,'title is applied during initial admission');
 if(title==='Coach Driver') {
   assert.equal(JSON.stringify(configured.seat),JSON.stringify({pos:seat.pos,rot:seat.rot}));
  
 } else {
   assert.equal(configured.seat,undefined);
 }
 const [kind,klass,method,self,args]=calls[0];
 assert.deepEqual([kind,klass,method,self.desc,args[0],args[1]],['method','ObjectReference','SetDisplayName','1:Skyrim.esm',title,true]);
 policy.configure(1,state);assert.equal(calls.length,1,'ordinary policy reads do not repeatedly rename the actor');
 assert.ok(policy.configure(0xff000005,state));assert.equal(calls[1][3].desc,'5','a dynamic instance must not rename its authored anchor');
 if(title==='Coach Driver') {
   const missing=ctx.createNpcPopulation(api,data,data.plugins);
   assert.throws(()=>missing.configure(1,state),/has no seat/);
 }
 row[13]='Merchant';assert.throws(()=>ctx.createNpcPopulation(api,data,data.plugins),/title/i);
 delete row[13];assert.throws(()=>ctx.createNpcPopulation(api,data,data.plugins),/title/i,'every transport needs its descriptive title');
 row[6]='trader';row[13]='Smith';assert.throws(()=>ctx.createNpcPopulation(api,data,data.plugins),/title/i,'guild titles wait for matching role tables');
}
// Somebody who gives work and trades nothing (#9578): they stand where they were set and nothing kills them.
{
 const row=['1:Skyrim.esm','a:Skyrim.esm','3c:Skyrim.esm',[10,20,30],100,45,'giver','city',null,4,'spot',0,'nord'];
 const api=standInEngine({makeProperty(){},setServerMadeNpcPlacements(){},getIdFromDesc:d=>parseInt(d,16),getDescFromId:()=> '1:Skyrim.esm',
  get:(id,key)=>key==='baseDesc'?'a:Skyrim.esm':undefined,set(){},callPapyrusFunction(){}});
 const policy=ctx.createNpcPopulation(api,{version:1,plugins:['Skyrim.esm'],keep:[row]},['Skyrim.esm']);
 assert.equal(policy.configure(1,{pos:[10,20,30],cellOrWorld:60,isHuman:false}).stand,true);
 assert.equal(policy.keepsAlive(1),true);assert.equal(policy.staffKillable(1),false);
 assert.equal(policy.staffNpcView().protected.length,1);
}
const {population:catalogue,builtVillages}=require('../../tests/fixtures/village-population.js')();
const transport=catalogue.npcs.filter(row=>row.keep&&row.role==='transport');
for(const title of ['Smith','Woodworker','Tailor','Enchanter','Cook','Alchemist']) {
 const names=[],api=standInEngine({makeProperty(){},setServerMadeNpcPlacements(){},getIdFromDesc:d=>parseInt(d,16),getDescFromId:()=> '1:Skyrim.esm',
  get:(id,key)=>key==='baseDesc'?'a:Skyrim.esm':undefined,set(){},callPapyrusFunction:(...args)=>names.push(args)});
 const row=['1:Skyrim.esm','a:Skyrim.esm','3c:Skyrim.esm',[10,20,30],100,360,'trader','city',null,4,'shop',0,'nord',title];
 const data={version:1,plugins:['Skyrim.esm'],keep:[row],merchantRoles:{'1:Skyrim.esm':title}};
 const policy=ctx.createNpcPopulation(api,data,data.plugins);
 assert.ok(policy.configure(1,{pos:[10,20,30],cellOrWorld:60,isHuman:false}));
 assert.equal(names[0][4][0],title);
 data.merchantRoles['1:Skyrim.esm']='Merchant';
 assert.throws(()=>ctx.createNpcPopulation(api,data,data.plugins),/title/i,'an unrelated role map cannot authorize a title');
}
vm.runInContext(source.slice(source.indexOf('// NPC POPULATION DATA BEGIN'),source.indexOf('// NPC POPULATION DATA END'))+'\nglobalThis.runtime=NPC_POPULATION_DATA;',ctx);
assert.equal(transport.length,27+builtVillages.length);const counts={};
for(const row of transport) {
 const compact=ctx.runtime.keep.find(item=>item[0]===row.ref);assert.ok(compact);assert.equal(compact[13],row.displayName);
 counts[row.displayName]=(counts[row.displayName]||0)+1;
}
const expected={'Ferry Operator':16,'Ship Captain':2,'Coach Driver':9};
if(builtVillages.length) expected['Village Coach Driver']=builtVillages.length;
assert.deepEqual(counts,expected);
for(const village of builtVillages) {
 const npc=transport.find(row=>row.ref===village.ref);
 assert.ok(npc);assert.equal(npc.displayName,'Village Coach Driver');assert.equal(npc.base,village.base);
 const compact=ctx.runtime.keep.find(row=>row[0]===village.ref);
 assert.ok(compact);assert.equal(compact[13],'Village Coach Driver');
}
assert.equal(ctx.runtime.keep.filter(row=>row[13]!==undefined).length,87+builtVillages.length,'transport and sixty guild roles are named at initial admission');
console.log('PASS descriptive NPC role titles use native names, correct instances and initial admission');
console.log('1 passed, 0 failed');
