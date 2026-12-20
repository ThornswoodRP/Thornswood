'use strict';
const fs=require('fs'),path=require('path'),vm=require('vm'),assert=require('assert/strict');
const gm=fs.readFileSync(path.join(__dirname,'../gamemode.js'),'utf8');
const block=gm.split('// ==== thornswood staff observation authority ====')[1].split('// ==== end thornswood staff observation authority ====')[0];
let staff=true,now=1000,invisible=false,renew=true;
const audit=[],native=[],logs=[];
const actors={11:{profileId:101,isDead:false,life:'a'},12:{profileId:102,isDead:false,life:'b'}};
let online=[11,12];
var box={Date:{now:()=>now},guard:(_n,f)=>f,setInterval:()=>1,clearInterval:()=>{},log:s=>logs.push(s),
  __thornswoodStaff:{authorizeTool:(cmd,pid,actor,tier)=>cmd.proven&&staff&&tier==='staff'&&actors[actor].profileId===pid?'':'Denied',nameOf:id=>'Person '+id,record:(...a)=>audit.push(a)},
  __thornswoodPassSeen:{passes:{101:{x:2000}}},__thornswoodCommandRoles:{staff:()=>staff},__thornswoodStaffTools:{isInvisible:()=>invisible},
  mp:{get:(id,key)=>id===0?online:actors[id]&&actors[id][key],getActorRuntimeIdentity:id=>actors[id].life,beginObservation:(...a)=>{native.push(['begin',...a]);return true;},renewObservation:(...a)=>{native.push(['renew',...a]);return renew;},endObservation:(...a)=>{native.push(['end',...a]);return true;}}};
vm.createContext(box);vm.runInContext(block,box);const api=box.__thornswoodObservation;
let passes=0;function yes(name,ok){assert.ok(ok,name);passes++;console.log('PASS '+name);}
yes('build without real renderer cannot authorize observation',/rendering/.test(api.start({proven:true},101,11,102))&&native.length===0);
box.__thornswoodObservationRendererReady=true;
yes('unproven client and ordinary role are refused',api.start({},101,11,102)==='Denied'&&native.length===0);
staff=false;yes('nonstaff role refused',api.start({proven:true},101,11,102)==='Denied'&&native.length===0);staff=true;
yes('wrong or own character ID refused',/another/.test(api.start({proven:true},101,11,101))&&/uniquely/.test(api.start({proven:true},101,11,999)));
invisible=true;yes('concealed target refused',/unavailable/.test(api.start({proven:true},101,11,102)));invisible=false;
yes('exact authorized target begins and is audited',api.start({proven:true},101,11,102)===''&&native[0].join(',')==='begin,11,12'&&audit[0][0]==='spectate-start'&&audit[0][3]===102);
yes('duplicate active session refused',/current/.test(api.start({proven:true},101,11,102)));
api.tick();yes('authenticated active session renews existing target',native[native.length-1].join(',')==='renew,11,12');
staff=false;api.tick();yes('role removal ends and audits observation',native[native.length-1].join(',')==='end,11'&&audit[audit.length-1][0]==='spectate-end');staff=true;
yes('can start later authorized session',api.start({proven:true},101,11,102)==='');actors[12].life='c';api.tick();yes('target runtime change revokes',native[native.length-1].join(',')==='end,11');
yes('can start new target runtime after explicit request',api.start({proven:true},101,11,102)==='');now=2001;api.tick();yes('expired join pass revokes',native[native.length-1].join(',')==='end,11');now=1000;
yes('native session can restart',api.start({proven:true},101,11,102)==='');renew=false;api.tick();yes('refused native lease ends authority and audit',native[native.length-1].join(',')==='end,11');renew=true;
yes('explicit stop ends and audit is retained',api.start({proven:true},101,11,102)===''&&api.end(11,'Closed menu')===true&&audit[audit.length-1][5]==='Closed menu');
console.log(passes+' passed');
