'use strict';
const fs=require('fs'),path=require('path'),vm=require('vm'),assert=require('assert/strict');
const gm=fs.readFileSync(path.join(__dirname,'../gamemode.js'),'utf8');
const block=gm.split('// ==== thornswood staff world controls ====')[1].split('// ==== end thornswood staff world controls ====')[0];
let contributions=0,epoch=1000,admin=true,allowed=true,proof=true,save=true,weatherRevision=1,npcRevision=4,patrolRevision=2,habitatRevision=3,movement=true,rulesAllowed=true;
let winterCold=6;const delivered=[],records=[],views=[],logs=[];let watch;
const row=(key,kind,habitat,cell,pos)=>[key,'base',cell||'cell',pos||[0,0,0],100,30,kind,habitat,1,4,'bucket'+key,0,'Species','Guild '+key];
const box={Date,Map,Set,guard:(_n,f)=>f,setInterval:f=>{watch=f;return 1;},clearInterval:()=>{},log:s=>logs.push(s),
  mp:{getServerSettings:()=>({thornswoodServer:'dev'}),getIdFromDesc:ref=>ref==='one'?1:0,get:(id,key)=>id===0?[11,12,12]:id===11?101:102,getActorRuntimeIdentity:id=>String(id),makeProperty:()=>{},set:(...a)=>views.push(a)},
  __thornswoodStaffPermissions:{allows:(_p,k,t)=>((k==='world'&&allowed||k==='rules'&&rulesAllowed)&&(t!=='admin'||admin)||k==='movement'&&movement)},
  __thornswoodStaff:{authorizeTool:()=>proof?'':'proof missing',tell:(...a)=>delivered.push(a),nameOf:()=> 'Staff',record:(...a)=>records.push(a),goToHabitat:(_c,_p,_a,key)=>movement&&key==='buckettwo',recentRecord:()=>({rows:[{did:'announce',at:'2026-12-01T00:00:00Z',by:'Staff',why:'Existing note'},{did:'ban',why:'Private action'}]})},
  __thornswoodCommandTools:{register:()=>{}},__thornswoodSeason:{WEEK:100,epoch:()=>epoch,setEpoch:n=>{if(save){epoch=n;return true;}return false;},seasonAt:()=> 'spring',turnsAt:()=>2000,winterCold:()=>winterCold,setWinterCold:n=>{if(!save||!(n>=0&&n<=30))return false;winterCold=n;return true;},staffWeatherView:()=>({revision:weatherRevision,rows:[{climate:'RiftHoldLocation',name:'The Rift',kind:'rain'}]}),staffWeather:(revision,climate,kind,minutes)=>{if(!save||revision!==weatherRevision||climate!=='RiftHoldLocation'||!(kind==='storm'&&minutes===30))return false;weatherRevision++;return true;}},
  __thornswoodEconomy:{snapshot:()=>({days:{'2026-12-01':{rift:{bought:{x:2}}},'2026-12-02':{rift:{bought:{x:3}}}},names:{x:'Bread'}})},
  __thornswoodMerchantTrade:{contribute:(_a,_p,id,ref,rev,kind,count,item,guard)=>{if(!guard()||id!==1||ref!=='one'||rev!==3)return {accepted:false,reason:'Refused'};contributions++;return {accepted:true,done:false,id:'receipt',count,label:'Gold'};}},__thornswoodNpcMerchants:{ledgerStates:()=>[{reference:'one',state:{purse:45,stock:[],commissions:{private:123}}}],staffLedgerView:ref=>ref==='one'?{reference:ref,purse:45,revision:3,pending:true,stock:Array.from({length:102},(_,i)=>({desc:'form'+i,name:'Bread',count:2}))}:null},__thornswoodNpcPopulation:{staffSpawnCounts:()=>[{key:'bucketone',alive:1}],staffHabitatView:()=>({revision:habitatRevision,editable:true,rows:[{key:'buckettwo',placed:1,value:{cap:null,returnMinutes:null}}]}),staffHabitatSave:(rev,key,value)=>{if(rev!==habitatRevision||key!=='buckettwo'||!save||value&&value.cap<1)return false;habitatRevision++;return true;},spawned:()=>[],staffNpcView:()=>({revision:npcRevision,kinds:[{kind:'enemy:nord'}],protected:[{reference:'one'}]}),staffNpcSave:(revision,key,value)=>{if(!save||revision!==npcRevision||key!=='enemy:nord')return false;npcRevision++;return true;}},__thornswoodNpcRuntime:{getStatus:()=>({loaded:1,controlled:1})},
  __thornswoodPlaceName:cell=>cell==='cell'?'The Bannered Mare':'',WORLDSPACES:new Set(['tamriel']),DATA:{capitals:{RiftHoldLocation:{town:'Riften',pos:[0,0,0]}}},
  __thornswoodPatrolSettings:{view:()=>({revision:patrolRevision}),change:(_p,_a,r,v)=>{if(r!==patrolRevision||v[0]!=='global')return false;patrolRevision++;return true;}},
  NPC_POPULATION_DATA:{keep:[row('one','trader','city'),row('two','enemy','dungeon')]},holdAt:()=> 'RiftHoldLocation'};
