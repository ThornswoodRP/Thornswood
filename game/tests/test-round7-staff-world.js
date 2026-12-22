'use strict';
const fs=require('fs'),path=require('path'),vm=require('vm'),assert=require('assert/strict');
const gm=fs.readFileSync(path.join(__dirname,'../gamemode.js'),'utf8');
const block=gm.split('// ==== thornswood staff world controls ====')[1].split('// ==== end thornswood staff world controls ====')[0];
let epoch=1000,admin=true,allowed=true,proof=true,save=true,weatherRevision=1,npcRevision=4,patrolRevision=2,habitatRevision=3,movement=true,rulesAllowed=true;
const delivered=[],records=[],views=[],logs=[];let watch;
const row=(key,kind,habitat)=>[key,'base','cell',[0,0,0],100,30,kind,habitat,1,4,'bucket'+key,0,'Species','Guild '+key];
const box={Date,Map,Set,guard:(_n,f)=>f,setInterval:f=>{watch=f;return 1;},clearInterval:()=>{},log:s=>logs.push(s),
  mp:{getServerSettings:()=>({thornswoodServer:'dev'}),getIdFromDesc:ref=>ref==='one'?1:0,get:(id,key)=>id===0?[11,12,12]:id===11?101:102,getActorRuntimeIdentity:id=>String(id),makeProperty:()=>{},set:(...a)=>views.push(a)},
  __thornswoodStaffPermissions:{allows:(_p,k,t)=>((k==='world'&&allowed||k==='rules'&&rulesAllowed)&&(t!=='admin'||admin)||k==='movement'&&movement)},
  __thornswoodStaff:{authorizeTool:()=>proof?'':'proof missing',tell:(...a)=>delivered.push(a),nameOf:()=> 'Staff',record:(...a)=>records.push(a),goToHabitat:(_c,_p,_a,key)=>movement&&key==='buckettwo',recentRecord:()=>({rows:[{did:'announce',at:'2026-12-01',by:'Staff',why:'Existing note'},{did:'ban',why:'Private action'}]})},
  __thornswoodCommandTools:{register:()=>{}},__thornswoodSeason:{WEEK:100,epoch:()=>epoch,setEpoch:n=>{if(save){epoch=n;return true;}return false;},seasonAt:()=> 'spring',turnsAt:()=>2000,outdoorShift:()=>-6,skyView:()=>[{climate:'RiftHoldLocation',kind:'rain',until:5000}],staffWeatherView:()=>({revision:weatherRevision,rows:[{climate:'RiftHoldLocation',name:'The Rift'}]}),staffWeather:(revision,climate,kind,minutes)=>{if(!save||revision!==weatherRevision||climate!=='RiftHoldLocation'||kind!=='rain'||minutes!==30)return false;weatherRevision++;return true;}},
  __thornswoodEconomy:{snapshot:()=>({days:{'2026-12-01':{rift:{bought:{x:2}}},'2026-12-02':{rift:{bought:{x:3}}}},names:{x:'Bread'}})},
  __thornswoodNpcPopulation:{staffSpawnCounts:()=>[{key:'bucketone',alive:1}],staffHabitatView:()=>({revision:habitatRevision,editable:true,rows:[{key:'buckettwo',placed:1,value:{cap:null,returnMinutes:null}}]}),staffHabitatSave:(rev,key,value)=>{if(rev!==habitatRevision||key!=='buckettwo'||!save||value&&value.cap<1)return false;habitatRevision++;return true;},spawned:()=>[],staffNpcView:()=>({revision:npcRevision,kinds:[{kind:'enemy:nord'}],protected:[{reference:'one'}]}),staffNpcSave:(revision,key,value)=>{if(!save||revision!==npcRevision||key!=='enemy:nord')return false;npcRevision++;return true;}},__thornswoodNpcRuntime:{getStatus:()=>({loaded:1,controlled:1})},
  __thornswoodPatrolSettings:{view:()=>({revision:patrolRevision}),change:(_p,_a,r,v)=>{if(r!==patrolRevision||v[0]!=='global')return false;patrolRevision++;return true;}},
  NPC_POPULATION_DATA:{keep:[row('one','trader','city'),row('two','enemy','dungeon')]},holdAt:()=> 'RiftHoldLocation'};
