'use strict';
const fs=require('fs'),path=require('path'),vm=require('vm'),assert=require('assert/strict');
const standInEngine = require('../../tests/stand-in-engine');
const gm=fs.readFileSync(path.join(__dirname,'../gamemode.js'),'utf8');
const block=gm.split('// ==== thornswood staff observation authority ====')[1].split('// ==== end thornswood staff observation authority ====')[0];
let staff=true,now=1000,invisible=false,renew=true,policy=true,down=0,pk=0;
const audit=[],native=[],logs=[];
const actors={11:{profileId:101,isDead:false,life:'a',worldOrCellDesc:'3c:Skyrim.esm'},12:{profileId:102,isDead:false,life:'b',worldOrCellDesc:'3c:Skyrim.esm'}};
let online=[11,12];
var box={Date:{now:()=>now},guard:(_n,f)=>f,setInterval:()=>1,clearInterval:()=>{},log:s=>logs.push(s),
  __thornswoodStaff:{authorizeTool:(cmd,pid,actor,tier)=>cmd.proven&&staff&&tier==='staff'&&actors[actor].profileId===pid?'':'Denied',pkNow:()=>({[pk]:true}),nameOf:id=>'Person '+id,record:(...a)=>audit.push(a)},
  __thornswoodHurt:{read:id=>({down:id===down})},__thornswoodStaffPermissions:{allows:()=>policy},
  __thornswoodPassSeen:{passes:{101:{x:2000}}},__thornswoodCommandRoles:{staff:()=>staff},__thornswoodStaffTools:{isInvisible:()=>invisible},
  mp:standInEngine({get:(id,key)=>id===0?online:actors[id]&&actors[id][key],getActorRuntimeIdentity:id=>actors[id].life,beginObservation:(...a)=>{native.push(['begin',...a]);return true;},renewObservation:(...a)=>{native.push(['renew',...a]);return renew;},endObservation:(...a)=>{native.push(['end',...a]);return true;}},{without:['supportsDetachedObservation']})};
vm.createContext(box);vm.runInContext(block,box);const api=box.__thornswoodObservation;
let passes=0;function yes(name,ok){assert.ok(ok,name);passes++;console.log('PASS '+name);}
const begin = box.mp.beginObservation; delete box.mp.beginObservation;
yes('build without native transport cannot authorize observation',/rendering/.test(api.start({proven:true},101,11,102))&&native.length===0);
box.mp.beginObservation=begin;
actors[12].worldOrCellDesc='4c:Skyrim.esm';
yes('other-world target refused before starting native transport',/loaded scene/.test(api.start({proven:true},101,11,102))&&native.length===0);
actors[12].worldOrCellDesc=actors[11].worldOrCellDesc;
yes('unproven client and ordinary role are refused',api.start({},101,11,102)==='Denied'&&native.length===0);
staff=false;yes('nonstaff role refused',api.start({proven:true},101,11,102)==='Denied'&&native.length===0);staff=true;
yes('wrong or own character ID refused',/another/.test(api.start({proven:true},101,11,101))&&/uniquely/.test(api.start({proven:true},101,11,999)));
invisible=true;yes('concealed target refused',/unavailable/.test(api.start({proven:true},101,11,102)));invisible=false;
yes('exact authorized target begins and is audited',api.start({proven:true},101,11,102)===''&&native[0].join(',')==='begin,11,12,false'&&audit[0][0]==='spectate-start'&&audit[0][3]===102);
yes('duplicate active session refused',/current/.test(api.start({proven:true},101,11,102)));
api.tick();yes('authenticated active session renews existing target',native[native.length-1].join(',')==='renew,11,12');
policy=false;api.tick();yes('visibility permission removal ends and audits observation',native[native.length-1].join(',')==='end,11'&&audit[audit.length-1][0]==='spectate-end');policy=true;
yes('can start after permission restored',api.start({proven:true},101,11,102)==='');staff=false;api.tick();yes('role removal ends and audits observation',native[native.length-1].join(',')==='end,11'&&audit[audit.length-1][0]==='spectate-end');staff=true;
yes('can start later authorized session',api.start({proven:true},101,11,102)==='');actors[12].life='c';api.tick();yes('target runtime change revokes',native[native.length-1].join(',')==='end,11');
yes('can start new target runtime after explicit request',api.start({proven:true},101,11,102)==='');now=2001;api.tick();yes('expired join pass revokes',native[native.length-1].join(',')==='end,11');now=1000;
yes('native session can restart',api.start({proven:true},101,11,102)==='');renew=false;api.tick();yes('refused native lease ends authority and audit',native[native.length-1].join(',')==='end,11');renew=true;
yes('explicit stop ends and audit is retained',api.start({proven:true},101,11,102)===''&&api.end(11,'Closed menu')===true&&audit[audit.length-1][5]==='Closed menu');
actors[12].worldOrCellDesc='4c:Skyrim.esm';
let fenced=true,queries=0;box.mp.supportsDetachedObservation=()=>true;box.mp.isObservationActive=()=>{queries++;return fenced;};
yes('normal participants do not call the native owner lease query',api.active(12)===false&&queries===0);
yes('detached-capable engine permits exact other-world target',api.detachedReady()&&api.start({proven:true},101,11,102)===''&&native[native.length-1].join(',')==='begin,11,12,true');
api.end(11,'Close');yes('relay remains fenced until native restore completes',api.active(11)===true);
yes('cannot replace a closing detached observation',/current/.test(api.start({proven:true},101,11,102)));
vm.runInContext(block,box);yes('gamemode reload retains the closing owner fence',box.__thornswoodObservation.active(11)===true);fenced=false;
yes('relay resumes only after native exact restore acknowledgement',box.__thornswoodObservation.active(11)===false);
queries=0;yes('restored owners no longer query the native lease',box.__thornswoodObservation.active(11)===false&&queries===0);
const next=box.__thornswoodObservation;
down=11;yes('downed staff cannot begin',/authority/.test(next.start({proven:true},101,11,102)));down=0;
pk=102;yes('permanently dead target cannot be observed',/unavailable/.test(next.start({proven:true},101,11,102)));pk=0;
yes('target can be observed again when available',next.start({proven:true},101,11,102)==='');down=12;next.tick();yes('target becoming downed revokes active observation',native[native.length-1].join(',')==='end,11');
console.log(passes+' passed, 0 failed');
