'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const standInEngine = require('../../tests/stand-in-engine');
const source=fs.readFileSync(path.join(__dirname,'../../game/gamemode.js'),'utf8');
const block=source.slice(source.indexOf('// ==== thornswood dungeon loot ===='),source.indexOf('// ==== end thornswood dungeon loot ===='));
for (const channel of ['main', 'dev', undefined]) {
let ledger={version:1,entries:{}},clock=1000000000000,brokenSave=false,brokenPay=false,payments=0;
const storage={load:()=>JSON.parse(JSON.stringify(ledger)),save:next=>{
  if(brokenSave)throw new Error('disk unavailable');ledger=JSON.parse(JSON.stringify(next));}};
let cell='371de:Skyrim.esm',distance=20,dead=false,human=true;
const ctx={require,Map,Set,Math,Date:{now:()=>clock},console:{log(){}},
  // What the built gamemode carries for the block (Build-StaffData.js, #8101).
  STAFF_DATA:{'dungeon-tiers.json':JSON.parse(fs.readFileSync(path.join(__dirname,'../data/dungeon-tiers.json'),'utf8')),
    'dungeon-people.json':JSON.parse(fs.readFileSync(path.join(__dirname,'../data/dungeon-people.json'),'utf8')),
    'world-events.json':JSON.parse(fs.readFileSync(path.join(__dirname,'../data/world-events.json'),'utf8')),
    'dungeon-plans.json':JSON.parse(fs.readFileSync(path.join(__dirname,'../data/dungeon-plans.json'),'utf8'))},
  createPrivateEconomyLedger:()=>storage,idOf:()=>100,
  addItem(){payments++;return true;},addItemsAtomic(){if(brokenPay)throw new Error('inventory unavailable');payments++;return true;},
  withinResourceReach:()=>distance<=400,
  mp:standInEngine({getServerSettings:()=>({thornswoodServer:channel}),makeProperty(){},getDescFromId:id=>id.toString(16)+':Skyrim.esm',
    getNpcAIState:()=>({isHuman:human,profileId:human?1:0,isDead:dead,isDisabled:false}),
    get:(id,key)=>key==='worldOrCellDesc'?cell:key==='baseDesc'?'100:Skyrim.esm':undefined,
    set(){throw new Error('the chest return is the ledger alone');},
    lookupEspmRecordById:()=>({record:{fields:[{type:'EDID',data:Array.from(Buffer.from('TreasureChestLarge\0'))}]}})}),say(){}};
function reload(){vm.createContext(ctx);vm.runInContext(block,ctx);return ctx.__thornswoodDungeonLoot;}
// A press shows the list (#8989) and Take all pays; a look alone writes nothing.
function pay(svc,actor,ref){const shown=svc.onChest(actor,ref);if(shown)svc.take(actor,'all','');return shown;}
let service=reload();
brokenSave=true;assert.equal(pay(service,1,2),null);assert.equal(payments,0,'A failed durable reservation cannot mint a reward');
brokenSave=false;assert.ok(service.onChest(1,2));assert.equal(payments,0,'A look at the list writes no inventory');
assert.ok(service.take(1,'all','').close);assert.equal(payments,1,'The complete bundle has one inventory write');
assert.equal(pay(service,1,2),null);assert.equal(payments,1,'The ledger alone holds the return');
assert.equal(pay(service,3,2),null);assert.equal(payments,1,'A second person shares the same container return');
const old=service;service=reload();assert.equal(pay(old,1,2),null,'Reload revokes the old award API');
assert.equal(pay(service,1,2),null);assert.equal(payments,1,'What paid stays spent over a reload');
assert.equal(service.opened({'371de:skyrim.esm':true}),true);distance=401;assert.equal(pay(service,1,2),null);assert.equal(payments,1);
distance=20;dead=true;assert.equal(pay(service,1,2),null);dead=false;
human=false;assert.equal(pay(service,1,2),null);human=true;
assert.equal(payments,1,'Out-of-reach, dead and NPC activators cannot receive rewards');
brokenPay=true;assert.ok(service.onChest(1,2));assert.match(service.take(1,'all','').line,/did not reach your pack/);brokenPay=false;
assert.equal(pay(service,1,2),null);assert.equal(payments,1,'An uncertain inventory write is not replayed');
clock+=24*60*60000;assert.equal(pay(service,1,2),null);assert.equal(payments,1,'No time fills it again');
brokenSave=true;assert.equal(service.opened({'371de:skyrim.esm':true}),false);brokenSave=false;
assert.equal(pay(service,1,2),null,'An opening that could not be saved fills nothing');
service.opened({'371de:skyrim.esm':true});assert.ok(pay(service,1,2));assert.equal(payments,2,'It pays again once its place opens again');
ledger.entries['4:Skyrim.esm']={at:clock,cell:'371de:skyrim.esm',legacy:true};
service=reload();assert.equal(pay(service,1,2),null);assert.equal(payments,2,'A ledger entry that is not a reservation refuses awards');
delete ledger.entries['4:Skyrim.esm'];service=reload();
ledger.entries['2:Skyrim.esm'].at=-1;
service=reload();assert.equal(pay(service,1,2),null);assert.equal(payments,2,'An invalid saved time refuses awards');
// The tier 1 runs (#8103) are checked like the reservations beside them.
delete ledger.entries['2:Skyrim.esm'];
ledger.entries['runs:1']={kind:'runs',actor:1,runs:[{place:'371de:skyrim.esm',at:clock,over:'no'}]};
service=reload();assert.equal(pay(service,1,2),null);assert.equal(payments,2,'A tier 1 run that does not say whether it is over refuses awards');
ledger.entries['runs:1']={kind:'runs',actor:1,runs:[1,2,3,4].map(i=>({place:'p'+i+':skyrim.esm',at:clock-i,over:true}))};
service=reload();assert.equal(pay(service,1,2),null);assert.equal(payments,2,'More tier 1 runs than the cap refuses awards');
ledger.entries['runs:1']={kind:'runs',actor:1,runs:[{place:'p1:skyrim.esm',at:clock-60*60000,over:true}]};
service=reload();assert.ok(pay(service,1,2));assert.equal(payments,3,'A sound run record loads and the chest pays');
assert.equal(ledger.entries['runs:1'].runs.length,2,'and that chest is the character\'s second run, kept with the reservation');
console.log('PASS durable dungeon reward reservation, reload, uncertain writes and reach checks');
}
