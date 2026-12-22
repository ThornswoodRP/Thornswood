// ==== realm combat rules ====
(function () {
  'use strict';
  var g = globalThis;
  var fields = [
    ['playerToPlayer','Character to character damage'], ['playerToNpc','Character to NPC damage'],
    ['npcToPlayer','NPC to character damage'], ['sneakAttack','Additional sneak damage factor']
  ];
  var defaults = Object.fromEntries(fields.map(function (row) { return [row[0],100]; }));
  var current = {version:1,revision:0,values:Object.assign({},defaults)}, error = '', initialized = false;
  function ready() {
    return 'getCombatRuleOverrides' in mp && 'setCombatRuleOverrides' in mp &&
      typeof mp.getCombatRuleOverrides === 'function' && typeof mp.setCombatRuleOverrides === 'function';
  }
  function valid(values) {
    return !!values && typeof values === 'object' && !Array.isArray(values) && Object.keys(values).length === fields.length &&
      fields.every(function (f) { var n=values[f[0]]; return typeof n === 'number' && Number.isFinite(n) && n>=0 && n<=1000; });
  }
  function permitted(pid) {
    var policy=g.__thornswoodStaffPermissions,roles=g.__thornswoodCommandRoles;
    return policy?policy.allows(pid,'rules','admin'):!!(roles&&roles.admin&&roles.admin(pid));
  }
  function file() { return require('path').join((mp.getServerSettings()||{}).privDir||'private','combat-rules.json'); }
  function apply(values) {
    if (mp.setCombatRuleOverrides(values) === false) throw new Error('Native combat rule replacement refused');
  }
  function initialize() {
    if (initialized || !ready()) return;
    initialized=true;
    try {
      var stored;
      try { stored=JSON.parse(require('fs').readFileSync(file(),'utf8')); }
      catch (e) { if(e.code!=='ENOENT')throw e;stored=current; }
      if (!stored || stored.version!==1 || !Number.isSafeInteger(stored.revision) || stored.revision<0 || !valid(stored.values))
        throw new Error('Invalid combat rules');
      apply(stored.values);current=stored;
    } catch(e) { error='Combat rules could not be loaded. Saving is disabled.';console.log(error,String(e)); }
  }
  function view(pid) {
    if(!permitted(pid)||!ready())return null;
    initialize();
    try {
      var values=mp.getCombatRuleOverrides();
      if(!valid(values))throw new Error('Invalid native values');
      return {revision:current.revision,error:error, fields:fields.map(function(f){return {key:f[0],label:f[1],value:values[f[0]],def:defaults[f[0]]};})};
    } catch(e) { console.log('Could not read realm combat rules',String(e));return null; }
  }
  function save(pid,me,revision,edits) {
    if(!permitted(pid)||!ready())return {ok:false,why:'Combat settings unavailable.'};
    initialize();
    if(error)return {ok:false,why:error};
    if(revision!==current.revision)return {ok:false,why:'Combat settings changed. Refresh first.'};
    if(!edits||typeof edits!=='object'||Array.isArray(edits)||Object.keys(edits).some(k=>!Object.prototype.hasOwnProperty.call(defaults,k)))
      return {ok:false,why:'Unknown combat setting.'};
    var nextValues=Object.assign({},current.values,edits);
    if(!valid(nextValues))return {ok:false,why:'Combat percentages must be from 0 to 1000.'};
    var keys=Object.keys(edits).filter(k=>nextValues[k]!==current.values[k]);
    if(!keys.length)return {ok:true};
    var staff=g.__thornswoodStaff;
    if(!staff||typeof staff.record!=='function'||!permitted(pid))return {ok:false,why:'Staff audit unavailable.'};
    var next={version:1,revision:current.revision+1,values:nextValues};
    try { apply(nextValues); }
    catch(e){ console.log('Native combat rule change failed',String(e));return {ok:false,why:'The engine refused the change.'}; }
    try { mp.writeFileWhole(file(),JSON.stringify(next,null,2)); }
    catch(e){
      console.log('Combat rule save failed',String(e));
      try { apply(current.values); } catch(rollback){error='Combat settings rollback failed. Saving is disabled.';console.log(error,String(rollback));}
      return {ok:false,why:error||'Combat settings could not be saved.'};
    }
    var old=current;current=next;
    keys.forEach(function(k){try{staff.record('settings',pid,me,0,'',k+': '+old.values[k]+' to '+nextValues[k],0,{tab:'combat-rules',revision:next.revision});}catch(e){console.log('Combat settings audit failed',String(e));}});
    return {ok:true};
  }
  initialize();
  g.__thornswoodCombatRules={view:view,save:save};
})();
// ==== end realm combat rules ====
