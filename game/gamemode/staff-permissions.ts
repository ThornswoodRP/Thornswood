// ==== thornswood staff permissions ====
(function () {
  'use strict';
  var g = globalThis;
  var fields = [
    ['online','Online, staff view','staff'], ['movement','Go to, bring, freeze','staff'],
    ['visibility','Spectate, invisible','playtester'], ['kick','Kick','staff'], ['ban','Ban, PK','staff'],
    ['items','Give an item','playtester'], ['claims','Claims','staff'], ['progression','Progression','staff'],
    ['reports','Reports','staff'], ['record','Staff record','staff'], ['trade','Trade log','admin'],
    ['rules','Rules and Economy','staff'], ['world','World','staff'], ['quests','Quests and events','staff'],
    ['health','Server health','council']
  ];
  var tiers = {member:0,playtester:1,staff:2,admin:3,council:4};
  var known = Object.create(null);
  fields.forEach(function (f) { known[f[0]] = f; });
  var commandKeys = {
    '/give':'items','/spawn':'world','/spawnat':'world','/despawn':'world','/killall':'world',
    '/testroom':'movement','/tp':'movement','/goto':'movement','/to':'movement','/tpto':'movement','/bring':'movement','/where':'movement',
    '/freeze':'movement','/unfreeze':'movement','/fly':'movement','/phase':'movement','/godmode':'movement',
    '/invisible':'visibility','/spectate':'visibility','/kick':'kick','/watchtrade':'trade',
    '/ban':'ban','/unban':'ban','/banaccount':'ban','/unbanaccount':'ban','/pk':'ban','/unpk':'ban',
    '/banish':'ban','/unbanish':'ban',
    '/warn':'reports','/silence':'reports','/unsilence':'reports','/note':'record',
    '/unclaim':'claims','/heal':'progression','/hurt':'progression','/repairgear':'progression',
    '/setneeds':'progression','/cleareffects':'progression','/rankup':'progression','/setclass':'progression',
    '/setprofession':'progression','/resetprogression':'progression','/rename':'progression','/inspect':'online',
    '/questsettings':'quests','/staffquests':'quests','/staffguild':'rules'
  };
  function own(o,k) { return !!o && Object.prototype.hasOwnProperty.call(o,k); }
  function object(o) { return !!o && typeof o==='object' && !Array.isArray(o); }
  function log(...args) { console.log('[staff permissions]',...args); }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function path() {
    var s=mp.getServerSettings()||{};
    return require('path').join(s.privDir||'private','staff-permissions.json');
  }
  var doc={version:1,revision:0,overrides:{}}, error='';
  function validName(name) {return typeof name==='string' && /^(?!__proto__$|constructor$|prototype$)[^\u0000-\u001f]{1,100}$/.test(name);}
  function validate(saved) {
    return object(saved)&&saved.version===1&&Number.isSafeInteger(saved.revision)&&saved.revision>=0&&object(saved.overrides)&&
      (!own(saved,'lastCopy')||(object(saved.lastCopy)&&typeof saved.lastCopy.id==='string'&&saved.lastCopy.ok===true&&Number.isSafeInteger(saved.lastCopy.revision)&&saved.lastCopy.revision<=saved.revision))&&
      Object.keys(saved.overrides).length<=100&&Object.keys(saved.overrides).every(function(name) {
        var row=saved.overrides[name];
        return validName(name)&&object(row)&&Object.keys(row).every(k=>own(known,k)&&typeof row[k]==='boolean');
      });
  }
  try {
    var saved=JSON.parse(require('fs').readFileSync(path(),'utf8').replace(/^\uFEFF/,''));
    if(!validate(saved))throw Error('permission file has an invalid shape');
    doc=saved;
  }catch(e){if(e.code!=='ENOENT'){error='The permission file could not be read.';log(error,String(e));}}
  function catalog() {
    return typeof g.__thornswoodRoleCatalog==='function'?g.__thornswoodRoleCatalog():[];
  }
  function fresh(pid) {return typeof g.__thornswoodPermissionRoleFacts==='function'?g.__thornswoodPermissionRoleFacts(pid):null;}
  function council(pid) {
    var facts=fresh(pid);
    return !!(facts&&facts.roles.some(name=>catalog().some(r=>r.name===name&&r.council)));
  }
  function emergency(pid, tier) {
    var config=mp.getServerSettings()||{};
    var has=name=>Array.isArray(config[name])&&config[name].some(n=>Number(n)===Number(pid));
    return tier!=='council'&&(has('thornswoodAdmins')||(tier!=='admin'&&has('thornswoodDevs')))||
      (tier==='playtester'&&has('thornswoodPlaytesters'));
  }
  function legacy(pid,tier) {
    if(tier==='council')return !!(g.__thornswoodIsCouncil&&g.__thornswoodIsCouncil(pid));
    var roles=g.__thornswoodCommandRoles;
    return !!(roles&&typeof roles[tier]==='function'&&roles[tier](pid));
  }
  // A saved choice on the Roles page is the field at its own tier, the same
  // thing its default is (#11010): allowed opens the field where its tier
  // asks, never the admin-only parts a caller asks of it above that, which
  // still go by the role's tier. Not allowed closes every part of it.
  function roleAllows(role,key,tier) {
    if(role.council)return true;
    if(own(doc.overrides,role.name)&&own(doc.overrides[role.name],key)) {
      if(!doc.overrides[role.name][key])return false;
      if(tiers[tier]<=tiers[known[key][2]])return true;
    }
    return tiers[role.tier]>=tiers[tier];
  }
  function allows(pid,key,tier) {
    if(!own(known,key))return false;
    tier=tier||known[key][2];
    try {
      if(typeof g.__thornswoodPassTrusts==='function'&&!g.__thornswoodPassTrusts(pid))return false;
      if(emergency(pid,tier)&&legacy(pid,tier))return true;
      if(error)return false;
      var facts=fresh(pid), roles=catalog();
      if(facts&&roles.length) {
        var held=roles.filter(r=>facts.roles.indexOf(r.name)!==-1);
        if(held.some(r=>roleAllows(r,key,tier)))return true;
        return false;
      }
      // Legacy deployment with no policy retains the former tier rules. Once
      // edited, unavailable membership cannot grant a revoked permission.
      return !roles.length && doc.revision===0 && legacy(pid,tier);
    }catch(e){log('permission lookup failed',String(e));return false;}
  }
  // Everything allows(pid, ...) answers from, as one string: the same string
  // is the same rights (#10369).
  function mark(pid) {
    var facts=fresh(pid), roles=catalog(), legacyTiers=['playtester','staff','admin'];
    var trusted=typeof g.__thornswoodPassTrusts!=='function'||!!g.__thornswoodPassTrusts(pid);
    return JSON.stringify([trusted,error,doc.revision,roles.length>0,
      facts&&roles.filter(r=>facts.roles.indexOf(r.name)!==-1).map(r=>[r.name,r.tier,!!r.council]),
      legacyTiers.map(t=>[emergency(pid,t),legacy(pid,t)])]);
  }
  function canStaff(pid) {
    return fields.some(f=>allows(pid,f[0],'staff'))||council(pid);
  }
  function defaults(role,key) {return role.council||tiers[role.tier]>=tiers[known[key][2]];}
  function view(pid) {
    if(!council(pid))return null;
    return {revision:doc.revision,error:error,roles:catalog(),fields:fields.map(f=>({key:f[0],label:f[1]})),defaults:Object.fromEntries(catalog().map(r=>[r.name,Object.fromEntries(fields.map(f=>[f[0],defaults(r,f[0])]))])),overrides:clone(doc.overrides)};
  }
  function siteActive() { return !!(error||doc.revision||catalog().length); }
  function snapshot() {
    var roles=catalog();
    if(error||(!roles.length&&doc.revision>0))return {version:0};
    if(!roles.length)return null;
    return {version:1,revision:doc.revision,overrides:clone(doc.overrides),roles:roles};
  }
  function save(pid,revision,edits) {
    if(!council(pid)||error)return {ok:false,why:'Staff permissions are unavailable.'};
    if(revision!==doc.revision)return {ok:false,why:'Permissions changed. Refresh and try again.'};
    if(!Array.isArray(edits)||!edits.length||edits.length>1500)return {ok:false,why:'Invalid permission changes.'};
    var roles=catalog(), next=clone(doc), changes=[], seen=new Set();
    for(var edit of edits) {
      if(!Array.isArray(edit)||edit.length!==3)return {ok:false,why:'Invalid permission change.'};
      var [name,key,value]=edit, role=roles.find(r=>r.name===name), id=JSON.stringify([name,key]);
      if(!role||role.council||!own(known,key)||(value!==null&&typeof value!=='boolean')||seen.has(id))return {ok:false,why:'Invalid role or permission.'};
      seen.add(id);
      var previous=own(next.overrides,name)&&own(next.overrides[name],key)?next.overrides[name][key]:null;
      if(previous===value)continue;
      if(value===null) {
        if(own(next.overrides,name)){delete next.overrides[name][key];if(!Object.keys(next.overrides[name]).length)delete next.overrides[name];}
      }else{
        if(!own(next.overrides,name))next.overrides[name]={};
        next.overrides[name][key]=value;
      }
      changes.push(name+' / '+key+': '+String(previous)+' to '+String(value));
    }
    if(!changes.length)return {ok:true};
    next.revision++;
    if(!validate(next))return {ok:false,why:'Too many role changes.'};
    if(!council(pid))return {ok:false,why:'Council membership changed.'};
    try {mp.writeFileWhole(path(),JSON.stringify(next,null,2));}
    catch(e){log('permission write failed',String(e));return {ok:false,why:'The server could not save the permissions.'};}
    doc=next;
    var staff=g.__thornswoodStaff;
    if(staff&&staff.record)changes.forEach(change=>{try{staff.record('settings',pid,staff.nameOf(staff.actorFor(pid)),0,'',change,0,{tab:'roles',revision:doc.revision});}catch(e){log('could not audit saved change',change,String(e));}});
    return {ok:true};
  }
  function realm() {
    try{return String((mp.getServerSettings()||{}).thornswoodServer||'main').toLowerCase();}
    catch(e){return '';}
  }
  function accountCouncil(account) {
    var facts=g.__thornswoodPermissionAccountFacts&&g.__thornswoodPermissionAccountFacts(account);
    return !!(facts&&catalog().some(role=>role.council&&facts.roles.includes(role.name)));
  }
  function sameOverrides(a,b) {
    var canon=value=>JSON.stringify(Object.keys(value).sort().map(name=>[name,Object.keys(value[name]).sort().map(key=>[key,value[name][key]])]));
    return canon(a)===canon(b);
  }
  function copyFromDev(request) {
    request=request||{};
    var id=String(request.id||'');
    var receipt=(ok,why)=>({id:id,ok:ok,revision:doc.revision,why:why||''});
    if(realm()!=='main'||error||!catalog().length||!/^[a-zA-Z0-9_-]{8,100}$/.test(id))return receipt(false,'Main permission authority is unavailable.');
    if(doc.lastCopy&&doc.lastCopy.id===id)return clone(doc.lastCopy);
    if(!Number.isSafeInteger(request.expiresAt)||request.expiresAt<=Date.now()||!Number.isSafeInteger(request.sourceRevision)||request.sourceRevision<0||
      !Number.isSafeInteger(request.expectedRevision)||request.expectedRevision!==doc.revision||!/^\d{5,25}$/.test(String(request.byId||'')))return receipt(false,'The request expired or Main permissions changed.');
    if(!accountCouncil(request.byId))return receipt(false,'The requester no longer has verified Council access.');
    var next={version:1,revision:doc.revision,overrides:request.overrides};
    if(!validate(next))return receipt(false,'The copied permissions are invalid.');
    // The Council column is always immutable; a historic row for a removed
    // role has no effect until the same configured role is present again.
    if(catalog().some(role=>role.council&&own(next.overrides,role.name)))return receipt(false,'The request includes an immutable Council role.');
    next.overrides=clone(next.overrides);
    if(!sameOverrides(doc.overrides,next.overrides))next.revision++;
    next.lastCopy={id:id,ok:true,revision:next.revision,why:''};
    try{mp.writeFileWhole(path(),JSON.stringify(next,null,2));}
    catch(e){log('copy write failed',String(e));return receipt(false,'The server could not persist the copy.');}
    doc=next;
    var staff=g.__thornswoodStaff;
    if(staff&&staff.record)try{staff.record('settings',0,'Council',0,'','Copied Dev role permissions to Main',0,{byId:request.byId,sourceRevision:request.sourceRevision,revision:doc.revision,copyId:id});}
    catch(e){log('could not audit permission copy',id,String(e));}
    return clone(next.lastCopy);
  }
  function requestCopy(pid,body,done) {
    if(realm()!=='dev'||!council(pid)||error||!g.__thornswoodAskSite)return done('Copy is unavailable.',null);
    g.__thornswoodAskSite('/api/staff/game/role-policy-copy',Object.assign({byProfileId:pid},body),done);
  }
  function forCommand(word,parts) {
    if(word==='/staffworld')return String(parts[1]).toLowerCase()==='npcs'?'rules':'world';
    if(word==='/craftstaff')return ['items','give'].includes(String(parts[1]).toLowerCase())?'items':'progression';
    if(word==='/downstaff')return ['minutes','seconds'].includes(String(parts[1]).toLowerCase())?'rules':'progression';
    return commandKeys[word]||'';
  }
  function siteAllows(account,key,tier) {
    if(!own(known,key)||error)return false;
    var facts=g.__thornswoodPermissionAccountFacts&&g.__thornswoodPermissionAccountFacts(account);
    var roles=catalog();
    if(facts&&roles.length)return roles.some(r=>facts.roles.includes(r.name)&&roleAllows(r,key,tier||known[key][2]));
    if(doc.revision!==0)return false;
    if(roles.length)return false;
    var rank=g.__thornswoodAccountRank&&g.__thornswoodAccountRank(account);
    return tiers[rank]>=tiers[tier||known[key][2]];
  }
  g.__thornswoodStaffPermissions={allows,mark,canStaff,council,accountCouncil,view,snapshot,siteActive,save,forCommand,siteAllows,defaults,realm,copyFromDev,requestCopy,lastCopy:function(){return doc.lastCopy?clone(doc.lastCopy):null;}};
})();
// ==== end thornswood staff permissions ====

