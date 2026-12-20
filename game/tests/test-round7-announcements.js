'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),vm=require('node:vm'),assert=require('node:assert/strict');
const gm=fs.readFileSync(path.join(__dirname,'../gamemode.js'),'utf8');const block=gm.split('// ==== thornswood staff world controls ====')[1].split('// ==== end thornswood staff world controls ====')[0];
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'scheduled-announcements-')),file=path.join(dir,'scheduled-announcements.json');
let at=1797680000000,allowed=true,admin=true,proof=true,failWrite=false,failedActor=0,online=[11,12],staffProfile=101;const recipients=[],views=[],records=[],logs=[],properties={};let tick;
class TestDate extends Date{static now(){return at;}}
function boot(){const box={Date:TestDate,Map,Set,require,guard:(_n,f)=>f,setInterval:f=>{tick=f;return 1;},clearInterval(){},log:s=>logs.push(s),
  mp:{getServerSettings:()=>({thornswoodServer:'dev',privDir:dir}),get:(id,key)=>id===0?online.slice():id===11?101:102,getActorRuntimeIdentity:id=>String(id),makeProperty:(k,v)=>properties[k]=v,
   set:(id,key,data)=>{if(key==='thornswoodAnnouncement'){if(id===failedActor)throw Error('publication refused');recipients.push({id,data});}else views.push(data);},
   writeFileWhole:(name,text)=>{if(failWrite)throw Error('write refused');fs.writeFileSync(name+'.tmp',text);fs.renameSync(name+'.tmp',name);}},
  __thornswoodStaffPermissions:{allows:(_p,k,t)=>k==='world'&&allowed&&(t!=='admin'||admin)},__thornswoodStaff:{authorizeTool:()=>proof?'':'proof missing',tell(){},nameOf:()=> 'Staff',record:(...a)=>records.push(a),recentRecord:()=>({rows:[]})},__thornswoodCommandTools:{register(){}}};vm.createContext(box);vm.runInContext(block,box);return box.__thornswoodStaffWorld;}
let api=boot(),count=0;
function cmd(...args){api.command({proven:true},'/staffworld',['/staffworld','announcements',...args],staffProfile,staffProfile===101?11:12);return views.at(-1);}
function yes(label,b){assert.ok(b,label);count++;console.log('PASS '+label);}
function noBook(){try{fs.readFileSync(file);return false;}catch(error){if(error.code==='ENOENT')return true;throw error;}}
const schedule=(revision,when,text,banner='banner')=>cmd('schedule',String(revision),String(when),banner,text);
try{
  let d=cmd('view').scheduled;yes('real owner-only announcement view is registered and empty on first start',d.editable&&d.revision===0&&!properties.thornswoodAnnouncement.isVisibleByNeighbors);
  proof=false;schedule(0,at+1000,'Unproved');yes('unproved request cannot save or publish',noBook()&&!recipients.length);proof=true;
  failWrite=true;schedule(0,at+1000,'Write fails');yes('failed durable save produces no visible announcement',noBook()&&!recipients.length);failWrite=false;
  d=schedule(0,at+60000,'Festival soon').scheduled;yes('valid future announcement is saved and queued without publishing',d.revision===1&&d.rows[0].status==='queued'&&recipients.length===0&&records.at(-1)[0]==='announceschedule');
  const id=d.rows[0].id;d=schedule(0,at+60000,'Old revision').scheduled;yes('stale schedule cannot duplicate an entry',d.rows.length===1&&d.rows[0].id===id);
  api=boot();d=cmd('view').scheduled;yes('scheduled announcement survives gamemode restart',d.rows[0].id===id&&d.revision===1);
  staffProfile=102;admin=false;d=cmd('view').scheduled;yes('ordinary staff cannot cancel another staff member announcement',!d.rows[0].canCancel&&cmd('cancel','1',id).scheduled.rows[0].status==='queued');staffProfile=101;admin=true;
  at+=60000;failedActor=12;tick();d=cmd('view').scheduled;yes('due dispatch records exact current targets and acknowledged publication only',d.rows[0].status==='dispatching'&&d.rows[0].dispatched===1&&d.rows[0].targeted===2&&recipients.length===1&&recipients[0].id===11);
  failedActor=0;api=boot();tick();d=cmd('view').scheduled;yes('restart retries only unpublished recipients and completes receipt',d.rows[0].status==='sent'&&d.rows[0].dispatched===2&&recipients.length===2&&recipients[1].id===12&&recipients[1].data.id===id);
  tick();yes('completed receipt never schedules another publication',recipients.length===2);
  d=schedule(d.revision,at+60000,'Cancel me','notice').scheduled;d=cmd('cancel',String(d.revision),d.rows[0].id).scheduled;at+=60000;tick();yes('cancellation prevents a previously authorized queued event from dispatching',d.rows[0].status==='cancelled'&&recipients.length===2);
  d=schedule(d.revision,at+1000,'Offline shortly','notice').scheduled;online=[11,12];failedActor=12;at+=1000;tick();at+=31000;tick();d=cmd('view').scheduled;yes('receipt distinguishes incomplete publication after its retry window',d.rows[0].status==='partial'&&d.rows[0].dispatched===1&&d.rows[0].targeted===2);
  d=schedule(d.revision,at+1000,'Too old after restart').scheduled;at+=11*60000;tick();d=cmd('view').scheduled;yes('stale outage-era schedules expire without being broadcast late',d.rows[0].status==='expired');
  fs.writeFileSync(file,'bad');api=boot();d=cmd('view').scheduled;yes('malformed durable book cannot be overwritten',!d.editable&&fs.readFileSync(file,'utf8')==='bad');
}finally{fs.rmSync(dir,{recursive:true,force:true});}
console.log(count+' passed');
