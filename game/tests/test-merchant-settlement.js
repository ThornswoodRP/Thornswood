'use strict';
const assert = require('node:assert/strict');
const {createSettlement} = require('../../game/merchant-settlement');
const standInEngine = require('../../tests/stand-in-engine');
const copy = x => JSON.parse(JSON.stringify(x));

function fixture() {
  const states = new Map([[1, {reference:'1:Skyrim.esm', base:'a:Skyrim.esm', revision:0, purse:250, stock:[], supply:{}}]]);
  const inv = {entries:[{baseId:15,count:40},{baseId:100,count:8,name:'Tempered iron',health:0.7}]};
  let live='null', saved='null', profile=7, available=true;
  const calls=[];
  const purses={
    read: id => copy(states.get(id)),
    pendingRecords: () => Array.from(states, ([merchantId,state]) => ({merchantId,reference:state.reference,state:copy(state)})).filter(x=>x.state.pending!==undefined && x.state.pending!==null),
    compareAndCommit(id,rev,next) {
      if (states.get(id).revision!==rev) return null;
      states.set(id,copy({...next,revision:rev+1}));
      return copy(states.get(id));
    }
  };
  const transfer={
    available: () => available, validate: () => true,
    identity: id => id===10 && profile>0 ? {desc:'10',profileId:profile} : null,
    resolve: desc => desc==='10' ? 10 : 0,
    inventory: () => copy(inv), receipt: () => live, saved: () => saved,
    cas(id,expected,receipt,next,sequence,expectedProfile) {
      assert.equal(id,10); assert.equal(expectedProfile,profile);
      calls.push(sequence);
      if (live!==receipt || JSON.stringify(inv)!==JSON.stringify(expected)) return false;
      inv.entries=copy(next.entries);
      live=JSON.stringify({actor:'10',profile,sequence});
      return true;
    }
  };
  const make=stableForm=>createSettlement({purses,transfer,world:'dev:test-ledger',stableForm});
  return {states,purses,transfer,inv,calls,make,
    save:()=>{saved=live;}, live:()=>live,
    profile:n=>{profile=n;}, off:()=>{available=false;},
    offer:()=>({merchantId:1,humanId:10,profileId:7,previous:purses.read(1),
      next:{purse:247,stock:[{baseId:100,count:1,name:'Iron Ingot',entry:{baseId:100,count:1,name:'Tempered iron',health:0.7}}],supply:{}},
      debit:{entries:[{baseId:15,count:40},{baseId:100,count:7,name:'Tempered iron',health:0.7}]},
      credit:[{baseId:15,count:3}],expected:copy(inv),kind:'sell'})};
}

// Paid purchases must reserve native capacity with the same durable debit
// receipt. Recovery completes that reservation without charging twice.
{
  const f=fixture(), store=f.states.get(1), item={baseId:100,count:1,name:'Tempered iron',health:0.7};
  store.stock=[{baseId:100,count:1,name:'Iron Ingot',entry:item}];
  const offer={merchantId:1,humanId:10,profileId:7,previous:f.purses.read(1),
    next:{purse:253,stock:[],supply:{}},debit:{entries:[{baseId:15,count:37},copy(f.inv.entries[1])]},
    credit:[item],expected:copy(f.inv),kind:'buy'};
  let reservation=null, allow=false;
  f.transfer.admit=()=>allow;
  f.transfer.casBowReservation=(id,expected,receipt,next,sequence,human,debit)=>{
    assert.equal(reservation,debit?null:sequence-1);
    const ok=f.transfer.cas(id,expected,receipt,next,sequence,human.profileId);
    if(ok)reservation=debit?sequence:null;
    return ok;
  };
  let service=f.make();
  assert.equal(service.begin(offer).accepted,false,'refused capacity costs no gold and creates no intent');
  assert.equal(f.states.get(1).pending,undefined);
  assert.equal(f.inv.entries[0].count,40);
  allow=true;
  assert.equal(service.begin(offer).accepted,true);
  assert.equal(reservation,1);assert.equal(f.states.get(1).pending.reserveBow,true);
  service.shutdown();f.save();service=f.make();service.tick();
  assert.equal(reservation,null);assert.equal(f.inv.entries[0].count,37);
  assert.equal(f.inv.entries[1].count,9);
  f.save();service.tick();assert.equal(f.states.get(1).pending,null);
  assert.deepEqual(f.calls,[1,2]);
}

