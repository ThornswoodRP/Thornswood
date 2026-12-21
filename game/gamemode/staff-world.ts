// ==== thornswood staff world controls ====
(function(){
  'use strict';
  var moduleRef={},g=globalThis,VIEW='thornswoodStaffWorld',stamp=Date.now(),viewers=Object.create(null),announced=Object.create(null);
  // Game calendar settings are separate from the realm's real-time systems.
  // Load once per gamemode evaluation and write before native publication.
  var clockState={version:1,revision:0,realMs:0,gameMs:0,rate:1},clockUsable=false,clockPath=null;
  function validClock(doc){return doc&&doc.version===1&&Number.isSafeInteger(doc.revision)&&doc.revision>=0&&
    Number.isSafeInteger(doc.realMs)&&doc.realMs>=0&&doc.realMs<=100000000000000&&Number.isSafeInteger(doc.gameMs)&&doc.gameMs>=0&&doc.gameMs<=100000000000000&&Number.isInteger(doc.rate)&&doc.rate>=1&&doc.rate<=60&&
    (doc.realMs!==0||(doc.gameMs===0&&doc.rate===1));}
  function clockApi(){return ('getRealmClock' in mp)&&('setRealmClock' in mp)&&typeof mp.getRealmClock==='function'&&typeof mp.setRealmClock==='function';}
  function writeClock(doc){try{var fs=require('fs'),path=require('path');fs.mkdirSync(path.dirname(clockPath),{recursive:true});mp.writeFileWhole(clockPath,JSON.stringify(doc));return true;}
    catch(error){log('Realm game clock settings could not be saved: '+error);return false;}}
  function publishClock(doc){mp.setRealmClock(doc.realMs,doc.gameMs,doc.rate);}
  function loadClock(){
    if(!clockApi()||typeof mp.writeFileWhole!=='function'||typeof require!=='function')return;
    try{
      clockPath=require('path').join((mp.getServerSettings()||{}).privDir||'private','realm-game-clock.json');
      var fs=require('fs');try{var doc=JSON.parse(fs.readFileSync(clockPath,'utf8'));if(!validClock(doc))throw Error('Invalid realm game clock');clockState=doc;}
      catch(error){if(error.code!=='ENOENT')throw error;}
      publishClock(clockState);clockUsable=true;
    }catch(error){log('Realm game clock settings unavailable: '+error);}
  }
  function clockView(){if(!clockApi())return null;try{var clock=mp.getRealmClock();if(!clock||!Number.isSafeInteger(clock.realMs)||!Number.isSafeInteger(clock.gameMs)||!Number.isInteger(clock.rate))return null;
      return {gameMs:clock.gameMs,realMs:clock.realMs,rate:clock.rate,revision:clockState.revision,editable:clockUsable};}catch(error){return null;}}
  function setClock(revision,action,arg){
    if(!clockUsable||revision!==clockState.revision||revision>=Number.MAX_SAFE_INTEGER)return false;
    var current=clockView();if(!current)return false;
    var next={version:1,revision:revision+1,realMs:current.realMs,gameMs:current.gameMs,rate:current.rate};
    if(action==='rate')next.rate=Number(arg);
    else if(action==='hour'){
      if(!/^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(arg))return false;
      var time=arg.split(':');next.gameMs=Math.floor(current.gameMs/86400000)*86400000+(Number(time[0])*60+Number(time[1]))*60000;
    }else if(action==='reset'){next.realMs=0;next.gameMs=0;next.rate=1;}else return false;
    if(!validClock(next)||!writeClock(next))return false;
    try{publishClock(next);clockState=next;return true;}
    catch(error){
      // Keep the prior durable and native setting when a publication fails.
      if(!writeClock(clockState))clockUsable=false;
      try{publishClock(clockState);}catch(other){clockUsable=false;log('Realm game clock rollback failed: '+other);}
      log('Realm game clock publication failed: '+error);return false;
    }
  }
  loadClock();
  var announceBook={version:1,revision:0,rows:[]},announcePath=null,announceUsable=false;
  function validAnnouncement(row){return row&&typeof row.id==='string'&&(row.remote?/^r[a-f0-9]{32}$/.test(row.id):/^[a-f0-9]{32}$/.test(row.id))&&Number.isSafeInteger(row.by)&&row.by>0&&typeof row.name==='string'&&row.name.length<=80&&typeof row.text==='string'&&row.text.length>0&&row.text.length<=300&&!/[\u0000-\u001f\u007f]/.test(row.text)&&Number.isSafeInteger(row.when)&&Number.isSafeInteger(row.sentAt)&&['queued','dispatching','sent','partial','cancelled','expired'].includes(row.status)&&typeof row.banner==='boolean'&&Array.isArray(row.targets)&&row.targets.length<=500&&row.targets.every(n=>Number.isSafeInteger(n)&&n>0)&&Array.isArray(row.done)&&row.done.every(n=>row.targets.includes(n));}
  function validAnnouncementBook(doc){return doc&&doc.version===1&&Number.isSafeInteger(doc.revision)&&doc.revision>=0&&Array.isArray(doc.rows)&&doc.rows.length<=500&&doc.rows.every(validAnnouncement)&&new Set(doc.rows.map(r=>r.id)).size===doc.rows.length;}
  function loadAnnouncements(){
    if(typeof require!=='function'||typeof mp.writeFileWhole!=='function')return;
    try{announcePath=require('path').join((mp.getServerSettings()||{}).privDir||'private','scheduled-announcements.json');
      try{var doc=JSON.parse(require('fs').readFileSync(announcePath,'utf8'));if(!validAnnouncementBook(doc))throw Error('Invalid scheduled announcements');announceBook=doc;}
      catch(error){if(error.code!=='ENOENT')throw error;}
      announceUsable=true;
    }catch(error){log('Scheduled announcements unavailable: '+error);}
  }
  function updateAnnouncement(id,mutate){
    if(!announceUsable||announceBook.revision>=Number.MAX_SAFE_INTEGER)return false;
    var rows=JSON.parse(JSON.stringify(announceBook.rows));if(mutate(rows)!==true)return false;
    var next={version:1,revision:announceBook.revision+1,rows:rows};if(!validAnnouncementBook(next))return false;
    try{var fs=require('fs');fs.mkdirSync(require('path').dirname(announcePath),{recursive:true});mp.writeFileWhole(announcePath,JSON.stringify(next));announceBook=next;return true;}
    catch(error){log('Scheduled announcement save failed: '+error);return false;}
  }
  function announceView(pid){return {editable:announceUsable,revision:announceBook.revision,rows:announceBook.rows.filter(r=>!r.remote).map(r=>({id:r.id,name:r.name,text:r.text,when:r.when,status:r.status,banner:r.banner,dispatched:r.done.length,targeted:r.targets.length,canCancel:r.status==='queued'&&(r.by===pid||permit(pid,'admin'))})).reverse()};}
  function scheduleAnnouncement(pid,actor,revision,when,banner,text){
    if(revision!==announceBook.revision||!Number.isSafeInteger(when)||when<Date.now()-5000||when>Date.now()+30*86400000||typeof text!=='string'||!text||text.length>300||/[\u0000-\u001f\u007f]/.test(text))return false;
    var id=require('crypto').randomBytes(16).toString('hex'),row={id,by:pid,name:String(name(actor)).slice(0,80),text,when,status:'queued',banner,sentAt:0,targets:[],done:[]};
    return updateAnnouncement(id,function(rows){
      // Retain recent terminal status while bounding the private book.
      for(var i=rows.length-1;i>=0;i--)if(!['queued','dispatching'].includes(rows[i].status)&&rows[i].when<Date.now()-(rows[i].remote?31:7)*86400000)rows.splice(i,1);
      if(rows.length>=500||rows.some(r=>r.by===pid&&r.text===text&&r.when===when&&['queued','dispatching','sent'].includes(r.status)))return false;
      rows.push(row);return true;
    });
  }
  function cancelAnnouncement(pid,revision,id){
    if(revision!==announceBook.revision)return false;
    return updateAnnouncement(id,function(rows){var r=rows.find(x=>x.id===id&&x.status==='queued'&&!x.remote);if(!r||r.by!==pid&&!permit(pid,'admin'))return false;r.status='cancelled';return true;});
  }
  function receiveRemote(rows){
    if(!announceUsable||!Array.isArray(rows))return;
    rows.slice(0,20).forEach(function(r){
      if(!r||typeof r.id!=='string'||!/^[a-f0-9]{32}$/.test(r.id)||announceBook.rows.some(a=>a.id==='r'+r.id))return;
      var row={id:'r'+r.id,by:r.by,name:r.name,text:r.text,when:r.when,status:'queued',banner:r.banner,sentAt:0,targets:[],done:[],remote:true};
      if(!validAnnouncement(row)||row.when>Date.now()+30000)return;
      updateAnnouncement(row.id,function(existing){
        for(var i=existing.length-1;i>=0;i--)if(!['queued','dispatching'].includes(existing[i].status)&&existing[i].when<Date.now()-(existing[i].remote?31:7)*86400000)existing.splice(i,1);
        if(existing.length>=500)return false;
        existing.push(row);return true;
      });
    });
    dispatchAnnouncements();
  }
  function remoteReceipts(ids){
    return announceBook.rows.filter(r=>r.remote&&r.status!=='queued'&&ids.includes(r.id.slice(1))).map(r=>({id:r.id.slice(1),state:r.status,targeted:r.targets.length,dispatched:r.done.length})).slice(0,100);
  }
  function announceRecipients(){var ids=new Map();(mp.get(0,'onlinePlayers')||[]).forEach(function(actor){var pid=Number(mp.get(actor,'profileId'));if(Number.isSafeInteger(pid)&&pid>0)ids.set(pid,actor);});return ids;}
  function dispatchAnnouncements(){
    if(!announceUsable)return;
    var staff=g.__thornswoodStaff;if(!staff)return;
    var row=announceBook.rows.find(r=>['queued','dispatching'].includes(r.status)&&r.when<=Date.now());if(!row)return;
    var id=row.id,now=Date.now();
    if(row.status==='queued'){
      if(now-row.when>10*60000){updateAnnouncement(id,rows=>{rows.find(r=>r.id===id).status='expired';return true;});return;}
      var recipients=Array.from(announceRecipients().keys());
      if(!updateAnnouncement(id,rows=>{var r=rows.find(x=>x.id===id);r.status='dispatching';r.targets=recipients;r.sentAt=now;return true;}))return;
      row=announceBook.rows.find(r=>r.id===id);
      staff.record('announce',row.by,row.name,0,'',row.text,0,{from:'game',realm:realm(),scheduled:id,remote:row.remote===true});
    }
    var online=announceRecipients();
    row.targets.filter(pid=>!row.done.includes(pid)).forEach(function(pid){
      var actor=online.get(pid);if(!actor||now-row.sentAt>30000)return;
      // A stable per-session event id is deduplicated by the owner script and
      // browser. We acknowledge publication, not a read or delivery receipt.
      try{mp.set(actor,'thornswoodAnnouncement',{id:id,text:row.text,banner:row.banner,until:row.sentAt+30000});}
      catch(error){log('Scheduled announcement publish failed: '+error);return;}
      updateAnnouncement(id,rows=>{var r=rows.find(x=>x.id===id);if(!r.done.includes(pid))r.done.push(pid);return true;});
    });
    row=announceBook.rows.find(r=>r.id===id);
    if(row.done.length===row.targets.length||now-row.sentAt>30000)updateAnnouncement(id,rows=>{var r=rows.find(x=>x.id===id);r.status=r.done.length===r.targets.length?'sent':'partial';return true;});
  }
  loadAnnouncements();
  function permit(pid,tier,tab){
    var policy=g.__thornswoodStaffPermissions,roles=g.__thornswoodCommandRoles;
    return policy?policy.allows(pid,tab==='npcs'?'rules':'world',tier):!!(roles&&roles[tier]&&roles[tier](pid));
  }
  function realm(){return String((mp.getServerSettings()||{}).thornswoodServer||'main').toLowerCase();}
  function name(actor){return g.__thornswoodStaff.nameOf(actor);}
  function announceHistory(){
    var staff=g.__thornswoodStaff,record=staff&&staff.recentRecord&&staff.recentRecord(7);
    return record&&record.rows?record.rows.filter(function(r){return r.did==='announce';}).slice(0,50).map(function(r){return {at:r.at,by:r.by,text:r.why};}):[];
  }
  function merchantRows(){
    var merchants=g.__thornswoodNpcMerchants;
    if(!merchants||!merchants.ledgerStates||typeof NPC_POPULATION_DATA==='undefined')return null;
    var authored=new Map(NPC_POPULATION_DATA.keep.filter(r=>r[6]==='trader').map(r=>[r[0],r]));
    var stateByRef=new Map(merchants.ledgerStates().map(x=>[x.reference,x.state]));
    return Array.from(authored,([ref,r])=>{var state=stateByRef.get(ref),hold='';try{if(typeof holdAt==='function')hold=holdAt({desc:r[2],pos:r[3]})||'';}catch(error){hold='';}return {reference:ref,name:r[13]||r[12]||ref,cell:r[2],hold:hold,purse:state&&Number.isInteger(state.purse)?state.purse:null,stock:state&&Array.isArray(state.stock)?state.stock.length:null};});
  }
  function spawnRows(query){
    var npc=g.__thornswoodNpcPopulation,runtime=g.__thornswoodNpcRuntime;
    if(!npc||!runtime||typeof NPC_POPULATION_DATA==='undefined')return null;
    var groups=new Map(),live=new Map((npc.staffSpawnCounts?npc.staffSpawnCounts():[]).map(row=>[row.key,row.alive]));
    NPC_POPULATION_DATA.keep.forEach(function(r){
      var key=r[10]||r[0],row=groups.get(key)||{key:key,cell:r[2],habitat:r[7],kind:r[6],cap:Number.isInteger(r[9])?r[9]:null,placed:0,loadedAlive:live.has(key)?live.get(key):null,protected:0,species:[],returnMinutes:r[5]};
      row.placed++;
      if(r[12]&&!row.species.includes(r[12]))row.species.push(r[12]);
      if(!row.hold&&typeof holdAt==='function'){try{row.hold=holdAt({desc:r[2],pos:r[3]})||'';}catch(error){row.hold='';}}
      if(r[6]==='trader'||r[6]==='transport')row.protected++;
      // Only count loaded actors already known by the runtime. Merely reading
      // this panel must not make a placement wake up or load a scene.
      groups.set(key,row);
    });
    var settings=npc.staffHabitatView?npc.staffHabitatView():null;
    var byKey=new Map((settings&&settings.rows||[]).map(row=>[row.key,row]));
    groups.forEach(row=>{row.setting=byKey.get(row.key)||null;});
    var dungeons=g.__thornswoodDungeons;
    if(dungeons&&dungeons.staffPopulationRows)dungeons.staffPopulationRows().forEach(d=>groups.set('dungeon:'+d.id,{key:'dungeon:'+d.id,cell:'',habitat:'dungeon',kind:d.kind,cap:d.cap,placed:d.required,loadedAlive:d.alive,protected:0,species:[],returnMinutes:Math.round(d.backMax/60),dungeon:d}));
    query=query||['all','',0];
    var group=query[0],q=query[1].toLowerCase(),matches=Array.from(groups.values()).filter(r=>{
      var dungeon=['dungeon','cave','sewer'].includes(r.habitat);
      return (group==='all'||(group==='dungeons'?dungeon:group==='towns'?r.habitat==='city':!dungeon&&r.habitat!=='city'))&&(!q||String(r.key+' '+(r.dungeon?r.dungeon.name:'')+' '+r.cell+' '+(r.hold||'')+' '+r.habitat+' '+r.kind+' '+r.species.join(' ')).toLowerCase().includes(q));
    });
    var size=30,offset=Math.min(query[2],Math.max(0,Math.floor((matches.length-1)/size)*size));
    return {revision:settings&&settings.revision,editable:!!(settings&&settings.editable),rows:matches.slice(offset,offset+size),group:group,query:query[1],offset:offset,total:matches.length,size:size,runtime:runtime.getStatus(),commanded:npc.spawned?npc.spawned().length:0};
  }
  function describe(pid,tab,said,select,offset){
    var season=g.__thornswoodSeason,now=Date.now(),r={at:++stamp,profile:pid,tab:tab,server:realm(),said:said||'',allowed:permit(pid,'staff',tab),admin:permit(pid,'admin',tab)};
    if(!r.allowed)return r;
    if(tab==='announcements'){r.history=announceHistory();r.scheduled=announceView(pid);}
    if(tab==='time')r.time={real:now,season:season&&season.seasonAt?season.seasonAt(now):'',next:season&&season.turnsAt?season.turnsAt(now):0,epoch:season&&season.epoch?season.epoch():0,shift:season&&season.outdoorShift?season.outdoorShift(now):null,weather:season&&season.skyView?season.skyView():[],weatherRules:season&&season.staffWeatherView?season.staffWeatherView():null,clock:clockView()};
    if(tab==='economy'){
      var economy=g.__thornswoodEconomy;
      var raw=economy&&economy.snapshot?economy.snapshot():null;
      if(raw){var recent=Object.keys(raw.days||{}).sort().slice(-7),totals={};recent.forEach(day=>{var holds=raw.days[day];Object.keys(holds).forEach(hold=>{var group=totals[hold]||(totals[hold]={});Object.keys(holds[hold]).forEach(kind=>{var items=group[kind]||(group[kind]={});Object.keys(holds[hold][kind]).forEach(id=>{items[id]=(items[id]||0)+holds[hold][kind][id];});});});});r.economy=Object.keys(totals).map(hold=>({hold,activity:Object.keys(totals[hold]).map(kind=>({kind,items:Object.keys(totals[hold][kind]).sort((a,b)=>totals[hold][kind][b]-totals[hold][kind][a]).slice(0,40).map(id=>({name:raw.names[id]||id,count:totals[hold][kind][id]}))}))}));}
      r.merchants=merchantRows();
      var ledger=g.__thornswoodNpcMerchants;
      if(select&&ledger&&ledger.staffLedgerView){
        var details=ledger.staffLedgerView(select);if(details){var from=Math.max(0,Math.min(Number.isSafeInteger(offset)?offset:0,Math.max(0,details.stock.length-1)));
          r.merchant={reference:details.reference,purse:details.purse,revision:details.revision,pending:details.pending,canContribute:!!(r.admin&&g.__thornswoodMerchantTrade&&g.__thornswoodMerchantTrade.contribute&&details.revision!==null&&!details.pending),total:details.stock.length,offset:from,stock:details.stock.slice(from,from+100)};}
      }

    }
    if(tab==='spawns'){r.spawns=spawnRows(select);var policy=g.__thornswoodStaffPermissions;r.canGo=policy?policy.allows(pid,'movement','staff'):true;}
    if(tab==='patrols'){var patrol=g.__thornswoodPatrolSettings;r.patrols=patrol&&patrol.view?patrol.view(pid):null;}
    if(tab==='npcs'){var npc=g.__thornswoodNpcPopulation;r.npcs=npc&&npc.staffNpcView?npc.staffNpcView():null;}
    // World events (#9721): each event, on or off, what stands and what it locks.
    if(tab==='events'){var events=g.__thornswoodWorldEvents;r.events=events&&events.view?events.view():{error:'World events are unavailable.',rows:[]};}
    return r;
  }
  function show(actor,pid,tab,said,select,offset,discord,relay){
    try{var view=describe(pid,tab,said,select,offset);if(view.allowed&&tab==='announcements'){if(discord)view.discord=discord;if(relay)view.relay=relay;}mp.set(actor,VIEW,view);}catch(error){log('Staff world view failed: '+error);}
  }
  function discordCurrent(request,cmd,pid,actor){
    var staff=g.__thornswoodStaff;
    try{return g.__thornswoodStaffWorld===moduleRef&&viewers[actor]===request&&request.pid===pid&&request.tab==='announcements'&&
      Number(mp.get(actor,'profileId'))===pid&&(!request.life||mp.getActorRuntimeIdentity(actor)===request.life)&&
      staff&&!staff.authorizeTool(cmd,pid,actor,'staff')&&permit(pid,'staff','announcements');}catch(error){return false;}
  }
  function discordList(request,cmd,pid,actor,said){
    var staff=g.__thornswoodStaff;
    if(!staff.announcementCall){show(actor,pid,'announcements',said,null,null,{available:false});return;}
    var target=request.discordTarget||realm();
    staff.announcementCall({byProfileId:pid,act:'list',target:target},function(ok,result){
      if(!discordCurrent(request,cmd,pid,actor))return;
      if(!ok||!result||!Array.isArray(result.rows)||(result.target||realm())!==target){
        if(target!==realm()){request.discordTarget=realm();discordList(request,cmd,pid,actor,'The selected Discord destination is unavailable.');return;}
        show(actor,pid,'announcements',said,null,null,{available:false,error:'Discord scheduling service unavailable.'});return;
      }
      var rows=result.rows.slice(0,100).filter(r=>r&&typeof r.id==='string'&&/^[A-Za-z0-9_-]{8,100}$/.test(r.id)&&typeof r.text==='string'&&Number.isSafeInteger(r.when)&&['queued','pending','sent','cancelled','failed','expired'].includes(r.state)).map(r=>({id:r.id,text:r.text.slice(0,300),name:String(r.name||'').slice(0,100),when:r.when,state:r.state,why:String(r.why||'').slice(0,160),canCancel:r.canCancel===true}));
      var discord={available:true,rows:rows,target:target,targets:(result.targets||[realm()]).filter(t=>['main','dev'].includes(t))};
      var gameTargets=(result.gameTargets||[]).filter(t=>['main','dev'].includes(t));
      if(!gameTargets.length){show(actor,pid,'announcements',said,null,null,discord);return;}
      var relayTarget=request.relayTarget||gameTargets[0];
      if(!gameTargets.includes(relayTarget)){relayTarget=gameTargets[0];request.relayTarget=relayTarget;}
      staff.announcementCall({byProfileId:pid,act:'list',medium:'game',target:relayTarget},function(ok,response){
        if(!discordCurrent(request,cmd,pid,actor))return;
        if(!ok||!response||response.target!==relayTarget||!Array.isArray(response.rows)){show(actor,pid,'announcements',said,null,null,discord,{available:false});return;}
        var relayRows=response.rows.slice(0,100).filter(r=>r&&typeof r.id==='string'&&/^[a-f0-9]{32}$/.test(r.id)&&typeof r.text==='string'&&Number.isSafeInteger(r.when)&&['queued','dispatching','sent','partial','expired','cancelled'].includes(r.state)).map(r=>({id:r.id,name:String(r.name||'').slice(0,80),text:r.text.slice(0,300),when:r.when,state:r.state,targeted:Number(r.targeted)||0,dispatched:Number(r.dispatched)||0,canCancel:r.canCancel===true}));
        show(actor,pid,'announcements',said,null,null,discord,{available:true,target:relayTarget,targets:gameTargets,rows:relayRows});
      });
    });
  }
  function relayAction(request,cmd,pid,actor,action,parts){
    var staff=g.__thornswoodStaff,target=parts[3],id=parts[4],row={byProfileId:pid,target:target,id:id,medium:'game',act:action==='relay-send'?'queue':'cancel'};
    if(!['main','dev'].includes(target)||!/^[a-f0-9]{32}$/.test(id)||!staff.announcementCall)return;
    request.relayTarget=target;
    if(row.act==='queue'){
      row.when=Number(parts[5]);row.banner=parts[6]==='banner';row.text=parts.slice(7).join(' ').trim();
      if(!['banner','notice'].includes(parts[6])||!Number.isSafeInteger(row.when)||row.when<0||row.when!==0&&row.when>Date.now()+30*86400000||!row.text||row.text.length>300||/[\u0000-\u001f\u007f]/.test(row.text))return;
    }
    staff.announcementCall(row,function(ok,result,error,status){
      if(!discordCurrent(request,cmd,pid,actor))return;
      var accepted=ok&&result&&result.target===target&&result.id===id;
      var definitive=!ok&&[400,401,403,404,409,429].includes(status)&&error&&typeof error.error==='string';
      var said=accepted?'Game announcement receipt confirmed.':definitive?'Game announcement refused. '+error.error.slice(0,160):'Game announcement was not confirmed. Refresh or retry the same request.';
      discordList(request,cmd,pid,actor,said);
    });
  }
  function discordAction(request,cmd,pid,actor,action,parts){
    var staff=g.__thornswoodStaff,target=request.discordTarget||realm(),explicit=['main','dev'].includes(parts[3]),start=explicit?4:3,id=String(parts[start]||''),row={byProfileId:pid,id:id,target:target,act:action==='discord-send'?'queue':'cancel'};
    if(explicit?parts[3]!==target:target!==realm()){discordList(request,cmd,pid,actor,'Discord request refused. The selected destination changed.');return;}
    if(!/^[A-Za-z0-9_-]{8,100}$/.test(id)||!staff.announcementCall){discordList(request,cmd,pid,actor,'Discord request is unavailable.');return;}
    if(row.act==='queue'){
      row.when=Number(parts[start+1]);row.text=parts.slice(start+2).join(' ').trim();
      if(!Number.isSafeInteger(row.when)||row.when<0||row.when!==0&&row.when>Date.now()+30*86400000||!row.text||row.text.length>300||/[\u0000-\u001f\u007f]/.test(row.text)){discordList(request,cmd,pid,actor,'Check the announcement text and date.');return;}
    }
    staff.announcementCall(row,function(ok,result,error,status){
      if(!discordCurrent(request,cmd,pid,actor))return;
      var accepted=ok&&result&&(result.target||realm())===target&&result.id===id&&['queued','pending','sent'].includes(result.state),cancelled=ok&&result&&(result.target||realm())===target&&result.id===id&&result.state==='cancelled';
      var definitive=!ok&&[400,401,403,404,409,429].includes(status)&&error&&typeof error.error==='string';
      var said=row.act==='queue'&&accepted?'Discord announcement accepted.':row.act==='cancel'&&cancelled?'Discord announcement cancelled.':definitive?'Discord request refused. '+error.error.slice(0,160):'Discord request was not confirmed. Refresh or retry the same request.';
      discordList(request,cmd,pid,actor,said);
    });
  }
  function command(cmd,word,parts,pid,actor){
    var staff=g.__thornswoodStaff,tab=String(parts[1]||'');
    if(['announcements','time','economy','spawns','npcs','patrols','events'].indexOf(tab)<0)return;
    if(!staff||staff.authorizeTool(cmd,pid,actor,'staff')||!permit(pid,'staff',tab)){
      if(staff&&staff.tell)staff.tell(pid,'Staff world access is unavailable.');return;
    }
    var action=String(parts[2]||'view'),said='';
    if(action==='close'){delete viewers[actor];return;}
    var old=viewers[actor],life=typeof mp.getActorRuntimeIdentity==='function'?mp.getActorRuntimeIdentity(actor):'';
    viewers[actor]={pid:pid,tab:tab,life:life,query:old&&old.pid===pid&&old.tab===tab&&old.life===life?old.query:null,discordTarget:old&&old.pid===pid&&old.tab===tab&&old.life===life?old.discordTarget:null,relayTarget:old&&old.pid===pid&&old.tab===tab&&old.life===life?old.relayTarget:null};
    try{
      if(action==='view'){show(actor,pid,tab,'',viewers[actor].query);if(tab==='announcements')discordList(viewers[actor],cmd,pid,actor,'');return;}
      if(tab==='announcements'&&action==='relay-view'){
        if(!['main','dev'].includes(parts[3]))return;
        viewers[actor].relayTarget=parts[3];discordList(viewers[actor],cmd,pid,actor,'');return;
      }
      if(tab==='announcements'&&(action==='relay-send'||action==='relay-cancel')){relayAction(viewers[actor],cmd,pid,actor,action,parts);return;}
      if(tab==='announcements'&&action==='discord-view'){
        if(!['main','dev'].includes(parts[3]))return;
        viewers[actor].discordTarget=parts[3];discordList(viewers[actor],cmd,pid,actor,'');return;
      }
      if(tab==='announcements'&&(action==='discord-send'||action==='discord-cancel')){discordAction(viewers[actor],cmd,pid,actor,action,parts);return;}
      if(tab==='spawns'&&action==='query'){
        var query=JSON.parse(parts.slice(3).join(' '));
        if(!Array.isArray(query)||query.length!==3||!['all','dungeons','wildlife','towns'].includes(query[0])||typeof query[1]!=='string'||query[1].length>120||!Number.isSafeInteger(query[2])||query[2]<0||query[2]%30!==0)return;
        viewers[actor].query=query;show(actor,pid,tab,'',query);return;
      }
      if(tab==='economy'&&action==='contribute'){
        var arg=JSON.parse(parts.slice(3).join(' '));
        if(!Array.isArray(arg)||arg.length!==5||typeof arg[0]!=='string'||arg[0].length>160||!Number.isSafeInteger(arg[1])||arg[1]<0||!['fund','restock'].includes(arg[2])||!Number.isInteger(arg[3])||arg[3]<1||arg[3]>100000||typeof arg[4]!=='string'||arg[4].length>120)return;
        var trading=g.__thornswoodMerchantTrade,request=viewers[actor];
        var guardContribution=function(){return viewers[actor]===request&&request.pid===pid&&(!request.life||mp.getActorRuntimeIdentity(actor)===request.life)&&!staff.authorizeTool(cmd,pid,actor,'staff')&&permit(pid,'admin','economy');};
        if(!guardContribution()||!trading||!trading.contribute){show(actor,pid,tab,'Only authorized admins may contribute from their pack.',arg[0],0);return;}
        var merchantId=mp.getIdFromDesc(arg[0]);
        var result=trading.contribute(actor,pid,merchantId,arg[0],arg[1],arg[2],arg[3],arg[4],guardContribution);
        if(result.accepted){
          staff.record('merchantcontribution',pid,name(actor),0,'',arg[2]+' '+result.count+' '+result.label+' to '+arg[0],0,{from:'game',realm:realm(),receipt:result.id,confirmed:result.done===true});
          said=result.done?'Contribution completed.':'Contribution accepted; waiting for its saved receipt.';
        }else said=String(result.reason||'Contribution was refused.');
        show(actor,pid,tab,said,arg[0],0);return;
      }
      if(tab==='economy'&&action==='merchant'){var selected=JSON.parse(parts.slice(3).join(' '));if(!Array.isArray(selected)||selected.length!==2||typeof selected[0]!=='string'||selected[0].length>160)return;show(actor,pid,tab,'',selected[0],selected[1]);return;}
      if(tab==='announcements'&&action==='send'){
        var text=parts.slice(3).join(' ').trim();
        if(!text||text.length>300||/[\u0000-\u001f\u007f]/.test(text)){said='Enter an announcement up to 300 characters.';}
        else if(announced[pid]&&announced[pid].text===text&&Date.now()-announced[pid].at<5000){said='That announcement was already sent.';}
        else{
          var online=mp.get(0,'onlinePlayers'),recipients=new Set();online.forEach(function(id){var n=Number(mp.get(id,'profileId'));if(n>0)recipients.add(n);});
          staff.record('announce',pid,name(actor),0,'',text,0,{from:'game',realm:realm()});
          recipients.forEach(function(n){staff.tell(n,'Announcement from staff: '+text);});announced[pid]={text:text,at:Date.now()};said='Sent to '+recipients.size+' current characters.';
        }
      }else if(tab==='announcements'&&action==='schedule'){
        var when=parts[4]==='now'?Date.now():Number(parts[4]),banner=parts[5]==='banner',message=parts.slice(6).join(' ').trim();
        if(!scheduleAnnouncement(pid,actor,Number(parts[3]),when,banner,message))said='The announcement could not be scheduled. Refresh and check the date.';
        else{staff.record('announceschedule',pid,name(actor),0,'',message,0,{from:'game',realm:realm(),when:when});said='Announcement scheduled.';dispatchAnnouncements();}
      }else if(tab==='announcements'&&action==='cancel'){
        if(!cancelAnnouncement(pid,Number(parts[3]),String(parts[4]||'')))said='The scheduled announcement could not be cancelled. Refresh first.';
        else{staff.record('announcecancel',pid,name(actor),0,'',String(parts[4]),0,{from:'game',realm:realm()});said='Scheduled announcement cancelled.';}
      }else if(tab==='time'&&action==='season'){
        if(!permit(pid,'admin',tab))said='Only an authorized admin may set the season.';
        else{
          var season=g.__thornswoodSeason,old=Number(parts[3]),target=String(parts[4]||''),index=['spring','summer','autumn','winter'].indexOf(target);
          if(!season||!season.epoch||!season.setEpoch||old!==season.epoch()||index<0)said='Season settings changed or were unavailable. Refresh first.';
          else if(season.setEpoch(Date.now()-index*season.WEEK)!==true)said='The season setting could not be saved.';
          else{staff.record('season',pid,name(actor),0,'',target,0,{from:'game',realm:realm()});said='Season saved as '+target+'.';}
        }
      }else if(tab==='time'&&action==='clock'){
        if(!permit(pid,'admin',tab))said='Only an authorized admin may set game time.';
        else{
          var change=String(parts[4]||''),value=String(parts[5]||'');
          if(!setClock(Number(parts[3]),change,value))said='The game clock could not be saved. Refresh first.';
          else{staff.record('gameclock',pid,name(actor),0,'',change+' '+value,0,{from:'game',realm:realm()});said='Game clock saved.';}
        }
      }else if(tab==='time'&&action==='weather'){
        if(!permit(pid,'admin',tab))said='Only an authorized admin may set the weather.';
        else{
          var sky=g.__thornswoodSeason,revision=Number(parts[3]),climate=String(parts[4]||''),kind=String(parts[5]||''),minutes=Number(parts[6]);
          if(!sky||!sky.staffWeather||!sky.staffWeather(revision,climate,kind,minutes))said='The weather setting could not be saved. Refresh first.';
          else{staff.record('weather',pid,name(actor),0,'',climate+' '+kind+(kind==='normal'?'':' '+minutes+' minutes'),0,{from:'game',realm:realm()});said='Weather setting saved.';}
        }
      }else if(tab==='spawns'&&action==='dungeon'){
        var request=JSON.parse(parts.slice(3).join(' ')),dungeon=g.__thornswoodDungeons;
        if(!permit(pid,'admin',tab)||!Array.isArray(request)||request.length!==6||typeof request[0]!=='string'||!dungeon||!dungeon.staffPopulationChange)said='Dungeon population operation unavailable.';
        else{try{said=dungeon.staffPopulationChange(pid,request[0],request[1],request[2],request[3],request[4],request[5]);staff.record('dungeonpopulation',pid,name(actor),0,'',request[4]+' '+request[0],0,{from:'game',realm:realm()});}catch(error){said=String(error.message||error).slice(0,200);}}
      }else if(tab==='spawns'&&(action==='save'||action==='reset')){
        if(!permit(pid,'admin',tab))said='Only an authorized admin may edit habitat settings.';
        else{
          var habitat=g.__thornswoodNpcPopulation,change=JSON.parse(parts.slice(4).join(' '));
          var key=change&&change[0],value=action==='reset'?null:change&&change[1];
          if(!Array.isArray(change)||change.length!==(action==='reset'?1:2)||typeof key!=='string'||!habitat||!habitat.staffHabitatSave||!habitat.staffHabitatSave(Number(parts[3]),key,value))said='Habitat settings could not be saved. Refresh and check the values.';
          else{staff.record('habitat',pid,name(actor),0,'',key+' '+(value===null?'authored values':JSON.stringify(value)),0,{from:'game',realm:realm()});said='Habitat settings saved.';}
        }
      }else if(tab==='spawns'&&action==='goto'){
        var key=JSON.parse(parts.slice(3).join(' '));
        if(typeof key!=='string'||!staff.goToHabitat||!staff.goToHabitat(cmd,pid,actor,key))said='The habitat move was refused.';
        else said='Moved to the recorded habitat.';
      }else if(tab==='patrols'&&action==='save'){
        if(!permit(pid,'admin',tab))said='Only an authorized admin may change patrol settings.';
        else{
          var patrol=g.__thornswoodPatrolSettings,change=JSON.parse(parts.slice(4).join(' '));
          if(!patrol||!patrol.change||!patrol.change(pid,actor,Number(parts[3]),change))said='Patrol settings could not be saved. Refresh and check the road.';
          else{if(['global','road','point','draftsave'].includes(change[0]))staff.record('patrolrules',pid,name(actor),0,'',String(change[0])+' '+String(change[1]||''),0,{from:'game',realm:realm()});said='Patrol settings saved or draft updated.';}
        }
      }else if(tab==='events'&&action==='switch'){
        // An admin's on or off, on the revision the view showed (#9721).
        if(!permit(pid,'admin',tab))said='Only an authorized admin may switch a world event.';
        else{
          var worldEvents=g.__thornswoodWorldEvents,eventId=String(parts[4]||''),wanted=parts[5]==='on'?true:parts[5]==='off'?false:null;
          if(!worldEvents||!worldEvents.setOn||wanted===null||!worldEvents.setOn(Number(parts[3]),eventId,wanted))said='The event could not be switched. Refresh first.';
          else{staff.record('worldevent',pid,name(actor),0,'',eventId+' '+(wanted?'on':'off'),0,{from:'game',realm:realm()});said='The event is '+(wanted?'on':'off')+'.';}
        }
      }else if(tab==='events'&&action==='all'){
        // Every event at once (Patrick: "both actually please").
        if(!permit(pid,'admin',tab))said='Only an authorized admin may switch the world events.';
        else{
          var allEvents=g.__thornswoodWorldEvents,allOn=parts[4]==='on'?true:parts[4]==='off'?false:null;
          if(!allEvents||!allEvents.setAll||allOn===null||!allEvents.setAll(Number(parts[3]),allOn))said='The events could not be switched. Refresh first.';
          else{staff.record('worldevent',pid,name(actor),0,'','every event '+(allOn?'on':'off'),0,{from:'game',realm:realm()});said='Every event is '+(allOn?'on':'off')+'.';}
        }
      }else if(tab==='events'&&action==='people'){
        // A freed city's people brought back, while its event is off.
        if(!permit(pid,'admin',tab))said='Only an authorized admin may bring a city\'s people back.';
        else{
          var peopleEvents=g.__thornswoodWorldEvents,peopleId=String(parts[4]||'');
          if(!peopleEvents||!peopleEvents.bringBack||!peopleEvents.bringBack(Number(parts[3]),peopleId))said='Its people could not be brought back. The event must be off; refresh first.';
          else{staff.record('worldevent',pid,name(actor),0,'',peopleId+' people back',0,{from:'game',realm:realm()});said='Its people are back.';}
        }
      }else if(tab==='npcs'&&(action==='save'||action==='reset')){
        if(!permit(pid,'admin',tab))said='Only an authorized admin may edit World NPC rules.';
        else{
          var npc=g.__thornswoodNpcPopulation,revision=Number(parts[3]),key=String(parts[4]||''),value=null;
          if(action==='save')value=JSON.parse(parts.slice(5).join(' '));
          if(!npc||!npc.staffNpcSave||!npc.staffNpcSave(revision,key,value))said='The rule could not be saved. Refresh and check the values.';
          else{staff.record('worldnpcrules',pid,name(actor),0,'',key+' '+(value===null?'authored values':JSON.stringify(value)),0,{from:'game',realm:realm()});said='World NPC rule saved.';}
        }
      }else said='That action is unavailable.';
    }catch(error){log('Staff world action failed: '+error);said='The action could not complete.';}
    show(actor,pid,tab,said,viewers[actor]&&viewers[actor].query);
    if(tab==='announcements')discordList(viewers[actor],cmd,pid,actor,said);
  }
  function watch(){
    dispatchAnnouncements();
    var online=mp.get(0,'onlinePlayers');
    Object.keys(viewers).forEach(function(key){var actor=Number(key),row=viewers[key];
      try{
        if(online.indexOf(actor)<0||Number(mp.get(actor,'profileId'))!==row.pid||row.life&&mp.getActorRuntimeIdentity(actor)!==row.life){delete viewers[key];return;}
        if(!permit(row.pid,'staff',row.tab)){delete viewers[key];show(actor,row.pid,row.tab,'World access ended.');}
      }catch(error){delete viewers[key];log('Staff world access check failed: '+error);}
    });
  }
  if(g.__thornswoodStaffWorldTimer)clearInterval(g.__thornswoodStaffWorldTimer);
  g.__thornswoodStaffWorldTimer=setInterval(guard('staff world viewers',watch),1000);
  mp.makeProperty('thornswoodAnnouncement',{isVisibleByOwner:true,isVisibleByNeighbors:false,updateOwner:'(function(){try{var d=ctx.value,st=ctx.state;if(!d||!st||d.until<=Date.now()||st.staffAnnouncement===d.id)return;st.staffAnnouncement=d.id;ctx.sp.browser.executeJavaScript("if(window.thornswoodMenu)window.thornswoodMenu.showAnnouncement("+JSON.stringify(d)+")");}catch(e){ctx.sp.printConsole("Announcement display failed: "+e);}})();',updateNeighbor:''});
  mp.makeProperty(VIEW,{isVisibleByOwner:true,isVisibleByNeighbors:false,updateOwner:'(function(){try{var d=ctx.value,st=ctx.state;if(!d||!st||st.staffWorldAt===d.at)return;st.staffWorldAt=d.at;ctx.sp.browser.executeJavaScript("if(window.thornswoodMenu)window.thornswoodMenu.setStaffWorld("+JSON.stringify(d)+")");}catch(e){ctx.sp.printConsole("Staff world view delivery failed: "+e);}})();',updateNeighbor:''});
  Object.assign(moduleRef,{permitted:permit,describe:describe,command:command,announcementCapability:function(){return announceUsable;},receiveRemote:receiveRemote,remoteReceipts:remoteReceipts});g.__thornswoodStaffWorld=moduleRef;
  g.__thornswoodCommandTools.register('staff-world-panels',{command:command,help:[{word:'/staffworld',role:'staff',syntax:'/staffworld <announcements|time|economy|spawns|npcs|patrols|events> view',text:'Open an authorized world management view.'}]});
})();
// ==== end thornswood staff world controls ====