vm.createContext(box);vm.runInContext(block,box);const api=box.__thornswoodStaffWorld;
function call(...args){api.command({proven:true},'/staffworld',['/staffworld',...args],101,11);}
function view(){return views[views.length-1][2];}
let count=0;function yes(label,ok){assert.ok(ok,label);count++;console.log('PASS '+label);}
proof=false;call('announcements','view');yes('unproved command cannot obtain announcement history',views.length===0);proof=true;
allowed=false;call('economy','view');yes('world permission denied without private view',views.length===0);allowed=true;
call('announcements','view');yes('only announcement history is shown',view().server==='dev'&&view().history.length===1&&view().history[0].text==='Existing note');
call('announcements','send','Hello');yes('announcement sent once per current realm profile and audited',delivered.filter(a=>a[1]==='Announcement from staff: Hello').length===2&&records[0][0]==='announce'&&records[0][1]===101);
call('time','view');yes('actual season and weather state',view().time.epoch===1000&&view().time.weather[0].kind==='rain');
admin=false;call('time','season','1000','winter');yes('ordinary staff cannot change the season',epoch===1000);admin=true;
call('time','season','999','winter');yes('stale season edit is refused',epoch===1000);
save=false;call('time','season','1000','winter');yes('failed durable season write does not audit success',epoch===1000&&records.length===1);save=true;
call('time','season','1000','winter');yes('season edit uses durable epoch and exact audit',epoch>1000&&records.length===2&&records[1][0]==='season');
call('economy','view');yes('economy counts measured activity and shows no trader, which the Merchant\'s Guild page does',view().merchants===undefined&&view().economy[0].activity[0].items[0].count===5);
call('spawns','view');yes('spawns use authored caps and only known live count, preserve protected merchants',view().spawns.rows[0].cap===4&&view().spawns.rows[0].loadedAlive===1&&view().spawns.rows[0].protected===1&&view().spawns.rows[1].loadedAlive===null);
call('time','view');yes('authorized staff receive actual hold weather choices',view().time.weatherRules.revision===1);
admin=false;call('time','weather','1','RiftHoldLocation','rain','30');yes('ordinary staff cannot change a hold weather',weatherRevision===1);admin=true;
call('time','weather','0','RiftHoldLocation','rain','30');yes('stale weather update is rejected',weatherRevision===1);
call('time','weather','1','RiftHoldLocation','rain','30');yes('weather uses the actual store and writes staff audit',weatherRevision===2&&records.at(-1)[0]==='weather');
call('npcs','view');yes('world NPC rules view is owner only and uses authoritative catalogue',view().npcs.revision===4&&view().npcs.protected[0].reference==='one');
admin=false;call('npcs','reset','4','enemy:nord');yes('ordinary staff cannot write NPC settings',npcRevision===4);admin=true;
call('npcs','reset','4','enemy:nord');yes('authorized reset uses revision and staff audit',npcRevision===5&&records.at(-1)[0]==='worldnpcrules');
call('patrols','view');yes('patrols view is authoritative',view().patrols.revision===2);
admin=false;call('patrols','save','2','["global",{}]');yes('ordinary staff cannot change patrol settings',patrolRevision===2);admin=true;call('patrols','save','2','["global",{}]');yes('authorized patrol settings use revision and audit',patrolRevision===3&&records.at(-1)[0]==='patrolrules');
call('spawns','view');yes('staff receives revision and editable habitat data only on known rows',view().spawns.revision===3&&view().spawns.rows[0].setting===null&&view().spawns.rows[1].setting.key==='buckettwo');
admin=false;call('spawns','save','3','["buckettwo",{"cap":2,"returnMinutes":10}]');yes('read-only staff cannot edit habitats',habitatRevision===3);admin=true;
call('spawns','save','2','["buckettwo",{"cap":2,"returnMinutes":10}]');yes('stale request refuses',habitatRevision===3);
call('spawns','save','3','["buckettwo",{"cap":2,"returnMinutes":10}]');yes('successful habitat command uses durable authority and audit',habitatRevision===4&&records.at(-1)[0]==='habitat');
call('spawns','goto','"buckettwo"');yes('authorized habitat navigation calls shared authority',view().said==='Moved to the recorded habitat.');
movement=false;call('spawns','goto','"buckettwo"');yes('movement permission independently reflected',!view().canGo&&view().said.includes('refused'));
for(let i=0;i<65;i++)box.NPC_POPULATION_DATA.keep.push(row('p'+i,'animal','wilderness'));
call('spawns','query','["wildlife","Species",30]');yes('server search matches actual species, pages at most 30 rows',view().spawns.rows.length===30&&view().spawns.offset===30&&view().spawns.total===65);
call('spawns','view');yes('refresh retains authorized bounded query',view().spawns.offset===30&&view().spawns.group==='wildlife');
call('spawns','query','["wildlife","Species",300]');yes('out-of-range page clamps to actual last page',view().spawns.offset===60&&view().spawns.rows.length===5);
call('spawns','query','["towns","missing",0]');yes('no match yields an empty view',view().spawns.total===0&&view().spawns.rows.length===0);
allowed=false;call('npcs','view');yes('Rules-only delegation retains its own NPC view',view().allowed&&view().npcs.revision===5);
rulesAllowed=false;watch();yes('Rules permission revocation clears NPC data',!view().allowed&&view().npcs===undefined);
allowed=true;call('spawns','view');allowed=false;watch();yes('open world view is revoked when policy changes',!view().allowed&&view().spawns===undefined);
allowed=true;admin=true;const actions=[];
box.__thornswoodDungeons={staffPopulationRows:()=>[{id:'barrow',name:'Bleak Falls Barrow',kind:'nordic_ruin',cap:8,required:4,alive:2,backMax:3600}],staffPopulationChange:(...args)=>{actions.push(args);return 'Population operation saved.';}};
call('spawns','query','["dungeons","Bleak Falls",0]');yes('actual dungeon director rows join the searchable spawn place catalogue',view().spawns.total===1&&view().spawns.rows[0].dungeon.id==='barrow');
admin=false;call('spawns','dungeon','["barrow",3,"run-one",5,"fill",null]');yes('delegated viewer cannot alter the director',actions.length===0);
admin=true;call('spawns','dungeon','["barrow",3,"run-one",5,"fill",null]');yes('authorized world operation sends exact revision and audits real result',actions.length===1&&actions[0][0]===101&&actions[0][4]===5&&records.at(-1)[0]==='dungeonpopulation');
console.log(count+' passed');
