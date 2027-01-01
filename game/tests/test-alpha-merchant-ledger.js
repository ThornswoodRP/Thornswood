'use strict';
const assert=require('node:assert/strict'),crypto=require('node:crypto'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const {createAlphaMerchantLedger}=require('../../scripts/ops/New-AlphaMerchantLedger');
const roster=require('../../game/data/merchant-roster.json'),population=require('../../game/data/npc-population.json');
const standInEngine = require('../../tests/stand-in-engine');
const copy=value=>JSON.parse(JSON.stringify(value));
const before=JSON.stringify([roster,population]),doc=createAlphaMerchantLedger(roster,population);
assert.equal(JSON.stringify([roster,population]),before);
assert.equal(Object.keys(doc.entries).length,roster.history.length);assert.equal(Object.values(doc.entries).filter(Boolean).length,60);
assert.equal(Object.values(doc.entries).filter(Boolean).reduce((sum,row)=>sum+row.purse,0),15000);
assert.equal(doc.version,2,'the generated ledger is the one-shape version from #2870');
assert.equal(doc.sha256,crypto.createHash('sha256').update(JSON.stringify([2,doc.entries])).digest('hex'));
const source=fs.readFileSync(path.join(__dirname,'../../game/gamemode.js'),'utf8'),context={Map,Set,Number,JSON,require};
vm.createContext(context);vm.runInContext(source.slice(source.indexOf('// NPC MERCHANT PURSES BEGIN'),source.indexOf('// NPC MERCHANT PURSES END')),context);
const ids=new Map(roster.history.map(([ref],index)=>[ref,index+1]));
const data={keep:roster.merchants.map(row=>[row.reference,row.base,null,null,null,null,'trader']),
  merchantHistory:roster.history,merchantRoster:{version:1,worldMode:'alpha'}};
const mirrors=new Map();let writes=0;
for(const row of roster.merchants)mirrors.set(ids.get(row.reference),{version:1,reference:row.reference,base:row.base,
  revision:999,purse:0,stock:[{baseId:100,count:10}],supply:{old:1},pending:{old:true}});
const native=standInEngine({makeProperty(){},getIdFromDesc:desc=>ids.get(desc),getNpcAIState:()=>({isHuman:false,profileId:0}),
  get:(id,key)=>key==='baseDesc'?roster.merchants.find(row=>ids.get(row.reference)===id).base:mirrors.get(id),
  set:(id,key,value)=>{writes++;mirrors.set(id,copy(value));}});
const disk={load:()=>copy(doc),durable:true,namespace:{},save(){throw Error('reset admission must not grant again');}};
const service=context.createNpcMerchantPurses(native,data,disk);
for(const row of roster.merchants) {
  const id=ids.get(row.reference),state=service.prepare(id);
  assert.deepEqual(copy(state),doc.entries[row.reference],'fresh ledger replaces an old projection, including pending and revision');
  assert.deepEqual(mirrors.get(id),doc.entries[row.reference]);
}
assert.equal(writes,60);assert.deepEqual(copy(service.pendingRecords()),[],'discarded mirror transfers are not recovery authority');
assert.equal(service.stats().initialized,0,'reset is not a recurring grant');service.shutdown();
{
  const alpha=copy(data);
  let saved=0,ledger={version:2,entries:Object.fromEntries(roster.history.map(([ref])=>[ref,null]))};
  mirrors.clear();
  const storage={load:()=>copy(ledger),durable:true,namespace:{},save:next=>{saved++;ledger=copy(next);return true;}};
  const admitted=context.createNpcMerchantPurses(native,alpha,storage);
  assert.equal(saved,0,'an alpha cut with no saved merchant state needs no pre-funding or reset');
  const selected=roster.merchants[0],id=ids.get(selected.reference);
  assert.equal(admitted.prepare(id).purse,250);assert.equal(saved,1,'ordinary first use grants once to a retained merchant');
  assert.equal(admitted.prepare(id).purse,250);assert.equal(saved,1);
  const retired=roster.history.find(([ref])=>!roster.merchants.some(row=>row.reference===ref));
  assert.equal(admitted.prepare(ids.get(retired[0])),null,'retired merchants never get an alpha grant');
  assert.equal(saved,1);admitted.shutdown();
}
{
  // The roster grows (#9606 named eight townspeople after Dev's ledger held
  // 249): a trader the history names and the saved ledger does not starts
  // as null, a trader nobody has traded with, and its first trade grants it
  // the starting purse. An entry the history does not name is still refused,
  // and so is a missing one under a roster that is not alpha.
  const joined=roster.merchants[1].reference,id=ids.get(joined);
  let saved=0,ledger={version:2,entries:Object.fromEntries(roster.history.filter(([ref])=>ref!==joined).map(([ref])=>[ref,null]))};
  mirrors.clear();
  const storage={load:()=>copy(ledger),durable:true,namespace:{},save:next=>{saved++;ledger=copy(next);return true;}};
  const grown=context.createNpcMerchantPurses(native,copy(data),storage);
  assert.equal(saved,0,'a trader joining the history is not written until it trades');
  assert.equal(grown.prepare(id).purse,250,'a trader new to the history starts with the starting purse');
  assert.equal(saved,1);assert.equal(Object.keys(ledger.entries).length,roster.history.length,'the next save names every trader of the history');
  grown.shutdown();
  const extra={version:2,entries:Object.fromEntries(roster.history.map(([ref])=>[ref,null]).concat([['dead:Skyrim.esm',null]]))};
  assert.throws(()=>context.createNpcMerchantPurses(native,copy(data),{load:()=>copy(extra),durable:true,namespace:{},save:()=>true}),
    /manifest cannot be verified/,'a saved trader the history does not name is refused');
  const notAlpha=copy(data);delete notAlpha.merchantRoster;
  const short={version:2,entries:Object.fromEntries(roster.history.filter(([ref])=>ref!==joined).map(([ref])=>[ref,null]))};
  assert.throws(()=>context.createNpcMerchantPurses(native,notAlpha,{load:()=>copy(short),durable:true,namespace:{},save:()=>true}),
    /manifest cannot be verified/,'only the alpha roster lets a trader join with no purse');
}
{
  // 1.3.327's roster (2dc32ca1a) minus the 160 identities in #10739.
  // These rows may survive several collection publishes and their drop lists.
  const retired=require('../data/merchant-retired.json');
  const runtime=require('../gamemode-tables/NPC_POPULATION_DATA.json');
  assert.deepEqual(runtime.merchantRetired,population.merchantRetired);
  assert.deepEqual(runtime.merchantRetired,retired.filter(([ref])=>!ids.has(ref)));
  assert.equal(crypto.createHash('sha256').update(JSON.stringify(retired)).digest('hex'),
    '98ffd2055da6097ea257a2327cb6782647b6312cd00a2490657533417fa45f6a');
  const [reference,base]=retired[0],joined=roster.merchants[0].reference;
  const previous={version:2,entries:Object.fromEntries([...roster.history,...retired].map(([ref])=>[ref,null]))};
  const books=require('../merchant-commission-state'),owner={desc:'10',profileId:7};
  const promise=books.reserve(books.empty(),owner,'q-ore',{hash:'a'.repeat(64),
    item:{baseId:100,name:'Iron ore'},count:2,unit:3},1000);
  assert.equal(promise.ok,true);
  const old={version:1,reference,base,purse:0,revision:12,stock:[{baseId:100,count:2}],
    commissions:promise.next,supply:{}};
  previous.entries[reference]=copy(old);
  const alpha=runtime;
  let saves=0;
  const store={load:()=>copy(previous),durable:true,namespace:{},
    save(next){previous.entries=copy(next.entries);saves++;return true;}};
  mirrors.clear();
  const fromLastRelease=context.createNpcMerchantPurses(native,alpha,store);
  assert.equal(saves,0,'admission cannot seed balances or rewrite history');
  assert.equal(fromLastRelease.stats().catalogue,60);
  assert.equal(fromLastRelease.ledgerStates().length,roster.history.length+retired.length);
  assert.equal(books.openCount(fromLastRelease.ledgerStates().map(row=>row.state),owner),1);
  assert.equal(fromLastRelease.prepare(reference),null);
  assert.equal(fromLastRelease.staffLedgerView(reference),null);
  assert.equal(fromLastRelease.prepare(ids.get(joined)).purse,250);
  assert.equal(saves,1);
  fromLastRelease.shutdown();
  assert.deepEqual(previous.entries[reference],old,'a live trade leaves an absent trader’s empty purse and stock alone');
  assert.equal(previous.entries[retired[1][0]],null);
  const again=context.createNpcMerchantPurses(native,alpha,store);
  assert.deepEqual(copy(again.read(reference)),old);
  assert.equal(again.prepare(ids.get(joined)).purse,250);
  assert.equal(saves,1);
  assert.equal(books.openCount(again.ledgerStates().map(row=>row.state),owner),1);
  assert.equal(again.release({profile:id=>id===owner.profileId,actor:()=>false}).counts.commissions,1);
  assert.equal(books.openCount(again.ledgerStates().map(row=>row.state),owner),0);
  assert.equal(again.read(reference).purse,0);
  assert.deepEqual(copy(again.read(reference).stock),old.stock);
  assert.equal(saves,2);
  again.shutdown();
  previous.entries[reference].base=retired[1][1];
  assert.throws(()=>context.createNpcMerchantPurses(native,alpha,store),/entry cannot be verified/);
  previous.entries[reference]=old;
  previous.entries['dead:'+reference.split(':')[1]]=null;
  assert.throws(()=>context.createNpcMerchantPurses(native,alpha,store),/manifest cannot be verified/,
    'removing a plugin does not admit another key from that same plugin');
  delete previous.entries['dead:'+reference.split(':')[1]];
  assert.throws(()=>context.createNpcMerchantPurses(native,{...alpha,merchantRetired:[roster.history[0]]},store),/manifest/);
  for(const [ref] of retired)delete previous.entries[ref];
  const clean=context.createNpcMerchantPurses(native,alpha,store);
  assert.equal(clean.ledgerStates().length,roster.history.length,'fresh ledgers gain no retired rows');
  clean.shutdown();
  assert.equal(saves,2);
}
for(const change of [r=>r.history.pop(),r=>r.merchants.pop(),r=>r.merchants[0].role='Merchant',
  r=>r.merchants[0].base='dead:Skyrim.esm',r=>r.merchants[0].bookHold='riften']) {
 const bad=copy(roster);change(bad);assert.throws(()=>createAlphaMerchantLedger(bad,population),/cannot be verified/);
}
{
 const bad=copy(roster),rows=copy(population),merchant=bad.merchants[0];
 merchant.reference='dead:Skyrim.esm';delete merchant.base;
 rows.npcs.push({ref:merchant.reference,role:'animal',hold:merchant.hold,keep:true});
 assert.throws(()=>createAlphaMerchantLedger(bad,rows),/cannot be verified/,'unknown selection cannot disappear from the generated ledger');
}
{
 const bad=copy(roster),rows=copy(population),merchant=bad.merchants[0];
 const row=rows.npcs.find(row=>row.ref===merchant.reference),index=bad.history.findIndex(pair=>pair[0]===merchant.reference);
 bad.history[index]=new Array(2);delete row.ref;delete row.base;delete merchant.reference;delete merchant.base;
 assert.throws(()=>createAlphaMerchantLedger(bad,rows),/cannot be verified/,'programmatic sparse pairs cannot bypass identity checks');
}
console.log('PASS alpha reset data, finite starting purses, a trader new to the history starts empty, and ledger authority over stale NPC mirrors');

// A stopped process cannot replay its discarded intent. The human's native
// receipt remains authoritative and new work continues after that sequence.
const {createRequire}=require('node:module');
const settlementFile=path.join(__dirname,'test-merchant-settlement.js');
const settlementContext={require:createRequire(settlementFile),console};vm.createContext(settlementContext);
vm.runInContext(fs.readFileSync(settlementFile,'utf8').split('// Four large snapshots')[0],settlementContext);
// The mod can disappear between the player's debit and the save that
// confirms the payment. Only the original private key can settle the trade.
{
  const [reference,base]=require('../data/merchant-retired.json')[0];
  const live=roster.merchants[0],person=settlementContext.fixture();
  const {createSettlement}=require('../merchant-settlement');
  const placed=(ref,npc)=>[ref,npc,null,null,null,null,'trader'];
  const before={keep:[placed(reference,base),placed(live.reference,live.base)],merchantRoster:data.merchantRoster};
  const after={keep:[before.keep[1]],merchantRetired:[[reference,base]],merchantRoster:data.merchantRoster};
  let balance={version:2,entries:{[reference]:null,[live.reference]:null}},gone=false;
  const world='dev:former-trader',storage={namespace:world,durable:true,load:()=>copy(balance),
    save(next){balance=copy(next);return true;}};
  const api=standInEngine({makeProperty(){},getIdFromDesc(ref){
    if(ref===live.reference)return 2;
    assert.ok(!gone && ref===reference,'a dropped placement must never resolve');
    return 1;
  },getNpcAIState:()=>({isHuman:false,profileId:0}),get(id,k){assert.ok(!gone);return k==='baseDesc'?base:null;},
    set(){assert.ok(!gone);},hasForm(id){assert.equal(id,2);return false;}});
  const was=context.createNpcMerchantPurses(api,before,storage);
  const sale=createSettlement({purses:was,transfer:person.transfer,world});
  assert.equal(sale.begin({...person.offer(),previous:was.prepare(1)}).accepted,true);
  assert.equal(balance.entries[reference].pending.phase,'debit');
  sale.shutdown();was.shutdown();gone=true;
  const now=context.createNpcMerchantPurses(api,after,storage);
  const restore=purses=>createSettlement({purses,transfer:person.transfer,world});
  const forged=restore({...now,isLedgerOnly:undefined});
  assert.throws(()=>forged.tick(),/Pending merchant records/,'a string alone is never an authorized key');
  const recovery=restore(now);
  assert.equal(recovery.canInventoryMutation(10),false);
  person.save();recovery.tick();person.save();recovery.tick();recovery.tick();
  assert.equal(person.inv.entries.find(row=>row.baseId===15).count,43,'the player is paid exactly once');
  assert.equal(now.pendingRecords().length,0);
  assert.equal(now.read(reference).purse,247);
  assert.equal(now.read(reference).stock[0].entry.health,0.7);
  assert.equal(now.read(2),null,'no money or goods go to the new trader');
  assert.equal(now.prepare(reference),null);
  assert.throws(()=>now.compareAndCommit(reference,now.read(reference).revision,now.read(reference)),/retired/);
  assert.equal(now.release({profile:()=>false,actor:()=>false}).counts.copies,0);
  recovery.shutdown();now.shutdown();
  const restarted=context.createNpcMerchantPurses(api,after,storage);
  assert.equal(restarted.read(reference).purse,247);
  assert.deepEqual(copy(restarted.pendingRecords()),[]);
  restarted.shutdown();
}
console.log('PASS removed traders keep their own balances, commissions and saved transfers without live actors');
const fixture=settlementContext.fixture(),old=fixture.make();old.begin(fixture.offer());fixture.save();
assert.equal(JSON.parse(fixture.live()).sequence,1);old.shutdown();
fixture.states.set(1,{reference:'1:Skyrim.esm',base:'a:Skyrim.esm',revision:0,purse:250,stock:[],supply:{}});
const pack=JSON.stringify(fixture.inv),fresh=fixture.make();
assert.deepEqual(copy(fresh.tick()),[]);assert.equal(JSON.stringify(fixture.inv),pack,'discarded debit gets no replay or compensating grant');
assert.equal(old.begin(fixture.offer()).accepted,false);
const offer=fixture.offer();offer.debit.entries[1].count=6;
fresh.begin(offer);assert.equal(JSON.parse(fixture.live()).sequence,2,'new debit uses the retained native sequence');
fixture.save();fresh.tick();assert.equal(JSON.parse(fixture.live()).sequence,3);
fixture.save();fresh.tick();assert.equal(fixture.states.get(1).pending,null);fresh.shutdown();
console.log('PASS discarded alpha intent cannot replay and new trades retain native receipt ordering');