vm.createContext(box);vm.runInContext(block,box);const api=box.__thornswoodStaffWorld;
function call(...args){api.command({proven:true},'/staffworld',['/staffworld',...args],101,11);}
function view(){return views[views.length-1][2];}
const enc=o=>encodeURIComponent(JSON.stringify(o));
let count=0;function yes(label,ok){assert.ok(ok,label);count++;console.log('PASS '+label);}
proof=false;call('announcements','view');yes('unproved command cannot obtain announcement history',views.length===0);proof=true;
allowed=false;call('economy','view');yes('world permission denied without private view',views.length===0);allowed=true;
call('announcements','view');yes('only announcement history is shown',view().server==='dev'&&view().history.length===1&&view().history[0].text==='Existing note');
call('time','view');yes('actual season, winter cold and weather state',view().time.epoch===1000&&view().time.winterCold===6&&view().time.weather.rows[0].kind==='rain'&&view().time.weather.revision===1);
admin=false;call('time','save',enc({epoch:1000,season:'winter',winterCold:9,weather:1,sky:[['RiftHoldLocation','storm',30]]}));yes('ordinary staff change nothing on Time and weather',epoch===1000&&winterCold===6&&weatherRevision===1&&!view().ok);admin=true;
call('time','save',enc({epoch:999,season:'winter'}));yes('stale season edit is refused, and says which',epoch===1000&&!view().ok&&view().said.includes('the season'));
save=false;call('time','save',enc({epoch:1000,season:'winter',winterCold:9}));yes('a failed durable write does not audit success',epoch===1000&&winterCold===6&&records.length===0&&!view().ok);save=true;
call('time','save',enc({epoch:1000,season:'winter',winterCold:9,weather:1,sky:[['RiftHoldLocation','storm',30]]}));
yes('one Save sets the season, the winter cold and a storm over a hold, each on the record',epoch>1000&&winterCold===9&&weatherRevision===2&&view().ok&&view().said==='Saved.'&&records.map(r=>r[0]).join()==='season,season,weather');
call('time','save',enc({epoch:epoch,winterCold:7,weather:1,sky:[['RiftHoldLocation','storm',30]]}));yes('what somebody else changed is named, and the rest is saved',winterCold===7&&weatherRevision===2&&!view().ok&&view().said.includes('the weather in The Rift')&&!view().said.includes('cold'));
call('time','save','%7Bbroken');yes('a save that cannot be read changes nothing',winterCold===7&&!view().ok);
call('economy','view');yes('economy reads real ledger purse, strips private fields and counts measured activity',view().merchants[0].purse===45&&view().merchants[0].commissions===undefined&&view().economy[0].activity[0].items[0].count===5);
call('spawns','query','["towns","",0]');yes('a town row has its cap, who is alive and what is protected',view().spawns.rows[0].cap===4&&view().spawns.rows[0].alive===1&&view().spawns.rows[0].protected===1);
yes('a room goes by its own name',view().spawns.rows[0].place==='The Bannered Mare');
call('spawns','query','["dungeons","",0]');yes('nobody loaded there is not called nobody alive',view().spawns.rows[0].alive===null);
call('npcs','view');yes('world NPC rules view is owner only and uses authoritative catalogue',view().npcs.revision===4&&view().npcs.protected[0].reference==='one');
admin=false;call('npcs','reset','4','enemy:nord');yes('ordinary staff cannot write NPC settings',npcRevision===4);admin=true;
call('npcs','reset','4','enemy:nord');yes('authorized reset uses revision and staff audit',npcRevision===5&&records.at(-1)[0]==='worldnpcrules');
call('economy','merchant','["one",100]');yes('detailed merchant view is bounded and reports actual revision and pending state',view().merchant.revision===3&&view().merchant.pending&&view().merchant.total===102&&view().merchant.stock.length===2);
admin=false;call('economy','contribute','["one",3,"fund",10,""]');yes('ordinary staff cannot contribute to the merchant',contributions===0);admin=true;
call('economy','contribute','["one",2,"fund",10,""]');yes('stale merchant revision refused without audit',contributions===0);
call('economy','contribute','["one",3,"fund",10,""]');yes('admin submission uses guarded actual receipt, reports pending without false completion',contributions===1&&records.at(-1)[0]==='merchantcontribution'&&records.at(-1)[7].receipt==='receipt'&&records.at(-1)[7].confirmed===false&&view().said.includes('waiting'));
call('economy','merchant','["unknown",0]');yes('unknown merchant has no private ledger details',!view().merchant);
call('patrols','view');yes('patrols view is authoritative',view().patrols.revision===2);
admin=false;call('patrols','save','2','["global",{}]');yes('ordinary staff cannot change patrol settings',patrolRevision===2);admin=true;call('patrols','save','2','["global",{}]');yes('authorized patrol settings use revision and audit',patrolRevision===3&&records.at(-1)[0]==='patrolrules');
call('spawns','view');yes('staff receives the revision and settings of a known row only',view().spawns.revision===3&&view().spawns.rows[0].setting.key==='buckettwo');
const cap=(rev,key,value)=>enc({revision:rev,habitats:[[key,value]],dungeons:[]});
admin=false;call('spawns','save',cap(3,'buckettwo',{cap:2,returnMinutes:10}));yes('read-only staff cannot edit habitats',habitatRevision===3);admin=true;
call('spawns','save',cap(2,'buckettwo',{cap:2,returnMinutes:10}));yes('stale request refuses',habitatRevision===3&&!view().ok);
call('spawns','save',cap(3,'nowhere',{cap:2,returnMinutes:10}));yes('an unknown place refuses',habitatRevision===3&&!view().ok);
call('spawns','save',cap(3,'buckettwo',{cap:2,returnMinutes:10}));yes('one Save keeps a cap and a return time, on the record',habitatRevision===4&&view().ok&&records.at(-1)[0]==='habitat');
call('spawns','goto','"buckettwo"');yes('authorized habitat navigation calls shared authority',view().ok&&view().said==='You are there.');
movement=false;call('spawns','goto','"buckettwo"');yes('movement permission independently reflected',!view().canGo&&!view().ok);
allowed=true;movement=true;
box.NPC_POPULATION_DATA.keep.length=0;box.NPC_POPULATION_DATA.keep.push(row('two','enemy','dungeon'));
for(let i=0;i<65;i++)box.NPC_POPULATION_DATA.keep.push(row('p'+i,'animal','wilderness','tamriel',[i<40?40000:0,40000,0]));
vm.runInContext(block,box);const fresh=box.__thornswoodStaffWorld;api.command=fresh.command;
call('spawns','query','["wildlife","Species",20]');yes('server search matches actual species, pages at most 20 rows',view().spawns.rows.length===20&&view().spawns.offset===20&&view().spawns.total===65);
yes('a wild place goes by the way from its town',view().spawns.rows[0].place==='Far north-east of Riften'&&view().spawns.rows[0].hold==='The Rift');
call('spawns','query','["wildlife","north of riften",0]');yes('the search reads the place as it is written',view().spawns.total===25&&view().spawns.rows[0].place==='North of Riften');
call('spawns','query','["wildlife","Species",20]');call('spawns','view');yes('refresh retains authorized bounded query',view().spawns.offset===20&&view().spawns.group==='wildlife');
call('spawns','query','["wildlife","Species",300]');yes('out-of-range page clamps to actual last page',view().spawns.offset===60&&view().spawns.rows.length===5);
call('spawns','query','["towns","missing",0]');yes('no match yields an empty view',view().spawns.total===0&&view().spawns.rows.length===0);
allowed=false;call('npcs','view');yes('Rules-only delegation retains its own NPC view',view().allowed&&view().npcs.revision===5);
rulesAllowed=false;watch();yes('Rules permission revocation clears NPC data',!view().allowed&&view().npcs===undefined);
allowed=true;call('spawns','view');allowed=false;watch();yes('open world view is revoked when policy changes',!view().allowed&&view().spawns===undefined);
allowed=true;admin=true;const actions=[];
box.__thornswoodDungeons={staffPopulationRows:()=>[{id:'barrow',name:'Bleak Falls Barrow',kind:'nordic_ruin',cap:8,required:4,alive:2,backMax:3600}],staffPopulationChange:(...args)=>{actions.push(args);return 'Population operation saved.';}};
call('spawns','query','["dungeons","Bleak Falls",0]');yes('actual dungeon director rows join the searchable spawn place catalogue',view().spawns.total===1&&view().spawns.rows[0].dungeon.id==='barrow');
admin=false;call('spawns','dungeon','["barrow",3,"run-one",5,"fill"]');yes('delegated viewer cannot alter the director',actions.length===0);
admin=true;call('spawns','dungeon','["barrow",3,"run-one",5,"fill"]');yes('authorized world operation sends exact revision and audits real result',actions.length===1&&actions[0][0]===101&&actions[0][4]===5&&records.at(-1)[0]==='dungeonpopulation');
call('spawns','dungeon','["barrow",3,"run-one",5,"save"]');yes('its numbers go through Save alone',actions.length===1&&!view().ok);
call('spawns','save',enc({revision:4,habitats:[['buckettwo',{cap:3,returnMinutes:null}]],dungeons:[['barrow',3,'run-one',5,[9,3600,7200]]]}));
yes('a dungeon and a wild place go in one Save',habitatRevision===5&&actions.length===2&&actions[1][5]==='save'&&actions[1][6].join()==='9,3600,7200'&&view().ok);
box.__thornswoodDungeons.staffPopulationChange=()=>{throw Error('Somebody is inside.');};call('spawns','save',enc({revision:5,habitats:[],dungeons:[['barrow',3,'run-one',5,[9,3600,7200]]]}));
yes('a dungeon that refuses says why',!view().ok&&view().said.includes('Somebody is inside.'));
// The page is live: what changed is sent by itself, and nothing is when nothing did.
let clock=Date.now();box.Date=class extends Date{static now(){return clock;}};
call('time','view');let sent=views.length;clock+=6000;watch();yes('a page nothing changed on is not sent again',views.length===sent);
winterCold=3;clock+=6000;watch();yes('a change somebody else made comes by itself',views.length===sent+1&&view().time.winterCold===3&&view().said==='');
call('time','close');winterCold=4;clock+=6000;watch();yes('a closed page is sent nothing',views.length===sent+1);
console.log(count+' passed');