// Exercise both a full saved debit and a compact credit after form IDs move.
function remapBase(value, from, to) {
  return JSON.parse(JSON.stringify(value), (key, id) => key === 'baseId' && id === from ? to : id);
}
for (const phase of ['debit', 'credit']) {
  const trade = fixture();
  const item = '64:Test.esp';
  const newId = 0x01000064;
  const before = trade.make(value => remapBase(value, 100, item));
  assert.equal(before.begin(trade.offer()).accepted, true);
  trade.save();
  if (phase === 'credit') before.tick();
  assert.equal(trade.states.get(1).pending.phase, phase);
  before.shutdown();

  trade.states.set(1, remapBase(trade.states.get(1), 100, newId));
  trade.inv.entries = remapBase(trade.inv.entries, 100, newId);
  const after = trade.make(value => remapBase(value, newId, item));
  after.tick();
  trade.save();
  after.tick();
  assert.equal(trade.states.get(1).pending, null);
  assert.equal(trade.states.get(1).stock[0].baseId, newId);
  assert.equal(trade.inv.entries[0].count, 43);
  assert.deepEqual(trade.calls, [1, 2]);
}

function offlineRecord(id) {
  const seed=fixture(),service=seed.make();service.begin(seed.offer());service.shutdown();
  const state=copy(seed.states.get(1)),pending=state.pending;
  state.reference=id.toString(16)+':Skyrim.esm';pending.reference=state.reference;
  pending.id='dev:test-ledger:'+state.reference+':0';
  pending.human={desc:id.toString(16),profileId:id};
  pending.debitReceipt=JSON.stringify({actor:pending.human.desc,profile:id,sequence:1});
  pending.finalReceipt=JSON.stringify({actor:pending.human.desc,profile:id,sequence:2});
  return state;
}

// Four large snapshots fit the initial phase but exceeded the old recovery
// record after debit. Saved debit snapshots must retire before credit growth.
{
  const large=fixture();
  large.inv.entries.push({baseId:200,count:1,name:''});
  large.inv.entries[2].name='x'.repeat(131000-Buffer.byteLength(JSON.stringify(large.inv)));
  assert.equal(Buffer.byteLength(JSON.stringify(large.inv)),131000);
  const offer=large.offer();offer.debit.entries.push(copy(large.inv.entries[2]));
  const settle=large.make();settle.begin(offer);large.save();settle.tick();
  assert.equal(large.inv.entries[0].count,43,'large valid inventory receives its saved credit');
  large.save();settle.tick();assert.equal(large.states.get(1).pending,null);
  assert.deepEqual(large.calls,[1,2]);
}
// A representation that cannot reserve two maximal recovery snapshots must
// refuse before charge, even though the initial representation would fit.
{
  const full=fixture(), state=full.states.get(1);
  const item={baseId:200,count:1,name:'x'.repeat(130700)};
  state.stock=[{baseId:200,count:1,name:'Large item',entry:item}];
  const offer=full.offer();offer.next.stock.unshift(copy(state.stock[0]));
  assert.throws(()=>full.make().begin(offer),/too large to recover/);
  assert.deepEqual(full.calls,[]);assert.equal(full.inv.entries[1].count,8);
  assert.equal(full.states.get(1).pending,undefined);
}

