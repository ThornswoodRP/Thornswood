/* Durable, server-local roleplay events. Only the approved public event fields
   leave the register; signup identities and reward decisions are private to staff. */
// ==== thornswood events register ====
(function () {
  'use strict';
  var g = globalThis, fs = require('fs'), path = require('path'), crypto = require('crypto');
  var settings = mp.getServerSettings() || {};
  var file = path.join(settings.privDir || 'private', 'events.json');
  var RECEIPT = 'thornswoodEventRewards', VIEW = 'thornswoodEventsView';
  var store = { version: 1, events: [] }, error = '', stamp = Date.now();
  var viewers = Object.create(null);
  function copy(value) { return JSON.parse(JSON.stringify(value)); }
  function own(row, key) { return Object.prototype.hasOwnProperty.call(row, key); }
  function pidOf(actor) { return Number(mp.get(actor, 'profileId')); }
  function validPid(pid) { return Number.isInteger(pid) && pid > 0 && pid <= 2147483647; }
  function str(value, max) { return typeof value === 'string' && value.trim() === value && value.length > 0 && value.length <= max && !/[\u0000-\u001f\u007f]/.test(value); }
  function validId(value) { return typeof value === 'string' && /^e[0-9a-f]{24}$/.test(value); }
  function validDate(value) { return Number.isSafeInteger(value) && value > 0; }
  function validReward(row) {
    return row === null || row && str(row.desc, 160) && str(row.name, 160) && Number.isInteger(row.count) && row.count > 0 && row.count <= 1000 && (row.by===0||validPid(row.by)) && ['pending', 'paid'].includes(row.state);
  }
  function validEvent(row) {
    return row && validId(row.id) && validPid(row.owner) && str(row.host, 120) && str(row.title, 70) && str(row.place, 100) && str(row.details, 340) && validDate(row.when) &&
      Number.isSafeInteger(row.revision) && row.revision >= 0 && ['pending', 'open', 'closed', 'cancelled'].includes(row.state) && Array.isArray(row.members) && row.members.length <= 80 &&
      row.members.every(function (m) { return m && validPid(m.pid) && str(m.name, 120) && validReward(m.reward); }) && new Set(row.members.map(function (m) {return m.pid;})).size === row.members.length &&
      (row.group===undefined?row.only===undefined:/^[a-z]{1,20}:[A-Za-z0-9_-]{1,100}$/.test(row.group) && typeof row.only==='boolean');
  }
  /* An event of a business, faction or court (office.ts): group is its key, and only says it is for the group alone. */
  function inGroup(e,pid,perm) { var office=g.__thornswoodOffice; return !!(e.group && office && office.can(e.group,pid,perm||'Read')); }
  function mayCancel(e,pid) { return e.group ? inGroup(e,pid,'Events') : e.owner===pid && canHost(pid); }
  function load() {
    try {
      var data = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
      if (!data || data.version !== 1 || !Array.isArray(data.events) || !data.events.every(validEvent) || new Set(data.events.map(function (e) {return e.id;})).size !== data.events.length) throw Error('Invalid event register');
      store = data;
    } catch (e) { if (e.code !== 'ENOENT') {error = 'The event register cannot be read.'; log('events: ' + e);} }
  }
  function save(next) {
    if (error) return false;
    var text = JSON.stringify(next, null, 2);
    try { fs.mkdirSync(path.dirname(file), {recursive:true}); mp.writeFileWhole(file, text); }
    catch (e) {
      // A thrown publication may have written. Verify before allowing any new edit.
      try { if (fs.readFileSync(file, 'utf8') !== text) throw e; }
      catch (readError) { error = 'The event register could not save. Contact staff.'; log('events: ' + readError); return false; }
    }
    store = next;
    return true;
  }
  function isStaff(pid) { return g.__thornswoodStaffPermissions?g.__thornswoodStaffPermissions.allows(pid,'quests','staff'):!!(g.__thornswoodCommandRoles && g.__thornswoodCommandRoles.staff(pid)); }
  function canHost(pid) {
    if (isStaff(pid)) return true;
    var roles = g.__thornswoodBookRoles && g.__thornswoodBookRoles(pid);
    if (!roles) return false;
    if (roles.leads && roles.leads.length) return true;
    var books = g.__thornswoodBooks;
    return !!(roles.business && books && books.books && books.books().some(function (b) { return b.kind === 'business' && b.account === roles.account; }));
  }
  function actorName(actor) { return String(g.__thornswoodStaff.nameOf(actor) || 'Somebody').trim().slice(0,120) || 'Somebody'; }
  function me(actor, pid, cmd) {
    var staff = g.__thornswoodStaff, roles = g.__thornswoodCommandRoles;
    return staff && (g.__thornswoodPassTrusts?g.__thornswoodPassTrusts(pid):roles&&roles.playtester(pid)) && !staff.unproven(cmd,pid) && validPid(pid) && pidOf(actor) === pid && (mp.get(0,'onlinePlayers') || []).indexOf(actor) >= 0;
  }
  function makeView(pid) {
    var roles=g.__thornswoodCommandRoles;
    var allowed=!!(g.__thornswoodPassTrusts?g.__thornswoodPassTrusts(pid):roles&&roles.playtester(pid));
    var staff=allowed&&isStaff(pid),host=allowed&&canHost(pid);
    var visible=store.events.filter(function(e){return allowed&&((e.state==='open'&&!e.only)||staff||inGroup(e,pid)||e.owner===pid||e.members.some(function(m){return m.pid===pid;}));});
    var active=visible.filter(function(e){return e.state==='open'||e.state==='pending';});
    var previous=visible.filter(function(e){return e.state==='closed'||e.state==='cancelled';});
    return { at: ++stamp, profile:pid, staff: staff, canHost: host, error: error, rows:active.concat(previous.slice(-30)).slice(0,100).map(function (e) {
      var member = e.members.find(function(m){return m.pid===pid;});
      var row = {id:e.id,revision:e.revision,title:e.title,place:e.place,details:e.details,when:e.when,host:e.host,state:e.state,mine:e.group?mayCancel(e,pid):e.owner===pid,joined:!!member,count:e.members.length};
      // Only the group's own people and staff are told whose it is: to anybody else it is by the one who made it.
      if (e.group && (staff||inGroup(e,pid))) { row.group=e.group; row.only=e.only; row.host=g.__thornswoodOffice.nameOf(e.group)||e.host; }
      if (member && member.reward) row.myReward = member.reward.state === 'paid' ? member.reward.name + ' × ' + member.reward.count : 'Awaiting reward';
      if (staff) row.members = e.members.map(function(m){return {pid:m.pid,name:m.name,reward:m.reward&&{name:m.reward.name,count:m.reward.count,state:m.reward.state}};});
      return row;
    }) };
  }
  function show(actor,pid) {
    try { mp.set(actor,VIEW,makeView(pid)); } catch (e) { log('events: could not send view: ' + e); }
  }
  function refresh() {
    var active=Object.create(null);
    (mp.get(0,'onlinePlayers') || []).forEach(function (actor) {
      var pid=pidOf(actor);
      if (viewers[actor]===pid) {active[actor]=pid;show(actor,pid);}
    });
    viewers=active;
  }
  function tell(pid,text) { if (g.__thornswoodToProfile) g.__thornswoodToProfile(pid,text); }
  function audit(verb,pid,actor,e,who,name,detail) {
    g.__thornswoodStaff.record('event',pid,actorName(actor),who||0,name||'',verb + ': ' + e.title,0,Object.assign({event:e.id,revision:e.revision},detail||{}));
  }
  var transfers = MERCHANT_TRADING.createQuestTransactions({mp:mp,property:RECEIPT,log:log,withInventoryMutation:function(actor,change){
    var merchant = g.__thornswoodMerchantTrade;
    return merchant ? merchant.withQuestInventoryMutation(actor,change) : {ok:false,why:'unavailable'};
  }});
  function rewardItem(query) {
    var look = g.__thornswoodLookups;
    if (!look || !look.searchThings) return null;
    var hit = look.searchThings(query).find(function (r) {return r.desc === query;});
    if (!hit) return null;
    var base = mp.getIdFromDesc(hit.desc), record = mp.lookupEspmRecordById(base);
    // Explicit reward grants use authored item records, avoiding a new gold source.
    if (!base || base === 15 || !record || !record.record || !['ALCH','AMMO','ARMO','BOOK','INGR','KEYM','LIGH','MISC','SCRL','SLGM','WEAP'].includes(String(record.record.type))) return null;
    return hit;
  }
  function reward(actor,pid,cmd,e,member,query,count) {
    if (!member || (e.state !== 'closed' && e.state !== 'open') || e.when>Date.now()) return 'That signup cannot receive a reward.';
    if (member.reward && member.reward.state === 'paid') return 'This event reward was already given.';
    if(pid===member.pid)return 'Another staff member must give your reward.';
    var found=g.__thornswoodStaff.find('#'+member.pid);
    var target=found&&found.actorId;
    if (!target || pidOf(target)!==member.pid) return 'The signed-up character must be online to receive their item.';
    if (!member.reward) {
      var item = rewardItem(query);
      if (!item || !Number.isInteger(count) || count<1 || count>1000) return 'Choose an exact item and a whole count from 1 to 1000.';
      member.reward={desc:item.desc,name:item.name,count:count,by:pid,state:'pending'};
      e.revision++;
      var draft=copy(store); draft.events[draft.events.findIndex(function(x){return x.id===e.id;})]=e;
      if (!save(draft)) return error;
    }
    var row=member.reward, prior=mp.get(target,RECEIPT);
    if (prior != null && (!Array.isArray(prior) || prior.some(function(id){return !validId(id);}) || new Set(prior).size!==prior.length)) return 'The character reward history cannot be verified.';
    var previous=prior || [];
    if (mp.getSavedInventoryReceipt(target)!==mp.getInventoryReceipt(target)) return 'The character pack is still saving. Try again.';
    if (!previous.includes(e.id)) {
      if (previous.length >= 480) return 'The character reward history is full. Contact staff.';
      var result=transfers.commit(target,prior==null?null:prior,previous.concat([e.id]),[{item:row.desc,count:row.count}],function(){return me(actor,pid,cmd)&&isStaff(pid)&&pidOf(target)===member.pid;});
      if (!result.ok) return 'The reward could not be confirmed. Try again when the pack has saved.';
      // A successful live change must get its save receipt before the register
      // acknowledges it. On retry, the hidden per-character receipt is authoritative.
      if (mp.getSavedInventoryReceipt(target)!==mp.getInventoryReceipt(target)) return 'The reward is saving. Press again after the pack is saved.';
    }
    row.state='paid'; e.revision++;
    var next=copy(store);next.events[next.events.findIndex(function(x){return x.id===e.id;})]=e;
    if (!save(next)) return error;
    audit('reward',pid,actor,e,member.pid,member.name,{item:row.desc,count:row.count,approvedBy:row.by});
    tell(member.pid,'Staff awarded your event reward: '+row.name+' × '+row.count+'.');
    return 'The event reward has been recorded.';
  }
  function command(actor,pid,cmd) {
    if (!me(actor,pid,cmd)) return;
    viewers[actor]=pid;
    var line=String(cmd.text||'');
    if (line.length>4000 || line.indexOf('/event-v1 ')!==0) return;
    var payload;
    try { payload=JSON.parse(line.slice(10)); }catch(e){return;}
    if (!Array.isArray(payload) || typeof payload[0]!=='string') return;
    var verb=payload[0], staff=isStaff(pid), next=copy(store), e=null, answer='';
    if (verb==='view') {viewers[actor]=pid;show(actor,pid);return;}
    if (error) {tell(pid,error);show(actor,pid);return;}
    if (verb==='create') {
      var title=payload[1],place=payload[2],details=payload[3],when=payload[4],group=payload[5];
      if (group!==undefined&&(!inGroup({group:group},pid,'Events')||typeof payload[6]!=='boolean')) return tell(pid,'Your role may not make events for that group.');
      if (!(group||canHost(pid))||!str(title,70)||!str(place,100)||!str(details,340)||!validDate(when)||when<=Date.now()||when>Date.now()+366*86400000) return tell(pid,'Choose a valid future event, name, meeting place and details.');
      if(next.events.some(function(row){return row.owner===pid&&row.title===title&&row.place===place&&row.details===details&&row.when===when&&['open','pending'].includes(row.state);}))return tell(pid,'That event has already been submitted.');
      if (next.events.filter(function(row){return row.owner===pid&&['pending','open'].includes(row.state);}).length>=10 || next.events.length>=5000) return tell(pid,'The event register has no room for another event.');
      e={id:'e'+crypto.randomBytes(12).toString('hex'),owner:pid,host:actorName(actor),title:title,place:place,details:details,when:when,revision:0,state:staff?'open':'pending',members:[]};
      if (group) {e.group=group;e.only=payload[6];}
      next.events.push(e); answer=staff?'Event published.':'Event sent for staff approval.';
    } else {
      e=next.events.find(function(row){return row.id===payload[1];});
      if (!e || !Number.isSafeInteger(payload[2]) || e.revision!==payload[2]) {tell(pid,'The event has changed. Refresh and try again.');show(actor,pid);return;}
      var member=e.members.find(function(m){return m.pid===pid;});
      if (verb==='signup' && e.state==='open' && (!e.only||staff||inGroup(e,pid)) && e.when>Date.now() && !member && e.members.length<80) {e.members.push({pid:pid,name:actorName(actor),reward:null});answer='You signed up.';}
      else if (verb==='withdraw' && e.state==='open' && member && !member.reward) {e.members=e.members.filter(function(m){return m.pid!==pid;});answer='You withdrew from the event.';}
      else if (verb==='approve' && staff && e.state==='pending' && e.when>Date.now()) {e.state='open';answer='Event approved and published.';}
      else if (verb==='cancel' && (staff || mayCancel(e,pid)) && ['pending','open'].includes(e.state) && !e.members.some(function(m){return !!m.reward;})) {e.state='cancelled';answer='Event cancelled.';}
      else if (verb==='close' && staff && e.state==='open') {e.state='closed';answer='Event closed.';}
      else if (verb==='items' && staff) { var look=g.__thornswoodLookups;var v=makeView(pid);v.items=look&&look.searchThings?look.searchThings(String(payload[3]||'').slice(0,80)).filter(function(row){return !!rewardItem(row.desc);}):[];mp.set(actor,VIEW,v);return; }
      else if (verb==='reward' && staff) {answer=reward(actor,pid,cmd,e,e.members.find(function(m){return m.pid===payload[3];}),payload[4],payload[5]);tell(pid,answer);refresh();return;}
      else {tell(pid,'That event action is unavailable.');show(actor,pid);return;}
      e.revision++;
    }
    if (!save(next)) answer=error;
    else if (staff && !['signup','withdraw'].includes(verb)) audit(verb,pid,actor,e);
    tell(pid,answer);refresh();
  }
  try { mp.makeProperty(RECEIPT,{isVisibleByOwner:false,isVisibleByNeighbors:false,updateOwner:'',updateNeighbor:''}); }catch(e){log('events: hidden reward property: '+e);}
  try { mp.makeProperty(VIEW,{isVisibleByOwner:true,isVisibleByNeighbors:false,updateOwner:
    '(function(){try{var d=ctx.value,st=ctx.state;if(!d||!st||st.thornswoodEventsAt===d.at)return;st.thornswoodEventsAt=d.at;ctx.sp.browser.executeJavaScript("if(window.thornswoodMenu)window.thornswoodMenu.setEvents("+JSON.stringify(d)+")");}catch(e){ctx.sp.printConsole("Event view delivery failed: "+e);}})();',updateNeighbor:''}); }catch(e){log('events: view property: '+e);}
  if (g.__thornswoodEvents && g.__thornswoodEvents.shutdown) g.__thornswoodEvents.shutdown();
  load();
  if (typeof g.__thornswoodRelease==='function') g.__thornswoodRelease('events',function(who){
    if(error)return {saved:false,counts:{}};
    var next=copy(store),counts={events:0,signups:0,attributions:0};
    next.events=next.events.filter(function(e){
      if(who.profile(e.owner)){counts.events++;return false;}
      var before=e.members.length;e.members=e.members.filter(function(m){return !who.profile(m.pid);});
      counts.signups+=before-e.members.length;
      if(before!==e.members.length)e.revision++;
      e.members.forEach(function(m){if(m.reward&&who.profile(m.reward.by)){m.reward.by=0;counts.attributions++;e.revision++;}});
      return true;
    });
    return {saved:JSON.stringify(next)===JSON.stringify(store)||save(next),counts:counts};
  });
  g.__thornswoodEvents={command:command,view:makeView,refresh:refresh,shutdown:function(){transfers.shutdown();}};
})();
// ==== end thornswood events register ====
