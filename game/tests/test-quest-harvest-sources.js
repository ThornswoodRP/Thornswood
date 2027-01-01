'use strict';
const assert=require('node:assert/strict');
const {createQuestHarvestSources}=require('../../game/quest-resource-sources');
const rows=require('../../game/data/merchant-scarce-harvest.json').sources;
const standInEngine = require('../../tests/stand-in-engine');
const copy=v=>JSON.parse(JSON.stringify(v));
function fixture() {
 const ids=new Map(),descs=new Map(),records=new Map(),objects=new Map();let next=1000;
 const id=desc=>{if(!ids.has(desc)){const n=parseInt(desc.split(':')[0],16);ids.set(desc,n);descs.set(n,desc);}return ids.get(desc);};
 const record=(desc,type,fields=[])=>{const n=id(desc);records.set(n,{record:{id:n,type,flags:0,fields},toGlobalRecordId:raw=>raw});return n;};
 for(const row of rows) {
  const base=record(row.base,'ACTI');record(row.item,'INGR');record(row.world,'WRLD');
  const name=Buffer.alloc(4);name.writeUInt32LE(base);const data=Buffer.alloc(24);row.position.forEach((v,i)=>data.writeFloatLE(v,i*4));
  const ref=record(row.reference,'REFR',[{type:'NAME',data:name},{type:'DATA',data}]);
  objects.set(ref,{baseDesc:row.base,isDisabled:false,locationalData:{cellOrWorldDesc:row.world,pos:row.position.slice()}});
 }
 objects.set(10,{locationalData:{cellOrWorldDesc:rows[0].world,pos:rows[0].position.slice()}});
 const mp=standInEngine({getIdFromDesc:id,getDescFromId:n=>descs.get(n),lookupEspmRecordById:n=>records.get(n),
  get:(n,key)=>objects.get(n)?.[key]});
 return {mp,id,records,objects};
}
{
 const w=fixture(),sources=createQuestHarvestSources(w.mp,rows),ref=w.id(rows[0].reference);
 assert.equal(sources.contains(rows[0].reference),true);assert.equal(sources.contains('other:Skyrim.esm'),false);
 assert.equal(sources.verify(10,ref),true);
 for(const defect of ['disabled','deleted','base','world','position','actor-world','reach','missing','mapping']) {
  const f=fixture(),checked=createQuestHarvestSources(f.mp,rows),n=f.id(rows[0].reference),source=f.objects.get(n),actor=f.objects.get(10);
  if(defect==='disabled')source.isDisabled=true;
  if(defect==='deleted')f.records.get(n).record.flags=0x20;
  if(defect==='base')source.baseDesc='other:Skyrim.esm';
  if(defect==='world')source.locationalData.cellOrWorldDesc='3c:Skyrim.esm';
  if(defect==='position')source.locationalData.pos[0]+=129;
  if(defect==='actor-world')actor.locationalData.cellOrWorldDesc='3c:Skyrim.esm';
  if(defect==='reach')actor.locationalData.pos[0]+=401;
  if(defect==='missing')f.objects.delete(n);
  if(defect==='mapping')f.records.get(n).toGlobalRecordId=()=>123;
  assert.equal(checked.verify(10,n),false,defect);
 }
}
for(const defect of ['header','disabled','item','world','duplicate','nan','missing-name']) {
 const w=fixture(),bad=copy(rows),ref=w.id(rows[0].reference);
 if(defect==='header')w.records.get(ref).record.type='ACHR';
 if(defect==='disabled')w.objects.get(ref).isDisabled=true;
 if(defect==='item')w.records.get(w.id(rows[0].item)).record.type='MISC';
 if(defect==='world')w.records.get(w.id(rows[0].world)).record.type='CELL';
 if(defect==='duplicate')bad[1]=copy(bad[0]);
 if(defect==='nan')bad[0].position[0]=NaN;
 if(defect==='missing-name')w.records.get(ref).record.fields=[];
 assert.throws(()=>createQuestHarvestSources(w.mp,bad),/harvest source/i,defect);
}
console.log('PASS exact native harvest sources, live disable/deletion, world, bounds, reach and typed source evidence');


const {validateScarceHarvest}=require('../../scripts/dev/MerchantScarceHarvestSources');
const doc=require('../../game/data/merchant-scarce-harvest.json'),population=require('../../game/data/npc-population.json');
assert.equal(validateScarceHarvest(doc,population).sources.length,8);
for(const key of ['reference','base','world','position','item','rank','returnMinutes']) {
 const bad=copy(doc);bad.sources[0][key]=key==='position'?[0,0,0]:'invalid';
 assert.throws(()=>validateScarceHarvest(bad,population),/source evidence/,key);
}
const bad=copy(population);bad.loadOrder[0].sha256='bad';
assert.throws(()=>validateScarceHarvest(doc,bad),/source evidence/);
{const rebuilt=copy(population);rebuilt.loadOrder.find(r=>r.name==='Thornswood-Last.esp').sha256='0'.repeat(64);
 assert.equal(validateScarceHarvest(doc,rebuilt).sources.length,doc.sources.length,'a rebuilt own plugin keeps the evidence (#613)');}
{const grown=copy(population);grown.loadOrder.splice(grown.loadOrder.length-1,0,{name:'New Revision.esp',sha256:'1'.repeat(64)});
 const {loadOrderSha256}=require('../../scripts/dev/MerchantLoadOrderPin.js');
 assert.throws(()=>validateScarceHarvest(doc,grown),/source evidence/,'evidence from the order before a move is refused');
 const again={...copy(doc),loadOrderSha256:loadOrderSha256(grown)};
 assert.equal(validateScarceHarvest(again,grown).sources.length,doc.sources.length,'measured again in a moved order that moves no source, it holds (#5191)');
 const shifted=copy(again);shifted.sources[0].position[0]+=1;
 assert.throws(()=>validateScarceHarvest(shifted,grown),/source evidence/,'a source a move shifted is a new pin');}

// Exercise the generated production exports, rather than replacing them with
// the controllable adapters used by the harvesting transaction fixture.
{
 const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
 const gm=require('../../tests/gamemode-tables.js').joined(fs.readFileSync(path.join(__dirname,'../../game/gamemode.js'),'utf8'));
 const begin=gm.indexOf('// MERCHANT TRADING BUNDLE BEGIN');
 const end=gm.indexOf('// MERCHANT TRADING BUNDLE END',begin);
 const context={require,Buffer,Uint8Array};vm.createContext(context);
 vm.runInContext(gm.slice(begin,end)+'\nthis.api=MERCHANT_TRADING;',context);
 assert.equal(typeof context.api.scarceHarvest,'function');
 assert.equal(typeof context.api.createQuestHarvestSources,'function');
 const data=context.api.scarceHarvest(),native=fixture();
 assert.equal(JSON.stringify(data),JSON.stringify(doc),'the production source manifest matches its validated input');
 const sources=context.api.createQuestHarvestSources(native.mp,data.sources);
 assert.equal(sources.verify(10,native.id(doc.sources[0].reference)),true);
 native.objects.get(native.id(doc.sources[0].reference)).isDisabled=true;
 assert.equal(sources.verify(10,native.id(doc.sources[0].reference)),false);
 console.log('PASS generated production harvest exports and actual native source validation');
}
console.log('2 passed, 0 failed');
