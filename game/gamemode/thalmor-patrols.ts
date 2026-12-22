// ==== thornswood thalmor patrols ====
/*
  THE THALMOR PATROLS ARE STOOD UP HERE (#1390). docs/systems/thalmor.md,
  Patrols: 2 to 4 on a road between holds, never inside a walled city, at
  most 3 patrols in the province and one on a road; not people; no coin.

  WHAT STAFF DECIDE. game/data/thalmor-patrols.json: whether any patrol is
  out (on, false as shipped), the province cap (most), and for each road its
  points (one member each, 2 to 4), the record each member is made from, how
  long a dead one takes to come back and how far one strays. The three roads
  it ships with stand where Immersive Patrols II placed its Justiciars in
  the Pale, Haafingar and Hjaalmarch (that mod left the collection on 20
  Dec 2026, #9569), made from Skyrim's own Thalmor Soldier and Wizard:
  candidates, all on, under the file's own on. thalmorPatrolTable (the NPC population policy)
  checks the file; nothing in code names a road, a number of members or a
  time.

  WHAT THIS DOES, ONCE AT START AND ON A GAMEMODE RELOAD, WITH NO TIMER. For
  each road that may stand, each point is a slot. The register, in the
  private folder and naming nobody, says which form fills each slot. A slot
  whose form is still there and still carries that road's marker and record
  is left alone, standing or dead: the engine brings a dead member back at
  its point after the road's return time (spawnDelay, set by the policy), so a
  return replaces it and never stacks a second group. A slot whose form is
  gone gets a new member: made from its record at its point, marked with
  {road, slot}, admitted by the population (which gives it the road's rule)
  and enrolled in the shared NPC runtime. Members of a road that is off, gone,
  over the cap or changed are taken out of the world (removeSpawned). Running
  it again changes nothing.

  WHAT IT NEVER DOES. With the file unreadable or the register unreadable it
  stands nobody up and takes nobody down, and writes nothing. It sets no
  timer, adds no command, and tells nobody to do anything: a patrol is a fight
  on the road for whoever meets it, and the people decide what comes of it.

  NOT PEOPLE, NO COIN. A member has no profile, so it does not wake in a
  temple, and killing one is a warrior's work as for a bandit. Nobody can open
  a body (the spoils block), and the dungeon body roll answers no key for a
  runtime reference, so a body gives no coin and nothing else.

  WALKING THE ROAD. The shared runtime keeps an NPC inside a leash around its
  home. A member's home is its own point on the road and the leash is the
  road's, so the group keeps to its stretch of road. A route between holds is
  not built.
*/
(function () {
  'use strict';
  var g = globalThis;
  var fs = require('fs');
  var path = require('path');
  var REGISTER = 'thalmor-patrol-slots.json';
  var HEX = /^[0-9a-f]{1,8}$/;

  function tlog() {
    var a = Array.prototype.slice.call(arguments);
    a.unshift('[patrols]');
    console.log(a.join(' '));
  }

  function privateDir() {
    var dir = 'private';
    try {
      var cfg = mp.getServerSettings();
      if (cfg && cfg.privDir) { dir = String(cfg.privDir); }
    } catch (e) { }
    return dir;
  }

  /*
    THE WORLD STAGE, FOR THE PER-STAGE CAP (#2697). The one read of the world
    stage register (#2685): its worldStage().id and its stages(), nothing else.
    No register (not merged, or it failed to load), no worldStage or no id is
    no stage, and then the cap is the plain most. A register that is there
    and throws is not "no stage": the cap for the stage the world is at is not
    known, so, as for an unreadable slot register, no patrol is stood up or
    taken down (broken, below). Read once per start or reload, so a stage staff
    confirm takes effect the next time the gamemode loads.
  */
  function stageRegister() {
    var reg = g.__thornswoodWorldStage;
    return reg && typeof reg.worldStage === 'function' ? reg : null;
  }

  // { id: the stage id or null, broken: the error when the register threw }
  function currentStage(reg) {
    if (!reg) { return { id: null, broken: null }; }
    try {
      var st = reg.worldStage();
      return { id: st && typeof st.id === 'string' && st.id ? st.id : null, broken: null };
    } catch (e) {
      return { id: null, broken: String((e && e.message) || e) };
    }
  }

  // Each stageMost key the register does not list (a typo, or a stage taken
  // out of war-stages.json): logged, never refused. No register, or no list
  // from it, logs nothing.
  function unknownStageKeys(table, reg) {
    var keys = Object.keys(table.stageMost || {});
    if (!reg || typeof reg.stages !== 'function' || !keys.length) { return []; }
    var list;
    try { list = reg.stages(); } catch (e) { return []; }
    if (!Array.isArray(list)) { return []; }
    var known = {};
    list.forEach(function (s) { if (s && typeof s.id === 'string') { known[s.id] = true; } });
    return keys.filter(function (k) { return !Object.prototype.hasOwnProperty.call(known, k); });
  }

  var SETTINGS='thalmor-patrol-settings.json',staffDoc=null,staffRevision=0,activeRevision=null,staffError='',staffReady=false,roadDrafts=new Map();
  function copy(value){return JSON.parse(JSON.stringify(value));}
  function authoredDoc(){
    return typeof STAFF_DATA!=='undefined' && STAFF_DATA['thalmor-patrols.json']
      ? JSON.parse(JSON.stringify(STAFF_DATA['thalmor-patrols.json']))
      : JSON.parse(fs.readFileSync(path.join(__dirname, 'data', 'thalmor-patrols.json'), 'utf8').replace(/^\uFEFF/,''));
  }
  function validDoc(doc){
    try{
      thalmorPatrolTable(doc,NPC_POPULATION_DATA.keep,null);
      if(!Array.isArray(doc.roads)||doc.roads.length>100)return false;
      var seen=new Set(),permittedBases=new Set(authoredDoc().roads.flatMap(r=>r.bases));
      return doc.roads.every(function(road){
        if(!road||seen.has(road.id)||typeof road.name!=='string'||!road.name.trim()||road.name.length>80||typeof road.on!=='boolean'||!Array.isArray(road.bases)||!road.bases.every(b=>permittedBases.has(b)))return false;
        seen.add(road.id);var candidate=copy(doc);candidate.on=true;candidate.most=1;candidate.stageMost={};candidate.roads=[{...copy(road),on:true}];
        return thalmorPatrolTable(candidate,NPC_POPULATION_DATA.keep,null).roads.length===1;
      });
    }catch(error){tlog('staff patrol settings validation failed:',error);return false;}
  }
  function readStaffDoc(){
    staffDoc=authoredDoc();
    try{var saved=JSON.parse(fs.readFileSync(path.join(privateDir(),SETTINGS),'utf8'));
      if(!saved||saved.version!==1||!Number.isSafeInteger(saved.revision)||saved.revision<0||!validDoc(saved.settings))throw Error('Invalid saved patrol settings');
      staffDoc=saved.settings;staffRevision=saved.revision;
    }catch(error){if(error.code!=='ENOENT'){staffError=String(error.message||error);staffDoc=null;return;}}
    staffReady=!!staffDoc&&typeof mp.writeFileWhole==='function';
  }
  function storeStaff(next){
    if(!staffReady||staffRevision>=Number.MAX_SAFE_INTEGER||!validDoc(next))return false;
    try{fs.mkdirSync(privateDir(),{recursive:true});mp.writeFileWhole(path.join(privateDir(),SETTINGS),JSON.stringify({version:1,revision:staffRevision+1,settings:next}));staffDoc=next;staffRevision++;return true;}
    catch(error){tlog('staff patrol settings could not be saved:',error);return false;}
  }
  function staffView(pid){
    var reg=readRegister(),standing=g.__thornswoodThalmorPatrols,stage=currentStage(stageRegister()),draft=roadDrafts.get(pid)?.road,doc=staffDoc;
    if(!doc)return {editable:false,error:staffError,revision:staffRevision,activeRevision};
    var current=new Map((standing&&standing.roads||[]).map(r=>[r.id,r]));
    var rows=doc.roads.map(function(road){var slots=reg&&reg.roads[road.id],active=current.get(road.id),members=0;
      if(slots&&active)Object.keys(slots).forEach(key=>{var id=parseInt(slots[key],16)>>>0,slot=Number(key);if(slot<active.bases.length&&holds(id,active.id,slot,active.bases[slot])){try{var state=mp.getNpcAIState(id);if(state&&!state.isDisabled&&!state.isDead)members++;}catch(error){tlog('could not inspect a current patrol member:',error);}}});
      return {id:road.id,name:road.name,on:road.on,points:road.points.length,members:reg?members:null,active:!!active,returnMinutes:road.returnMinutes||doc.returnMinutes||45,leash:road.leash||doc.leash||1536};});
    var stages=stageRegister(),list=stages&&stages.stages?stages.stages():[];
    return {editable:staffReady,revision:staffRevision,activeRevision,stage:stage.id,activeCap:standing&&!standing.hold?thalmorPatrolCap(standing):null,on:doc.on,most:doc.most||0,returnMinutes:doc.returnMinutes||45,leash:doc.leash||1536,tier:doc.tier===undefined?null:doc.tier,stageMost:doc.stageMost||{},stages:list.map(s=>({id:s.id,name:s.name||s.id})),roads:rows,draft:draft?{id:draft.id,name:draft.name,points:draft.points.length}:null};
  }
  function pointFor(actor){try{if(String(mp.get(actor,'worldOrCellDesc')).toLowerCase()!==THALMOR_PATROL_WORLD.toLowerCase())return null;var pos=mp.get(actor,'pos');return Array.isArray(pos)&&pos.length===3&&pos.every(Number.isFinite)?pos.slice():null;}catch(error){tlog('could not read a draft point:',error);return null;}}
  function staffChange(pid,actor,revision,change){
    if(!staffReady||revision!==staffRevision||!Array.isArray(change)||!change.length)return false;
    var operation=change[0],next=copy(staffDoc),road,point,draft;
    if(operation==='global'){
      var v=change[1];if(!v||typeof v.on!=='boolean')return false;
      var knownStages=stageRegister(),list=knownStages&&knownStages.stages?knownStages.stages():[];
      if(!v.stageMost||typeof v.stageMost!=='object'||Array.isArray(v.stageMost)||Object.keys(v.stageMost).some(id=>!list.some(s=>s.id===id)&&!Object.prototype.hasOwnProperty.call(next.stageMost||{},id)))return false;
      next.on=v.on;next.most=v.most;next.returnMinutes=v.returnMinutes;next.leash=v.leash;next.tier=v.tier;next.stageMost=v.stageMost;
    }else if(operation==='road'){
      road=next.roads.find(r=>r.id===change[1]);var settings=change[2];if(!road||!settings||typeof settings.on!=='boolean')return false;
      road.on=settings.on;road.returnMinutes=settings.returnMinutes;road.leash=settings.leash;
    }else if(operation==='point'){
      road=next.roads.find(r=>r.id===change[1]);point=pointFor(actor);if(!road||!point||road.points.length>=4)return false;
      if(road.points.some(p=>Math.hypot(...p.map((x,i)=>x-point[i]))<10))return false;
      road.points.push(point);road.bases.push(road.bases[0]);
    }else if(operation==='draft'){
      if(!/^[a-z0-9-]{1,32}$/.test(change[1])||typeof change[2]!=='string'||!change[2].trim()||change[2].length>80||next.roads.some(r=>r.id===change[1]))return false;
      var base=authoredDoc().roads[0]?.bases[0];point=pointFor(actor);if(!base||!point)return false;
      var runtime=typeof mp.getActorRuntimeIdentity==='function'?mp.getActorRuntimeIdentity(actor):String(actor);
      draft={id:change[1],name:change[2],on:false,world:THALMOR_PATROL_WORLD,points:[point],bases:[base]};roadDrafts.set(pid,{runtime,road:draft});return true;
    }else if(operation==='draftpoint'){
      var held=roadDrafts.get(pid),identity=typeof mp.getActorRuntimeIdentity==='function'?mp.getActorRuntimeIdentity(actor):String(actor);draft=held&&held.runtime===identity?held.road:null;point=pointFor(actor);if(!draft||!point||draft.points.length>=4)return false;
      if(draft.points.some(p=>Math.hypot(...p.map((x,i)=>x-point[i]))<10))return false;
      draft.points.push(point);draft.bases.push(draft.bases[0]);return true;
    }else if(operation==='draftsave'){
      var held=roadDrafts.get(pid),identity=typeof mp.getActorRuntimeIdentity==='function'?mp.getActorRuntimeIdentity(actor):String(actor);draft=held&&held.runtime===identity?held.road:null;if(!draft)return false;next.roads.push(copy(draft));if(!storeStaff(next))return false;roadDrafts.delete(pid);return true;
    }else if(operation==='draftcancel'){roadDrafts.delete(pid);return true;}
    else return false;
    return storeStaff(next);
  }
  try{readStaffDoc();}catch(error){staffError=String(error.message||error);staffReady=false;}
  g.__thornswoodPatrolSettings={view:staffView,change:staffChange,usesStage:id=>!!(staffDoc&&staffDoc.stageMost&&Object.prototype.hasOwnProperty.call(staffDoc.stageMost,id))};
  // The staff's file, checked. null when it cannot be used at all.
  function readTable(stage) {
    var doc=staffDoc;
    if(!doc){tlog('The patrol settings would not read, so no patrol is stood up or taken down:',staffError);return null;}
    try {
      return thalmorPatrolTable(doc, NPC_POPULATION_DATA.keep, stage.id);
    } catch (e2) {
      tlog(String(e2 && e2.message) + ', so no patrol is stood up or taken down');
      return null;
    }
  }

  // { roads: { <road>: { <slot>: <form id in hex> } } }. No file yet is an
  // empty register. A file that is there and will not read is null, and then
  // nothing is changed or written over.
  function readRegister() {
    var text = null;
    try {
      text = fs.readFileSync(path.join(privateDir(), REGISTER), 'utf8');
    } catch (e) {
      if (e && e.code === 'ENOENT') { return { version: 1, roads: {} }; }
      return null;
    }
    try {
      var doc = JSON.parse(String(text).replace(/^\uFEFF/, ''));
      if (!doc || doc.version !== 1 || !doc.roads || typeof doc.roads !== 'object' || Array.isArray(doc.roads)) { return null; }
      var clean = { version: 1, roads: {} };
      Object.keys(doc.roads).forEach(function (road) {
        var slots = doc.roads[road];
        if (!/^[a-z0-9-]{1,32}$/.test(road) || !slots || typeof slots !== 'object') { return; }
        var keep = {};
        Object.keys(slots).forEach(function (s) {
          if (/^[0-3]$/.test(s) && typeof slots[s] === 'string' && HEX.test(slots[s])) { keep[s] = slots[s]; }
        });
        clean.roads[road] = keep;
      });
      return clean;
    } catch (e2) {
      return null;
    }
  }

  function writeRegister(reg) {
    var dir = privateDir();
    try { fs.mkdirSync(dir, { recursive: true }); } catch (e) { }
    var file = path.join(dir, REGISTER);
    fs.writeFileSync(file + '.tmp', JSON.stringify(reg, null, 2) + '\n', 'utf8');
    fs.renameSync(file + '.tmp', file);
  }

  // The form is still there, still this road's slot, still made from the
  // record staff gave that point. A form id the engine reused for something
  // else carries no such marker.
  function holds(id, road, slot, base) {
    try {
      var mark = mp.get(id, 'thornswoodNpcPatrol');
      if (!mark || mark.road !== road || mark.slot !== slot) { return false; }
      if (base === undefined) { return true; }
      return mp.getIdFromDesc(String(mp.get(id, 'baseDesc'))) === mp.getIdFromDesc(base);
    } catch (e) {
      return false;
    }
  }

  function place(road, slot, population, runtime) {
    var ref = 0;
    try {
      ref = mp.place(mp.getIdFromDesc(road.bases[slot]));
      mp.set(ref, 'locationalData', {
        cellOrWorldDesc: THALMOR_PATROL_WORLD,
        pos: road.points[slot].slice(),
        rot: [0, 0, 0]
      });
      // Before admission, so the population and every later start read it.
      mp.set(ref, 'thornswoodNpcPatrol', { road: road.id, slot: slot });
      if (!population.admit(ref, mp.getNpcAIState(ref))) { throw new Error('the NPC population did not admit it'); }
      if (runtime && typeof runtime.enroll === 'function') { runtime.enroll(ref); }
      return ref;
    } catch (e) {
      tlog(road.id, 'slot', slot, 'could not be stood up:', e && e.message);
      if (ref) {
        try { mp.destroyActor(ref); } catch (e2) { }
        try { population.release(ref); } catch (e3) { }
      }
      return 0;
    }
  }

  function keepPatrols() {
    var worldReg = stageRegister();
    var stage = currentStage(worldReg);
    var table = readTable(stage);
    if (table && stage.broken !== null) {
      // The cap for this stage is not known. The population keeps what stands
      // (hold) and the keeper stands nobody up and takes nobody down.
      table.hold = true;
      g.__thornswoodThalmorPatrols = table;
      tlog('the world stage register failed (' + stage.broken + '), so no patrol is stood up or taken down');
      return;
    }
    g.__thornswoodThalmorPatrols = table;
    if (!table) { return; }
    table.refused.forEach(function (r) { tlog('road', r.id, r.why); });
    unknownStageKeys(table, worldReg).forEach(function (k) {
      tlog('stageMost names', k, 'but the world stage list has no such stage, so that cap is never used');
    });
    var population = g.__thornswoodNpcPopulation;
    var runtime = g.__thornswoodNpcRuntime;
    if (!population || typeof population.admit !== 'function') {
      tlog('no NPC population on this server, so no patrol is stood up or taken down');
      return;
    }
    var reg = readRegister();
    if (!reg) {
      tlog(REGISTER, 'would not read, so no patrol is stood up or taken down');
      return;
    }
    var standing = {};
    table.roads.forEach(function (r) { standing[r.id] = r; });
    var changed = false, made = 0, kept = 0, gone = 0;

    Object.keys(reg.roads).forEach(function (rid) {
      var slots = reg.roads[rid], road = standing[rid];
      Object.keys(slots).forEach(function (s) {
        var slot = Number(s), id = parseInt(slots[s], 16) >>> 0;
        if (road && slot < road.points.length && (!holds(id, rid, slot) || holds(id, rid, slot, road.bases[slot]))) { return; }
        if (holds(id, rid, slot)) { removeSpawned(id); gone++; }
        delete slots[s];
        changed = true;
      });
      if (!Object.keys(slots).length) { delete reg.roads[rid]; changed = true; }
    });

    table.roads.forEach(function (road) {
      var slots = reg.roads[road.id] || {};
      for (var slot = 0; slot < road.points.length; slot++) {
        var had = slots[slot] ? parseInt(slots[slot], 16) >>> 0 : 0;
        if (had && holds(had, road.id, slot, road.bases[slot])) { kept++; continue; }
        var ref = place(road, slot, population, runtime);
        if (ref) { slots[slot] = (ref >>> 0).toString(16); made++; changed = true; }
        else if (had) { delete slots[slot]; changed = true; }
      }
      if (Object.keys(slots).length) { reg.roads[road.id] = slots; }
    });

    if (changed) {
      try { writeRegister(reg); } catch (e) { tlog('the register could not be written:', e && e.message); }
    }
    activeRevision=staffRevision;
    tlog(table.on ? 'on' : 'off', '- stage', table.stage || '(none)', 'cap', thalmorPatrolCap(table), '-', table.roads.length, 'road(s) may stand;', made, 'stood up,', kept, 'already there,', gone, 'taken down');
  }

  try { keepPatrols(); } catch (e) { tlog('the patrol keeper failed:', e && e.message); }
})();
// ==== end thornswood thalmor patrols ====