// New production sale records share the final inventory CAS, not the ledger
// acknowledgement. Exercise the real adapter and restart the service at both
// sides of that acknowledgement, including a published CAS that throws.
{
  const { createNativeMerchantTransfer }=require('../../game/merchant-trading');
  const trade=fixture();
  let activity={potions:3,sold:2,saleGold:7},propertyCas=0,stage='refuse';
  const mp=standInEngine({
    validateInventoryTransaction:()=>true,
    getNpcAIState:id=>id===10?{isHuman:true,profileId:7,lifeGeneration:2}:null,
    getDescFromId:()=> '10',getIdFromDesc:()=>10,getActorRuntimeIdentity:()=> '41',
    getInventoryReceipt:trade.transfer.receipt,getSavedInventoryReceipt:trade.transfer.saved,
    get:(id,key)=>key==='inventory'?copy(trade.inv):copy(activity),
    compareAndSetInventory:trade.transfer.cas,
    compareAndSetInventoryAndProperty(id,expected,receipt,next,sequence,profile,change){
      ++propertyCas;
      assert.equal(change.name,'thornswoodCommittedActivity');
      assert.equal(change.expectedRuntimeIdentity,'41');
      assert.equal(change.expectedLifeGeneration,2);
      assert.deepEqual(change.expected,activity);
      if(stage==='refuse')return false;
      if(!trade.transfer.cas(id,expected,receipt,next,sequence,profile))return false;
      activity=copy(change.replacement);
      if(stage==='throw')throw Error('notification after committed credit');
      return true;
    }
  });
  const transfer=createNativeMerchantTransfer(mp);
  const make=()=>createSettlement({purses:trade.purses,transfer,world:'dev:test-ledger'});
  let settle=make();
  settle.begin(trade.offer());assert.equal(trade.states.get(1).pending.version,5);
  assert.equal(trade.states.get(1).pending.terms.units,1);
  assert.equal(propertyCas,0);assert.deepEqual(activity,{potions:3,sold:2,saleGold:7});
  trade.save();settle.tick();assert.equal(propertyCas,1);
  assert.equal(trade.states.get(1).pending.phase,'credit');
  assert.deepEqual(activity,{potions:3,sold:2,saleGold:7});
  settle.shutdown();stage='throw';settle=make();settle.tick();
  assert.deepEqual(activity,{potions:3,sold:3,saleGold:10});
  assert.equal(propertyCas,2);assert.equal(trade.inv.entries[0].count,43);
  settle.shutdown();settle=make();settle.tick();assert.equal(propertyCas,2);
  trade.save();settle.tick();settle.tick();
  assert.equal(trade.states.get(1).pending,null);
  assert.deepEqual(activity,{potions:3,sold:3,saleGold:10});
  assert.equal(propertyCas,2);
}
// A zero-priced sale still moves the goods but earns no gold. A buy or
// ordinary supply cannot count as a sale. Both formats can retain promises.
{
  const trade=fixture();
  trade.states.get(1).commissions=require('../../game/merchant-commission-state').empty();
  const offer=trade.offer();offer.next.commissions=copy(offer.previous.commissions);
  offer.next.purse=250;offer.credit=[];
  let tracked=0;
  trade.transfer.casSale=(id,expected,receipt,next,sequence,human,terms)=>{
    assert.equal(terms.gold,0);assert.equal(terms.units,1);++tracked;
    return trade.transfer.cas(id,expected,receipt,next,sequence,human.profileId);
  };
  const settle=trade.make();settle.begin(offer);assert.equal(trade.states.get(1).pending.version,6);
  trade.save();settle.tick();trade.save();settle.tick();settle.tick();
  assert.equal(tracked,1);assert.equal(trade.states.get(1).pending,null);
  assert.deepEqual(trade.states.get(1).commissions,offer.next.commissions);
}
// New sale terms cannot silently change units in either durable phase.
for(const phase of ['debit','credit']) {
  const trade=fixture();
  trade.transfer.casSale=()=>false;
  const settle=trade.make();settle.begin(trade.offer());trade.save();
  if(phase==='credit')settle.tick();
  settle.shutdown();
  trade.states.get(1).pending.terms.units+=1;
  const before=JSON.stringify(trade.inv),calls=trade.calls.length;
  assert.throws(()=>trade.make().tick(),/verified/);
  assert.equal(JSON.stringify(trade.inv),before);
  assert.equal(trade.calls.length,calls);
}

