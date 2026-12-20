'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../gamemode.js'),'utf8');
const context={Map,Set,Math,Number,JSON};vm.createContext(context);
vm.runInContext(source.slice(source.indexOf('// NPC POPULATION POLICY BEGIN'),source.indexOf('// NPC POPULATION POLICY END')),context);
const row=(id,kind,habitat,species)=>[id+':Skyrim.esm','a:Skyrim.esm','3c:Skyrim.esm',[0,0,0],100,45,kind,habitat,2,20,'b'+id,0,species];
const data={version:1,plugins:['Skyrim.esm'],keep:[row('1','enemy','wilderness','nord'),row('2','enemy','dungeon','nord'),row('3','animal','wilderness','fox'),row('4','trader','city','nord')]};
const writes=[],properties=new Map();let saved=null,fail=false;
const store={read:()=>saved,write:x=>{if(fail)return false;saved=JSON.parse(JSON.stringify(x));return true;}};
const api={makeProperty(){},getIdFromDesc:d=>parseInt(String(d).split(':')[0],16),getDescFromId:id=>id.toString(16)+':Skyrim.esm',
  get:(id,key)=>key==='baseDesc'?'a:Skyrim.esm':properties.get(id+':'+key),set:(id,key,value)=>properties.set(id+':'+key,value),
  setNpcDifficultyTier:(id,n)=>writes.push([id,'tier',n]),setNpcCombatStats:(id,s)=>writes.push([id,'stats',s&&JSON.parse(s)]),setNpcServerControlled(){}};
const options={staffRules:store};const policy=context.createNpcPopulation(api,data,data.plugins,null,options);
const state=()=>({pos:[0,0,0],cellOrWorld:60,isHuman:false,isServerControlled:true,aggression:2,aggroRadius:[0,300,300]});
const plain=x=>JSON.parse(JSON.stringify(x));let count=0;
function yes(label,condition){assert.ok(condition,label);count++;console.log('PASS '+label);}
const v=policy.staffNpcView();yes('only natural outdoor kinds and actual protected actor appear',v.kinds.length===2&&v.protected.length===1&&v.protected[0].reference==='4:Skyrim.esm');
const value={tier:4,aggression:0,returnMinutes:17,extraCap:1,healthMultiplier:2,damageMultiplier:1.5};
fail=true;yes('failed save changes no settings or revision',!policy.staffNpcSave(0,'enemy:nord',value)&&policy.staffNpcView().revision===0);fail=false;
yes('stale, unlisted and malformed edits are refused',!policy.staffNpcSave(1,'enemy:nord',value)&&!policy.staffNpcSave(0,'trader:nord',value)&&!policy.staffNpcSave(0,'enemy:nord',{...value,tier:6}));
yes('valid rules are durable',policy.staffNpcSave(0,'enemy:nord',value)&&saved.revision===1&&saved.rows['enemy:nord'].tier===4);
policy.admit(1,state());policy.admit(2,state());policy.admit(4,state());
yes('natural actor receives custom tier and combat figures',writes.some(x=>x[0]===1&&x[1]==='tier'&&x[2]===4)&&writes.some(x=>x[0]===1&&x[1]==='stats'&&x[2].healthMultiplier===2));
yes('dungeon and service actors preserve authored tier and do not receive world combat multipliers',writes.some(x=>x[0]===2&&x[1]==='tier'&&x[2]===2)&&!writes.some(x=>[2,4].includes(x[0])&&x[1]==='stats'));
yes('death handler return reads current rule without changing dungeon or trader',policy.returnMinutes(1)===17&&policy.returnMinutes(2)===45&&policy.returnMinutes(4)===45&&properties.get('1:spawnDelay')===1020);
const live=policy.worldNpcState(1,state());yes('effective unaggressive world state suppresses proximity initiation but preserves dungeon settings',live.aggression===0&&live.aggroRadius.every(n=>n===0)&&policy.worldNpcState(2,state()).aggression===2);
yes('supplemental cap fences additional outdoor admission',!!policy.configure(0xff000001,state())&&!policy.configure(0xff000002,state()));
policy.release(0xff000001);yes('releasing dynamic slot permits replacement admission',!!policy.configure(0xff000003,state()));
const next=context.createNpcPopulation(api,data,data.plugins,null,options);next.admit(1,state());yes('restart reads durable settings',next.staffNpcView().revision===1&&next.returnMinutes(1)===17);
yes('reset saves and live tick restores authored tier and clears custom multipliers',next.staffNpcSave(1,'enemy:nord',null)&&next.worldNpcState(1,state()).aggression===2&&plain(writes.slice(-2))[0][2]===2&&writes.at(-1)[2]===null&&next.returnMinutes(1)===45);
properties.set('4278190085:thornswoodNpcCommanded',{run:'now'});properties.set('4278190085:private.thornswoodDungeonActor',{runId:'run'});const commanded=context.createNpcPopulation(api,data,data.plugins,null,{...options,run:'now'});const before=writes.length;commanded.admit(0xff000005,state());yes('managed dungeon spawn never receives a world tier or combat rewrite',writes.length===before);
const broken=context.createNpcPopulation(api,data,data.plugins,null,{staffRules:{read:()=>({version:1,revision:-1,rows:{}}),write:()=>{throw Error('would overwrite');}}});yes('malformed settings preserve authored cast and cannot be overwritten',!broken.staffNpcView().editable&&broken.returnMinutes(1)===45&&!broken.staffNpcSave(0,'enemy:nord',value));
console.log(count+' passed');
