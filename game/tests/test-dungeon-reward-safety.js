'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const standInEngine = require('../../tests/stand-in-engine');
const source=fs.readFileSync(path.join(__dirname,'../../game/gamemode.js'),'utf8');
const packWindow=require('../../tests/fixtures/pack-window.js');
const block=packWindow.block(source)+'\n'+source.slice(source.indexOf('// ==== thornswood dungeon loot ===='),source.indexOf('// ==== end thornswood dungeon loot ===='));
for (const channel of ['main', 'dev', undefined]) {
let ledger={version:1,entries:{}},clock=1000000000000,brokenSave=false,payments=0;
const storage={load:()=>JSON.parse(JSON.stringify(ledger)),save:next=>{
  if(brokenSave)throw new Error('disk unavailable');ledger=JSON.parse(JSON.stringify(next));}};
let cell='371de:Skyrim.esm',distance=20,dead=false,human=true;
// The chest, 2, holds nothing: it shows what the ledger has, and the engine moves what the block lets go (#10249).
const chest={baseDesc:'100:Skyrim.esm',inventory:{entries:[]}},ids={};
const engine=packWindow.engine({2:chest},()=>2,()=>'');
const ctx={require,Map,Set,Math,Date:{now:()=>clock},console:{log(){}},
  // What the built gamemode carries for the block (Build-StaffData.js, #8101).
  STAFF_DATA:{'dungeon-tiers.json':JSON.parse(fs.readFileSync(path.join(__dirname,'../data/dungeon-tiers.json'),'utf8'))},
  createPrivateEconomyLedger:()=>storage,idOf:d=>{const desc=String(d);if(!ids[desc])ids[desc]=Object.keys(ids).length+100;return ids[desc];},guard:(n,f)=>f,
  withinResourceReach:()=>distance<=400,
  mp:engine.around(standInEngine({getServerSettings:()=>({thornswoodServer:channel}),makeProperty(){},getDescFromId:id=>Object.keys(ids).find(d=>ids[d]===id)||id.toString(16)+':Skyrim.esm',getIdFromDesc:d=>ctx.idOf(d),
    getNpcAIState:()=>({isHuman:human,profileId:human?1:0,isDead:dead,isDisabled:false}),
    get:(id,key)=>key==='worldOrCellDesc'?cell:id===2?chest[key]:undefined,
    set(id,key,v){assert.equal(id,2,'only the chest is written, never a pack');chest[key]=v;},
    lookupEspmRecordById:()=>({record:{fields:[{type:'EDID',data:Array.from(Buffer.from('TreasureChestLarge\0'))}]}})})),say(){}};
function reload(){vm.createContext(ctx);vm.runInContext(block,ctx);engine.windows=ctx.__thornswoodPackWindow;return ctx.__thornswoodDungeonLoot;}
// A press shows what is left and everything is taken out of it; a look alone moves nothing. Answers what was there, or null.
function press(svc,actor,ref){engine.press(ref,actor);if(svc.onChest(actor,ref)===true)return null;const seen=engine.sees(ref,actor);return seen.length?seen:null;}
function takeAll(actor){const all=engine.sees(2,actor);
  const moved=all.filter(e=>engine.take(2,actor,e.baseId,e.count)).length;if(moved)payments++;return moved===all.length;}
function pay(svc,actor,ref){const shown=press(svc,actor,ref);if(shown)takeAll(actor);return shown;}
let service=reload();
brokenSave=true;assert.equal(pay(service,1,2),null);assert.equal(payments,0,'A failed durable reservation cannot mint a reward');
brokenSave=false;assert.ok(press(service,1,2));assert.equal(payments,0,'A look into the chest moves nothing');
brokenSave=true;assert.equal(takeAll(1),false);assert.equal(payments,0,'A take the ledger cannot write down is refused');
brokenSave=false;assert.ok(takeAll(1));assert.equal(payments,1);
assert.equal(pay(service,1,2),null);assert.equal(payments,1,'The ledger alone holds the return');
assert.equal(pay(service,3,2),null);assert.equal(payments,1,'A second person shares the same container return');
const old=service;service=reload();assert.equal(pay(old,1,2),null,'Reload revokes the old award API');
assert.equal(pay(service,1,2),null);assert.equal(payments,1,'What paid stays spent over a reload');
assert.equal(service.opened({'371de:skyrim.esm':true}),true);distance=401;assert.equal(pay(service,1,2),null);assert.equal(payments,1);
distance=20;dead=true;assert.equal(pay(service,1,2),null);dead=false;
human=false;assert.equal(pay(service,1,2),null);human=true;
assert.equal(payments,1,'Out-of-reach, dead and NPC activators cannot receive rewards');
// The server stops between a take's ledger line and the engine's move: the ledger has them gone.
assert.ok(press(service,1,2));const seen=engine.sees(2,1);assert.ok(takeAll(1));payments--;
service=reload();ctx.mp.set(2,'goodsShown',{actor:1,entries:seen});assert.equal(takeAll(1),false,'What a window still shows is not taken before a press asks the ledger');
assert.equal(pay(service,1,2),null);assert.equal(payments,1,'An uncertain move is not replayed');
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