let f=fixture(), s=f.make();
// A quest or another inventory transaction can have a live receipt that has
// not reached storage. Reserving against it would strand a trade on restart.
const questReceipt=JSON.stringify({actor:'10',profile:7,sequence:1});
f.transfer.cas(10,copy(f.inv),'null',copy(f.inv),1,7);
let result=s.begin(f.offer());
assert.equal(result.accepted,false,'an unsaved preceding transaction blocks admission');
assert.equal(f.states.get(1).pending,undefined,'no ledger intent depends on an unsaved receipt');
assert.equal(f.live(),questReceipt);
f.save();
result=s.begin(f.offer());assert.equal(result.accepted,true,'exact saved acknowledgement permits the next trade');
assert.deepEqual(f.calls,[1,2]);

f=fixture();s=f.make();
let guarded=false;
assert.equal(s.withInventoryMutation(10,function(human,alive){
  assert.equal(arguments.length,2,'the existing single-participant callback keeps its two arguments');
  guarded=true;assert.equal(human.profileId,7);assert.equal(alive(),true);
  assert.equal(s.begin(f.offer()).accepted,false,'a quest mutation owns the synchronous admission lease');
  s.shutdown();assert.equal(alive(),false,'reload revokes the held lease');
  return {ok:false};
}).ok,false);
assert.equal(guarded,true);assert.deepEqual(f.calls,[]);
f=fixture();s=f.make();s.begin(f.offer());guarded=false;
assert.equal(s.withInventoryMutation(10,()=>{guarded=true;}).ok,false);
assert.equal(guarded,false,'an unresolved merchant reservation prevents quest inventory work');

// A holder's merchant ledger can reserve the next receipt while the live
// and saved receipts still agree, in either phase of its transfer.
for (const phase of ['debit', 'credit', 'clear']) {
  const pair = fixture();
  const cas = pair.transfer.cas;
  const paired = pair.make();
  if (phase === 'credit') {
    pair.transfer.cas = (id, expected, receipt, next, sequence, profile) =>
      sequence === 2 ? false : cas(id, expected, receipt, next, sequence, profile);
    paired.begin(pair.offer()); pair.save(); paired.tick();
  } else if (phase === 'debit') {
    const saved = pair.purses.compareAndCommit;
    pair.purses.compareAndCommit = (...args) => {
      const result = saved(...args);
      paired.shutdown();
      return result;
    };
    paired.begin(pair.offer());
    pair.purses.compareAndCommit = saved;
  }
  const service = phase === 'debit' ? pair.make() : paired;
  const identify = pair.transfer.identity;
  pair.transfer.identity = id => id === 20 ? {desc:'14',profileId:8} : identify(id);
  assert.equal(pair.transfer.receipt(10),pair.transfer.saved(10));
  assert.equal(pair.states.get(1).pending?.phase || 'clear', phase);
  const before = copy(pair.states.get(1));
  let entered = false, lease;
  const result = service.withPairedInventoryMutation(20,10,(human,alive,recipient)=>{
    entered=true; lease=alive;
    assert.deepEqual(human,{desc:'14',profileId:8});
    assert.deepEqual(recipient,{desc:'10',profileId:7});
    assert.equal(service.canInventoryMutation(10),false,'the paired callback owns the serialized lease');
    return {ok:true};
  });
  assert.equal(result.ok,phase==='clear');
  assert.equal(entered,phase==='clear',phase+' recipient admission');
  if (phase !== 'clear') {
    assert.equal(service.withPairedInventoryMutation(10,20,()=>assert.fail('reserved supplier admitted')).ok,false);
  }
  if (lease) assert.equal(lease(),false,'paired lease expires on return');
  assert.deepEqual(pair.states.get(1),before,'admission alone leaves the merchant intent unchanged');
  for (const invalid of [undefined, null, 0, 20, 30]) {
    assert.equal(service.withPairedInventoryMutation(20,invalid,()=>assert.fail('invalid recipient admitted')).ok,false);
  }
  pair.transfer.identity = () => ({desc:'14',profileId:8});
  assert.equal(service.withPairedInventoryMutation(20,10,()=>assert.fail('duplicate identity admitted')).ok,false);
}
f=fixture();s=f.make();let heldLease;
assert.equal(s.withInventoryMutation(10,(human,alive)=>{heldLease=alive;return {ok:true};}).ok,true);
assert.equal(heldLease(),false,'a returned synchronous lease has expired');
for(let i=0;i<25;i++) f.states.set(100+i,offlineRecord(100+i));
assert.equal(s.canInventoryMutation(10),true,'unrelated reservations do not consume quest capacity');
assert.equal(s.withInventoryMutation(10,()=>({ok:true})).ok,true);
assert.equal(s.withInventoryMutation(10,()=>({ok:false,uncertain:true})).ok,false);
assert.equal(s.available(),false,'an uncertain shared receipt revokes every inventory writer');
f=fixture();s=f.make();
result=s.begin(f.offer());
assert.equal(result.done,false);
assert.equal(f.inv.entries[1].count,7,'debit removes only the outgoing goods');
assert.equal(f.inv.entries[0].count,40,'incoming payment is quarantined before saved debit');
assert.equal(f.states.get(1).purse,250);
assert.equal(s.begin(f.offer()).accepted,false,'one person cannot have two unsettled trades');
f.save(); s.tick();
assert.equal(f.states.get(1).purse,247);
assert.equal(f.inv.entries[0].count,43);
assert.ok(f.states.get(1).pending,'final credit must also be saved');
f.save(); s.tick();
assert.equal(f.states.get(1).pending,null);
s.tick(); assert.deepEqual(f.calls,[1,2],'reconciliation never repeats a settled transfer');

