// ==== staff Dev restart requests ====
(function(){
  'use strict';
  var g=globalThis;
  function paths(){var cfg=mp.getServerSettings()||{};return {realm:String(cfg.thornswoodServer||'').toLowerCase(),dir:cfg.privDir||'private'};}
  function allowed(pid){var policy=g.__thornswoodStaffPermissions;return paths().realm==='dev'&&!!(policy&&policy.council(pid));}
  function file(name){return require('path').join(paths().dir,'staff-restart-'+name+'.json');}
  function read(name){try{return JSON.parse(require('fs').readFileSync(file(name),'utf8'));}catch(e){if(e.code==='ENOENT')return null;console.log('Staff restart '+name+' could not be read',String(e));return {unreadable:true};}}
  function ready(){var cap=read('capability');return !!(cap&&cap.version===1&&Number.isFinite(cap.at)&&Math.abs(Date.now()-cap.at)<120000);}
  function view(pid){
    if(!allowed(pid))return null;
    var request=read('request'), receipt=read('receipt');
    if((request&&request.unreadable)||(receipt&&receipt.unreadable))return {ready:false,receipt:{state:'error',message:'The box restart record could not be read.',at:Date.now()}};
    var pending=request&&(!receipt||receipt.id!==request.id)?{id:request.id,state:'queued',message:'Awaiting box receipt.',at:request.at}:receipt;
    return {ready:ready(),receipt:pending||null};
  }
  function queue(pid,actor,cmd,seconds,why){
    var staff=g.__thornswoodStaff;
    if(!allowed(pid)||!staff||!staff.record||!staff.unproven||staff.unproven(cmd,pid)||!Number.isInteger(actor)||actor<=0||mp.get(0,'onlinePlayers').indexOf(actor)<0||Number(mp.get(actor,'profileId'))!==pid)return {ok:false,why:'Council restart access unavailable.'};
    if(!ready())return {ok:false,why:'The box is not ready to accept a restart.'};
    if(!Number.isInteger(seconds)||seconds<60||seconds>1800||typeof why!=='string'||!why.trim()||why.length>100||/[\x00-\x1f\x7f]/.test(why))return {ok:false,why:'Enter 1 to 30 minutes and a reason up to 100 characters.'};
    var pending=read('request'),receipt=read('receipt');
    if(pending||(receipt&&(receipt.unreadable||['countdown','restarting'].indexOf(receipt.state)>=0)))return {ok:false,why:'A restart already has a request or countdown.'};
    var id=require('crypto').randomBytes(16).toString('hex');
    try{
      staff.record('settings',pid,staff.nameOf(actor),0,'','Requested a Dev restart in '+seconds+' seconds: '+why,0,{tab:'restart',id:id});
      mp.writeFileWhole(file('request'),JSON.stringify({id:id,realm:'dev',at:Date.now(),seconds:seconds,why:why,by:pid}));
    }catch(e){console.log('Staff restart request could not be saved',String(e));return {ok:false,why:'Could not keep the restart request.'};}
    return {ok:true,id:id};
  }
  g.__thornswoodStaffRestart={view:view,queue:queue};
})();
// ==== end staff Dev restart requests ====
