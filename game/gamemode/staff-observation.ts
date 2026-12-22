// ==== thornswood staff observation authority ====
(function(){
  'use strict';
  var g=globalThis,active=Object.create(null),closing=Object.create(null),MAX_SESSIONS=8;
  function pass(pid){var seen=g.__thornswoodPassSeen;return seen&&seen.passes&&seen.passes[pid];}
  function unavailable(pid,actor){
    var staff=g.__thornswoodStaff,hurt=g.__thornswoodHurt;
    var injury=hurt&&hurt.read&&hurt.read(actor);
    var dead=staff&&staff.pkNow&&staff.pkNow(Date.now());
    return !!((injury&&injury.down)||(dead&&dead[pid]));
  }
  function authority(pid,actor){
    var staff=g.__thornswoodStaff,roles=g.__thornswoodCommandRoles;
    var policy=g.__thornswoodStaffPermissions;
    return staff&&roles&&typeof roles.staff==='function'&&roles.staff(pid)&&
      (!policy||policy.allows(pid,'visibility','staff'))&&
      mp.get(0,'onlinePlayers').indexOf(actor)>=0&&Number(mp.get(actor,'profileId'))===pid&&mp.get(actor,'isDead')===false&&!unavailable(pid,actor)&&
      pass(pid)&&Number(pass(pid).x)>Date.now();
  }
  function audit(row,action,reason){
    g.__thornswoodStaff.record(action,row.pid,row.name,row.targetPid,row.targetName,reason,0,{observation:true});
  }
  function end(actor,why){
    var row=active[actor];if(!row)return false;
    delete active[actor];
    if(row.detached)closing[actor]=true;
    try{mp.endObservation(Number(actor));}catch(e){log('Staff observation close failed: '+e);}
    try{audit(row,'spectate-end',why);}catch(e){log('Staff observation end audit failed: '+e);}
    return true;
  }
  function start(cmd,pid,actor,targetPid){
    var staff=g.__thornswoodStaff;
    var denial=staff&&staff.authorizeTool&&staff.authorizeTool(cmd,pid,actor,'staff');
    if(!staff||!staff.authorizeTool||denial)return denial||'Your staff authority could not be checked.';
    if(!ready())return 'Observation rendering is not available on this build.';
    if(!Number.isSafeInteger(targetPid)||targetPid<=0||targetPid===pid)return 'Choose another exact character number.';
    if(isActive(actor))return 'End the current observation first.';
    if(Object.keys(active).length>=MAX_SESSIONS)return 'Observation is at capacity.';
    try{
      if(!authority(pid,actor))return 'Your observation authority has expired.';
      var targets=Array.from(new Set(mp.get(0,'onlinePlayers').filter(function(id){return Number(mp.get(id,'profileId'))===targetPid;})));
      if(targets.length!==1)return 'That exact character is not uniquely online.';
      var target=targets[0],tools=g.__thornswoodStaffTools;
      var detached=detachedReady();
      if(!detached&&mp.get(actor,'worldOrCellDesc')!==mp.get(target,'worldOrCellDesc'))return 'Spectate currently requires a character in your loaded scene.';
      if(mp.get(target,'isDead')!==false||unavailable(targetPid,target)||(tools&&tools.isInvisible&&tools.isInvisible(target)))return 'That character is unavailable for observation.';
      var row={pid:pid,name:staff.nameOf(actor),targetPid:targetPid,targetName:staff.nameOf(target),target:target,
        life:mp.getActorRuntimeIdentity(actor),targetLife:mp.getActorRuntimeIdentity(target),detached:detached};
      if(!row.life||!row.targetLife)return 'The current character identities are unavailable.';
      if(mp.beginObservation(actor,target,detached)!==true)return 'That character is unavailable for observation.';
      active[actor]=row;
      try{audit(row,'spectate-start','Read-only observation of exact character.');}
      catch(e){end(actor,'Start audit failed.');return 'Observation could not be audited.';}
      return '';
    }catch(e){log('Staff observation start failed: '+e);if(active[actor])end(actor,'Start failed.');return 'Observation could not begin.';}
  }
  function tick(){
    Object.keys(closing).forEach(function(id){isActive(Number(id));});
    Object.keys(active).forEach(function(key){
      var actor=Number(key),row=active[key];
      try{
        var tools=g.__thornswoodStaffTools;
        if(!ready()||!authority(row.pid,actor)||mp.getActorRuntimeIdentity(actor)!==row.life||
          mp.get(0,'onlinePlayers').indexOf(row.target)<0||Number(mp.get(row.target,'profileId'))!==row.targetPid||
          mp.getActorRuntimeIdentity(row.target)!==row.targetLife||mp.get(row.target,'isDead')!==false||unavailable(row.targetPid,row.target)||
          (tools&&tools.isInvisible&&tools.isInvisible(row.target))||mp.renewObservation(actor,row.target)!==true){
          end(actor,'Authority, target or observation lease ended.');
        }
      }catch(e){log('Staff observation lease failed: '+e);end(actor,'Authority could not be verified.');}
    });
  }
  function detachedReady(){return ready()&&typeof mp.supportsDetachedObservation==='function'&&mp.supportsDetachedObservation()===true&&typeof mp.isObservationActive==='function';}
  function ready(){return typeof mp.beginObservation==='function'&&typeof mp.renewObservation==='function'&&typeof mp.endObservation==='function';}
  function command(cmd,word,parts,pid,actor){
    var staff=g.__thornswoodStaff;
    if(parts.length!==2||!/^#[1-9][0-9]*$/.test(String(parts[1]))){staff.tell(pid,'Usage: /spectate #character');return true;}
    var failed=start(cmd,pid,actor,Number(String(parts[1]).slice(1)));
    if(failed)staff.tell(pid,failed);
    return true;
  }
  function isActive(actor){
    if(active[actor])return true;
    if(!closing[actor])return false;
    try {if(detachedReady()&&mp.isObservationActive(actor))return true;}
    catch(e){log('Staff observation restoration check failed: '+e);return true;}
    delete closing[actor];
    return false;
  }
  function shutdown(){Object.keys(active).forEach(function(id){end(Number(id),'The gamemode reloaded.');});return closing;}
  if(g.__thornswoodObservation){closing=g.__thornswoodObservation.shutdown()||closing;}
  if(g.__thornswoodObservationTimer)clearInterval(g.__thornswoodObservationTimer);
  g.__thornswoodObservation={start:start,end:end,tick:tick,shutdown:shutdown,ready:ready,detachedReady:detachedReady,active:isActive};
  if(ready()&&g.__thornswoodCommandTools)g.__thornswoodCommandTools.register('loaded-observation',{
    command:command,
    help:[{word:'/spectate',role:'staff',syntax:'/spectate #character',text:'Watch an online character. Close the staff menu to end observation.'}]
  });
  g.__thornswoodObservationTimer=setInterval(guard('staff observation lease',tick),1000);
})();
// ==== end thornswood staff observation authority ====
