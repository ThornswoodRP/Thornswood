'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),vm=require('node:vm'),assert=require('node:assert/strict');
const standInEngine = require('../../tests/stand-in-engine');
const gm=fs.readFileSync(path.join(__dirname,'../gamemode.js'),'utf8');const block=gm.split('// ==== thornswood staff world controls ====')[1].split('// ==== end thornswood staff world controls ====')[0];
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'scheduled-announcements-')),file=path.join(dir,'scheduled-announcements.json');
let at=1797680000000,allowed=true,admin=true,proof=true,failWrite=false,failedActor=0,online=[11,12],staffProfile=101,life='first';const wire=[],requests=[];const chat=[],restarts=[];const recipients=[],views=[],records=[],logs=[],properties={};let tick;
class TestDate extends Date{static now(){return at;}}
function boot(){const box={Date:TestDate,Map,Set,require,guard:(_n,f)=>f,setInterval:f=>{tick=f;return 1;},clearInterval(){},log:s=>logs.push(s),
  mp:standInEngine({getServerSettings:()=>({thornswoodServer:'dev',privDir:dir}),get:(id,key)=>id===0?online.slice():id===11?101:102,getActorRuntimeIdentity:id=>String(id)+life,makeProperty:(k,v)=>properties[k]=v,
   set:(id,key,data)=>{if(key==='thornswoodAnnouncement'){if(id===failedActor)throw Error('publication refused');recipients.push({id,data});}else views.push(data);},
   writeFileWhole:(name,text)=>{if(failWrite)throw Error('write refused');fs.writeFileSync(name+'.tmp',text);fs.renameSync(name+'.tmp',name);}}),
  __thornswoodToProfile:(pid,line)=>{chat.push([pid,line]);},__thornswoodStaffRestart:{view:()=>({ready:true,receipt:null}),queue:(...a)=>{restarts.push(a);return a[3]===600?{ok:true}:{ok:false,why:'Enter 1 to 30 minutes.'};}},
  __thornswoodStaffPermissions:{allows:(_p,k,t)=>k==='world'&&allowed&&(t!=='admin'||admin)},__thornswoodStaff:{announcementCall:(row,done)=>{wire.push(row);requests.push(done);},authorizeTool:()=>proof?'':'proof missing',tell(){},nameOf:()=> 'Staff',record:(...a)=>records.push(a),recentRecord:()=>({rows:[]})},__thornswoodCommandTools:{register(){}}};vm.createContext(box);vm.runInContext(block,box);return box.__thornswoodStaffWorld;}
