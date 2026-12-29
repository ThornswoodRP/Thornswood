'use strict';
var identityTools=typeof QUEST_TRANSACTIONS!=='undefined'?QUEST_TRANSACTIONS:require('./quest-transactions');
var SPEC=[
  {id:'wolf',hold:'Whiterun',place:'White River Watch',count:1,world:'151f9',refs:{'86a88':'e1672'}},
  {id:'sabre',hold:'Eastmarch',place:'Lost Knife Hideout',count:1,world:'1a337',refs:{'1ce7b':'59397'}},
  {id:'camp',hold:'Whiterun',place:'Halted Stream Camp',count:3,world:'3c',bounds:[14000,18000,16000,22000],
    refs:{'50533':'b623b','50549':'b6fcd','5054a':'1e79f','5054e':'b623b'}},
  {id:'bear',hold:'the Rift',place:'Pinepeak Cavern',count:1,world:'15230',refs:{'19f3e':'1e7a4'}},
  // The lowest tier's skeletons (#8854), at the four places the barrow's draugr stood.
  {id:'barrow',hold:'Falkreath',place:'Bleak Falls Temple',count:1,world:'371de',
    refs:{'1d219':'2d1e0','380b3':'52543','380b5':'524e5','380b7':'524e5'}},
  {id:'giant',hold:'Whiterun',place:'Guldun Rock',count:1,world:'3c',bounds:[71200,74000,-12300,-8500],
    refs:{'664f4':'3053f','bb986':'23aae'}}
];
// Bleak Falls moved one slot to the Sanctum. Earlier Temple kills still
// count toward saved work, but this placement is no longer a live source.
// Bleakwind Basin is an abandoned camp (#9582), so its giants are gone too.
var RETIRED_SOURCES={'380b8:Skyrim.esm':'barrow','33f9f:Skyrim.esm':'giant','33fa3:Skyrim.esm':'giant'};
function own(o,key){return Object.prototype.hasOwnProperty.call(o,key);}
function object(o){return !!o && typeof o==='object' && !Array.isArray(o);}
function copy(o){return JSON.parse(JSON.stringify(o));}
function generation(n){return Number.isSafeInteger(n) && n>=0;}
function point(p){return Array.isArray(p) && p.length===3 && p.every(Number.isFinite);}
function speciesOf(race) {
  if(typeof race!=='string')return '';
  var lower=race.toLowerCase();
  if(lower.indexOf('sabre')>=0)return 'sabre-cat';
  return lower.replace(/race$/,'');
}
var SPECIES={wolf:'wolf',sabre:'sabre-cat',bear:'bear',barrow:'skeleton',giant:'giant'};
var BANDITS={'50533':'imperial','50549':'imperial','5054a':'breton','5054e':'imperial'};
var PLAYABLE_SPECIES=new Set(['argonian','breton','darkelf','highelf','imperial','khajiit','nord','orc','redguard','woodelf']);
// A leveled placement keeps its authored parent for saved work, while the
// installed Last plugin replaces the base with the draw the native actor uses.
function sourceBase(kept,leveledBases,authored) {
  var chosen=kept[1];
  if (chosen===authored) return chosen;
  if (leveledBases && own(leveledBases,kept[0]) && leveledBases[kept[0]]===authored &&
      typeof chosen==='string' && /^[0-9a-f]+:[^:]+$/i.test(chosen)) return chosen;
  return null;
}
function createKillContracts(deps) {
  var mp=deps.mp, sources={},byId={},rows=[];
  var expanded=deps.expandedRows===undefined ? [] : copy(deps.expandedRows);
  if(!Array.isArray(expanded) || expanded.length>11)throw new Error('Invalid expanded kill source catalogue');
  if(!deps.population || !Array.isArray(deps.population.keep))throw new Error('Kill source catalogue is unavailable.');
  var leveledBases=deps.population.leveledBases;
  SPEC.forEach(function(spec){
    var row={id:spec.id,hold:spec.hold,place:spec.place,count:spec.count,world:spec.world+':Skyrim.esm',
      bounds:spec.bounds,refs:[]};
    Object.keys(spec.refs).forEach(function(local){
      var ref=local+':Skyrim.esm',base=spec.refs[local]+':Skyrim.esm';
      var matches=deps.population.keep.filter(function(r){return r[0]===ref;});
      var kept=matches[0];
      var liveBase=kept && sourceBase(kept,leveledBases,base);
      var species=kept && kept[12];
      var speciesMatches=spec.id==='camp' && liveBase!==base
        ? PLAYABLE_SPECIES.has(species) : species===(spec.id==='camp'?BANDITS[local]:SPECIES[spec.id]);
      if(matches.length!==1 || !liveBase || kept[2]!==row.world || !point(kept[3]) ||
          !Number.isFinite(kept[4]) || kept[4]<=0 || !speciesMatches ||
          spec.id==='camp' && kept[6]!=='enemy')throw new Error('Kill source disagrees with the kept cast: '+ref);
      sources[ref]={row:row,base:liveBase,species:species,role:spec.id==='camp'?'bandit':species,
        pos:kept[3].slice(),leash:kept[4]};row.refs.push(ref);if(!row.position)row.position=kept[3].slice();
    });
    byId[row.id]=row;rows.push(row);
  });
  expanded.forEach(function(spec){
    if(!object(spec) || typeof spec.id!=='string' || !/^q-[a-z0-9-]{1,46}$/.test(spec.id) || own(byId,spec.id) ||
        spec.kind!=='kill' || !object(spec.merchant) || typeof spec.merchant.hold!=='string' ||
        !Array.isArray(spec.targets) || spec.targets.length<1 || spec.targets.length>8 || !spec.targets.every(object) ||
        !Number.isInteger(spec.count) || spec.count<1 || spec.count>spec.targets.length)
      throw new Error('Invalid expanded kill source');
    var first=spec.targets[0],row={id:spec.id,hold:spec.merchant.hold,place:first.locationName,count:spec.count,
      world:first.world||first.cell,refs:[]};
    // A published job never changes, and it says who to beat and where. How
    // strong they are, how far they walk and when they come back are the
    // cast's, read from it here, and change when a place gets a tier (#10092).
    spec.targets.forEach(function(target){
      var matches=deps.population.keep.filter(function(kept){return kept[0]===target.ref;}),kept=matches[0];
      var liveBase=kept && sourceBase(kept,leveledBases,target.base);
      if(typeof target.ref!=='string' || typeof target.species!=='string' || !target.species ||
          own(sources,target.ref) || own(RETIRED_SOURCES,target.ref) || matches.length!==1 || !liveBase || kept[2]!==row.world ||
          (target.world||target.cell)!==row.world || !point(target.pos) ||
          JSON.stringify(kept[3])!==JSON.stringify(target.pos) || !Number.isFinite(kept[4]) || kept[4]<=0 ||
          kept[6]!==target.role || !['enemy','animal'].includes(target.role) ||
          kept[12]!==target.species || !!(kept[11]&2)!==!!target.ambush)
        throw new Error('Expanded kill source disagrees with the kept cast: '+target.ref);
      sources[target.ref]={row:row,base:liveBase,species:target.species,role:target.role,
        pos:kept[3].slice(),leash:kept[4]};row.refs.push(target.ref);if(!row.position)row.position=target.pos.slice();
    });
    byId[row.id]=row;rows.push(row);
  });
  function history(b) {
    var raw=own(b,'killHistory')?b.killHistory:b.expected?b.expected.killHistory:undefined;
    if(raw===undefined)return {};
    if(!object(raw) || Object.keys(raw).some(function(ref){return !(own(sources,ref) || own(RETIRED_SOURCES,ref)) || !generation(raw[ref]);}))return null;
    return copy(raw);
  }
  function uncertain(b) {
    var raw=own(b,'killUncertain')?b.killUncertain:b.expected?b.expected.killUncertain:undefined;
    if(raw===undefined)return {};
    if(!object(raw) || Object.keys(raw).some(function(id){return !own(byId,id) || raw[id]!==true;}))return null;
    return copy(raw);
  }
  function validEntry(row,entry,retained) {
    if(!object(entry) || !generation(entry.kills) || entry.kills>row.count)return false;
    var credited=entry.credited;
    if(credited===undefined && entry.kills===0)return true;
    if(!Array.isArray(credited) || credited.length!==entry.kills)return false;
    var seen={};
    return credited.every(function(body){
      if(!object(body) || typeof body.ref!=='string' ||
          (row.refs.indexOf(body.ref)<0 && RETIRED_SOURCES[body.ref]!==row.id) || !generation(body.life) ||
          !retained || !own(retained,body.ref) || retained[body.ref]<body.life)return false;
      var key=JSON.stringify([body.ref,body.life]);
      if(own(seen,key))return false;seen[key]=true;return true;
    });
  }
  // Switched off while its dungeon is away between turns (dungeon-rest.ts, #10367): it comes back with the dungeon.
  function away(id) {return typeof deps.away==='function' && deps.away(id)===true;}
  // Staff shut its dungeon down (dungeon-rest.ts): nobody is sent there, and work already held waits.
  function shut(row) {return typeof deps.shut==='function' && row.refs.some(function(ref){return deps.shut(mp.getIdFromDesc(ref))===true;});}
  function snapshot(id,orAway) {
    try {
      var ref=mp.getDescFromId(id),source=sources[ref];
      if(!source)return null;
      var ai=mp.getNpcAIState(id),token=identityTools.targetIdentity(mp,id);
      if(!ai || ai.isHuman!==false || ai.isServerControlled!==true || ai.isDisabled===true && !(orAway && away(id)) ||
          !generation(ai.lifeGeneration) || !point(ai.pos) || typeof token!=='string' ||
          mp.get(id,'baseDesc')!==source.base || mp.get(id,'worldOrCellDesc')!==source.row.world ||
          typeof deps.raceOf!=='function' || speciesOf(deps.raceOf(id))!==source.species)return null;
      var body=JSON.parse(token);
      if(body.desc!==ref || body.life!==ai.lifeGeneration || body.body!==ai.runtimeLifeIdentity)return null;
      var distance=ai.pos.reduce(function(n,v,i){return n+Math.pow(v-source.pos[i],2);},0);
      var box=source.row.bounds;
      if(distance>source.leash*source.leash || box && (ai.pos[0]<box[0] || ai.pos[0]>box[1] || ai.pos[1]<box[2] || ai.pos[1]>box[3]))return null;
      return {ref:ref,life:ai.lifeGeneration,dead:ai.isDead===true,row:source.row};
    } catch(error){return null;}
  }
  // The work may be taken while its dungeon is away, and waits for it. A kill is only ever of one that is there.
  function bodies(row) {
    try {
      var result=row.refs.map(function(ref){return snapshot(mp.getIdFromDesc(ref),true);});
      return result.every(Boolean)?result:null;
    } catch(error){return null;}
  }
  function take(b,id) {
    var row=own(byId,id)?byId[id]:null,retained=history(b),doubt=uncertain(b);
    if(!row)return {ok:false,why:'unknown'};
    if(own(b.open,id))return {ok:false,why:'open'};
    if(!retained || !doubt)return {ok:false,why:'recovery'};
    var current=shut(row)?null:bodies(row);
    if(!current)return {ok:false,why:'unavailable'};
    current.forEach(function(body){
      if(doubt[id] || body.dead)retained[body.ref]=Math.max(own(retained,body.ref)?retained[body.ref]:-1,body.life);
    });
    delete doubt[id];
    b.killHistory=retained;b.killUncertain=doubt;b.open[id]={drawn:0,kills:0,credited:[]};
    return {ok:true};
  }
  function credit(b,killer,victim) {
    var owner=deps.identity(killer);
    if(typeof owner!=='string' || !owner)return {ok:false,why:'identity'};
    var body=snapshot(victim),retained=history(b),doubt=uncertain(b);
    if(!body || !body.dead)return {ok:false,why:'target'};
    var entry=b.open[body.row.id];
    if(!retained || !doubt || doubt[body.row.id] || !validEntry(body.row,entry,retained))return {ok:false,why:'recovery'};
    if(entry.kills>=body.row.count || own(retained,body.ref) && retained[body.ref]>=body.life)return {ok:false,why:'duplicate'};
    // A contract of several kills is that many different sources (#4775): the
    // camp's three bandits are three of its bandits, as the expanded rows' own
    // count, never more than their targets, already reads. A bandit that comes
    // back after its return time is the same bandit in a new life.
    if((entry.credited || []).some(function(c){return c.ref===body.ref;}))return {ok:false,why:'duplicate'};
    if(deps.identity(killer)!==owner)return {ok:false,why:'identity'};
    entry=copy(entry);entry.kills++;entry.credited=(entry.credited || []).concat([{ref:body.ref,life:body.life}]);
    retained[body.ref]=body.life;b.killHistory=retained;b.open[body.row.id]=entry;
    return {ok:true};
  }
  function ready(b,id) {
    var row=own(byId,id)?byId[id]:null,retained=history(b),doubt=uncertain(b),entry=b.open[id];
    return !!row && !!retained && !!doubt && !doubt[id] && validEntry(row,entry,retained) && entry.kills===row.count;
  }
  function verified(b,id) {
    var row=own(byId,id)?byId[id]:null,retained=history(b),doubt=uncertain(b);
    return !!row && !!retained && !!doubt && (!own(b.open,id) || !doubt[id] && validEntry(row,b.open[id],retained));
  }
  function abandon(b,id) {
    var row=own(byId,id)?byId[id]:null,doubt=uncertain(b);
    if(!row || !own(b.open,id))return {ok:false,why:'none'};
    if(!doubt)return {ok:false,why:'recovery'};
    if(!validEntry(row,b.open[id],history(b)))doubt[id]=true;
    b.killUncertain=doubt;delete b.open[id];return {ok:true};
  }
  return {rows:rows,available:function(id){return own(byId,id) && !shut(byId[id]) && !!bodies(byId[id]);},
    shut:function(id){return own(byId,id) && shut(byId[id]);},
    away:function(id){return own(byId,id) && byId[id].refs.some(function(ref){return away(mp.getIdFromDesc(ref));});},
    take:take,credit:credit,ready:ready,verified:verified,abandon:abandon};
}
module.exports={createKillContracts:createKillContracts};