// Restart at every durable boundary, retaining ordinary inventory changes.
f=fixture(); s=f.make(); s.begin(f.offer()); s.shutdown();
s=f.make(); s.tick(); assert.deepEqual(f.calls,[1]);
f.save(); f.inv.entries.push({baseId:200,count:4,chargePercent:0.17});
s.tick(); assert.equal(f.inv.entries[2].count,4,'credit preserves intervening earnings');
s.shutdown(); s=f.make(); s.tick(); assert.deepEqual(f.calls,[1,2]);
f.save(); s.tick(); assert.equal(f.states.get(1).pending,null);

// An exception after native mutation cannot clear or repeat the debit.
f=fixture(); const cas=f.transfer.cas;
f.transfer.cas=(...args)=>{cas(...args);throw new Error('notification failed after mutation');};
s=f.make(); s.begin(f.offer()); assert.ok(f.states.get(1).pending);
f.transfer.cas=cas; f.save(); s.tick(); f.save(); s.tick();
assert.deepEqual(f.calls,[1,2]); assert.equal(f.inv.entries[0].count,43);

// Ambiguous ledger persistence revokes the service before any native mutation.
f=fixture(); const commit=f.purses.compareAndCommit;
f.purses.compareAndCommit=(...args)=>{commit(...args);throw new Error('ack lost');};
s=f.make(); assert.throws(()=>s.begin(f.offer()),/ack lost/);
assert.deepEqual(f.calls,[]); assert.equal(s.available(),false);
f.purses.compareAndCommit=commit; s=f.make(); s.tick();
assert.deepEqual(f.calls,[1]);

// Profile replacement and cross-world replay stay reserved and do not pay.
f=fixture(); s=f.make(); s.begin(f.offer()); f.save(); f.profile(9); s.tick();
assert.equal(f.inv.entries[0].count,40); assert.ok(f.states.get(1).pending);
s.shutdown(); s=createSettlement({purses:f.purses,transfer:f.transfer,world:'main:test-ledger'});
f.profile(7); assert.throws(()=>s.tick(),/Pending merchant records cannot be verified/);
assert.equal(s.available(),false);assert.equal(f.inv.entries[0].count,40);

// Definitive refusal releases capacity without requiring the old inventory.
f=fixture(); f.transfer.cas=()=>false; s=f.make();
assert.equal(s.begin(f.offer()).accepted,false); assert.equal(f.states.get(1).pending,null);
f=fixture(); f.transfer.cas=()=>{throw new Error('unknown outcome');}; s=f.make(); s.begin(f.offer());
assert.ok(f.states.get(1).pending,'ambiguous call stays reserved');
f.inv.entries[1].count=6; s.tick();
assert.equal(f.states.get(1).pending,null,'original receipt proves no debit even when inventory changed');

