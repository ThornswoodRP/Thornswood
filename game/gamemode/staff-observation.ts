// ==== thornswood staff observation authority ====
(function(){
  'use strict';
  var g=globalThis,active=Object.create(null),MAX_SESSIONS=8;
  function pass(pid){var seen=g.__thornswoodPassSeen;return seen&&seen.passes&&seen.passes[pid];}
  function authority(pid,actor){
    var staff=g.__thornswoodStaff,roles=g.__thornswoodCommandRoles;
    return staff&&roles&&typeof roles.staff==='function'&&roles.staff(pid)&&
      mp.get(0,'onlinePlayers').indexOf(actor)>=0&&Number(mp.get(actor,'profileId'))===pid&&mp.get(actor,'isDead')===false&&
      pass(pid)&&Number(pass(pid).x)>Date.now();
  }
  function audit(row,action,reason){
    g.__thornswoodStaff.record(action,row.pid,row.name,row.targetPid,row.targetName,reason,0,{observation:true});
  }
  function end(actor,why){
    var row=active[actor];if(!row)return false;
    delete active[actor];
    try{mp.endObservation(Number(actor));}catch(e){log('Staff observation close failed: '+e);}
    try{audit(row,'spectate-end',why);}catch(e){log('Staff observation end audit failed: '+e);}
    return true;
  }
  function start(cmd,pid,actor,targetPid){
    var staff=g.__thornswoodStaff;
    var denial=staff&&staff.authorizeTool&&staff.authorizeTool(cmd,pid,actor,'staff');
    if(!staff||!staff.authorizeTool||denial)return denial||'Your staff authority could not be checked.';
    // The detached client renderer is a real required dependency. Until it
    // registers server capability there is no public command or camera action.
    if(!g.__thornswoodObservationRendererReady||typeof mp.beginObservation!=='function'||typeof mp.renewObservation!=='function'||typeof mp.endObservation!=='function')return 'Observation rendering is not available on this build.';
    if(!Number.isSafeInteger(targetPid)||targetPid<=0||targetPid===pid)return 'Choose another exact character number.';
    if(active[actor])return 'End the current observation first.';
    if(Object.keys(active).length>=MAX_SESSIONS)return 'Observation is at capacity.';
    try{
      if(!authority(pid,actor))return 'Your observation authority has expired.';
      var targets=Array.from(new Set(mp.get(0,'onlinePlayers').filter(function(id){return Number(mp.get(id,'profileId'))===targetPid;})));
      if(targets.length!==1)return 'That exact character is not uniquely online.';
      var target=targets[0],tools=g.__thornswoodStaffTools;
      if(mp.get(target,'isDead')!==false||(tools&&tools.isInvisible&&tools.isInvisible(target)))return 'That character is unavailable for observation.';
      var row={pid:pid,name:staff.nameOf(actor),targetPid:targetPid,targetName:staff.nameOf(target),target:target,
        life:mp.getActorRuntimeIdentity(actor),targetLife:mp.getActorRuntimeIdentity(target)};
      if(!row.life||!row.targetLife)return 'The current character identities are unavailable.';
      if(mp.beginObservation(actor,target)!==true)return 'The observation transport refused this session.';
      active[actor]=row;
      try{audit(row,'spectate-start','Read-only observation of exact character.');}
      catch(e){end(actor,'Start audit failed.');return 'Observation could not be audited.';}
      return '';
    }catch(e){log('Staff observation start failed: '+e);if(active[actor])end(actor,'Start failed.');return 'Observation could not begin.';}
  }
  function tick(){
    Object.keys(active).forEach(function(key){
      var actor=Number(key),row=active[key];
      try{
        var tools=g.__thornswoodStaffTools;
        if(!g.__thornswoodObservationRendererReady||!authority(row.pid,actor)||mp.getActorRuntimeIdentity(actor)!==row.life||
          mp.get(0,'onlinePlayers').indexOf(row.target)<0||Number(mp.get(row.target,'profileId'))!==row.targetPid||
          mp.getActorRuntimeIdentity(row.target)!==row.targetLife||mp.get(row.target,'isDead')!==false||
          (tools&&tools.isInvisible&&tools.isInvisible(row.target))||mp.renewObservation(actor,row.target)!==true){
          end(actor,'Authority, target or observation lease ended.');
        }
      }catch(e){log('Staff observation lease failed: '+e);end(actor,'Authority could not be verified.');}
    });
  }
  function shutdown(){Object.keys(active).forEach(function(id){end(Number(id),'The gamemode reloaded.');});}
  if(g.__thornswoodObservation){g.__thornswoodObservation.shutdown();}
  if(g.__thornswoodObservationTimer)clearInterval(g.__thornswoodObservationTimer);
  g.__thornswoodObservation={start:start,end:end,tick:tick,shutdown:shutdown};
  g.__thornswoodObservationTimer=setInterval(guard('staff observation lease',tick),1000);
})();
// ==== end thornswood staff observation authority ====
