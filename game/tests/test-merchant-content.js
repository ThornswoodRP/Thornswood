'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.join(__dirname,'..','..'),doc=JSON.parse(fs.readFileSync(path.join(root,'game/data/quest-content.json'),'utf8'));
const buf=fs.readFileSync(path.join(root,'game/content/Thornswood-Content.esp')),records=new Map();
function fields(data) {
 const out=new Map();let at=0,wide=null;
 while(at<data.length) {
  assert(at+6<=data.length);const tag=data.toString('ascii',at,at+4);let size=data.readUInt16LE(at+4);at+=6;
  assert(at+size<=data.length);
  if(tag==='XXXX'){assert.equal(size,4);wide=data.readUInt32LE(at);at+=size;continue;}
  if(wide!==null){size=wide;wide=null;assert(at+size<=data.length);}
  assert(!out.has(tag),'duplicate field '+tag);out.set(tag,data.subarray(at,at+size));at+=size;
 }
 assert.equal(wide,null);return out;
}
// Only the new authored records have single fields. Other records can contain
// repeated effects and inventory rows, so decode those only when selected.
function walk(start,end,groups=[]) {
 for(let at=start;at<end;) {
  assert(at+24<=end);const tag=buf.toString('ascii',at,at+4),size=buf.readUInt32LE(at+4);
  const next=at+(tag==='GRUP'?size:24+size);assert(next<=end&&next>at);
  if(tag==='GRUP')walk(at+24,next,groups.concat([[buf.readUInt32LE(at+8),buf.readInt32LE(at+12)]]));
  else {const id=buf.readUInt32LE(at+12);assert(!records.has(id));records.set(id,{tag,flags:buf.readUInt32LE(at+8),body:buf.subarray(at+24,next),groups});}
  at=next;
 }
}
walk(24+buf.readUInt32LE(4),buf.length);
const fid=desc=>0x05000000+parseInt(desc.split(':')[0],16),text=b=>b.toString('utf8').replace(/\0$/,'');
assert.equal(doc.version,1);assert.equal(doc.items.length,7);assert.equal(Object.keys(doc.sites).length,9);
const sealedCase=doc.items.find(r=>r.key==='case'),dispatch=doc.items.find(r=>r.key==='dispatch');
assert.equal(dispatch.model,sealedCase.model,'dispatch is the same kind of sealed case');
// The token table on docs/systems/merchant-quest-content.md names each
// token's reference and model source as this data does (#4225: the page once
// gave the dispatch the seal's parchment).
{
 const page=fs.readFileSync(path.join(root,'docs/systems/merchant-quest-content.md'),'utf8');
 const rows=new Map([...page.matchAll(/^\| ([^|]+?) \| `([^`]+)` \| [^|`]*`([^`]+)` \|$/gm)].map(m=>[m[1],{ref:m[2],source:m[3]}]));
 for(const row of doc.items)assert.deepEqual(rows.get(row.name),{ref:row.ref,source:row.modelSource},'the page\'s token table row for '+row.name);
}
assert.deepEqual(dispatch.bounds,sealedCase.bounds);
for(const [i,row] of doc.items.entries()) {
 assert.equal(fid(row.ref),0x05017000+i);const r=records.get(fid(row.ref));assert(r,'missing '+row.ref);assert.equal(r.tag,'MISC');assert.equal(r.flags,0);
 const f=fields(r.body);assert.deepEqual([...f.keys()],['EDID','OBND','FULL','MODL','KSIZ','KWDA','DATA']);
 assert.equal(f.get('KSIZ').readUInt32LE(),0);assert.equal(f.get('KWDA').length,0);
 assert.equal(text(f.get('EDID')),row.edid);assert.equal(text(f.get('FULL')),row.name);assert.equal(text(f.get('MODL')),row.model);
 assert.deepEqual(Array.from({length:6},(_,i)=>f.get('OBND').readInt16LE(2*i)),row.bounds);
 assert.equal(f.get('DATA').length,8);assert.equal(f.get('DATA').readUInt32LE(),0);assert.equal(f.get('DATA').readFloatLE(4),Math.fround(row.weight));
}
const ledger=records.get(0x05017100);assert(ledger,'dedicated ledger activator missing');assert.equal(ledger.tag,'ACTI');
assert.deepEqual([...fields(ledger.body).keys()],['EDID','OBND','FULL','MODL']);
const expectedKeys=Array.from({length:8},(_,i)=>'longfin'+(i+1)).concat('ledger');assert.deepEqual(Object.keys(doc.sites),expectedKeys);
// Sea water uses Tamriel DNAM's default height -14000: these CELLs have
// HasWater and XCLW's max-float sentinel. A seabed clam is not a reachable
// surface fishing marker, even though its CELL and world are correct.
for(const key of expectedKeys.filter(k=>k!=='ledger'))assert(Math.abs(doc.sites[key].pos[2]+14000)<=128,'longfin marker must be reachable from the recorded sea surface: '+key);
for(const [i,key] of expectedKeys.entries()) {
 const row=doc.sites[key],r=records.get(0x05017200+i);assert(r,'missing placement '+key);assert.equal(r.tag,'REFR');assert.equal(r.flags,0);
 assert.equal(fid(row.ref),0x05017200+i);const f=fields(r.body);assert.deepEqual([...f.keys()],['EDID','NAME','DATA']);assert.equal(text(f.get('EDID')),'ThornswoodQuestSite'+key[0].toUpperCase()+key.slice(1));assert.equal(f.get('NAME').readUInt32LE(),fid(row.base));
 assert.equal(f.get('DATA').length,24);const values=Array.from({length:6},(_,i)=>f.get('DATA').readFloatLE(4*i));
 assert.deepEqual(values,row.pos.concat([0,0,row.angle*Math.PI/180]).map(Math.fround));
 const cell=parseInt(row.cell.split(':')[0],16);assert(r.groups.some(g=>g[0]===cell&&g[1]===9));
 if(key==='ledger') {assert.equal(row.cell,'133c9:Skyrim.esm');assert.equal(row.base,'17100:Thornswood-Content.esp');assert.equal(row.pos[2],row.anchorPosition[2]+12);}
 else {assert.equal(row.base,'154a5:Thornswood-Content.esp');assert.equal(row.pos[0],row.anchorPosition[0]+48);assert.equal(row.pos[1],row.anchorPosition[1]);assert.equal(row.pos[2],doc.seaWater.height-doc.seaWater.depth);assert.equal(row.space,'3c:Skyrim.esm');}
}
// Every old station and every new quest placement is accounted for. An extra
// accidental placement cannot hide behind filtering to the station bases.
const stations=JSON.parse(fs.readFileSync(path.join(root,'game/data/station-sites.json'),'utf8')).sites;
const expected=new Set(Object.values(stations).filter(r=>r.standBy!=='server').concat(Object.values(doc.sites)).map(r=>fid(r.ref)));
// Closed ferry passenger cabins share this plugin. Account for each new
// fixture only after checking its exact identity, parent cell, and base.
for(let i=0;i<5;i++) {
 const cell=0x05029000+i, cabin=records.get(cell);
 assert(cabin&&cabin.tag==='CELL','missing ferry cabin '+i);
 assert(fields(cabin.body).get('DATA').readUInt16LE(0)&1,'ferry cabin must be an interior');
 for(let j=0;j<24;j++) {
  const id=0x05029100+i*0x20+j, ref=records.get(id);
  assert(ref&&ref.tag==='REFR','missing ferry fixture '+i+'/'+j);
  const f=fields(ref.body);
  assert.deepEqual([...f.keys()],['EDID','NAME','DATA']);
  assert.equal(f.get('NAME').readUInt32LE(0),j<12?0x985a2:j<22?0x98594:0x88237);
  assert(ref.groups.some(g=>g[0]===cell&&g[1]===9),'ferry fixture belongs to its own cabin');
  expected.add(id);
 }
}
// The dungeon tier copies (#8100) and the creation cellar (#9614) are copied
// rooms, held by their own harnesses: each placement in a copied tier room, a thing
// written over in a place's own rooms, taken out of the world or locked (#8854),
// and the cellar's own range and its nine hall doors in the cellar.
{
 // A record of the masters keeps their number: the plugin's own is 05.
 const MASTERS=['skyrim.esm','update.esm','dawnguard.esm','hearthfires.esm','dragonborn.esm'];
 const overId=desc=>{const [id,owner]=desc.split(':'),i=MASTERS.indexOf(owner.toLowerCase());assert(i>=0,desc+' is no master\'s');return i*0x1000000+parseInt(id,16);};
 const {placements,embassyMarker}=require('../../tests/dungeon-tier-placements');
 const tier=placements(root,desc=>desc.endsWith(':Thornswood-Content.esp')?fid(desc):overId(desc));
 const cellar=JSON.parse(fs.readFileSync(path.join(root,'game/data/creation-cellar.json'),'utf8'));
 const doors=new Set(Object.values(JSON.parse(fs.readFileSync(path.join(root,'game/data/chargen.json'),'utf8')).hallDoors||{}).map(d=>fid(d.ref)));
 const cellarCell=new Set([fid(cellar.cell)]),from=fid(cellar.refs),to=fid(cellar.refsEnd);
 const placed=[...records].filter(([,r])=>r.tag==='REFR').map(([id,r])=>({...r,fid:id}));
 assert.deepEqual(tier.wrongOutside(placed,r=>fields(r.body).get('XLOC')),[],'what a dungeon names outside its rooms is switched off or locked');
 const {portMarker}=require('../../tests/port-markers');
 const editorId=ref=>text(fields(ref.body).get('EDID')||Buffer.alloc(0));
 for(const r of placed) {
  if(embassyMarker(r,editorId)||portMarker(r,editorId))expected.add(r.fid);
  if(tier.declares(r)||(((r.fid>=from&&r.fid<=to)||doors.has(r.fid))&&tier.inCell(r,cellarCell)))expected.add(r.fid);
 }
}
assert.deepEqual(new Set([...records].filter(([,r])=>r.tag==='REFR').map(([id])=>id)),expected);
// Content can precede its runtime release. The newly placed FLOR markers
// must not become ordinary unbounded fishing while that controller is absent.
{
 const vm=require('node:vm'),gm=fs.readFileSync(path.join(root,'game/gamemode.js'),'utf8');
 const start=gm.indexOf('function fish(actorId'),end=gm.indexOf('\n}',start)+2;
 let grants=0;const longfin='154a5:Thornswood-Content.esp',clam='85f80:Skyrim.esm';
 const context={isFish:()=>true,LONGFIN_WATER:longfin,FISH_BY_BASE:{[longfin]:{rank:'master',name:'Longfin',from:'Water',produce:'106e1b:Skyrim.esm'},
  [clam]:{rank:'novice',name:'Clam Meat',from:'Clam',produce:'ec03:Skyrim.esm'}},withinResourceReach:()=>true,
  __thornswoodResourceStock:{left:()=>0,take(ref,span,give){return {ok:give()};}},
  classGate:()=>null,toolGate:()=>null,poleTooWeak:()=>null,rankStep:()=>3,rankWord:v=>v,
  RANK_LADDER:['novice','advanced','expert','master'],FISH_TUNING:{cooldownMs:{novice:600000,master:14400000},yieldByStep:{3:[2,4]}},
  randInt:()=>4,addItemsAtomic:()=>{grants++;return true;},creditWork:()=>'',economyGathered:()=>{},wearTool:()=>'',waitWord:String};
 vm.runInNewContext(gm.slice(start,end),context);
 assert.match(context.fish(1,999999,longfin),/unavailable/);assert.equal(grants,0);
 assert.equal(context.fish(1,999999,clam),null);assert.equal(grants,0,'a pole takes nothing at a trap water');
}
const {spawnSync}=require('node:child_process');
const code=String.raw`
import copy,importlib.util,json
from pathlib import Path
spec=importlib.util.spec_from_file_location('quest_content_writer','scripts/mods/Add-ContentRecords.py')
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
good=json.loads(Path('game/data/quest-content.json').read_text(encoding='utf-8'))
real_load=json.load
cases=[]
bad=copy.deepcopy(good);bad['items'].pop();cases.append(bad)
bad=copy.deepcopy(good);bad['items'][0]['ref']=bad['items'][1]['ref'];cases.append(bad)
bad=copy.deepcopy(good);bad['sites']['ledger']['base']='ed045:Skyrim.esm';cases.append(bad)
bad=copy.deepcopy(good);bad['sites']['longfin1']['pos'][0]+=1;cases.append(bad)
bad=copy.deepcopy(good);bad['sites']['longfin1']['pos'][0]=float('nan');cases.append(bad)
bad=copy.deepcopy(good);bad['sites']['longfin1']['interior']=True;cases.append(bad)
bad=copy.deepcopy(good);bad['items'][0]['bounds']=[0]*5;cases.append(bad)
bad=copy.deepcopy(good);bad['seaWater']['height']=0;cases.append(bad)
bad=copy.deepcopy(good);bad['sites']['longfin1']['pos'][2]=bad['sites']['longfin1']['anchorPosition'][2];cases.append(bad)
for bad in cases:
 m.json.load=lambda ignored:bad
 try:m.quest_content()
 except ValueError:pass
 else:raise AssertionError('invalid content declaration accepted')
# The plugin is written from nothing (#5191): a quest record's form id or
# editor id taken by another record the tool writes stops the build.
m.json.load=real_load
made=m.thornswood_records(m.clam01(),[])
assert len({r.fid for r in made})==len(made),'two records share a form id'
assert len({r.editor_id() for r in made})==len(made),'two records share an editor id'
quest={r.fid for r in m.quest_records()}
assert quest and quest<={r.fid for r in made},'the quest records are among those the tool writes'
`;
const result=spawnSync('python',['-c',code],{cwd:root,encoding:'utf8'});assert.equal(result.status,0,result.stdout+result.stderr);
console.log('PASS seven inert retrieval tokens, eight distinct longfin markers, dedicated non-skill ledger and exact placement union');
