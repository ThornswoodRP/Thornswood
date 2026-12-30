// NPC POPULATION POLICY BEGIN
/*
  THALMOR PATROLS (#1390). docs/systems/thalmor.md: "A patrol is 2 to 4. They
  are on the roads between holds. They do not spawn inside a walled city. At
  most 3 patrols in the province at once, and only one on a given road."

  Which roads, how many on each, how long a dead one takes to come back, how
  far one strays and whether any patrol is out at all are staff settings in
  game/data/thalmor-patrols.json, never code. thalmorPatrolTable checks that
  file and answers the roads that may stand: on, in Tamriel, clear of every
  walled town and village, 2 to 4 points each, and no more roads than
  thalmorPatrolCap. A road that fails is refused with its reason and the rest
  still stand. A file that is not version 1, or has a setting out of range, is
  thrown out whole, and then nothing is stood up or taken down.

  WALLED TOWNS. A city worldspace is not Tamriel, so the world check keeps a
  patrol out of every walled city with its own worldspace. A town or village
  on Tamriel's own ground is known by the catalogue's kept city placements
  (traders and the few town animals, habitat city): no point of a road may be
  closer to one than THALMOR_PATROL_CITY_CLEARANCE plus the road's leash, so
  a member never strays into the street either.
*/
const THALMOR_PATROL_WORLD='3c:Skyrim.esm';
const THALMOR_PATROL_CITY_CLEARANCE=8192;
// A summoned creature's leash (#9538). It follows its caster (policy.follow),
// which has no home and so no leash; this is only the row's, as a pet's is.
const SUMMON_LEASH=2048;
/*
  SHOP HOURS (#4641). A guild trader keeps its post from 8 AM to 8 PM on the
  server's game clock (the hour each person's sky shows: GameClock.h in the
  fork makes it the UTC hour). In those hours it stays within post units of
  its home, the spot it trades from; outside them it walks its whole home
  range. Trading is not tied to the hours.
*/
const SHOP_HOURS={from:8,to:20,post:128};
// The one place the province cap is read (#2697). Staff may give a cap for
// each world stage in the same file (stageMost, by stage id); the patrol
// keeper reads the current stage from the world stage register (#2685) and
// hands it in as table.stage. With no stage, no register, or no entry for the
// stage, the cap is the plain most. Code names no stage and no number.
function thalmorPatrolCap(table) {
  if(typeof table.stage==='string' && table.stageMost &&
      Object.prototype.hasOwnProperty.call(table.stageMost,table.stage)) return table.stageMost[table.stage];
  return table.most;
}
function thalmorPatrolTable(doc,keep,stage) {
  const desc=/^[0-9a-f]{1,8}:[^:\\/]+\.es[mpl]$/i;
  const whole=(v,lo,hi)=>Number.isInteger(v) && v>=lo && v<=hi;
  if(!doc || typeof doc!=='object' || Array.isArray(doc) || doc.version!==1 ||
      typeof doc.on!=='boolean' || !Array.isArray(doc.roads))
    throw new Error('thalmor-patrols.json needs version 1, on and roads');
  const most=doc.most===undefined ? 3 : doc.most;
  const returnMinutes=doc.returnMinutes===undefined ? 45 : doc.returnMinutes;
  const leash=doc.leash===undefined ? 1536 : doc.leash;
  const tier=doc.tier===undefined ? null : doc.tier;
  if(!whole(most,0,10) || !whole(returnMinutes,1,1440) || !whole(leash,256,8192) ||
      !(tier===null || whole(tier,0,5)))
    throw new Error('thalmor-patrols.json has most, returnMinutes, leash or tier out of range');
  const stageMost=doc.stageMost===undefined ? {} : doc.stageMost;
  if(!stageMost || typeof stageMost!=='object' || Array.isArray(stageMost) ||
      !Object.keys(stageMost).every(k=>/^[a-z0-9-]{1,32}$/.test(k) && whole(stageMost[k],0,10)))
    throw new Error('thalmor-patrols.json has a stageMost that is not stage ids with a cap of 0 to 10');
  const towns=(Array.isArray(keep) ? keep : []).filter(r=>Array.isArray(r) && r[7]==='city' &&
    r[2]===THALMOR_PATROL_WORLD && Array.isArray(r[3]) && r[3].length===3);
  const table={on:doc.on,most,stageMost:Object.assign({},stageMost),
    stage:typeof stage==='string' && stage ? stage : null,roads:[],refused:[]},seen=new Set();
  for(const r of doc.roads) {
    const id=r && typeof r.id==='string' ? r.id : '';
    const refuse=why=>table.refused.push({id:id || '?',why});
    if(!/^[a-z0-9-]{1,32}$/.test(id) || seen.has(id)) {refuse('needs an id of its own: lower case letters, digits and dashes');continue;}
    seen.add(id);
    if(typeof r.on!=='boolean') {refuse('needs on, true or false');continue;}
    if(r.world!==THALMOR_PATROL_WORLD) {refuse('is not on Tamriel\'s roads ('+THALMOR_PATROL_WORLD+')');continue;}
    if(!Array.isArray(r.points) || r.points.length<2 || r.points.length>4 ||
        !r.points.every(p=>Array.isArray(p) && p.length===3 && p.every(Number.isFinite)))
      {refuse('needs 2 to 4 points, one for each of the patrol');continue;}
    if(!Array.isArray(r.bases) || r.bases.length!==r.points.length ||
        !r.bases.every(b=>typeof b==='string' && desc.test(b)))
      {refuse('needs one base, an NPC record as a descriptor, for each point');continue;}
    const back=r.returnMinutes===undefined ? returnMinutes : r.returnMinutes;
    const reach=r.leash===undefined ? leash : r.leash;
    if(!whole(back,1,1440) || !whole(reach,256,8192)) {refuse('has returnMinutes or leash out of range');continue;}
    const town=towns.find(t=>r.points.some(p=>Math.hypot(p[0]-t[3][0],p[1]-t[3][1])<THALMOR_PATROL_CITY_CLEARANCE+reach));
    if(town) {refuse('has a point in or beside a walled town or village (near '+town[0]+')');continue;}
    if(!r.on || !doc.on) continue;
    if(table.roads.length>=thalmorPatrolCap(table)) {refuse('is over the province cap of '+thalmorPatrolCap(table));continue;}
    table.roads.push({id,name:typeof r.name==='string' ? r.name.slice(0,80) : id,bases:r.bases.slice(),
      points:r.points.map(p=>p.slice()),returnMinutes:back,leash:reach,tier});
  }
  return table;
}
// Rules are limited to the natural outdoor cast. Dungeon spawns, patrols,
// staff-commanded creatures and protected service actors retain their own policy.
function worldNpcKind(row) {
  if(!row || !['enemy','animal'].includes(row[6]) ||
      !['wilderness','bandit-camp','giant-camp'].includes(row[7]) ||
      typeof row[12]!=='string' || !/^[a-z0-9-]{1,64}$/.test(row[12]))return null;
  return row[6]+':'+row[12];
}
function createWorldNpcRulesStore(api,settings,fs,path,log) {
  const file=path.join(settings.privDir||'private','world-npc-rules.json');
  return {
    read(){try{return JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,''));}
      catch(error){if(error.code==='ENOENT')return null;log('World NPC rules unavailable: '+error);throw error;}},
    write(value){try{if(typeof api.writeFileWhole!=='function')return false;
      fs.mkdirSync(path.dirname(file),{recursive:true});api.writeFileWhole(file,JSON.stringify(value));return true;}
      catch(error){log('World NPC rules could not be saved: '+error);return false;}}
  };
}
// How far a stray waiting to be tamed wanders from its den (#8109).
const PET_LEASH=384;
function createNpcPopulation(api,data,plugins,merchants,options) {
  const invoke=Reflect.apply;
  if(data.version!==1 || JSON.stringify(data.plugins)!==JSON.stringify(plugins))
    throw new Error('NPC population catalogue does not match the installed load order');
  const allowed=new Map(),byBase=new Map(),configured=new Map(),counts=new Map();
  const kinds=new Map(),kindCounts=new Map(),appliedRules=new Map(),appliedReturns=new Map(),habitats=new Map();
  const ruleStore=options&&(options.staffRules||(options.staffSettings&&createWorldNpcRulesStore(api,options.staffSettings,require('fs'),require('path'),options.log)));
  let rules={version:1,revision:0,rows:{},habitats:{}},rulesBroken=false;
  const cleanValue=value=>{
    const whole=(n,lo,hi)=>Number.isInteger(n)&&n>=lo&&n<=hi;
    const multiplier=n=>Number.isFinite(n)&&n>=0.1&&n<=100;
    if(!value||Object.keys(value).length!==6||
      !(value.tier===null||whole(value.tier,0,5))||
      !(value.aggression===null||whole(value.aggression,0,3))||
      !(value.returnMinutes===null||whole(value.returnMinutes,1,1440))||
      !(value.extraCap===null||whole(value.extraCap,0,1000))||
      !(value.healthMultiplier===null||multiplier(value.healthMultiplier))||
      !(value.damageMultiplier===null||multiplier(value.damageMultiplier)))return null;
    return {tier:value.tier,aggression:value.aggression,returnMinutes:value.returnMinutes,extraCap:value.extraCap,
      healthMultiplier:value.healthMultiplier,damageMultiplier:value.damageMultiplier};
  };
  const resolve=(desc,call)=>{
    const id=typeof call==='function' ? call('getIdFromDesc',desc) : api.getIdFromDesc(desc);
    if(!Number.isInteger(id) || id<=0) throw new Error('Unresolved NPC catalogue identity: '+desc);
    return id;
  };
  // No cut list (#2468). Every placed actor the catalogue cuts is switched
  // off at the record by Thornswood-Last.esp, the last plugin in this
  // server's load order, and the engine never makes a reference that is
  // initially disabled (WorldState::AttachEspmRecord), saved forms included.
  // The list that was handed to setNpcPlacementExclusions here did the same
  // job for the server only; each person's game drew those actors until its
  // world cleaner removed them, which was the flash.
  for(const row of data.keep) {
    const id=resolve(row[0]),base=resolve(row[1]),cell=resolve(row[2]);
    if(!Array.isArray(row[3]) || row[3].length!==3 || !row[3].every(Number.isFinite) ||
        !Number.isInteger(row[5]) || row[5]<=0 || row[5]>1440 || !(row[4]>0))
      throw new Error('Invalid NPC catalogue placement');
    if((row[6]==='transport' || row[13]!==undefined) &&
        !(row[6]==='transport' && ['Coach Driver','Village Coach Driver','Ferry Operator','Ship Captain'].includes(row[13])) &&
        !(row[6]==='trader' && ['Smith','Woodworker','Tailor','Enchanter','Cook','Alchemist'].includes(row[13]) &&
          data.merchantRoles && Object.prototype.hasOwnProperty.call(data.merchantRoles,row[0]) &&
          data.merchantRoles[row[0]]===row[13]))
      throw new Error('Invalid NPC role title');
    const rule={row,id,base,cell,bucket:row[10] || row[0]};
    allowed.set(id,rule);
    if(!byBase.has(base)) byBase.set(base,[]);
    byBase.get(base).push(rule);
    counts.set(rule.bucket,(counts.get(rule.bucket)||0)+1);
    const kind=worldNpcKind(row);
    const habitat=habitats.get(rule.bucket)||{key:rule.bucket,eligible:true,placed:0,caps:new Set(),returns:new Set(),first:null};
    habitat.eligible=habitat.eligible&&!!kind;habitat.placed++;habitat.caps.add(row[9]||4);habitat.returns.add(row[5]);if(!habitat.first&&!(row[11]&1))habitat.first=rule;habitats.set(rule.bucket,habitat);
    if(kind){if(!kinds.has(kind))kinds.set(kind,{kind,role:row[6],species:row[12],placed:0,tiers:new Set(),returns:new Set()});
      const entry=kinds.get(kind);entry.placed++;entry.tiers.add(row[8]||0);entry.returns.add(row[5]);}
  }
  // A mixed bucket must never change the population of dungeon or service actors.
  for(const [key,row] of habitats)if(!row.eligible)habitats.delete(key);
  const cleanHabitat=value=>{
    if(!value||Object.keys(value).length!==2||
      !(value.cap===null||Number.isInteger(value.cap)&&value.cap>=1&&value.cap<=1000)||
      !(value.returnMinutes===null||Number.isInteger(value.returnMinutes)&&value.returnMinutes>=1&&value.returnMinutes<=1440))return null;
    return {cap:value.cap,returnMinutes:value.returnMinutes};
  };
  if(ruleStore){try{const saved=ruleStore.read();if(saved!==null){
      if(!saved||saved.version!==1||!Number.isSafeInteger(saved.revision)||saved.revision<0||
          !saved.rows||typeof saved.rows!=='object'||Array.isArray(saved.rows)||
          Object.keys(saved.rows).some(key=>! /^(enemy|animal):[a-z0-9-]{1,64}$/.test(key)||!cleanValue(saved.rows[key]))||
          (saved.habitats!==undefined&&(!saved.habitats||typeof saved.habitats!=='object'||Array.isArray(saved.habitats)||
            Object.keys(saved.habitats).some(key=>!cleanHabitat(saved.habitats[key])))))
        throw new Error('Invalid World NPC rules');
      rules={...saved,habitats:saved.habitats||{}};
    }}catch(error){rulesBroken=true;if(options.log)options.log('World NPC rules are unreadable: '+error);}}
  /*
    ROUNDS IN A PLACE MADE FOR STEALTH (walkRound, in the runtime). In the rooms
    options.quiet names (dungeon-tiers.json, a place's quiet), two of every
    three enemies walk a round: from where they were placed to where up to
    three others were, each the nearest one left, all inside their own home
    range and ROUND_STEP apart. The third stays, as do a boss (row[11] 4),
    whose chest it guards, an ambush (2) and a swimmer (1).
  */
  const ROUND_STEP=300,ROUND_MOST=4,quietRooms=options&&options.quiet||{},quietRows=new Map();
  function quietIn(rule) {
    const room=String(rule.row[2]).toLowerCase();
    if(!allowed.has(rule.id) || !['enemy','animal'].includes(rule.row[6]) || !Object.prototype.hasOwnProperty.call(quietRooms,room)) return null;
    if(!quietRows.has(room)) quietRows.set(room,Array.from(allowed.values()).filter(other=>
      ['enemy','animal'].includes(other.row[6]) && String(other.row[2]).toLowerCase()===room).sort((a,b)=>a.id-b.id));
    return quietRows.get(room);
  }
  function roundOf(rule,rows) {
    if((rule.row[11]||0)&7 || rows.indexOf(rule)%3===2) return null;
    const apart=(p,q)=>Math.hypot(p[0]-q[0],p[1]-q[1],p[2]-q[2]),home=rule.row[3],round=[home.slice()];
    let left=rows.filter(other=>other!==rule && !((other.row[11]||0)&3) && apart(other.row[3],home)<rule.row[4]).map(other=>other.row[3]);
    while(round.length<ROUND_MOST) {
      const last=round[round.length-1];
      left=left.filter(p=>round.every(q=>apart(p,q)>=ROUND_STEP));
      if(!left.length) break;
      round.push(left.reduce((best,p)=>apart(p,last)<apart(best,last) ? p : best).slice());
    }
    return round.length>1 ? round : null;
  }
  const kindOf=rule=>rule&&!rule.commanded&&!rule.patrol&&!rule.camp?worldNpcKind(rule.row):null;
  const overrideOf=rule=>{const key=kindOf(rule);return key&&rules.rows[key]||null;};
  const habitatOf=rule=>kindOf(rule)&&habitats.has(rule.bucket)&&Object.prototype.hasOwnProperty.call(rules.habitats,rule.bucket)?rules.habitats[rule.bucket]:null;
  const capOf=rule=>{const value=habitatOf(rule);return value&&value.cap!==null?Math.max(value.cap,habitats.get(rule.bucket).placed):rule.row[9]||4;};
  // A camp's enemies take the tier it runs at now (#9587).
  const tierOf=rule=>rule.camp ? options.camps().tier(rule.camp) : rule.row[8]||0;
  const returnOf=rule=>{const habitat=habitatOf(rule),value=overrideOf(rule);return habitat&&habitat.returnMinutes!==null?habitat.returnMinutes:value&&value.returnMinutes!==null?value.returnMinutes:rule.row[5];};
  function staffHabitatView(){
    return {revision:rules.revision,editable:!!ruleStore&&!rulesBroken,rows:Array.from(habitats.values(),row=>({
      key:row.key,canGo:!!row.first,placed:row.placed,admitted:counts.get(row.key)||0,caps:Array.from(row.caps).sort((a,b)=>a-b),returns:Array.from(row.returns).sort((a,b)=>a-b),
      value:Object.prototype.hasOwnProperty.call(rules.habitats,row.key)?{...rules.habitats[row.key],cap:rules.habitats[row.key].cap===null?null:Math.max(row.placed,rules.habitats[row.key].cap)}:{cap:null,returnMinutes:null}
    }))};
  }
  function staffHabitatSave(revision,key,value){
    if(closed||!committed||!ruleStore||rulesBroken||revision!==rules.revision||revision>=Number.MAX_SAFE_INTEGER||!habitats.has(key))return false;
    const next={...rules,revision:revision+1,habitats:{...rules.habitats}};
    if(value===null)delete next.habitats[key];else{const clean=cleanHabitat(value);if(!clean||clean.cap!==null&&clean.cap<habitats.get(key).placed)return false;Object.defineProperty(next.habitats,key,{value:clean,enumerable:true,configurable:true,writable:true});}
    if(ruleStore.write(next)!==true)return false;
    rules=next;return true;
  }
  function staffHabitatDestination(key){
    const row=habitats.get(key);
    return row&&row.first?{desc:row.first.row[2],pos:row.first.row[3].slice(),rot:[0,0,0]}:null;
  }
  function staffNpcView(){
    const defaults={tier:null,aggression:null,returnMinutes:null,extraCap:null,healthMultiplier:null,damageMultiplier:null};
    return {revision:rules.revision,editable:!!ruleStore&&!rulesBroken&&typeof api.setNpcDifficultyTier==='function'&&typeof api.setNpcCombatStats==='function',
      kinds:Array.from(kinds.values(),row=>({kind:row.kind,role:row.role,species:row.species,placed:row.placed,
        extra:kindCounts.get(row.kind)||0,tiers:Array.from(row.tiers).sort((a,b)=>a-b),returns:Array.from(row.returns).sort((a,b)=>a-b),value:rules.rows[row.kind]||defaults}))
        .sort((a,b)=>a.role.localeCompare(b.role)||a.species.localeCompare(b.species)),
      protected:Array.from(allowed.values()).filter(rule=>['trader','transport','giver'].includes(rule.row[6])).map(rule=>({
        reference:rule.row[0],base:rule.row[1],cell:rule.row[2],role:rule.row[13]||rule.row[6],protected:true
      }))};
  }
  function staffNpcSave(revision,key,value){
    if(closed||!committed||!ruleStore||rulesBroken||typeof api.setNpcDifficultyTier!=='function'||typeof api.setNpcCombatStats!=='function'||
        revision!==rules.revision||revision>=Number.MAX_SAFE_INTEGER||!kinds.has(key))return false;
    const next={...rules,revision:revision+1,rows:{...rules.rows}};
    if(value===null)delete next.rows[key];else{const clean=cleanValue(value);if(!clean)return false;next.rows[key]=clean;}
    if(ruleStore.write(next)!==true)return false;
    rules=next;return true;
  }
  // What the previous load of the gamemode had decided (#3296), from its
  // handover(): each NPC's rule and policy, and the habitat counts that
  // include them. The NPC SERVER STARTUP block passes it only when both loads
  // have the same NPC code and catalogue. The policies are the same objects
  // the runtime's carry holds, so a home it moves is moved in both.
  const carried=options && options.carry;
  if(carried) {
    counts.clear();
    for(const [bucket,count] of carried.counts) counts.set(bucket,count);
    for(const [id,entry] of carried.configured){configured.set(id,entry);
      const kind=kindOf(entry.rule);if(kind&&id>=0xff000000)kindCounts.set(kind,(kindCounts.get(kind)||0)+1);}

  }
  api.makeProperty('thornswoodNpcHome',{isVisibleByOwner:false,isVisibleByNeighbors:false,updateOwner:'',updateNeighbor:''});
  api.makeProperty('thornswoodNpcCommanded',{isVisibleByOwner:false,isVisibleByNeighbors:false,updateOwner:'',updateNeighbor:''});
  // A creature a person summoned (#9538) carries {caster}, set by the
  // summons block (summons.ts) with a temporary commanded marker, before
  // admission. Its home is wherever its caster stands (the runtime moves it).
  api.makeProperty('thornswoodNpcSummon',{isVisibleByOwner:false,isVisibleByNeighbors:false,updateOwner:'',updateNeighbor:''});
  // A Thalmor patrol member (#1390) carries {road, slot}, set by the patrol
  // keeper before admission. Never the commanded marker: a patrol is not a
  // staff spawn, and it never joins a natural habitat bucket either.
  api.makeProperty('thornswoodNpcPatrol',{isVisibleByOwner:false,isVisibleByNeighbors:false,updateOwner:'',updateNeighbor:''});
  // A world event's group member (#9721): {event, group, slot, run}.
  api.makeProperty('thornswoodWorldEvent',{isVisibleByOwner:false,isVisibleByNeighbors:false,updateOwner:'',updateNeighbor:''});
  // A pet or a stray waiting to be tamed (#8109) carries {run, owner}
  // ({run, owner, stay} when told to stay, which follows nobody) or
  // {run, den} beside the spawn command's {run} marker, set by the pets block
  // before admission. It is temporary like a spawn nobody kept (gone when it
  // dies or the server starts again), joins no habitat bucket, is docile, and
  // a pet's policy names whom it follows. Staff's kill and despawn lists
  // leave it out: it is somebody's, or waiting to be.
  api.makeProperty('thornswoodNpcPet',{isVisibleByOwner:false,isVisibleByNeighbors:false,updateOwner:'',updateNeighbor:''});
  // An enemy of an outdoor camp (#9587) carries {camp, spot}, set by the camps
  // block (dungeon-camps.ts) before admission.
  api.makeProperty('thornswoodNpcCamp',{isVisibleByOwner:false,isVisibleByNeighbors:false,updateOwner:'',updateNeighbor:''});
  const patrolSlots=new Map(carried ? carried.patrolSlots : []);
  // The rule for a camp's enemy: its home is its spot, and it is one of no
  // habitat. 'discard' takes it out of the world: its spot is gone from the
  // data, is another NPC's now, or has somebody already. The 45 minutes are
  // when the server asks whether it may stand up again, and dungeon-rest.ts
  // answers no until its camp opens (holdsDown).
  function campRule(id,mark,base,call) {
    const spot=options && typeof options.camps==='function' && options.camps() ? options.camps().ruleOf(mark) : null;
    if(!spot || resolve(spot.base,call)!==base) return 'discard';
    const holder=patrolSlots.get('camp:'+spot.key);
    if(holder!==undefined && holder!==id) return 'discard';
    return {cell:resolve(spot.world,call),camp:spot.room,slot:'camp:'+spot.key,bucket:'camp:'+spot.room,
      row:[null,spot.base,spot.world,spot.pos,spot.leash,45,'enemy','camp',null,null,'camp:'+spot.room,(spot.swims ? 1 : 0)|(spot.boss ? 4 : 0),spot.species]};
  }
  // The rule for a patrol member, from the staff's road: its home is its own
  // point, its leash and return are the road's, its bucket is the road, capped
  // at the road's points, so there is only one group on a road. 'discard'
  // takes it out of the world: its road is off, gone or over the province cap,
  // its slot is past the road's points or already filled, or staff changed the
  // record for that point. With no readable table nothing is decided: it stays
  // switched off and nothing is deleted. A held table (the keeper could not
  // read the world stage, so this stage's cap is not known) keeps what stands:
  // a member that is its road's, slot's and record's own is admitted with no
  // cap, and anything else stays switched off, never deleted.
  function patrolRule(id,mark,base,call) {
    const table=options && typeof options.patrols==='function' ? options.patrols() : null;
    if(!table || !Array.isArray(table.roads)) return null;
    const out=table.hold===true ? null : 'discard';
    const road=table.roads.find(r=>r.id===mark.road);
    if(!road || !Number.isInteger(mark.slot) || mark.slot<0 || mark.slot>=road.points.length) return out;
    let wanted=0;
    try {wanted=resolve(road.bases[mark.slot],call);} catch(e) {return null;}
    if(wanted!==base) return out;
    const key=road.id+'#'+mark.slot,holder=patrolSlots.get(key);
    if(holder!==undefined && holder!==id) return out;
    const up=new Set([...patrolSlots.keys()].map(k=>k.split('#')[0]));
    if(table.hold!==true && !up.has(road.id) && up.size>=thalmorPatrolCap(table)) return 'discard';
    return {cell:resolve(THALMOR_PATROL_WORLD,call),patrol:key,bucket:'patrol:'+road.id,
      row:[null,road.bases[mark.slot],THALMOR_PATROL_WORLD,road.points[mark.slot].slice(),road.leash,
        road.returnMinutes,'enemy','road',road.tier,road.points.length,'patrol:'+road.id,0,'highelf']};
  }
  /*
    A WORLD EVENT'S GROUP MEMBER (#9721) carries {event, group, slot, run},
    set by the world events block before admission. Its rule is a patrol
    member's in all but the table: a slot only one form fills, its home its
    own point, never a natural habitat bucket and never a staff spawn, so it
    shares the patrol's slot map (patrolSlots) under keys of its own
    ("event:<event>/<group>#<slot>"). The table (options.events) holds only
    the events switched on, each with the run it was switched on for: a member
    of an event that is off, of an earlier run, of a group or slot the table
    no longer has, or made from another record than its slot's is 'discard',
    taken out of the world. With no readable table nothing is decided: it
    stays switched off and nothing is deleted. row[5] is the time its body
    lies before mp.onRespawn takes it away for the rest of the run. A group may
    have a tier and a leash of its own, and a name for each member (#10494).
    One event's members are one side: the runtime never has one of them start
    a fight with another, whose factions in the game know nothing of the event.
    A group marked people (#9581) is somebody to talk to: its members are
    givers, who stand where they were set, join no fight and cannot be killed.
    One marked helps (#10494) is a side of its own, which the event's fights.
  */
  function eventRule(id,mark,base,call) {
    const table=options && typeof options.events==='function' ? options.events() : null;
    if(!table || !Array.isArray(table.events)) return null;
    const ev=table.events.find(e=>e.id===mark.event);
    if(!ev || mark.run!==ev.run) return 'discard';
    const group=ev.groups.find(r=>r.id===mark.group);
    if(!group || !Number.isInteger(mark.slot) || mark.slot<0 || mark.slot>=group.points.length) return 'discard';
    let wanted=0;
    try {wanted=resolve(group.bases[mark.slot],call);} catch(e) {return null;}
    if(wanted!==base) return 'discard';
    const bucket='event:'+ev.id+'/'+group.id,key=bucket+'#'+mark.slot,holder=patrolSlots.get(key);
    if(holder!==undefined && holder!==id) return 'discard';
    return {cell:resolve(group.world,call),patrol:key,bucket,
      side:'event:'+ev.id+(group.helps===true ? ':helpers' : ''),
      row:[null,group.bases[mark.slot],group.world,group.points[mark.slot].slice(),group.leash===undefined ? ev.leash : group.leash,
        ev.bodyMinutes,group.people===true ? 'giver' : 'enemy','event',group.tier===undefined ? ev.tier : group.tier,group.points.length,bucket,0,null,
        group.names && group.names[mark.slot] || undefined]};
  }
  // KEPT PLACEMENTS THE SERVER MAKES (#8886). Thornswood-Last.esp switches
  // every kept placed actor off at the record too, the way it does the cut
  // ones, so no person's own game draws the plugin's copy or runs its
  // schedule before the server's copy takes that reference over (each was
  // seen for a moment, then deleted by the world cleaner). The engine makes
  // these few although their record starts disabled, and every game switches
  // its copy on when the server's copy reaches it. An engine that cannot is
  // a world with no kept NPCs, so activation fails and #4777 keeps the
  // server closed until one that can is running.
  const serverMade=Array.from(allowed.keys());
  let committed=false,closed=false,attempted=false;
  function commit() {
    if(closed) throw new Error('NPC population activation is revoked');
    if(committed) return true;
    if(attempted) throw new Error('NPC population commit was already attempted');
    attempted=true;
    if(typeof api.setServerMadeNpcPlacements!=='function')
      throw new Error('The engine cannot make the kept NPCs Thornswood-Last.esp switches off (setServerMadeNpcPlacements, #8886)');
    invoke(api.setServerMadeNpcPlacements,api,[serverMade]);
    committed=true;
    return true;
  }
  if(!options || options.suspended!==true) commit();
  // A population can outlive one caller. Fence that caller without revoking
  // the shared population or purse service used by its successor.
  function whileCurrent(owner,fallback,work) {
    const revoked={};
    const current=()=>committed && !closed && (!owner || owner());
    function check() {if(!current()) throw revoked;}
    function call(method,...args) {
      check();
      const fn=api[method];
      check();
      const result=invoke(fn,api,args);
      check();
      return result;
    }
    if(!current()) return fallback;
    try {const result=work(call,current);return current() ? result : fallback;}
    catch(error) {if(error===revoked || !current()) return fallback;throw error;}
  }
  function configure(id,state,owner) {
    return whileCurrent(owner,null,(call)=>configureCurrent(id,state,call));
  }
  function configureCurrent(id,state,call) {
    if(!committed || closed) return null;
    if(state.isHuman) return null;
    if(configured.has(id)) return configured.get(id).policy;
    let rule=allowed.get(id),home;
    if(!rule && id>=0xff000000) {
      const base=resolve(call('get',id,'baseDesc'),call);
      const saved=call('get',id,'thornswoodNpcHome');
      // The home's cell is kept by its plugin, never the raw id (#6245).
      let savedCell=0;
      if(saved && typeof saved.cell==='string' && saved.cell.indexOf(':')>0) {
        try {savedCell=resolve(saved.cell,call);} catch(error) {savedCell=0;}
      }
      const validHome=savedCell>0 && Array.isArray(saved.home) &&
        saved.home.length===3 && saved.home.every(Number.isFinite);
      const anchor=validHome ? saved.home : state.pos,cell=validHome ? savedCell : state.cellOrWorld;
      // A Thalmor patrol member (#1390), or a world event's group member (#9721): its road (or event) and slot decide, never a
      // habitat row or the spawn command's marker.
      const patrolMark=call('get',id,'thornswoodNpcPatrol');
      const eventMark=patrolMark ? null : call('get',id,'thornswoodWorldEvent');
      const evented=!!eventMark && typeof eventMark==='object' && typeof eventMark.event==='string';
      const patrolled=evented || !!patrolMark && typeof patrolMark==='object' && typeof patrolMark.road==='string';
      if(patrolled) {
        const verdict=evented ? eventRule(id,eventMark,base,call) : patrolRule(id,patrolMark,base,call);
        if(verdict==='discard') {
          if(options && typeof options.discard==='function') options.discard(id);
          return null;
        }
        rule=verdict;
      }
      const campMark=patrolled ? null : call('get',id,'thornswoodNpcCamp');
      const camped=!!campMark && typeof campMark==='object' && typeof campMark.camp==='string';
      if(camped) {
        const verdict=campRule(id,campMark,base,call);
        if(verdict==='discard') {
          if(options && typeof options.discard==='function') options.discard(id);
          return null;
        }
        rule=verdict;
      }
      // The spawn command's marker (#2623): {keep:true} for one staff kept,
      // {run} for a temporary one, and plain true from before that split,
      // which nobody chose to keep.
      const marker=patrolled || camped ? null : call('get',id,'thornswoodNpcCommanded');
      const commanded=marker===true || (!!marker && typeof marker==='object' &&
        (marker.keep===true || typeof marker.run==='string'));
      const kept=commanded && marker!==true && marker.keep===true;
      if(commanded && !kept && !(options && typeof options.run==='string' && marker.run===options.run)) {
        // A temporary spawn from an earlier run of the server, standing
        // because it never died. It is not admitted, and the gamemode takes
        // it out of the world (removeSpawned) after this returns.
        if(options && typeof options.discard==='function') options.discard(id);
        return null;
      }
      if(commanded && Number.isInteger(cell) && cell>0 && Array.isArray(anchor) &&
          anchor.length===3 && anchor.every(Number.isFinite)) {
        // Only trusted spawn commands set this private marker. They keep
        // authority and a saved home without joining a natural habitat cap.
        rule={cell,commanded:true,keep:kept,row:[null,base,call('getDescFromId',cell),anchor,1024,45,null,null,0]};
        const petMark=kept ? null : call('get',id,'thornswoodNpcPet');
        // A summon (#9538): never kept, and follows its caster the way a pet
        // follows its owner (#8109), but fights.
        const summoned=!kept && !petMark && call('get',id,'thornswoodNpcSummon');
        if(petMark && typeof petMark==='object' && petMark.run===marker.run) {
          rule.pet={owner:Number.isInteger(petMark.owner) && petMark.owner>0 && petMark.stay!==true ? petMark.owner>>>0 : 0};
          rule.row[4]=PET_LEASH;
        } else if(summoned && typeof summoned==='object' && Number.isInteger(summoned.caster) && summoned.caster>0) {
          rule.summon=summoned.caster;rule.row[4]=SUMMON_LEASH;
        }
      } else if(!commanded && !patrolled && !camped) rule=(byBase.get(base)||[]).filter(r=>r.cell===cell &&
        (!saved || !saved.source || saved.source===r.row[0]) &&
        Math.hypot(...r.row[3].map((v,j)=>v-anchor[j]))<=r.row[4])
        .sort((a,b)=>Math.hypot(...a.row[3].map((v,j)=>v-anchor[j]))-
          Math.hypot(...b.row[3].map((v,j)=>v-anchor[j])))[0];
      if(rule && !rule.commanded && !rule.patrol && !rule.camp && (counts.get(rule.bucket)||0)>=capOf(rule)) rule=null;
      if(rule){const kind=kindOf(rule),value=overrideOf(rule);if(kind&&value&&value.extraCap!==null&&
        (kindCounts.get(kind)||0)>=value.extraCap)rule=null;}
      if(closed) return null;
      if(rule) {
        // A patrol member's home is always its road's point, so staff moving
        // a point moves the member's home at the next start.
        // So is a camp's enemy's its spot.
        home=rule.patrol || rule.camp ? rule.row[3].slice() : validHome ? saved.home.slice() : state.pos.slice();
        call('set',id,'thornswoodNpcHome',{home,cell:call('getDescFromId',rule.cell),
          source:rule.commanded ? 'command' : rule.patrol || rule.camp ? rule.bucket : rule.row[0]});
        if(closed) return null;
        call('set',id,'spawnPoint',{cellOrWorldDesc:rule.row[2],pos:home,rot:[0,0,0]});
        if(closed) return null;
      }
    }
    if(!rule) {
      // Native placement exclusions handle authored references. Dynamic NPCs
      // must also pass a species, habitat and shared density check.
      if(id>=0xff000000) {call('set',id,'isDisabled',true);}
      return null;
    }
    if(rule.row[13]) {
      const desc=call('getDescFromId',id);
      if(closed) return null;
      call('callPapyrusFunction','method','ObjectReference','SetDisplayName',
        {type:'form',desc},[rule.row[13],true]);
      if(closed) return null;
    }
    call('set',id,'spawnDelay',returnOf(rule)*60);
    if(kindOf(rule))appliedReturns.set(id,returnOf(rule));
    if(closed) return null;
    // row[11]: 1 the race swims and cannot walk, 2 an ambush placement (#2067).
    const flags=rule.row[11] || 0;
    const policy={home:home || rule.row[3].slice(),cell:rule.cell,leash:rule.row[4],
      swims:!!(flags&1),ambush:!!(flags&2),
      // What it is and whether it is its place's boss (4), for how it fights (#10552).
      kind:rule.row[6],species:rule.row[12] || '',boss:!!(flags&4)};
    // A swimmer stays below the depth the game placed it at.
    if(policy.swims) policy.top=rule.row[3][2];
    if(rule.side) policy.side=rule.side;
    // A summon follows its caster by the pets' own route (#8109), and is not
    // docile: it fights what fights its caster (#9538).
    if(rule.summon) {policy.summon={caster:rule.summon};policy.follow=rule.summon;}
    // A guild trader keeps shop hours (#4641): from SHOP_HOURS.from to
    // SHOP_HOURS.to on the server's game clock it stays at its post, the
    // place it was set to trade from, and the runtime walks it back there
    // when the hours start.
    if(rule.row[6]==='trader') policy.work={from:SHOP_HOURS.from,to:SHOP_HOURS.to,radius:SHOP_HOURS.post};
    // Madena's placed heading looks west into the end wall. Look east
    // into the White Hall when she stops at her post (#9511).
    if(rule.row[0]==='1a6c3:Skyrim.esm' && rule.row[2]==='13a80:Skyrim.esm' && policy.work)
      policy.work.facing=90;
    // A coach driver sits on his carriage's seat, where each game's AI
    // package sits him, and is never walked (#6620; carriages.ts says how the
    // seat was read). One with no seat stops here, in the runtime's report.
    // Somebody who gives work (#9578) stands where they were set, like a village's coach driver.
    if(rule.row[6]==='giver' || rule.row[6]==='transport' && rule.row[13]==='Village Coach Driver') policy.stand=true;
    if(rule.row[6]==='transport' && rule.row[13]==='Coach Driver') {
      const seats=options && typeof options.seats==='function' ? options.seats() : null;
      const seat=seats && seats[rule.row[0]];
      if(!seat || seat.world!==rule.row[2] || !Array.isArray(seat.pos) || seat.pos.length!==3 ||
          !seat.pos.every(Number.isFinite) || !Array.isArray(seat.rot) || !seat.rot.every(Number.isFinite))
        throw new Error('Coach driver '+rule.row[0]+' has no seat in carriages.ts');
      policy.seat={pos:seat.pos.slice(),rot:seat.rot.slice()};
    }
    const quiet=quietIn(rule);
    const round=quiet && roundOf(rule,quiet);
    if(round) policy.round=round;
    if(rule.pet) {policy.docile=true;policy.follow=rule.pet.owner;}
    if(id>=0xff000000 && !rule.commanded) counts.set(rule.bucket,(counts.get(rule.bucket)||0)+1);
    configured.set(id,{policy,rule});
    const kind=kindOf(rule);if(kind&&id>=0xff000000)kindCounts.set(kind,(kindCounts.get(kind)||0)+1);
    if(rule.patrol || rule.camp) patrolSlots.set(rule.patrol || rule.slot,id);
    return policy;
  }
  function afterOwnership(id,owner) {
    return whileCurrent(owner,undefined,(call,current)=>{
      if(!committed || closed) return;
      const entry=configured.get(id);
      if(entry && !kindOf(entry.rule) && api.setNpcDifficultyTier &&
          !(entry.rule.commanded&&call('get',id,'private.thornswoodDungeonActor')))call('setNpcDifficultyTier',id,tierOf(entry.rule));
      if(entry && kindOf(entry.rule))applyWorldRules(id,entry.rule,call);
      if(closed) return;
      if(entry && merchants) merchants.prepare(id,current);
    });
  }
  function applyWorldRules(id,rule,call){
    if(!kindOf(rule))return;
    const value=overrideOf(rule);
    if(api.setNpcDifficultyTier)call('setNpcDifficultyTier',id,value&&value.tier!==null?value.tier:rule.row[8]||0);
    if(api.setNpcCombatStats)call('setNpcCombatStats',id,value&&(value.healthMultiplier!==null||value.damageMultiplier!==null)?JSON.stringify({
      healthMultiplier:value.healthMultiplier===null?1:value.healthMultiplier,damageMultiplier:value.damageMultiplier===null?1:value.damageMultiplier}):null);
    appliedRules.set(id,value||null);
    const minutes=returnOf(rule);
    if(appliedReturns.get(id)!==minutes){call('set',id,'spawnDelay',minutes*60);appliedReturns.set(id,minutes);}
  }
  function worldNpcState(id,state,owner){
    return whileCurrent(owner,state,call=>{
      const entry=configured.get(id);if(!entry||!kindOf(entry.rule))return state;
      if(state.isServerControlled===true&&(appliedRules.get(id)!==overrideOf(entry.rule)||appliedReturns.get(id)!==returnOf(entry.rule)))applyWorldRules(id,entry.rule,call);
      const value=overrideOf(entry.rule);
      if(value&&value.aggression!==null){state.aggression=value.aggression;if(state.aggression===0)state.aggroRadius=[0,0,0];}
      return state;
    });
  }
  function release(id) {
    const entry=configured.get(id);
    if(id>=0xff000000 && entry) {
      if(!entry.rule.commanded) counts.set(entry.rule.bucket,Math.max(0,(counts.get(entry.rule.bucket)||0)-1));
      const slot=entry.rule.patrol || entry.rule.slot;
      if(slot && patrolSlots.get(slot)===id) patrolSlots.delete(slot);
      const kind=kindOf(entry.rule);if(kind)kindCounts.set(kind,Math.max(0,(kindCounts.get(kind)||0)-1));
      configured.delete(id);appliedRules.delete(id);appliedReturns.delete(id);
    }
  }
  // An NPC carried on from the previous load has its purse read by this
  // load's purse service, the part of afterOwnership the engine does not keep.
  function resume(id,owner) {
    return whileCurrent(owner,undefined,(call,current)=>{
      if(!committed || closed) return;
      const entry=configured.get(id);
      if(entry&&kindOf(entry.rule)&&api.getNpcAIState&&call('getNpcAIState',id)?.isServerControlled===true)applyWorldRules(id,entry.rule,call);
      if(entry&&merchants)merchants.prepare(id,current);
    });
  }
  // Stops, and gives the next load what this one decided, for options.carry.
  function handover() {
    if(closed) return null;
    closed=true;
    return {key:options && options.key,configured,counts,patrolSlots};
  }
  function staffSpawnCounts(){
    const byBucket=new Map();
    for(const [id,entry] of configured){
      if(!entry||entry.rule.commanded||entry.rule.patrol||entry.rule.camp)continue;
      const bucket=entry.rule.bucket;
      // Read only configured native references; never resolve a new form.
      try{const state=api.getNpcAIState(id);if(state&&typeof state.isDead==='boolean'&&typeof state.isDisabled==='boolean'){
        const alive=state.isDead===false&&state.isDisabled===false;byBucket.set(bucket,(byBucket.get(bucket)||0)+(alive?1:0));}}
      catch(error){continue;}
    }
    return Array.from(byBucket,([key,alive])=>({key,alive}));
  }
  return {staffSpawnCounts,staffHabitatView,staffHabitatSave,staffHabitatDestination,staffNpcView,staffNpcSave,worldNpcState,configure,afterOwnership,resume,handover,release,commit,stop:()=>{closed=true;},merchantStats:()=>merchants && merchants.stats(),reconcile:ids=>{
    const live=new Set(ids);
    for(const id of configured.keys()) if(id>=0xff000000 && !live.has(id)) release(id);
  },admit:(id,state,owner)=>whileCurrent(owner,false,(call,current)=>{
    if(!configure(id,state,current)) return false;
    call('setNpcServerControlled',id,true);
    afterOwnership(id,current);
    return current();
  }),returnMinutes:id=>{
    const entry=configured.get(id),rule=entry ? entry.rule : allowed.get(id);
    return rule && returnOf(rule);
  },keepsAlive:id=>{
    // Only the active placed cast. Both Northern Maiden ports count as ferry service.
    // A world event's people are givers the server made, so they are only in configured.
    const row=(allowed.get(id) || configured.get(id)?.rule)?.row;
    return row?.[6]==='trader' || row?.[6]==='transport' || row?.[6]==='giver';
  },isTemporary:id=>{
    // A spawn staff did not keep (#2623): removed when it dies.
    const entry=configured.get(id);
    return !!(entry && entry.rule.commanded && !entry.rule.keep);
  },staffKillable:id=>{
    const entry=configured.get(id);
    if(!entry || !entry.rule || !entry.rule.row) return false;
    // Hostile encounters and staff spawns only. Town residents, traders,
    // transport, farms and ambient creatures are never mass-kill targets.
    if(entry.rule.pet || entry.rule.row[6]==='giver') return false;
    return entry.rule.commanded===true || typeof entry.rule.patrol==='string' || typeof entry.rule.camp==='string' ||
      (entry.rule.row[6]==='enemy' &&
        ['dungeon','wilderness','cave','bandit-camp','sewer','giant-camp'].includes(entry.rule.row[7]));
  },spawned:()=>{
    // Every creature a spawn command made that is still held here, kept or
    // not, alive or dead: what staff's /despawn chooses from (#2623).
    const out=[];
    for(const [id,entry] of configured) if(entry && entry.rule && entry.rule.commanded && !entry.rule.pet) out.push({id,keep:entry.rule.keep===true});
    return out;
  }};
}
// NPC POPULATION POLICY END

