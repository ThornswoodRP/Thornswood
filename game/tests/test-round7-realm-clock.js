'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),vm=require('node:vm'),assert=require('node:assert/strict');
const standInEngine = require('../../tests/stand-in-engine');
const gm=fs.readFileSync(path.join(__dirname,'../gamemode.js'),'utf8');
const block=gm.split('// ==== thornswood staff world controls ====')[1].split('// ==== end thornswood staff world controls ====')[0];
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'realm-clock-')),file=path.join(dir,'realm-game-clock.json');
let active=true,admin=true,proof=true,failWrite=false,failNative=false,at=1797680000000,anchor={realMs:0,gameMs:0,rate:1};const views=[],records=[],logs=[];
function boot(capability=true){
  const mp=standInEngine({getServerSettings:()=>({thornswoodServer:'dev',privDir:dir}),get:(id,key)=>id===0?[11]:101,getActorRuntimeIdentity:()=> 'life',makeProperty(){},set:(...a)=>views.push(a),
    writeFileWhole:(name,text)=>{if(failWrite)throw Error('write failed');fs.writeFileSync(name+'.tmp',text);fs.renameSync(name+'.tmp',name);}},{without:capability?[]:['getRealmClock','setRealmClock']});
  if(capability){mp.getRealmClock=()=>({realMs:at,gameMs:anchor.realMs?anchor.gameMs+(at-anchor.realMs)*anchor.rate:at,rate:anchor.rate});mp.setRealmClock=(realMs,gameMs,rate)=>{if(failNative){failNative=false;throw Error('native failed');}anchor={realMs,gameMs,rate};};}
  const ctx={mp,require,Date,Map,Set,guard:(_n,f)=>f,setInterval:()=>1,clearInterval(){},log:s=>logs.push(s),
    __thornswoodStaffPermissions:{allows:(_p,k,t)=>k==='world'&&active&&(t!=='admin'||admin)},__thornswoodStaff:{authorizeTool:()=>proof?'':'proof missing',tell(){},nameOf:()=> 'Staff',record:(...a)=>records.push(a)},__thornswoodCommandTools:{register(){}}};
  vm.createContext(ctx);vm.runInContext(block,ctx);return ctx.__thornswoodStaffWorld;
}
let api=boot(),count=0;
function command(...args){api.command({proven:true},'/staffworld',['/staffworld','time',...args],101,11);return views.at(-1)[2];}
function yes(label,ok){assert.ok(ok,label);count++;console.log('PASS '+label);}
try{
  let d=command('view').time.clock;yes('default native UTC clock is exposed and ready',d.editable&&d.rate===1&&d.realMs===d.gameMs&&d.revision===0);
  admin=false;command('clock','0','rate','20');yes('staff without admin cannot change game time',anchor.rate===1);admin=true;
  proof=false;const before=views.length;command('clock','0','rate','20');yes('unproved owner cannot obtain or change the clock',views.length===before&&anchor.rate===1);proof=true;
  yes('stale revision and malformed rate are refused',command('clock','1','rate','20').time.clock.revision===0&&command('clock','0','rate','61').time.clock.revision===0);
  failWrite=true;command('clock','0','rate','20');yes('failed durable save leaves native state unchanged',anchor.rate===1&&records.length===0);failWrite=false;
  const beforeGame=command('view').time.clock.gameMs;d=command('clock','0','rate','20').time.clock;yes('rate save keeps the current game time and updates the real native anchor',d.rate===20&&d.gameMs===beforeGame&&records[0][0]==='gameclock');
  yes('the exact durable anchor is kept in the current realm private directory',JSON.parse(fs.readFileSync(file,'utf8')).rate===20);
  at+=60000;yes('game time advances at the saved rate while real time advances normally',command('view').time.clock.gameMs===beforeGame+1200000);
  d=command('clock','1','hour','08:30').time.clock;yes('a time change keeps the current game date and selected rate',new Date(d.gameMs).toISOString().slice(11,16)==='08:30'&&d.rate===20);
  const saved=fs.readFileSync(file,'utf8'),old=d.gameMs;failNative=true;d=command('clock','2','rate','30').time.clock;yes('publication failure restores native and durable prior anchor',d.rate===20&&d.revision===2&&d.gameMs===old&&saved===fs.readFileSync(file,'utf8')&&records.length===2);
  anchor={realMs:0,gameMs:0,rate:1};api=boot();d=command('view').time.clock;yes('restart restores the same game anchor and revision from private settings',d.revision===2&&d.rate===20&&d.gameMs===old);
  d=command('clock','2','reset').time.clock;yes('reset restores default UTC calendar and rate durably',d.rate===1&&d.gameMs===at&&JSON.parse(fs.readFileSync(file,'utf8')).realMs===0);
  api=boot(false);yes('old native engine has no cosmetic clock controls',command('view').time.clock===null);
  fs.writeFileSync(file,'broken');api=boot();yes('invalid private settings are preserved and edit controls are refused',!command('view').time.clock.editable&&command('clock','0','rate','20').time.clock.rate===1&&fs.readFileSync(file,'utf8')==='broken');
}finally{fs.rmSync(dir,{recursive:true,force:true});}
console.log(count+' passed');
