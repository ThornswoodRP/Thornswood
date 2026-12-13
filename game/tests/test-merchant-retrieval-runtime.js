'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const {setup,h,data}=require('../../tests/merchant-retrieval-fixture');

for(const row of data.sources) {
 const s=setup();assert(s.w.svc.describe(500,s.id(row.merchant)).some(r=>r.id===row.quest&&r.canTake),row.quest+' panel');
 const wrong=data.sources.find(r=>r.role!==row.role).merchant;
 assert.equal(s.w.svc.act(500,'take',row.quest,null,s.id(wrong)).ok,false,'another role cannot offer '+row.quest);
 assert.equal(s.take(row).ok,true,row.quest+' take');assert.equal(h.have(500,row.item),0);
 assert.equal(s.pickup(row),'You take it.');assert.equal(h.have(500,row.item),1);
 assert.equal(s.pickup(row),'You already have this quest item.');assert.equal(h.have(500,row.item),1);
 assert.equal(s.finish(row).ok,true);assert.equal(h.have(500,row.item),0);
 assert.equal(h.have(500,'f:Skyrim.esm'),row.gold);assert.equal(h.form(500).props.thornswoodQuests.cool[row.quest],h.clock.now+row.hours*3600000);
 assert.equal(s.finish(row).ok,false);assert.equal(h.have(500,'f:Skyrim.esm'),row.gold);
}
{
 const s=setup(),row=data.sources.find(r=>r.quest==='locket'),ledger=data.sources.find(r=>r.quest==='ledger');
 const gm=require('../../tests/gamemode-tables.js').joined(fs.readFileSync(require('node:path').join(__dirname,'../../game/gamemode.js'),'utf8'));
 const hook=gm.match(/^mp\.onActivate = guard\('onActivate',[\s\S]*?^\}\);/m)[0];
 const ref=s.id(row.reference),ledgerRef=s.id(ledger.reference);
 const events=[],notes=[];
 let locked=false;
 s.w.ctx.guard=(name,fn)=>fn;
 s.w.ctx.notify=(_actor,line)=>notes.push(line);
 s.w.ctx.benchGate=()=>null;
 const get=s.w.ctx.mp.get;
 s.w.ctx.mp.get=(id,key)=>key==='baseDesc'&&id===ref?row.base:get(id,key);
 s.w.ctx.__thornswoodProperty={
  storageOpened:()=>{events.push('property');return locked?'Storage is locked.':'';},
 };
 s.w.ctx.__thornswoodSpoils={kindOf:()=> 'CONT',activate:()=>events.push('loot')};
 s.w.ctx.__thornswoodDurability={pressed:()=>events.push('wear')};
 s.sourceChange(()=>events.push('quest'));
 vm.runInContext(gm.match(/^function kindIsContainer\(baseDesc\) \{[\s\S]*?^\}/m)[0]+'\n'+hook,s.w.ctx);
 const activate=()=>s.w.ctx.mp.onActivate(ref,500);
 assert.notEqual(activate(),false,'any visitor can open the dungeon urn');
 assert.deepEqual(events,['property','loot','wear']);
 assert.equal(notes.length,0,'ordinary storage does not show a quest requirement');
 assert.equal(h.have(500,row.item),0,'an ordinary visitor never receives the quest token');

 assert.equal(s.take(row).ok,true);
 events.length=0;
 locked=true;
 assert.equal(activate(),false,'normal storage access is still enforced before either award');
 assert.deepEqual(events,['property']);
 assert.equal(h.have(500,row.item),0);
 events.length=0;
 locked=false;
 assert.notEqual(activate(),false,'an eligible source also opens normally');
 assert.deepEqual(events,['property','loot','quest','quest','quest','wear']);
 assert.equal(h.have(500,row.item),1,'native hook reaches the real atomic pickup');
 assert.notEqual(activate(),false,'repeat press still opens storage');
 assert.equal(h.have(500,row.item),1,'ordinary rolls and repeat opening cannot issue more quest tokens');

 s.w.ctx.__thornswoodQuests=null;
 assert.notEqual(activate(),false,'an unavailable quest does not disable ordinary storage');
 assert.equal(s.w.ctx.mp.onActivate(ref,0),false,'missing actor never falls through');
 s.w.ctx.mp.get=(id,key)=>key==='baseDesc'&&id===ref?'wrong:Skyrim.esm':get(id,key);
 events.length=0;
 assert.equal(activate(),false,'a replacement at the authored form ID cannot inherit the source behavior');
 assert.deepEqual(events,[]);
 s.w.ctx.notify=()=>{throw Error('notification unavailable');};
 assert.equal(s.w.ctx.mp.onActivate(ledgerRef,500),false,'the quest ledger activator is not a storage container');
}
for(const row of data.sources) {
 const s=setup();assert.equal(s.take(row).ok,true);assert.equal(s.pickup(row),'You take it.');
 assert.equal(s.leave(row).ok,true);assert.equal(h.have(500,row.item),0);
 assert.equal(h.form(500).props.thornswoodQuests.cool[row.quest],undefined);assert.equal(s.take(row).ok,true);
}
for(const stage of ['take','return','abandon']) {
 const s=setup(),row=data.sources[0];
 if(stage!=='take'){assert.equal(s.take(row).ok,true);s.pickup(row);}
 s.w.ctx.__beforeQuestCommit=()=>s.session(false);
 const result=stage==='take'?s.take(row):stage==='return'?s.finish(row):s.leave(row);
 assert.equal(result.ok,false,stage+' cannot cross a closed conversation');
 assert.equal(h.have(500,'f:Skyrim.esm'),0);assert.equal(h.have(500,row.item),stage==='take'?0:1);
}
{
 const s=setup(),row=data.sources.find(r=>r.quest==='dispatch');assert.equal(s.take(row).ok,true);s.pickup(row);
 assert.equal(s.w.svc.act(500,'return',row.quest,null,s.id(row.merchant)).ok,false,'dispatch cannot return in Whiterun');
 assert.equal(s.w.svc.describe(500,s.id(row.destination)).find(r=>r.id===row.quest).canReturn,true);
 assert.equal(s.finish(row).ok,true);
}
for(const mode of ['invalid-source','failed-write','actor-replaced','quest-replaced']) {
 const s=setup(),row=data.sources[0];assert.equal(s.take(row).ok,true);
 if(mode==='invalid-source')s.source(false);
 if(mode==='failed-write')h.fault.write=true;
 if(mode==='actor-replaced')s.sourceChange(()=>{s.w.ctx.__identityToken='replacement';});
 if(mode==='quest-replaced')s.sourceChange(()=>{h.form(500).props.thornswoodQuests.open.satchel.drawn=1;});
 assert.notEqual(s.pickup(row),'You take it.',mode);assert.equal(h.have(500,row.item),0,mode);
 h.fault.write=false;
}
for(const mode of ['source-lost-at-commit','merchant-replaced-at-return']) {
 const s=setup(),row=data.sources[0];assert.equal(s.take(row).ok,true);
 if(mode==='source-lost-at-commit') {
  s.w.ctx.__beforeQuestCommit=()=>s.source(false);
  assert.notEqual(s.pickup(row),'You take it.');assert.equal(h.have(500,row.item),0);
 } else {
  s.pickup(row);s.w.ctx.__beforeQuestCommit=()=>s.role(false);
  assert.equal(s.finish(row).ok,false);assert.equal(h.have(500,row.item),1);assert.equal(h.have(500,'f:Skyrim.esm'),0);
 }
}
console.log('PASS seven retrieval panels, atomic pickup/return/abandon, exact dispatch destination, conversations and failed/replaced writes');