f=fixture(); for(let id=2;id<=26;id++) f.states.set(id,offlineRecord(id));
s=f.make(); assert.equal(s.begin(f.offer()).accepted,false,'25 identifiable offline intents fill global capacity');
f.states.delete(26); assert.equal(s.begin(f.offer()).accepted,true,'the twenty-fifth slot can be used');

// Unverifiable records quarantine admission without guessing or removing a lock.
f=fixture(); for(let id=2;id<=26;id++) f.states.set(id,{reference:id+':Skyrim.esm',revision:1,purse:250,stock:[],pending:{id:'legacy-'+id}});
s=f.make(); assert.throws(()=>s.begin(f.offer()),/Pending merchant records cannot be verified/);
assert.equal(s.available(),false);assert.deepEqual(f.calls,[]);
f=fixture(); f.states.set(2,{reference:'2:Skyrim.esm',revision:1,purse:250,stock:[],pending:{id:'legacy'}});
s=f.make(); assert.throws(()=>s.begin(f.offer()),/Pending merchant records cannot be verified/,'unknown legacy identity blocks admission');
assert.equal(s.available(),false);

// Stale closures and reentrant reloads cannot mutate native state after saving.
f=fixture(); s=f.make(); s.shutdown(); assert.equal(s.begin(f.offer()).accepted,false);
f=fixture(); s=f.make(); const save=f.purses.compareAndCommit;
f.purses.compareAndCommit=(...args)=>{const out=save(...args);s.shutdown();return out;};
s.begin(f.offer()); assert.deepEqual(f.calls,[]);

// Native serialization validation must happen before any durable reservation.
f=fixture();f.transfer.validate=()=>{throw new Error('native byte bound');};s=f.make();
assert.throws(()=>s.begin(f.offer()),/native byte bound/);assert.deepEqual(f.calls,[]);assert.equal(f.states.get(1).pending,undefined);

// Native inventory bounds apply to the aggregate, not just each stack.
f=fixture();f.inv.entries.push({baseId:200,count:2147483647},{baseId:201,count:2147483600});
s=f.make();const overfull=f.offer();overfull.debit=require('../../game/merchant-settlement').takeEntries(f.inv,100,1).inventory;assert.throws(()=>s.begin(overfull),/total/);assert.deepEqual(f.calls,[]);assert.equal(f.states.get(1).pending,undefined);

// A concurrent ordinary gain refuses the credit snapshot, then is preserved.
f=fixture(); s=f.make(); s.begin(f.offer()); f.save();
const ordinaryCas=f.transfer.cas; let raced=false;
f.transfer.cas=(...args)=>{if(args[4]===2 && !raced){raced=true;f.inv.entries.push({baseId:201,count:2});}return ordinaryCas(...args);};
s.tick(); assert.equal(f.inv.entries[0].count,40); assert.ok(f.states.get(1).pending);
s.tick(); assert.equal(f.inv.entries[0].count,43);assert.equal(f.inv.entries.at(-1).baseId,201);
f.save();s.tick();assert.equal(f.states.get(1).pending,null);

// Lost acknowledgements at merchant commit and final clear revoke the writer;
// a new controller uses durable state and never repeats the payment.
for(const phase of ['merchant','clear']) {
  f=fixture();s=f.make();s.begin(f.offer());f.save();
  const write=f.purses.compareAndCommit;let failed=false;
  f.purses.compareAndCommit=(...args)=>{const result=write(...args);if(!failed && (phase==='merchant'?args[2].pending?.phase==='credit':args[2].pending===null)){failed=true;throw new Error('lost '+phase+' acknowledgement');}return result;};
  if(phase==='clear'){s.tick();f.save();}
  assert.throws(()=>s.tick(),/acknowledgement/);assert.equal(s.available(),false);
  f.purses.compareAndCommit=write;s=f.make();s.tick();f.save();s.tick();
  assert.equal(f.inv.entries[0].count,43);assert.equal(f.states.get(1).pending,null);assert.deepEqual(f.calls,[1,2]);
}

console.log('PASS merchant debit quarantine, exact saved receipts, restart, identity, cap, ledger failure and reload');

