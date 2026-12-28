// ==== thornswood staff world controls ====
(function(){
  'use strict';
  var moduleRef={},g=globalThis,VIEW='thornswoodStaffWorld',stamp=Date.now(),viewers=Object.create(null);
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
  /* What was asked for here, and what another server asked this one to say. A remote row is cancelled where it was asked for. */
  function announceRows(pid){
    return announceBook.rows.map(r=>({id:r.id,medium:'game',target:realm(),name:r.name,text:r.text,when:r.when,state:r.status,banner:r.banner,targeted:r.targets.length,dispatched:r.done.length,
      canCancel:r.status==='queued'&&!r.remote&&(r.by===pid||permit(pid,'admin'))}));
  }
  /* Saves one announcement for this server, and says why when it could not. The same request sent again is the same announcement. */
  function scheduleAnnouncement(pid,actor,id,when,banner,text){
    if(!announceUsable)return 'The server cannot keep announcements.';
    var prior=announceBook.rows.find(r=>r.id===id);
    if(prior)return prior.by===pid&&prior.text===text&&prior.banner===banner?'':'That request was already used.';
    var row={id,by:pid,name:String(name(actor)).slice(0,80),text,when:when||Date.now(),status:'queued',banner,sentAt:0,targets:[],done:[]};
    return updateAnnouncement(id,function(rows){
      // Retain recent terminal status while bounding the private book.
      for(var i=rows.length-1;i>=0;i--)if(!['queued','dispatching'].includes(rows[i].status)&&rows[i].when<Date.now()-(rows[i].remote?31:7)*86400000)rows.splice(i,1);
      if(rows.length>=500)return false;
      rows.push(row);return true;
    })?'':'The server could not save it.';
  }
  function cancelAnnouncement(pid,id){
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
      // Everybody hears it in chat; the banner is drawn once for its id, by the
      // owner script and the browser. This says it was sent, not that it was read.
      try{
        if(row.banner)mp.set(actor,'thornswoodAnnouncement',{id:id,text:row.text,until:row.sentAt+30000});
        g.__thornswoodToProfile(pid,'Announcement from staff: '+row.text);
      }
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
  /* What was said to everybody from the site or the bot, out of the staff log: the book below has the ones from this page. Read at most every 20 seconds. */
  var historyRead={at:0,rows:[]};
  function announceHistory(){
    if(Date.now()-historyRead.at<20000)return historyRead.rows;
    var staff=g.__thornswoodStaff,record=staff&&staff.recentRecord&&staff.recentRecord(7);
    historyRead={at:Date.now(),rows:record&&record.rows?record.rows.filter(function(r){return r.did==='announce'&&!announceBook.rows.some(a=>a.text===r.why&&a.sentAt&&Math.abs(a.sentAt-Date.parse(r.at))<60000);}).slice(0,50).map(function(r){return {at:Date.parse(r.at),by:r.by,text:r.why};}):[]};
    return historyRead.rows;
  }
  var WAYS=['East','North-east','North','North-west','West','South-west','South','South-east'],HOLD_NAMES={WhiterunHoldLocation:'Whiterun',HaafingarHoldLocation:'Haafingar',RiftHoldLocation:'The Rift',ReachHoldLocation:'The Reach',EastmarchHoldLocation:'Eastmarch',FalkreathHoldLocation:'Falkreath',HjaalmarchHoldLocation:'Hjaalmarch',PaleHoldLocation:'The Pale',WinterholdHoldLocation:'Winterhold',DLC2SolstheimLocation:'Solstheim'};
  /* A place in words: its own name, or in the wild the way from the hold's town. */
  function placeWords(cell,pos,hold){
    var named=WORLDSPACES.has(cell)&&groundOf(cell,pos).name,town=WORLDSPACES.has(cell)&&hold&&DATA.capitals[hold];
    if(named)return named;
    if(!town){
      var said=g.__thornswoodPlaceName;
      try{said=typeof said==='function'?String(said(cell,pos)||''):'';}catch(error){said='';}
      return said||HOLD_NAMES[hold]||'Unnamed place';
    }
    var x=pos[0]-town.pos[0],y=pos[1]-town.pos[1],far=Math.sqrt(x*x+y*y);
    var way=WAYS[(Math.round(Math.atan2(y,x)/(Math.PI/4))+8)%8];
    return (far<50000?way+' of ':'Far '+way.toLowerCase()+' of ')+town.town;
  }
  /* Every place with NPCs, once a load: which it has never changes while the server is up, only how many are alive and what staff set. */
  var habitatsKnown=null;
  function habitatRows(){
    if(habitatsKnown)return habitatsKnown;
    var groups=new Map();
    NPC_POPULATION_DATA.keep.forEach(function(r){
      var key=r[10]||r[0],row=groups.get(key);
      if(!row){
        var hold='';
        if(typeof holdAt==='function'){try{hold=holdAt({desc:r[2],pos:r[3]})||'';}catch(error){hold='';}}
        row={key:key,place:placeWords(r[2],r[3],hold),hold:HOLD_NAMES[hold]||'',habitat:r[7],kind:r[6],cap:Number.isInteger(r[9])?r[9]:null,placed:0,protected:0,species:[],returnMinutes:r[5]};
        groups.set(key,row);
      }
      row.placed++;
      if(r[12]&&!row.species.includes(r[12]))row.species.push(r[12]);
      if(r[6]==='trader'||r[6]==='transport'||r[6]==='giver')row.protected++;
    });
    return habitatsKnown=Array.from(groups.values());
  }
  function spawnRows(query){
    var npc=g.__thornswoodNpcPopulation,runtime=g.__thornswoodNpcRuntime;
    if(!npc||!runtime||typeof NPC_POPULATION_DATA==='undefined')return null;
    // Only actors the runtime already has loaded are counted. Reading this page
    // must not make a placement wake up or load a scene.
    var live=new Map((npc.staffSpawnCounts?npc.staffSpawnCounts():[]).map(row=>[row.key,row.alive]));
    var settings=npc.staffHabitatView?npc.staffHabitatView():null;
    var byKey=new Map((settings&&settings.rows||[]).map(row=>[row.key,row]));
    var dungeons=g.__thornswoodDungeons;
    var all=(dungeons&&dungeons.staffPopulationRows?dungeons.staffPopulationRows():[])
      .map(d=>({key:'dungeon:'+d.id,place:d.name,hold:'',habitat:'dungeon',kind:'dungeon',species:[],dungeon:d})).concat(habitatRows());
    query=query||['dungeons','',0];
    var group=query[0],q=query[1].toLowerCase().trim(),matches=all.filter(r=>{
      var indoors=['dungeon','cave','sewer'].includes(r.habitat);
      return (group==='dungeons'?indoors:group==='towns'?r.habitat==='city':!indoors&&r.habitat!=='city')&&
        (!q||[r.place,r.hold,r.habitat,r.kind].concat(r.species).join(' ').toLowerCase().includes(q));
    });
    var size=20,offset=Math.min(query[2],Math.max(0,Math.floor((matches.length-1)/size)*size));
    return {revision:settings&&settings.revision,editable:!!(settings&&settings.editable),group:group,query:query[1],offset:offset,total:matches.length,size:size,
      rows:matches.slice(offset,offset+size).map(r=>r.dungeon?r:Object.assign({},r,{alive:live.has(r.key)?live.get(r.key):null,setting:byKey.get(r.key)||null}))};
  }
  /* Whether a fault stopped every run of a dungeon staff built, so it lets nobody in (dungeons.ts). */
  function faulted(r){
    var dungeons=g.__thornswoodDungeons,place=g.__thornswoodDungeonRest.placeFor(r.key),states=[];
    if(!place)return dungeons.staffPopulationRows().some(d=>d.id===r.key&&d.status==='faulted');
    Object.keys(place.rooms).forEach(function(room){
      var s=dungeons.entryState(room);
      if(s&&s.offered.length)states=states.concat(s.copies?s.offered.map(t=>(s.runs[t]||{}).status):[s.status]);
    });
    return states.length>0&&states.every(s=>s==='faulted');
  }
  /* The dungeons people walk into, a page at a time (dungeon-rest.ts): which are open, which cool down, and who is inside. */
  function dungeonRows(query){
    var rest=g.__thornswoodDungeonRest,all=rest&&rest.staffRows?rest.staffRows():null;
    if(!all)return null;
    var q=(query?query[0]:'').toLowerCase().trim(),size=20,door=g.__thornswoodDungeonEntry;
    var rows=all.rows.map(r=>Object.assign({},r,{hold:HOLD_NAMES[r.hold]||r.hold}));
    var matches=rows.filter(r=>!q||(r.name+' '+r.hold+' tier '+r.tiers.join(' tier ')).toLowerCase().includes(q));
    var offset=Math.min(query?query[1]:0,Math.max(0,Math.floor((matches.length-1)/size)*size)),tiers={};
    rows.forEach(r=>{r.tiers.forEach(t=>{tiers[t]=(tiers[t]||0)+1;});});
    var shown=matches.slice(offset,offset+size).map(r=>r.built?Object.assign({},r,{fault:faulted(r)}):r);
    return Object.assign({},all,{rows:shown,people:all.rows.reduce((n,r)=>n+r.inside,0),query:query?query[0]:'',offset:offset,total:matches.length,places:rows.length,size:size,tiers:tiers,
      refused:door&&door.refused?door.refused().filter(r=>!q||(r.who+' '+r.pid+' '+r.place).toLowerCase().includes(q)).slice(0,size):[]});
  }
  /*
    Where the Teleport button beside a dungeon puts staff: outside, in front of
    its door (dungeon-entry.ts), or in it where the staff built one in rooms
    that are no dungeon of their own (dungeons.ts). null for no such spot.
  */
  var fronts=Object.create(null);
  function frontOf(key){
    if(key in fronts)return fronts[key];
    var rest=g.__thornswoodDungeonRest,entry=g.__thornswoodDungeonEntry,place=rest&&rest.placeFor?rest.placeFor(key):null;
    if(!place&&g.__thornswoodDungeons)return g.__thornswoodDungeons.staffPopulationDestination(key);
    if(!place||place.key!==key||place.plain||!entry||!entry.frontOf)return null;
    return fronts[key]=entry.frontOf(place.rooms);
  }
  function maySend(pid){var policy=g.__thornswoodStaffPermissions;return policy?policy.allows(pid,'movement','staff'):true;}
  function describe(pid,tab,said,select,offset){
    var season=g.__thornswoodSeason,now=Date.now(),r={at:++stamp,profile:pid,tab:tab,server:realm(),said:said&&said.no||said||'',ok:!(said&&said.no),allowed:permit(pid,'staff',tab),admin:permit(pid,'admin',tab)};
    if(!r.allowed)return r;
    if(tab==='announcements'){
      r.usable=announceUsable;r.history=announceHistory();r.rows=announceRows(pid);
      var turn=g.__thornswoodStaffRestart;r.restart=turn&&turn.view?turn.view(pid):null;
    }
    if(tab==='time')r.time={season:season&&season.seasonAt?season.seasonAt(now):'',next:season&&season.turnsAt?season.turnsAt(now):0,epoch:season&&season.epoch?season.epoch():0,winterCold:season&&season.winterCold?season.winterCold():null,weather:season&&season.staffWeatherView?season.staffWeatherView():null,clock:clockView()};
    if(tab==='economy'){
      var economy=g.__thornswoodEconomy;
      var raw=economy&&economy.snapshot?economy.snapshot():null;
      if(raw){var recent=Object.keys(raw.days||{}).sort().slice(-7),totals={};recent.forEach(day=>{var holds=raw.days[day];Object.keys(holds).forEach(hold=>{var group=totals[hold]||(totals[hold]={});Object.keys(holds[hold]).forEach(kind=>{var items=group[kind]||(group[kind]={});Object.keys(holds[hold][kind]).forEach(id=>{items[id]=(items[id]||0)+holds[hold][kind][id];});});});});r.economy=Object.keys(totals).map(hold=>({hold,activity:Object.keys(totals[hold]).map(kind=>({kind,items:Object.keys(totals[hold][kind]).sort((a,b)=>totals[hold][kind][b]-totals[hold][kind][a]).slice(0,40).map(id=>({name:raw.names[id]||id,count:totals[hold][kind][id]}))}))}));}
    }
    if(tab==='spawns'){r.spawns=spawnRows(select);r.canGo=maySend(pid);}
    if(tab==='dungeons'){
      r.dungeons=dungeonRows(select);
      if(r.dungeons&&maySend(pid))r.dungeons.rows.forEach(function(row){row.go=!!frontOf(row.key);});
    }
    if(tab==='patrols'){var patrol=g.__thornswoodPatrolSettings;r.patrols=patrol&&patrol.view?patrol.view(pid):null;}
    if(tab==='npcs'){var npc=g.__thornswoodNpcPopulation;r.npcs=npc&&npc.staffNpcView?npc.staffNpcView():null;}
    // World events (#9721): each event, on or off, what stands and what it locks.
    if(tab==='worldevents'){var events=g.__thornswoodWorldEvents;r.worldevents=events&&events.view?events.view():{error:'World events are unavailable.',rows:[]};
      // Prayers for whoever dropped out and died for good, and whether this person may give them back (event-crash-prayer.ts).
      var prayer=g.__thornswoodEventPrayer;if(prayer){r.worldevents.prayers=prayer.prayers();r.worldevents.mayGive=prayer.mayGive(pid);}
      // Who asks to take an event's offer (lich.ts).
      var offer=g.__thornswoodLich;if(offer)r.worldevents.asking=offer.asking();}
    return r;
  }
  /*
    WHAT IS ON SOMEBODY'S PAGE IS SENT AGAIN WHEN IT CHANGES, by itself (watch).
    The clock runs on on the page, so its running time is not a change.
  */
  function signature(view){
    return JSON.stringify(view,function(key,value){return key==='at'||key==='said'||key==='gameMs'||key==='realMs'||key==='post'?undefined:value;});
  }
  function show(actor,pid,tab,said,select,offset,post){
    try{
      var view=describe(pid,tab,said,select,offset),request=viewers[actor];
      if(view.allowed&&tab==='announcements'&&request){view.outside=request.outside||null;if(post)view.post=post;}
      if(request)request.sent=signature(view);
      mp.set(actor,VIEW,view);
    }catch(error){log('Staff world view failed: '+error);}
  }
  function showLive(actor,request){
    var view=describe(request.pid,request.tab,'',request.query);
    if(request.tab==='announcements')view.outside=request.outside||null;
    var now=signature(view);if(now===request.sent)return;
    request.sent=now;mp.set(actor,VIEW,view);
  }
  /* An answer from the site is for whoever still has the page open that asked, as the person who asked. */
  function stillAsking(request,cmd,pid,actor){
    var staff=g.__thornswoodStaff;
    try{return g.__thornswoodStaffWorld===moduleRef&&viewers[actor]===request&&request.pid===pid&&request.tab==='announcements'&&
      Number(mp.get(actor,'profileId'))===pid&&(!request.life||mp.getActorRuntimeIdentity(actor)===request.life)&&
      staff&&!staff.authorizeTool(cmd,pid,actor,'staff')&&permit(pid,'staff','announcements');}catch(error){return false;}
  }
  var REALMS=['main','dev'],SITE_STATES=['queued','pending','dispatching','sent','partial','failed','expired','cancelled'];
  function siteRows(medium,target,rows){
    return rows.slice(0,100).filter(r=>r&&typeof r.id==='string'&&/^[A-Za-z0-9_-]{8,100}$/.test(r.id)&&typeof r.text==='string'&&Number.isSafeInteger(r.when)&&SITE_STATES.includes(r.state))
      .map(r=>({id:r.id,medium:medium,target:target,name:String(r.name||'').slice(0,80),text:r.text.slice(0,300),when:r.when,state:r.state,why:String(r.why||'').slice(0,160),banner:r.banner===true,targeted:Number(r.targeted)||0,dispatched:Number(r.dispatched)||0,canCancel:r.canCancel===true}));
  }
  /*
    THE ANNOUNCEMENTS THE SITE KEEPS: each Discord channel this person may write
    in, and the other server's game. The first answer says which there are.
  */
  function askOutside(request,cmd,pid,actor){
    var staff=g.__thornswoodStaff;if(!staff||!staff.announcementCall)return;
    request.askedAt=Date.now();
    function list(medium,target,done){
      staff.announcementCall({byProfileId:pid,act:'list',medium:medium,target:target},function(ok,result){
        if(!stillAsking(request,cmd,pid,actor))return;
        done(ok&&result&&Array.isArray(result.rows)&&(result.target||realm())===target?result:null);
      });
    }
    list('discord',realm(),function(first){
      if(!first){request.outside={targets:[],gameTargets:[],rows:[]};showLive(actor,request);return;}
      var next={targets:REALMS.filter(t=>(first.targets||[realm()]).includes(t)),gameTargets:REALMS.filter(t=>t!==realm()&&(first.gameTargets||[]).includes(t)),rows:siteRows('discord',realm(),first.rows)};
      var more=next.targets.filter(t=>t!==realm()).map(t=>['discord',t]).concat(next.gameTargets.map(t=>['game',t]));
      (function step(){
        var ask=more.shift();
        if(!ask){request.outside=next;showLive(actor,request);return;}
        list(ask[0],ask[1],function(result){
          // A destination that did not answer is not offered.
          if(result)next.rows=next.rows.concat(siteRows(ask[0],ask[1],result.rows));
          else{var from=ask[0]==='discord'?'targets':'gameTargets';next[from]=next[from].filter(t=>t!==ask[1]);}
          step();
        });
      })();
    });
  }
  function siteSends(pid,row,done){
    g.__thornswoodStaff.announcementCall(Object.assign({byProfileId:pid},row),function(ok,result,error,status){
      if(ok&&result&&result.target===row.target&&result.id===row.id)done('ok','');
      else if(!ok&&[400,401,403,404,409,429].includes(status)&&error&&typeof error.error==='string')done('refused',error.error.slice(0,160));
      else done('unknown','No answer came back.');
    });
  }
  /*
    ONE ANNOUNCEMENT, EVERYWHERE IT IS WANTED. Each place answers for itself: ok,
    refused with why, or unknown when no answer came. The id goes to each of
    them, so asking again after an unknown never says it twice.
  */
  function post(request,cmd,pid,actor,ask){
    var staff=g.__thornswoodStaff,now=Date.now(),text=ask&&typeof ask.text==='string'?ask.text.trim():'';
    function refuse(why){show(actor,pid,'announcements',{no:why},null,null,{id:ask&&ask.id,when:0,parts:[]});}
    if(!ask||!/^[a-f0-9]{32}$/.test(ask.id)||!Array.isArray(ask.games)||!Array.isArray(ask.discord)||typeof ask.banner!=='boolean'||
       !ask.games.concat(ask.discord).every(t=>REALMS.includes(t))||new Set(ask.games).size!==ask.games.length||new Set(ask.discord).size!==ask.discord.length)return refuse('That announcement could not be read.');
    if(!ask.games.length&&!ask.discord.length)return refuse('Pick where it goes.');
    if(!text||text.length>300||/[\u0000-\u001f\u007f]/.test(text))return refuse('An announcement is 1 to 300 letters.');
    if(!Number.isSafeInteger(ask.when)||ask.when!==0&&(ask.when<now+10000||ask.when>now+30*86400000)&&!ask.again)return refuse('Set a time at least 10 seconds ahead and within 30 days.');
    var parts=ask.games.map(t=>({medium:'game',target:t})).concat(ask.discord.map(t=>({medium:'discord',target:t}))),waiting=parts.length;
    function answered(part,state,why){
      part.state=state;part.why=why;if(--waiting)return;
      if(!stillAsking(request,cmd,pid,actor))return;
      show(actor,pid,'announcements','',null,null,{id:ask.id,when:ask.when,parts:parts});askOutside(request,cmd,pid,actor);
    }
    parts.forEach(function(part){
      if(part.medium==='game'&&part.target===realm()){
        var known=announceBook.rows.some(r=>r.id===ask.id),why=scheduleAnnouncement(pid,actor,ask.id,ask.when,ask.banner,text);
        if(!why&&!known){if(ask.when)staff.record('announceschedule',pid,name(actor),0,'',text,0,{from:'game',realm:realm(),when:ask.when});dispatchAnnouncements();}
        answered(part,why?'refused':'ok',why);return;
      }
      if(!staff.announcementCall){answered(part,'refused','The site is not connected.');return;}
      siteSends(pid,{act:'queue',medium:part.medium,target:part.target,id:(part.medium==='discord'?'d':'')+ask.id,when:ask.when,text:text,banner:ask.banner},function(state,why){answered(part,state,why);});
    });
  }
  function cancelAll(request,cmd,pid,actor,list){
    var staff=g.__thornswoodStaff;
    if(!Array.isArray(list)||!list.length||list.length>4||!list.every(r=>Array.isArray(r)&&['game','discord'].includes(r[0])&&REALMS.includes(r[1])&&/^[A-Za-z0-9_-]{8,100}$/.test(r[2])))return;
    var waiting=list.length,bad=[];
    function answered(why){
      if(why)bad.push(why);if(--waiting||!stillAsking(request,cmd,pid,actor))return;
      show(actor,pid,'announcements',bad.length?{no:'Not cancelled: '+bad.join(' ')}:'Cancelled.');askOutside(request,cmd,pid,actor);
    }
    list.forEach(function(r){
      if(r[0]==='game'&&r[1]===realm()){
        if(!cancelAnnouncement(pid,r[2])){answered('It may have gone out already.');return;}
        staff.record('announcecancel',pid,name(actor),0,'',String(r[2]),0,{from:'game',realm:realm()});answered('');return;
      }
      siteSends(pid,{act:'cancel',medium:r[0],target:r[1],id:r[2]},function(state,why){answered(state==='ok'?'':why);});
    });
  }
  /* Everything changed on Time and weather, in one Save. What another person changed meanwhile is refused, and named. */
  function saveTime(pid,actor,ask){
    var season=g.__thornswoodSeason,staff=g.__thornswoodStaff,not=[],did=0,index=['spring','summer','autumn','winter'].indexOf(ask.season);
    function part(words,ok,what,why){if(ok){did++;staff.record(what,pid,name(actor),0,'',why,0,{from:'game',realm:realm()});}else not.push(words);}
    if(ask.rate!==undefined)part('the clock',Number.isInteger(ask.rate)&&setClock(ask.clock,'rate',ask.rate),'gameclock','rate '+ask.rate);
    if(ask.season!==undefined)part('the season',!!season&&index>=0&&ask.epoch===season.epoch()&&season.turnTo(Date.now()-index*season.WEEK)===true,'season',String(ask.season));
    if(ask.winterCold!==undefined)part('the winter cold',!!season&&season.setWinterCold(ask.winterCold),'season','winter '+ask.winterCold+' degrees colder');
    var weather=season?season.staffWeatherView():null,revision=ask.weather;
    if(ask.sky!==undefined&&(!Array.isArray(ask.sky)||ask.sky.length>10||!ask.sky.every(Array.isArray)))return {no:'That weather could not be read.'};
    (ask.sky||[]).forEach(function(r){
      var row=weather&&weather.rows.find(x=>x.climate===r[0]),ok=!!row&&season.staffWeather(revision,r[0],r[1],r[2]);
      if(ok)revision++;
      part('the weather in '+(row?row.name:'that hold'),ok,'weather',r[0]+' '+r[1]+(r[1]==='normal'?'':' '+r[2]+' minutes'));
    });
    return not.length?{no:'Not saved: '+not.join(', ')+'. Somebody else changed it, or the number is too high or low.'}:did?'Saved.':'Nothing was changed.';
  }
  /* Every cap and return time changed on Spawns, in one Save. Each place is saved by itself; the ones that were not are named. */
  function saveSpawns(pid,actor,ask){
    var staff=g.__thornswoodStaff,npc=g.__thornswoodNpcPopulation,dungeons=g.__thornswoodDungeons,not=[],did=0;
    if(!ask||!Array.isArray(ask.habitats)||!Array.isArray(ask.dungeons)||ask.habitats.length+ask.dungeons.length>100||!ask.habitats.concat(ask.dungeons).every(Array.isArray))return {no:'That could not be read.'};
    var revision=ask.revision,known=ask.habitats.length?habitatRows():[];
    ask.habitats.forEach(function(r){
      var row=known.find(x=>x.key===r[0]),value=r[1]===undefined?null:r[1];
      if(!row||!npc||!npc.staffHabitatSave||!npc.staffHabitatSave(revision,row.key,value)){not.push(row?row.place:'a place that is gone');return;}
      revision++;did++;staff.record('habitat',pid,name(actor),0,'',row.key+' '+(value===null?'as written':JSON.stringify(value)),0,{from:'game',realm:realm()});
    });
    ask.dungeons.forEach(function(r){
      try{
        if(!dungeons||!dungeons.staffPopulationChange||typeof r[0]!=='string')throw Error('That dungeon cannot be changed.');
        dungeons.staffPopulationChange(pid,r[0],r[1],r[2],r[3],'save',r[4]);
        did++;staff.record('dungeonpopulation',pid,name(actor),0,'','save '+r[0],0,{from:'game',realm:realm()});
      }catch(error){not.push(String(error.message||error).slice(0,120));}
    });
    return not.length?{no:'Not saved: '+not.slice(0,4).join('; ')+'.'}:did?'Saved.':'Nothing was changed.';
  }
  function command(cmd,word,parts,pid,actor){
    var staff=g.__thornswoodStaff,tab=String(parts[1]||'');
    if(['announcements','time','economy','spawns','npcs','patrols','dungeons','worldevents'].indexOf(tab)<0)return;
    if(!staff||staff.authorizeTool(cmd,pid,actor,'staff')||!permit(pid,'staff',tab)){
      if(staff&&staff.tell)staff.tell(pid,'Staff world access is unavailable.');return;
    }
    var action=String(parts[2]||'view'),said='';
    if(action==='close'){delete viewers[actor];return;}
    var life=typeof mp.getActorRuntimeIdentity==='function'?mp.getActorRuntimeIdentity(actor):'',old=viewers[actor];
    // The same page asked again is the same request, so an answer on its way still finds it.
    var request=viewers[actor]=old&&old.pid===pid&&old.tab===tab&&old.life===life?old:{pid:pid,tab:tab,life:life,query:null,outside:null,askedAt:0,sent:''};
    request.cmd=cmd;
    // What a page sends in one go is JSON, escaped so the chat line keeps it whole.
    function sent(from){return JSON.parse(decodeURIComponent(parts.slice(from).join(' ')));}
    try{
      if(action==='view'){show(actor,pid,tab,'',request.query);if(tab==='announcements')askOutside(request,cmd,pid,actor);return;}
      if(tab==='announcements'){
        if(action==='post'){post(request,cmd,pid,actor,sent(3));return;}
        if(action==='cancel'){cancelAll(request,cmd,pid,actor,sent(3));return;}
        if(action==='restart'){
          var turn=g.__thornswoodStaffRestart,asked=sent(3);
          var answer=turn&&Array.isArray(asked)?turn.queue(pid,actor,cmd,asked[0],asked[1]):{ok:false,why:'Restart access unavailable.'};
          show(actor,pid,tab,answer.ok?'The countdown is on its way to the box.':{no:answer.why});return;
        }
      }
      if(tab==='spawns'&&action==='query'){
        var query=JSON.parse(parts.slice(3).join(' '));
        if(!Array.isArray(query)||query.length!==3||!['dungeons','wildlife','towns'].includes(query[0])||typeof query[1]!=='string'||query[1].length>120||!Number.isSafeInteger(query[2])||query[2]<0||query[2]%20!==0)return;
        request.query=query;show(actor,pid,tab,'',query);return;
      }
      if(tab==='dungeons'&&action==='query'){
        var look=sent(3);
        if(!Array.isArray(look)||look.length!==2||typeof look[0]!=='string'||look[0].length>120||!Number.isSafeInteger(look[1])||look[1]<0||look[1]%20!==0)return;
        request.query=look;show(actor,pid,tab,'',look);return;
      }
      if(tab==='time'&&(action==='save'||action==='clock')){
        if(!permit(pid,'admin',tab))said={no:'Only an admin may change time and weather.'};
        else if(action==='save'){var ask=sent(3);said=ask&&typeof ask==='object'?saveTime(pid,actor,ask):{no:'That could not be read.'};}
        else{
          var change=String(parts[4]||''),value=String(parts[5]||'');
          if(!['hour','reset'].includes(change)||!setClock(Number(parts[3]),change,value))said={no:'The clock was not set. Somebody else changed it first.'};
          else{staff.record('gameclock',pid,name(actor),0,'',(change+' '+value).trim(),0,{from:'game',realm:realm()});said='The clock is set.';}
        }
      }else if(tab==='spawns'&&action==='dungeon'){
        var wanted=JSON.parse(parts.slice(3).join(' ')),dungeon=g.__thornswoodDungeons;
        if(!permit(pid,'admin',tab)||!Array.isArray(wanted)||wanted.length!==5||typeof wanted[0]!=='string'||!['fill','clear'].includes(wanted[4])||!dungeon||!dungeon.staffPopulationChange)said={no:'That dungeon cannot be changed.'};
        else{try{said=dungeon.staffPopulationChange(pid,wanted[0],wanted[1],wanted[2],wanted[3],wanted[4]);staff.record('dungeonpopulation',pid,name(actor),0,'',wanted[4]+' '+wanted[0],0,{from:'game',realm:realm()});}catch(error){said={no:String(error.message||error).slice(0,200)};}}
      }else if(tab==='spawns'&&action==='save'){
        said=permit(pid,'admin',tab)?saveSpawns(pid,actor,sent(3)):{no:'Only an admin may change spawns.'};
      }else if(tab==='spawns'&&action==='goto'){
        var key=JSON.parse(parts.slice(3).join(' '));
        if(typeof key!=='string'||!staff.goToHabitat||!staff.goToHabitat(cmd,pid,actor,key))said={no:'You cannot go there now.'};
        else said='You are there.';
      }else if(tab==='dungeons'&&action==='omen'){
        var asked=sent(3),omens=g.__thornswoodDungeonOmens,over=g.__thornswoodDungeonRest;
        if(!permit(pid,'admin',tab))said={no:'Only an admin may put an omen on a dungeon.'};
        else if(!Array.isArray(asked)||asked.length!==2||!asked.every(function(w){return typeof w==='string';})||!omens||!over)said={no:'That dungeon cannot be changed.'};
        else{try{var omened=over.staffRows().rows.filter(function(r){return r.key===asked[0];})[0];
          said=omens.staffSet(asked[0],asked[1],omened&&omened.name||'The dungeon');
          staff.record('dungeonomen',pid,name(actor),0,'',(asked[1]||'none')+' '+(omened&&omened.name||'')+' '+asked[0],0,{from:'game',realm:realm()});}catch(error){said={no:String(error.message||error).slice(0,200)};}}
      }else if(tab==='dungeons'&&action==='goto'){
        var door=sent(3),front=typeof door==='string'?frontOf(door):null,known=front&&g.__thornswoodDungeonRest.staffRows().rows.filter(r=>r.key===door)[0];
        if(!known)said={no:'That dungeon has no door to stand at.'};
        else if(!staff.goToSpot||!staff.goToSpot(cmd,pid,actor,front,known.name||'the dungeon'))said={no:'You cannot go there now.'};
        else said='You are '+(g.__thornswoodDungeonRest.placeFor(door)?'outside ':'in ')+(known.name||'the dungeon')+'.';
      }else if(tab==='dungeons'&&['open','cooldown','shut','openall','closeall','shutall','reopenall'].includes(action)){
        var place=sent(3),rests=g.__thornswoodDungeonRest,every=action.endsWith('all');
        if(!permit(pid,'admin',tab))said={no:'Only an admin may open or close a dungeon.'};
        else if(typeof place!=='string'||!rests)said={no:'That dungeon cannot be changed.'};
        else{try{
          var turned=action==='shutall'||action==='reopenall'?rests.staffShutAll(action==='shutall'):every?rests.staffAll(action==='openall'):action==='shut'?rests.staffShut(place):rests.staffTurn(place,action==='open');
          staff.record('dungeonrest',pid,name(actor),0,'',action+' '+(every?'':turned+' '+place),0,{from:'game',realm:realm()});
          said=every?turned:turned+(action==='open'?' is open.':action==='shut'?' is shut down.':' is on its cooldown.');
        }catch(error){said={no:String(error.message||error).slice(0,200)};}}
      }else if(tab==='patrols'&&action==='save'){
        if(!permit(pid,'admin',tab))said={no:'Only an authorized admin may change patrol settings.'};
        else{
          var patrol=g.__thornswoodPatrolSettings,change=JSON.parse(parts.slice(4).join(' '));
          if(!patrol||!patrol.change||!patrol.change(pid,actor,Number(parts[3]),change))said={no:'Patrol settings could not be saved. Refresh and check the road.'};
          else{if(['global','road','point','draftsave'].includes(change[0]))staff.record('patrolrules',pid,name(actor),0,'',String(change[0])+' '+String(change[1]||''),0,{from:'game',realm:realm()});said='Patrol settings saved or draft updated.';}
        }
      }else if(tab==='worldevents'&&action==='switch'){
        // An admin's on or off, on the revision the view showed (#9721): [revision, event, on].
        var flip=sent(3),worldEvents=g.__thornswoodWorldEvents;
        if(!permit(pid,'admin',tab))said={no:'Only an authorized admin may switch a world event.'};
        else if(!Array.isArray(flip)||flip.length!==3||!Number.isSafeInteger(flip[0])||typeof flip[1]!=='string'||typeof flip[2]!=='boolean'||!worldEvents||!worldEvents.setOn||!worldEvents.setOn(flip[0],flip[1],flip[2]))said={no:'The event could not be switched. Refresh first.'};
        else{staff.record('worldevent',pid,name(actor),0,'',flip[1]+' '+(flip[2]?'on':'off'),0,{from:'game',realm:realm()});said='The event is '+(flip[2]?'on':'off')+'.';}
      }else if(tab==='worldevents'&&action==='all'){
        // Every event at once (Patrick: "both actually please"): [revision, on].
        var every=sent(3),allEvents=g.__thornswoodWorldEvents;
        if(!permit(pid,'admin',tab))said={no:'Only an authorized admin may switch the world events.'};
        else if(!Array.isArray(every)||every.length!==2||!Number.isSafeInteger(every[0])||typeof every[1]!=='boolean'||!allEvents||!allEvents.setAll||!allEvents.setAll(every[0],every[1]))said={no:'The events could not be switched. Refresh first.'};
        else{staff.record('worldevent',pid,name(actor),0,'','every event '+(every[1]?'on':'off'),0,{from:'game',realm:realm()});said='Every event is '+(every[1]?'on':'off')+'.';}
      }else if(tab==='worldevents'&&action==='again'){
        // Start Over, and whether everybody who died in this try comes back (#10494): [revision, event, give back].
        // The site answers for each of them in its own time, and can say no.
        var again=sent(3),overEvents=g.__thornswoodWorldEvents,over=null,giver=g.__thornswoodEventPrayer;
        if(!permit(pid,'admin',tab))said={no:'Only an authorized admin may start a world event over.'};
        else if(!Array.isArray(again)||again.length!==3||!Number.isSafeInteger(again[0])||typeof again[1]!=='string'||typeof again[2]!=='boolean')said={no:'The event could not be started over. Refresh first.'};
        else if(again[2]&&(!giver||!giver.mayGive(pid)))said={no:'Only staff who may end a character may give one back.'};
        else if(!overEvents||!overEvents.startOver||!(over=overEvents.startOver(again[0],again[1],again[2])))said={no:'The event could not be started over. Refresh first.'};
        else{
          staff.record('worldevent',pid,name(actor),0,'',again[1]+' started over'+(over.died?', and its '+over.died+' dead '+(again[2]?'given back':'stay dead'):''),0,{from:'game',realm:realm()});
          said='The event has started over.';
          var left=over.back.length,answers=[];
          if(left){over.back.forEach(function(p){g.__thornswoodEventGiveBack(p,pid,'The event started over, and its dead with it',function(ok,words){answers.push(words);if(--left===0&&viewers[actor]===request)show(actor,pid,tab,said+' '+answers.join(' '),request.query);});});return;}
        }
      }else if(tab==='worldevents'&&action==='giveback'){
        // Somebody who dropped out and died for good, prayed for: [profile]. The site answers in its own time.
        var given=sent(3),prayed=g.__thornswoodEventPrayer;
        if(!prayed||!Array.isArray(given)||given.length!==1||!Number.isSafeInteger(given[0]))said={no:'They could not be given back. Refresh first.'};
        else{prayed.answer(given[0],pid,function(ok,words){if(viewers[actor]===request)show(actor,pid,tab,ok?words:{no:words},request.query);});return;}
      }else if(tab==='worldevents'&&action==='offer'){
        // Yes or no to whoever asks to take an event's offer (lich.ts): [profile, yes].
        var wish=sent(3),lich=g.__thornswoodLich,judge=g.__thornswoodEventPrayer,verdict=null;
        if(!judge||!judge.mayGive(pid))said={no:'Only staff who may end a character may answer this.'};
        else if(!lich||!Array.isArray(wish)||wish.length!==2||!Number.isSafeInteger(wish[0])||typeof wish[1]!=='boolean'||!(verdict=lich.answer(wish[0],wish[1])))said={no:'It could not be answered. Refresh first.'};
        else{staff.record('worldevent',pid,name(actor),wish[0],'','the offer: '+(wish[1]?'yes':'no'),0,{from:'game',realm:realm()});said=verdict;}
      }else if(tab==='worldevents'&&action==='hand'){
        // The work of an event, given out by whoever staff play to the parties beside them (event-story.ts, hand): [event].
        var gift=sent(3),story=g.__thornswoodEventStory,took=-1;
        if(!permit(pid,'admin',tab))said={no:'Only an authorized admin may give out the work of an event.'};
        else if(!story||!Array.isArray(gift)||gift.length!==1||typeof gift[0]!=='string'||(took=story.hand(actor,gift[0]))<0)said={no:'This event has no work to give out now. Refresh first.'};
        else if(!took)said={no:'Nobody whose party may take it stands near you.'};
        else{staff.record('worldevent',pid,name(actor),0,'',gift[0]+' work given out',0,{from:'game',realm:realm()});said='The work is in the journal of '+took+(took===1?' person.':' people.');}
      }else if(tab==='worldevents'&&action==='fighter'){
        // A faction counts as fighting the undead and the plague, or no longer (#10494): [revision, faction, on].
        var tick=sent(3),tickEvents=g.__thornswoodWorldEvents;
        if(!permit(pid,'admin',tab))said={no:'Only an authorized admin may tick a faction.'};
        else if(!Array.isArray(tick)||tick.length!==3||!Number.isSafeInteger(tick[0])||typeof tick[1]!=='string'||typeof tick[2]!=='boolean'||!tickEvents||!tickEvents.setFighter||!tickEvents.setFighter(tick[0],tick[1],tick[2]))said={no:'The faction could not be changed. Refresh first.'};
        else{staff.record('worldevent',pid,name(actor),0,'',tick[1]+(tick[2]?' counts':' no longer counts')+' as fighting the undead',0,{from:'game',realm:realm()});said=tick[1]+(tick[2]?' counts':' no longer counts')+' as fighting the undead and the plague.';}
      }else if(tab==='worldevents'&&action==='people'){
        // A freed city's people brought back, while its event is off: [revision, event].
        var back=sent(3),peopleEvents=g.__thornswoodWorldEvents;
        if(!permit(pid,'admin',tab))said={no:'Only an authorized admin may bring a city\'s people back.'};
        else if(!Array.isArray(back)||back.length!==2||!Number.isSafeInteger(back[0])||typeof back[1]!=='string'||!peopleEvents||!peopleEvents.bringBack||!peopleEvents.bringBack(back[0],back[1]))said={no:'Its people could not be brought back. The event must be off; refresh first.'};
        else{staff.record('worldevent',pid,name(actor),0,'',back[1]+' people back',0,{from:'game',realm:realm()});said='Its people are back.';}
      }else if(tab==='npcs'&&(action==='save'||action==='reset')){
        if(!permit(pid,'admin',tab))said={no:'Only an authorized admin may edit World NPC rules.'};
        else{
          var npc=g.__thornswoodNpcPopulation,revision=Number(parts[3]),key=String(parts[4]||''),value=null;
          if(action==='save')value=JSON.parse(parts.slice(5).join(' '));
          if(!npc||!npc.staffNpcSave||!npc.staffNpcSave(revision,key,value))said={no:'The rule could not be saved. Refresh and check the values.'};
          else{staff.record('worldnpcrules',pid,name(actor),0,'',key+' '+(value===null?'authored values':JSON.stringify(value)),0,{from:'game',realm:realm()});said='World NPC rule saved.';}
        }
      }else said={no:'That action is unavailable.'};
    }catch(error){log('Staff world action failed: '+error);said={no:'The action could not complete.'};}
    show(actor,pid,tab,said,viewers[actor]&&viewers[actor].query);
  }
  function watch(){
    dispatchAnnouncements();
    var online=mp.get(0,'onlinePlayers');
    Object.keys(viewers).forEach(function(key){var actor=Number(key),row=viewers[key];
      try{
        if(online.indexOf(actor)<0||Number(mp.get(actor,'profileId'))!==row.pid||row.life&&mp.getActorRuntimeIdentity(actor)!==row.life){delete viewers[key];return;}
        if(!permit(row.pid,'staff',row.tab)){delete viewers[key];show(actor,row.pid,row.tab,'World access ended.');return;}
        if(['announcements','time','spawns','dungeons'].includes(row.tab)&&Date.now()-(row.lookedAt||0)>=5000){
          row.lookedAt=Date.now();showLive(actor,row);
          if(row.tab==='announcements'&&Date.now()-row.askedAt>=20000)askOutside(row,row.cmd,row.pid,actor);
        }
      }catch(error){delete viewers[key];log('Staff world access check failed: '+error);}
    });
  }
  if(g.__thornswoodStaffWorldTimer)clearInterval(g.__thornswoodStaffWorldTimer);
  g.__thornswoodStaffWorldTimer=setInterval(guard('staff world viewers',watch),1000);
  mp.makeProperty('thornswoodAnnouncement',{isVisibleByOwner:true,isVisibleByNeighbors:false,updateOwner:'(function(){try{var d=ctx.value,st=ctx.state;if(!d||!st||d.until<=Date.now()||st.staffAnnouncement===d.id)return;st.staffAnnouncement=d.id;ctx.sp.browser.executeJavaScript("if(window.thornswoodMenu)window.thornswoodMenu.showAnnouncement("+JSON.stringify(d)+");if(window.thornswoodLoadscreen)window.thornswoodLoadscreen.staff("+JSON.stringify(d.text)+")");}catch(e){ctx.sp.printConsole("Announcement display failed: "+e);}})();',updateNeighbor:''});
  mp.makeProperty(VIEW,{isVisibleByOwner:true,isVisibleByNeighbors:false,updateOwner:'(function(){try{var d=ctx.value,st=ctx.state;if(!d||!st||st.staffWorldAt===d.at)return;st.staffWorldAt=d.at;ctx.sp.browser.executeJavaScript("if(window.thornswoodMenu)window.thornswoodMenu.setStaffWorld("+JSON.stringify(d)+")");}catch(e){ctx.sp.printConsole("Staff world view delivery failed: "+e);}})();',updateNeighbor:''});
  Object.assign(moduleRef,{permitted:permit,describe:describe,command:command,announcementCapability:function(){return announceUsable;},receiveRemote:receiveRemote,remoteReceipts:remoteReceipts});g.__thornswoodStaffWorld=moduleRef;
  g.__thornswoodCommandTools.register('staff-world-panels',{command:command,help:[{word:'/staffworld',page:true,role:'staff',syntax:'/staffworld <announcements|time|economy|spawns|npcs|patrols|dungeons|worldevents> view',text:'Open an authorized world management view.'}]});
})();
// ==== end thornswood staff world controls ====