let api=boot(),count=0;
function cmd(...args){api.command({proven:true},'/staffworld',['/staffworld','announcements',...args],staffProfile,staffProfile===101?11:12);return views.at(-1);}
function yes(label,b){assert.ok(b,label);count++;console.log('PASS '+label);}
const enc=o=>encodeURIComponent(JSON.stringify(o)),id=n=>String(n).padStart(32,'0');
function noBook(){try{fs.readFileSync(file);return false;}catch(error){if(error.code==='ENOENT')return true;throw error;}}
/* One announcement as the page sends it; Dev is this server. */
const post=(n,when,text,more)=>cmd('post',enc(Object.assign({id:id(n),games:['dev'],discord:[],banner:true,when,text},more)));
const mine=(d,n)=>d.rows.find(r=>r.id===id(n));
/* The site's answer to everything it was asked and has not answered. */
function site(answer){while(requests.length){const row=wire[wire.length-requests.length];requests.shift()(...answer(row));}}
const quiet=row=>[true,{target:row.target,targets:['dev'],gameTargets:[],rows:[]}];
try{
  let d=cmd('view');yes('the banner is its owner\'s alone, and the book is empty on first start',d.usable&&d.rows.length===0&&!properties.thornswoodAnnouncement.isVisibleByNeighbors);
  proof=false;post(1,0,'Unproved');yes('unproved request cannot save or publish',noBook()&&!recipients.length&&!chat.length);proof=true;
  failWrite=true;d=post(1,0,'Write fails');yes('failed durable save says nothing to anybody, and the page hears it',noBook()&&!recipients.length&&!chat.length&&d.post.parts[0].state==='refused');failWrite=false;
  for(const [why,ask] of [['no place',{games:[]}],['a place there is not',{games:['test']}],['no words',{text:'  '}],['a time gone by',{when:at-1000}],['a time past 30 days',{when:at+31*86400000}],['a bad id',{id:'x'}]]){d=post(1,0,'Refused',ask);yes('refused with a reason: '+why,noBook()&&!d.ok&&d.post.parts.length===0);}
  d=post(1,at+60000,'Festival soon');yes('one for later is kept and not said yet',d.post.parts[0].state==='ok'&&mine(d,1).state==='queued'&&!recipients.length&&records.at(-1)[0]==='announceschedule');
  const logged=records.length;d=post(1,at+60000,'Festival soon');yes('the same one sent again is still one',d.rows.length===1&&d.post.parts[0].state==='ok'&&records.length===logged);
  d=post(1,at+60000,'Other words');yes('its id cannot be used for another',d.rows.length===1&&d.post.parts[0].state==='refused');
  api=boot();d=cmd('view');yes('it survives a gamemode restart',mine(d,1).state==='queued');
  staffProfile=102;admin=false;d=cmd('view');yes('ordinary staff cannot cancel what another wrote',!mine(d,1).canCancel&&!cmd('cancel',enc([['game','dev',id(1)]])).ok&&mine(cmd('view'),1).state==='queued');staffProfile=101;admin=true;
  at+=60000;failedActor=12;tick();d=cmd('view');yes('when due it goes to everybody in the world, and only who got it is counted',mine(d,1).state==='dispatching'&&mine(d,1).dispatched===1&&mine(d,1).targeted===2&&recipients.length===1&&recipients[0].id===11);
  failedActor=0;api=boot();tick();d=cmd('view');yes('a restart says it only to who had not got it',mine(d,1).state==='sent'&&mine(d,1).dispatched===2&&recipients.length===2&&recipients[1].id===12&&recipients[1].data.id===id(1));
  yes('everybody hears it in chat too, once',chat.length===2&&chat[0][1]==='Announcement from staff: Festival soon'&&chat.map(c=>c[0]).join()==='101,102');
  tick();yes('what was said is not said again',recipients.length===2&&chat.length===2);
  post(2,0,'Now, in chat',{banner:false});yes('without the banner it is only in chat, at once',mine(cmd('view'),2).state==='sent'&&recipients.length===2&&chat.length===4);
  post(3,at+60000,'Cancel me');d=cmd('cancel',enc([['game','dev',id(3)]]));yes('its writer cancels it',d.ok&&mine(d,3).state==='cancelled');at+=60000;tick();yes('a cancelled one is never said',chat.length===4);
  post(4,at+10000,'Offline shortly');failedActor=12;at+=10000;tick();at+=31000;tick();d=cmd('view');yes('one somebody missed says so',mine(d,4).state==='partial'&&mine(d,4).dispatched===1&&mine(d,4).targeted===2);failedActor=0;
  post(5,at+10000,'Too old after restart');at+=11*60000;tick();d=cmd('view');yes('one from before an outage expires and is not said late',mine(d,5).state==='expired');

  // The site: Discord, and the other server's game.
  requests.length=0;wire.length=0;
  cmd('view');yes('Discord is asked of the site as this person',wire.length===1&&wire[0].act==='list'&&wire[0].medium==='discord'&&wire[0].target==='dev'&&wire[0].byProfileId===101);
  const sample={id:'d'+id(9),name:'Staff',text:'Approved test',when:at+60000,state:'queued',canCancel:true};
  const both=row=>[true,{target:row.target,targets:['dev','main'],gameTargets:['dev','main'],rows:row.medium==='discord'&&row.target==='dev'?[sample]:[]}];
  site(both);d=views.at(-1);yes('the page has every channel and the other server, and what is waiting there',d.outside.targets.join()==='main,dev'&&d.outside.gameTargets.join()==='main'&&d.outside.rows.length===1&&d.outside.rows[0].medium==='discord'&&d.outside.rows[0].canCancel);
  cmd('view');site(row=>row.target==='main'&&row.medium==='game'?[false,'gone']:both(row));yes('a server that does not answer is not offered',views.at(-1).outside.gameTargets.length===0&&views.at(-1).outside.targets.length===2);
  wire.length=0;post(10,0,'Everywhere',{games:['main','dev'],discord:['main','dev']});
  yes('one Send goes to each place picked, under one id',wire.length===3&&wire.filter(r=>r.medium==='discord').every(r=>r.id==='d'+id(10))&&wire.find(r=>r.medium==='game').id===id(10)&&wire.find(r=>r.medium==='game').target==='main'&&wire.every(r=>r.act==='queue'&&r.when===0&&r.text==='Everywhere'));
  let answers={'game main':r=>[true,{target:'main',id:r.id}],'discord main':()=>[false,'late'],'discord dev':()=>[false,'no',{error:'Too many requests'},429]};
  requests.splice(0,3).forEach((done,n)=>done(...answers[wire[n].medium+' '+wire[n].target](wire[n])));
  d=views.filter(v=>v.post).at(-1);const said=Object.fromEntries(d.post.parts.map(p=>[p.medium+' '+p.target,p]));
  yes('each place answers for itself: taken, refused with why, or no answer',said['game dev'].state==='ok'&&said['game main'].state==='ok'&&said['discord main'].state==='unknown'&&said['discord dev'].state==='refused'&&said['discord dev'].why==='Too many requests');
  requests.length=0;wire.length=0;cmd('cancel',enc([['discord','dev',sample.id],['game','main',id(10)]]));yes('one Cancel reaches each place it waits',wire.length===2&&wire.every(r=>r.act==='cancel')&&wire[0].id===sample.id);
  requests.shift()(true,{target:'dev',id:sample.id});requests.shift()(false,'no',{error:'This announcement cannot be cancelled.'},409);d=views.filter(v=>v.said).at(-1);yes('a cancel one place refused is not called done',!d.ok&&d.said.includes('cannot be cancelled'));
  site(quiet);
  cmd('view');const before=views.length;allowed=false;site(both);yes('revoked permission rejects a late site list',views.length===before);allowed=true;
  cmd('view');const prior=views.length;life='next';site(both);yes('another life of the same body is not sent it',views.length===prior);
  cmd('view');cmd('close');const closed=views.length;site(both);yes('a closed menu is sent nothing',views.length===closed);
  cmd('view');site(()=>[false,'down']);d=views.at(-1);yes('with the site down only this server is offered',d.usable&&d.outside.targets.length===0&&d.outside.gameTargets.length===0);

  // The restart stands on this page and is the box's to do.
  d=cmd('restart',enc([600,'New build']));yes('the countdown is asked of the box with its reason',d.ok&&restarts.at(-1)[3]===600&&restarts.at(-1)[4]==='New build'&&d.restart.ready);
  d=cmd('restart',enc([5,'x']));yes('one it refuses says why',!d.ok&&d.said==='Enter 1 to 30 minutes.');

  // What the other server asked this one to say.
  var remote={id:'a'.repeat(32),by:101,name:'Remote staff',text:'Authorized remote fixture',when:at,banner:true};
  const priorPublications=recipients.length;
  api.receiveRemote([remote]);yes('remote event saves before it is said here',recipients.length===priorPublications+2&&api.remoteReceipts([remote.id])[0].state==='sent');
  api=boot();api.receiveRemote([remote]);yes('restart and repeated remote poll cannot say a confirmed id again',recipients.length===priorPublications+2&&api.remoteReceipts([remote.id])[0].targeted===2);
  yes('it is on the page and cancelled only where it was written',cmd('view').rows.some(r=>r.id==='r'+remote.id&&!r.canCancel));
  requests.length=0;
  var remoteOld={...remote,id:'b'.repeat(32),when:at-11*60000};api.receiveRemote([remoteOld]);yes('stale remote request records expiration without displaying',recipients.length===priorPublications+2&&api.remoteReceipts([remoteOld.id])[0].state==='expired');
  fs.writeFileSync(file,'bad');api=boot();d=cmd('view');yes('a malformed book is never written over',!d.usable&&post(20,0,'Over it').post.parts[0].state==='refused'&&fs.readFileSync(file,'utf8')==='bad');
}finally{fs.rmSync(dir,{recursive:true,force:true});}
console.log(count+' passed, 0 failed');
