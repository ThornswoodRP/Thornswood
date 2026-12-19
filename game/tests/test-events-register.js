'use strict';
const baseAssert=require('node:assert/strict');
let passed=0;
const assert=new Proxy(baseAssert,{get(target,key){const fn=target[key];return typeof fn==='function'?function(...args){fn(...args);passed++;}:fn;}});
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const crypto=require('node:crypto');
const transfer=require('../quest-transactions');
const src=fs.readFileSync(path.join(__dirname,'../gamemode/events-register.ts'),'utf8');
let clock=Date.now(), disk=null, failSave=false, writes=0, payWrites=0, releaseEvent=null, payRefusal=false, payException=false, immediateSaved=false;
const people=[1,2,3,4], records={}, packs={}, receipts={}, saved={}, views={}, said=[], audits=[];
for(const id of people){packs[id]={entries:[]};receipts[id]='null';saved[id]='null';}
const staff=new Set([1]), hosts=new Set([2]);
const clone=v=>v===undefined?undefined:JSON.parse(JSON.stringify(v));
const item={desc:'12eb7:Skyrim.esm',name:'Iron Sword'};
const mp={
  getServerSettings:()=>({privDir:'private'}), makeProperty(){}, writeFileWhole(file,text){if(failSave)throw Error('failed disk');disk=text;writes++;},
  get(id,key){if(!id&&key==='onlinePlayers')return people; if(key==='profileId')return id;if(key==='inventory')return clone(packs[id]);if(key==='thornswoodEventRewards')return clone(records[id]);},
  set(id,key,value){views[id]=clone(value);},
  getIdFromDesc:desc=>desc===item.desc?100:0,lookupEspmRecordById:()=>({record:{type:'WEAP'}}),getDescFromId:id=>String(id),
  getNpcAIState:id=>({isHuman:true,profileId:id,lifeGeneration:0}),getActorRuntimeIdentity:id=>String(id),
  getInventoryReceipt:id=>receipts[id],getSavedInventoryReceipt:id=>saved[id],compareAndSetActorProperty(){throw Error('not needed');},
  compareAndSetInventoryAndProperty(id,before,receipt,next,sequence,profile,change){
    assert.equal(profile,id);assert.equal(change.name,'thornswoodEventRewards');assert.equal(receipt,receipts[id]);assert.deepEqual(clone(before),packs[id]);
    assert.deepEqual(clone(change.expected),records[id]||null);if(payRefusal)return false;packs[id]=clone(next);records[id]=clone(change.replacement);receipts[id]=JSON.stringify({actor:String(id),profile:id,sequence});payWrites++;if(immediateSaved)saved[id]=receipts[id];if(payException)throw Error('publication failed after mutation');return true;
  }
};
function boot(){
  const f={mkdirSync(){},readFileSync(){if(disk===null){const e=Error('missing');e.code='ENOENT';throw e;}return disk;}};
  const box={mp,require:n=>n==='fs'?f:n==='path'?path:crypto,MERCHANT_TRADING:transfer,log(){},Date:class extends Date{static now(){return clock;}},
    __thornswoodCommandRoles:{staff:id=>staff.has(id),playtester:id=>people.includes(id)},
    __thornswoodBookRoles:id=>({business:false,leads:hosts.has(id)?['Faction Leader']:[]}),
    __thornswoodStaff:{unproven:cmd=>cmd.proven?'':'unproven',nameOf:id=>'Character '+id,find:number=>({actorId:Number(number.slice(1))}),record:(...row)=>audits.push(row)},
    __thornswoodToProfile:(id,text)=>said.push([id,text]),__thornswoodRelease:(part,callback)=>{assert.equal(part,'events');releaseEvent=callback;},__thornswoodLookups:{searchThings:()=>[item]},
    __thornswoodMerchantTrade:{withQuestInventoryMutation:(id,fn)=>fn({desc:String(id),profileId:id},()=>true)}};
  vm.createContext(box);vm.runInContext(src,box);return box.__thornswoodEvents;
}
let api=boot();
function call(pid,values,proven=true){api.command(pid,pid,{proven,text:'/event-v1 '+JSON.stringify(values)});}
function get(pid){return clone(api.view(pid));}
function event(pid){return get(pid).rows[0];}
const when=clock+60000;
call(4,['create','Meeting','Whiterun','Meet under the oak',when]);assert.equal(writes,0);
call(2,['create','Meeting','Whiterun','Meet under the oak',when],false);assert.equal(writes,0);
call(2,['create','Meeting','Whiterun','Meet under the oak',when]);assert.equal(event(2).state,'pending');assert.equal(get(3).rows.length,0);assert.equal(event(1).state,'pending');
call(2,['create','Meeting','Whiterun','Meet under the oak',when]);assert.equal(get(1).rows.length,1);
let e=event(1);call(2,['approve',e.id,e.revision]);assert.equal(event(1).state,'pending');
call(1,['approve',e.id,e.revision]);e=event(3);assert.equal(e.state,'open');assert.equal(e.members,undefined);
call(3,['signup',e.id,e.revision]);assert.equal(event(3).joined,true);assert.equal(event(4).members,undefined);
call(3,['signup',e.id,e.revision]);assert.equal(event(1).count,1);
let current=event(1);call(1,['reward',current.id,current.revision,3,item.desc,2]);assert.equal(payWrites,0);
api=boot();assert.equal(event(3).joined,true);
clock=when+1000;
current=event(1);call(1,['reward',current.id,current.revision,3,item.desc,2]);assert.equal(payWrites,1);assert.equal(event(1).members[0].reward.state,'pending');assert.equal(packs[3].entries[0].count,2);
api=boot();current=event(1);call(1,['reward',current.id,current.revision,3,item.desc,2]);assert.equal(payWrites,1);assert.equal(event(1).members[0].reward.state,'pending');
saved[3]=receipts[3];current=event(1);call(1,['reward',current.id,current.revision,3,item.desc,99]);assert.equal(payWrites,1);assert.equal(event(1).members[0].reward.state,'paid');assert.equal(packs[3].entries[0].count,2);
api=boot();current=event(1);call(1,['reward',current.id,current.revision,3,item.desc,2]);assert.equal(payWrites,1);
call(3,['withdraw',current.id,current.revision]);assert.equal(event(1).count,1);
call(1,['view']);staff.delete(1);api.refresh();assert.equal(views[1].staff,false);assert.equal(views[1].rows[0].members,undefined);
call(1,['close',current.id,current.revision]);assert.equal(event(3).state,'open');
staff.add(1);call(1,['close',current.id,current.revision]);assert.equal(event(3).state,'closed');
// The exact game-native property is written with the inventory. Failures before the grant and after
// the saved receipt must never pay twice, even when the register can no longer acknowledge it.
clock+=2000;call(1,['create','Retry reward','Riften','At the gate',clock+1000]);let retry=get(1).rows.find(r=>r.title==='Retry reward');call(4,['signup',retry.id,retry.revision]);clock+=2000;
retry=get(1).rows.find(r=>r.title==='Retry reward');payRefusal=true;call(1,['reward',retry.id,retry.revision,4,item.desc,3]);assert.equal(payWrites,1);assert.equal(packs[4].entries.length,0);assert.equal(get(1).rows.find(r=>r.id===retry.id).members[0].reward.state,'pending');
payRefusal=false;payException=true;immediateSaved=true;retry=get(1).rows.find(r=>r.id===retry.id);failSave=true;call(1,['reward',retry.id,retry.revision,4,item.desc,3]);assert.equal(payWrites,2);assert.equal(packs[4].entries[0].count,3);assert.ok(get(1).error);assert.equal(JSON.parse(disk).events.find(r=>r.id===retry.id).members[0].reward.state,'pending');
failSave=false;payException=false;immediateSaved=false;api=boot();retry=get(1).rows.find(r=>r.id===retry.id);call(1,['reward',retry.id,retry.revision,4,item.desc,999]);assert.equal(payWrites,2);assert.equal(packs[4].entries[0].count,3);assert.equal(get(1).rows.find(r=>r.id===retry.id).members[0].reward.state,'paid');
const retryId=retry.id;assert.ok(releaseEvent({profile:id=>id===4}).saved);assert.equal(get(1).rows.find(r=>r.id===retryId).count,0);
assert.ok(releaseEvent({profile:id=>id===1}).saved);assert.equal(event(1).members[0].reward.state,'paid');assert.equal(JSON.parse(disk).events[0].members[0].reward.by,0);
failSave=true;const writesBefore=writes;call(1,['create','Next gathering','Riften','At the gate',clock+60000]);assert.equal(writes,writesBefore);assert.ok(get(1).error);assert.equal(get(1).rows.length,1);
assert.ok(audits.some(r=>r[0]==='event'&&r[3]===3));
console.log('PASS event authority, approval, private signups, exact revisions, durable reward receipts, retries, reload and save refusal');
console.log(passed+' passed, 0 failed');