// These distinct transfer kinds cannot introduce unpaid gold or stock changes.
{
  const f=fixture();const start=f.offer();start.kind='fund';start.next={purse:260,stock:[],supply:{}};start.credit=[];
  start.debit={entries:[{baseId:15,count:30},copy(f.inv.entries[1])]};
  assert.equal(f.make().begin(start).accepted,true);assert.equal(f.inv.entries[0].count,30);
  f.save();let restored=f.make();restored.tick();assert.equal(f.states.get(1).purse,260);f.save();restored.tick();assert.equal(f.states.get(1).pending,null);
}
for(const tamper of ['inflation','mixedStock','refund','restockGold']){
  const f=fixture(),offer=f.offer();offer.kind=tamper==='restockGold'?'restock':'fund';offer.credit=[];
  if(offer.kind==='fund'){offer.next={purse:260,stock:[],supply:{}};offer.debit={entries:[{baseId:15,count:30},copy(f.inv.entries[1])]};}
  if(tamper==='inflation')offer.next.purse=270;
  if(tamper==='mixedStock')offer.next.stock=[{baseId:100,count:1,name:'Iron Ingot'}];
  if(tamper==='refund')offer.credit=[{baseId:15,count:10}];
  assert.throws(()=>f.make().begin(offer),/conserv|goods/);assert.equal(f.states.get(1).pending,undefined);assert.equal(f.inv.entries[0].count,40);
}
console.log('PASS staff contributions conserve actual inventory, gold and stock across saved recovery');

{
  const f=fixture(),offer=f.offer();offer.kind='fund';offer.next={purse:260,stock:[],supply:{}};offer.credit=[];offer.debit={entries:[{baseId:15,count:30},copy(f.inv.entries[1])]};
  const real=f.transfer.cas;f.transfer.cas=()=>false;assert.equal(f.make().begin(offer).accepted,false);assert.equal(f.states.get(1).purse,250);assert.equal(f.inv.entries[0].count,40);
  f.transfer.cas=real;offer.previous=f.purses.read(1);assert.equal(f.make().begin(offer).accepted,true);assert.equal(f.inv.entries[0].count,30);
}

// The hold's tax on a sale: out of the price, to the court once, whatever the server stopped between (docs/systems/offices.md).
for(const gold of [2,0,-1,1.5]){
  const f=fixture(),offer=f.offer();offer.credit=[{baseId:15,count:2}];offer.tax={hold:'whiterun',gold};
  assert.throws(()=>f.make().begin(offer),/conserv|tax/,'a tax that is not the rest of the price is refused');
  assert.equal(f.inv.entries[0].count,40);assert.equal(f.states.get(1).pending,undefined);
}
{
  const court=new Map();let paid=0,down=false,forgot=0;
  const tax={land:(hold,gold,id)=>{if(down)return false;if(!court.has(id)){court.set(id,hold);paid+=gold;}return true;},done:id=>{court.delete(id);forgot++;}};
  const f=fixture(),service=()=>createSettlement({purses:f.purses,transfer:f.transfer,world:'dev:test-ledger',tax});
  const offer=f.offer();offer.credit=[{baseId:15,count:2}];offer.tax={hold:'whiterun',gold:1};
  let s=service();
  assert.equal(s.begin(offer).accepted,true);assert.equal(paid,0,'nothing reaches the court before the sale is saved');
  f.save();s.tick();assert.equal(f.inv.entries[0].count,42,'the person is paid the price without the tax');
  f.save();down=true;s.tick();
  assert.notEqual(f.states.get(1).pending,null,'the trade is kept while the court cannot be given its gold');assert.equal(paid,0);
  down=false;
  const commit=f.purses.compareAndCommit;f.purses.compareAndCommit=()=>null;s.tick();
  assert.equal(paid,1);assert.notEqual(f.states.get(1).pending,null);
  s.shutdown();f.purses.compareAndCommit=commit;s=service();s.tick();
  assert.equal(paid,1,'a stop between the two gives it once');assert.equal(f.states.get(1).pending,null);assert.equal(forgot,1);
  assert.equal(f.states.get(1).purse,247,'the trader pays the whole price');
}
console.log('PASS a hold\'s tax comes out of the price and reaches its court once');
console.log('3 passed, 0 failed');
